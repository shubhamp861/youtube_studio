const path = require('path');
const fs = require('fs');
const assert = require('assert');
const sharp = require('sharp');
const { runFFmpeg, getMediaDuration } = require('../utils/ffmpeg');
const { ScriptSheetParser } = require('../utils/script-sheet-parser');
const { PromptProductionService } = require('../utils/prompt-production-service');

async function runTest() {
  console.log('--- Testing Director Mode: Custom Images, Voiceover Audio & Timeline Sync ---');

  const testDir = path.join(__dirname, 'temp_director_test');
  fs.mkdirSync(testDir, { recursive: true });

  const customAudioDir = path.join(__dirname, '..', 'data', 'custom_audio');
  const customScenesDir = path.join(__dirname, '..', 'data', 'custom_scenes');
  fs.mkdirSync(customAudioDir, { recursive: true });
  fs.mkdirSync(customScenesDir, { recursive: true });

  const testAudioFile = path.join(customAudioDir, 'director_test_voiceover.mp3');
  const testImg1 = path.join(customScenesDir, 'director_test_scene_1.jpg');
  const testImg2 = path.join(customScenesDir, 'director_test_scene_2.jpg');

  // 1. Generate 6-second test audio file
  await runFFmpeg([
    '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6',
    '-c:a', 'libmp3lame', '-b:a', '128k', testAudioFile
  ]);
  const audioDur = await getMediaDuration(testAudioFile);
  assert(Math.abs(audioDur - 6) < 0.5, 'Test audio should be ~6 seconds');
  console.log(`[PASS] Created test audio: ${audioDur.toFixed(2)}s`);

  // 2. Generate 2 test images with distinct colors
  await sharp({
    create: { width: 800, height: 600, channels: 3, background: { r: 255, g: 100, b: 100 } }
  }).jpeg().toFile(testImg1);

  await sharp({
    create: { width: 1200, height: 800, channels: 3, background: { r: 100, g: 100, b: 255 } }
  }).jpeg().toFile(testImg2);
  console.log('[PASS] Created test images in data/custom_scenes/');

  // 3. Script Sheet containing exact timestamps, audio file, and custom images
  const sampleSheet = `
TITLE: Ancient Jobs Director Cut
AUDIO FILE: director_test_voiceover.mp3

SCENE 1 [0:00 - 0:03] (Hold: 3s)
IMAGE FILE: director_test_scene_1.jpg
ON-SCREEN TEXT: PART 1: THE CAVE
SOUND EFFECT: none
AMBIENCE: none
MUSIC: none
PROMPT: A stickman looking confused

SCENE 2 [0:03 - 0:06] (Hold: 3s)
IMAGE FILE: director_test_scene_2.jpg
ON-SCREEN TEXT: PART 2: THE FIRE
SOUND EFFECT: none
AMBIENCE: none
MUSIC: none
PROMPT: A campfire in a cave
`;

  // 4. Test Parser
  const parsed = ScriptSheetParser.parse(sampleSheet);
  assert.strictEqual(parsed.title, 'Ancient Jobs Director Cut');
  assert.strictEqual(parsed.audioFile, 'director_test_voiceover.mp3');
  assert.strictEqual(parsed.scenes.length, 2);
  assert.strictEqual(parsed.scenes[0].customImage, 'director_test_scene_1.jpg');
  assert.strictEqual(parsed.scenes[0].startTime, 0);
  assert.strictEqual(parsed.scenes[0].endTime, 3);
  assert.strictEqual(parsed.scenes[0].holdDuration, 3);
  assert.strictEqual(parsed.scenes[1].customImage, 'director_test_scene_2.jpg');
  assert.strictEqual(parsed.scenes[1].startTime, 3);
  assert.strictEqual(parsed.scenes[1].endTime, 6);
  assert.strictEqual(parsed.scenes[1].holdDuration, 3);
  console.log('[PASS] ScriptSheetParser successfully extracted custom images, audio file, and timeline.');

  // 5. Test Production Service with zero AI calls
  const mockAiGenerator = {
    generateTTSAudio: () => { throw new Error('TTS should NOT be called when audio file provided'); },
    generateImage: () => { throw new Error('AI image generator should NOT be called when custom images provided'); }
  };

  const service = new PromptProductionService(null, {}, mockAiGenerator);
  const result = await service.produceFromPromptSheet(sampleSheet, {
    outputDir: testDir,
    includeAmbience: false,
    exactTimestamps: true
  });

  assert(result.success, 'Production should succeed');
  const videoFile = result.videoPath || result.finalVideoPath;
  assert(videoFile && fs.existsSync(videoFile), 'Final video MP4 must exist');

  const finalDur = await getMediaDuration(videoFile);
  console.log(`[PASS] Final video generated: ${videoFile} (Duration: ${finalDur.toFixed(2)}s)`);
  assert(Math.abs(finalDur - 6) < 1.0, `Video duration (${finalDur}s) should match audio duration (~6s)`);

  // Cleanup test artifacts
  try {
    if (fs.existsSync(videoFile)) fs.unlinkSync(videoFile);
    fs.unlinkSync(testAudioFile);
    fs.unlinkSync(testImg1);
    fs.unlinkSync(testImg2);
    fs.rmSync(testDir, { recursive: true, force: true });
  } catch (_e) {}

  console.log('=== ALL DIRECTOR MODE CUSTOM ASSET TESTS PASSED! ===');
}

runTest().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
