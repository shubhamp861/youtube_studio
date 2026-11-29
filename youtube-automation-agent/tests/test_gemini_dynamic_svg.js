const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { DoodleSceneEngine } = require('../utils/doodle-scene-engine');

async function testDynamicGeminiSvg() {
  console.log('Testing Gemini Dynamic SVG Generator...');

  const mockValidSvg = `
<svg width="1920" height="1080" viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#faf8f5"/>
  <circle cx="960" cy="540" r="100" fill="#fde047" stroke="#18181b" stroke-width="10"/>
  <text x="960" y="560" font-size="40" text-anchor="middle">TEST SVG</text>
</svg>`;

  const mockAiService = {
    client: true,
    gemini: true,
    async generateText(prompt) {
      return '```xml\n' + mockValidSvg + '\n```';
    }
  };

  const tempCacheDir = path.join(__dirname, '..', 'data', 'test_svg_cache_' + Date.now());
  const engine = new DoodleSceneEngine({
    aiTextService: mockAiService,
    cacheDir: tempCacheDir
  });

  const testScene = {
    sceneNumber: 999,
    rawImagePrompt: 'A floating transparent crystal prism refracting rainbow light beams onto a polished marble floor',
    onScreenText: 'PRISM REFRACTION'
  };

  const tempOut = path.join(tempCacheDir, 'test_output.jpg');

  // 1. Generate image using dynamic AI service
  await engine.generateSceneImage(testScene, tempOut, 'Future Tech');
  assert(fs.existsSync(tempOut), 'Output JPEG should exist');
  console.log('✅ Generated dynamic SVG converted to JPEG successfully');

  // 2. Verify cache file was written
  const files = fs.readdirSync(tempCacheDir).filter(f => f.endsWith('.svg'));
  assert(files.length === 1, 'Exactly one cached SVG should exist');
  console.log('✅ Cache file written successfully:', files[0]);

  // 3. Test malformed response fallback
  const mockFailingAi = {
    client: true,
    async generateText() {
      return 'Invalid XML without tags';
    }
  };
  const fallbackEngine = new DoodleSceneEngine({
    aiTextService: mockFailingAi,
    cacheDir: tempCacheDir
  });
  const fallbackOut = path.join(tempCacheDir, 'fallback_output.jpg');
  await fallbackEngine.generateSceneImage(testScene, fallbackOut, 'Future Tech');
  assert(fs.existsSync(fallbackOut), 'Fallback JPEG should exist');
  console.log('✅ Graceful fallback to Casually Explained host on AI error passed');

  // Cleanup
  fs.rmSync(tempCacheDir, { recursive: true, force: true });
  console.log('✅ All Gemini Dynamic SVG unit tests PASSED!');
}

testDynamicGeminiSvg().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
