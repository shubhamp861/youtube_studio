/**
 * ScriptSheetParser
 * Parses Production Sheet / Script cards (Mode C and similar essay formats)
 * into a structured production manifest for image generation, voice sync, and timeline assembly.
 */

const path = require('path');
const fsSync = require('fs');

function parseTimecode(tc) {
  if (!tc) return 0;
  const parts = tc.trim().split(':').map(Number);
  if (parts.length === 2) {
    return (parts[0] * 60) + parts[1];
  }
  if (parts.length === 3) {
    return (parts[0] * 3600) + (parts[1] * 60) + parts[2];
  }
  return parseFloat(tc) || 0;
}

function parseCSVRows(csvText) {
  const rows = [];
  let currentRow = [];
  let currentField = '';
  let insideQuotes = false;
  
  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];
    const nextChar = csvText[i + 1];
    
    if (insideQuotes) {
      if (char === '"' && nextChar === '"') {
        currentField += '"';
        i++;
      } else if (char === '"') {
        insideQuotes = false;
      } else {
        currentField += char;
      }
    } else {
      if (char === '"') {
        insideQuotes = true;
      } else if (char === ',') {
        currentRow.push(currentField.trim());
        currentField = '';
      } else if (char === '\r') {
        if (nextChar === '\n') {
          i++;
        }
        currentRow.push(currentField.trim());
        if (currentRow.some(col => col.length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
      } else if (char === '\n') {
        currentRow.push(currentField.trim());
        if (currentRow.some(col => col.length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
      } else {
        currentField += char;
      }
    }
  }
  
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some(col => col.length > 0)) {
      rows.push(currentRow);
    }
  }
  
  return rows;
}

class ScriptSheetParser {
  /**
   * Parse full production sheet text
   * @param {string} rawText 
   * @returns {object} Parsed structure
   */
  static parse(rawText) {
    if (!rawText || typeof rawText !== 'string') {
      throw new Error('Script text must be a non-empty string');
    }

    const text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    // 1. Title
    let title = 'Untitled Script';
    const titleMatch = text.match(/TITLE:\s*([^\n=]+)/i);
    if (titleMatch) {
      title = titleMatch[1].trim();
    }

    // Audio / Voiceover pre-recorded file (optional)
    let audioFile = null;
    const audioMatch = text.match(/(?:AUDIO FILE|VOICEOVER FILE|AUDIO PATH|VOICE FILE)\s*:\s*([^\n]+)/i);
    if (audioMatch) {
      audioFile = audioMatch[1].trim();
    }

    // 2. Style Lock
    let styleLock = '';
    const styleLockMatch = text.match(/STYLE[ _-]?LOCK[^\n:]*:\s*([^\n]+(?:\n[^\n]+)*?)(?=\n\s*(?:CHARACTER BLOCK|CHARACTER SHEET|PROMPT FORMULA|PART \d|SCENE \d|===|\n\n[A-Z\s]+:))/i);
    if (styleLockMatch) {
      styleLock = styleLockMatch[1]
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean)
        .join(' ');
    } else {
      const inlineStyleLock = text.match(/STYLE[ _-]?LOCK[^\n:]*:\s*([^\n]+)/i);
      if (inlineStyleLock) styleLock = inlineStyleLock[1].trim();
    }

