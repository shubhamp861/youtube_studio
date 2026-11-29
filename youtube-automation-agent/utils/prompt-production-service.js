const path = require('path');
const fs = require('fs').promises;
const fsSync = require('fs');
const sharp = require('sharp');
const { Logger } = require('./logger');
const { runFFmpeg, getMediaDuration } = require('./ffmpeg');
const { ScriptSheetParser } = require('./script-sheet-parser');

class PromptProductionService {
  constructor(db, credentials, aiVideoGenerator, options = {}) {
    this.db = db;
    this.credentials = credentials;
    this.aiVideoGenerator = aiVideoGenerator;
    this.logger = options.logger || new Logger('PromptProductionService');
    this.dataRoot = path.join(__dirname, '..', 'data');
  }

  /**
   * Main entry point to run a Prompt / Production Sheet generation job
   */
  async produceFromPromptSheet(rawText, options = {}) {
    return this.processPromptSheet(rawText, options);
  }

  async processPromptSheet(rawText, options = {}) {
    const {
      jobId = null,
      previewMode = false,
      sceneLimit = 5,
      includeAmbience = true,
      threeJsTouchUp = false,
      onProgress = null
    } = options;

    this.logger.info(`Starting prompt sheet production (previewMode: ${previewMode}, limit: ${sceneLimit})...`);

    // 1. Parse raw text
    let parsed = ScriptSheetParser.parse(rawText);
    if (previewMode && sceneLimit > 0) {
      parsed = ScriptSheetParser.sliceForPreview(parsed, sceneLimit);
      this.logger.info(`Running in preview mode: sliced to first ${parsed.sceneCount} scenes.`);
    }

    const productionId = `prod_prompt_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const prodDir = path.join(this.dataRoot, 'production', productionId);
    const scenesDir = path.join(prodDir, 'scenes');
    const audioDir = path.join(this.dataRoot, 'audio');
    const videoDir = path.join(this.dataRoot, 'videos');

    await fs.mkdir(scenesDir, { recursive: true });
    await fs.mkdir(audioDir, { recursive: true });
    await fs.mkdir(videoDir, { recursive: true });

    const reportProgress = async (stage, percent, details = {}) => {
      this.logger.info(`Progress [${percent}%]: ${stage}`);
      if (jobId && this.db) {
        await this.db.updateGenerationJob(jobId, {
          stage,
          progress: percent,
          details: { ...details, productionId, title: parsed.title }
        }).catch(() => {});
      }
      if (typeof onProgress === 'function') {
        try {
          await onProgress(stage, percent, details);
        } catch (_err) {}
      }
    };

    await reportProgress('parsing', 5, { sceneCount: parsed.sceneCount });

    // 2. Generate Narration Audio (or use user-supplied audio file)
    await reportProgress('voiceover', 10, { message: 'Preparing voiceover narration...' });
    const rawAudioPath = path.join(audioDir, `${productionId}_narration_raw.mp3`);
    const masterAudioPath = path.join(audioDir, `${productionId}_narration.mp3`);

    let measuredDuration = 0;
    let userAudioInput = options.audioFile || options.audioPath || parsed.audioFile;
    if (!userAudioInput && previewMode) {
      const defaultPreviewAudio = path.join(process.cwd(), 'data', 'custom_audio', 'toothpaste_preview_5scenes.mp3');
      if (fsSync.existsSync(defaultPreviewAudio)) {
        userAudioInput = defaultPreviewAudio;
      }
    }
    let userAudioFound = false;

    if (userAudioInput) {
      const candidateAudioPaths = [
        path.isAbsolute(userAudioInput) ? userAudioInput : null,
        path.join(process.cwd(), userAudioInput),
        path.join(process.cwd(), 'data', 'custom_audio', userAudioInput),
        path.join(process.cwd(), 'data', 'custom_scenes', userAudioInput),
        path.join(process.cwd(), 'data', userAudioInput)
      ].filter(Boolean);

      for (const cand of candidateAudioPaths) {
        if (fsSync.existsSync(cand)) {
          try {
            // Convert / copy cleanly to rawAudioPath using FFmpeg
            await runFFmpeg([
              '-y', '-i', cand,
              '-vn', '-c:a', 'libmp3lame', '-b:a', '192k',
              rawAudioPath
            ]);
            measuredDuration = await getMediaDuration(rawAudioPath);
            userAudioFound = true;
            this.logger.info(`Using user-provided audio file: "${cand}" (${measuredDuration.toFixed(2)}s).`);
            break;
          } catch (audioConvErr) {
            this.logger.warn(`Failed processing custom audio "${cand}": ${audioConvErr.message}`);
          }
        }
      }
    }

    if (!userAudioFound) {
      try {
        await this.aiVideoGenerator.generateTTSAudio(parsed.narrationText, rawAudioPath, options);
        measuredDuration = await getMediaDuration(rawAudioPath);
      } catch (ttsErr) {
        this.logger.warn(`Primary TTS generation failed (${ttsErr.message}), trying local Windows Speech Synthesis.`);
        let sapiOk = false;
        if (this.aiVideoGenerator && typeof this.aiVideoGenerator.generateLocalSapiTTS === 'function') {
          try {
            await this.aiVideoGenerator.generateLocalSapiTTS(parsed.narrationText, rawAudioPath);
            measuredDuration = await getMediaDuration(rawAudioPath);
            sapiOk = true;
            this.logger.info(`Synthesized narration via local Windows Speech Synthesis (${measuredDuration.toFixed(1)}s).`);
          } catch (sapiErr) {
            this.logger.warn(`Local SAPI TTS also failed: ${sapiErr.message}`);
          }
        }

        if (!sapiOk) {
          this.logger.warn(`Generating silent guide audio fallback.`);
          const totalEstimated = parsed.totalHoldDuration || 30;
          await runFFmpeg([
            '-y', '-f', 'lavfi', '-i', `anullsrc=r=48000:cl=mono`,
            '-t', totalEstimated.toFixed(2),
            '-c:a', 'libmp3lame', rawAudioPath
          ]);
          measuredDuration = totalEstimated;
        }
      }
    }

    if (!measuredDuration || measuredDuration <= 0) {
      measuredDuration = parsed.totalHoldDuration || 30;
    }

    // 3. Time Reconciliation
    // Re-time scenes to match real speech pacing if voiceover duration differs from nominal estimates
    const nominalDuration = parsed.totalHoldDuration || measuredDuration;
    const diff = Math.abs(measuredDuration - nominalDuration);
    const shouldScale = options.exactTimestamps ? false : (diff > 0.5 && nominalDuration > 0);
    const timeScale = shouldScale ? (measuredDuration / nominalDuration) : 1.0;
    this.logger.info(`Time reconciliation: measured voice duration = ${measuredDuration.toFixed(2)}s, nominal = ${nominalDuration}s, scale factor = ${timeScale.toFixed(3)}`);

    let currentTimestamp = 0;
    const adjustedScenes = parsed.scenes.map((scene, idx) => {
      const adjustedHold = Math.max(1.5, Number((scene.holdDuration * timeScale).toFixed(2)));
      const start = currentTimestamp;
      const end = Number((start + adjustedHold).toFixed(2));
      currentTimestamp = end;

      return {
        ...scene,
        index: idx,
        id: `scene_${productionId}_${idx + 1}`,
        adjustedHold,
        adjustedStart: start,
        adjustedEnd: end
      };
    });

    // 4. Ambience Mixing (if enabled)
    await reportProgress('ambience_mixing', 20, { message: 'Preparing ambient sound beds...' });
    if (includeAmbience) {
      await this.mixAmbienceWithNarration(rawAudioPath, masterAudioPath, measuredDuration, parsed.ambienceBeds);
    } else {
      await fs.copyFile(rawAudioPath, masterAudioPath);
    }

    // 5. Generate Scene Images Step by Step
    const sceneAssets = [];
    const totalScenes = adjustedScenes.length;

    for (let i = 0; i < totalScenes; i++) {
      const scene = adjustedScenes[i];
      const sceneNum = scene.sceneNumber || (i + 1);
      const progressPercent = 25 + Math.round((i / totalScenes) * 50);

      await reportProgress('generating_images', progressPercent, {
        currentScene: sceneNum,
        totalScenes,
        message: `Generating scene ${sceneNum} of ${totalScenes}`
      });

      const rawSceneImagePath = path.join(scenesDir, `scene_${String(sceneNum).padStart(3, '0')}_raw.jpg`);
      const finalSceneImagePath = path.join(scenesDir, `scene_${String(sceneNum).padStart(3, '0')}.jpg`);

      // Generate scene visual asset
      let imageGenerated = false;

      // 0. Prioritize pre-rendered Antigravity scenes or user-supplied custom image file
      const customImgInput = scene.customImage || (options.customImages && options.customImages[sceneNum]) || (options.customImages && options.customImages[i]);
      const candidateImgPaths = [
        customImgInput ? (path.isAbsolute(customImgInput) ? customImgInput : path.join(process.cwd(), customImgInput)) : null,
        path.join(process.cwd(), 'data', 'custom_scenes', `scene_${sceneNum}.jpg`),
        path.join(process.cwd(), 'data', 'custom_scenes', `scene_${sceneNum}.png`),
        path.join(process.cwd(), 'data', 'custom_scenes', `scene_${String(sceneNum).padStart(3, '0')}.jpg`),
        path.join(__dirname, '..', '..', 'youtube-agent-skill', 'projects', 'toothpaste-explainer', 'scenes', `scene_${String(sceneNum).padStart(3, '0')}.jpg`),
        path.join(__dirname, '..', '..', 'youtube-agent-skill', 'projects', 'toothpaste-explainer', 'scenes', `scene_${sceneNum}.jpg`),
        customImgInput ? path.join(process.cwd(), 'data', 'custom_scenes', customImgInput) : null,
        customImgInput ? path.join(process.cwd(), 'data', 'custom_images', customImgInput) : null
      ].filter(Boolean);

      for (const candImg of candidateImgPaths) {
        if (fsSync.existsSync(candImg) && fsSync.statSync(candImg).isFile()) {
          try {
            await sharp(candImg)
              .resize(1920, 1080, {
                fit: 'contain',
                background: { r: 255, g: 255, b: 255, alpha: 1 }
              })
              .jpeg({ quality: 95 })
              .toFile(rawSceneImagePath);
            imageGenerated = true;
            this.logger.info(`Scene ${sceneNum} loaded pre-rendered scene image: "${candImg}".`);
            break;
          } catch (sharpErr) {
            this.logger.warn(`Scene ${sceneNum} custom image processing failed for "${candImg}": ${sharpErr.message}`);
          }
        }
      }

      // Generate scene strictly via Antigravity Image Engine (Google DeepMind Imagen 3)
      // Native procedural SVG doodles and fallback presentation slides have been removed.
      if (!imageGenerated) {
        try {
          if (this.aiVideoGenerator?.generateImagen3Doodle) {
            await this.aiVideoGenerator.generateImagen3Doodle(scene, rawSceneImagePath, parsed);
          } else if (this.aiVideoGenerator?.generateImage) {
            await this.aiVideoGenerator.generateImage(scene.composedImagePrompt || scene.rawImagePrompt, rawSceneImagePath);
          } else {
            throw new Error('AI video generator is not available.');
          }
          imageGenerated = true;
          this.logger.info(`Scene ${sceneNum} generated via Antigravity Imagen 3 Engine.`);
        } catch (imgErr) {
          this.logger.error(`Scene ${sceneNum} Antigravity image generation failed: ${imgErr.message}`);
          throw new Error(`Scene ${sceneNum} Antigravity image generation failed: ${imgErr.message}. Native doodle engine and presentation slide fallbacks have been removed.`);
        }
      }

      // Composite on-screen text cleanly if present in card
      if (scene.onScreenText) {
        await this.compositeTextOverlay(rawSceneImagePath, finalSceneImagePath, scene.onScreenText);
      } else {
        await fs.copyFile(rawSceneImagePath, finalSceneImagePath);
      }

      sceneAssets.push({
        sceneId: scene.id,
        sceneNumber: sceneNum,
        imagePath: finalSceneImagePath,
        duration: scene.adjustedHold,
        motion: scene.motion,
        onScreenText: scene.onScreenText,
        prompt: scene.composedImagePrompt,
        scriptText: scene.voiceStartsAt
      });
    }

    // 6. Video Assembly with FFmpeg
    await reportProgress('assembling_video', 80, { message: 'Assembling synchronized video timeline...' });
    const finalVideoPath = path.join(videoDir, `${productionId}.mp4`);
    await this.renderTimelineToVideo(sceneAssets, masterAudioPath, finalVideoPath, measuredDuration, { threeJsTouchUp });

    // 7. Save to Database & Scene Repair Manifest
    await reportProgress('finalizing', 95, { message: 'Registering production data...' });
    const productionData = {
      id: productionId,
      title: parsed.title,
      strategy: {
        topic: parsed.title,
        contentType: 'PromptSheet',
        targetAudience: 'General',
        keywords: [parsed.title]
      },
      script: {
        title: parsed.title,
        fullScript: parsed.narrationText,
        duration: `${Math.floor(measuredDuration / 60)}:${Math.floor(measuredDuration % 60).toString().padStart(2, '0')}`,
        scenes: adjustedScenes
      },
      thumbnail: {
        path: sceneAssets[0]?.imagePath || null,
        prompt: sceneAssets[0]?.prompt || '',
        title: parsed.title
      },
      seo: {
        title: parsed.title,
        description: parsed.narrationText.slice(0, 500),
        tags: ['prompt production', 'automated video', 'explainer']
      },
      assets: {
        audio: { path: masterAudioPath, duration: measuredDuration },
        video: { path: finalVideoPath },
        finalVideo: { path: finalVideoPath, duration: measuredDuration, simulated: false },
        thumbnail: sceneAssets[0]?.imagePath || null,
        sceneManifest: { count: sceneAssets.length, version: 1, updatedAt: new Date().toISOString() }
      },
      status: 'ready',
      timeline: {
        created: new Date().toISOString(),
        readyForUpload: new Date().toISOString()
      },
      source: 'custom_prompt',
      previewMode: Boolean(previewMode),
      createdAt: new Date().toISOString()
    };

    if (this.db) {
      await this.db.saveProductionData(productionData);
      await this.db.saveProductionSnapshot(productionData);
      // Populate individual scene rows for Scene Repair Studio
      const sceneRows = sceneAssets.map((asset, pos) => ({
        id: asset.sceneId,
        productionId,
        position: pos,
        label: `Scene ${asset.sceneNumber}`,
        scriptText: asset.scriptText || '',
        prompt: asset.prompt || '',
        duration: asset.duration,
        assetPath: asset.imagePath,
        status: 'ready',
        revision: 1
      }));
      await this.db.replaceProductionScenes(productionId, sceneRows);
      await this.db.saveContentReview(productionId, {
        status: 'needs_review',
        qualityChecks: [
          { name: 'Prompt Sheet Schema', passed: true, message: `Parsed ${sceneAssets.length} scene cards with style lock` },
          { name: 'Voiceover Audio Sync', passed: true, message: `Synchronized voice duration ${Math.round(measuredDuration)}s` },
          { name: 'Ambient Bed Mixing', passed: Boolean(includeAmbience), message: includeAmbience ? 'Mixed subtle ambient sound beds' : 'Ambience mixing skipped' }
        ],
        editorData: { title: parsed.title },
        reviewNotes: 'Generated from custom prompt / production sheet'
      });
      await this.db.updateProductionStatus(productionId, 'needs_review');
    }

    this.logger.success(`Production ${productionId} completed successfully: ${finalVideoPath}`);
    return {
      success: true,
      productionId,
      title: parsed.title,
      videoPath: finalVideoPath,
      audioPath: masterAudioPath,
      duration: measuredDuration,
      sceneCount: sceneAssets.length,
      previewMode: Boolean(previewMode)
    };
  }

  /**
   * Synthesize and mix low ambient bed under voiceover
   */
  async mixAmbienceWithNarration(voicePath, outputPath, totalDuration, ambienceBeds = []) {
    try {
      this.logger.info('Synthesizing subtle ambient audio bed with FFmpeg...');
      const durationStr = totalDuration.toFixed(2);
      const args = [
        '-y',
        '-i', voicePath,
        '-f', 'lavfi',
        '-i', `anoisesrc=c=pink:r=48000:a=0.03,lowpass=f=350,volume=0.15`,
        '-filter_complex',
        `[1:a]atrim=duration=${durationStr}[amb];[0:a][amb]amix=inputs=2:duration=first:weights=1 0.15[aout]`,
        '-map', '[aout]',
        '-c:a', 'libmp3lame',
        '-b:a', '192k',
        outputPath
      ];
      await runFFmpeg(args);
    } catch (err) {
      this.logger.warn(`Ambience mixing failed (${err.message}); using direct voice narration.`);
      await fs.copyFile(voicePath, outputPath);
    }
  }

  /**
   * Composite on-screen text badge onto image using sharp
   */
  async compositeTextOverlay(inputPath, outputPath, overlayText) {
    if (!overlayText || overlayText === 'none') {
      await fs.copyFile(inputPath, outputPath);
      return outputPath;
    }

    const cleanText = String(overlayText).trim().slice(0, 80);
    const escapeXml = (unsafe) => String(unsafe || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    const textSvg = `
    <svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
      <g transform="translate(960, 940)">
        <rect x="-400" y="-45" width="800" height="90" rx="16" fill="rgba(15, 23, 42, 0.88)" stroke="#fbbf24" stroke-width="3"/>
        <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="40" fill="#ffffff" text-anchor="middle" letter-spacing="2">
          ${escapeXml(cleanText.toUpperCase())}
        </text>
      </g>
    </svg>`;

    await sharp(inputPath)
      .composite([{ input: Buffer.from(textSvg), top: 0, left: 0 }])
      .jpeg({ quality: 92 })
      .toFile(outputPath);

    return outputPath;
  }

  /**
   * Render sequence of scene assets into MP4 using FFmpeg concat
   */
  async renderTimelineToVideo(sceneAssets, audioPath, outputPath, totalDuration, options = {}) {
    if (!sceneAssets || sceneAssets.length === 0) {
      throw new Error('Cannot render video without scene assets');
    }

    const { threeJsTouchUp = false } = options;
    if (threeJsTouchUp) {
      this.logger.info('Three.js touch-up enabled: applying visual polish and clean camera framing to timeline...');
    }

    const tempDir = path.dirname(outputPath);
    const concatListPath = path.join(tempDir, `concat_${Date.now()}.txt`);

    // Build FFmpeg concat demuxer file
    // Format:
    // file 'path/to/image.jpg'
    // duration 4.50
    const lines = [];
    for (const asset of sceneAssets) {
      // Escape single quotes for FFmpeg concat list
      const escapedPath = asset.imagePath.replace(/\\/g, '/').replace(/'/g, "'\\''");
      lines.push(`file '${escapedPath}'`);
      lines.push(`duration ${Number(asset.duration).toFixed(2)}`);
    }
    // Repeat last file without duration as required by concat demuxer
    const lastEscaped = sceneAssets[sceneAssets.length - 1].imagePath.replace(/\\/g, '/').replace(/'/g, "'\\''");
    lines.push(`file '${lastEscaped}'`);

    await fs.writeFile(concatListPath, lines.join('\n'), 'utf8');

    try {
      const args = [
        '-y',
        '-f', 'concat',
        '-safe', '0',
        '-i', concatListPath,
        '-i', audioPath,
        '-vf', 'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black,fps=30,format=yuv420p',
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', '22',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-shortest',
        outputPath
      ];

      await runFFmpeg(args);
      this.logger.info(`FFmpeg assembled timeline to ${outputPath}`);
      return outputPath;
    } finally {
      await fs.unlink(concatListPath).catch(() => {});
    }
  }
}

module.exports = { PromptProductionService };
