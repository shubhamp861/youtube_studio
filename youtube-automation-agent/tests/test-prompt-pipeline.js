const assert = require('assert');
const fs = require('fs').promises;
const path = require('path');
const { ScriptSheetParser } = require('../utils/script-sheet-parser');
const { PromptProductionService } = require('../utils/prompt-production-service');

async function runPromptPipelineTests() {
  console.log('🧪 Starting Prompt Pipeline Tests...');

  // 1. Test ScriptSheetParser
  console.log('\n🔍 Testing ScriptSheetParser parsing and extraction...');
  const samplePath = path.join(__dirname, '..', 'examples', 'sample-production-sheet.txt');
  const sampleContent = await fs.readFile(samplePath, 'utf8');

  const parsed = ScriptSheetParser.parse(sampleContent);
  assert(parsed.title.includes('Why Do We Pay With Money'), 'Title should be parsed');
  assert.strictEqual(parsed.scenes.length, 122, 'Should parse exactly 122 scenes');
  assert(parsed.wordCount > 1900, 'Should parse narration words');
  assert(parsed.ambienceBeds.length >= 5, 'Should parse 5 ambience beds');
  assert(parsed.styleLock, 'Should parse style lock');
  assert(parsed.characterBlock, 'Should parse character block');
  console.log(`✅ ScriptSheetParser: Successfully parsed ${parsed.scenes.length} scenes, ${parsed.wordCount} words, ${parsed.ambienceBeds.length} ambience beds.`);

  // 2. Test sliceForPreview
  console.log('\n🔍 Testing sliceForPreview (5 scenes)...');
  const preview5 = ScriptSheetParser.sliceForPreview(parsed, 5);
  assert.strictEqual(preview5.scenes.length, 5, 'Preview should have 5 scenes');
  assert(preview5.totalHoldDuration > 0, 'Total hold duration should be calculated');
  assert(preview5.narrationText.length > 0, 'Preview narration should be sliced proportionally');
  console.log(`✅ Sliced preview: 5 scenes, hold ${preview5.totalHoldDuration}s, narration word count: ${preview5.narrationText.split(/\s+/).length}.`);

  // 3. Test PromptProductionService with synthetic/fast preview run
  console.log('\n🔍 Testing PromptProductionService execution pipeline in preview mode (3 scenes)...');
  const service = new PromptProductionService(null, null, null, {
    logger: {
      info: () => {},
      success: (m) => console.log('   [Service Success]', m),
      warn: (m) => console.log('   [Service Warn]', m),
      error: (m) => console.error('   [Service Error]', m)
    }
  });

  const progressEvents = [];
  const preview3Sheet = sampleContent; // Pass full text, specify sceneLimit 3
  const result = await service.produceFromPromptSheet(preview3Sheet, {
    previewMode: true,
    sceneLimit: 3,
    includeAmbience: true,
    onProgress: (stage, percent) => {
      progressEvents.push({ stage, percent });
    }
  });

  assert(result.success, 'Production should succeed');
  assert(result.productionId, 'Production ID should exist');
  assert.strictEqual(result.sceneCount, 3, 'Should produce 3 scenes');
  assert(result.videoPath, 'Should output video file path');
  assert(result.audioPath, 'Should output audio file path');

  const videoStat = await fs.stat(result.videoPath);
  assert(videoStat.size > 0, 'Generated video should have non-zero size');
  console.log(`✅ Video file verified: ${result.videoPath} (${Math.round(videoStat.size / 1024)} KB)`);
  console.log(`✅ Audio file verified: ${result.audioPath}`);
  console.log(`✅ Progress stages captured: ${progressEvents.map(p => p.stage).join(' -> ')}`);

  console.log('\n🎉 ALL PROMPT PIPELINE TESTS PASSED!\n');
}

if (require.main === module) {
  runPromptPipelineTests().catch(err => {
    console.error('❌ Prompt pipeline test failed:', err);
    process.exit(1);
  });
}

module.exports = { runPromptPipelineTests };