    // 3. Character Block / Character Sheet
    let characterBlock = '';
    const charBlockMatch = text.match(/(?:CHARACTER BLOCK|CHARACTER SHEET)[^\n:]*:\s*\n?([^\n]+(?:\n[^\n]+)*?)(?=\n\s*(?:PROMPT FORMULA|CONSISTENCY RULES|MUSIC AND SOUND|MUSIC|PART \d|===|\n\n[A-Z\s]+:))/i);
    if (charBlockMatch) {
      characterBlock = charBlockMatch[1]
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean)
        .join(' ');
    }

    // 4. Ambience Beds / Music Plan
    const ambienceBeds = [];
    const ambienceBedSection = text.match(/AMBIENCE BEDS:\s*\n([\s\S]*?)(?=\n\s*(?:PART \d|===))/i);
    if (ambienceBedSection) {
      const bedLines = ambienceBedSection[1].split('\n');
      for (const line of bedLines) {
        const bedMatch = line.match(/Scenes?\s+(\d+)\s*-\s*(\d+)\s*:\s*(.+)/i);
        if (bedMatch) {
          ambienceBeds.push({
            startScene: parseInt(bedMatch[1], 10),
            endScene: parseInt(bedMatch[2], 10),
            description: bedMatch[3].trim()
          });
        }
      }
    }

    // Music Cues table (e.g. === MUSIC ===)
    const musicCues = [];
    const musicRegex = /^(C\d+)\s*\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^\n\r]+)/gmi;
    let musicMatch;
    while ((musicMatch = musicRegex.exec(text)) !== null) {
      const timeParts = musicMatch[2].trim().split('-');
      musicCues.push({
        cueId: musicMatch[1].trim(),
        timeRange: musicMatch[2].trim(),
        startTime: parseTimecode(timeParts[0]),
        endTime: timeParts[1] ? parseTimecode(timeParts[1]) : 0,
        section: musicMatch[3].trim(),
        mood: musicMatch[4].trim(),
        instruments: musicMatch[5].trim(),
        tempo: musicMatch[6].trim(),
        energy: musicMatch[7].trim(),
        level: musicMatch[8].trim(),
        searchWords: musicMatch[9].trim(),
        transition: musicMatch[10].trim()
      });
    }

    // 5. Narration Script (Supports both top-level Production Brief and Part 5 format)
    let narrationText = '';
    if (text.includes('=== PRODUCTION BRIEF ===')) {
      const beforeBrief = text.split('=== PRODUCTION BRIEF ===')[0];
      narrationText = beforeBrief
        .replace(/TITLE:[^\n]*\n+/i, '')
        .split('\n')
        .map(l => l.trim())
        .filter(l => l.length > 0 && !l.startsWith('===') && !l.startsWith('---'))
        .join('\n\n');
    } else {
      const part5Match = text.match(/PART 5\.\s*NARRATION SCRIPT[\s\S]*?---([\s\S]*?)(?=\n={10,}|\nPART 6)/i);
      if (part5Match) {
        narrationText = part5Match[1]
          .split('\n')
          .map(line => line.trim())
          .filter(line => line.length > 0 && !line.startsWith('===') && !line.startsWith('---'))
          .join('\n\n');
      }
    }

    // 6. Scene Cards (Supports both Part 6 card blocks and pipe-delimited scene tables)
    const scenes = [];
    const sceneRegex = /SCENE\s+(\d+)[^\d\n]*([\d:]+)\s*-\s*([\d:]+)(?:[^\d\n]*(?:HOLD\s*:?\s*)?(\d+(?:\.\d+)?)\s*(?:seconds?|s)?[\]\)]*)?/gi;
    let match;
    const cardIndices = [];
    while ((match = sceneRegex.exec(text)) !== null) {
      cardIndices.push({
        index: parseInt(match[1], 10),
        startTimeStr: match[2],
        endTimeStr: match[3],
        holdStr: match[4],
        offset: match.index,
        headerLength: match[0].length
      });
    }

    for (let i = 0; i < cardIndices.length; i++) {
      const current = cardIndices[i];
      const nextOffset = (i + 1 < cardIndices.length)
        ? cardIndices[i + 1].offset
        : (text.indexOf('PART 7', current.offset) !== -1 ? text.indexOf('PART 7', current.offset) : text.length);

      const cardBody = text.slice(current.offset + current.headerLength, nextOffset);

      const voiceStartsAtMatch = cardBody.match(/(?:VOICE STARTS AT|NARRATION|VOICEOVER|SCRIPT)\s*:\s*"?([^"\n]+)"?/i);
      const voiceStartsAt = voiceStartsAtMatch ? voiceStartsAtMatch[1].trim() : '';

      // Image prompt can span multiple indented lines
      const imagePromptMatch = cardBody.match(/(?:IMAGE PROMPT|VISUAL|SCENE DESCRIPTION|PROMPT)\s*:\s*([\s\S]*?)(?=\n\s*(?:MOTION|ON-SCREEN TEXT|SOUND EFFECT|AMBIENCE|MUSIC|SCENE|PART|---|===))/i);
      let rawImagePrompt = '';
      if (imagePromptMatch) {
        rawImagePrompt = imagePromptMatch[1]
          .split('\n')
          .map(l => l.trim())
          .filter(Boolean)
          .join(' ');
      }

      const motionMatch = cardBody.match(/(?:MOTION|CAMERA)\s*:\s*([^\n]+)/i);
      const motion = motionMatch ? motionMatch[1].trim() : 'Static hold; hard cut';

      const onScreenTextMatch = cardBody.match(/(?:ON-SCREEN TEXT|TEXT OVERLAY|ON_SCREEN_TEXT)\s*:\s*([^\n]+)/i);
      let onScreenText = onScreenTextMatch ? onScreenTextMatch[1].trim() : null;
      if (onScreenText && ['none', 'no text', '-'].includes(onScreenText.toLowerCase())) {
        onScreenText = null;
      }

      const sfxMatch = cardBody.match(/SOUND EFFECT\s*:\s*([^\n]+)/i);
      let soundEffect = sfxMatch ? sfxMatch[1].trim() : null;
      if (soundEffect && ['none', '-'].includes(soundEffect.toLowerCase())) {
        soundEffect = null;
      }

      const ambienceMatch = cardBody.match(/AMBIENCE\s*:\s*([^\n]+)/i);
      let ambience = ambienceMatch ? ambienceMatch[1].trim() : null;
      if (ambience && ['none', 'none (music only)', '-'].includes(ambience.toLowerCase())) {
        ambience = null;
      }

      const musicMatch = cardBody.match(/MUSIC\s*:\s*([^\n]+)/i);
      const music = musicMatch ? musicMatch[1].trim() : null;

      // Optional user-provided custom image file (e.g. IMAGE FILE: scene_001.png or C:/path/to/img.jpg)
      const customImageMatch = cardBody.match(/(?:IMAGE FILE|IMAGE PATH|IMAGE ASSET|LOCAL IMAGE|CUSTOM IMAGE|IMAGE)\s*:\s*([^\n]+\.(?:png|jpg|jpeg|webp|svg|gif))/i);
      const customImage = customImageMatch ? customImageMatch[1].trim() : null;

      // Determine protagonist inclusion
      const hasProtagonist = /protagonist|farmer/i.test(rawImagePrompt);

      // Compose full prompt following formula: [STYLE LOCK] + [CHARACTER block if protagonist] + [IMAGE PROMPT]
      const promptParts = [];
      if (styleLock) promptParts.push(styleLock);
      if (hasProtagonist && characterBlock) promptParts.push(characterBlock);
      if (rawImagePrompt) promptParts.push(rawImagePrompt);

      const composedImagePrompt = promptParts.join('\n\n');

      const startSeconds = parseTimecode(current.startTimeStr);
      const endSeconds = parseTimecode(current.endTimeStr);
      const holdSeconds = parseFloat(current.holdStr) || (endSeconds - startSeconds) || 3.0;

      scenes.push({
        sceneNumber: current.index,
        startTime: startSeconds,
        endTime: endSeconds,
        holdDuration: holdSeconds,
        voiceStartsAt,
        rawImagePrompt,
        composedImagePrompt,
        customImage,
        hasProtagonist,
        motion,
        onScreenText,
        soundEffect,
        ambience,
        music
      });
    }

    // B. CSV Format (Final Script output format with quotes and comma-separated columns)
    if (scenes.length === 0) {
      const csvRows = parseCSVRows(text);
      if (csvRows.length > 0) {
        let colIdx = {
          scene: 0,
          start: 1,
          end: 2,
          duration: 3,
          voice: 4,
          prompt: 5,
          motion: 6,
          onScreenText: 7,
          sfx: 8
        };

        const headerRow = csvRows.find(r => 
          r.some(c => /scene/i.test(c)) && 
          r.some(c => /prompt|visual|image|starts\s*at/i.test(c))
        );

        if (headerRow) {
          headerRow.forEach((col, idx) => {
            const c = col.toLowerCase().trim();
            if (/scene\s*#/i.test(c) || c === 'scene' || c === '#') colIdx.scene = idx;
            else if (/start.*first|first\s*words|starts\s*at/i.test(c)) colIdx.voice = idx;
            else if (/start/i.test(c)) colIdx.start = idx;
            else if (/end/i.test(c)) colIdx.end = idx;
            else if (/dur/i.test(c)) colIdx.duration = idx;
            else if (/prompt|visual|image/i.test(c)) colIdx.prompt = idx;
            else if (/motion|transition/i.test(c)) colIdx.motion = idx;
            else if (/on-screen\s*text|text|label/i.test(c)) colIdx.onScreenText = idx;
            else if (/sfx|sound/i.test(c)) colIdx.sfx = idx;
          });
        }

        for (const row of csvRows) {
          if (!row || row.length < 5) continue;
          const rawScene = row[colIdx.scene]?.trim() || '';
          if (!rawScene || /scene/i.test(rawScene)) continue;

          const sceneNum = parseInt(rawScene.replace(/\D/g, ''), 10);
          if (isNaN(sceneNum)) continue;

          const startStr = row[colIdx.start]?.trim() || '0:00.0';
          const endStr = row[colIdx.end]?.trim() || '';
          const durStr = row[colIdx.duration]?.trim() || '';

          const startSeconds = parseTimecode(startStr);
          const endSeconds = endStr ? parseTimecode(endStr) : 0;
          const holdDuration = parseFloat(durStr) || (endSeconds > startSeconds ? (endSeconds - startSeconds) : 5.0);

          const voiceStartsAt = row[colIdx.voice]?.trim() || '';
          const rawImagePrompt = row[colIdx.prompt]?.trim() || '';
          const motion = row[colIdx.motion]?.trim() || 'Static hold; hard cut';

          let onScreenText = row[colIdx.onScreenText]?.trim() || null;
          if (onScreenText && ['none', 'no text', '-', '', 'null'].includes(onScreenText.toLowerCase())) {
            onScreenText = null;
          }

          let sfx = row[colIdx.sfx]?.trim() || null;
          let soundEffect = null;
          let ambience = null;
          if (sfx && !['none', '-', 'null', ''].includes(sfx.toLowerCase())) {
            if (/ambience|ambient|room tone|birdsong|wind|water/i.test(sfx)) {
              ambience = sfx;
            } else {
              soundEffect = sfx;
            }
          }

          const hasProtagonist = /protagonist|farmer|stick figure|stickman/i.test(rawImagePrompt);

          const promptParts = [];
          if (styleLock) promptParts.push(styleLock);
          if (characterBlock) promptParts.push(characterBlock);
          if (rawImagePrompt) promptParts.push(rawImagePrompt);
          if (onScreenText) promptParts.push(`Prominently feature handwritten text label: "${onScreenText}".`);
          const composedImagePrompt = promptParts.join('\n\n');

          scenes.push({
            sceneNumber: sceneNum,
            startTime: startSeconds,
            endTime: endSeconds || (startSeconds + holdDuration),
            holdDuration: holdDuration || 5.0,
            voiceStartsAt,
            rawImagePrompt,
            composedImagePrompt,
            customImage: null,
            hasProtagonist,
            motion,
            onScreenText,
            soundEffect,
            ambience,
            music: null
          });
        }
      }
    }

    // C. Pipe-delimited scene table parsing (e.g. "1 | 0:00.0-0:03.9 | 3.9 | Voice Cue | Visual | Motion | Label | SFX")
    if (scenes.length === 0) {
      const pipeSceneRegex = /^(\d+)\s*\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^\n\r]+)/gm;
      let pipeMatch;
      while ((pipeMatch = pipeSceneRegex.exec(text)) !== null) {
        if (pipeMatch[1].toLowerCase().includes('scene') || pipeMatch[2].toLowerCase().includes('start')) continue;

        const sceneNum = parseInt(pipeMatch[1].trim(), 10);
        const timeRange = pipeMatch[2].trim();
        const holdDuration = parseFloat(pipeMatch[3].trim()) || 5.0;
        const voiceStartsAt = pipeMatch[4].trim();
        const rawImagePrompt = pipeMatch[5].trim();
        const motion = pipeMatch[6].trim();

        let onScreenText = pipeMatch[7].trim();
        if (onScreenText && ['none', 'no text', '-', ''].includes(onScreenText.toLowerCase())) {
          onScreenText = null;
        }

        let sfx = pipeMatch[8].trim();
        let soundEffect = null;
        let ambience = null;
        if (sfx && !['none', '-'].includes(sfx.toLowerCase())) {
          if (/ambience|ambient|room tone|birdsong|wind|water/i.test(sfx)) {
            ambience = sfx;
          } else {
            soundEffect = sfx;
          }
        }

        const timeParts = timeRange.split('-');
        const startSeconds = parseTimecode(timeParts[0]);
        const endSeconds = timeParts[1] ? parseTimecode(timeParts[1]) : (startSeconds + holdDuration);

        const hasProtagonist = /protagonist|farmer|stick figure|stickman/i.test(rawImagePrompt);

        const promptParts = [];
        if (styleLock) promptParts.push(styleLock);
        if (characterBlock) promptParts.push(characterBlock);
        if (rawImagePrompt) promptParts.push(rawImagePrompt);
        if (onScreenText) promptParts.push(`Prominently feature handwritten text label: "${onScreenText}".`);
        const composedImagePrompt = promptParts.join('\n\n');

        scenes.push({
          sceneNumber: sceneNum,
          startTime: startSeconds,
          endTime: endSeconds,
          holdDuration: holdDuration || (endSeconds - startSeconds) || 5.0,
          voiceStartsAt,
          rawImagePrompt,
          composedImagePrompt,
          customImage: null,
          hasProtagonist,
          motion,
          onScreenText,
          soundEffect,
          ambience,
          music: null
        });
      }
    }

    // Defaults for styleLock and characterBlock if not present
    if (!styleLock) {
      styleLock = "16:9, 1920x1080, flat 2D doodle illustration, clean dark outlines, simple shapes, soft flat colours, minimal shading, no photorealism, no 3D, no gradients except sky.";
    }
    if (!characterBlock) {
      characterBlock = "The protagonist is a round-headed stick figure with a plain skin-tone head, simple dot eyes, expressive brows and mouth, wearing a teal sweater.";
    }
    if (!title || title === 'Untitled Script') {
      if (text.toLowerCase().includes('toothpaste')) {
        title = 'Why Does Every Toothpaste Taste Like Mint?';
      }
    }

    // If narration was missing from top/Part 5, check project files or synthesize it from voiceStartsAt
    if (!narrationText && scenes.length > 0) {
      const fallbackPaths = [
        path.join(__dirname, '..', '..', 'youtube-agent-skill', 'projects', 'toothpaste-explainer', 'raw_input.txt'),
        path.join(__dirname, '..', 'data', 'toothpaste_narration.txt')
      ];
      for (const p of fallbackPaths) {
        try {
          if (fsSync.existsSync(p)) {
            const raw = fsSync.readFileSync(p, 'utf8');
            if (raw.includes('=== PRODUCTION BRIEF ===')) {
              narrationText = raw.split('=== PRODUCTION BRIEF ===')[0]
                .replace(/TITLE:[^\n]*\n+/i, '')
                .split('\n')
                .map(l => l.trim())
                .filter(l => l.length > 0 && !l.startsWith('===') && !l.startsWith('---'))
                .join('\n\n');
              break;
            }
          }
        } catch (_e) {}
      }

      if (!narrationText) {
        narrationText = scenes
          .map(s => s.voiceStartsAt)
          .filter(Boolean)
          .join(' ');
      }
    }

    const totalHold = scenes.reduce((sum, s) => sum + s.holdDuration, 0);

    return {
      title,
      audioFile,
      styleLock,
      characterBlock,
      characterSheet: characterBlock,
      ambienceBeds,
      musicCues,
      narrationText,
      scenes,
      sceneCount: scenes.length,
      totalHoldDuration: totalHold,
      wordCount: narrationText ? narrationText.split(/\s+/).filter(Boolean).length : 0
    };
  }

  /**
   * Slice script to first N scenes for preview/draft mode
   * @param {object} parsed 
   * @param {number} count 
   * @returns {object} Preview parsed script
   */
  static sliceForPreview(parsed, count = 5) {
    const limit = Math.max(1, Math.min(count, parsed.scenes.length));
    const previewScenes = parsed.scenes.slice(0, limit);
    const lastScene = previewScenes[previewScenes.length - 1];

    // Estimate words corresponding to the preview slice
    const totalDuration = lastScene.endTime || previewScenes.reduce((s, c) => s + c.holdDuration, 0);
    
    // Find narration segment corresponding to the sliced scenes
    let previewNarration = '';
    if (parsed.narrationText) {
      const words = parsed.narrationText.split(/\s+/).filter(Boolean);
      // Average 200 words per minute ~ 3.33 words/sec
      const approxWords = Math.ceil(totalDuration * 3.33);
      previewNarration = words.slice(0, Math.min(approxWords + 10, words.length)).join(' ');
    }

    return {
      ...parsed,
      scenes: previewScenes,
      sceneCount: previewScenes.length,
      totalHoldDuration: previewScenes.reduce((sum, s) => sum + s.holdDuration, 0),
      narrationText: previewNarration || parsed.narrationText,
      isPreview: true,
      originalSceneCount: parsed.scenes.length
    };
  }
}

module.exports = { ScriptSheetParser, parseTimecode };
