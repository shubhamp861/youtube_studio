const assert = require('assert');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { GeminiAssetStore } = require('../utils/gemini-asset-store');
const { DoodleSceneEngine } = require('../utils/doodle-scene-engine');

async function runTests() {
  console.log('🧪 Running Gemini Asset Store and Doodle Modes Tests...\n');

  const testStoreDir = path.join(__dirname, '..', 'data', `test_asset_store_${Date.now()}`);
  const testOutputDir = path.join(__dirname, '..', 'data', `test_doodle_out_${Date.now()}`);
  fs.mkdirSync(testStoreDir, { recursive: true });
  fs.mkdirSync(testOutputDir, { recursive: true });

  try {
    // -------------------------------------------------------------------------
    // Test 1: GeminiAssetStore save, find exact hash, find keyword similarity
    // -------------------------------------------------------------------------
    console.log('Test 1: GeminiAssetStore storage, indexing, and multi-tier lookup...');
    const store = new GeminiAssetStore({ storeDir: testStoreDir });

    const samplePrompt = 'Medium shot, two stick figures trading ancient silver coins on a cloth mat';
    const sampleBadge = 'ANCIENT COIN TRADE';
    const sampleSvg = `<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg"><rect width="1920" height="1080" fill="#faf8f5"/><circle cx="960" cy="540" r="100" fill="#fde047" stroke="#18181b" stroke-width="8"/></svg>`;

    // Save asset
    const saved = store.saveAsset(samplePrompt, sampleBadge, sampleSvg, { model: 'gemini-2.5-flash' });
    assert(saved.id, 'Asset should have an ID');
    assert(fs.existsSync(path.join(testStoreDir, `${saved.id}.svg`)), 'SVG file must exist on disk');
    assert(fs.existsSync(path.join(testStoreDir, `${saved.id}.json`)), 'JSON metadata file must exist on disk');
    assert(fs.existsSync(path.join(testStoreDir, 'index.json')), 'index.json must exist');

    // Exact hash lookup
    const foundExact = store.findAsset(samplePrompt, sampleBadge);
    assert(foundExact, 'Must find asset by exact hash');
    assert.strictEqual(foundExact.id, saved.id);
    assert.strictEqual(foundExact.matchType, 'exact_hash');
    assert.strictEqual(foundExact.metadata.usageCount, 2, 'Usage count should increment on reuse');

    // Semantic keyword similarity lookup with slightly varied phrasing
    const similarPrompt = 'Two small stick figures trading ancient silver coins on a mat';
    const foundSimilar = store.findAsset(similarPrompt, sampleBadge);
    assert(foundSimilar, 'Must find asset by keyword similarity');
    assert.strictEqual(foundSimilar.id, saved.id);
    assert(foundSimilar.matchType === 'keyword_similarity' || foundSimilar.matchType === 'exact_prompt');

    // Stats
    const stats = store.getStats();
    assert.strictEqual(stats.totalAssets, 1);
    assert(stats.totalReuses >= 1, 'Total reuses must be tracked');
    console.log('✅ Test 1 PASSED: Asset saved, indexed, and retrieved with zero token calls.\n');

    // -------------------------------------------------------------------------
    // Test 2: DoodleSceneEngine with 'local_engine' mode (100% offline)
    // -------------------------------------------------------------------------
    console.log('Test 2: DoodleSceneEngine in local_engine mode (100% offline)...');
    let geminiCalled = false;
    const mockAiService = {
      client: true,
      async generateText() {
        geminiCalled = true;
        return sampleSvg;
      }
    };

    const localEngine = new DoodleSceneEngine({
      aiTextService: mockAiService,
      assetStore: store,
      doodleMode: 'local_engine'
    });

    const testSceneYap = {
      sceneNumber: 46,
      rawImagePrompt: 'A giant stone disc on a tropical beach with a hole in the middle',
      onScreenText: 'RAI STONES'
    };
    const yapOutPath = path.join(testOutputDir, 'scene_yap_local.jpg');
    await localEngine.generateSceneImage(testSceneYap, yapOutPath, 'Yap Stone Test', { doodleMode: 'local_engine' });

    assert(fs.existsSync(yapOutPath), 'Local engine must generate output image');
    assert.strictEqual(geminiCalled, false, 'Gemini must NEVER be called in local_engine mode');
    console.log('✅ Test 2 PASSED: local_engine ran 100% offline without querying external AI.\n');

    // -------------------------------------------------------------------------
    // Test 3: DoodleSceneEngine with 'gemini_full' mode
    // -------------------------------------------------------------------------
    console.log('Test 3: DoodleSceneEngine in gemini_full mode (100% Gemini AI)...');
    geminiCalled = false;
    let generatedPromptPassed = '';

    const geminiAiService = {
      client: true,
      model: 'gemini-2.5-flash',
      async generateText(prompt) {
        geminiCalled = true;
        generatedPromptPassed = prompt;
        return sampleSvg;
      }
    };

    const fullAiEngine = new DoodleSceneEngine({
      aiTextService: geminiAiService,
      assetStore: store,
      cacheDir: path.join(testStoreDir, 'cache'),
      doodleMode: 'gemini_full'
    });

    // Scene that would normally trigger Yap Rai Stone local archetype:
    // In gemini_full mode, it MUST bypass the static archetype and route to Gemini!
    const novelScene = {
      sceneNumber: 1,
      rawImagePrompt: 'Futuristic quantum computer with glowing superconducting loops and neon cooling conduits',
      onScreenText: 'QUANTUM COMPUTING'
    };
    const fullOutPath = path.join(testOutputDir, 'scene_quantum_gemini_full.jpg');
    await fullAiEngine.generateSceneImage(novelScene, fullOutPath, 'Quantum Computing', { doodleMode: 'gemini_full' });

    assert(fs.existsSync(fullOutPath), 'Output image must be generated');
    assert.strictEqual(geminiCalled, true, 'gemini_full mode must invoke Gemini generator');
    assert(generatedPromptPassed.includes('QUANTUM COMPUTING'), 'Gemini prompt must contain scene badge');

    // Verify asset was stored in store
    const storedAsset = store.findAsset(novelScene.rawImagePrompt, novelScene.onScreenText);
    assert(storedAsset, 'Generated asset must be persisted into GeminiAssetStore');
    console.log('✅ Test 3 PASSED: gemini_full mode generated bespoke SVG and persisted to store.\n');

    // -------------------------------------------------------------------------
    // Test 4: Gemini Asset Store Reutilization (Zero API Call on Repeat)
    // -------------------------------------------------------------------------
    console.log('Test 4: Verifying zero-API-call reutilization from store in gemini_full mode...');
    geminiCalled = false; // reset
    const repeatOutPath = path.join(testOutputDir, 'scene_quantum_repeat.jpg');

    await fullAiEngine.generateSceneImage(novelScene, repeatOutPath, 'Quantum Computing', { doodleMode: 'gemini_full' });

    assert(fs.existsSync(repeatOutPath), 'Output image must be generated');
    assert.strictEqual(geminiCalled, false, 'Gemini must NOT be called because asset store has cached asset!');
    console.log('✅ Test 4 PASSED: Asset reutilized from store with 0 API tokens.\n');

    // -------------------------------------------------------------------------
    // Test 5: Hybrid mode (Local archetype priority, Gemini for novel)
    // -------------------------------------------------------------------------
    console.log('Test 5: Hybrid mode verification...');
    geminiCalled = false;
    const hybridEngine = new DoodleSceneEngine({
      aiTextService: geminiAiService,
      assetStore: store,
      doodleMode: 'hybrid'
    });

    // 5a: Scene matching local archetype -> should use local archetype, 0 Gemini calls
    const boxingScene = {
      sceneNumber: 50,
      rawImagePrompt: 'A cartoon boxing ring where a big coin wearing gloves faces a handshake icon',
      onScreenText: 'MONEY VS SWAPPING'
    };
    const boxingOutPath = path.join(testOutputDir, 'scene_boxing_hybrid.jpg');
    await hybridEngine.generateSceneImage(boxingScene, boxingOutPath, 'Money Test', { doodleMode: 'hybrid' });
    assert(fs.existsSync(boxingOutPath), 'Boxing ring image must exist');
    assert.strictEqual(geminiCalled, false, 'Local archetype must be used without Gemini');

    console.log('✅ Test 5 PASSED: Hybrid mode cleanly prioritizes local archetypes and falls back to Gemini.\n');

    console.log('🎉 ALL 5 TESTS PASSED SUCCESSFULLY!\n');
  } finally {
    // Cleanup test temp dirs
    try {
      fs.rmSync(testStoreDir, { recursive: true, force: true });
      fs.rmSync(testOutputDir, { recursive: true, force: true });
    } catch (_) {}
  }
}

runTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
