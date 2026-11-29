const sharp = require('sharp');
const fs = require('fs').promises;
const fsSync = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Logger } = require('./logger');
const { AITextService } = require('./ai-text-service');
const { GeminiAssetStore } = require('./gemini-asset-store');

function escapeXml(unsafe) {
  return String(unsafe || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

class DoodleSceneEngine {
  constructor(options = {}) {
    this.width = options.width || 1920;
    this.height = options.height || 1080;
    this.logger = options.logger || new Logger('DoodleSceneEngine');
    this.aiTextService = options.aiTextService || (options.credentials ? new AITextService(options.credentials) : new AITextService());
    this.doodleMode = options.doodleMode || 'hybrid';
    this.cacheDir = options.cacheDir || path.join(__dirname, '..', 'data', 'svg_cache');
    try {
      fsSync.mkdirSync(this.cacheDir, { recursive: true });
    } catch (_) {}
    this.assetStore = options.assetStore || new GeminiAssetStore({
      storeDir: options.assetStoreDir || path.join(__dirname, '..', 'data', 'gemini_asset_store'),
      logger: this.logger
    });
  }

  cleanSvgResponse(raw) {
    if (!raw) return '';
    let text = raw.trim();
    if (text.startsWith('```')) {
      text = text.replace(/^```(?:xml|svg)?\s*/i, '');
      text = text.replace(/\s*```$/i, '');
    }
    const svgStart = text.indexOf('<svg');
    const svgEnd = text.lastIndexOf('</svg>');
    if (svgStart !== -1 && svgEnd !== -1) {
      return text.slice(svgStart, svgEnd + 6);
    }
    return text;
  }

  async generateDynamicGeminiSvg(scene, globalTitle = '') {
    const promptText = scene.rawImagePrompt || scene.voiceStartsAt || scene.prompt || '';
    const badgeText = (scene.onScreenText && scene.onScreenText !== 'none') ? scene.onScreenText : (globalTitle || `SCENE ${scene.sceneNumber || 1}`);

    // 1. Check local Gemini Asset Store first (reutilize without asking Gemini!)
    if (this.assetStore) {
      const cached = this.assetStore.findAsset(promptText, badgeText);
      if (cached && cached.svg) {
        this.logger.info(`[Dynamic SVG] Reutilizing stored Gemini asset ${cached.id} (${cached.matchType}) for "${badgeText}" (Zero API calls)`);
        return cached.svg;
      }
    }

    // Secondary file cache check
    const hash = crypto.createHash('sha256').update(`${promptText}::${badgeText}`).digest('hex');
    const cachePath = path.join(this.cacheDir, `${hash}.svg`);
    try {
      if (fsSync.existsSync(cachePath)) {
        this.logger.info(`[Dynamic SVG] Cache hit for "${badgeText}"`);
        return fsSync.readFileSync(cachePath, 'utf8');
      }
    } catch (_) {}

    const systemPrompt = `You are an expert 2D doodle animator and SVG artist specializing in the visual style of YouTube channels like 'Casually Explained' and 'MinutePhysics'.

Generate a complete, valid, standalone 1920x1080 SVG document illustrating this scene.

SCENE DESCRIPTION:
${promptText}

ON-SCREEN TITLE / BADGE:
${badgeText}

STRICT DESIGN RULES:
1. CANVAS: width="1920" height="1080" viewBox="0 0 1920 1080" xmlns="http://www.w3.org/2000/svg"
2. BACKGROUND: Clean off-white paper canvas: <rect width="1920" height="1080" fill="#faf8f5"/>
3. ART STYLE:
   - Minimalist 2D doodle illustration.
   - Clean black ink outlines (stroke="#18181b", stroke-width="8" to "14", stroke-linecap="round").
   - Flat colors, NO 3D rendering, NO photorealism.
   - Color palette: Cream (#fffdf5), Slate/Navy (#1e293b, #0284c7), Teal (#0d9488), Amber/Gold (#fde047, #f59e0b), Orange accent (#ea580c), Coral Red (#ef4444).
4. CHARACTERS: If stick figures are needed, use the classic Casually Explained style:
   - Round clean head (<circle r="60" to "120" fill="#fffdf5" stroke="#18181b" stroke-width="10"/>).
   - Inquisitive arched eyebrow, knowing eye, wry smirk grin.
   - Hand gesturing or pointing with raised index finger if explaining.
5. NO WALLS OF PROMPT TEXT: Never display paragraphs of prompt text on screen! Only draw visual props, diagrams, icons, arrows, speech/thought bubbles, or short labels (1-3 words).
6. BADGE: At bottom center, render:
   <g transform="translate(960, 970)"><rect x="-360" y="-45" width="720" height="90" rx="20" fill="rgba(15, 23, 42, 0.92)" stroke="#f59e0b" stroke-width="4"/><text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="36" fill="#ffffff" text-anchor="middle">${escapeXml(badgeText.toUpperCase())}</text></g>
7. FORMAT: Return ONLY valid SVG markup starting with <svg and ending with </svg>. Do not wrap in markdown code blocks.`;

    this.logger.info(`[Dynamic SVG] Requesting custom SVG from Gemini for: "${badgeText}"`);
    const rawResponse = await this.aiTextService.generateText(systemPrompt, {
      maxTokens: 4096,
      temperature: 0.2
    });

    const svg = this.cleanSvgResponse(rawResponse);
    if (!svg || !svg.includes('<svg') || !svg.includes('</svg>')) {
      throw new Error('Gemini response did not contain valid SVG markup');
    }

    // Validate SVG with sharp
    await sharp(Buffer.from(svg)).metadata();

    // Persist to Gemini Asset Store for permanent local reuse across videos
    if (this.assetStore) {
      try {
        this.assetStore.saveAsset(promptText, badgeText, svg, {
          model: this.aiTextService.model || 'gemini-2.5-flash'
        });
      } catch (storeErr) {
        this.logger.warn(`Failed to store generated SVG in GeminiAssetStore: ${storeErr.message}`);
      }
    }

    try {
      fsSync.writeFileSync(cachePath, svg, 'utf8');
    } catch (_) {}

    return svg;
  }

  /**
   * Main entry point to generate a 2D doodle scene asset for a scene card.
   * Supports 3 Illustration Modes:
   *  - 'hybrid' (Default): Local hand-crafted archetypes for known physical scenes, Gemini for novel scenes, Casually Explained host fallback
   *  - 'gemini_full': 100% Gemini AI mode that skips local static archetypes, checks local asset store, and creates bespoke SVGs
   *  - 'local_engine': 100% offline local vector engine (zero external API calls)
   */
  async generateSceneImage(scene, outputPath, globalTitle = '', options = {}) {
    const doodleMode = options.doodleMode || this.doodleMode || 'hybrid';
    let svg = null;

    if (doodleMode === 'gemini_full') {
      // 100% Gemini AI mode: skips local static archetypes, utilizes local asset store first, then queries Gemini
      if (this.aiTextService && (this.aiTextService.client || this.aiTextService.gemini)) {
        try {
          svg = await this.generateDynamicGeminiSvg(scene, globalTitle);
        } catch (err) {
          this.logger.warn(`Gemini dynamic SVG failed in gemini_full mode for scene ${scene.sceneNumber || ''}: ${err.message}. Using Casually Explained host fallback.`);
          svg = this.renderGeneralExplainerScene(scene, globalTitle);
        }
      } else {
        this.logger.warn(`Gemini client not initialized for gemini_full mode. Using Casually Explained host.`);
        svg = this.renderGeneralExplainerScene(scene, globalTitle);
      }
    } else if (doodleMode === 'local_engine') {
      // 100% Offline local vector engine: purely local archetypes and Casually Explained vector engine, zero API calls
      svg = this.renderSceneSvg(scene, globalTitle);
    } else {
      // Hybrid mode (Default / Recommended): local archetypes for known physical scenes, Gemini for novel scenes
      const localSvg = this.renderSceneSvg(scene, globalTitle);
      const isFallback = localSvg.includes('id="paperVignette"');

      if (isFallback && this.aiTextService && (this.aiTextService.client || this.aiTextService.gemini)) {
        try {
          svg = await this.generateDynamicGeminiSvg(scene, globalTitle);
        } catch (err) {
          this.logger.warn(`Gemini dynamic SVG failed for scene ${scene.sceneNumber || ''}: ${err.message}. Using Casually Explained host fallback.`);
          svg = localSvg;
        }
      } else {
        svg = localSvg;
      }
    }

    const buffer = Buffer.from(svg);
    const isJpg = outputPath.endsWith('.jpg') || outputPath.endsWith('.jpeg');
    if (isJpg) {
      await sharp(buffer)
        .jpeg({ quality: 92 })
        .toFile(outputPath);
    } else {
      await sharp(buffer)
        .png({ compressionLevel: 6 })
        .toFile(outputPath);
    }
    return outputPath;
  }

  /**
   * Determine scene layout and render complete 1920x1080 SVG
   */
  renderSceneSvg(scene, globalTitle) {
    const p = (scene.rawImagePrompt || '').toLowerCase();
    const onScreenText = (scene.onScreenText || '').toLowerCase();
    const title = (globalTitle || '').toLowerCase();

    // Pure Casually Explained Host Figure (User Screenshot 1)
    if (p.includes('host') || p.includes('narrator') || p.includes('presenter') || (p.includes('pointing') && p.includes('smirk')) || p.includes('speaking to audience') || p.includes('intro stick figure') || p.includes('casually explained host')) {
      return this.renderPureCasuallyExplainedHostScene(scene, globalTitle);
    }

    // 1. Signature physical action archetypes (100% semantic matching, zero hardcoded scene numbers)
    // Deadpan Protagonist / Pained Face / Finger to Lips
    if (p.includes('deadpan') || p.includes('pained face') || p.includes('holding a banknote beside his mouth') || p.includes('holding a crumpled banknote') || p.includes('finger to his lips')) {
      return this.renderCharacterDeadpanThoughtScene(scene);
    }
    // Yap Island Giant Rai Stone Disc on Beach (Checked before pocket to prevent false triggers from thought bubbles)
    if (p.includes('stone disc') || p.includes('rai stone') || p.includes('yap') || (p.includes('beach') && p.includes('stone')) || p.includes('limestone')) {
      return this.renderYapRaiStoneScene(scene);
    }
    if (!p.includes('stone disc') && !p.includes('rai stone') && p.includes('pocket') && (p.includes('phone') || p.includes('banknote') || p.includes('wallet') || p.includes('peeking') || (p.includes('jeans') && !p.includes('thought bubble')))) {
      return this.renderScene1PocketCloseUp(scene);
    }
    if (p.includes('top-down') && p.includes('table')) {
      return this.renderScene2TableTopDown(scene);
    }
    if ((p.includes('handing') || p.includes('paying')) && (p.includes('banknote') || p.includes('cash') || p.includes('bill')) && (p.includes('counter') || p.includes('seller') || p.includes('stall'))) {
      return this.renderScene3ChaiStallTransaction(scene);
    }
    if ((p.includes('hands passing') || p.includes('handing')) && (p.includes('glass of tea') || p.includes('steaming glass') || (p.includes('glass') && p.includes('tea')))) {
      return this.renderScene4TeaGlassCloseUp(scene);
    }
    if (p.includes('sipping') && (p.includes('tea') || p.includes('chai') || p.includes('coffee') || p.includes('thought bubble'))) {
      return this.renderScene5SippingTeaThought(scene);
    }
    if (p.includes('split screen') && (p.includes('tea') || p.includes('paper') || p.includes('versus') || p.includes('vs'))) {
      return this.renderSplitScreenTeaVsPaper(scene);
    }
    if ((p.includes('dusk') || p.includes('at night') || p.includes('twilight')) && (p.includes('lantern') || p.includes('stall') || p.includes('street') || p.includes('chai'))) {
      return this.renderNightLanternChaiStreetScene(scene);
    }

    // QR Code Stand & Digital Phone Payments
    if (p.includes('qr code') || p.includes('qr') || (p.includes('phone') && (p.includes('stream') || p.includes('zipping') || p.includes('digital coin')))) {
      return this.renderQrDigitalPayScene(scene);
    }

    // POW Camp Cigarette Economy
    if (p.includes('prisoner-of-war') || p.includes('camp yard') || p.includes('cigarettes like a coin') || p.includes('barracks') || (p.includes('grey clothes') && p.includes('blanket'))) {
      return this.renderPowCampEconomyScene(scene);
    }

    // Bank Run / Panic Queue outside Classical Bank
    if (p.includes('queue') && (p.includes('bank') || p.includes('worried stick figures') || p.includes('notes outside'))) {
      return this.renderBankRunQueueScene(scene);
    }

    // Wooden Ruler Measurement / Scale of Value
    if (p.includes('ruler') || p.includes('wooden ruler') || p.includes('price tags hanging from a clothesline')) {
      return this.renderRulerMeasurementScene(scene);
    }

    // Bank Vault / Safe Deposit Storage
    if (p.includes('vault') || p.includes('safe deposit') || p.includes('deposit window') || (p.includes('gold') && p.includes('stored safely'))) {
      return this.renderBankVaultSafetyScene(scene);
    }

    // Yap Island Giant Rai Stone Disc on Beach
    if (p.includes('stone disc') || p.includes('rai stone') || p.includes('tropical beach') || p.includes('limestone')) {
      return this.renderYapRaiStoneScene(scene);
    }

    // Blacksmith Coin Mint / Anvil & Hammer Stamping
    if (p.includes('anvil') || p.includes('stamping') || p.includes('turban') || p.includes('throne') || p.includes('minting') || (p.includes('ruler') && p.includes('throne'))) {
      return this.renderBlacksmithCoinMintScene(scene);
    }

    // Cowrie Shells / Salt Scoops / Cattle Commodity Money
    if (p.includes('cowrie') || p.includes('shells') || (p.includes('cow') && p.includes('stall')) || p.includes('cart overloaded with sacks') || p.includes('salt with a scoop')) {
      return this.renderCowrieShellsBeachScene(scene);
    }

    // Desk Overwhelmed with Notebooks, Sticky Notes & Math
    if (p.includes('buried in notebooks') || p.includes('sticky notes')) {
      return this.renderDeskOverwhelmedScene(scene);
    }

    // Price Web / Multi-Good Network Grid
    if (p.includes('10-by-10') || p.includes('dense web') || p.includes('scattered on cream') || p.includes('collapsing like tangled')) {
      return this.renderPriceWebScene(scene);
    }

    // Balance Scale with Weighing Pans
    if (p.includes('balance scale') || (p.includes('scale') && (p.includes('pan') || p.includes('sandal') || p.includes('weighing')))) {
      return this.renderCoinsScaleScene(scene);
    }

    // Cobbler's Workshop & Ragged Broken Sandals
    if (p.includes('cobbler') || p.includes('ragged sandals') || (p.includes('sandal') && p.includes('bench')) || p.includes('barefoot')) {
      return this.renderArtisanWorkshopScene(scene);
    }

    // Potter's Yard & Terracotta Pots
    if (p.includes('potter') || p.includes('clay pot')) {
      return this.renderPottersYardScene(scene);
    }

    // Ancient Village (Mud Huts, Sunrise, Farmer with Wheat Sack)
    if (p.includes('mud huts') || p.includes('wheat sack') || p.includes('sack of wheat') || (p.includes('ancient village') && p.includes('sunrise')) || p.includes('hens on dirt paths')) {
      return this.renderAncientVillageScene(scene);
    }

    // Checklist on Parchment
    if (p.includes('checkbox') || p.includes('checklist')) {
      return this.renderChecklistParchmentScene(scene);
    }

    // Venn Diagram with Overlapping Circles
    if (p.includes('venn') || p.includes('overlapping circles')) {
      return this.renderVennDiagramScene(scene);
    }

    // Two Figures Barter Swap (Mango & Hat)
    if (p.includes('two stick figures facing each other') || p.includes('exchanging a mango') || p.includes('two hands exchanging') || p.includes('mango-for-hat') || (p.includes('meeting in the middle') && p.includes('bridge'))) {
      return this.renderTwoFiguresBarterScene(scene);
    }

    // Winding Dirt Path & Signpost (Walking Backwards into History)
    if (p.includes('winding dirt path') || p.includes('walking backwards') || p.includes('signpost') || p.includes('fork in a dusty road') || p.includes('stepping off')) {
      return this.renderWindingPathScene(scene);
    }

    // Unrolling Timeline Strip Ribbon
    if (p.includes('timeline strip') || p.includes('horizontal strip')) {
      return this.renderTimelineStripScene(scene);
    }

    // Spotlight Center Circle on Pedestal
    if (p.includes('spotlight') || (p.includes('circle of small stick figures') && p.includes('glowing pack'))) {
      return this.renderSpotlightCenterScene(scene);
    }

    // Magnifying Glass Inspection
    if (p.includes('magnifying glass') || p.includes('monocle')) {
      return this.renderMagnifyingGlassInspectionScene(scene);
    }

    // Vegetable Market Cart
    if (p.includes('vegetable seller') || p.includes('cart of tomatoes')) {
      return this.renderVegetableMarketScene(scene);
    }

    // Crowded Market Street / Lane
    if (p.includes('crowded lane') || p.includes('crowd of small stick figures') || p.includes('bustling market') || p.includes('thousands of tiny stick figures')) {
      return this.renderCrowdedMarketStreetScene(scene);
    }

    // Deadpan Protagonist / Pained Tea Seller Thought
    if (p.includes('deadpan') || p.includes('pained face') || p.includes('holding a banknote beside his mouth') || p.includes('holding a crumpled banknote') || p.includes('finger to his lips')) {
      return this.renderCharacterDeadpanThoughtScene(scene);
    }

    // 3. Universal Multi-Domain Archetypes (Amazon / E-commerce / Tech / Science)
    if (p.includes('unboxing') || p.includes('unbox') || (p.includes('customer') && p.includes('smile')) || p.includes('open box')) {
      return this.renderCustomerUnboxingScene(scene);
    }
    if (p.includes('delivery') || p.includes('courier') || p.includes('van') || p.includes('doorstep') || p.includes('parcel')) {
      return this.renderDeliveryDoorstepScene(scene);
    }
    if (p.includes('warehouse') || p.includes('fulfillment') || p.includes('pallet') || p.includes('forklift')) {
      return this.renderAmazonWarehouseScene(scene);
    }
    if (p.includes('server') || p.includes('cloud') || p.includes('coding') || p.includes('developer') || p.includes('software') || p.includes('datacenter')) {
      return this.renderCodingDatacenterScene(scene);
    }
    if (p.includes('growth') || p.includes('revenue') || p.includes('profit') || p.includes('chart') || p.includes('graph') || p.includes('stocks') || p.includes('sales')) {
      return this.renderBusinessGrowthScene(scene);
    }
    if (p.includes('robot') || p.includes('factory') || p.includes('automation') || p.includes('assembly')) {
      return this.renderFactoryAssemblyScene(scene);
    }
    if (p.includes('science') || p.includes('laboratory') || p.includes('lab') || p.includes('dna') || p.includes('microscope')) {
      return this.renderScienceLabScene(scene);
    }
    if (p.includes('space') || p.includes('rocket') || p.includes('satellite') || p.includes('planet') || p.includes('astronaut')) {
      return this.renderSpaceRocketScene(scene);
    }
    if (p.includes('mobile app') || p.includes('smartphone app') || p.includes('buy now') || /\bcart\b/i.test(p) || p.includes('shopping cart') || p.includes('add to cart') || p.includes('checkout') || p.includes('1-click') || p.includes('ecommerce')) {
      return this.renderDeviceAppInterfaceScene(scene);
    }
    if (p.includes('problem') || p.includes('dilemma') || p.includes('versus') || p.includes('tradeoff')) {
      return this.renderDilemmaProblemScene(scene);
    }
    if (p.includes('eureka') || p.includes('breakthrough') || p.includes('lightbulb') || p.includes('genius')) {
      return this.renderConceptLightbulbScene(scene);
    }
    if (p.includes('global') || p.includes('supply chain') || p.includes('cargo') || p.includes('freight')) {
      return this.renderGlobalSupplyChainScene(scene);
    }

    // 4. Backwards compatibility legacy archetypes
    if (p.includes('official story') || p.includes('history book') || p.includes('storybook') || (p.includes('feather') && (p.includes('title') || p.includes('parchment')))) {
      return this.renderOfficialStoryScene(scene);
    }
    if (p.includes('sofa') || p.includes('couch') || p.includes('living room') || p.includes('appliances') || p.includes('microwave') || p.includes('modern life')) {
      return this.renderLivingRoomAppliancesScene(scene);
    }
    if (p.includes('washing machine') || p.includes('laundry')) {
      return this.renderWashingMachineScene(scene);
    }
    if (p.includes('caveman') || p.includes('hunter') || p.includes('spear') || p.includes('ancient human')) {
      return this.renderCavemanScene(scene);
    }
    if (p.includes('clock') && p.includes('chained')) {
      return this.renderClockChainedScene(scene);
    }
    if (p.includes('balance scale') || (p.includes('scale') && p.includes('pan'))) {
      return this.renderCoinsScaleScene(scene);
    }
    if (p.includes('barter') || p.includes('swap') || p.includes('grain')) {
      return this.renderBarterMarketScene(scene);
    }

    // Cartoon Boxing Ring: Big Coin with Gloves vs Wobbling Handshake
    if (p.includes('boxing ring') || (p.includes('boxing') && p.includes('coin')) || (p.includes('gloves') && p.includes('coin'))) {
      return this.renderBoxingRingCoinVsSwapScene(scene);
    }

    // Ancient India Market Mat with Punch-Marked Silver Coins
    if ((p.includes('market mat') || p.includes('mat')) && (p.includes('punched') || p.includes('silver') || p.includes('coin') || p.includes('india')) || (p.includes('earliest coins') && p.includes('india'))) {
      return this.renderMarketMatCoinsScene(scene);
    }

    // Opposite Cliffs Joined by Suspension Bridge with Coin in Center (Money as Middleman)
    if ((p.includes('cliff') || p.includes('cliffs')) && (p.includes('bridge') || p.includes('gap') || p.includes('opposite')) || (p.includes('middleman') && p.includes('bridge'))) {
      return this.renderCliffBridgeMiddlemanScene(scene);
    }

    // Glass Jar Store of Value (Time & Sun Stored in Jar)
    if (p.includes('jar') && (p.includes('clock') || p.includes('sun') || p.includes('coin') || p.includes('stored') || p.includes('calendar') || p.includes('work'))) {
      return this.renderJarStoreOfValueScene(scene);
    }

    // Song Dynasty Ancient China Paper Money & Heavy Coin Strings
    if (p.includes('song dynasty') || p.includes('chinese market') || (p.includes('receipt') && (p.includes('deposit') || p.includes('string') || p.includes('clerk'))) || p.includes('square-holed coins')) {
      return this.renderAncientChinaMarketReceiptScene(scene);
    }

    // Classroom Chalkboard Diagram (Economist & Taxes / Social Agreement)
    if (p.includes('chalkboard') || (p.includes('tax') && (p.includes('form') || p.includes('economist')))) {
      return this.renderChalkboardDiagramScene(scene);
    }

    // Snowball Rolling Down Hill / Network Effect
    if (p.includes('snowball') || (p.includes('snow') && p.includes('rolling'))) {
      return this.renderSnowballHillScene(scene);
    }

    // Stepping Stones Across Stream
    if (p.includes('stepping stone') || p.includes('stepping stones') || (p.includes('stones') && p.includes('stream'))) {
      return this.renderSteppingStonesStreamScene(scene);
    }

    // Three Circles in a Row with Stopwatch (Three Functions of Money)
    if (p.includes('three empty circles') || (p.includes('circles') && p.includes('stopwatch'))) {
      return this.renderThreeCirclesStopwatchScene(scene);
    }

    // Perishable Fruit Shrinking & Decaying over Time
    if (p.includes('shrinking wealth') || (p.includes('fruit') && (p.includes('shrinking') || p.includes('decay') || p.includes('brown core')))) {
      return this.renderPerishableFruitDecayScene(scene);
    }

    // Drawer with Sleeping Banknote Safe from Decay
    if (p.includes('drawer') && (p.includes('banknote') || p.includes('sleeping') || p.includes('note'))) {
      return this.renderDrawerSleepingMoneyScene(scene);
    }

    // Open Palm Holding Note with Stick Figure Halo (Agreement is Money)
    if (p.includes('open palm') || (p.includes('halo') && p.includes('banknote')) || (p.includes('palm') && p.includes('banknote'))) {
      return this.renderOpenPalmNoteHaloScene(scene);
    }

    // 5. Default Casually Explained Host Explainer Scene (Image 5 style, zero raw prompt dump)
    return this.renderGeneralExplainerScene(scene, globalTitle);
  }

  /* ========================================================================= */
  /*  SCENE 1: Pocket with folded banknote, phone, teal sweater, morning street */
  /* ========================================================================= */
  renderScene1PocketCloseUp(scene) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <!-- Warm morning street background (soft focus) -->
  <rect width="1920" height="1080" fill="#fef3c7"/>
  <!-- Street horizon & distant buildings -->
  <rect y="400" width="1920" height="680" fill="#fde68a" opacity="0.6"/>
  <!-- Chai stall awning with orange accent on upper left -->
  <path d="M0,0 L700,0 L620,180 L0,180 Z" fill="#ea580c" stroke="#1e293b" stroke-width="7"/>
  <path d="M120,0 L200,180 M320,0 L380,180 M520,0 L560,180" stroke="#fed7aa" stroke-width="8"/>
  <!-- Distant parked scooter silhouette -->
  <g transform="translate(1420, 420) scale(0.7)" opacity="0.45">
    <circle cx="50" cy="120" r="35" fill="none" stroke="#1e293b" stroke-width="10"/>
    <circle cx="220" cy="120" r="35" fill="none" stroke="#1e293b" stroke-width="10"/>
    <path d="M50,120 L110,70 L190,70 L220,120 M120,70 L140,20 L160,20" stroke="#1e293b" stroke-width="10" fill="none"/>
  </g>

  <!-- Large Close-up on Protagonist Hip / Jeans Pocket -->
  <g transform="translate(680, 260)">
    <!-- Teal Sweater Hem -->
    <path d="M-200,0 L600,0 L580,240 L-180,240 Z" fill="#0d9488" stroke="#18181b" stroke-width="9"/>
    <!-- Brown Satchel Strap diagonally across -->
    <path d="M-190,0 L180,240 L240,240 L-140,0 Z" fill="#78350f" stroke="#18181b" stroke-width="8"/>
    <!-- Blue Jeans Body -->
    <path d="M-180,240 L580,240 L540,820 L-140,820 Z" fill="#1e3a8a" stroke="#18181b" stroke-width="9"/>

    <!-- Front Pocket Arc -->
    <path d="M-40,320 Q120,290 320,380" stroke="#f59e0b" stroke-width="8" fill="none" stroke-linecap="round"/>
    <!-- Pocket Rivets -->
    <circle cx="-35" cy="325" r="7" fill="#fbbf24" stroke="#18181b" stroke-width="4"/>
    <circle cx="315" cy="380" r="7" fill="#fbbf24" stroke="#18181b" stroke-width="4"/>

    <!-- Glass Phone peeking out of pocket -->
    <g transform="translate(60, 180) rotate(-10)">
      <rect x="0" y="0" width="130" height="260" rx="18" fill="#e2e8f0" stroke="#18181b" stroke-width="7"/>
      <!-- Glass reflection highlight -->
      <line x1="20" y1="20" x2="110" y2="240" stroke="#ffffff" stroke-width="8" stroke-linecap="round" opacity="0.8"/>
      <!-- Speaker grill dot -->
      <circle cx="65" cy="20" r="4" fill="#64748b"/>
    </g>

    <!-- Folded Banknote peeking out with tiny cute judging face -->
    <g transform="translate(180, 220) rotate(15)">
      <rect x="0" y="0" width="150" height="190" rx="10" fill="#bbf7d0" stroke="#15803d" stroke-width="7"/>
      <rect x="12" y="12" width="126" height="166" rx="6" fill="none" stroke="#22c55e" stroke-width="4" stroke-dasharray="8 6"/>
      <!-- Tiny round face on banknote -->
      <circle cx="75" cy="85" r="32" fill="#ffffff" stroke="#15803d" stroke-width="4"/>
      <circle cx="65" cy="80" r="4" fill="#15803d"/>
      <circle cx="85" cy="80" r="4" fill="#15803d"/>
      <!-- Skeptical straight mouth -->
      <line x1="62" y1="98" x2="88" y2="98" stroke="#15803d" stroke-width="4" stroke-linecap="round"/>
      <text x="75" y="150" font-family="'Courier New', monospace" font-size="20" font-weight="bold" fill="#15803d" text-anchor="middle">₹ 100</text>
    </g>

    <!-- Protagonist Head glancing down curiously -->
    <g transform="translate(420, -120)">
      <circle cx="0" cy="0" r="85" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
      <!-- Inquisitive eyes looking down -->
      <circle cx="-30" cy="20" r="8" fill="#18181b"/>
      <circle cx="10" cy="20" r="8" fill="#18181b"/>
      <!-- Raised curious eyebrows -->
      <path d="M-45,0 Q-30,-15 -15,-5" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>
      <path d="M0,5 Q15,-5 30,5" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>
      <!-- Curious mouth -->
      <ellipse cx="-10" cy="50" rx="9" ry="12" fill="#18181b"/>
    </g>
  </g>
</svg>`;
  }

  /* ========================================================================= */
  /*  SCENE 2: Top-down on table: phone on left, banknote on right, question mark */
  /* ========================================================================= */
  renderScene2TableTopDown(scene) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <!-- Wooden Tabletop Surface -->
  <rect width="1920" height="1080" fill="#e8d5b5"/>
  <!-- Wood plank grain lines -->
  <line x1="0" y1="220" x2="1920" y2="220" stroke="#d4be9b" stroke-width="6"/>
  <line x1="0" y1="540" x2="1920" y2="540" stroke="#d4be9b" stroke-width="6"/>
  <line x1="0" y1="860" x2="1920" y2="860" stroke="#d4be9b" stroke-width="6"/>

  <!-- Left Side: Sleek Glass Smartphone -->
  <g transform="translate(480, 540) rotate(-8)">
    <!-- Soft shadow -->
    <rect x="-140" y="-270" width="300" height="560" rx="34" fill="#000000" opacity="0.12"/>
    <!-- Phone body -->
    <rect x="-150" y="-280" width="300" height="560" rx="34" fill="#f8fafc" stroke="#18181b" stroke-width="9"/>
    <!-- Glass screen -->
    <rect x="-130" y="-240" width="260" height="470" rx="16" fill="#0f172a" stroke="#18181b" stroke-width="5"/>
    <!-- Screen glass glare -->
    <path d="M-130,-120 L130,-220 L130,-160 L-130,-60 Z" fill="#ffffff" opacity="0.15"/>
    <circle cx="0" cy="255" r="14" fill="#e2e8f0" stroke="#18181b" stroke-width="4"/>
    <text x="0" y="-310" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#0d9488" text-anchor="middle">DIGITAL BITS</text>
  </g>

  <!-- Giant Dotted Question Mark in Center -->
  <g transform="translate(960, 480)">
    <path d="M-60,-120 C-60,-220 70,-220 70,-110 C70,-50 0,-30 0,30" 
          stroke="#ea580c" stroke-width="16" fill="none" stroke-linecap="round" stroke-dasharray="24 16"/>
    <circle cx="0" cy="110" r="16" fill="#ea580c"/>
  </g>

  <!-- Right Side: Folded Banknote with Tiny Face -->
  <g transform="translate(1440, 540) rotate(10)">
    <!-- Soft shadow -->
    <rect x="-170" y="-120" width="360" height="260" rx="14" fill="#000000" opacity="0.12"/>
    <!-- Banknote -->
    <rect x="-180" y="-130" width="360" height="260" rx="14" fill="#dcfce7" stroke="#15803d" stroke-width="9"/>
    <rect x="-160" y="-110" width="320" height="220" rx="8" fill="none" stroke="#22c55e" stroke-width="5" stroke-dasharray="14 10"/>
    
    <!-- Face inside watermark oval -->
    <ellipse cx="0" cy="0" rx="60" ry="75" fill="#ffffff" stroke="#15803d" stroke-width="5"/>
    <circle cx="-20" cy="-10" r="6" fill="#15803d"/>
    <circle cx="20" cy="-10" r="6" fill="#15803d"/>
    <path d="M-22,25 Q0,40 22,25" stroke="#15803d" stroke-width="5" fill="none" stroke-linecap="round"/>
    <text x="0" y="-160" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#15803d" text-anchor="middle">PRINTED PAPER</text>
    <text x="0" y="90" font-family="'Courier New', monospace" font-size="32" font-weight="bold" fill="#15803d" text-anchor="middle">₹ 500</text>
  </g>
</svg>`;
  }

  /* ========================================================================= */
  /*  SCENE 3: Chai Stall Transaction (Protagonist, Tea Seller, Kettle, Jars) */
  /* ========================================================================= */
  renderScene3ChaiStallTransaction(scene) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <!-- Sunny street background -->
  <rect width="1920" height="1080" fill="#fef9c3"/>
  <rect y="680" width="1920" height="400" fill="#fcd34d"/>

  <!-- Chai Stall Wooden Counter -->
  <rect x="740" y="520" width="600" height="420" rx="12" fill="#b45309" stroke="#18181b" stroke-width="9"/>
  <!-- Front tiles pattern on stall -->
  <rect x="760" y="550" width="560" height="360" fill="#78350f" stroke="#18181b" stroke-width="5"/>
  <!-- Counter top slab -->
  <rect x="700" y="490" width="680" height="45" rx="8" fill="#f8fafc" stroke="#18181b" stroke-width="8"/>

  <!-- Stainless Steel Kettle with Orange Handle Accent -->
  <g transform="translate(1080, 410)">
    <path d="M-50,80 L50,80 L40,-10 L-40,-10 Z" fill="#cbd5e1" stroke="#18181b" stroke-width="7"/>
    <!-- Spout -->
    <path d="M40,40 Q90,30 95,-10 L75,-15 Q70,20 35,25 Z" fill="#94a3b8" stroke="#18181b" stroke-width="6"/>
    <!-- Orange handle -->
    <path d="M-30,-10 C-30,-70 30,-70 30,-10" stroke="#ea580c" stroke-width="12" fill="none" stroke-linecap="round"/>
  </g>

  <!-- Glass Biscuit Jars on Shelf -->
  <g transform="translate(1260, 360)">
    <rect x="0" y="0" width="80" height="130" rx="12" fill="#e0f2fe" stroke="#18181b" stroke-width="6"/>
    <!-- Round cookies inside jar -->
    <circle cx="40" cy="50" r="16" fill="#d97706" stroke="#18181b" stroke-width="3"/>
    <circle cx="30" cy="90" r="16" fill="#d97706" stroke="#18181b" stroke-width="3"/>
    <circle cx="55" cy="85" r="16" fill="#d97706" stroke="#18181b" stroke-width="3"/>
  </g>

  <!-- Left: Protagonist in Teal Sweater Handing Banknote -->
  <g transform="translate(480, 680)">
    <!-- Legs in blue jeans -->
    <line x1="-20" y1="0" x2="-35" y2="240" stroke="#1e3a8a" stroke-width="16" stroke-linecap="round"/>
    <line x1="20" y1="0" x2="35" y2="240" stroke="#1e3a8a" stroke-width="16" stroke-linecap="round"/>
    <!-- Shoes -->
    <ellipse cx="-45" cy="240" rx="20" ry="10" fill="#18181b"/>
    <ellipse cx="45" cy="240" rx="20" ry="10" fill="#18181b"/>

    <!-- Body in Teal Sweater -->
    <rect x="-55" y="-180" width="110" height="180" rx="18" fill="#0d9488" stroke="#18181b" stroke-width="9"/>
    <!-- Brown Satchel -->
    <rect x="-80" y="-70" width="55" height="75" rx="8" fill="#78350f" stroke="#18181b" stroke-width="6"/>
    <path d="M-70,-180 L-50,-70" stroke="#78350f" stroke-width="8"/>

    <!-- Head -->
    <circle cx="0" cy="-260" r="70" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <!-- Friendly smiling face -->
    <circle cx="-15" cy="-270" r="7" fill="#18181b"/>
    <circle cx="25" cy="-270" r="7" fill="#18181b"/>
    <path d="M-10,-240 Q10,-220 30,-240" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>

    <!-- Extended Arm handing banknote -->
    <path d="M30,-130 Q120,-140 220,-110" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
    <!-- Banknote in hand -->
    <g transform="translate(220, -135) rotate(-15)">
      <rect x="0" y="0" width="85" height="50" rx="6" fill="#86efac" stroke="#15803d" stroke-width="5"/>
      <circle cx="42" cy="25" r="10" fill="#ffffff" stroke="#15803d" stroke-width="3"/>
    </g>
  </g>

  <!-- Right: Tea Seller in White Apron -->
  <g transform="translate(1500, 640)">
    <!-- Body -->
    <rect x="-60" y="-180" width="120" height="220" rx="14" fill="#3b82f6" stroke="#18181b" stroke-width="9"/>
    <!-- White Apron -->
    <path d="M-45,-140 L45,-140 L50,40 L-50,40 Z" fill="#ffffff" stroke="#18181b" stroke-width="7"/>

    <!-- Head -->
    <circle cx="0" cy="-260" r="72" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <!-- Moustache and happy smile -->
    <circle cx="-25" cy="-275" r="7" fill="#18181b"/>
    <circle cx="20" cy="-275" r="7" fill="#18181b"/>
    <path d="M-30,-245 Q0,-255 30,-245" stroke="#18181b" stroke-width="8" fill="none" stroke-linecap="round"/>
    <path d="M-20,-235 Q0,-215 20,-235" stroke="#18181b" stroke-width="5" fill="none" stroke-linecap="round"/>

    <!-- Extended Arm reaching for note -->
    <path d="M-40,-130 Q-120,-140 -200,-115" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
  </g>
</svg>`;
  }

  /* ========================================================================= */
  /*  SCENE 4: Close-up of Steaming Tea Glass passing across counter           */
  /* ========================================================================= */
  renderScene4TeaGlassCloseUp(scene) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <!-- Clean warm background with light rays -->
  <rect width="1920" height="1080" fill="#fffbeb"/>
  <!-- Counter surface -->
  <rect y="650" width="1920" height="430" fill="#78350f"/>
  <rect y="650" width="1920" height="50" fill="#92400e" stroke="#18181b" stroke-width="7"/>

  <!-- Saucer of Biscuits on the Left -->
  <g transform="translate(450, 710)">
    <ellipse cx="0" cy="0" rx="160" ry="40" fill="#e2e8f0" stroke="#18181b" stroke-width="7"/>
    <!-- Marie / Chai biscuits -->
    <ellipse cx="-40" cy="-15" rx="45" ry="25" fill="#f59e0b" stroke="#18181b" stroke-width="5"/>
    <ellipse cx="30" cy="-20" rx="45" ry="25" fill="#f59e0b" stroke="#18181b" stroke-width="5"/>
    <ellipse cx="0" cy="-35" rx="45" ry="25" fill="#d97706" stroke="#18181b" stroke-width="5"/>
  </g>

  <!-- Center: Traditional Steaming Cutting Chai Glass -->
  <g transform="translate(960, 650)">
    <!-- Glass shadow -->
    <ellipse cx="0" cy="30" rx="140" ry="35" fill="#000000" opacity="0.15"/>
    <!-- Glass Shape (Tapered) -->
    <path d="M-110,-320 L110,-320 L75,25 L-75,25 Z" fill="#e0f2fe" stroke="#18181b" stroke-width="9" stroke-linejoin="round" opacity="0.85"/>
    <!-- Amber Hot Tea inside -->
    <path d="M-95,-240 L95,-240 L70,15 L-70,15 Z" fill="#ea580c"/>
    <ellipse cx="0" cy="-240" rx="95" ry="25" fill="#f97316" stroke="#18181b" stroke-width="5"/>
    <!-- Froth & Spiced Tea bubbles -->
    <circle cx="-40" cy="-240" r="10" fill="#fef08a"/>
    <circle cx="20" cy="-242" r="8" fill="#fef08a"/>
    <circle cx="50" cy="-238" r="12" fill="#fef08a"/>

    <!-- Rising Steam Curls (White doodle swirls) -->
    <g stroke="#ffffff" stroke-width="8" fill="none" stroke-linecap="round" opacity="0.9">
      <path d="M-40,-350 Q-80,-450 -20,-540 Q40,-630 -30,-720"/>
      <path d="M0,-370 Q60,-470 0,-570 Q-60,-670 20,-760"/>
      <path d="M40,-350 Q100,-440 50,-530 Q0,-620 60,-710"/>
    </g>
  </g>

  <!-- Tea Seller Hands (Right) and Protagonist Hands (Left) -->
  <!-- Left hand reaching out -->
  <path d="M600,680 Q760,650 820,620 L840,645 Q780,685 600,720 Z" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
  <!-- Right hand presenting glass -->
  <path d="M1320,680 Q1160,650 1100,620 L1080,645 Q1140,685 1320,720 Z" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
</svg>`;
  }

  /* ========================================================================= */
  /*  SCENE 5: Protagonist sipping tea, raised eyebrow, thought bubble         */
  /* ========================================================================= */
  renderScene5SippingTeaThought(scene) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fefce8"/>

  <!-- Chai stall counter on the bottom left -->
  <rect x="0" y="780" width="700" height="300" fill="#92400e" stroke="#18181b" stroke-width="8"/>

  <!-- Protagonist in center sipping cutting chai -->
  <g transform="translate(860, 620)">
    <!-- Body in Teal Sweater -->
    <rect x="-70" y="-120" width="140" height="240" rx="20" fill="#0d9488" stroke="#18181b" stroke-width="10"/>

    <!-- Head -->
    <circle cx="0" cy="-220" r="85" fill="#ffffff" stroke="#18181b" stroke-width="10"/>

    <!-- One Raised Eyebrow (Skeptical / Thinking) -->
    <circle cx="-35" cy="-230" r="8" fill="#18181b"/>
    <line x1="-50" y1="-255" x2="-18" y2="-250" stroke="#18181b" stroke-width="7" stroke-linecap="round"/>
    
    <!-- Other Eyebrow Raised High -->
    <circle cx="25" cy="-230" r="8" fill="#18181b"/>
    <path d="M10,-280 Q30,-295 50,-275" stroke="#18181b" stroke-width="8" fill="none" stroke-linecap="round"/>

    <!-- Arm bringing glass to mouth -->
    <path d="M-60,-80 Q-90,-150 -10,-175" stroke="#18181b" stroke-width="14" fill="none" stroke-linecap="round"/>
    <!-- Small tea glass in front of mouth -->
    <g transform="translate(-10, -175) scale(0.45)">
      <path d="M-60,-120 L60,-120 L45,30 L-45,30 Z" fill="#ea580c" stroke="#18181b" stroke-width="12"/>
      <ellipse cx="0" cy="-120" rx="60" ry="18" fill="#fef08a"/>
    </g>
  </g>

  <!-- Big Comic Thought Bubble on the Right -->
  <g transform="translate(1380, 360)">
    <!-- Small thought trailing circles -->
    <circle cx="-380" cy="180" r="16" fill="#ffffff" stroke="#18181b" stroke-width="5"/>
    <circle cx="-310" cy="120" r="26" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <circle cx="-230" cy="70" r="38" fill="#ffffff" stroke="#18181b" stroke-width="7"/>

    <!-- Main Thought Cloud -->
    <path d="M-180,0 C-220,-80 -120,-160 0,-150 C80,-180 180,-120 200,-40 C280,-20 280,100 200,140 C160,200 40,210 0,160 C-100,200 -180,120 -180,0 Z" 
          fill="#ffffff" stroke="#18181b" stroke-width="9"/>

    <!-- Inside Thought Bubble: Banknote with giant Question Mark -->
    <g transform="translate(10, 0)">
      <rect x="-100" y="-60" width="200" height="120" rx="10" fill="#bbf7d0" stroke="#15803d" stroke-width="6"/>
      <text x="0" y="25" font-family="'Courier New', monospace" font-size="64" font-weight="bold" fill="#ea580c" text-anchor="middle">?</text>
    </g>
  </g>

  <!-- Background People Queue (stick figures waiting behind) -->
  <g transform="translate(320, 680) scale(0.65)" opacity="0.6">
    <circle cx="-80" cy="-200" r="50" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
    <line x1="-80" y1="-150" x2="-80" y2="20" stroke="#18181b" stroke-width="10"/>
    <circle cx="80" cy="-200" r="50" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
    <line x1="80" y1="-150" x2="80" y2="20" stroke="#18181b" stroke-width="10"/>
  </g>
</svg>`;
  }

  /* ========================================================================= */
  /*  SCENE 6: Split screen: Steaming Tea on Left vs Flat Paper on Right       */
  /* ========================================================================= */
  renderSplitScreenTeaVsPaper(scene) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <!-- Left Half: Warm Cream for Tea -->
  <rect x="0" y="0" width="960" height="1080" fill="#fefce8"/>
  <!-- Right Half: Crisp White for Paper Banknote -->
  <rect x="960" y="0" width="960" height="1080" fill="#f8fafc"/>

  <!-- Thick Center Dividing Line (Dashed / Hand-drawn Style) -->
  <line x1="960" y1="0" x2="960" y2="1080" stroke="#18181b" stroke-width="10" stroke-dasharray="24 16"/>

  <!-- LEFT PANEL: Steaming Chai with Smiling Face -->
  <g transform="translate(480, 520)">
    <text x="0" y="-300" font-family="Arial, sans-serif" font-size="44" font-weight="900" fill="#ea580c" letter-spacing="4" text-anchor="middle">REAL VALUE (TEA)</text>
    <!-- Steaming Glass -->
    <path d="M-100,-160 L100,-160 L75,120 L-75,120 Z" fill="#fed7aa" stroke="#18181b" stroke-width="8"/>
    <path d="M-85,-100 L85,-100 L65,100 L-65,100 Z" fill="#ea580c"/>
    <!-- Smiling Face on the Tea Glass -->
    <circle cx="-25" cy="-20" r="8" fill="#ffffff"/>
    <circle cx="25" cy="-20" r="8" fill="#ffffff"/>
    <path d="M-25,25 Q0,50 25,25" stroke="#ffffff" stroke-width="6" fill="none" stroke-linecap="round"/>
    <!-- Steam -->
    <path d="M-40,-200 Q-70,-260 -20,-320" stroke="#f97316" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M40,-200 Q70,-260 20,-320" stroke="#f97316" stroke-width="7" fill="none" stroke-linecap="round"/>
    <text x="0" y="220" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#78350f" text-anchor="middle">Quenches thirst · Warm · Real</text>
  </g>

  <!-- RIGHT PANEL: Flat Plain Paper Banknote -->
  <g transform="translate(1440, 520)">
    <text x="0" y="-300" font-family="Arial, sans-serif" font-size="44" font-weight="900" fill="#475569" letter-spacing="4" text-anchor="middle">JUST PAPER</text>
    <!-- Flat Banknote -->
    <rect x="-180" y="-120" width="360" height="240" rx="12" fill="#e2e8f0" stroke="#18181b" stroke-width="8"/>
    <rect x="-160" y="-100" width="320" height="200" fill="none" stroke="#94a3b8" stroke-width="4" stroke-dasharray="10 8"/>
    <!-- Plain blank bored face -->
    <circle cx="-30" cy="-10" r="6" fill="#64748b"/>
    <circle cx="30" cy="-10" r="6" fill="#64748b"/>
    <line x1="-25" y1="35" x2="25" y2="35" stroke="#64748b" stroke-width="5" stroke-linecap="round"/>
    <text x="0" y="220" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#64748b" text-anchor="middle">Can't eat it · Can't drink it</text>
  </g>
</svg>`;
  }

  /* ========================================================================= */
  /*  Washing Machine Scene (Matching User Screenshot 1)                       */
  /* ========================================================================= */
  renderWashingMachineScene(scene) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <!-- Ceiling Lamp Light Cone Gradient -->
    <linearGradient id="lampCone" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#fef08a" stop-opacity="0.35"/>
      <stop offset="60%" stop-color="#fef9c3" stop-opacity="0.15"/>
      <stop offset="100%" stop-color="#fef9c3" stop-opacity="0"/>
    </linearGradient>
    <!-- Water Vortex in Drum -->
    <radialGradient id="waterVortex" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="60%" stop-color="#0284c7"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </radialGradient>
  </defs>

  <!-- Cream Room Walls with Hand-Drawn Tone -->
  <rect width="1920" height="740" fill="#f6eedb"/>

  <!-- Left Corner Wall Seam (1-Point Perspective Room) -->
  <line x1="350" y1="0" x2="350" y2="740" stroke="#18181b" stroke-width="6"/>
  <!-- Wall Baseboard Line -->
  <line x1="0" y1="740" x2="1920" y2="740" stroke="#18181b" stroke-width="8"/>

  <!-- Subtle Hand-Drawn Wall Texture Tick Marks (Authentic Doodle Feel) -->
  <g stroke="#d5c8b2" stroke-width="3" stroke-linecap="round">
    <line x1="180" y1="120" x2="180" y2="155"/>
    <line x1="185" y1="130" x2="185" y2="165"/>
    <line x1="520" y1="240" x2="520" y2="280"/>
    <line x1="780" y1="160" x2="780" y2="195"/>
    <line x1="1220" y1="210" x2="1220" y2="250"/>
    <line x1="1580" y1="140" x2="1580" y2="175"/>
    <line x1="1720" y1="310" x2="1720" y2="350"/>
  </g>

  <!-- Hanging Ceiling Lamp with Warm Light Cone -->
  <polygon points="960,140 280,740 1640,740" fill="url(#lampCone)"/>
  <g transform="translate(960, 0)">
    <line x1="0" y1="0" x2="0" y2="90" stroke="#18181b" stroke-width="7"/>
    <!-- Yellow Lampshade Trapezoid -->
    <path d="M-150,145 L150,145 L95,85 L-95,85 Z" fill="#f59e0b" stroke="#18181b" stroke-width="7" stroke-linejoin="round"/>
    <ellipse cx="0" cy="145" rx="150" ry="24" fill="#fef08a" stroke="#18181b" stroke-width="7"/>
    <!-- Glowing lightbulb tip -->
    <circle cx="0" cy="145" r="30" fill="#ffffff" stroke="#f59e0b" stroke-width="4"/>
  </g>

  <!-- Rich Dark Wood Plank Floor (1-Point Perspective) -->
  <rect y="740" width="1920" height="340" fill="#3e2a1d"/>
  <!-- Converging Perspective Planks -->
  <g stroke="#18181b" stroke-width="6" stroke-linecap="round">
    <line x1="180" y1="740" x2="-20" y2="1080"/>
    <line x1="420" y1="740" x2="240" y2="1080"/>
    <line x1="700" y1="740" x2="580" y2="1080"/>
    <line x1="960" y1="740" x2="900" y2="1080"/>
    <line x1="1220" y1="740" x2="1240" y2="1080"/>
    <line x1="1480" y1="740" x2="1580" y2="1080"/>
    <line x1="1740" y1="740" x2="1880" y2="1080"/>
  </g>
  <!-- Subtle Floor Grain Streaks -->
  <g stroke="#563b28" stroke-width="3" stroke-linecap="round" opacity="0.6">
    <line x1="320" y1="840" x2="380" y2="840"/>
    <line x1="760" y1="920" x2="840" y2="920"/>
    <line x1="1350" y1="860" x2="1420" y2="860"/>
    <line x1="1050" y1="980" x2="1140" y2="980"/>
  </g>

  <!-- Washing Machine in Center -->
  <g transform="translate(960, 740)">
    <!-- Contact Drop Shadow under Machine -->
    <ellipse cx="0" cy="5" rx="235" ry="22" fill="rgba(15, 23, 42, 0.45)"/>

    <!-- Base Cabinet Body -->
    <rect x="-225" y="-430" width="450" height="430" rx="16" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
    <!-- Bottom Kickplate Base -->
    <line x1="-225" y1="-30" x2="225" y2="-30" stroke="#18181b" stroke-width="6"/>

    <!-- Control Panel Divider -->
    <line x1="-225" y1="-350" x2="225" y2="-350" stroke="#18181b" stroke-width="7"/>

    <!-- Detergent Dispenser Drawer (Left) -->
    <rect x="-195" y="-415" width="105" height="48" rx="8" fill="#f8fafc" stroke="#18181b" stroke-width="6"/>
    <line x1="-105" y1="-398" x2="-105" y2="-382" stroke="#18181b" stroke-width="6" stroke-linecap="round"/>

    <!-- Three Control Knobs (Right, matching user screenshot 2!) -->
    <circle cx="20" cy="-390" r="18" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <circle cx="20" cy="-390" r="6" fill="#18181b"/>
    <circle cx="85" cy="-390" r="18" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <circle cx="85" cy="-390" r="6" fill="#18181b"/>
    <circle cx="150" cy="-390" r="18" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <circle cx="150" cy="-390" r="6" fill="#18181b"/>

    <!-- Round Front-Loading Glass Door -->
    <circle cx="0" cy="-180" r="145" fill="#1e293b" stroke="#18181b" stroke-width="10"/>
    <circle cx="0" cy="-180" r="120" fill="url(#waterVortex)"/>

    <!-- Dynamic Spinning Water Vortex Currents -->
    <path d="M-85,-180 Q-40,-270 45,-215 Q110,-160 75,-115 Q40,-70 -35,-95 Q-100,-115 -65,-180" 
          fill="none" stroke="#60a5fa" stroke-width="14" stroke-linecap="round" opacity="0.85"/>
    <path d="M-45,-190 Q0,-235 55,-180 Q35,-125 -20,-135" 
          fill="none" stroke="#bae6fd" stroke-width="9" stroke-linecap="round" opacity="0.9"/>
    <circle cx="-15" cy="-175" r="6" fill="#ffffff"/>
    <circle cx="45" cy="-150" r="4" fill="#ffffff"/>
    <circle cx="10" cy="-210" r="5" fill="#ffffff"/>

    <!-- Door Handle Latch -->
    <rect x="120" y="-200" width="18" height="42" rx="7" fill="#94a3b8" stroke="#18181b" stroke-width="6"/>
  </g>

  <!-- Blue Laundry Basket on Right (Matching User Screenshot 2!) -->
  <g transform="translate(1380, 740)">
    <!-- Contact Drop Shadow under Basket -->
    <ellipse cx="0" cy="5" rx="130" ry="16" fill="rgba(15, 23, 42, 0.4)"/>

    <!-- Basket Body -->
    <path d="M-135,-165 L135,-165 L110,0 L-110,0 Z" fill="#2563eb" stroke="#18181b" stroke-width="8" stroke-linejoin="round"/>
    <!-- Top Reinforced Rim -->
    <rect x="-145" y="-185" width="290" height="26" rx="9" fill="#1d4ed8" stroke="#18181b" stroke-width="7"/>

    <!-- Vertical Vent Slots (4 classic laundry basket oval holes) -->
    <g fill="#18181b" opacity="0.85">
      <rect x="-90" y="-145" width="16" height="115" rx="8"/>
      <rect x="-38" y="-145" width="16" height="115" rx="8"/>
      <rect x="14" y="-145" width="16" height="115" rx="8"/>
      <rect x="66" y="-145" width="16" height="115" rx="8"/>
    </g>

    <!-- White Shirt Casually Draped over Rim with Realistic Cloth Folds -->
    <path d="M40,-230 Q75,-250 110,-225 Q150,-185 160,-130 Q170,-85 150,-65 Q135,-70 125,-100 Q115,-145 95,-165 Z" 
          fill="#ffffff" stroke="#18181b" stroke-width="7" stroke-linejoin="round"/>
    <path d="M85,-215 Q115,-180 125,-130" fill="none" stroke="#18181b" stroke-width="5" stroke-linecap="round"/>
    <!-- Shirt cuff dot -->
    <circle cx="150" cy="-80" r="4" fill="#18181b"/>
  </g>
</svg>`;
  }

  /* ========================================================================= */
  /*  Caveman Scene (Matching User Screenshot 2)                               */
  /* ========================================================================= */
  renderCavemanScene(scene) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <!-- Stormy Overcast Sky & Earth Gradient -->
    <linearGradient id="caveAtmosphere" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#3f3f46"/>
      <stop offset="50%" stop-color="#52525b"/>
      <stop offset="68%" stop-color="#645545"/>
      <stop offset="68%" stop-color="#8c6d46"/>
      <stop offset="100%" stop-color="#5c4328"/>
    </linearGradient>
  </defs>

  <!-- Sky and Ground Base -->
  <rect width="1920" height="1080" fill="url(#caveAtmosphere)"/>
  <line x1="0" y1="730" x2="1920" y2="730" stroke="#18181b" stroke-width="7" stroke-linecap="round"/>

  <!-- Jagged Earth Cracks / Mud Fissures (Matching User Screenshot 3!) -->
  <g stroke="#3a2512" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M80,780 L180,820 L240,800 L320,860 L410,840"/>
    <path d="M180,820 L150,890 L210,930"/>
    <path d="M520,760 L580,810 L680,790 L750,850"/>
    <path d="M1050,770 L1140,820 L1240,800 L1340,870 L1450,830"/>
    <path d="M1140,820 L1100,890 L1160,940"/>
    <path d="M1520,790 L1600,830 L1720,810 L1840,860"/>
  </g>

  <!-- Gnarled Bare Silhouette Tree on Left (Twisted Organic Branches) -->
  <g transform="translate(240, 730)">
    <path d="M0,0 Q-25,-180 -15,-320 Q-10,-430 15,-490" stroke="#231b12" stroke-width="32" fill="none" stroke-linecap="round"/>
    <path d="M-15,-320 Q-80,-380 -150,-430" stroke="#231b12" stroke-width="20" fill="none" stroke-linecap="round"/>
    <path d="M-15,-320 Q50,-370 110,-410" stroke="#231b12" stroke-width="18" fill="none" stroke-linecap="round"/>
    <path d="M-100,-400 Q-140,-460 -190,-490" stroke="#231b12" stroke-width="12" fill="none" stroke-linecap="round"/>
    <path d="M-100,-400 Q-70,-450 -80,-520" stroke="#231b12" stroke-width="10" fill="none" stroke-linecap="round"/>
    <path d="M60,-380 Q100,-440 140,-480" stroke="#231b12" stroke-width="12" fill="none" stroke-linecap="round"/>
    <path d="M60,-380 Q40,-450 30,-510" stroke="#231b12" stroke-width="10" fill="none" stroke-linecap="round"/>
    <path d="M15,-490 Q-20,-550 -40,-600" stroke="#231b12" stroke-width="10" fill="none" stroke-linecap="round"/>
    <path d="M15,-490 Q45,-550 70,-590" stroke="#231b12" stroke-width="9" fill="none" stroke-linecap="round"/>
  </g>

  <!-- Dark Cave Mound on Right with Glowing Predator Eyes -->
  <g transform="translate(1550, 730)">
    <path d="M-280,0 Q-240,-320 0,-340 Q240,-320 320,0 Z" fill="#18181b" stroke="#09090b" stroke-width="10"/>
    <path d="M-200,0 Q-160,-240 0,-260 Q170,-240 220,0 Z" fill="#09090b"/>
    <ellipse cx="-45" cy="-135" rx="26" ry="14" fill="#a3e635" stroke="#18181b" stroke-width="3" transform="rotate(12 -45 -135)"/>
    <ellipse cx="45" cy="-135" rx="26" ry="14" fill="#a3e635" stroke="#18181b" stroke-width="3" transform="rotate(-12 45 -135)"/>
    <ellipse cx="-44" cy="-135" rx="6" ry="12" fill="#000000"/>
    <ellipse cx="44" cy="-135" rx="6" ry="12" fill="#000000"/>
    <circle cx="-50" cy="-138" r="3" fill="#ffffff"/>
    <circle cx="40" cy="-138" r="3" fill="#ffffff"/>
  </g>

  <!-- Panicked Caveman Stick Figure in Center (Panicked Sneaking Stance!) -->
  <g transform="translate(960, 730)">
    <ellipse cx="-40" cy="5" rx="40" ry="10" fill="rgba(15, 23, 42, 0.4)"/>
    <ellipse cx="70" cy="5" rx="40" ry="10" fill="rgba(15, 23, 42, 0.4)"/>

    <path d="M-20,-80 L-65,-10 L-30,0" stroke="#18181b" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M25,-80 L65,-10 L100,0" stroke="#18181b" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/>

    <path d="M-50,-230 L50,-230 L75,-85 L45,-75 L15,-95 L-10,-80 L-40,-95 L-70,-80 Z" 
          fill="#8c582f" stroke="#18181b" stroke-width="9" stroke-linejoin="round"/>
    <path d="M-55,-235 Q0,-255 55,-235 Q30,-215 0,-220 Q-30,-215 -55,-235 Z" 
          fill="#ffffff" stroke="#18181b" stroke-width="6"/>

    <line x1="0" y1="-250" x2="0" y2="-200" stroke="#18181b" stroke-width="13" stroke-linecap="round"/>
    <circle cx="0" cy="-320" r="82" fill="#ffffff" stroke="#18181b" stroke-width="11"/>

    <path d="M-75,-330 C-95,-385 -55,-415 -35,-405 C-20,-435 15,-430 35,-405 C60,-425 85,-400 80,-365 C95,-345 85,-315 75,-300" 
          fill="#3b2314" stroke="#18181b" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>

    <circle cx="-28" cy="-330" r="14" fill="#ffffff" stroke="#18181b" stroke-width="5"/>
    <circle cx="-28" cy="-330" r="6" fill="#18181b"/>
    <circle cx="28" cy="-330" r="14" fill="#ffffff" stroke="#18181b" stroke-width="5"/>
    <circle cx="28" cy="-330" r="6" fill="#18181b"/>

    <line x1="-42" y1="-355" x2="-16" y2="-345" stroke="#18181b" stroke-width="7" stroke-linecap="round"/>
    <line x1="42" y1="-355" x2="16" y2="-345" stroke="#18181b" stroke-width="7" stroke-linecap="round"/>

    <path d="M-26,-285 Q-13,-298 0,-285 Q13,-272 26,-285" stroke="#18181b" stroke-width="7" fill="none" stroke-linecap="round"/>

    <g transform="rotate(-10 0 -190)">
      <line x1="-280" y1="-190" x2="330" y2="-190" stroke="#5c3818" stroke-width="13" stroke-linecap="round"/>
      <polygon points="330,-210 395,-190 330,-170 342,-190" fill="#94a3b8" stroke="#18181b" stroke-width="7" stroke-linejoin="round"/>
      <line x1="325" y1="-205" x2="340" y2="-175" stroke="#78350f" stroke-width="5"/>
      <line x1="335" y1="-205" x2="350" y2="-175" stroke="#78350f" stroke-width="5"/>
      <circle cx="-60" cy="-190" r="16" fill="#8c582f" stroke="#18181b" stroke-width="7"/>
      <circle cx="80" cy="-190" r="16" fill="#8c582f" stroke="#18181b" stroke-width="7"/>
    </g>

    <path d="M-40,-220 Q-80,-205 -60,-190" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
    <path d="M40,-220 Q95,-205 80,-190" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
  </g>
</svg>`;
  }

  /* ========================================================================= */
  /*  SCENE: Chained to Clock vs Shrugging Caveman (Matching Screenshot 4)     */
  /* ========================================================================= */
  renderClockChainedScene(scene) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <!-- Split Screen Background -->
  <rect x="0" y="0" width="960" height="1080" fill="#ffffff"/>
  <rect x="960" y="0" width="960" height="740" fill="#e0f2fe"/>
  <rect x="960" y="740" width="960" height="340" fill="#d97706"/>
  <line x1="960" y1="0" x2="960" y2="1080" stroke="#18181b" stroke-width="10" stroke-dasharray="24 16"/>

  <!-- Left: Sad Stickman Chained to Heavy Clock -->
  <g transform="translate(480, 680)">
    <!-- Tired Sickly Stickman Body -->
    <line x1="0" y1="-180" x2="0" y2="20" stroke="#18181b" stroke-width="12" stroke-linecap="round"/>
    <path d="M-15,20 L-40,120 L-10,120" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
    <path d="M15,20 L40,120 L70,120" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
    <!-- Head leaning down -->
    <circle cx="0" cy="-260" r="75" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <circle cx="-25" cy="-260" r="7" fill="#18181b"/>
    <circle cx="20" cy="-260" r="7" fill="#18181b"/>
    <!-- Exhausted eye bags -->
    <path d="M-35,-245 Q-25,-235 -15,-245" stroke="#94a3b8" stroke-width="4" fill="none"/>
    <path d="M10,-245 Q20,-235 30,-245" stroke="#94a3b8" stroke-width="4" fill="none"/>
    <!-- Droopy sad mouth -->
    <path d="M-20,-215 Q0,-235 20,-215" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>

    <!-- Heavy Clock above him -->
    <g transform="translate(180, -380)">
      <circle cx="0" cy="0" r="130" fill="#ffffff" stroke="#78350f" stroke-width="20"/>
      <!-- Clock Face & Hands -->
      <line x1="0" y1="0" x2="0" y2="-75" stroke="#18181b" stroke-width="10" stroke-linecap="round"/>
      <line x1="0" y1="0" x2="50" y2="40" stroke="#18181b" stroke-width="10" stroke-linecap="round"/>
      <!-- Chain connecting Clock to Man's Waist -->
      <path d="M0,130 Q-50,250 -180,360" stroke="#18181b" stroke-width="12" stroke-dasharray="14 10" fill="none"/>
    </g>
  </g>

  <!-- Right: Carefree Shrugging Caveman by Campfire -->
  <g transform="translate(1440, 680)">
    <!-- Campfire on right -->
    <g transform="translate(180, 60)">
      <!-- Firewood logs -->
      <line x1="-50" y1="15" x2="50" y2="15" stroke="#451a03" stroke-width="14" stroke-linecap="round"/>
      <!-- Flames -->
      <path d="M-30,10 Q-40,-50 0,-110 Q40,-50 30,10 Z" fill="#ef4444"/>
      <path d="M-15,10 Q-20,-40 0,-80 Q20,-40 15,10 Z" fill="#f59e0b"/>
    </g>

    <!-- Shrugging Caveman -->
    <path d="M-40,-160 L40,-160 L55,-50 L-55,-50 Z" fill="#8c582f" stroke="#18181b" stroke-width="8"/>
    <line x1="0" y1="-180" x2="0" y2="30" stroke="#18181b" stroke-width="11"/>
    <!-- Shrugging open arms with question mark -->
    <path d="M-40,-140 Q-110,-150 -130,-190" stroke="#18181b" stroke-width="11" fill="none" stroke-linecap="round"/>
    <path d="M40,-140 Q110,-150 130,-190" stroke="#18181b" stroke-width="11" fill="none" stroke-linecap="round"/>
    <!-- Head -->
    <circle cx="0" cy="-240" r="70" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <!-- Shrug face -->
    <circle cx="-20" cy="-245" r="7" fill="#18181b"/>
    <circle cx="20" cy="-245" r="7" fill="#18181b"/>
    <path d="M-15,-220 L15,-220" stroke="#18181b" stroke-width="6" stroke-linecap="round"/>
    <!-- Question mark above caveman -->
    <text x="0" y="-330" font-family="Arial, sans-serif" font-size="72" font-weight="900" fill="#18181b" text-anchor="middle">?</text>
  </g>
</svg>`;
  }

  /* ========================================================================= */
  /*  SCENE: Barter / Grain / Cow Market Scene                                 */
  /* ========================================================================= */
  renderBarterMarketScene(scene) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="680" fill="#fef08a"/>
  <rect y="680" width="1920" height="400" fill="#ca8a04"/>

  <!-- Villager A with Grain Sack on Left -->
  <g transform="translate(520, 680)">
    <circle cx="0" cy="-260" r="70" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <line x1="0" y1="-190" x2="0" y2="40" stroke="#18181b" stroke-width="12"/>
    <rect x="-40" y="-170" width="80" height="180" rx="12" fill="#78350f" stroke="#18181b" stroke-width="8"/>
    <!-- Offering wheat sheaf -->
    <path d="M40,-120 Q120,-130 180,-100" stroke="#18181b" stroke-width="11" fill="none"/>
    <ellipse cx="200" cy="-100" rx="40" ry="25" fill="#facc15" stroke="#18181b" stroke-width="6"/>
  </g>

  <!-- Big Red Crossed Out Arrow in Middle (Double Coincidence Problem) -->
  <g transform="translate(960, 480)">
    <path d="M-120,0 L120,0" stroke="#18181b" stroke-width="12" stroke-linecap="round"/>
    <polygon points="120,-25 170,0 120,25" fill="#18181b"/>
    <!-- Red X -->
    <line x1="-50" y1="-50" x2="50" y2="50" stroke="#ef4444" stroke-width="16" stroke-linecap="round"/>
    <line x1="50" y1="-50" x2="-50" y2="50" stroke="#ef4444" stroke-width="16" stroke-linecap="round"/>
    <text x="0" y="110" font-family="Arial, sans-serif" font-size="32" font-weight="900" fill="#ef4444" text-anchor="middle">NO MATCH!</text>
  </g>

  <!-- Villager B with Cow on Right -->
  <g transform="translate(1400, 680)">
    <circle cx="0" cy="-260" r="70" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <line x1="0" y1="-190" x2="0" y2="40" stroke="#18181b" stroke-width="12"/>
    <!-- Cute 2D Cow -->
    <g transform="translate(-160, -80)">
      <rect x="-100" y="-50" width="200" height="120" rx="20" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
      <!-- Cow spots -->
      <circle cx="-40" cy="-10" r="22" fill="#18181b"/>
      <circle cx="45" cy="20" r="18" fill="#18181b"/>
      <!-- Cow Head -->
      <circle cx="-130" cy="-60" r="45" fill="#ffffff" stroke="#18181b" stroke-width="7"/>
      <ellipse cx="-150" cy="-45" rx="25" ry="18" fill="#fbcfe8" stroke="#18181b" stroke-width="5"/>
    </g>
  </g>
</svg>`;
  }

  /* ========================================================================= */
  /*  SCENE: Gold & Silver Coins Scale Balance Scene                           */
  /* ========================================================================= */
  renderCoinsScaleScene(scene) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fbf8ef"/>
  
  <!-- Large Merchant Balance Scale -->
  <g transform="translate(960, 520)">
    <!-- Base and Pillar -->
    <rect x="-30" y="-300" width="60" height="420" rx="10" fill="#475569" stroke="#18181b" stroke-width="8"/>
    <ellipse cx="0" cy="120" rx="180" ry="40" fill="#334155" stroke="#18181b" stroke-width="8"/>
    <!-- Fulcrum top circle -->
    <circle cx="0" cy="-300" r="28" fill="#e2e8f0" stroke="#18181b" stroke-width="7"/>

    <!-- Balance Crossbar (tilted) -->
    <line x1="-380" y1="-260" x2="380" y2="-340" stroke="#18181b" stroke-width="14" stroke-linecap="round"/>

    <!-- Left Plate (Heavy Gold Coins) -->
    <g transform="translate(-380, -260)">
      <line x1="0" y1="0" x2="-80" y2="200" stroke="#64748b" stroke-width="5"/>
      <line x1="0" y1="0" x2="80" y2="200" stroke="#64748b" stroke-width="5"/>
      <ellipse cx="0" cy="200" rx="110" ry="25" fill="#ca8a04" stroke="#18181b" stroke-width="7"/>
      <!-- Shiny Gold Coins Stack -->
      <ellipse cx="-20" cy="180" rx="40" ry="15" fill="#facc15" stroke="#18181b" stroke-width="4"/>
      <ellipse cx="25" cy="170" rx="40" ry="15" fill="#facc15" stroke="#18181b" stroke-width="4"/>
      <ellipse cx="0" cy="150" rx="40" ry="15" fill="#fef08a" stroke="#18181b" stroke-width="4"/>
    </g>

    <!-- Right Plate (Light / Wheat) -->
    <g transform="translate(380, -340)">
      <line x1="0" y1="0" x2="-80" y2="200" stroke="#64748b" stroke-width="5"/>
      <line x1="0" y1="0" x2="80" y2="200" stroke="#64748b" stroke-width="5"/>
      <ellipse cx="0" cy="200" rx="110" ry="25" fill="#94a3b8" stroke="#18181b" stroke-width="7"/>
    </g>
  </g>
</svg>`;
  }

  /* ========================================================================= */
  /*  SCENE: "THE OFFICIAL STORY" Title Card (Matching User Screenshot 3)       */
  /* ========================================================================= */
  renderOfficialStoryScene(scene) {
    const text = (scene.onScreenText || scene.voiceStartsAt || 'THE OFFICIAL\nSTORY').toUpperCase();
    const lines = text.split('\n');
    const line1 = lines[0] || 'THE OFFICIAL';
    const line2 = lines.slice(1).join(' ') || (lines.length === 1 && line1.includes(' ') ? '' : 'STORY');
    
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <!-- Soft Cream / Off-white Background -->
  <rect width="1920" height="1080" fill="#fcfbf9"/>

  <!-- Top-Right: Open Book Doodle -->
  <g transform="translate(1620, 230) rotate(-14) scale(1.35)">
    <!-- Book Back Cover (Brown Leather) -->
    <path d="M-90,-60 L-10,-70 L-10,75 L-90,65 Z" fill="#854d0e" stroke="#18181b" stroke-width="8" stroke-linejoin="round"/>
    <path d="M10,-70 L90,-60 L90,65 L10,75 Z" fill="#854d0e" stroke="#18181b" stroke-width="8" stroke-linejoin="round"/>
    <!-- Book Spine -->
    <path d="M-10,-70 L10,-70 L10,75 L-10,75 Z" fill="#713f12" stroke="#18181b" stroke-width="7"/>
    <!-- Left Pages (Cream) -->
    <path d="M-85,-55 Q-45,-68 -8,-62 L-8,68 Q-45,62 -85,55 Z" fill="#fffbeb" stroke="#18181b" stroke-width="6"/>
    <!-- Right Pages (Cream) -->
    <path d="M8,-62 Q45,-68 85,-55 L85,55 Q45,62 8,68 Z" fill="#fffbeb" stroke="#18181b" stroke-width="6"/>
    <!-- Text Lines on Left Page -->
    <g stroke="#18181b" stroke-width="4" stroke-linecap="round">
      <line x1="-70" y1="-38" x2="-25" y2="-43"/>
      <line x1="-70" y1="-20" x2="-22" y2="-25"/>
      <line x1="-70" y1="-2" x2="-20" y2="-7"/>
      <line x1="-70" y1="16" x2="-25" y2="11"/>
      <line x1="-70" y1="34" x2="-35" y2="29"/>
    </g>
    <!-- Text Lines on Right Page -->
    <g stroke="#18181b" stroke-width="4" stroke-linecap="round">
      <line x1="25" y1="-43" x2="70" y2="-38"/>
      <line x1="22" y1="-25" x2="70" y2="-20"/>
      <line x1="20" y1="-7" x2="70" y2="-2"/>
      <line x1="25" y1="11" x2="70" y2="16"/>
      <line x1="22" y1="29" x2="55" y2="34"/>
    </g>
  </g>

  <!-- Bottom-Left: Feather Quill Doodle -->
  <g transform="translate(180, 800) rotate(-28) scale(1.4)">
    <!-- Feather Vane -->
    <path d="M0,0 Q-35,-80 -20,-160 Q-15,-200 0,-240 Q15,-200 15,-160 Q20,-80 0,0 Z" fill="#94a3b8" stroke="#18181b" stroke-width="7" stroke-linejoin="round"/>
    <!-- Central Quill Shaft -->
    <line x1="0" y1="30" x2="0" y2="-235" stroke="#18181b" stroke-width="6" stroke-linecap="round"/>
    <!-- Feather Cuts/Barbs -->
    <path d="M-15,-140 L-2,-120 M-18,-90 L-2,-75 M12,-150 L2,-135 M14,-100 L2,-85" stroke="#18181b" stroke-width="4" stroke-linecap="round"/>
    <!-- Pointed Nib -->
    <polygon points="-4,30 4,30 0,55" fill="#475569" stroke="#18181b" stroke-width="4"/>
  </g>

  <!-- Center Title: Hand-drawn Style Sans -->
  <g transform="translate(960, 520)">
    <text x="0" y="-40" font-family="'Comic Sans MS', 'Chalkboard SE', 'Arial Rounded MT Bold', sans-serif" font-size="96" font-weight="900" fill="#18181b" text-anchor="middle" letter-spacing="3">${line1}</text>
    ${line2 ? `<text x="0" y="80" font-family="'Comic Sans MS', 'Chalkboard SE', 'Arial Rounded MT Bold', sans-serif" font-size="96" font-weight="900" fill="#18181b" text-anchor="middle" letter-spacing="3">${line2}</text>` : ''}
  </g>

  <!-- Bottom-Right: Tiny Thinking Stickman Watermark -->
  <g transform="translate(1840, 990) scale(0.45)">
    <circle cx="0" cy="-60" r="32" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <circle cx="-10" cy="-64" r="3" fill="#18181b"/>
    <circle cx="10" cy="-64" r="3" fill="#18181b"/>
    <line x1="0" y1="-28" x2="0" y2="40" stroke="#18181b" stroke-width="6"/>
    <rect x="-18" y="-28" width="36" height="50" rx="6" fill="#2563eb" stroke="#18181b" stroke-width="5"/>
    <line x1="-12" y1="40" x2="-22" y2="90" stroke="#18181b" stroke-width="6"/>
    <line x1="12" y1="40" x2="22" y2="90" stroke="#18181b" stroke-width="6"/>
    <!-- Hand on chin -->
    <path d="M-15,-10 Q-30,-25 -10,-40" stroke="#18181b" stroke-width="5" fill="none"/>
  </g>
</svg>`;
  }

  /* ========================================================================= */
  /*  SCENE: Living Room with Sofa & Modern Appliances (User Screenshot 5)     */
  /* ========================================================================= */
  renderLivingRoomAppliancesScene(scene) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <!-- Ceiling Lamp Light Cone Gradient -->
    <linearGradient id="livingLampCone" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#fef08a" stop-opacity="0.35"/>
      <stop offset="70%" stop-color="#fef9c3" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#fef9c3" stop-opacity="0"/>
    </linearGradient>
  </defs>

  <!-- Cream Room Walls -->
  <rect width="1920" height="740" fill="#f5edd8"/>
  <line x1="0" y1="740" x2="1920" y2="740" stroke="#18181b" stroke-width="8"/>

  <!-- Corner Perspective Seams (1-Point Perspective Room) -->
  <line x1="280" y1="0" x2="280" y2="740" stroke="#d4c7b0" stroke-width="4"/>
  <line x1="1640" y1="0" x2="1640" y2="740" stroke="#d4c7b0" stroke-width="4"/>

  <!-- Hand-Drawn Wall Texture Tick Marks -->
  <g stroke="#d5c8b2" stroke-width="3" stroke-linecap="round">
    <line x1="120" y1="180" x2="120" y2="220"/>
    <line x1="220" y1="340" x2="220" y2="380"/>
    <line x1="720" y1="140" x2="720" y2="175"/>
    <line x1="1220" y1="160" x2="1220" y2="195"/>
    <line x1="1720" y1="280" x2="1720" y2="320"/>
  </g>

  <!-- Hanging Ceiling Lamp with Light Cone -->
  <polygon points="960,130 320,740 1600,740" fill="url(#livingLampCone)"/>
  <g transform="translate(960, 0)">
    <line x1="0" y1="0" x2="0" y2="70" stroke="#18181b" stroke-width="7"/>
    <path d="M-140,130 L140,130 L90,70 L-90,70 Z" fill="#f59e0b" stroke="#18181b" stroke-width="7" stroke-linejoin="round"/>
    <ellipse cx="0" cy="130" rx="140" ry="22" fill="#fef08a" stroke="#18181b" stroke-width="7"/>
    <circle cx="0" cy="130" r="28" fill="#ffffff" stroke="#f59e0b" stroke-width="4"/>
  </g>

  <!-- Right Window Showing Tree Foliage & Blue Sky Outside -->
  <g transform="translate(1740, 360)">
    <rect x="-140" y="-240" width="260" height="460" rx="12" fill="#64748b" stroke="#18181b" stroke-width="10"/>
    <rect x="-120" y="-220" width="220" height="420" rx="6" fill="#bae6fd" stroke="#18181b" stroke-width="8"/>
    <path d="M-40,200 Q-80,60 -20,-20 Q-70,-100 0,-170 Q40,-90 60,-30 Q100,50 40,200 Z" 
          fill="#84cc16" stroke="#4d7c0f" stroke-width="7"/>
    <path d="M-20,150 Q20,80 -10,0" stroke="#365314" stroke-width="5" fill="none"/>
  </g>

  <!-- Left Potted Plant in Terracotta Pot -->
  <g transform="translate(260, 740)">
    <ellipse cx="0" cy="5" rx="75" ry="14" fill="rgba(15, 23, 42, 0.4)"/>
    <polygon points="-65,0 65,0 50,-140 -50,-140" fill="#c2410c" stroke="#18181b" stroke-width="8"/>
    <rect x="-65" y="-170" width="130" height="30" rx="6" fill="#9a3412" stroke="#18181b" stroke-width="7"/>
    <line x1="0" y1="-170" x2="0" y2="-440" stroke="#166534" stroke-width="12" stroke-linecap="round"/>
    <path d="M0,-240 Q-90,-270 -120,-320 Q-80,-340 0,-270" fill="#22c55e" stroke="#18181b" stroke-width="7"/>
    <path d="M0,-300 Q90,-340 120,-390 Q80,-400 0,-330" fill="#22c55e" stroke="#18181b" stroke-width="7"/>
    <path d="M0,-360 Q-80,-400 -90,-460 Q-50,-465 0,-390" fill="#22c55e" stroke="#18181b" stroke-width="7"/>
    <path d="M0,-410 Q0,-520 20,-530 Q40,-500 0,-430" fill="#22c55e" stroke="#18181b" stroke-width="7"/>
  </g>

  <!-- Wooden Floor with Perspective Planks -->
  <rect y="740" width="1920" height="340" fill="#3e2a1d"/>
  <g stroke="#18181b" stroke-width="6" stroke-linecap="round">
    <line x1="160" y1="740" x2="-20" y2="1080"/>
    <line x1="420" y1="740" x2="260" y2="1080"/>
    <line x1="720" y1="740" x2="600" y2="1080"/>
    <line x1="960" y1="740" x2="900" y2="1080"/>
    <line x1="1200" y1="740" x2="1220" y2="1080"/>
    <line x1="1480" y1="740" x2="1570" y2="1080"/>
    <line x1="1740" y1="740" x2="1880" y2="1080"/>
  </g>

  <!-- Modern Blue/Slate Sofa in Center -->
  <g transform="translate(960, 740)">
    <ellipse cx="0" cy="5" rx="490" ry="24" fill="rgba(15, 23, 42, 0.45)"/>
    <rect x="-430" y="-280" width="860" height="200" rx="30" fill="#475569" stroke="#18181b" stroke-width="10"/>
    <rect x="-480" y="-200" width="115" height="200" rx="26" fill="#334155" stroke="#18181b" stroke-width="10"/>
    <rect x="365" y="-200" width="115" height="200" rx="26" fill="#334155" stroke="#18181b" stroke-width="10"/>
    <rect x="-375" y="-140" width="370" height="140" rx="18" fill="#64748b" stroke="#18181b" stroke-width="9"/>
    <rect x="5" y="-140" width="370" height="140" rx="18" fill="#64748b" stroke="#18181b" stroke-width="9"/>
    <ellipse cx="-335" cy="-160" rx="55" ry="40" fill="#94a3b8" stroke="#18181b" stroke-width="7" transform="rotate(20 -335 -160)"/>
    <ellipse cx="335" cy="-160" rx="55" ry="40" fill="#94a3b8" stroke="#18181b" stroke-width="7" transform="rotate(-20 335 -160)"/>
  </g>

  <!-- Three Floating Modern Appliance Cards Above Sofa with Green Up-Arrows (Matching User Screenshot 4!) -->
  <!-- 1. Washing Machine (Left) -->
  <g transform="translate(670, 340)">
    <polygon points="0,-130 -30,-85 -12,-85 -12,-50 12,-50 12,-85 30,-85" fill="#22c55e" stroke="#18181b" stroke-width="6" stroke-linejoin="round"/>
    <rect x="-70" y="-40" width="140" height="150" rx="12" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
    <line x1="-70" y1="-10" x2="70" y2="-10" stroke="#18181b" stroke-width="5"/>
    <circle cx="0" cy="45" r="44" fill="#1e293b" stroke="#18181b" stroke-width="7"/>
    <circle cx="0" cy="45" r="34" fill="#38bdf8"/>
    <circle cx="38" cy="-25" r="6" fill="#18181b"/>
    <circle cx="16" cy="-25" r="6" fill="#18181b"/>
  </g>

  <!-- 2. Microwave Oven (Center) -->
  <g transform="translate(960, 300)">
    <polygon points="0,-120 -30,-75 -12,-75 -12,-40 12,-40 12,-75 30,-75" fill="#22c55e" stroke="#18181b" stroke-width="6" stroke-linejoin="round"/>
    <rect x="-90" y="-30" width="180" height="115" rx="12" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
    <rect x="-75" y="-15" width="110" height="85" rx="7" fill="#0f172a" stroke="#18181b" stroke-width="6"/>
    <line x1="55" y1="-10" x2="78" y2="-10" stroke="#18181b" stroke-width="5"/>
    <circle cx="66" cy="10" r="5" fill="#18181b"/>
    <circle cx="66" cy="30" r="5" fill="#18181b"/>
    <circle cx="66" cy="50" r="5" fill="#18181b"/>
  </g>

  <!-- 3. Modern Blue Sedan Car (Right) -->
  <g transform="translate(1250, 345)">
    <polygon points="0,-130 -30,-85 -12,-85 -12,-50 12,-50 12,-85 30,-85" fill="#22c55e" stroke="#18181b" stroke-width="6" stroke-linejoin="round"/>
    <path d="M-95,30 L-80,-5 L-45,-45 L45,-45 L80,-5 L100,20 L100,45 L-95,45 Z" 
          fill="#2563eb" stroke="#18181b" stroke-width="8" stroke-linejoin="round"/>
    <path d="M-38,-35 L-65,-5 L-8,-5 L-8,-35 Z" fill="#bae6fd" stroke="#18181b" stroke-width="6"/>
    <path d="M4,-35 L4,-5 L65,-5 L38,-35 Z" fill="#bae6fd" stroke="#18181b" stroke-width="6"/>
    <circle cx="-55" cy="45" r="22" fill="#0f172a" stroke="#18181b" stroke-width="7"/>
    <circle cx="-55" cy="45" r="9" fill="#94a3b8"/>
    <circle cx="55" cy="45" r="22" fill="#0f172a" stroke="#18181b" stroke-width="7"/>
    <circle cx="55" cy="45" r="9" fill="#94a3b8"/>
  </g>

  <!-- Shrugging Protagonist Stick Figure in Foreground (¯\_(ツ)_/¯) -->
  <g transform="translate(960, 740)">
    <ellipse cx="0" cy="285" rx="80" ry="14" fill="rgba(15, 23, 42, 0.4)"/>
    <line x1="-25" y1="20" x2="-45" y2="280" stroke="#18181b" stroke-width="14" stroke-linecap="round"/>
    <line x1="25" y1="20" x2="45" y2="280" stroke="#18181b" stroke-width="14" stroke-linecap="round"/>
    <ellipse cx="-55" cy="280" rx="22" ry="11" fill="#ffffff" stroke="#18181b" stroke-width="7"/>
    <ellipse cx="55" cy="280" rx="22" ry="11" fill="#ffffff" stroke="#18181b" stroke-width="7"/>
    <line x1="0" y1="-140" x2="0" y2="40" stroke="#18181b" stroke-width="15" stroke-linecap="round"/>

    <path d="M0,-110 Q-120,-130 -160,-170 Q-180,-190 -220,-170" stroke="#18181b" stroke-width="13" fill="none" stroke-linecap="round"/>
    <path d="M-220,-170 Q-250,-175 -260,-195 Q-240,-200 -220,-185" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <path d="M0,-110 Q120,-130 160,-170 Q180,-190 220,-170" stroke="#18181b" stroke-width="13" fill="none" stroke-linecap="round"/>
    <path d="M220,-170 Q250,-175 260,-195 Q240,-200 220,-185" fill="#ffffff" stroke="#18181b" stroke-width="6"/>

    <circle cx="0" cy="-245" r="90" fill="#ffffff" stroke="#18181b" stroke-width="12"/>
    <path d="M-42,-295 Q-26,-312 -10,-300" stroke="#18181b" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M42,-295 Q26,-312 10,-300" stroke="#18181b" stroke-width="7" fill="none" stroke-linecap="round"/>
    <circle cx="-30" cy="-255" r="10" fill="#18181b"/>
    <circle cx="30" cy="-255" r="10" fill="#18181b"/>
    <path d="M-28,-210 Q0,-180 28,-210" stroke="#18181b" stroke-width="8" fill="none" stroke-linecap="round"/>
  </g>
</svg>`;
  }

  /* ========================================================================= */
  /*  UNIVERSAL MULTI-DOMAIN ARCHETYPES                                        */
  /* ========================================================================= */

  // 1. Amazon Fulfillment / Warehouse
  renderAmazonWarehouseScene(scene = {}) {
    const title = scene.onScreenText || 'AMAZON FULFILLMENT';
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#f8fafc"/>
  <rect y="720" width="1920" height="360" fill="#e2e8f0"/>
  <line x1="0" y1="720" x2="1920" y2="720" stroke="#f59e0b" stroke-width="12" stroke-dasharray="30 20"/>
  <path d="M0,80 L1920,80 M120,0 L120,80 M480,0 L480,80 M960,0 L960,80 M1440,0 L1440,80 M1800,0 L1800,80" stroke="#94a3b8" stroke-width="6"/>
  <g transform="translate(300, 80)">
    <path d="M-40,0 L40,0 L20,30 L-20,30 Z" fill="#475569"/>
    <polygon points="0,30 -180,640 180,640" fill="#fef08a" opacity="0.15"/>
  </g>
  <g transform="translate(1000, 80)">
    <path d="M-40,0 L40,0 L20,30 L-20,30 Z" fill="#475569"/>
    <polygon points="0,30 -180,640 180,640" fill="#fef08a" opacity="0.15"/>
  </g>
  <g transform="translate(80, 140)">
    <rect x="0" y="0" width="22" height="600" fill="#ea580c" stroke="#18181b" stroke-width="4"/>
    <rect x="360" y="0" width="22" height="600" fill="#ea580c" stroke="#18181b" stroke-width="4"/>
    <rect x="720" y="0" width="22" height="600" fill="#ea580c" stroke="#18181b" stroke-width="4"/>
    <line x1="22" y1="20" x2="360" y2="180" stroke="#94a3b8" stroke-width="3"/>
    <line x1="22" y1="180" x2="360" y2="20" stroke="#94a3b8" stroke-width="3"/>
    <line x1="382" y1="20" x2="720" y2="180" stroke="#94a3b8" stroke-width="3"/>
    <line x1="382" y1="180" x2="720" y2="20" stroke="#94a3b8" stroke-width="3"/>
    <rect x="0" y="180" width="742" height="18" fill="#0284c7" stroke="#18181b" stroke-width="4"/>
    <rect x="40" y="60" width="140" height="120" rx="6" fill="#d97706" stroke="#18181b" stroke-width="5"/>
    <path d="M60,120 Q110,145 160,120" stroke="#18181b" stroke-width="4" fill="none"/>
    <polygon points="155,115 165,120 155,128" fill="#18181b"/>
    <rect x="220" y="40" width="120" height="140" rx="6" fill="#b45309" stroke="#18181b" stroke-width="5"/>
    <rect x="420" y="80" width="130" height="100" rx="6" fill="#d97706" stroke="#18181b" stroke-width="5"/>
    <rect x="580" y="50" width="120" height="130" rx="6" fill="#f59e0b" stroke="#18181b" stroke-width="5"/>
    <rect x="0" y="380" width="742" height="18" fill="#0284c7" stroke="#18181b" stroke-width="4"/>
    <rect x="50" y="240" width="160" height="140" rx="6" fill="#f59e0b" stroke="#18181b" stroke-width="5"/>
    <rect x="240" y="270" width="110" height="110" rx="6" fill="#d97706" stroke="#18181b" stroke-width="5"/>
    <rect x="400" y="230" width="140" height="150" rx="6" fill="#b45309" stroke="#18181b" stroke-width="5"/>
    <rect x="570" y="260" width="130" height="120" rx="6" fill="#d97706" stroke="#18181b" stroke-width="5"/>
    <rect x="0" y="580" width="742" height="18" fill="#0284c7" stroke="#18181b" stroke-width="4"/>
  </g>
  <g transform="translate(680, 740)">
    <rect x="0" y="0" width="180" height="50" rx="12" fill="#f97316" stroke="#18181b" stroke-width="6"/>
    <circle cx="35" cy="55" r="14" fill="#334155" stroke="#18181b" stroke-width="4"/>
    <circle cx="145" cy="55" r="14" fill="#334155" stroke="#18181b" stroke-width="4"/>
    <ellipse cx="90" cy="5" rx="60" ry="12" fill="#cbd5e1" stroke="#18181b" stroke-width="4"/>
    <text x="90" y="32" font-family="Arial, sans-serif" font-size="16" font-weight="900" fill="#ffffff" text-anchor="middle">AGV-04</text>
  </g>
  <g transform="translate(860, 560)">
    <line x1="80" y1="120" x2="60" y2="340" stroke="#334155" stroke-width="12" stroke-linecap="round"/>
    <line x1="560" y1="120" x2="580" y2="340" stroke="#334155" stroke-width="12" stroke-linecap="round"/>
    <rect x="20" y="100" width="620" height="40" rx="8" fill="#1e293b" stroke="#18181b" stroke-width="6"/>
    <g fill="#94a3b8">
      <circle cx="60" cy="120" r="12"/><circle cx="140" cy="120" r="12"/><circle cx="220" cy="120" r="12"/><circle cx="300" cy="120" r="12"/><circle cx="380" cy="120" r="12"/><circle cx="460" cy="120" r="12"/><circle cx="540" cy="120" r="12"/><circle cx="600" cy="120" r="12"/>
    </g>
    <g transform="translate(100, -20)">
      <rect x="0" y="0" width="130" height="120" rx="8" fill="#f59e0b" stroke="#18181b" stroke-width="6"/>
      <path d="M25,60 Q65,85 105,60" stroke="#18181b" stroke-width="5" fill="none" stroke-linecap="round"/>
      <polygon points="100,55 110,60 100,68" fill="#18181b"/>
      <rect x="20" y="15" width="45" height="30" fill="#ffffff" stroke="#18181b" stroke-width="2"/>
      <line x1="25" y1="22" x2="55" y2="22" stroke="#18181b" stroke-width="2"/>
      <line x1="25" y1="28" x2="50" y2="28" stroke="#18181b" stroke-width="2"/>
      <line x1="25" y1="34" x2="60" y2="34" stroke="#18181b" stroke-width="2"/>
    </g>
    <g transform="translate(290, 0)">
      <rect x="0" y="0" width="150" height="100" rx="8" fill="#d97706" stroke="#18181b" stroke-width="6"/>
      <path d="M30,50 Q75,70 120,50" stroke="#18181b" stroke-width="5" fill="none" stroke-linecap="round"/>
      <polygon points="115,45 125,50 115,58" fill="#18181b"/>
      <rect x="25" y="15" width="50" height="28" fill="#ffffff" stroke="#18181b" stroke-width="2"/>
    </g>
  </g>
  <g transform="translate(1620, 680)">
    <line x1="-25" y1="0" x2="-40" y2="280" stroke="#1e293b" stroke-width="16" stroke-linecap="round"/>
    <line x1="25" y1="0" x2="40" y2="280" stroke="#1e293b" stroke-width="16" stroke-linecap="round"/>
    <ellipse cx="-50" cy="280" rx="22" ry="12" fill="#18181b"/>
    <ellipse cx="50" cy="280" rx="22" ry="12" fill="#18181b"/>
    <rect x="-65" y="-200" width="130" height="210" rx="20" fill="#0d9488" stroke="#18181b" stroke-width="10"/>
    <path d="M-65,-180 L65,-180 L55,0 L-55,0 Z" fill="#facc15" stroke="#18181b" stroke-width="6" opacity="0.95"/>
    <line x1="-30" y1="-180" x2="-25" y2="0" stroke="#ffffff" stroke-width="8"/>
    <line x1="30" y1="-180" x2="25" y2="0" stroke="#ffffff" stroke-width="8"/>
    <circle cx="0" cy="-290" r="75" fill="#ffffff" stroke="#18181b" stroke-width="10"/>
    <circle cx="-25" cy="-300" r="8" fill="#18181b"/>
    <circle cx="25" cy="-300" r="8" fill="#18181b"/>
    <path d="M-20,-265 Q0,-240 20,-265" stroke="#18181b" stroke-width="7" fill="none" stroke-linecap="round"/>
    <g transform="translate(-80, -110)">
      <path d="M0,0 L-60,-30 L-75,-20 L-60,10 Z" fill="#ef4444" stroke="#18181b" stroke-width="6"/>
      <rect x="-70" y="-35" width="25" height="15" rx="3" fill="#18181b"/>
      <line x1="-80" y1="-25" x2="-350" y2="-25" stroke="#ef4444" stroke-width="6" stroke-dasharray="12 6" opacity="0.85"/>
      <circle cx="-350" cy="-25" r="8" fill="#ef4444"/>
    </g>
  </g>
  <g transform="translate(100, 50)">
    <rect width="360" height="50" rx="10" fill="#0f172a" stroke="#f59e0b" stroke-width="3"/>
    <text x="180" y="34" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#fbbf24" text-anchor="middle" letter-spacing="1.5">${escapeXml(title)}</text>
  </g>
</svg>`;
  }

  // 2. Doorstep Delivery & Van
  renderDeliveryDoorstepScene(scene = {}) {
    const title = scene.onScreenText || 'SAME-DAY DELIVERY';
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#f0f9ff"/>
  <rect y="700" width="1920" height="380" fill="#cbd5e1"/>
  <rect y="640" width="1920" height="60" fill="#94a3b8" stroke="#18181b" stroke-width="4"/>
  <circle cx="220" cy="160" r="60" fill="#fde047" stroke="#18181b" stroke-width="6"/>
  <g fill="#ffffff" stroke="#18181b" stroke-width="6">
    <circle cx="500" cy="180" r="45"/><circle cx="540" cy="160" r="55"/><circle cx="600" cy="180" r="45"/>
  </g>
  <g transform="translate(1180, 160)">
    <rect x="0" y="0" width="700" height="540" fill="#fed7aa" stroke="#18181b" stroke-width="8"/>
    <polygon points="-40,0 740,0 700,-60 0,-60" fill="#78350f" stroke="#18181b" stroke-width="8"/>
    <rect x="60" y="0" width="30" height="540" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <rect x="150" y="80" width="220" height="460" rx="8" fill="#1e293b" stroke="#18181b" stroke-width="8"/>
    <rect x="175" y="110" width="80" height="160" rx="4" fill="#334155" stroke="#18181b" stroke-width="4"/>
    <rect x="265" y="110" width="80" height="160" rx="4" fill="#334155" stroke="#18181b" stroke-width="4"/>
    <circle cx="340" cy="330" r="10" fill="#fbbf24" stroke="#18181b" stroke-width="4"/>
    <g transform="translate(100, 200)">
      <rect x="0" y="0" width="30" height="50" rx="6" fill="#fef08a" stroke="#18181b" stroke-width="4"/>
      <polygon points="15,25 -20,120 50,120" fill="#fef08a" opacity="0.2"/>
    </g>
    <rect x="130" y="520" width="260" height="40" rx="6" fill="#78350f" stroke="#18181b" stroke-width="6"/>
    <text x="260" y="546" font-family="Arial, sans-serif" font-size="16" font-weight="900" fill="#fed7aa" text-anchor="middle">WELCOME</text>
    <path d="M420,440 L470,440 L460,520 L430,520 Z" fill="#ea580c" stroke="#18181b" stroke-width="5"/>
    <circle cx="435" cy="420" r="25" fill="#22c55e" stroke="#18181b" stroke-width="4"/>
    <circle cx="455" cy="410" r="30" fill="#16a34a" stroke="#18181b" stroke-width="4"/>
  </g>
  <g transform="translate(140, 360)">
    <ellipse cx="380" cy="380" rx="360" ry="25" fill="#64748b" opacity="0.4"/>
    <path d="M40,320 L720,320 L720,40 L260,40 L160,120 L40,150 Z" fill="#0f172a" stroke="#18181b" stroke-width="10"/>
    <polygon points="160,125 240,60 240,150 140,150" fill="#e2e8f0" stroke="#18181b" stroke-width="6"/>
    <rect x="260" y="60" width="110" height="90" rx="4" fill="#e2e8f0" stroke="#18181b" stroke-width="6"/>
    <rect x="35" y="220" width="25" height="40" rx="6" fill="#fef08a" stroke="#18181b" stroke-width="4"/>
    <line x1="35" y1="270" x2="60" y2="270" stroke="#fbbf24" stroke-width="6"/>
    <g transform="translate(420, 160)">
      <path d="M0,40 Q80,90 160,40" stroke="#f97316" stroke-width="14" fill="none" stroke-linecap="round"/>
      <polygon points="150,30 175,40 155,55" fill="#f97316"/>
    </g>
    <g transform="translate(180, 330)">
      <circle cx="0" cy="0" r="55" fill="#18181b"/>
      <circle cx="0" cy="0" r="26" fill="#94a3b8" stroke="#ffffff" stroke-width="4"/>
    </g>
    <g transform="translate(580, 330)">
      <circle cx="0" cy="0" r="55" fill="#18181b"/>
      <circle cx="0" cy="0" r="26" fill="#94a3b8" stroke="#ffffff" stroke-width="4"/>
    </g>
  </g>
  <g transform="translate(1080, 620)">
    <line x1="-15" y1="0" x2="-50" y2="240" stroke="#1e293b" stroke-width="14" stroke-linecap="round"/>
    <line x1="15" y1="0" x2="60" y2="230" stroke="#1e293b" stroke-width="14" stroke-linecap="round"/>
    <ellipse cx="-60" cy="240" rx="20" ry="10" fill="#18181b"/>
    <ellipse cx="70" cy="230" rx="20" ry="10" fill="#18181b"/>
    <rect x="-45" y="-170" width="90" height="180" rx="16" fill="#0284c7" stroke="#18181b" stroke-width="8"/>
    <circle cx="0" cy="-240" r="65" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
    <path d="M-60,-270 L60,-270 L80,-250 L-60,-250 Z" fill="#0f172a" stroke="#18181b" stroke-width="5"/>
    <circle cx="15" cy="-245" r="7" fill="#18181b"/>
    <path d="M10,-220 Q25,-205 40,-220" stroke="#18181b" stroke-width="5" fill="none"/>
    <g transform="translate(50, -140)">
      <rect x="0" y="20" width="130" height="100" rx="6" fill="#f59e0b" stroke="#18181b" stroke-width="6"/>
      <path d="M20,70 Q60,90 100,70" stroke="#18181b" stroke-width="4" fill="none"/>
      <rect x="15" y="-60" width="100" height="80" rx="6" fill="#d97706" stroke="#18181b" stroke-width="6"/>
      <path d="M30,-20 Q65,-5 90,-20" stroke="#18181b" stroke-width="3" fill="none"/>
    </g>
  </g>
  <g transform="translate(100, 50)">
    <rect width="380" height="52" rx="10" fill="#0f172a" stroke="#38bdf8" stroke-width="3"/>
    <text x="190" y="35" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#38bdf8" text-anchor="middle" letter-spacing="1.5">${escapeXml(title)}</text>
  </g>
</svg>`;
  }

  // 3. Device App Interface & 1-Click Buy
  renderDeviceAppInterfaceScene(scene = {}) {
    const title = scene.onScreenText || '1-CLICK ORDERING';
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#f8fafc"/>
  <defs>
    <pattern id="dotGrid" width="40" height="40" patternUnits="userSpaceOnUse">
      <circle cx="20" cy="20" r="2" fill="#cbd5e1"/>
    </pattern>
  </defs>
  <rect width="1920" height="1080" fill="url(#dotGrid)"/>
  <g transform="translate(420, 80)">
    <rect x="20" y="20" width="540" height="920" rx="56" fill="#94a3b8" opacity="0.3"/>
    <rect x="0" y="0" width="540" height="920" rx="56" fill="#0f172a" stroke="#18181b" stroke-width="8"/>
    <rect x="20" y="20" width="500" height="880" rx="44" fill="#ffffff" stroke="#18181b" stroke-width="4"/>
    <rect x="190" y="35" width="160" height="30" rx="15" fill="#0f172a"/>
    <circle cx="310" cy="50" r="5" fill="#1e293b"/>
    <g transform="translate(45, 90)">
      <rect width="450" height="50" rx="25" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="3"/>
      <circle cx="35" cy="25" r="10" fill="none" stroke="#64748b" stroke-width="3"/>
      <line x1="42" y1="32" x2="52" y2="42" stroke="#64748b" stroke-width="3" stroke-linecap="round"/>
      <text x="70" y="32" font-family="Arial, sans-serif" font-size="18" fill="#64748b">Search Products...</text>
      <g transform="translate(390, 10)">
        <path d="M0,5 L8,5 L16,22 L32,22 L36,10 L10,10" fill="none" stroke="#0f172a" stroke-width="3"/>
        <circle cx="18" cy="27" r="3" fill="#0f172a"/><circle cx="30" cy="27" r="3" fill="#0f172a"/>
        <circle cx="30" cy="4" r="8" fill="#ea580c"/>
        <text x="30" y="7" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff" text-anchor="middle">1</text>
      </g>
    </g>
    <g transform="translate(45, 170)">
      <rect width="450" height="420" rx="20" fill="#f8fafc" stroke="#e2e8f0" stroke-width="3"/>
      <rect x="125" y="40" width="200" height="180" rx="16" fill="#fef3c7" stroke="#f59e0b" stroke-width="5"/>
      <path d="M165,130 Q225,165 285,130" stroke="#18181b" stroke-width="5" fill="none"/>
      <polygon points="280,125 292,130 282,138" fill="#18181b"/>
      <g transform="translate(135, 250)">
        <text x="0" y="0" font-family="Arial, sans-serif" font-size="24" fill="#f59e0b">★★★★★</text>
        <text x="120" y="-3" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#475569">(14,892)</text>
      </g>
      <text x="50" y="310" font-family="Arial, sans-serif" font-size="34" font-weight="900" fill="#0f172a">$29.99</text>
      <rect x="220" y="280" width="120" height="36" rx="8" fill="#0284c7"/>
      <text x="280" y="304" font-family="Arial, sans-serif" font-size="16" font-weight="900" fill="#ffffff" text-anchor="middle">⚡ PRIME</text>
      <text x="50" y="350" font-family="Arial, sans-serif" font-size="16" fill="#16a34a" font-weight="bold">FREE Delivery Tomorrow</text>
    </g>
    <g transform="translate(45, 630)">
      <rect width="450" height="74" rx="37" fill="#fbbf24" stroke="#d97706" stroke-width="4"/>
      <text x="225" y="48" font-family="Arial, sans-serif" font-size="28" font-weight="900" fill="#0f172a" text-anchor="middle" letter-spacing="1">⚡ BUY NOW WITH 1-CLICK</text>
    </g>
    <circle cx="270" cy="667" r="45" fill="none" stroke="#ea580c" stroke-width="6" stroke-dasharray="10 8" opacity="0.8"/>
  </g>
  <g transform="translate(1420, 620)">
    <line x1="-25" y1="0" x2="-45" y2="280" stroke="#1e3a8a" stroke-width="16" stroke-linecap="round"/>
    <line x1="25" y1="0" x2="45" y2="280" stroke="#1e3a8a" stroke-width="16" stroke-linecap="round"/>
    <ellipse cx="-55" cy="280" rx="22" ry="12" fill="#18181b"/>
    <ellipse cx="55" cy="280" rx="22" ry="12" fill="#18181b"/>
    <rect x="-65" y="-200" width="130" height="210" rx="20" fill="#0d9488" stroke="#18181b" stroke-width="10"/>
    <circle cx="0" cy="-290" r="80" fill="#ffffff" stroke="#18181b" stroke-width="10"/>
    <circle cx="-25" cy="-300" r="9" fill="#18181b"/>
    <circle cx="25" cy="-300" r="9" fill="#18181b"/>
    <path d="M-25,-260 Q0,-220 25,-260 Z" fill="#ea580c" stroke="#18181b" stroke-width="6"/>
    <path d="M-60,-140 Q-200,-160 -360,-120" stroke="#18181b" stroke-width="14" fill="none" stroke-linecap="round"/>
    <circle cx="-360" cy="-120" r="14" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <g transform="translate(-320, -180)">
      <text x="0" y="0" font-size="40" fill="#fbbf24">✨</text>
    </g>
    <g transform="translate(120, -280)">
      <text x="0" y="0" font-size="44" fill="#fbbf24">✦</text>
    </g>
  </g>
  <g transform="translate(100, 50)">
    <rect width="360" height="52" rx="10" fill="#0f172a" stroke="#fbbf24" stroke-width="3"/>
    <text x="180" y="35" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#fbbf24" text-anchor="middle" letter-spacing="1.5">${escapeXml(title)}</text>
  </g>
</svg>`;
  }

  // 4. Global Supply Chain & Air/Ocean Freight
  renderGlobalSupplyChainScene(scene = {}) {
    const title = scene.onScreenText || 'GLOBAL SUPPLY CHAIN';
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#f0f9ff"/>
  <g transform="translate(480, 500)">
    <circle cx="0" cy="0" r="380" fill="#e0f2fe" stroke="#0284c7" stroke-width="8"/>
    <ellipse cx="0" cy="0" rx="380" ry="180" fill="none" stroke="#bae6fd" stroke-width="4"/>
    <line x1="-380" y1="0" x2="380" y2="0" stroke="#bae6fd" stroke-width="4"/>
    <line x1="0" y1="-380" x2="0" y2="380" stroke="#bae6fd" stroke-width="4"/>
    <path d="M-240,-180 Q-160,-220 -80,-140 Q-20,-110 -100,-40 Q-220,-80 -240,-180 Z" fill="#86efac" stroke="#16a34a" stroke-width="4"/>
    <path d="M60,-160 Q180,-180 240,-100 Q200,20 120,40 Q40,-20 60,-160 Z" fill="#86efac" stroke="#16a34a" stroke-width="4"/>
    <path d="M-140,40 Q-80,20 -40,120 Q-100,240 -160,180 Q-180,80 -140,40 Z" fill="#86efac" stroke="#16a34a" stroke-width="4"/>
    <path d="M80,80 Q160,60 220,160 Q180,280 80,220 Z" fill="#86efac" stroke="#16a34a" stroke-width="4"/>
    <path d="M-120,-110 Q50,-280 180,-100" fill="none" stroke="#ea580c" stroke-width="6" stroke-dasharray="14 10"/>
    <g transform="translate(30, -210) rotate(15)">
      <polygon points="0,-12 36,0 0,12 8,0" fill="#0284c7" stroke="#18181b" stroke-width="3"/>
      <line x1="12" y1="-18" x2="16" y2="18" stroke="#0284c7" stroke-width="4" stroke-linecap="round"/>
    </g>
  </g>
  <g transform="translate(0, 820)">
    <rect y="40" width="1920" height="220" fill="#0284c7"/>
    <path d="M0,40 Q160,0 320,40 T640,40 T960,40 T1280,40 T1600,40 T1920,40 L1920,260 L0,260 Z" fill="#0369a1"/>
  </g>
  <g transform="translate(1020, 680)">
    <path d="M0,140 L700,140 L640,240 L80,240 Z" fill="#1e293b" stroke="#18181b" stroke-width="8"/>
    <path d="M60,200 L660,200 L640,240 L80,240 Z" fill="#dc2626"/>
    <rect x="520" y="0" width="120" height="140" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <rect x="540" y="20" width="80" height="30" fill="#38bdf8"/>
    <rect x="570" y="-30" width="16" height="30" fill="#ea580c"/>
    <g transform="translate(40, 20)">
      <rect x="0" y="60" width="100" height="55" fill="#ef4444" stroke="#18181b" stroke-width="4"/>
      <rect x="105" y="60" width="100" height="55" fill="#3b82f6" stroke="#18181b" stroke-width="4"/>
      <rect x="210" y="60" width="100" height="55" fill="#22c55e" stroke="#18181b" stroke-width="4"/>
      <rect x="315" y="60" width="100" height="55" fill="#f59e0b" stroke="#18181b" stroke-width="4"/>
      <rect x="420" y="60" width="90" height="55" fill="#8b5cf6" stroke="#18181b" stroke-width="4"/>
      <rect x="30" y="0" width="100" height="55" fill="#f59e0b" stroke="#18181b" stroke-width="4"/>
      <rect x="135" y="0" width="100" height="55" fill="#ef4444" stroke="#18181b" stroke-width="4"/>
      <rect x="240" y="0" width="100" height="55" fill="#3b82f6" stroke="#18181b" stroke-width="4"/>
      <rect x="345" y="0" width="100" height="55" fill="#10b981" stroke="#18181b" stroke-width="4"/>
    </g>
  </g>
  <g transform="translate(820, 280)">
    <path d="M0,0 Q180,-40 360,60" fill="none" stroke="#f59e0b" stroke-width="8" stroke-linecap="round"/>
    <polygon points="350,45 375,65 355,75" fill="#f59e0b"/>
    <circle cx="180" cy="-20" r="32" fill="#ffffff" stroke="#f59e0b" stroke-width="4"/>
    <text x="180" y="-12" font-family="Arial, sans-serif" font-size="24" font-weight="900" fill="#0f172a" text-anchor="middle">📦</text>
  </g>
  <g transform="translate(100, 50)">
    <rect width="380" height="52" rx="10" fill="#0f172a" stroke="#0284c7" stroke-width="3"/>
    <text x="190" y="35" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#38bdf8" text-anchor="middle" letter-spacing="1.5">${escapeXml(title)}</text>
  </g>
</svg>`;
  }

  // 5. Cloud Datacenter, Server & Software Coding
  renderCodingDatacenterScene(scene = {}) {
    const title = scene.onScreenText || 'CLOUD & INFRASTRUCTURE';
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#0f172a"/>
  <g transform="translate(120, 140)">
    <rect x="0" y="0" width="280" height="780" rx="14" fill="#1e293b" stroke="#334155" stroke-width="8"/>
    <line x1="30" y1="0" x2="30" y2="780" stroke="#475569" stroke-width="4"/>
    <line x1="250" y1="0" x2="250" y2="780" stroke="#475569" stroke-width="4"/>
    ${[60, 140, 220, 300, 380, 460, 540, 620, 700].map(y => `
      <rect x="35" y="${y - 45}" width="210" height="40" rx="6" fill="#0f172a" stroke="#334155" stroke-width="3"/>
      <circle cx="55" cy="${y - 25}" r="5" fill="#22c55e"/>
      <circle cx="75" cy="${y - 25}" r="5" fill="#06b6d4"/>
      <circle cx="95" cy="${y - 25}" r="5" fill="#3b82f6"/>
      <line x1="120" y1="${y - 25}" x2="230" y2="${y - 25}" stroke="#475569" stroke-width="2" stroke-dasharray="8 4"/>
    `).join('')}

    <g transform="translate(320, 0)">
      <rect x="0" y="0" width="280" height="780" rx="14" fill="#1e293b" stroke="#334155" stroke-width="8"/>
      <line x1="30" y1="0" x2="30" y2="780" stroke="#475569" stroke-width="4"/>
      <line x1="250" y1="0" x2="250" y2="780" stroke="#475569" stroke-width="4"/>
      ${[60, 140, 220, 300, 380, 460, 540, 620, 700].map(y => `
        <rect x="35" y="${y - 45}" width="210" height="40" rx="6" fill="#0f172a" stroke="#334155" stroke-width="3"/>
        <circle cx="55" cy="${y - 25}" r="5" fill="#22c55e"/>
        <circle cx="75" cy="${y - 25}" r="5" fill="#f59e0b"/>
        <circle cx="95" cy="${y - 25}" r="5" fill="#06b6d4"/>
        <line x1="120" y1="${y - 25}" x2="230" y2="${y - 25}" stroke="#475569" stroke-width="2" stroke-dasharray="8 4"/>
      `).join('')}
    </g>
  </g>

  <g transform="translate(1000, 140)">
    <path d="M60,140 Q0,140 0,80 Q0,20 60,30 Q90,-30 170,-10 Q240,-40 300,20 Q360,10 360,70 Q380,140 310,140 Z" fill="#1e293b" stroke="#38bdf8" stroke-width="8"/>
    <g transform="translate(180, 65)">
      <path d="M-40,0 Q-20,-30 10,-30 Q40,-30 40,-10" fill="none" stroke="#22c55e" stroke-width="6"/>
      <polygon points="35,-15 45,-5 35,0" fill="#22c55e"/>
      <path d="M40,10 Q20,40 -10,40 Q-40,40 -40,20" fill="none" stroke="#38bdf8" stroke-width="6"/>
      <polygon points="-35,25 -45,15 -35,10" fill="#38bdf8"/>
    </g>
    <text x="180" y="125" font-family="'Courier New', monospace" font-size="16" font-weight="bold" fill="#94a3b8" text-anchor="middle">AWS CLOUD COMPUTE</text>
  </g>

  <g transform="translate(900, 380)">
    <rect x="0" y="0" width="850" height="480" rx="20" fill="#1e293b" stroke="#334155" stroke-width="8"/>
    <rect x="15" y="15" width="820" height="450" rx="14" fill="#030712"/>
    <circle cx="45" cy="40" r="7" fill="#ef4444"/>
    <circle cx="65" cy="40" r="7" fill="#f59e0b"/>
    <circle cx="85" cy="40" r="7" fill="#22c55e"/>
    <text x="425" y="44" font-family="Arial, sans-serif" font-size="16" fill="#64748b" text-anchor="middle">automation_pipeline.py</text>

    <g transform="translate(50, 90)" font-family="'Courier New', monospace" font-size="20" font-weight="bold">
      <text x="0" y="0"><tspan fill="#ec4899">import</tspan> <tspan fill="#38bdf8">boto3, cloud_scale</tspan></text>
      <text x="0" y="38"><tspan fill="#818cf8">class</tspan> <tspan fill="#facc15">AutonomousFulfillmentSystem</tspan>:</text>
      <text x="30" y="76"><tspan fill="#ec4899">def</tspan> <tspan fill="#60a5fa">dispatch_order</tspan>(<tspan fill="#f97316">order_id</tspan>):</text>
      <text x="60" y="114"><tspan fill="#34d399"># Real-time robotics routing</tspan></text>
      <text x="60" y="152"><tspan fill="#f87171">robot</tspan> = <tspan fill="#facc15">KivaFleet</tspan>.<tspan fill="#60a5fa">assign_optimal_pod</tspan>()</text>
      <text x="60" y="190"><tspan fill="#f87171">robot</tspan>.<tspan fill="#60a5fa">navigate_to_packstation</tspan>(speed=<tspan fill="#a78bfa">"turbo"</tspan>)</text>
      <text x="60" y="228"><tspan fill="#ec4899">return</tspan> { <tspan fill="#a78bfa">"status"</tspan>: <tspan fill="#4ade80">"FULFILLED_IN_60_SECONDS"</tspan> }</text>
    </g>

    <rect x="380" y="480" width="90" height="90" fill="#334155"/>
    <ellipse cx="425" cy="570" rx="120" ry="20" fill="#475569"/>
  </g>

  <g transform="translate(100, 50)">
    <rect width="400" height="52" rx="10" fill="#1e293b" stroke="#38bdf8" stroke-width="3"/>
    <text x="200" y="35" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#38bdf8" text-anchor="middle" letter-spacing="1.5">${escapeXml(title)}</text>
  </g>
</svg>`;
  }

  // 6. Business Growth, Metrics & Financials
  renderBusinessGrowthScene(scene = {}) {
    const title = scene.onScreenText || 'EXPONENTIAL GROWTH';
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fefcf3"/>
  <g transform="translate(180, 120)">
    <line x1="200" y1="780" x2="300" y2="920" stroke="#78350f" stroke-width="12" stroke-linecap="round"/>
    <line x1="900" y1="780" x2="800" y2="920" stroke="#78350f" stroke-width="12" stroke-linecap="round"/>
    <line x1="550" y1="780" x2="550" y2="940" stroke="#522709" stroke-width="10" stroke-linecap="round"/>

    <rect x="0" y="0" width="1100" height="760" rx="24" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
    <rect x="25" y="25" width="1050" height="710" rx="14" fill="none" stroke="#e2e8f0" stroke-width="4" stroke-dasharray="14 10"/>

    <line x1="120" y1="620" x2="1000" y2="620" stroke="#94a3b8" stroke-width="6"/>
    <line x1="120" y1="620" x2="120" y2="140" stroke="#94a3b8" stroke-width="6"/>

    <g transform="translate(180, 620)">
      <rect x="0" y="-120" width="100" height="120" rx="6" fill="#93c5fd" stroke="#18181b" stroke-width="4"/>
      <text x="50" y="35" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#64748b" text-anchor="middle">2021</text>
      
      <rect x="180" y="-220" width="100" height="220" rx="6" fill="#60a5fa" stroke="#18181b" stroke-width="4"/>
      <text x="230" y="35" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#64748b" text-anchor="middle">2022</text>

      <rect x="360" y="-350" width="100" height="350" rx="6" fill="#3b82f6" stroke="#18181b" stroke-width="4"/>
      <text x="410" y="35" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#64748b" text-anchor="middle">2023</text>

      <rect x="540" y="-520" width="100" height="520" rx="6" fill="#16a34a" stroke="#18181b" stroke-width="4"/>
      <text x="590" y="35" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#16a34a" text-anchor="middle">TODAY</text>
    </g>

    <path d="M220,530 Q540,480 860,130" fill="none" stroke="#22c55e" stroke-width="12" stroke-linecap="round"/>
    <polygon points="850,110 885,120 865,155" fill="#22c55e"/>

    <g transform="translate(680, 80)">
      <rect width="280" height="70" rx="35" fill="#22c55e" stroke="#15803d" stroke-width="4"/>
      <text x="140" y="47" font-family="Arial, sans-serif" font-size="32" font-weight="900" fill="#ffffff" text-anchor="middle">+480% GROWTH</text>
    </g>
  </g>

  <g transform="translate(1560, 620)">
    <line x1="-25" y1="0" x2="-45" y2="280" stroke="#1e3a8a" stroke-width="16" stroke-linecap="round"/>
    <line x1="25" y1="0" x2="45" y2="280" stroke="#1e3a8a" stroke-width="16" stroke-linecap="round"/>
    <ellipse cx="-55" cy="280" rx="22" ry="12" fill="#18181b"/>
    <ellipse cx="55" cy="280" rx="22" ry="12" fill="#18181b"/>
    <rect x="-65" y="-200" width="130" height="210" rx="20" fill="#0d9488" stroke="#18181b" stroke-width="10"/>
    <circle cx="0" cy="-290" r="80" fill="#ffffff" stroke="#18181b" stroke-width="10"/>
    <circle cx="-25" cy="-300" r="8" fill="#18181b"/>
    <circle cx="25" cy="-300" r="8" fill="#18181b"/>
    <path d="M-20,-265 Q0,-240 20,-265" stroke="#18181b" stroke-width="7" fill="none" stroke-linecap="round"/>

    <path d="M-55,-150 Q-160,-220 -280,-300" stroke="#18181b" stroke-width="14" fill="none" stroke-linecap="round"/>
    <line x1="-280" y1="-300" x2="-560" y2="-440" stroke="#ef4444" stroke-width="6" stroke-dasharray="10 6"/>
    <circle cx="-560" cy="-440" r="10" fill="#ef4444"/>
  </g>

  <g transform="translate(100, 50)">
    <rect width="360" height="52" rx="10" fill="#0f172a" stroke="#22c55e" stroke-width="3"/>
    <text x="180" y="35" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#22c55e" text-anchor="middle" letter-spacing="1.5">${escapeXml(title)}</text>
  </g>
</svg>`;
  }

  // 7. Robotic Automation & Smart Factory
  renderFactoryAssemblyScene(scene = {}) {
    const title = scene.onScreenText || 'ROBOTIC AUTOMATION';
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#f8fafc"/>
  <rect y="750" width="1920" height="330" fill="#e2e8f0"/>
  <g transform="translate(0, 750)">
    <rect width="1920" height="40" fill="#fbbf24"/>
    ${Array.from({length: 30}, (_, i) => `<polygon points="${i*70},0 ${i*70+35},0 ${i*70-5},40 ${i*70-40},40" fill="#18181b"/>`).join('')}
  </g>

  <g transform="translate(180, 560)">
    <rect x="0" y="80" width="1560" height="50" rx="8" fill="#1e293b" stroke="#18181b" stroke-width="6"/>
    ${Array.from({length: 12}, (_, i) => `<circle cx="${100 + i*130}" cy="105" r="14" fill="#94a3b8"/>`).join('')}
    ${[200, 520, 840, 1160].map(x => `
      <rect x="${x}" y="30" width="140" height="50" rx="6" fill="#15803d" stroke="#18181b" stroke-width="4"/>
      <rect x="${x+40}" y="40" width="40" height="30" fill="#0f172a"/>
      <circle cx="${x+20}" cy="55" r="6" fill="#facc15"/>
    `).join('')}
  </g>

  <g transform="translate(960, 480)">
    <rect x="-120" y="270" width="240" height="60" rx="12" fill="#334155" stroke="#18181b" stroke-width="8"/>
    <rect x="-80" y="190" width="160" height="80" rx="16" fill="#ea580c" stroke="#18181b" stroke-width="8"/>

    <circle cx="0" cy="180" r="35" fill="#f97316" stroke="#18181b" stroke-width="7"/>
    <line x1="0" y1="180" x2="-80" y2="-40" stroke="#ea580c" stroke-width="32" stroke-linecap="round"/>
    <line x1="0" y1="180" x2="-80" y2="-40" stroke="#18181b" stroke-width="6"/>

    <circle cx="-80" cy="-40" r="30" fill="#f97316" stroke="#18181b" stroke-width="7"/>
    <line x1="-80" y1="-40" x2="80" y2="-180" stroke="#ea580c" stroke-width="26" stroke-linecap="round"/>

    <circle cx="80" cy="-180" r="24" fill="#f97316" stroke="#18181b" stroke-width="6"/>
    <path d="M80,-180 L80,-60 M60,-60 L100,-60 M50,-60 L50,0 M110,-60 L110,0" stroke="#1e293b" stroke-width="8" fill="none" stroke-linecap="round"/>
    <g transform="translate(80, 20)">
      <polygon points="0,-15 4,-4 15,0 4,4 0,15 -4,4 -15,0 -4,-4" fill="#facc15"/>
      <polygon points="15,-15 17,-8 25,-5 17,-2 15,5 13,-2 5,-5 13,-8" fill="#fbbf24"/>
    </g>
  </g>

  <g transform="translate(360, 260)" stroke="#cbd5e1" stroke-width="6" fill="#f1f5f9">
    <circle cx="0" cy="0" r="90"/>
    <circle cx="0" cy="0" r="35" fill="#f8fafc"/>
  </g>

  <g transform="translate(100, 50)">
    <rect width="360" height="52" rx="10" fill="#0f172a" stroke="#ea580c" stroke-width="3"/>
    <text x="180" y="35" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#ea580c" text-anchor="middle" letter-spacing="1.5">${escapeXml(title)}</text>
  </g>
</svg>`;
  }

  // 8. Science Lab & Research
  renderScienceLabScene(scene = {}) {
    const title = scene.onScreenText || 'LAB RESEARCH';
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fefcf3"/>
  <rect y="740" width="1920" height="340" fill="#78350f" stroke="#18181b" stroke-width="8"/>
  <rect y="740" width="1920" height="40" fill="#b45309"/>

  <g transform="translate(140, 140)">
    <rect width="720" height="480" rx="16" fill="#1e293b" stroke="#78350f" stroke-width="12"/>
    <path d="M80,180 Q140,100 200,180 T320,180 T440,180 T560,180 T680,180" fill="none" stroke="#38bdf8" stroke-width="5"/>
    <path d="M80,180 Q140,260 200,180 T320,180 T440,180 T560,180 T680,180" fill="none" stroke="#4ade80" stroke-width="5"/>
    ${[140, 200, 260, 320, 380, 440, 500, 560, 620].map(x => `<line x1="${x}" y1="140" x2="${x}" y2="220" stroke="#fef08a" stroke-width="3"/>`).join('')}
    <g transform="translate(380, 360)">
      <circle cx="0" cy="0" r="14" fill="#ef4444"/>
      <ellipse cx="0" cy="0" rx="80" ry="30" fill="none" stroke="#94a3b8" stroke-width="3" transform="rotate(30)"/>
      <ellipse cx="0" cy="0" rx="80" ry="30" fill="none" stroke="#94a3b8" stroke-width="3" transform="rotate(-30)"/>
      <circle cx="60" cy="20" r="6" fill="#38bdf8"/>
    </g>
  </g>

  <g transform="translate(1040, 520)">
    <rect x="0" y="200" width="140" height="30" rx="6" fill="#334155" stroke="#18181b" stroke-width="5"/>
    <path d="M40,200 L40,80 Q40,0 100,0 L120,0" fill="none" stroke="#334155" stroke-width="16" stroke-linecap="round"/>
    <rect x="100" y="-30" width="30" height="90" rx="6" fill="#94a3b8" stroke="#18181b" stroke-width="5" transform="rotate(15 115 15)"/>
    <rect x="60" y="120" width="90" height="12" fill="#18181b"/>
  </g>

  <g transform="translate(1280, 560)">
    <path d="M60,0 L80,0 L80,50 L140,170 Q145,180 135,180 L5,180 Q-5,180 0,170 L60,50 Z" fill="#e0f2fe" stroke="#18181b" stroke-width="6"/>
    <path d="M22,130 L118,130 L135,175 L5,175 Z" fill="#06b6d4" opacity="0.85"/>
    <circle cx="60" cy="110" r="8" fill="#ffffff" stroke="#06b6d4" stroke-width="2"/>
    <circle cx="85" cy="80" r="6" fill="#ffffff" stroke="#06b6d4" stroke-width="2"/>
    <circle cx="70" cy="50" r="10" fill="#ffffff" stroke="#06b6d4" stroke-width="2"/>

    <g transform="translate(180, 40)">
      <rect x="0" y="100" width="220" height="40" rx="6" fill="#d97706" stroke="#18181b" stroke-width="4"/>
      ${[
        {x: 30, color: '#ef4444'},
        {x: 80, color: '#22c55e'},
        {x: 130, color: '#3b82f6'},
        {x: 180, color: '#eab308'}
      ].map(t => `
        <rect x="${t.x}" y="-20" width="28" height="120" rx="14" fill="#ffffff" stroke="#18181b" stroke-width="4"/>
        <rect x="${t.x+2}" y="30" width="24" height="68" rx="12" fill="${t.color}" opacity="0.85"/>
      `).join('')}
    </g>
  </g>

  <g transform="translate(1720, 640)">
    <circle cx="0" cy="-280" r="75" fill="#ffffff" stroke="#18181b" stroke-width="10"/>
    <circle cx="-25" cy="-290" r="8" fill="#18181b"/>
    <circle cx="25" cy="-290" r="8" fill="#18181b"/>
    <path d="M-20,-255 Q0,-230 20,-255" stroke="#18181b" stroke-width="7" fill="none" stroke-linecap="round"/>
    <rect x="-65" y="-190" width="130" height="200" rx="16" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <path d="M-30,-190 L0,-120 L30,-190" stroke="#18181b" stroke-width="5" fill="none"/>
    <rect x="-85" y="-90" width="40" height="45" rx="6" fill="#ffffff" stroke="#18181b" stroke-width="4"/>
    <path d="M-55,-140 Q-120,-170 -160,-220" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
    <rect x="-175" y="-270" width="24" height="70" rx="12" fill="#22c55e" stroke="#18181b" stroke-width="4"/>
  </g>

  <g transform="translate(100, 50)">
    <rect width="360" height="52" rx="10" fill="#0f172a" stroke="#06b6d4" stroke-width="3"/>
    <text x="180" y="35" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#06b6d4" text-anchor="middle" letter-spacing="1.5">${escapeXml(title)}</text>
  </g>
</svg>`;
  }

  // 9. Space Exploration & Rocket Launch
  renderSpaceRocketScene(scene = {}) {
    const title = scene.onScreenText || 'EXPLORATION & SPACE';
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#090d16"/>
  ${[
    [100, 150], [300, 80], [520, 220], [780, 90], [1200, 140], [1480, 80], [1760, 200],
    [200, 400], [450, 550], [1350, 480], [1620, 360], [1820, 580]
  ].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${(x % 3) + 2}" fill="#ffffff" opacity="${0.6 + (y % 4)*0.1}"/>`).join('')}

  <g transform="translate(1560, 240)">
    <circle cx="0" cy="0" r="90" fill="#fde047" stroke="#ca8a04" stroke-width="4"/>
    <ellipse cx="0" cy="0" rx="180" ry="35" fill="none" stroke="#fef08a" stroke-width="12" opacity="0.75" transform="rotate(-20)"/>
  </g>

  <g transform="translate(380, 260) rotate(25)">
    <rect x="-30" y="-30" width="60" height="60" rx="8" fill="#e2e8f0" stroke="#18181b" stroke-width="4"/>
    <rect x="-140" y="-20" width="100" height="40" fill="#0284c7" stroke="#18181b" stroke-width="3"/>
    <rect x="40" y="-20" width="100" height="40" fill="#0284c7" stroke="#18181b" stroke-width="3"/>
    <line x1="0" y1="30" x2="0" y2="60" stroke="#94a3b8" stroke-width="4"/>
    <circle cx="0" cy="65" r="8" fill="#ea580c"/>
  </g>

  <g transform="translate(960, 480) rotate(-25)">
    <path d="M-60,180 L60,180 L60,-120 Q60,-260 0,-320 Q-60,-260 -60,-120 Z" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
    <rect x="-60" y="-80" width="120" height="40" fill="#ea580c"/>
    <circle cx="0" cy="-160" r="28" fill="#38bdf8" stroke="#18181b" stroke-width="6"/>

    <polygon points="-60,100 -120,200 -60,180" fill="#0284c7" stroke="#18181b" stroke-width="6"/>
    <polygon points="60,100 120,200 60,180" fill="#0284c7" stroke="#18181b" stroke-width="6"/>

    <polygon points="-40,180 40,180 30,220 -30,220" fill="#334155" stroke="#18181b" stroke-width="5"/>

    <polygon points="-35,220 35,220 0,420" fill="#ef4444"/>
    <polygon points="-25,220 25,220 0,360" fill="#f97316"/>
    <polygon points="-15,220 15,220 0,290" fill="#fde047"/>
  </g>

  <g transform="translate(1200, 920)" fill="#e2e8f0" opacity="0.85">
    <circle cx="-160" cy="0" r="100"/>
    <circle cx="0" cy="-40" r="130"/>
    <circle cx="160" cy="0" r="110"/>
  </g>

  <g transform="translate(100, 50)">
    <rect width="380" height="52" rx="10" fill="#1e293b" stroke="#facc15" stroke-width="3"/>
    <text x="190" y="35" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#facc15" text-anchor="middle" letter-spacing="1.5">${escapeXml(title)}</text>
  </g>
</svg>`;
  }

  // 10. Dilemma / Problem vs Solution
  renderDilemmaProblemScene(scene = {}) {
    const title = scene.onScreenText || 'PROBLEM VS SOLUTION';
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="0" width="960" height="1080" fill="#fef2f2"/>
  <rect x="960" y="0" width="960" height="1080" fill="#f0fdf4"/>
  <line x1="960" y1="0" x2="960" y2="1080" stroke="#cbd5e1" stroke-width="8" stroke-dasharray="24 16"/>

  <g transform="translate(480, 200)">
    <rect x="-180" y="-50" width="360" height="70" rx="35" fill="#ef4444" stroke="#b91c1c" stroke-width="4"/>
    <text x="0" y="-7" font-family="Arial, sans-serif" font-size="28" font-weight="900" fill="#ffffff" text-anchor="middle" letter-spacing="1">❌ THE OLD WAY</text>

    <g transform="translate(0, 420)">
      <line x1="-30" y1="0" x2="-50" y2="240" stroke="#18181b" stroke-width="14" stroke-linecap="round"/>
      <line x1="30" y1="0" x2="50" y2="240" stroke="#18181b" stroke-width="14" stroke-linecap="round"/>
      <rect x="-55" y="-180" width="110" height="190" rx="16" fill="#94a3b8" stroke="#18181b" stroke-width="9"/>
      <circle cx="0" cy="-260" r="75" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
      <text x="-28" y="-250" font-family="Arial, sans-serif" font-size="28" fill="#18181b" font-weight="bold">@</text>
      <text x="12" y="-250" font-family="Arial, sans-serif" font-size="28" fill="#18181b" font-weight="bold">@</text>
      <path d="M-25,-215 Q0,-240 25,-215" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>

      <path d="M-50,-130 Q-90,-220 -60,-270" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
      <path d="M50,-130 Q90,-220 60,-270" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
    </g>

    <g transform="translate(0, 160)">
      <path d="M-140,0 Q-40,80 60,-60 T-80,50 T120,20" fill="none" stroke="#ef4444" stroke-width="8" stroke-dasharray="12 8"/>
      <text x="0" y="80" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#dc2626" text-anchor="middle">Slow, Fragile, Expensive</text>
    </g>
  </g>

  <g transform="translate(1440, 200)">
    <rect x="-180" y="-50" width="360" height="70" rx="35" fill="#22c55e" stroke="#15803d" stroke-width="4"/>
    <text x="0" y="-7" font-family="Arial, sans-serif" font-size="28" font-weight="900" fill="#ffffff" text-anchor="middle" letter-spacing="1">✔️ THE SOLUTION</text>

    <g transform="translate(0, 420)">
      <line x1="-30" y1="0" x2="-45" y2="240" stroke="#1e3a8a" stroke-width="14" stroke-linecap="round"/>
      <line x1="30" y1="0" x2="45" y2="280" stroke="#1e3a8a" stroke-width="16" stroke-linecap="round"/>
      <ellipse cx="-55" cy="240" rx="20" ry="10" fill="#18181b"/>
      <ellipse cx="55" cy="280" rx="22" ry="12" fill="#18181b"/>
      <rect x="-55" y="-180" width="110" height="190" rx="16" fill="#0d9488" stroke="#18181b" stroke-width="9"/>
      <circle cx="0" cy="-260" r="75" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
      <circle cx="-25" cy="-270" r="8" fill="#18181b"/>
      <circle cx="25" cy="-270" r="8" fill="#18181b"/>
      <path d="M-20,-235 Q0,-205 20,-235" stroke="#18181b" stroke-width="7" fill="none" stroke-linecap="round"/>

      <path d="M-50,-130 Q-120,-170 -130,-220" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
      <path d="M50,-130 Q120,-170 130,-220" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
    </g>

    <g transform="translate(0, 160)">
      <circle cx="0" cy="0" r="35" fill="#fef08a" stroke="#ca8a04" stroke-width="4"/>
      <text x="0" y="80" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#16a34a" text-anchor="middle">Instant, Scalable, Automated</text>
    </g>
  </g>

  <g transform="translate(100, 50)">
    <rect width="380" height="52" rx="10" fill="#0f172a" stroke="#cbd5e1" stroke-width="3"/>
    <text x="190" y="35" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#ffffff" text-anchor="middle" letter-spacing="1.5">${escapeXml(title)}</text>
  </g>
</svg>`;
  }

  // 11. Eureka, Brainstorm & Lightbulb Idea
  renderConceptLightbulbScene(scene = {}) {
    const title = scene.onScreenText || 'THE BREAKTHROUGH';
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fefcf3"/>
  <g transform="translate(960, 420)">
    ${Array.from({length: 12}, (_, i) => `
      <line x1="0" y1="-260" x2="0" y2="-320" stroke="#fbbf24" stroke-width="10" stroke-linecap="round" transform="rotate(${i * 30})"/>
    `).join('')}

    <path d="M-110,-50 Q-150,-160 -80,-230 Q0,-300 80,-230 Q150,-160 110,-50 L60,40 L-60,40 Z" fill="#fef08a" stroke="#18181b" stroke-width="10"/>
    <path d="M-30,-120 L-20,-170 L0,-140 L20,-170 L30,-120" fill="none" stroke="#ea580c" stroke-width="8" stroke-linecap="round"/>

    <rect x="-60" y="40" width="120" height="30" rx="8" fill="#94a3b8" stroke="#18181b" stroke-width="7"/>
    <rect x="-50" y="70" width="100" height="25" rx="6" fill="#64748b" stroke="#18181b" stroke-width="6"/>
    <rect x="-40" y="95" width="80" height="20" rx="6" fill="#334155" stroke="#18181b" stroke-width="6"/>
  </g>

  <g transform="translate(460, 680)">
    <line x1="-20" y1="0" x2="-60" y2="240" stroke="#1e3a8a" stroke-width="16" stroke-linecap="round"/>
    <line x1="20" y1="0" x2="60" y2="240" stroke="#1e3a8a" stroke-width="16" stroke-linecap="round"/>
    <ellipse cx="-70" cy="240" rx="22" ry="12" fill="#18181b"/>
    <ellipse cx="70" cy="240" rx="22" ry="12" fill="#18181b"/>
    <rect x="-65" y="-200" width="130" height="210" rx="20" fill="#0d9488" stroke="#18181b" stroke-width="10"/>
    
    <circle cx="0" cy="-290" r="80" fill="#ffffff" stroke="#18181b" stroke-width="10"/>
    <circle cx="-15" cy="-310" r="9" fill="#18181b"/>
    <circle cx="35" cy="-310" r="9" fill="#18181b"/>
    <path d="M-15,-265 Q10,-240 35,-265" stroke="#18181b" stroke-width="7" fill="none" stroke-linecap="round"/>

    <path d="M45,-140 Q120,-220 160,-320" stroke="#18181b" stroke-width="14" fill="none" stroke-linecap="round"/>
    <text x="180" y="-330" font-family="Arial, sans-serif" font-size="64" font-weight="900" fill="#ea580c">!</text>
  </g>

  <g transform="translate(1480, 560)">
    <circle cx="0" cy="0" r="120" fill="#e2e8f0" stroke="#18181b" stroke-width="8"/>
    <circle cx="0" cy="0" r="40" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    ${Array.from({length: 8}, (_, i) => `<rect x="-18" y="-140" width="36" height="30" rx="6" fill="#cbd5e1" stroke="#18181b" stroke-width="5" transform="rotate(${i*45})"/>`).join('')}
  </g>

  <g transform="translate(100, 50)">
    <rect width="360" height="52" rx="10" fill="#0f172a" stroke="#fbbf24" stroke-width="3"/>
    <text x="180" y="35" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#fbbf24" text-anchor="middle" letter-spacing="1.5">${escapeXml(title)}</text>
  </g>
</svg>`;
  }

  // 12. Customer Unboxing Delight
  renderCustomerUnboxingScene(scene = {}) {
    const title = scene.onScreenText || 'CUSTOMER DELIGHT';
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fef3c7"/>
  <rect y="640" width="1920" height="440" fill="#78350f" stroke="#18181b" stroke-width="10"/>
  <rect y="640" width="1920" height="50" fill="#b45309"/>

  <g transform="translate(960, 520)">
    <rect x="-160" y="0" width="320" height="220" rx="10" fill="#d97706" stroke="#18181b" stroke-width="8"/>
    <path d="M-80,120 Q0,170 80,120" stroke="#18181b" stroke-width="8" fill="none" stroke-linecap="round"/>
    <polygon points="70,110 90,120 75,135" fill="#18181b"/>

    <polygon points="-160,0 -220,-80 -100,-40 -100,0" fill="#b45309" stroke="#18181b" stroke-width="7"/>
    <polygon points="160,0 220,-80 100,-40 100,0" fill="#b45309" stroke="#18181b" stroke-width="7"/>

    <polygon points="0,0 -120,-240 120,-240" fill="#fef08a" opacity="0.4"/>
    <circle cx="0" cy="-60" r="40" fill="#fde047" opacity="0.6"/>

    <text x="-60" y="-120" font-size="44" fill="#fbbf24">✦</text>
    <text x="80" y="-160" font-size="52" fill="#fbbf24">✨</text>
    <text x="0" y="-220" font-size="40" fill="#f59e0b">★</text>
  </g>

  <g transform="translate(540, 520)">
    <rect x="-65" y="0" width="130" height="160" rx="18" fill="#0d9488" stroke="#18181b" stroke-width="9"/>
    <circle cx="0" cy="-90" r="85" fill="#ffffff" stroke="#18181b" stroke-width="10"/>
    <text x="-35" y="-80" font-size="28" fill="#f59e0b">★</text>
    <text x="15" y="-80" font-size="28" fill="#f59e0b">★</text>
    <path d="M-30,-45 Q0,-10 30,-45 Z" fill="#ea580c" stroke="#18181b" stroke-width="6"/>

    <path d="M-60,40 Q-95,-20 -75,-70" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
    <circle cx="-75" cy="-70" r="16" fill="#ffffff" stroke="#18181b" stroke-width="5"/>
    <path d="M60,40 Q95,-20 75,-70" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
    <circle cx="75" cy="-70" r="16" fill="#ffffff" stroke="#18181b" stroke-width="5"/>
  </g>

  <g transform="translate(1380, 420)">
    <rect width="280" height="80" rx="20" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <text x="140" y="52" font-family="Arial, sans-serif" font-size="34" fill="#f59e0b" text-anchor="middle">★★★★★</text>
  </g>

  <g transform="translate(100, 50)">
    <rect width="360" height="52" rx="10" fill="#0f172a" stroke="#f59e0b" stroke-width="3"/>
    <text x="180" y="35" font-family="Arial, sans-serif" font-size="22" font-weight="900" fill="#fbbf24" text-anchor="middle" letter-spacing="1.5">${escapeXml(title)}</text>
  </g>
</svg>`;
  }

  /* ========================================================================= */
  /*  STORYTELLING & HISTORICAL ARCHETYPES                                     */
  /* ========================================================================= */
  renderWindingPathScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="wp_sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#e0f2fe"/><stop offset="60%" stop-color="#fef9c3"/><stop offset="100%" stop-color="#fef3c7"/>
    </linearGradient>
    <linearGradient id="wp_hill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#86efac"/><stop offset="100%" stop-color="#22c55e"/>
    </linearGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#wp_sky)"/>
  <path d="M0,520 Q340,320 700,480 T1400,430 T1920,490 L1920,1080 L0,1080 Z" fill="#cbd5e1" opacity="0.6"/>
  <path d="M0,580 Q450,420 980,540 T1920,510 L1920,1080 L0,1080 Z" fill="#bbf7d0" stroke="#16a34a" stroke-width="4"/>
  <path d="M-100,660 Q520,530 1150,650 T2020,620 L2020,1080 L-100,1080 Z" fill="url(#wp_hill)" stroke="#15803d" stroke-width="5"/>
  <path d="M1250,580 C1100,640 1020,670 1120,740 C1240,820 1350,860 1180,940 C1020,1010 820,1040 600,1080 L420,1080 C680,1030 880,980 980,920 C1100,850 1020,800 920,730 C840,670 960,630 1150,580 Z" fill="#fde68a" stroke="#d97706" stroke-width="6"/>
  <g fill="#b45309" opacity="0.75">
    <ellipse cx="680" cy="1030" rx="14" ry="8" transform="rotate(-20 680 1030)"/>
    <ellipse cx="715" cy="1015" rx="14" ry="8" transform="rotate(-15 715 1015)"/>
    <ellipse cx="770" cy="980" rx="13" ry="7" transform="rotate(-25 770 980)"/>
    <ellipse cx="805" cy="965" rx="13" ry="7" transform="rotate(-20 805 965)"/>
    <ellipse cx="890" cy="910" rx="11" ry="6" transform="rotate(-35 890 910)"/>
    <ellipse cx="920" cy="895" rx="11" ry="6" transform="rotate(-30 920 895)"/>
    <ellipse cx="1020" cy="830" rx="10" ry="5" transform="rotate(-40 1020 830)"/>
    <ellipse cx="1040" cy="815" rx="10" ry="5" transform="rotate(-35 1040 815)"/>
    <ellipse cx="1080" cy="740" rx="8" ry="4" transform="rotate(-15 1080 740)"/>
    <ellipse cx="1160" cy="660" rx="7" ry="3.5" transform="rotate(-30 1160 660)"/>
  </g>
  <g transform="translate(1320, 680)">
    <rect x="-10" y="0" width="20" height="220" rx="4" fill="#78350f" stroke="#18181b" stroke-width="5"/>
    <path d="M-90,-50 L10,-50 L30,-30 L10,-10 L-90,-10 Z" fill="#fef3c7" stroke="#18181b" stroke-width="5"/>
    <text x="-40" y="-24" font-family="Arial, sans-serif" font-weight="900" font-size="20" fill="#78350f" text-anchor="middle">PAST</text>
    <path d="M-20,-90 L80,-90 L100,-70 L80,-50 L-20,-50 Z" fill="#fed7aa" stroke="#18181b" stroke-width="5"/>
    <text x="35" y="-64" font-family="Arial, sans-serif" font-weight="900" font-size="18" fill="#c2410c" text-anchor="middle">NOW</text>
  </g>
  <g transform="translate(680, 780)">
    <ellipse cx="0" cy="240" rx="90" ry="18" fill="#000000" opacity="0.16"/>
    <line x1="-15" y1="60" x2="-65" y2="235" stroke="#1e3a8a" stroke-width="17" stroke-linecap="round"/>
    <line x1="15" y1="60" x2="55" y2="235" stroke="#1e3a8a" stroke-width="17" stroke-linecap="round"/>
    <ellipse cx="-75" cy="235" rx="24" ry="12" fill="#18181b"/>
    <ellipse cx="65" cy="235" rx="24" ry="12" fill="#18181b"/>
    <rect x="-60" y="-120" width="120" height="185" rx="22" fill="#0d9488" stroke="#18181b" stroke-width="10"/>
    <rect x="-75" y="-20" width="55" height="75" rx="10" fill="#78350f" stroke="#18181b" stroke-width="7"/>
    <line x1="-70" y1="-120" x2="-45" y2="-20" stroke="#78350f" stroke-width="8"/>
    <circle cx="10" cy="-210" r="75" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <circle cx="28" cy="-220" r="8" fill="#18181b"/><circle cx="-10" cy="-220" r="8" fill="#18181b"/>
    <path d="M-25,-240 Q-10,-255 5,-245" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>
    <path d="M15,-245 Q30,-255 45,-240" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>
    <ellipse cx="15" cy="-175" rx="8" ry="12" fill="#18181b"/>
    <path d="M50,-70 Q120,-80 180,-40" stroke="#18181b" stroke-width="14" fill="none" stroke-linecap="round"/>
    <circle cx="180" cy="-40" r="12" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <path d="M-55,-60 Q-90,-30 -110,10" stroke="#18181b" stroke-width="13" fill="none" stroke-linecap="round"/>
    <circle cx="-110" cy="10" r="12" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
  </g>
</svg>`;
  }

  renderAncientVillageScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="av_sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fdba74"/><stop offset="60%" stop-color="#fef08a"/><stop offset="100%" stop-color="#ffedd5"/>
    </linearGradient>
    <linearGradient id="av_mud" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#b45309"/><stop offset="50%" stop-color="#d97706"/><stop offset="100%" stop-color="#92400e"/>
    </linearGradient>
    <linearGradient id="av_roof" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fef08a"/><stop offset="100%" stop-color="#ca8a04"/>
    </linearGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#av_sky)"/>
  <circle cx="960" cy="460" r="240" fill="#fef08a" opacity="0.45"/>
  <path d="M0,480 Q400,380 960,450 T1920,440 L1920,1080 L0,1080 Z" fill="#93c5fd" opacity="0.55"/>
  <rect y="580" width="1920" height="500" fill="#fef3c7"/>
  <path d="M0,640 Q400,590 960,650 T1920,620 L1920,1080 L0,1080 Z" fill="#fde68a" stroke="#d97706" stroke-width="4"/>
  <path d="M300,1080 C500,850 700,750 960,720 C1250,680 1500,750 1700,820 L1800,850 L1650,920 C1400,840 1150,790 900,830 C600,880 400,1080 300,1080 Z" fill="#fcd34d" stroke="#b45309" stroke-width="5"/>
  <g transform="translate(320, 480)">
    <rect x="-120" y="80" width="240" height="160" rx="30" fill="url(#av_mud)" stroke="#18181b" stroke-width="8"/>
    <path d="M-30,240 L-30,150 Q0,130 30,150 L30,240 Z" fill="#451a03" stroke="#18181b" stroke-width="6"/>
    <path d="M0,0 L150,95 L-150,95 Z" fill="url(#av_roof)" stroke="#18181b" stroke-width="8"/>
  </g>
  <g transform="translate(1420, 460) scale(0.75)">
    <rect x="-110" y="80" width="220" height="150" rx="25" fill="url(#av_mud)" stroke="#18181b" stroke-width="7"/>
    <path d="M-25,230 L-25,150 Q0,135 25,150 L25,230 Z" fill="#451a03" stroke="#18181b" stroke-width="5"/>
    <path d="M0,0 L140,90 L-140,90 Z" fill="url(#av_roof)" stroke="#18181b" stroke-width="7"/>
  </g>
  <g transform="translate(1080, 680)">
    <ellipse cx="0" cy="270" rx="110" ry="22" fill="#000000" opacity="0.2"/>
    <line x1="-20" y1="90" x2="-55" y2="265" stroke="#18181b" stroke-width="15" stroke-linecap="round"/>
    <line x1="20" y1="90" x2="60" y2="265" stroke="#18181b" stroke-width="15" stroke-linecap="round"/>
    <ellipse cx="-65" cy="265" rx="20" ry="10" fill="#fbcfe8" stroke="#18181b" stroke-width="5"/>
    <ellipse cx="70" cy="265" rx="20" ry="10" fill="#fbcfe8" stroke="#18181b" stroke-width="5"/>
    <path d="M-55,-90 L55,-90 L85,110 L-85,110 Z" fill="#92400e" stroke="#18181b" stroke-width="9"/>
    <g transform="translate(-80, -70) rotate(-15)">
      <ellipse cx="0" cy="0" rx="85" ry="120" fill="#f59e0b" stroke="#18181b" stroke-width="9"/>
      <path d="M-30,-120 Q0,-105 30,-120 L25,-150 L-25,-150 Z" fill="#d97706" stroke="#18181b" stroke-width="7"/>
      <path d="M-15,-150 L-35,-190 M0,-150 L0,-205 M15,-150 L35,-185" stroke="#ca8a04" stroke-width="5" fill="none" stroke-linecap="round"/>
      <rect x="-40" y="-20" width="70" height="50" rx="8" fill="#fbbf24" stroke="#b45309" stroke-width="4" stroke-dasharray="6 4"/>
      <text x="-5" y="15" font-family="'Courier New', monospace" font-size="22" font-weight="900" fill="#b45309" text-anchor="middle">WHEAT</text>
    </g>
    <circle cx="15" cy="-175" r="72" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <circle cx="0" cy="-185" r="8" fill="#18181b"/><circle cx="35" cy="-185" r="8" fill="#18181b"/>
    <path d="M-12,-205 Q5,-215 18,-205" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>
    <path d="M25,-205 Q40,-215 52,-205" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>
    <path d="M5,-150 Q20,-130 35,-150" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>
  </g>
</svg>`;
  }

  renderArtisanWorkshopScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fef3c7"/>
  <rect y="640" width="1920" height="440" fill="#fde68a" stroke="#d97706" stroke-width="4"/>
  <!-- Cobbler Workbench -->
  <g transform="translate(480, 680)">
    <rect x="-240" y="0" width="480" height="40" rx="8" fill="#78350f" stroke="#18181b" stroke-width="8"/>
    <rect x="-210" y="40" width="30" height="260" fill="#451a03" stroke="#18181b" stroke-width="6"/>
    <rect x="180" y="40" width="30" height="260" fill="#451a03" stroke="#18181b" stroke-width="6"/>
    <!-- Cobbler Tools on table -->
    <path d="M-150,-15 L-90,-15 L-80,-30 L-100,-30 Z" fill="#94a3b8" stroke="#18181b" stroke-width="5"/>
    <line x1="-120" y1="-15" x2="-120" y2="10" stroke="#78350f" stroke-width="8"/>
    <!-- Ragged Sandal with broken strap and toe poking out -->
    <g transform="translate(60, -30)">
      <path d="M-50,15 C-20,5 40,5 70,15 C60,25 -30,25 -50,15 Z" fill="#b45309" stroke="#18181b" stroke-width="6"/>
      <!-- Snapped dangling strap -->
      <path d="M-20,10 Q-30,-20 -50,-10" stroke="#78350f" stroke-width="6" fill="none" stroke-linecap="round"/>
      <path d="M10,10 Q20,-10 30,-25" stroke="#78350f" stroke-width="6" fill="none" stroke-linecap="round"/>
      <!-- Broken stitch lines -->
      <circle cx="-5" cy="5" r="4" fill="#ef4444"/>
    </g>
  </g>
  <!-- Cobbler Stick Figure shrugging behind bench -->
  <g transform="translate(480, 520)">
    <circle cx="0" cy="-140" r="65" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <circle cx="-20" cy="-150" r="7" fill="#18181b"/><circle cx="20" cy="-150" r="7" fill="#18181b"/>
    <path d="M-20,-120 L20,-120" stroke="#18181b" stroke-width="6" stroke-linecap="round"/>
    <rect x="-50" y="-70" width="100" height="150" rx="16" fill="#0284c7" stroke="#18181b" stroke-width="9"/>
    <!-- Shrugging open arms -->
    <path d="M-45,-40 Q-110,-60 -150,-90" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
    <ellipse cx="-155" cy="-95" rx="14" ry="9" fill="#ffffff" stroke="#18181b" stroke-width="5"/>
    <path d="M45,-40 Q110,-60 150,-90" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
    <ellipse cx="155" cy="-95" rx="14" ry="9" fill="#ffffff" stroke="#18181b" stroke-width="5"/>
  </g>
  <!-- Protagonist looking down sad-comic at broken sandals -->
  <g transform="translate(1260, 640)">
    <rect x="-55" y="-120" width="110" height="175" rx="20" fill="#92400e" stroke="#18181b" stroke-width="9"/>
    <line x1="-20" y1="55" x2="-35" y2="280" stroke="#18181b" stroke-width="14" stroke-linecap="round"/>
    <line x1="20" y1="55" x2="35" y2="280" stroke="#18181b" stroke-width="14" stroke-linecap="round"/>
    <ellipse cx="-45" cy="280" rx="18" ry="9" fill="#fbcfe8" stroke="#18181b" stroke-width="5"/>
    <ellipse cx="45" cy="280" rx="18" ry="9" fill="#fbcfe8" stroke="#18181b" stroke-width="5"/>
    <circle cx="0" cy="-200" r="70" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <circle cx="-15" cy="-195" r="7" fill="#18181b"/><circle cx="15" cy="-195" r="7" fill="#18181b"/>
    <path d="M-15,-165 Q0,-180 15,-165" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>
  </g>
</svg>`;
  }

  renderTwoFiguresBarterScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fefcf3"/>
  <!-- Plank Table in Center -->
  <rect x="740" y="680" width="440" height="35" rx="8" fill="#78350f" stroke="#18181b" stroke-width="8"/>
  <rect x="800" y="715" width="28" height="250" fill="#451a03" stroke="#18181b" stroke-width="6"/>
  <rect x="1090" y="715" width="28" height="250" fill="#451a03" stroke="#18181b" stroke-width="6"/>

  <!-- Left Figure holding Mango -->
  <g transform="translate(560, 620)">
    <line x1="-20" y1="70" x2="-35" y2="320" stroke="#1e3a8a" stroke-width="15" stroke-linecap="round"/>
    <line x1="20" y1="70" x2="35" y2="320" stroke="#1e3a8a" stroke-width="15" stroke-linecap="round"/>
    <rect x="-55" y="-120" width="110" height="190" rx="20" fill="#0d9488" stroke="#18181b" stroke-width="9"/>
    <circle cx="0" cy="-210" r="70" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <circle cx="15" cy="-215" r="7" fill="#18181b"/><circle cx="-15" cy="-215" r="7" fill="#18181b"/>
    <path d="M-10,-180 Q5,-165 20,-180" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>
    <!-- Arm holding ripe mango forward -->
    <path d="M40,-50 Q120,-40 190,-70" stroke="#18181b" stroke-width="13" fill="none" stroke-linecap="round"/>
    <ellipse cx="230" cy="-80" rx="36" ry="48" fill="#f59e0b" stroke="#18181b" stroke-width="7" transform="rotate(25 230 -80)"/>
    <circle cx="230" cy="-115" r="6" fill="#16a34a"/>
  </g>

  <!-- Right Figure holding Hat -->
  <g transform="translate(1360, 620)">
    <line x1="-20" y1="70" x2="-35" y2="320" stroke="#374151" stroke-width="15" stroke-linecap="round"/>
    <line x1="20" y1="70" x2="35" y2="320" stroke="#374151" stroke-width="15" stroke-linecap="round"/>
    <rect x="-55" y="-120" width="110" height="190" rx="20" fill="#ea580c" stroke="#18181b" stroke-width="9"/>
    <circle cx="0" cy="-210" r="70" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <circle cx="-15" cy="-215" r="7" fill="#18181b"/><circle cx="15" cy="-215" r="7" fill="#18181b"/>
    <path d="M-20,-180 Q-5,-165 10,-180" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>
    <!-- Arm holding hat forward -->
    <path d="M-40,-50 Q-120,-40 -190,-70" stroke="#18181b" stroke-width="13" fill="none" stroke-linecap="round"/>
    <g transform="translate(-230, -80)">
      <ellipse cx="0" cy="15" rx="55" ry="14" fill="#78350f" stroke="#18181b" stroke-width="6"/>
      <rect x="-30" y="-30" width="60" height="45" rx="10" fill="#a16207" stroke="#18181b" stroke-width="6"/>
    </g>
  </g>

  <!-- Glowing Swap Arrows in Center -->
  <g transform="translate(960, 480)">
    <path d="M-80,-30 C-40,-70 40,-70 80,-30" stroke="#22c55e" stroke-width="10" fill="none" stroke-linecap="round"/>
    <polygon points="80,-30 65,-50 85,-55" fill="#22c55e"/>
    <path d="M80,30 C40,70 -40,70 -80,30" stroke="#22c55e" stroke-width="10" fill="none" stroke-linecap="round"/>
    <polygon points="-80,30 -65,50 -85,55" fill="#22c55e"/>
    <!-- Sparkle star -->
    <polygon points="0,-15 5,-3 17,0 5,3 0,15 -5,3 -17,0 -5,-3" fill="#fbbf24"/>
  </g>
</svg>`;
  }

  renderVennDiagramScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fefcf3"/>
  <rect x="220" y="160" width="1480" height="760" rx="24" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
  <rect x="250" y="190" width="1420" height="700" rx="16" fill="none" stroke="#cbd5e1" stroke-width="4" stroke-dasharray="14 10"/>
  <!-- Left Circle: What You Have / Want -->
  <circle cx="800" cy="540" r="260" fill="#0d9488" opacity="0.35" stroke="#0f766e" stroke-width="8"/>
  <!-- Right Circle: What I Have / Want -->
  <circle cx="1120" cy="540" r="260" fill="#f97316" opacity="0.35" stroke="#c2410c" stroke-width="8"/>
  <!-- Labels -->
  <text x="680" y="440" font-family="Arial, sans-serif" font-weight="900" font-size="34" fill="#0f766e" text-anchor="middle">WHAT YOU HAVE</text>
  <text x="680" y="580" font-family="Arial, sans-serif" font-weight="900" font-size="28" fill="#1e293b" text-anchor="middle">(Mangoes)</text>
  <text x="1240" y="440" font-family="Arial, sans-serif" font-weight="900" font-size="34" fill="#c2410c" text-anchor="middle">WHAT I HAVE</text>
  <text x="1240" y="580" font-family="Arial, sans-serif" font-weight="900" font-size="28" fill="#1e293b" text-anchor="middle">(Hat)</text>
  <!-- Overlapping Intersection with Green Check -->
  <g transform="translate(960, 540)">
    <circle cx="0" cy="0" r="55" fill="#22c55e" stroke="#18181b" stroke-width="7"/>
    <path d="M-22,-2 L-6,16 L24,-18" stroke="#ffffff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="0" y="90" font-family="Arial, sans-serif" font-weight="900" font-size="24" fill="#15803d" text-anchor="middle">COINCIDENCE</text>
    <text x="0" y="120" font-family="Arial, sans-serif" font-weight="900" font-size="24" fill="#15803d" text-anchor="middle">OF WANTS</text>
  </g>
</svg>`;
  }

  renderVegetableMarketScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fef3c7"/>
  <rect y="580" width="1920" height="500" fill="#fde68a" stroke="#d97706" stroke-width="5"/>
  <!-- Wooden Vegetable Cart with Spoked Wheels -->
  <g transform="translate(740, 680)">
    <!-- Cart Body -->
    <rect x="-260" y="-80" width="520" height="110" rx="14" fill="#78350f" stroke="#18181b" stroke-width="8"/>
    <!-- Spoked Wood Wheel Left -->
    <g transform="translate(-160, 100)">
      <circle cx="0" cy="0" r="85" fill="#fef3c7" stroke="#18181b" stroke-width="12"/>
      <circle cx="0" cy="0" r="16" fill="#18181b"/>
      <line x1="0" y1="-85" x2="0" y2="85" stroke="#18181b" stroke-width="7"/>
      <line x1="-85" y1="0" x2="85" y2="0" stroke="#18181b" stroke-width="7"/>
      <line x1="-60" y1="-60" x2="60" y2="60" stroke="#18181b" stroke-width="7"/>
      <line x1="-60" y1="60" x2="60" y2="-60" stroke="#18181b" stroke-width="7"/>
    </g>
    <!-- Spoked Wood Wheel Right -->
    <g transform="translate(160, 100)">
      <circle cx="0" cy="0" r="85" fill="#fef3c7" stroke="#18181b" stroke-width="12"/>
      <circle cx="0" cy="0" r="16" fill="#18181b"/>
      <line x1="0" y1="-85" x2="0" y2="85" stroke="#18181b" stroke-width="7"/>
      <line x1="-85" y1="0" x2="85" y2="0" stroke="#18181b" stroke-width="7"/>
      <line x1="-60" y1="-60" x2="60" y2="60" stroke="#18181b" stroke-width="7"/>
      <line x1="-60" y1="60" x2="60" y2="-60" stroke="#18181b" stroke-width="7"/>
    </g>
    <!-- Fresh Tomatoes on Cart -->
    <g transform="translate(-160, -110)">
      <circle cx="0" cy="0" r="28" fill="#ef4444" stroke="#18181b" stroke-width="6"/>
      <circle cx="45" cy="0" r="28" fill="#ef4444" stroke="#18181b" stroke-width="6"/>
      <circle cx="22" cy="-35" r="28" fill="#ef4444" stroke="#18181b" stroke-width="6"/>
      <path d="M22,-50 L22,-58" stroke="#16a34a" stroke-width="6"/>
    </g>
    <!-- Fresh Spinach Bundles on Cart -->
    <g transform="translate(100, -110)">
      <ellipse cx="0" cy="-10" rx="40" ry="32" fill="#22c55e" stroke="#18181b" stroke-width="6"/>
      <ellipse cx="50" cy="-10" rx="40" ry="32" fill="#16a34a" stroke="#18181b" stroke-width="6"/>
      <ellipse cx="25" cy="-35" rx="36" ry="28" fill="#4ade80" stroke="#18181b" stroke-width="6"/>
      <line x1="25" y1="-5" x2="25" y2="15" stroke="#ca8a04" stroke-width="6"/>
    </g>
    <!-- Striped Awning above Cart -->
    <path d="M-300,-320 L300,-320 L260,-220 L-260,-220 Z" fill="#16a34a" stroke="#18181b" stroke-width="8"/>
    <path d="M-200,-320 L-170,-220 M-80,-320 L-60,-220 M50,-320 L60,-220 M170,-320 L160,-220" stroke="#ffffff" stroke-width="24"/>
  </g>
  <!-- Vegetable Vendor Stick Figure behind cart -->
  <g transform="translate(740, 480)">
    <circle cx="0" cy="-100" r="65" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <circle cx="-20" cy="-110" r="7" fill="#18181b"/><circle cx="20" cy="-110" r="7" fill="#18181b"/>
    <path d="M-15,-80 Q0,-65 15,-80" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>
    <rect x="-45" y="-35" width="90" height="150" rx="14" fill="#f97316" stroke="#18181b" stroke-width="8"/>
    <!-- Hand outstretched welcoming customer -->
    <path d="M40,0 Q100,0 150,-20" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
    <circle cx="150" cy="-20" r="12" fill="#ffffff" stroke="#18181b" stroke-width="5"/>
  </g>
</svg>`;
  }

  renderNightLanternChaiStreetScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <!-- Deep Night Sky Gradient with Stars -->
  <defs>
    <linearGradient id="nl_sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#090d16"/><stop offset="60%" stop-color="#0f172a"/><stop offset="100%" stop-color="#1e1b4b"/>
    </linearGradient>
    <radialGradient id="nl_glow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fef08a" stop-opacity="0.9"/><stop offset="50%" stop-color="#f59e0b" stop-opacity="0.4"/><stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#nl_sky)"/>
  <!-- Stars in sky -->
  <g fill="#ffffff" opacity="0.8">
    <circle cx="240" cy="120" r="3"/><circle cx="480" cy="80" r="2"/><circle cx="820" cy="150" r="3.5"/><circle cx="1200" cy="90" r="2.5"/><circle cx="1560" cy="160" r="3"/><circle cx="1780" cy="110" r="2"/>
    <polygon points="1400,140 1403,148 1411,151 1403,154 1400,162 1397,154 1389,151 1397,148" fill="#fef08a"/>
  </g>
  <!-- Distant City Silhouette -->
  <path d="M0,620 L180,620 L180,520 L300,520 L300,620 L600,620 L600,480 L720,480 L720,620 L1100,620 L1100,540 L1250,540 L1250,620 L1920,620 L1920,1080 L0,1080 Z" fill="#0b0f19" stroke="#1e293b" stroke-width="4"/>
  <!-- Warm Lantern Hanging Glows -->
  <circle cx="480" cy="380" r="140" fill="url(#nl_glow)"/>
  <circle cx="1280" cy="380" r="140" fill="url(#nl_glow)"/>
  <!-- Chai Stall Counter in Foreground -->
  <rect y="720" width="1920" height="360" fill="#1c1917" stroke="#292524" stroke-width="6"/>
  <rect y="680" width="1920" height="40" rx="8" fill="#78350f" stroke="#18181b" stroke-width="6"/>
  <!-- String light wire -->
  <path d="M0,260 Q480,360 960,280 T1920,290" stroke="#fef08a" stroke-width="4" fill="none"/>
  <!-- Glowing Paper Lanterns -->
  <g transform="translate(480, 340)">
    <line x1="0" y1="-80" x2="0" y2="0" stroke="#f59e0b" stroke-width="4"/>
    <ellipse cx="0" cy="20" rx="36" ry="46" fill="#f59e0b" stroke="#18181b" stroke-width="5"/>
    <ellipse cx="0" cy="20" rx="22" ry="46" fill="#fef08a" stroke="#18181b" stroke-width="4"/>
  </g>
  <g transform="translate(1280, 340)">
    <line x1="0" y1="-80" x2="0" y2="0" stroke="#f59e0b" stroke-width="4"/>
    <ellipse cx="0" cy="20" rx="36" ry="46" fill="#f59e0b" stroke="#18181b" stroke-width="5"/>
    <ellipse cx="0" cy="20" rx="22" ry="46" fill="#fef08a" stroke="#18181b" stroke-width="4"/>
  </g>
  <!-- Steaming Tea Glass on Counter with Glow -->
  <g transform="translate(960, 620)">
    <circle cx="0" cy="30" r="90" fill="url(#nl_glow)"/>
    <polygon points="-30,60 30,60 38,-40 -38,-40" fill="#fed7aa" stroke="#18181b" stroke-width="7"/>
    <polygon points="-24,55 24,55 31,-10 -31,-10" fill="#c2410c" stroke="#18181b" stroke-width="4"/>
    <!-- Rising Steam -->
    <path d="M-15,-50 Q-25,-90 -10,-130" stroke="#fef08a" stroke-width="5" fill="none" stroke-linecap="round" opacity="0.8"/>
    <path d="M15,-50 Q5,-90 20,-130" stroke="#fef08a" stroke-width="5" fill="none" stroke-linecap="round" opacity="0.8"/>
  </g>
</svg>`;
  }

  renderPottersYardScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fef3c7"/>
  <rect y="580" width="1920" height="500" fill="#fde68a" stroke="#d97706" stroke-width="4"/>
  <!-- Stacked Terracotta Clay Pots in Yard -->
  <g transform="translate(380, 760)">
    <!-- Base large pot -->
    <ellipse cx="0" cy="0" rx="90" ry="80" fill="#c2410c" stroke="#18181b" stroke-width="8"/>
    <ellipse cx="0" cy="-60" rx="55" ry="16" fill="#ea580c" stroke="#18181b" stroke-width="6"/>
    <!-- Stacked pot 2 -->
    <g transform="translate(130, -20)">
      <ellipse cx="0" cy="0" rx="70" ry="65" fill="#9a3412" stroke="#18181b" stroke-width="7"/>
      <ellipse cx="0" cy="-50" rx="42" ry="14" fill="#c2410c" stroke="#18181b" stroke-width="5"/>
    </g>
    <!-- Stacked pot 3 -->
    <g transform="translate(60, -110)">
      <ellipse cx="0" cy="0" rx="55" ry="50" fill="#ea580c" stroke="#18181b" stroke-width="6"/>
      <ellipse cx="0" cy="-40" rx="34" ry="12" fill="#f97316" stroke="#18181b" stroke-width="5"/>
    </g>
  </g>
  <!-- Potter's Kick Wheel -->
  <g transform="translate(960, 820)">
    <ellipse cx="0" cy="40" rx="140" ry="30" fill="#78350f" stroke="#18181b" stroke-width="8"/>
    <rect x="-15" y="-50" width="30" height="90" fill="#451a03" stroke="#18181b" stroke-width="6"/>
    <ellipse cx="0" cy="-50" rx="70" ry="18" fill="#a16207" stroke="#18181b" stroke-width="6"/>
    <!-- Wet clay pot being formed on wheel -->
    <ellipse cx="0" cy="-90" rx="40" ry="45" fill="#b45309" stroke="#18181b" stroke-width="6"/>
  </g>
  <!-- Potter stick figure shaking head, pointing to goat -->
  <g transform="translate(960, 560)">
    <circle cx="0" cy="-140" r="65" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <circle cx="-20" cy="-150" r="7" fill="#18181b"/><circle cx="20" cy="-150" r="7" fill="#18181b"/>
    <!-- Shaking head motion lines -->
    <path d="M-80,-150 Q-70,-140 -80,-130 M80,-150 Q70,-140 80,-130" stroke="#18181b" stroke-width="5" fill="none"/>
    <path d="M-20,-115 L20,-115" stroke="#18181b" stroke-width="6" stroke-linecap="round"/>
    <rect x="-50" y="-70" width="100" height="170" rx="18" fill="#d97706" stroke="#18181b" stroke-width="9"/>
    <!-- Arm pointing toward goat on right -->
    <path d="M45,-20 Q120,-30 180,0" stroke="#18181b" stroke-width="13" fill="none" stroke-linecap="round"/>
    <circle cx="180" cy="0" r="12" fill="#ffffff" stroke="#18181b" stroke-width="5"/>
  </g>
  <!-- Smiling Goat on Right -->
  <g transform="translate(1520, 720)">
    <ellipse cx="0" cy="0" rx="75" ry="55" fill="#ffffff" stroke="#18181b" stroke-width="7"/>
    <!-- Goat Head -->
    <circle cx="-60" cy="-45" r="38" fill="#ffffff" stroke="#18181b" stroke-width="7"/>
    <!-- Horns & Ears -->
    <path d="M-65,-80 Q-80,-110 -65,-125" stroke="#78350f" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M-50,-80 Q-40,-110 -30,-125" stroke="#78350f" stroke-width="7" fill="none" stroke-linecap="round"/>
    <ellipse cx="-30" cy="-55" rx="18" ry="8" fill="#ffffff" stroke="#18181b" stroke-width="5"/>
    <circle cx="-70" cy="-50" r="5" fill="#18181b"/>
    <path d="M-80,-35 Q-65,-25 -55,-35" stroke="#18181b" stroke-width="5" fill="none" stroke-linecap="round"/>
    <!-- Beard -->
    <path d="M-75,-25 L-85,-5 L-68,-15 Z" fill="#ffffff" stroke="#18181b" stroke-width="4"/>
    <!-- Legs -->
    <line x1="-40" y1="50" x2="-45" y2="130" stroke="#18181b" stroke-width="8"/>
    <line x1="-20" y1="50" x2="-20" y2="130" stroke="#18181b" stroke-width="8"/>
    <line x1="25" y1="50" x2="25" y2="130" stroke="#18181b" stroke-width="8"/>
    <line x1="50" y1="50" x2="55" y2="130" stroke="#18181b" stroke-width="8"/>
  </g>
</svg>`;
  }

  renderPriceWebScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fefcf3"/>
  <!-- Central Frame -->
  <rect x="240" y="140" width="1440" height="800" rx="24" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
  <rect x="270" y="170" width="1380" height="740" rx="16" fill="none" stroke="#cbd5e1" stroke-width="4" stroke-dasharray="14 10"/>
  <!-- Header: 4,950 SEPARATE PRICES -->
  <rect x="680" y="80" width="560" height="65" rx="14" fill="#ef4444" stroke="#18181b" stroke-width="6"/>
  <text x="960" y="124" font-family="Arial, sans-serif" font-weight="900" font-size="32" fill="#ffffff" text-anchor="middle">4,950 SEPARATE EXCHANGE RATES</text>
  <!-- Web of Thin Lines connecting goods -->
  <g stroke="#94a3b8" stroke-width="3" opacity="0.65">
    <line x1="520" y1="360" x2="960" y2="280"/><line x1="520" y1="360" x2="1400" y2="360"/>
    <line x1="520" y1="360" x2="1320" y2="680"/><line x1="520" y1="360" x2="600" y2="680"/>
    <line x1="520" y1="360" x2="960" y2="540"/><line x1="960" y1="280" x2="1400" y2="360"/>
    <line x1="960" y1="280" x2="1320" y2="680"/><line x1="960" y1="280" x2="600" y2="680"/>
    <line x1="960" y1="280" x2="960" y2="540"/><line x1="1400" y1="360" x2="1320" y2="680"/>
    <line x1="1400" y1="360" x2="600" y2="680"/><line x1="1400" y1="360" x2="960" y2="540"/>
    <line x1="1320" y1="680" x2="600" y2="680"/><line x1="1320" y1="680" x2="960" y2="540"/>
    <line x1="600" y1="680" x2="960" y2="540"/>
  </g>
  <!-- Circular Goods Nodes -->
  <!-- 1. Wheat -->
  <g transform="translate(520, 360)">
    <circle cx="0" cy="0" r="65" fill="#fef08a" stroke="#ca8a04" stroke-width="7"/>
    <text x="0" y="10" font-family="Arial, sans-serif" font-weight="900" font-size="22" fill="#854d0e" text-anchor="middle">WHEAT</text>
  </g>
  <!-- 2. Clay Pot -->
  <g transform="translate(960, 280)">
    <circle cx="0" cy="0" r="65" fill="#ffedd5" stroke="#ea580c" stroke-width="7"/>
    <text x="0" y="10" font-family="Arial, sans-serif" font-weight="900" font-size="22" fill="#9a3412" text-anchor="middle">CLAY POT</text>
  </g>
  <!-- 3. Goat -->
  <g transform="translate(1400, 360)">
    <circle cx="0" cy="0" r="65" fill="#f1f5f9" stroke="#475569" stroke-width="7"/>
    <text x="0" y="10" font-family="Arial, sans-serif" font-weight="900" font-size="22" fill="#1e293b" text-anchor="middle">GOAT</text>
  </g>
  <!-- 4. Sandals -->
  <g transform="translate(1320, 680)">
    <circle cx="0" cy="0" r="65" fill="#fef3c7" stroke="#b45309" stroke-width="7"/>
    <text x="0" y="10" font-family="Arial, sans-serif" font-weight="900" font-size="22" fill="#78350f" text-anchor="middle">SANDALS</text>
  </g>
  <!-- 5. Salt -->
  <g transform="translate(600, 680)">
    <circle cx="0" cy="0" r="65" fill="#e0f2fe" stroke="#0284c7" stroke-width="7"/>
    <text x="0" y="10" font-family="Arial, sans-serif" font-weight="900" font-size="22" fill="#0369a1" text-anchor="middle">SALT</text>
  </g>
  <!-- 6. Center: Question / Friction -->
  <g transform="translate(960, 540)">
    <circle cx="0" cy="0" r="80" fill="#fee2e2" stroke="#ef4444" stroke-width="8"/>
    <text x="0" y="-8" font-family="Arial, sans-serif" font-weight="900" font-size="34" fill="#dc2626" text-anchor="middle">FRICTION</text>
    <text x="0" y="26" font-family="Arial, sans-serif" font-weight="bold" font-size="20" fill="#dc2626" text-anchor="middle">TOO MANY RATES</text>
  </g>
</svg>`;
  }

  renderYapRaiStoneScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="yap_sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#38bdf8"/><stop offset="60%" stop-color="#bae6fd"/><stop offset="100%" stop-color="#e0f2fe"/>
    </linearGradient>
    <linearGradient id="yap_sea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0284c7"/><stop offset="100%" stop-color="#0d9488"/>
    </linearGradient>
    <radialGradient id="rai_stone" cx="40%" cy="40%" r="60%">
      <stop offset="0%" stop-color="#f8fafc"/><stop offset="60%" stop-color="#94a3b8"/><stop offset="100%" stop-color="#475569"/>
    </radialGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#yap_sky)"/>
  <!-- Turquoise Sea Horizon -->
  <rect y="440" width="1920" height="200" fill="url(#yap_sea)"/>
  <path d="M0,480 Q480,450 960,480 T1920,470 L1920,640 L0,640 Z" fill="#06b6d4" opacity="0.4"/>
  <!-- Sunny Tropical Beach Sand -->
  <path d="M0,580 Q480,540 960,590 T1920,570 L1920,1080 L0,1080 Z" fill="#fef08a" stroke="#ca8a04" stroke-width="4"/>
  <rect y="640" width="1920" height="440" fill="#fde047" opacity="0.6"/>
  <!-- Palm Trees on Left -->
  <g transform="translate(180, 520)">
    <!-- Trunk -->
    <path d="M0,180 Q-40,80 -80,-40 Q-90,-100 -70,-180" stroke="#78350f" stroke-width="26" fill="none" stroke-linecap="round"/>
    <!-- Fronds -->
    <path d="M-70,-180 Q-160,-220 -240,-180" stroke="#15803d" stroke-width="12" fill="none" stroke-linecap="round"/>
    <path d="M-70,-180 Q-120,-280 -60,-320" stroke="#16a34a" stroke-width="12" fill="none" stroke-linecap="round"/>
    <path d="M-70,-180 Q20,-280 80,-240" stroke="#22c55e" stroke-width="12" fill="none" stroke-linecap="round"/>
    <path d="M-70,-180 Q20,-180 70,-130" stroke="#15803d" stroke-width="12" fill="none" stroke-linecap="round"/>
  </g>
  <!-- GIANT ROUND RAI STONE DISC (Twice height of figure, center hole) -->
  <g transform="translate(1080, 580)">
    <!-- Shadow -->
    <ellipse cx="0" cy="280" rx="260" ry="40" fill="#000000" opacity="0.25"/>
    <!-- Outer Disc -->
    <circle cx="0" cy="0" r="280" fill="url(#rai_stone)" stroke="#1e293b" stroke-width="12"/>
    <!-- Carved Chisel Texture Lines -->
    <circle cx="0" cy="0" r="230" fill="none" stroke="#64748b" stroke-width="5" stroke-dasharray="16 10"/>
    <circle cx="0" cy="0" r="160" fill="none" stroke="#64748b" stroke-width="4" stroke-dasharray="12 8"/>
    <!-- Center Hole -->
    <circle cx="0" cy="0" r="60" fill="#fde047" stroke="#1e293b" stroke-width="10"/>
    <!-- Label -->
    <rect x="-110" y="160" width="220" height="45" rx="10" fill="#1e293b"/>
    <text x="0" y="192" font-family="Arial, sans-serif" font-weight="900" font-size="24" fill="#f8fafc" text-anchor="middle">RAI STONE (YAP)</text>
  </g>
  <!-- Protagonist craning neck looking up in awe -->
  <g transform="translate(620, 680)">
    <line x1="-15" y1="50" x2="-35" y2="240" stroke="#1e3a8a" stroke-width="16" stroke-linecap="round"/>
    <line x1="15" y1="50" x2="35" y2="240" stroke="#1e3a8a" stroke-width="16" stroke-linecap="round"/>
    <ellipse cx="-45" cy="240" rx="22" ry="11" fill="#18181b"/>
    <ellipse cx="45" cy="240" rx="22" ry="11" fill="#18181b"/>
    <rect x="-55" y="-120" width="110" height="180" rx="20" fill="#0d9488" stroke="#18181b" stroke-width="9"/>
    <rect x="-70" y="-30" width="55" height="75" rx="10" fill="#78350f" stroke="#18181b" stroke-width="7"/>
    <!-- Head craning up and right toward the giant stone -->
    <circle cx="20" cy="-210" r="75" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <circle cx="35" cy="-225" r="8" fill="#18181b"/><circle cx="0" cy="-225" r="8" fill="#18181b"/>
    <ellipse cx="25" cy="-180" rx="12" ry="16" fill="#18181b"/>
    <!-- Hand on hip / looking up in amazement -->
    <path d="M45,-60 Q90,-80 110,-120" stroke="#18181b" stroke-width="13" fill="none" stroke-linecap="round"/>
  </g>
</svg>`;
  }

  renderBankVaultSafetyScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bv_wall" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <radialGradient id="bv_gold" cx="40%" cy="40%" r="60%">
      <stop offset="0%" stop-color="#fef08a"/><stop offset="60%" stop-color="#eab308"/><stop offset="100%" stop-color="#a16207"/>
    </radialGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#bv_wall)"/>
  <rect y="740" width="1920" height="340" fill="#090d16" stroke="#334155" stroke-width="4"/>
  <!-- Heavy Circular Steel Vault Door on Left -->
  <g transform="translate(560, 500)">
    <circle cx="0" cy="0" r="320" fill="#475569" stroke="#1e293b" stroke-width="16"/>
    <circle cx="0" cy="0" r="260" fill="#64748b" stroke="#0f172a" stroke-width="12"/>
    <!-- Locking Bolts around edge -->
    <circle cx="-230" cy="0" r="18" fill="#cbd5e1" stroke="#0f172a" stroke-width="6"/>
    <circle cx="230" cy="0" r="18" fill="#cbd5e1" stroke="#0f172a" stroke-width="6"/>
    <circle cx="0" cy="-230" r="18" fill="#cbd5e1" stroke="#0f172a" stroke-width="6"/>
    <circle cx="0" cy="230" r="18" fill="#cbd5e1" stroke="#0f172a" stroke-width="6"/>
    <!-- Center Wheel Handle -->
    <circle cx="0" cy="0" r="85" fill="#334155" stroke="#0f172a" stroke-width="10"/>
    <line x1="-120" y1="0" x2="120" y2="0" stroke="#cbd5e1" stroke-width="16" stroke-linecap="round"/>
    <line x1="0" y1="-120" x2="0" y2="120" stroke="#cbd5e1" stroke-width="16" stroke-linecap="round"/>
    <circle cx="0" cy="0" r="28" fill="#f8fafc" stroke="#0f172a" stroke-width="6"/>
  </g>
  <!-- Vault Shelves with Gold Ingots on Right -->
  <g transform="translate(1320, 520)">
    <rect x="-240" y="-180" width="480" height="360" rx="16" fill="#1e293b" stroke="#475569" stroke-width="8"/>
    <!-- Shelf Lines -->
    <line x1="-240" y1="-60" x2="240" y2="-60" stroke="#64748b" stroke-width="10"/>
    <line x1="-240" y1="60" x2="240" y2="60" stroke="#64748b" stroke-width="10"/>
    <!-- Gold Bars on Shelf 1 -->
    <g transform="translate(-140, -110)">
      <polygon points="0,0 80,0 70,35 -10,35" fill="url(#bv_gold)" stroke="#78350f" stroke-width="4"/>
      <polygon points="90,0 170,0 160,35 80,35" fill="url(#bv_gold)" stroke="#78350f" stroke-width="4"/>
      <polygon points="180,0 260,0 250,35 170,35" fill="url(#bv_gold)" stroke="#78350f" stroke-width="4"/>
    </g>
    <!-- Safe Deposit Lockboxes on Shelf 2 & 3 -->
    <rect x="-210" y="-45" width="90" height="85" rx="6" fill="#334155" stroke="#0f172a" stroke-width="5"/>
    <rect x="-95" y="-45" width="90" height="85" rx="6" fill="#334155" stroke="#0f172a" stroke-width="5"/>
    <rect x="20" y="-45" width="90" height="85" rx="6" fill="#334155" stroke="#0f172a" stroke-width="5"/>
    <rect x="135" y="-45" width="90" height="85" rx="6" fill="#334155" stroke="#0f172a" stroke-width="5"/>
    <rect x="-120" y="240" width="240" height="50" rx="12" fill="#22c55e" stroke="#15803d" stroke-width="5"/>
    <text x="0" y="274" font-family="Arial, sans-serif" font-weight="900" font-size="24" fill="#ffffff" text-anchor="middle">SAFE DEPOSIT</text>
  </g>
</svg>`;
  }

  renderQrDigitalPayScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fef3c7"/>
  <!-- Street Counter in Foreground -->
  <rect y="640" width="1920" height="440" fill="#1c1917" stroke="#292524" stroke-width="6"/>
  <rect y="600" width="1920" height="40" rx="8" fill="#78350f" stroke="#18181b" stroke-width="6"/>
  <!-- Tea Seller pointing proudly at QR Code Stand -->
  <g transform="translate(680, 440)">
    <circle cx="0" cy="-140" r="70" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <circle cx="-20" cy="-150" r="8" fill="#18181b"/><circle cx="20" cy="-150" r="8" fill="#18181b"/>
    <path d="M-20,-115 Q0,-95 20,-115" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>
    <rect x="-55" y="-70" width="110" height="175" rx="18" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <!-- Orange accent apron -->
    <path d="M-45,20 L45,20 L50,105 L-50,105 Z" fill="#ea580c" stroke="#18181b" stroke-width="6"/>
    <!-- Arm pointing right at the QR Code stand -->
    <path d="M45,-20 Q120,-40 210,-30" stroke="#18181b" stroke-width="14" fill="none" stroke-linecap="round"/>
    <circle cx="210" cy="-30" r="14" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
  </g>
  <!-- Large QR Code Stand on Counter -->
  <g transform="translate(1180, 480)">
    <!-- Wooden Standee Backing -->
    <rect x="-140" y="-180" width="280" height="340" rx="20" fill="#f8fafc" stroke="#18181b" stroke-width="10"/>
    <rect x="-160" y="160" width="320" height="35" rx="8" fill="#78350f" stroke="#18181b" stroke-width="6"/>
    <!-- QR Code Grid Graphic -->
    <g transform="translate(-90, -130)">
      <rect x="0" y="0" width="180" height="180" rx="8" fill="#ffffff" stroke="#18181b" stroke-width="5"/>
      <!-- QR Position Markers (Corners) -->
      <rect x="15" y="15" width="45" height="45" fill="#18181b"/>
      <rect x="22" y="22" width="31" height="31" fill="#ffffff"/>
      <rect x="28" y="28" width="19" height="19" fill="#18181b"/>
      <rect x="120" y="15" width="45" height="45" fill="#18181b"/>
      <rect x="127" y="22" width="31" height="31" fill="#ffffff"/>
      <rect x="133" y="28" width="19" height="19" fill="#18181b"/>
      <rect x="15" y="120" width="45" height="45" fill="#18181b"/>
      <rect x="22" y="127" width="31" height="31" fill="#ffffff"/>
      <rect x="28" y="133" width="19" height="19" fill="#18181b"/>
      <!-- Data Dots -->
      <rect x="80" y="20" width="15" height="15" fill="#18181b"/>
      <rect x="70" y="50" width="25" height="15" fill="#18181b"/>
      <rect x="120" y="80" width="20" height="20" fill="#18181b"/>
      <rect x="85" y="120" width="15" height="35" fill="#18181b"/>
      <rect x="125" y="135" width="25" height="20" fill="#18181b"/>
    </g>
    <!-- Scan & Pay Badge -->
    <rect x="-100" y="85" width="200" height="45" rx="10" fill="#0d9488"/>
    <text x="0" y="116" font-family="Arial, sans-serif" font-weight="900" font-size="20" fill="#ffffff" text-anchor="middle">SCAN &amp; PAY</text>
  </g>
</svg>`;
  }

  renderCharacterDeadpanThoughtScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fefcf3"/>
  <!-- Protagonist in center holding Banknote beside cheek with Deadpan face -->
  <g transform="translate(960, 620)">
    <line x1="-20" y1="70" x2="-35" y2="340" stroke="#1e3a8a" stroke-width="17" stroke-linecap="round"/>
    <line x1="20" y1="70" x2="35" y2="340" stroke="#1e3a8a" stroke-width="17" stroke-linecap="round"/>
    <rect x="-60" y="-130" width="120" height="200" rx="22" fill="#0d9488" stroke="#18181b" stroke-width="10"/>
    <rect x="-75" y="-30" width="55" height="75" rx="10" fill="#78350f" stroke="#18181b" stroke-width="7"/>
    <!-- Head -->
    <circle cx="0" cy="-225" r="80" fill="#ffffff" stroke="#18181b" stroke-width="10"/>
    <!-- Deadpan dots eyes -->
    <circle cx="-25" cy="-235" r="8" fill="#18181b"/><circle cx="25" cy="-235" r="8" fill="#18181b"/>
    <!-- Flat horizontal straight mouth -->
    <line x1="-25" y1="-190" x2="25" y2="-190" stroke="#18181b" stroke-width="7" stroke-linecap="round"/>
    <!-- Straight flat brows -->
    <line x1="-35" y1="-260" x2="-10" y2="-260" stroke="#18181b" stroke-width="6" stroke-linecap="round"/>
    <line x1="10" y1="-260" x2="35" y2="-260" stroke="#18181b" stroke-width="6" stroke-linecap="round"/>
    <!-- Hand holding banknote beside cheek -->
    <path d="M50,-60 Q120,-80 160,-170" stroke="#18181b" stroke-width="14" fill="none" stroke-linecap="round"/>
    <!-- Banknote -->
    <g transform="translate(160, -210) rotate(15)">
      <rect x="0" y="0" width="110" height="75" rx="8" fill="#bbf7d0" stroke="#15803d" stroke-width="6"/>
      <circle cx="55" cy="37" r="18" fill="#ffffff" stroke="#15803d" stroke-width="3"/>
      <text x="55" y="44" font-family="'Courier New', monospace" font-size="16" font-weight="900" fill="#15803d" text-anchor="middle">₹100</text>
    </g>
  </g>
  <!-- Thought Bubble with Big Red X over Food / Bread / Shirt -->
  <g transform="translate(1320, 280)">
    <ellipse cx="0" cy="0" rx="180" ry="130" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
    <!-- Little connecting bubbles -->
    <circle cx="-130" cy="120" r="22" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <circle cx="-170" cy="170" r="14" fill="#ffffff" stroke="#18181b" stroke-width="5"/>
    <!-- Bread Loaf / Apple inside thought -->
    <ellipse cx="0" cy="0" rx="75" ry="50" fill="#fed7aa" stroke="#ca8a04" stroke-width="6"/>
    <!-- Big Red X across food -->
    <line x1="-60" y1="-50" x2="60" y2="50" stroke="#ef4444" stroke-width="16" stroke-linecap="round"/>
    <line x1="60" y1="-50" x2="-60" y2="50" stroke="#ef4444" stroke-width="16" stroke-linecap="round"/>
  </g>
  <text x="960" y="980" font-family="Arial, sans-serif" font-weight="900" font-size="34" fill="#1e293b" text-anchor="middle">YOU CANNOT EAT IT. YOU CANNOT WEAR IT.</text>
</svg>`;
  }

  renderCrowdedMarketStreetScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fef3c7"/>
  <!-- Street paving lines -->
  <line x1="0" y1="360" x2="1920" y2="360" stroke="#fde68a" stroke-width="8"/>
  <line x1="0" y1="720" x2="1920" y2="720" stroke="#fde68a" stroke-width="8"/>
  <!-- Market Canopies Left & Right -->
  <path d="M0,0 L420,0 L360,220 L0,220 Z" fill="#ea580c" stroke="#18181b" stroke-width="8"/>
  <path d="M80,0 L120,220 M200,0 L220,220 M320,0 L330,220" stroke="#fed7aa" stroke-width="10"/>
  <path d="M1500,0 L1920,0 L1920,220 L1560,220 Z" fill="#0284c7" stroke="#18181b" stroke-width="8"/>
  <path d="M1620,0 L1660,220 M1740,0 L1760,220 M1850,0 L1860,220" stroke="#bae6fd" stroke-width="10"/>
  <!-- Multiple Small Stick Figures exchanging items across lane -->
  <!-- Figure Pair 1 -->
  <g transform="translate(420, 560)">
    <circle cx="0" cy="-60" r="30" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <rect x="-20" y="-30" width="40" height="70" rx="10" fill="#0d9488" stroke="#18181b" stroke-width="5"/>
    <line x1="-10" y1="40" x2="-15" y2="100" stroke="#18181b" stroke-width="8"/>
    <line x1="10" y1="40" x2="15" y2="100" stroke="#18181b" stroke-width="8"/>
  </g>
  <g transform="translate(560, 560)">
    <circle cx="0" cy="-60" r="30" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <rect x="-20" y="-30" width="40" height="70" rx="10" fill="#f97316" stroke="#18181b" stroke-width="5"/>
    <line x1="-10" y1="40" x2="-15" y2="100" stroke="#18181b" stroke-width="8"/>
    <line x1="10" y1="40" x2="15" y2="100" stroke="#18181b" stroke-width="8"/>
    <!-- Note handoff between them -->
    <rect x="-70" y="-15" width="40" height="25" rx="3" fill="#bbf7d0" stroke="#15803d" stroke-width="3"/>
  </g>
  <!-- Figure Pair 2 Center -->
  <g transform="translate(900, 680)">
    <circle cx="0" cy="-60" r="30" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <rect x="-20" y="-30" width="40" height="70" rx="10" fill="#4f46e5" stroke="#18181b" stroke-width="5"/>
    <line x1="-10" y1="40" x2="-15" y2="100" stroke="#18181b" stroke-width="8"/>
    <line x1="10" y1="40" x2="15" y2="100" stroke="#18181b" stroke-width="8"/>
  </g>
  <g transform="translate(1040, 680)">
    <circle cx="0" cy="-60" r="30" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <rect x="-20" y="-30" width="40" height="70" rx="10" fill="#16a34a" stroke="#18181b" stroke-width="5"/>
    <line x1="-10" y1="40" x2="-15" y2="100" stroke="#18181b" stroke-width="8"/>
    <line x1="10" y1="40" x2="15" y2="100" stroke="#18181b" stroke-width="8"/>
    <!-- Note handoff -->
    <rect x="-70" y="-15" width="40" height="25" rx="3" fill="#bbf7d0" stroke="#15803d" stroke-width="3"/>
  </g>
  <!-- Figure Pair 3 Right -->
  <g transform="translate(1400, 540)">
    <circle cx="0" cy="-60" r="30" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <rect x="-20" y="-30" width="40" height="70" rx="10" fill="#e11d48" stroke="#18181b" stroke-width="5"/>
    <line x1="-10" y1="40" x2="-15" y2="100" stroke="#18181b" stroke-width="8"/>
    <line x1="10" y1="40" x2="15" y2="100" stroke="#18181b" stroke-width="8"/>
  </g>
  <g transform="translate(1520, 540)">
    <circle cx="0" cy="-60" r="30" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <rect x="-20" y="-30" width="40" height="70" rx="10" fill="#0284c7" stroke="#18181b" stroke-width="5"/>
    <line x1="-10" y1="40" x2="-15" y2="100" stroke="#18181b" stroke-width="8"/>
    <line x1="10" y1="40" x2="15" y2="100" stroke="#18181b" stroke-width="8"/>
    <!-- Note handoff -->
    <rect x="-60" y="-15" width="40" height="25" rx="3" fill="#bbf7d0" stroke="#15803d" stroke-width="3"/>
  </g>
</svg>`;
  }

  renderMagnifyingGlassInspectionScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fefcf3"/>
  <!-- Protagonist Squinting on Left -->
  <g transform="translate(480, 600)">
    <line x1="-20" y1="70" x2="-35" y2="340" stroke="#1e3a8a" stroke-width="17" stroke-linecap="round"/>
    <line x1="20" y1="70" x2="35" y2="340" stroke="#1e3a8a" stroke-width="17" stroke-linecap="round"/>
    <rect x="-60" y="-130" width="120" height="200" rx="22" fill="#0d9488" stroke="#18181b" stroke-width="10"/>
    <circle cx="0" cy="-225" r="80" fill="#ffffff" stroke="#18181b" stroke-width="10"/>
    <!-- Squinting eye (left eye closed in squint) -->
    <path d="M-35,-230 L-15,-230" stroke="#18181b" stroke-width="7" stroke-linecap="round"/>
    <!-- Right eye wide peering into glass -->
    <circle cx="25" cy="-235" r="12" fill="#18181b"/>
    <ellipse cx="10" cy="-185" rx="8" ry="12" fill="#18181b"/>
    <!-- Arm holding magnifying glass handle -->
    <path d="M50,-60 Q150,-70 250,-100" stroke="#18181b" stroke-width="16" fill="none" stroke-linecap="round"/>
  </g>
  <!-- GIANT BRASS MAGNIFYING GLASS ENLARGING DETAILS -->
  <g transform="translate(1120, 500)">
    <!-- Long Wooden Handle -->
    <line x1="-180" y1="180" x2="-60" y2="60" stroke="#78350f" stroke-width="32" stroke-linecap="round"/>
    <line x1="-180" y1="180" x2="-60" y2="60" stroke="#18181b" stroke-width="38" stroke-linecap="round" opacity="0.15"/>
    <!-- Lens Shadow -->
    <ellipse cx="60" cy="60" rx="260" ry="260" fill="#000000" opacity="0.12"/>
    <!-- Brass Rim -->
    <circle cx="0" cy="0" r="260" fill="#fef08a" stroke="#d97706" stroke-width="24"/>
    <circle cx="0" cy="0" r="248" fill="none" stroke="#18181b" stroke-width="8"/>
    <!-- Glass Lens Surface -->
    <circle cx="0" cy="0" r="236" fill="#f0fdf4"/>
    <!-- GIANT ENLARGED BANKNOTE WITH CUTE JUDGING FACE INSIDE LENS -->
    <g transform="translate(-160, -110)">
      <rect x="0" y="0" width="320" height="220" rx="14" fill="#bbf7d0" stroke="#15803d" stroke-width="8"/>
      <rect x="15" y="15" width="290" height="190" rx="8" fill="none" stroke="#22c55e" stroke-width="4" stroke-dasharray="10 8"/>
      <!-- Tiny Judging Face Enlarged -->
      <circle cx="160" cy="100" r="45" fill="#ffffff" stroke="#15803d" stroke-width="5"/>
      <circle cx="145" cy="95" r="5" fill="#15803d"/>
      <circle cx="175" cy="95" r="5" fill="#15803d"/>
      <!-- Judging skeptical mouth -->
      <line x1="140" y1="118" x2="180" y2="118" stroke="#15803d" stroke-width="5" stroke-linecap="round"/>
      <text x="160" y="180" font-family="'Courier New', monospace" font-size="28" font-weight="900" fill="#15803d" text-anchor="middle">₹ 100</text>
    </g>
    <!-- Glass Glare Arc -->
    <path d="M-160,-160 A236,236 0 0,1 160,-160" stroke="#ffffff" stroke-width="16" fill="none" stroke-linecap="round" opacity="0.65"/>
  </g>
</svg>`;
  }

  renderSpotlightCenterScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="spot_glow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fef08a" stop-opacity="0.95"/><stop offset="50%" stop-color="#fef08a" stop-opacity="0.3"/><stop offset="100%" stop-color="#fef08a" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <!-- Dark dramatic theater backdrop -->
  <rect width="1920" height="1080" fill="#0f172a"/>
  <!-- Conical Spotlight Beam from top center -->
  <polygon points="960,0 600,900 1320,900" fill="#fef9c3" opacity="0.18"/>
  <!-- Glowing floor circle -->
  <ellipse cx="960" cy="840" rx="360" ry="100" fill="url(#spot_glow)"/>
  <!-- Classical Presentation Pedestal in Center -->
  <g transform="translate(960, 680)">
    <rect x="-110" y="0" width="220" height="160" rx="14" fill="#334155" stroke="#1e293b" stroke-width="8"/>
    <rect x="-140" y="-20" width="280" height="25" rx="6" fill="#475569" stroke="#1e293b" stroke-width="6"/>
    <rect x="-140" y="155" width="280" height="25" rx="6" fill="#475569" stroke="#1e293b" stroke-width="6"/>
    <!-- Folded Banknote on Pedestal glowing -->
    <g transform="translate(-80, -90)">
      <rect x="0" y="0" width="160" height="70" rx="8" fill="#bbf7d0" stroke="#15803d" stroke-width="7"/>
      <circle cx="80" cy="35" r="20" fill="#ffffff" stroke="#15803d" stroke-width="4"/>
      <text x="80" y="42" font-family="'Courier New', monospace" font-size="18" font-weight="900" fill="#15803d" text-anchor="middle">₹ 100</text>
    </g>
  </g>
  <!-- Idea Lightbulb hovering above with red question or sparkle -->
  <g transform="translate(960, 360)">
    <circle cx="0" cy="0" r="45" fill="#fef08a" stroke="#ca8a04" stroke-width="8"/>
    <path d="M-20,35 L20,35 L12,55 L-12,55 Z" fill="#94a3b8" stroke="#18181b" stroke-width="5"/>
    <text x="0" y="12" font-family="Arial, sans-serif" font-weight="900" font-size="44" fill="#ca8a04" text-anchor="middle">?</text>
  </g>
</svg>`;
  }

  renderTimelineStripScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fefcf3"/>
  <!-- Unrolling Parchment Ribbon across frame -->
  <g transform="translate(160, 480)">
    <!-- Parchment Ribbon Body -->
    <rect x="0" y="-80" width="1600" height="160" rx="20" fill="#fef3c7" stroke="#b45309" stroke-width="8"/>
    <line x1="40" y1="0" x2="1560" y2="0" stroke="#d97706" stroke-width="8" stroke-dasharray="16 12"/>
    <!-- Node 1: Cowrie Shells -->
    <g transform="translate(240, 0)">
      <circle cx="0" cy="0" r="60" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
      <text x="0" y="10" font-family="Arial, sans-serif" font-weight="900" font-size="20" fill="#18181b" text-anchor="middle">SHELLS</text>
      <text x="0" y="115" font-family="Arial, sans-serif" font-weight="bold" font-size="22" fill="#78350f" text-anchor="middle">1200 BC</text>
    </g>
    <!-- Node 2: Stamped Coins -->
    <g transform="translate(680, 0)">
      <circle cx="0" cy="0" r="60" fill="#fef08a" stroke="#ca8a04" stroke-width="8"/>
      <text x="0" y="10" font-family="Arial, sans-serif" font-weight="900" font-size="20" fill="#854d0e" text-anchor="middle">COINS</text>
      <text x="0" y="115" font-family="Arial, sans-serif" font-weight="bold" font-size="22" fill="#78350f" text-anchor="middle">600 BC</text>
    </g>
    <!-- Node 3: Paper Banknotes -->
    <g transform="translate(1120, 0)">
      <circle cx="0" cy="0" r="60" fill="#bbf7d0" stroke="#16a34a" stroke-width="8"/>
      <text x="0" y="10" font-family="Arial, sans-serif" font-weight="900" font-size="18" fill="#15803d" text-anchor="middle">PAPER</text>
      <text x="0" y="115" font-family="Arial, sans-serif" font-weight="bold" font-size="22" fill="#78350f" text-anchor="middle">1000 AD</text>
    </g>
    <!-- Node 4: Digital Glass Phone -->
    <g transform="translate(1480, 0)">
      <circle cx="0" cy="0" r="60" fill="#bae6fd" stroke="#0284c7" stroke-width="8"/>
      <text x="0" y="10" font-family="Arial, sans-serif" font-weight="900" font-size="18" fill="#0369a1" text-anchor="middle">DIGITAL</text>
      <text x="0" y="115" font-family="Arial, sans-serif" font-weight="bold" font-size="22" fill="#78350f" text-anchor="middle">TODAY</text>
    </g>
  </g>
  <rect x="760" y="180" width="400" height="70" rx="16" fill="#1e293b"/>
  <text x="960" y="226" font-family="Arial, sans-serif" font-weight="900" font-size="34" fill="#ffffff" text-anchor="middle">THE TIMELINE OF TRUST</text>
</svg>`;
  }

  renderRulerMeasurementScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fefcf3"/>
  <!-- Giant Wooden Measurement Ruler across frame -->
  <g transform="translate(160, 520)">
    <rect x="0" y="0" width="1600" height="140" rx="16" fill="#fde68a" stroke="#b45309" stroke-width="8"/>
    <!-- Ruler Inch & Centimeter Tick Marks -->
    <line x1="80" y1="0" x2="80" y2="60" stroke="#78350f" stroke-width="6"/>
    <line x1="240" y1="0" x2="240" y2="60" stroke="#78350f" stroke-width="6"/>
    <line x1="400" y1="0" x2="400" y2="80" stroke="#78350f" stroke-width="8"/>
    <text x="400" y="115" font-family="Arial, sans-serif" font-weight="900" font-size="28" fill="#78350f" text-anchor="middle">₹ 10</text>
    <line x1="560" y1="0" x2="560" y2="60" stroke="#78350f" stroke-width="6"/>
    <line x1="720" y1="0" x2="720" y2="60" stroke="#78350f" stroke-width="6"/>
    <line x1="880" y1="0" x2="880" y2="80" stroke="#78350f" stroke-width="8"/>
    <text x="880" y="115" font-family="Arial, sans-serif" font-weight="900" font-size="28" fill="#78350f" text-anchor="middle">₹ 50</text>
    <line x1="1040" y1="0" x2="1040" y2="60" stroke="#78350f" stroke-width="6"/>
    <line x1="1200" y1="0" x2="1200" y2="60" stroke="#78350f" stroke-width="6"/>
    <line x1="1360" y1="0" x2="1360" y2="80" stroke="#78350f" stroke-width="8"/>
    <text x="1360" y="115" font-family="Arial, sans-serif" font-weight="900" font-size="28" fill="#78350f" text-anchor="middle">₹ 200</text>
    <!-- Items Measured along ruler -->
    <!-- 1. Tea Glass at 10 -->
    <g transform="translate(400, -70)">
      <polygon points="-20,35 20,35 25,-30 -25,-30" fill="#fed7aa" stroke="#18181b" stroke-width="5"/>
      <polygon points="-16,30 16,30 21,-5 -21,-5" fill="#ea580c" stroke="#18181b" stroke-width="3"/>
      <text x="0" y="-45" font-family="Arial, sans-serif" font-weight="bold" font-size="22" fill="#1e293b" text-anchor="middle">Tea</text>
    </g>
    <!-- 2. Pair of Sandals at 50 -->
    <g transform="translate(880, -70)">
      <ellipse cx="0" cy="10" rx="40" ry="15" fill="#b45309" stroke="#18181b" stroke-width="5"/>
      <text x="0" y="-45" font-family="Arial, sans-serif" font-weight="bold" font-size="22" fill="#1e293b" text-anchor="middle">Sandals</text>
    </g>
    <!-- 3. Glass Phone at 200 -->
    <g transform="translate(1360, -80)">
      <rect x="-25" y="-35" width="50" height="85" rx="8" fill="#e2e8f0" stroke="#18181b" stroke-width="5"/>
      <text x="0" y="-55" font-family="Arial, sans-serif" font-weight="bold" font-size="22" fill="#1e293b" text-anchor="middle">Charger</text>
    </g>
  </g>
  <rect x="720" y="200" width="480" height="70" rx="16" fill="#0d9488"/>
  <text x="960" y="246" font-family="Arial, sans-serif" font-weight="900" font-size="32" fill="#ffffff" text-anchor="middle">MONEY AS A COMMON RULER</text>
</svg>`;
  }

  renderDeskOverwhelmedScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fefcf3"/>
  <!-- Wooden Office Desk -->
  <rect x="360" y="660" width="1200" height="40" rx="8" fill="#78350f" stroke="#18181b" stroke-width="8"/>
  <rect x="420" y="700" width="40" height="260" fill="#451a03" stroke="#18181b" stroke-width="7"/>
  <rect x="1460" y="700" width="40" height="260" fill="#451a03" stroke="#18181b" stroke-width="7"/>
  <!-- Piles of Papers and Sticky Notes on Desk -->
  <g transform="translate(520, 600)">
    <rect x="-60" y="0" width="120" height="60" rx="4" fill="#ffffff" stroke="#18181b" stroke-width="4"/>
    <rect x="-50" y="-30" width="120" height="60" rx="4" fill="#fef08a" stroke="#18181b" stroke-width="4" transform="rotate(-6)"/>
    <text x="0" y="10" font-family="'Courier New', monospace" font-size="14" fill="#ef4444">1 POT = 3 GOATS?</text>
  </g>
  <g transform="translate(1360, 600)">
    <rect x="-60" y="0" width="120" height="60" rx="4" fill="#ffffff" stroke="#18181b" stroke-width="4"/>
    <rect x="-40" y="-30" width="110" height="60" rx="4" fill="#fbcfe8" stroke="#18181b" stroke-width="4" transform="rotate(8)"/>
    <text x="10" y="10" font-family="'Courier New', monospace" font-size="14" fill="#dc2626">4,950 RATES!!</text>
  </g>
  <!-- Floating Sticky notes in air -->
  <rect x="680" y="320" width="100" height="85" rx="4" fill="#fed7aa" stroke="#18181b" stroke-width="4" transform="rotate(-12)"/>
  <text x="730" y="365" font-family="'Courier New', monospace" font-size="14" fill="#78350f" text-anchor="middle">WHEAT = ?</text>
  <rect x="1140" y="340" width="100" height="85" rx="4" fill="#bbf7d0" stroke="#18181b" stroke-width="4" transform="rotate(14)"/>
  <text x="1190" y="385" font-family="'Courier New', monospace" font-size="14" fill="#15803d" text-anchor="middle">OIL = ?</text>
  <!-- Protagonist Overwhelmed in Center (hands on head, spiral eyes) -->
  <g transform="translate(960, 560)">
    <circle cx="0" cy="-140" r="75" fill="#ffffff" stroke="#18181b" stroke-width="10"/>
    <!-- Spiral dizzy eyes -->
    <circle cx="-25" cy="-145" r="9" fill="#18181b"/><circle cx="25" cy="-145" r="9" fill="#18181b"/>
    <path d="M-25,-105 Q0,-85 25,-105" stroke="#18181b" stroke-width="7" fill="none" stroke-linecap="round"/>
    <rect x="-55" y="-60" width="110" height="170" rx="20" fill="#0d9488" stroke="#18181b" stroke-width="9"/>
    <!-- Hands clutching head in distress -->
    <path d="M-50,-30 Q-100,-70 -70,-140" stroke="#18181b" stroke-width="14" fill="none" stroke-linecap="round"/>
    <circle cx="-70" cy="-140" r="14" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <path d="M50,-30 Q100,-70 70,-140" stroke="#18181b" stroke-width="14" fill="none" stroke-linecap="round"/>
    <circle cx="70" cy="-140" r="14" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
  </g>
</svg>`;
  }

  renderBlacksmithCoinMintScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#1e1b4b"/>
  <!-- Forge Glow -->
  <circle cx="960" cy="540" r="380" fill="#f97316" opacity="0.25"/>
  <circle cx="960" cy="540" r="220" fill="#fef08a" opacity="0.35"/>
  <!-- Stone Floor -->
  <rect y="720" width="1920" height="360" fill="#0f172a" stroke="#334155" stroke-width="6"/>
  <!-- Heavy Iron Anvil in Center -->
  <g transform="translate(960, 680)">
    <path d="M-140,40 L140,40 L110,-40 L180,-40 L180,-70 L-110,-70 L-180,-30 L-130,-30 Z" fill="#475569" stroke="#18181b" stroke-width="8"/>
    <rect x="-80" y="40" width="160" height="180" rx="8" fill="#334155" stroke="#18181b" stroke-width="8"/>
    <!-- Glowing Molten Silver / Gold Coin Slug on Anvil Horn -->
    <ellipse cx="60" cy="-70" rx="42" ry="16" fill="#fef08a" stroke="#ca8a04" stroke-width="5"/>
    <ellipse cx="60" cy="-70" rx="30" ry="10" fill="#ffffff" opacity="0.8"/>
  </g>
  <!-- Blacksmith Arm & Heavy Hammer striking down with sparks -->
  <g transform="translate(960, 480)">
    <!-- Heavy Square Hammer Head -->
    <rect x="20" y="-20" width="90" height="50" rx="6" fill="#64748b" stroke="#18181b" stroke-width="7"/>
    <!-- Hammer Handle -->
    <line x1="65" y1="-20" x2="160" y2="-180" stroke="#78350f" stroke-width="18" stroke-linecap="round"/>
    <!-- Strike Sparks -->
    <polygon points="60,-50 63,-35 78,-45 66,-30 80,-20 63,-20 60,-5 57,-20 40,-20 54,-30 42,-45 57,-35" fill="#fef08a"/>
    <polygon points="120,-80 123,-65 138,-75 126,-60 140,-50 123,-50 120,-35 117,-50 100,-50 114,-60 102,-75 117,-65" fill="#fbbf24" transform="scale(0.7) translate(80,-40)"/>
  </g>
  <rect x="740" y="160" width="440" height="65" rx="14" fill="#d97706" stroke="#fef08a" stroke-width="4"/>
  <text x="960" y="204" font-family="Arial, sans-serif" font-weight="900" font-size="30" fill="#ffffff" text-anchor="middle">STAMP OF THE KING</text>
</svg>`;
  }

  renderPowCampEconomyScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <!-- Cold Overcast Grey Sky -->
  <rect width="1920" height="1080" fill="#cbd5e1"/>
  <!-- Camp Mud Ground -->
  <rect y="640" width="1920" height="440" fill="#94a3b8" stroke="#64748b" stroke-width="5"/>
  <!-- Wooden Barracks in Background -->
  <g transform="translate(320, 480)">
    <rect x="-180" y="0" width="360" height="160" fill="#64748b" stroke="#334155" stroke-width="7"/>
    <polygon points="-210,0 0,-90 210,0" fill="#475569" stroke="#334155" stroke-width="7"/>
    <rect x="-120" y="40" width="50" height="50" fill="#94a3b8" stroke="#334155" stroke-width="4"/>
    <rect x="70" y="40" width="50" height="50" fill="#94a3b8" stroke="#334155" stroke-width="4"/>
  </g>
  <g transform="translate(1520, 480)">
    <rect x="-180" y="0" width="360" height="160" fill="#64748b" stroke="#334155" stroke-width="7"/>
    <polygon points="-210,0 0,-90 210,0" fill="#475569" stroke="#334155" stroke-width="7"/>
  </g>
  <!-- Barbed Wire Fence Line in Midground -->
  <line x1="0" y1="620" x2="1920" y2="620" stroke="#475569" stroke-width="5"/>
  <line x1="0" y1="580" x2="1920" y2="580" stroke="#475569" stroke-width="5"/>
  <line x1="280" y1="540" x2="280" y2="650" stroke="#334155" stroke-width="9"/>
  <line x1="960" y1="540" x2="960" y2="650" stroke="#334155" stroke-width="9"/>
  <line x1="1640" y1="540" x2="1640" y2="650" stroke="#334155" stroke-width="9"/>
  <!-- Two Stick Figures in Grey Clothes Exchanging Rations & Cigarettes across Plank Table -->
  <rect x="760" y="740" width="400" height="30" rx="6" fill="#52525b" stroke="#18181b" stroke-width="6"/>
  <!-- Figure 1 Left -->
  <g transform="translate(640, 680)">
    <circle cx="0" cy="-140" r="60" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
    <circle cx="15" cy="-145" r="7" fill="#18181b"/><circle cx="-15" cy="-145" r="7" fill="#18181b"/>
    <rect x="-45" y="-70" width="90" height="160" rx="14" fill="#6b7280" stroke="#18181b" stroke-width="8"/>
    <!-- Arm holding ration tin forward -->
    <path d="M40,-20 Q100,-30 160,10" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
    <ellipse cx="180" cy="10" rx="28" ry="16" fill="#e2e8f0" stroke="#18181b" stroke-width="5"/>
  </g>
  <!-- Figure 2 Right -->
  <g transform="translate(1280, 680)">
    <circle cx="0" cy="-140" r="60" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
    <circle cx="-15" cy="-145" r="7" fill="#18181b"/><circle cx="15" cy="-145" r="7" fill="#18181b"/>
    <rect x="-45" y="-70" width="90" height="160" rx="14" fill="#6b7280" stroke="#18181b" stroke-width="8"/>
    <!-- Arm holding pack of cigarettes forward -->
    <path d="M-40,-20 Q-100,-30 -160,10" stroke="#18181b" stroke-width="12" fill="none" stroke-linecap="round"/>
    <g transform="translate(-180, 5)">
      <rect x="-20" y="-30" width="40" height="60" rx="6" fill="#ef4444" stroke="#18181b" stroke-width="4"/>
      <circle cx="0" cy="0" r="10" fill="#ffffff"/>
    </g>
  </g>
</svg>`;
  }

  renderChecklistParchmentScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fefcf3"/>
  <!-- Parchment Sheet in Center -->
  <g transform="translate(360, 160)">
    <rect width="1200" height="760" rx="20" fill="#ffffff" stroke="#18181b" stroke-width="8"/>
    <rect x="25" y="25" width="1150" height="710" rx="14" fill="none" stroke="#cbd5e1" stroke-width="4" stroke-dasharray="14 10"/>
    <rect x="60" y="50" width="520" height="65" rx="14" fill="#0d9488"/>
    <text x="320" y="94" font-family="Arial, sans-serif" font-weight="900" font-size="28" fill="#ffffff" text-anchor="middle">CONDITIONS FOR MONEY</text>
    <!-- Row 1 -->
    <g transform="translate(80, 220)">
      <rect x="0" y="0" width="60" height="60" rx="12" fill="#22c55e" stroke="#18181b" stroke-width="5"/>
      <path d="M15,30 L25,45 L48,15" stroke="#ffffff" stroke-width="8" fill="none" stroke-linecap="round"/>
      <text x="90" y="42" font-family="Arial, sans-serif" font-weight="900" font-size="34" fill="#1e293b">1. Everyone accepts it</text>
    </g>
    <!-- Row 2 -->
    <g transform="translate(80, 380)">
      <rect x="0" y="0" width="60" height="60" rx="12" fill="#22c55e" stroke="#18181b" stroke-width="5"/>
      <path d="M15,30 L25,45 L48,15" stroke="#ffffff" stroke-width="8" fill="none" stroke-linecap="round"/>
      <text x="90" y="42" font-family="Arial, sans-serif" font-weight="900" font-size="34" fill="#1e293b">2. Easy to carry &amp; store</text>
    </g>
    <!-- Row 3 -->
    <g transform="translate(80, 540)">
      <rect x="0" y="0" width="60" height="60" rx="12" fill="#22c55e" stroke="#18181b" stroke-width="5"/>
      <path d="M15,30 L25,45 L48,15" stroke="#ffffff" stroke-width="8" fill="none" stroke-linecap="round"/>
      <text x="90" y="42" font-family="Arial, sans-serif" font-weight="900" font-size="34" fill="#1e293b">3. Keeps value across time</text>
    </g>
  </g>
</svg>`;
  }

  renderCowrieShellsBeachScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="cs_sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#fef08a"/>
    </linearGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#cs_sky)"/>
  <!-- Sunny Beach Sand Ground -->
  <rect y="580" width="1920" height="500" fill="#fef08a" stroke="#ca8a04" stroke-width="5"/>
  <!-- Woven Straw Mat on Sand -->
  <g transform="translate(680, 680)">
    <ellipse cx="0" cy="50" rx="420" ry="120" fill="#fde68a" stroke="#b45309" stroke-width="8"/>
    <!-- Mat Texture Lines -->
    <ellipse cx="0" cy="50" rx="360" ry="95" fill="none" stroke="#d97706" stroke-width="4" stroke-dasharray="14 10"/>
    <ellipse cx="0" cy="50" rx="280" ry="70" fill="none" stroke="#d97706" stroke-width="4" stroke-dasharray="14 10"/>
    <!-- Pile of Hand-Drawn Cowrie Shells on Cloth -->
    <g transform="translate(-140, 20)">
      <!-- Shell 1 -->
      <g transform="translate(-80, 0) rotate(-20)">
        <ellipse cx="0" cy="0" rx="45" ry="32" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
        <!-- Central Ridged Slit -->
        <path d="M-30,0 Q0,8 30,0" stroke="#78350f" stroke-width="6" fill="none"/>
        <line x1="-20" y1="-8" x2="-20" y2="8" stroke="#78350f" stroke-width="4"/>
        <line x1="-5" y1="-10" x2="-5" y2="10" stroke="#78350f" stroke-width="4"/>
        <line x1="10" y1="-10" x2="10" y2="10" stroke="#78350f" stroke-width="4"/>
        <line x1="22" y1="-8" x2="22" y2="8" stroke="#78350f" stroke-width="4"/>
      </g>
      <!-- Shell 2 -->
      <g transform="translate(0, -30) rotate(15)">
        <ellipse cx="0" cy="0" rx="42" ry="30" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
        <path d="M-28,0 Q0,6 28,0" stroke="#78350f" stroke-width="6" fill="none"/>
        <line x1="-18" y1="-8" x2="-18" y2="8" stroke="#78350f" stroke-width="4"/>
        <line x1="-3" y1="-10" x2="-3" y2="10" stroke="#78350f" stroke-width="4"/>
        <line x1="12" y1="-10" x2="12" y2="10" stroke="#78350f" stroke-width="4"/>
      </g>
      <!-- Shell 3 -->
      <g transform="translate(70, 10) rotate(-10)">
        <ellipse cx="0" cy="0" rx="46" ry="34" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
        <path d="M-32,0 Q0,8 32,0" stroke="#78350f" stroke-width="6" fill="none"/>
        <line x1="-20" y1="-8" x2="-20" y2="8" stroke="#78350f" stroke-width="4"/>
        <line x1="-5" y1="-10" x2="-5" y2="10" stroke="#78350f" stroke-width="4"/>
        <line x1="10" y1="-10" x2="10" y2="10" stroke="#78350f" stroke-width="4"/>
      </g>
    </g>
    <!-- White Salt Sack with Scoop on Right of Mat -->
    <g transform="translate(180, 20)">
      <ellipse cx="0" cy="0" rx="65" ry="75" fill="#f8fafc" stroke="#18181b" stroke-width="7"/>
      <ellipse cx="0" cy="-60" rx="35" ry="12" fill="#e2e8f0" stroke="#18181b" stroke-width="5"/>
      <text x="0" y="10" font-family="'Courier New', monospace" font-size="20" font-weight="900" fill="#475569" text-anchor="middle">SALT</text>
      <!-- Wooden Salt Scoop -->
      <ellipse cx="40" cy="-40" rx="22" ry="12" fill="#ca8a04" stroke="#18181b" stroke-width="4" transform="rotate(-30 40 -40)"/>
      <line x1="40" y1="-40" x2="75" y2="-75" stroke="#78350f" stroke-width="8" stroke-linecap="round"/>
    </g>
  </g>
  <!-- Protagonist Curiously Holding up a Single Cowrie Shell -->
  <g transform="translate(1440, 640)">
    <line x1="-20" y1="70" x2="-35" y2="340" stroke="#1e3a8a" stroke-width="17" stroke-linecap="round"/>
    <line x1="20" y1="70" x2="35" y2="340" stroke="#1e3a8a" stroke-width="17" stroke-linecap="round"/>
    <rect x="-60" y="-130" width="120" height="200" rx="22" fill="#0d9488" stroke="#18181b" stroke-width="10"/>
    <rect x="-75" y="-30" width="55" height="75" rx="10" fill="#78350f" stroke="#18181b" stroke-width="7"/>
    <circle cx="0" cy="-225" r="80" fill="#ffffff" stroke="#18181b" stroke-width="10"/>
    <circle cx="-15" cy="-235" r="8" fill="#18181b"/><circle cx="25" cy="-235" r="8" fill="#18181b"/>
    <path d="M-15,-190 Q0,-175 15,-190" stroke="#18181b" stroke-width="6" fill="none" stroke-linecap="round"/>
    <!-- Arm holding shell out toward viewer -->
    <path d="M-50,-60 Q-120,-80 -180,-100" stroke="#18181b" stroke-width="14" fill="none" stroke-linecap="round"/>
    <!-- Single Cowrie Shell in Hand -->
    <g transform="translate(-200, -110)">
      <ellipse cx="0" cy="0" rx="35" ry="25" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
      <path d="M-22,0 Q0,6 22,0" stroke="#78350f" stroke-width="5" fill="none"/>
    </g>
  </g>
  <!-- Top Badge -->
  <rect x="740" y="140" width="440" height="65" rx="14" fill="#0d9488"/>
  <text x="960" y="184" font-family="Arial, sans-serif" font-weight="900" font-size="28" fill="#ffffff" text-anchor="middle">COMMODITY MONEY</text>
</svg>`;
  }

  renderBankRunQueueScene(scene = {}) {
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <!-- Sky -->
  <rect width="1920" height="1080" fill="#e2e8f0"/>
  <!-- Classical Stone Bank Building on Left -->
  <g transform="translate(420, 480)">
    <!-- Base Steps -->
    <rect x="-340" y="240" width="680" height="60" fill="#94a3b8" stroke="#1e293b" stroke-width="7"/>
    <rect x="-300" y="200" width="600" height="40" fill="#cbd5e1" stroke="#1e293b" stroke-width="7"/>
    <!-- Triangular Pediment -->
    <polygon points="-320,0 0,-160 320,0" fill="#f1f5f9" stroke="#1e293b" stroke-width="8"/>
    <text x="0" y="-30" font-family="Arial, sans-serif" font-weight="900" font-size="34" fill="#1e293b" text-anchor="middle">BANK</text>
    <!-- 4 Stone Pillars -->
    <rect x="-260" y="0" width="55" height="200" fill="#ffffff" stroke="#1e293b" stroke-width="6"/>
    <rect x="-100" y="0" width="55" height="200" fill="#ffffff" stroke="#1e293b" stroke-width="6"/>
    <rect x="45" y="0" width="55" height="200" fill="#ffffff" stroke="#1e293b" stroke-width="6"/>
    <rect x="205" y="0" width="55" height="200" fill="#ffffff" stroke="#1e293b" stroke-width="6"/>
    <!-- Closed Brass Doors -->
    <rect x="-40" y="40" width="80" height="160" fill="#b45309" stroke="#1e293b" stroke-width="6"/>
  </g>
  <!-- Long Winding Queue of Worried Stick Figures holding paper slips -->
  <!-- Figure 1 (Front of queue) -->
  <g transform="translate(860, 640)">
    <circle cx="0" cy="-80" r="38" fill="#ffffff" stroke="#18181b" stroke-width="7"/>
    <circle cx="-12" cy="-85" r="5" fill="#18181b"/><circle cx="12" cy="-85" r="5" fill="#18181b"/>
    <!-- Worried mouth & brows -->
    <path d="M-12,-100 Q0,-90 12,-100" stroke="#18181b" stroke-width="5" fill="none"/>
    <ellipse cx="0" cy="-65" rx="6" ry="8" fill="#18181b"/>
    <rect x="-25" y="-40" width="50" height="90" rx="10" fill="#dc2626" stroke="#18181b" stroke-width="6"/>
    <line x1="-12" y1="50" x2="-15" y2="120" stroke="#18181b" stroke-width="9"/>
    <line x1="12" y1="50" x2="15" y2="120" stroke="#18181b" stroke-width="9"/>
    <!-- Holding paper slip forward -->
    <rect x="-45" y="-15" width="30" height="20" rx="2" fill="#ffffff" stroke="#18181b" stroke-width="3"/>
  </g>
  <!-- Figure 2 -->
  <g transform="translate(1060, 650)">
    <circle cx="0" cy="-80" r="38" fill="#ffffff" stroke="#18181b" stroke-width="7"/>
    <circle cx="-10" cy="-85" r="5" fill="#18181b"/><circle cx="14" cy="-85" r="5" fill="#18181b"/>
    <path d="M-10,-65 Q0,-80 10,-65" stroke="#18181b" stroke-width="5" fill="none"/>
    <rect x="-25" y="-40" width="50" height="90" rx="10" fill="#4b5563" stroke="#18181b" stroke-width="6"/>
    <line x1="-12" y1="50" x2="-15" y2="120" stroke="#18181b" stroke-width="9"/>
    <line x1="12" y1="50" x2="15" y2="120" stroke="#18181b" stroke-width="9"/>
    <rect x="-45" y="-15" width="30" height="20" rx="2" fill="#ffffff" stroke="#18181b" stroke-width="3"/>
  </g>
  <!-- Figure 3 -->
  <g transform="translate(1260, 660)">
    <circle cx="0" cy="-80" r="38" fill="#ffffff" stroke="#18181b" stroke-width="7"/>
    <circle cx="-10" cy="-85" r="5" fill="#18181b"/><circle cx="14" cy="-85" r="5" fill="#18181b"/>
    <rect x="-25" y="-40" width="50" height="90" rx="10" fill="#0d9488" stroke="#18181b" stroke-width="6"/>
    <line x1="-12" y1="50" x2="-15" y2="120" stroke="#18181b" stroke-width="9"/>
    <line x1="12" y1="50" x2="15" y2="120" stroke="#18181b" stroke-width="9"/>
  </g>
  <!-- Figure 4 -->
  <g transform="translate(1460, 670)">
    <circle cx="0" cy="-80" r="38" fill="#ffffff" stroke="#18181b" stroke-width="7"/>
    <rect x="-25" y="-40" width="50" height="90" rx="10" fill="#ea580c" stroke="#18181b" stroke-width="6"/>
    <line x1="-12" y1="50" x2="-15" y2="120" stroke="#18181b" stroke-width="9"/>
    <line x1="12" y1="50" x2="15" y2="120" stroke="#18181b" stroke-width="9"/>
  </g>
  <!-- Figure 5 -->
  <g transform="translate(1660, 680)">
    <circle cx="0" cy="-80" r="38" fill="#ffffff" stroke="#18181b" stroke-width="7"/>
    <rect x="-25" y="-40" width="50" height="90" rx="10" fill="#6366f1" stroke="#18181b" stroke-width="6"/>
    <line x1="-12" y1="50" x2="-15" y2="120" stroke="#18181b" stroke-width="9"/>
    <line x1="12" y1="50" x2="15" y2="120" stroke="#18181b" stroke-width="9"/>
  </g>
  <rect x="740" y="160" width="440" height="65" rx="14" fill="#dc2626"/>
  <text x="960" y="204" font-family="Arial, sans-serif" font-weight="900" font-size="30" fill="#ffffff" text-anchor="middle">BANK RUN: PANIC FOR GOLD</text>
</svg>`;
  }


  /* ========================================================================= */
  /*  NEW NARRATIVE ARCHETYPES                                                 */
  /* ========================================================================= */

  // 1. Ancient India Market Mat with Punch-Marked Silver Coins
  renderMarketMatCoinsScene(scene = {}) {
    const badgeText = scene.onScreenText || 'INDIA, 2,500 YEARS AGO';
    const escapeXml = (unsafe) => String(unsafe || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fef9ee"/>
  <rect y="480" width="1920" height="600" fill="#fcefd7"/>
  <path d="M0,0 L1920,0 L1800,160 L120,160 Z" fill="#b45309" stroke="#18181b" stroke-width="8"/>
  <path d="M0,160 Q120,200 240,160 Q360,200 480,160 Q600,200 720,160 Q840,200 960,160 Q1080,200 1200,160 Q1320,200 1440,160 Q1560,200 1680,160 Q1800,200 1920,160" fill="#d97706" stroke="#18181b" stroke-width="6"/>

  <g transform="translate(180, 480)">
    <path d="M-50,0 C-70,-60 -30,-120 0,-120 C30,-120 70,-60 50,0 Z" fill="#c2410c" stroke="#18181b" stroke-width="7"/>
    <ellipse cx="0" cy="-120" rx="35" ry="12" fill="#9a3412" stroke="#18181b" stroke-width="6"/>
    <path d="M80,30 C60,-40 90,-90 120,-90 C150,-90 180,-40 160,30 Z" fill="#ea580c" stroke="#18181b" stroke-width="6"/>
    <ellipse cx="120" cy="-90" rx="25" ry="9" fill="#c2410c" stroke="#18181b" stroke-width="5"/>
  </g>

  <g transform="translate(1600, 360)">
    <rect x="-140" y="-120" width="280" height="260" rx="14" fill="#fffbeb" stroke="#b45309" stroke-width="5" stroke-dasharray="10 8"/>
    <path d="M-60,-80 L40,-80 L60,-20 L0,70 L-50,10 Z" fill="none" stroke="#78350f" stroke-width="6" stroke-linejoin="round"/>
    <circle cx="10" cy="-40" r="12" fill="#ea580c"/>
    <text x="0" y="115" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#92400e" text-anchor="middle">ANCIENT INDIA</text>
  </g>

  <g transform="translate(960, 760)">
    <polygon points="-750,120 -550,-120 550,-120 750,120" fill="#fde68a" stroke="#18181b" stroke-width="8"/>
    <line x1="-500" y1="-120" x2="-680" y2="120" stroke="#d97706" stroke-width="4"/>
    <line x1="-300" y1="-120" x2="-450" y2="120" stroke="#d97706" stroke-width="4"/>
    <line x1="-100" y1="-120" x2="-220" y2="120" stroke="#d97706" stroke-width="4"/>
    <line x1="100" y1="-120" x2="20" y2="120" stroke="#d97706" stroke-width="4"/>
    <line x1="300" y1="-120" x2="240" y2="120" stroke="#d97706" stroke-width="4"/>
    <line x1="500" y1="-120" x2="460" y2="120" stroke="#d97706" stroke-width="4"/>
    <line x1="-600" y1="-40" x2="600" y2="-40" stroke="#d97706" stroke-width="4"/>
    <line x1="-660" y1="40" x2="660" y2="40" stroke="#d97706" stroke-width="4"/>

    <g transform="translate(0, 0)">
      <polygon points="-80,20 -40,10 -30,40 -70,50" fill="#e2e8f0" stroke="#18181b" stroke-width="5"/>
      <polygon points="20,15 60,10 70,35 30,45" fill="#f1f5f9" stroke="#18181b" stroke-width="5"/>
      <polygon points="-30,-15 15,-20 20,5 -25,10" fill="#cbd5e1" stroke="#18181b" stroke-width="5"/>
      <polygon points="-20,25 25,20 20,50 -25,55" fill="#f8fafc" stroke="#18181b" stroke-width="5"/>
      <circle cx="0" cy="35" r="4" fill="#0f172a"/>
      <circle cx="-55" cy="30" r="4" fill="#0f172a"/>
      <circle cx="45" cy="25" r="4" fill="#0f172a"/>
    </g>

    <g transform="translate(-360, -40)">
      <ellipse cx="0" cy="50" rx="90" ry="30" fill="#d97706" stroke="#18181b" stroke-width="8"/>
      <path d="M-40,40 L-25,-90 L25,-90 L40,40 Z" fill="#b45309" stroke="#18181b" stroke-width="8"/>
      <circle cx="0" cy="-145" r="55" fill="#fffdf5" stroke="#18181b" stroke-width="8"/>
      <ellipse cx="0" cy="-190" rx="28" ry="18" fill="#78350f" stroke="#18181b" stroke-width="6"/>
      <circle cx="15" cy="-145" r="6" fill="#18181b"/>
      <path d="M8,-160 Q20,-170 32,-160" fill="none" stroke="#18181b" stroke-width="5" stroke-linecap="round"/>
      <path d="M10,-130 Q22,-120 30,-132" fill="none" stroke="#18181b" stroke-width="5" stroke-linecap="round"/>
      <path d="M20,-70 Q100,-80 180,-90" fill="none" stroke="#18181b" stroke-width="9" stroke-linecap="round"/>
    </g>

    <g transform="translate(360, -40)">
      <ellipse cx="0" cy="50" rx="90" ry="30" fill="#0284c7" stroke="#18181b" stroke-width="8"/>
      <path d="M-40,40 L-25,-90 L25,-90 L40,40 Z" fill="#0d9488" stroke="#18181b" stroke-width="8"/>
      <circle cx="0" cy="-145" r="55" fill="#fffdf5" stroke="#18181b" stroke-width="8"/>
      <circle cx="-15" cy="-150" r="6" fill="#18181b"/>
      <path d="M-30,-165 Q-15,-175 0,-165" fill="none" stroke="#18181b" stroke-width="5" stroke-linecap="round"/>
      <path d="M-25,-130 Q-12,-118 0,-130" fill="none" stroke="#18181b" stroke-width="5" stroke-linecap="round"/>
      <path d="M-25,-70 Q-100,-130 -140,-200" fill="none" stroke="#18181b" stroke-width="9" stroke-linecap="round"/>
      <ellipse cx="-140" cy="-200" rx="14" ry="12" fill="#fffdf5" stroke="#18181b" stroke-width="5"/>
    </g>

    <g transform="translate(200, -260)">
      <line x1="0" y1="-80" x2="0" y2="-110" stroke="#f59e0b" stroke-width="6" stroke-linecap="round"/>
      <line x1="-60" y1="-60" x2="-85" y2="-85" stroke="#f59e0b" stroke-width="6" stroke-linecap="round"/>
      <line x1="60" y1="-60" x2="85" y2="-85" stroke="#f59e0b" stroke-width="6" stroke-linecap="round"/>
      <line x1="-80" y1="0" x2="-110" y2="0" stroke="#f59e0b" stroke-width="6" stroke-linecap="round"/>
      <line x1="80" y1="0" x2="110" y2="0" stroke="#f59e0b" stroke-width="6" stroke-linecap="round"/>

      <polygon points="-55,-40 50,-48 60,35 -48,45" fill="#f8fafc" stroke="#18181b" stroke-width="7"/>
      <circle cx="-5" cy="-5" r="18" fill="#ea580c" stroke="#18181b" stroke-width="4"/>
      <path d="M-5,-30 L-5,20 M-30,-5 L20,-5 M-22,-22 L12,12 M-22,12 L12,-22" stroke="#ea580c" stroke-width="4"/>
      <path d="M30,-20 L30,20 M20,-10 L30,-20 L40,-10 M20,5 L30,-5 L40,5" stroke="#475569" stroke-width="3" stroke-linecap="round"/>
      <path d="M-35,15 Q-25,28 -35,35" fill="none" stroke="#475569" stroke-width="3"/>
    </g>
  </g>

  <g transform="translate(960, 970)">
    <rect x="-350" y="-45" width="700" height="90" rx="18" fill="rgba(15, 23, 42, 0.92)" stroke="#f59e0b" stroke-width="4"/>
    <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="38" fill="#ffffff" text-anchor="middle" letter-spacing="2">
      ${escapeXml(badgeText.toUpperCase())}
    </text>
  </g>
</svg>`;
  }

  // 2. Cartoon Boxing Ring: Coin with Gloves vs Wobbling Handshake
  renderBoxingRingCoinVsSwapScene(scene = {}) {
    const badgeText = scene.onScreenText || 'MONEY VS SWAPPING';
    const escapeXml = (unsafe) => String(unsafe || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#faf8f5"/>
  <radialGradient id="ringSpotlight" cx="50%" cy="45%" r="60%">
    <stop offset="0%" stop-color="#fffbeb"/>
    <stop offset="70%" stop-color="#faf8f5"/>
    <stop offset="100%" stop-color="#ede9df"/>
  </radialGradient>
  <rect width="1920" height="1080" fill="url(#ringSpotlight)"/>

  <g transform="translate(960, 560)">
    <polygon points="0,-240 680,-40 0,160 -680,-40" fill="#f1f5f9" stroke="#18181b" stroke-width="8"/>
    <polygon points="-680,-40 0,160 0,260 -680,60" fill="#0284c7" stroke="#18181b" stroke-width="7"/>
    <polygon points="0,160 680,-40 680,60 0,260" fill="#0369a1" stroke="#18181b" stroke-width="7"/>

    <line x1="0" y1="-240" x2="0" y2="-420" stroke="#18181b" stroke-width="18" stroke-linecap="round"/>
    <line x1="-680" y1="-40" x2="-680" y2="-220" stroke="#ef4444" stroke-width="22" stroke-linecap="round"/>
    <rect x="-695" y="-220" width="30" height="180" rx="8" fill="#ef4444" stroke="#18181b" stroke-width="6"/>
    <line x1="680" y1="-40" x2="680" y2="-220" stroke="#3b82f6" stroke-width="22" stroke-linecap="round"/>
    <rect x="665" y="-220" width="30" height="180" rx="8" fill="#3b82f6" stroke="#18181b" stroke-width="6"/>
    <line x1="0" y1="160" x2="0" y2="-20" stroke="#18181b" stroke-width="20" stroke-linecap="round"/>

    <line x1="0" y1="-390" x2="-680" y2="-190" stroke="#dc2626" stroke-width="7"/>
    <line x1="0" y1="-330" x2="-680" y2="-130" stroke="#ffffff" stroke-width="7"/>
    <line x1="0" y1="-270" x2="-680" y2="-70" stroke="#2563eb" stroke-width="7"/>
    <line x1="0" y1="-390" x2="680" y2="-190" stroke="#dc2626" stroke-width="7"/>
    <line x1="0" y1="-330" x2="680" y2="-130" stroke="#ffffff" stroke-width="7"/>
    <line x1="0" y1="-270" x2="680" y2="-70" stroke="#2563eb" stroke-width="7"/>

    <g transform="translate(-240, -100)">
      <circle cx="0" cy="-60" r="110" fill="#fde047" stroke="#18181b" stroke-width="10"/>
      <circle cx="0" cy="-60" r="92" fill="none" stroke="#ca8a04" stroke-width="4" stroke-dasharray="10 8"/>
      <text x="0" y="-30" font-family="Arial, sans-serif" font-weight="900" font-size="75" fill="#854d0e" text-anchor="middle">$</text>
      <circle cx="-35" cy="-85" r="10" fill="#18181b"/>
      <path d="M20,-92 Q35,-80 50,-92" fill="none" stroke="#18181b" stroke-width="7" stroke-linecap="round"/>
      <path d="M-30,-40 Q0,-15 35,-40" fill="none" stroke="#18181b" stroke-width="7" stroke-linecap="round"/>

      <path d="M-80,-60 Q-150,-100 -160,-170" fill="none" stroke="#18181b" stroke-width="12" stroke-linecap="round"/>
      <ellipse cx="-160" cy="-185" rx="36" ry="46" fill="#ea580c" stroke="#18181b" stroke-width="8"/>
      <circle cx="-135" cy="-175" r="16" fill="#f97316" stroke="#18181b" stroke-width="6"/>
      <rect x="-185" y="-145" width="50" height="20" rx="6" fill="#ffffff" stroke="#18181b" stroke-width="5"/>

      <path d="M80,-60 Q130,-40 150,-10" fill="none" stroke="#18181b" stroke-width="12" stroke-linecap="round"/>
      <ellipse cx="165" cy="-10" rx="38" ry="44" fill="#ea580c" stroke="#18181b" stroke-width="8"/>
      <circle cx="140" cy="5" r="16" fill="#f97316" stroke="#18181b" stroke-width="6"/>
      <rect x="180" y="-30" width="20" height="40" rx="6" fill="#ffffff" stroke="#18181b" stroke-width="5"/>

      <line x1="-30" y1="50" x2="-45" y2="130" stroke="#18181b" stroke-width="12" stroke-linecap="round"/>
      <line x1="30" y1="50" x2="45" y2="130" stroke="#18181b" stroke-width="12" stroke-linecap="round"/>
      <polygon points="-55,130 -35,130 -30,150 -70,150" fill="#dc2626" stroke="#18181b" stroke-width="5"/>
      <polygon points="35,130 55,130 70,150 30,150" fill="#dc2626" stroke="#18181b" stroke-width="5"/>
    </g>

    <g transform="translate(0, -140)">
      <circle cx="0" cy="-80" r="30" fill="#fffdf5" stroke="#18181b" stroke-width="6"/>
      <circle cx="-10" cy="-82" r="4" fill="#18181b"/>
      <circle cx="10" cy="-82" r="4" fill="#18181b"/>
      <ellipse cx="0" cy="-68" rx="7" ry="4" fill="#18181b"/>
      <rect x="-18" y="-50" width="36" height="60" rx="8" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
      <line x1="-8" y1="-50" x2="-8" y2="10" stroke="#18181b" stroke-width="5"/>
      <line x1="8" y1="-50" x2="8" y2="10" stroke="#18181b" stroke-width="5"/>
      <path d="M-15,-30 Q-50,-70 -70,-110" fill="none" stroke="#18181b" stroke-width="8" stroke-linecap="round"/>
      <line x1="-10" y1="10" x2="-15" y2="70" stroke="#18181b" stroke-width="8"/>
      <line x1="10" y1="10" x2="15" y2="70" stroke="#18181b" stroke-width="8"/>
    </g>

    <g transform="translate(260, -70)">
      <polygon points="35,-160 40,-145 55,-145 42,-135 48,-120 35,-130 22,-120 28,-135 15,-145 30,-145" fill="#eab308"/>
      <polygon points="-40,-170 -35,-155 -20,-155 -32,-145 -27,-130 -40,-140 -53,-130 -48,-145 -60,-155 -45,-155" fill="#eab308"/>

      <circle cx="0" cy="-60" r="85" fill="#f8fafc" stroke="#18181b" stroke-width="8"/>
      <path d="M-40,-50 L-15,-65 L10,-60 L35,-45" fill="none" stroke="#0284c7" stroke-width="12" stroke-linecap="round"/>
      <path d="M40,-50 L15,-35 L-10,-40 L-35,-55" fill="none" stroke="#f97316" stroke-width="12" stroke-linecap="round"/>
      <ellipse cx="0" cy="-52" rx="14" ry="10" fill="#18181b"/>

      <circle cx="-25" cy="-90" r="6" fill="#64748b"/>
      <circle cx="25" cy="-90" r="6" fill="#64748b"/>
      <path d="M-20,-25 Q0,-40 20,-25" fill="none" stroke="#18181b" stroke-width="6" stroke-linecap="round"/>
      <ellipse cx="55" cy="-80" rx="6" ry="12" fill="#38bdf8"/>

      <path d="M-20,25 Q-40,60 -25,90" fill="none" stroke="#18181b" stroke-width="10" stroke-linecap="round"/>
      <path d="M20,25 Q40,60 15,90" fill="none" stroke="#18181b" stroke-width="10" stroke-linecap="round"/>
    </g>

    <line x1="-680" y1="-40" x2="0" y2="160" stroke="#dc2626" stroke-width="8"/>
    <line x1="0" y1="160" x2="680" y2="-40" stroke="#dc2626" stroke-width="8"/>
    <line x1="-680" y1="10" x2="0" y2="210" stroke="#ffffff" stroke-width="8"/>
    <line x1="0" y1="210" x2="680" y2="10" stroke="#ffffff" stroke-width="8"/>
  </g>

  <g transform="translate(180, 840)">
    <rect x="-55" y="-50" width="110" height="150" rx="20" fill="#0d9488" stroke="#18181b" stroke-width="9"/>
    <circle cx="0" cy="-120" r="65" fill="#fffdf5" stroke="#18181b" stroke-width="9"/>
    <circle cx="25" cy="-125" r="7" fill="#18181b"/>
    <path d="M15,-105 Q35,-85 45,-110 Z" fill="#18181b"/>
    <path d="M40,-40 Q100,-100 120,-160" fill="none" stroke="#18181b" stroke-width="10" stroke-linecap="round"/>
    <circle cx="120" cy="-160" r="14" fill="#fffdf5" stroke="#18181b" stroke-width="6"/>
  </g>

  <g transform="translate(960, 970)">
    <rect x="-350" y="-45" width="700" height="90" rx="18" fill="rgba(15, 23, 42, 0.92)" stroke="#f59e0b" stroke-width="4"/>
    <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="38" fill="#ffffff" text-anchor="middle" letter-spacing="2">
      ${escapeXml(badgeText.toUpperCase())}
    </text>
  </g>
</svg>`;
  }

  // 3. Opposite Cliffs Joined by Bridge with Coin in Center (Money as Middleman)
  renderCliffBridgeMiddlemanScene(scene = {}) {
    const badgeText = scene.onScreenText || '1. THE MIDDLEMAN';
    const escapeXml = (unsafe) => String(unsafe || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#faf8f5"/>
  <circle cx="960" cy="380" r="280" fill="#fef08a" opacity="0.4"/>

  <g transform="translate(0, 0)">
    <path d="M0,380 L380,380 Q430,520 370,680 Q420,840 340,1080 L0,1080 Z" fill="#78350f" stroke="#18181b" stroke-width="9"/>
    <path d="M0,380 L380,380 Q420,400 370,420 L0,420 Z" fill="#15803d" stroke="#18181b" stroke-width="7"/>
    <line x1="180" y1="460" x2="240" y2="580" stroke="#451a03" stroke-width="5"/>
    <line x1="120" y1="620" x2="220" y2="760" stroke="#451a03" stroke-width="5"/>
    <line x1="220" y1="780" x2="160" y2="920" stroke="#451a03" stroke-width="5"/>
  </g>

  <g transform="translate(1920, 0)">
    <path d="M0,380 L-380,380 Q-430,520 -370,680 Q-420,840 -340,1080 L0,1080 Z" fill="#78350f" stroke="#18181b" stroke-width="9"/>
    <path d="M0,380 L-380,380 Q-420,400 -370,420 L0,420 Z" fill="#15803d" stroke="#18181b" stroke-width="7"/>
    <line x1="-180" y1="460" x2="-240" y2="580" stroke="#451a03" stroke-width="5"/>
    <line x1="-120" y1="620" x2="-220" y2="760" stroke="#451a03" stroke-width="5"/>
    <line x1="-220" y1="780" x2="-160" y2="920" stroke="#451a03" stroke-width="5"/>
  </g>

  <g transform="translate(0, 0)">
    <path d="M380,380 Q960,620 1540,380" fill="none" stroke="#b45309" stroke-width="12" stroke-linecap="round"/>
    <path d="M380,440 Q960,680 1540,440" fill="none" stroke="#78350f" stroke-width="10" stroke-linecap="round"/>

    <line x1="480" y1="400" x2="480" y2="455" stroke="#92400e" stroke-width="5"/>
    <line x1="580" y1="435" x2="580" y2="495" stroke="#92400e" stroke-width="5"/>
    <line x1="680" y1="475" x2="680" y2="535" stroke="#92400e" stroke-width="5"/>
    <line x1="780" y1="510" x2="780" y2="570" stroke="#92400e" stroke-width="5"/>
    <line x1="1140" y1="510" x2="1140" y2="570" stroke="#92400e" stroke-width="5"/>
    <line x1="1240" y1="475" x2="1240" y2="535" stroke="#92400e" stroke-width="5"/>
    <line x1="1340" y1="435" x2="1340" y2="495" stroke="#92400e" stroke-width="5"/>
    <line x1="1440" y1="400" x2="1440" y2="455" stroke="#92400e" stroke-width="5"/>
  </g>

  <g transform="translate(300, 380)">
    <line x1="-15" y1="0" x2="-25" y2="120" stroke="#18181b" stroke-width="10" stroke-linecap="round"/>
    <line x1="15" y1="0" x2="25" y2="120" stroke="#18181b" stroke-width="10" stroke-linecap="round"/>
    <line x1="0" y1="-90" x2="0" y2="0" stroke="#18181b" stroke-width="11" stroke-linecap="round"/>
    <circle cx="0" cy="-140" r="48" fill="#fffdf5" stroke="#18181b" stroke-width="8"/>
    <circle cx="15" cy="-145" r="5" fill="#18181b"/>
    <path d="M10,-125 Q20,-115 30,-128" fill="none" stroke="#18181b" stroke-width="4" stroke-linecap="round"/>
    <path d="M10,-70 Q60,-90 100,-70" fill="none" stroke="#18181b" stroke-width="8" stroke-linecap="round"/>
    <path d="M-40,-50 Q-80,-20 -60,20 Q-30,40 -20,10 Z" fill="#eab308" stroke="#18181b" stroke-width="6"/>
  </g>

  <g transform="translate(1620, 380)">
    <line x1="-15" y1="0" x2="-25" y2="120" stroke="#18181b" stroke-width="10" stroke-linecap="round"/>
    <line x1="15" y1="0" x2="25" y2="120" stroke="#18181b" stroke-width="10" stroke-linecap="round"/>
    <line x1="0" y1="-90" x2="0" y2="0" stroke="#18181b" stroke-width="11" stroke-linecap="round"/>
    <circle cx="0" cy="-140" r="48" fill="#fffdf5" stroke="#18181b" stroke-width="8"/>
    <circle cx="-15" cy="-145" r="5" fill="#18181b"/>
    <path d="M-10,-125 Q-20,-115 -30,-128" fill="none" stroke="#18181b" stroke-width="4" stroke-linecap="round"/>
    <path d="M-10,-70 Q-60,-90 -100,-70" fill="none" stroke="#18181b" stroke-width="8" stroke-linecap="round"/>
    <ellipse cx="60" cy="-20" rx="20" ry="10" fill="#92400e" stroke="#18181b" stroke-width="5"/>
  </g>

  <g transform="translate(960, 580)">
    <circle cx="0" cy="0" r="130" fill="#fef08a" opacity="0.6"/>
    <circle cx="0" cy="0" r="100" fill="#fde047" stroke="#18181b" stroke-width="9"/>
    <circle cx="0" cy="0" r="82" fill="none" stroke="#ca8a04" stroke-width="4" stroke-dasharray="8 6"/>
    <text x="0" y="26" font-family="Arial, sans-serif" font-weight="900" font-size="78" fill="#854d0e" text-anchor="middle">$</text>
    <path d="M-130,0 L-220,0 M-190,-20 L-220,0 L-190,20" fill="none" stroke="#ea580c" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M130,0 L220,0 M190,-20 L220,0 L190,20" fill="none" stroke="#ea580c" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
  </g>

  <g transform="translate(960, 240)">
    <text x="0" y="40" font-family="Arial, sans-serif" font-size="100" font-weight="900" fill="#cbd5e1" text-anchor="middle">?</text>
    <line x1="-50" y1="-30" x2="50" y2="50" stroke="#ef4444" stroke-width="9" stroke-linecap="round"/>
    <line x1="50" y1="-30" x2="-50" y2="50" stroke="#ef4444" stroke-width="9" stroke-linecap="round"/>
  </g>

  <g transform="translate(960, 970)">
    <rect x="-350" y="-45" width="700" height="90" rx="18" fill="rgba(15, 23, 42, 0.92)" stroke="#f59e0b" stroke-width="4"/>
    <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="38" fill="#ffffff" text-anchor="middle" letter-spacing="2">
      ${escapeXml(badgeText.toUpperCase())}
    </text>
  </g>
</svg>`;
  }

  // 4. Glass Jar Store of Value
  renderJarStoreOfValueScene(scene = {}) {
    const badgeText = scene.onScreenText || '2. THE MEMORY / STORE OF VALUE';
    const escapeXml = (unsafe) => String(unsafe || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fdfbf7"/>
  <rect y="720" width="1920" height="360" fill="#f5ebe0"/>
  <rect y="700" width="1920" height="30" fill="#78350f" stroke="#18181b" stroke-width="6"/>

  <g transform="translate(1450, 480)">
    <rect x="-240" y="0" width="480" height="20" fill="#92400e" stroke="#18181b" stroke-width="5"/>
    <rect x="-180" y="-120" width="90" height="120" rx="18" fill="#e0f2fe" opacity="0.8" stroke="#18181b" stroke-width="6"/>
    <ellipse cx="-135" cy="-60" rx="24" ry="24" fill="#fde047" stroke="#ca8a04" stroke-width="3"/>
    <rect x="-50" y="-120" width="90" height="120" rx="18" fill="#e0f2fe" opacity="0.8" stroke="#18181b" stroke-width="6"/>
    <ellipse cx="-5" cy="-60" rx="24" ry="24" fill="#fde047" stroke="#ca8a04" stroke-width="3"/>
    <rect x="80" y="-120" width="90" height="120" rx="18" fill="#e0f2fe" opacity="0.8" stroke="#18181b" stroke-width="6"/>
    <ellipse cx="125" cy="-60" rx="24" ry="24" fill="#fde047" stroke="#ca8a04" stroke-width="3"/>
  </g>

  <g transform="translate(680, 520)">
    <rect x="100" y="-160" width="220" height="280" rx="36" fill="#f0f9ff" stroke="#18181b" stroke-width="10"/>
    <rect x="135" y="-200" width="150" height="40" rx="10" fill="#d97706" stroke="#18181b" stroke-width="7"/>
    <circle cx="210" cy="50" r="45" fill="#ffffff" stroke="#18181b" stroke-width="6"/>
    <line x1="210" y1="50" x2="210" y2="25" stroke="#18181b" stroke-width="5" stroke-linecap="round"/>
    <line x1="210" y1="50" x2="230" y2="50" stroke="#18181b" stroke-width="5" stroke-linecap="round"/>

    <g transform="translate(210, -60)">
      <circle cx="0" cy="0" r="48" fill="#fef08a" stroke="#ca8a04" stroke-width="5"/>
      <path d="M0,-65 L0,-50 M0,65 L0,50 M-65,0 L-50,0 M65,0 L50,0 M-45,-45 L-35,-35 M45,45 L35,35 M-45,45 L-35,35 M45,-45 L35,-35" stroke="#ea580c" stroke-width="5" stroke-linecap="round"/>
      <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="38" fill="#b45309" text-anchor="middle">$</text>
    </g>

    <g transform="translate(-160, 0)">
      <line x1="-30" y1="90" x2="-45" y2="270" stroke="#18181b" stroke-width="14" stroke-linecap="round"/>
      <line x1="20" y1="90" x2="35" y2="270" stroke="#18181b" stroke-width="14" stroke-linecap="round"/>
      <rect x="-60" y="-120" width="120" height="210" rx="20" fill="#0d9488" stroke="#18181b" stroke-width="10"/>
      <circle cx="0" cy="-210" r="85" fill="#fffdf5" stroke="#18181b" stroke-width="10"/>
      <circle cx="25" cy="-215" r="9" fill="#18181b"/>
      <path d="M15,-180 Q35,-160 50,-182" fill="none" stroke="#18181b" stroke-width="7" stroke-linecap="round"/>
      <path d="M40,-50 Q160,-80 230,-120" fill="none" stroke="#18181b" stroke-width="11" stroke-linecap="round"/>
    </g>
  </g>

  <g transform="translate(960, 970)">
    <rect x="-380" y="-45" width="760" height="90" rx="20" fill="rgba(15, 23, 42, 0.92)" stroke="#f59e0b" stroke-width="4"/>
    <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="36" fill="#ffffff" text-anchor="middle" letter-spacing="2">
      ${escapeXml(badgeText.toUpperCase())}
    </text>
  </g>
</svg>`;
  }

  // 5. Song Dynasty Ancient China Paper Money Receipt
  renderAncientChinaMarketReceiptScene(scene = {}) {
    const badgeText = scene.onScreenText || 'SONG DYNASTY, CHINA';
    const escapeXml = (unsafe) => String(unsafe || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#fdfbf7"/>
  <rect y="580" width="1920" height="500" fill="#f5ebe0"/>

  <g transform="translate(960, 160)">
    <path d="M-650,180 Q-400,100 0,90 Q400,100 650,180 Q450,120 0,110 Q-450,120 -650,180 Z" fill="#b91c1c" stroke="#18181b" stroke-width="9"/>
    <path d="M-520,240 Q-300,180 0,170 Q300,180 520,240 L480,260 L-480,260 Z" fill="#991b1b" stroke="#18181b" stroke-width="7"/>
    <line x1="-420" y1="260" x2="-420" y2="580" stroke="#78350f" stroke-width="20" stroke-linecap="round"/>
    <line x1="420" y1="260" x2="420" y2="580" stroke="#78350f" stroke-width="20" stroke-linecap="round"/>
    <ellipse cx="-320" cy="290" rx="35" ry="45" fill="#dc2626" stroke="#18181b" stroke-width="5"/>
    <ellipse cx="320" cy="290" rx="35" ry="45" fill="#dc2626" stroke="#18181b" stroke-width="5"/>
  </g>

  <g transform="translate(960, 680)">
    <rect x="-420" y="-120" width="840" height="180" rx="14" fill="#b45309" stroke="#18181b" stroke-width="8"/>
    <rect x="-400" y="-100" width="800" height="30" fill="#d97706"/>

    <g transform="translate(-220, -180)">
      <path d="M-40,40 Q0,-80 40,40" fill="none" stroke="#78350f" stroke-width="8"/>
      <circle cx="-35" cy="15" r="28" fill="#ca8a04" stroke="#18181b" stroke-width="5"/>
      <rect x="-43" y="7" width="16" height="16" fill="#fdfbf7" stroke="#18181b" stroke-width="4"/>
      <circle cx="0" cy="-25" r="28" fill="#ca8a04" stroke="#18181b" stroke-width="5"/>
      <rect x="-8" y="-33" width="16" height="16" fill="#fdfbf7" stroke="#18181b" stroke-width="4"/>
      <circle cx="35" cy="15" r="28" fill="#ca8a04" stroke="#18181b" stroke-width="5"/>
      <rect x="27" y="7" width="16" height="16" fill="#fdfbf7" stroke="#18181b" stroke-width="4"/>
      <text x="0" y="80" font-family="Arial, sans-serif" font-weight="900" font-size="22" fill="#78350f" text-anchor="middle">HEAVY COIN STRINGS</text>
    </g>

    <g transform="translate(220, -180)">
      <rect x="-65" y="-90" width="130" height="190" rx="8" fill="#fef08a" stroke="#18181b" stroke-width="6"/>
      <rect x="-55" y="-80" width="110" height="170" rx="4" fill="none" stroke="#ca8a04" stroke-width="3" stroke-dasharray="6 4"/>
      <rect x="-25" y="-50" width="50" height="50" rx="4" fill="#ef4444" opacity="0.8"/>
      <line x1="-35" y1="25" x2="35" y2="25" stroke="#78350f" stroke-width="4"/>
      <line x1="-35" y1="45" x2="20" y2="45" stroke="#78350f" stroke-width="4"/>
      <line x1="-35" y1="65" x2="30" y2="65" stroke="#78350f" stroke-width="4"/>
      <text x="0" y="130" font-family="Arial, sans-serif" font-weight="900" font-size="22" fill="#92400e" text-anchor="middle">PAPER RECEIPT</text>
    </g>

    <path d="M-60,-170 Q0,-210 60,-170" fill="none" stroke="#ea580c" stroke-width="8" stroke-linecap="round"/>
    <polygon points="65,-180 80,-165 60,-155" fill="#ea580c"/>
  </g>

  <g transform="translate(340, 560)">
    <path d="M-35,60 L-25,-70 L25,-70 L35,60 Z" fill="#0369a1" stroke="#18181b" stroke-width="8"/>
    <circle cx="0" cy="-125" r="50" fill="#fffdf5" stroke="#18181b" stroke-width="8"/>
    <circle cx="15" cy="-130" r="5" fill="#18181b"/>
    <path d="M10,-110 Q20,-100 30,-112" fill="none" stroke="#18181b" stroke-width="4" stroke-linecap="round"/>
    <path d="M20,-50 Q80,-60 140,-80" fill="none" stroke="#18181b" stroke-width="8" stroke-linecap="round"/>
  </g>

  <g transform="translate(1580, 560)">
    <path d="M-35,60 L-25,-70 L25,-70 L35,60 Z" fill="#0d9488" stroke="#18181b" stroke-width="8"/>
    <circle cx="0" cy="-125" r="50" fill="#fffdf5" stroke="#18181b" stroke-width="8"/>
    <circle cx="-15" cy="-130" r="5" fill="#18181b"/>
    <path d="M-10,-110 Q-20,-100 -30,-112" fill="none" stroke="#18181b" stroke-width="4" stroke-linecap="round"/>
    <path d="M-20,-50 Q-80,-60 -140,-80" fill="none" stroke="#18181b" stroke-width="8" stroke-linecap="round"/>
  </g>

  <g transform="translate(960, 970)">
    <rect x="-380" y="-45" width="760" height="90" rx="20" fill="rgba(15, 23, 42, 0.92)" stroke="#f59e0b" stroke-width="4"/>
    <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="36" fill="#ffffff" text-anchor="middle" letter-spacing="2">
      ${escapeXml(badgeText.toUpperCase())}
    </text>
  </g>
</svg>`;
  }

  // 6. Classroom Chalkboard Diagram (Taxes / Social Agreement)
  renderChalkboardDiagramScene(scene = {}) {
    const badgeText = scene.onScreenText || 'THE THIRD REASON: TAXES';
    const escapeXml = (unsafe) => String(unsafe || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#faf8f5"/>

  <g transform="translate(960, 480)">
    <rect x="-820" y="-380" width="1640" height="760" rx="16" fill="#78350f" stroke="#18181b" stroke-width="12"/>
    <rect x="-780" y="-340" width="1560" height="680" rx="10" fill="#1b4332" stroke="#2d6a4f" stroke-width="6"/>
    <rect x="-790" y="340" width="1580" height="30" fill="#92400e" stroke="#18181b" stroke-width="6"/>
    <rect x="-120" y="345" width="40" height="12" rx="3" fill="#ffffff"/>
    <rect x="-60" y="345" width="40" height="12" rx="3" fill="#fde047"/>
    <rect x="0" y="345" width="40" height="12" rx="3" fill="#38bdf8"/>

    <g transform="translate(-400, 0)">
      <circle cx="0" cy="0" r="140" fill="none" stroke="#fde047" stroke-width="7" stroke-dasharray="14 10"/>
      <rect x="-65" y="-80" width="130" height="160" rx="6" fill="#ffffff" opacity="0.9" stroke="#ffffff" stroke-width="3"/>
      <polygon points="-40,-50 -20,-30 0,-50 20,-30 40,-50 30,-15 -30,-15" fill="#ea580c"/>
      <line x1="-40" y1="10" x2="40" y2="10" stroke="#18181b" stroke-width="5"/>
      <line x1="-40" y1="35" x2="20" y2="35" stroke="#18181b" stroke-width="5"/>
      <text x="0" y="190" font-family="'Courier New', monospace" font-size="28" font-weight="900" fill="#fde047" text-anchor="middle">OFFICIAL TAX</text>
    </g>

    <g transform="translate(0, 0)">
      <path d="M-220,0 L180,0" fill="none" stroke="#ffffff" stroke-width="8" stroke-dasharray="12 8"/>
      <polygon points="180,-25 230,0 180,25" fill="#ffffff"/>
      <text x="0" y="-40" font-family="'Courier New', monospace" font-size="32" font-weight="900" fill="#38bdf8" text-anchor="middle">EVERYONE MUST PAY</text>
    </g>

    <g transform="translate(420, 0)">
      <rect x="-140" y="-80" width="280" height="160" rx="12" fill="#166534" stroke="#4ade80" stroke-width="6"/>
      <circle cx="0" cy="0" r="45" fill="none" stroke="#86efac" stroke-width="4"/>
      <text x="0" y="18" font-family="Arial, sans-serif" font-weight="900" font-size="54" fill="#ffffff" text-anchor="middle">$ / â‚¹</text>
      <text x="0" y="190" font-family="'Courier New', monospace" font-size="28" font-weight="900" fill="#86efac" text-anchor="middle">UNIVERSAL DEMAND</text>
    </g>
  </g>

  <g transform="translate(240, 780)">
    <line x1="-20" y1="0" x2="-35" y2="180" stroke="#18181b" stroke-width="12" stroke-linecap="round"/>
    <line x1="20" y1="0" x2="35" y2="180" stroke="#18181b" stroke-width="12" stroke-linecap="round"/>
    <line x1="0" y1="-140" x2="0" y2="0" stroke="#18181b" stroke-width="14" stroke-linecap="round"/>
    <circle cx="0" cy="-210" r="70" fill="#fffdf5" stroke="#18181b" stroke-width="9"/>
    <circle cx="-25" cy="-215" r="20" fill="none" stroke="#18181b" stroke-width="6"/>
    <circle cx="25" cy="-215" r="20" fill="none" stroke="#18181b" stroke-width="6"/>
    <line x1="-5" y1="-215" x2="5" y2="-215" stroke="#18181b" stroke-width="6"/>
    <path d="M-15,-175 Q0,-160 15,-175" fill="none" stroke="#18181b" stroke-width="5" stroke-linecap="round"/>
    <line x1="20" y1="-90" x2="160" y2="-220" stroke="#b45309" stroke-width="8" stroke-linecap="round"/>
  </g>

  <g transform="translate(960, 970)">
    <rect x="-380" y="-45" width="760" height="90" rx="20" fill="rgba(15, 23, 42, 0.92)" stroke="#f59e0b" stroke-width="4"/>
    <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="36" fill="#ffffff" text-anchor="middle" letter-spacing="2">
      ${escapeXml(badgeText.toUpperCase())}
    </text>
  </g>
</svg>`;
  }

  // 7. Snowball Rolling Down Hill (Network Effect)
  renderSnowballHillScene(scene = {}) {
    const badgeText = scene.onScreenText || 'NETWORK EFFECT';
    const escapeXml = (unsafe) => String(unsafe || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <linearGradient id="snow_sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#bae6fd"/><stop offset="100%" stop-color="#e0f2fe"/>
  </linearGradient>
  <rect width="1920" height="1080" fill="url(#snow_sky)"/>

  <path d="M0,260 Q600,420 1200,680 L1920,820 L1920,1080 L0,1080 Z" fill="#f8fafc" stroke="#18181b" stroke-width="8"/>

  <g transform="translate(1620, 720)">
    <rect x="-120" y="-80" width="100" height="80" fill="#b45309" stroke="#18181b" stroke-width="6"/>
    <polygon points="-135,-80 -15,-80 -35,-120 -115,-120" fill="#ea580c" stroke="#18181b" stroke-width="5"/>
    <rect x="20" y="-80" width="100" height="80" fill="#0d9488" stroke="#18181b" stroke-width="6"/>
    <polygon points="5,-80 125,-80 105,-120 25,-120" fill="#f59e0b" stroke="#18181b" stroke-width="5"/>
  </g>

  <path d="M220,330 Q600,450 960,610" fill="none" stroke="#cbd5e1" stroke-width="24" stroke-linecap="round"/>
  <circle cx="220" cy="310" r="30" fill="#ffffff" stroke="#18181b" stroke-width="6"/>

  <g transform="translate(960, 580)">
    <circle cx="0" cy="0" r="110" fill="#ffffff" stroke="#18181b" stroke-width="9"/>
    <path d="M-50,-20 Q-20,-50 20,-30 Q60,-10 30,30" fill="none" stroke="#94a3b8" stroke-width="5" stroke-linecap="round"/>
    <path d="M-130,-40 Q-160,0 -130,40" fill="none" stroke="#38bdf8" stroke-width="6" stroke-linecap="round"/>
    <path d="M-150,-20 Q-170,0 -150,20" fill="none" stroke="#38bdf8" stroke-width="5" stroke-linecap="round"/>
  </g>

  <g transform="translate(380, 580)">
    <line x1="-20" y1="0" x2="-35" y2="180" stroke="#18181b" stroke-width="12" stroke-linecap="round"/>
    <line x1="20" y1="0" x2="35" y2="180" stroke="#18181b" stroke-width="12" stroke-linecap="round"/>
    <rect x="-50" y="-120" width="100" height="150" rx="16" fill="#0d9488" stroke="#18181b" stroke-width="9"/>
    <rect x="-55" y="-135" width="110" height="30" rx="8" fill="#0284c7" stroke="#18181b" stroke-width="6"/>
    <circle cx="0" cy="-205" r="70" fill="#fffdf5" stroke="#18181b" stroke-width="9"/>
    <circle cx="25" cy="-210" r="8" fill="#18181b"/>
    <path d="M15,-180 Q30,-165 45,-180" fill="none" stroke="#18181b" stroke-width="5" stroke-linecap="round"/>
  </g>

  <g transform="translate(960, 970)">
    <rect x="-380" y="-45" width="760" height="90" rx="20" fill="rgba(15, 23, 42, 0.92)" stroke="#f59e0b" stroke-width="4"/>
    <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="36" fill="#ffffff" text-anchor="middle" letter-spacing="2">
      ${escapeXml(badgeText.toUpperCase())}
    </text>
  </g>
</svg>`;
  }

  // 8. Stepping Stones Across Stream
  renderSteppingStonesStreamScene(scene = {}) {
    const badgeText = scene.onScreenText || 'ONE STEP AT A TIME';
    const escapeXml = (unsafe) => String(unsafe || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#faf8f5"/>
  <path d="M0,320 Q480,450 960,400 T1920,340 L1920,780 Q1440,700 960,760 T0,720 Z" fill="#bae6fd" stroke="#0284c7" stroke-width="8"/>

  <!-- Three Stepping Stones -->
  <g transform="translate(580, 560)">
    <ellipse cx="0" cy="0" rx="100" ry="60" fill="#fde047" stroke="#18181b" stroke-width="8"/>
    <text x="0" y="16" font-family="Arial, sans-serif" font-size="44" font-weight="900" fill="#854d0e" text-anchor="middle">1</text>
  </g>
  <g transform="translate(960, 580)">
    <ellipse cx="0" cy="0" rx="100" ry="60" fill="#e2e8f0" stroke="#18181b" stroke-width="8"/>
    <text x="0" y="16" font-family="Arial, sans-serif" font-size="44" font-weight="900" fill="#475569" text-anchor="middle">2</text>
  </g>
  <g transform="translate(1340, 560)">
    <ellipse cx="0" cy="0" rx="100" ry="60" fill="#e2e8f0" stroke="#18181b" stroke-width="8"/>
    <text x="0" y="16" font-family="Arial, sans-serif" font-size="44" font-weight="900" fill="#475569" text-anchor="middle">3</text>
  </g>

  <!-- Protagonist stepping across -->
  <g transform="translate(580, 380)">
    <line x1="-15" y1="0" x2="-25" y2="140" stroke="#18181b" stroke-width="12" stroke-linecap="round"/>
    <line x1="15" y1="0" x2="45" y2="120" stroke="#18181b" stroke-width="12" stroke-linecap="round"/>
    <rect x="-45" y="-120" width="90" height="150" rx="16" fill="#0d9488" stroke="#18181b" stroke-width="9"/>
    <circle cx="0" cy="-190" r="65" fill="#fffdf5" stroke="#18181b" stroke-width="9"/>
    <circle cx="20" cy="-195" r="7" fill="#18181b"/>
    <path d="M10,-170 Q25,-155 40,-170" fill="none" stroke="#18181b" stroke-width="5" stroke-linecap="round"/>
    <path d="M30,-50 Q70,-70 110,-50" fill="none" stroke="#18181b" stroke-width="8" stroke-linecap="round"/>
  </g>

  <g transform="translate(960, 970)">
    <rect x="-380" y="-45" width="760" height="90" rx="20" fill="rgba(15, 23, 42, 0.92)" stroke="#f59e0b" stroke-width="4"/>
    <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="36" fill="#ffffff" text-anchor="middle" letter-spacing="2">
      ${escapeXml(badgeText.toUpperCase())}
    </text>
  </g>
</svg>`;
  }

  // 9. Three Circles in a Row with Stopwatch
  renderThreeCirclesStopwatchScene(scene = {}) {
    const badgeText = scene.onScreenText || 'THREE THINGS AT ONCE';
    const escapeXml = (unsafe) => String(unsafe || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#faf8f5"/>

  <!-- Stopwatch icon above -->
  <g transform="translate(960, 240)">
    <circle cx="0" cy="0" r="75" fill="#fef08a" stroke="#18181b" stroke-width="8"/>
    <rect x="-15" y="-105" width="30" height="30" rx="4" fill="#ea580c" stroke="#18181b" stroke-width="5"/>
    <line x1="0" y1="0" x2="0" y2="-45" stroke="#18181b" stroke-width="7" stroke-linecap="round"/>
    <line x1="0" y1="0" x2="35" y2="0" stroke="#ea580c" stroke-width="6" stroke-linecap="round"/>
    <circle cx="0" cy="0" r="8" fill="#18181b"/>
  </g>

  <!-- 3 Circles Connected by Arrows -->
  <g transform="translate(960, 560)">
    <!-- Circle 1: Trade -->
    <g transform="translate(-460, 0)">
      <circle cx="0" cy="0" r="140" fill="#ffffff" stroke="#0d9488" stroke-width="8"/>
      <text x="0" y="-15" font-family="Arial, sans-serif" font-size="34" font-weight="900" fill="#0f766e" text-anchor="middle">1. TRADE</text>
      <text x="0" y="35" font-family="Arial, sans-serif" font-size="24" fill="#64748b" text-anchor="middle">Medium of Exchange</text>
    </g>
    <!-- Arrow 1 -> 2 -->
    <path d="M-290,0 L-180,0" fill="none" stroke="#18181b" stroke-width="7" stroke-dasharray="8 6"/>
    <polygon points="-180,-15 -150,0 -180,15" fill="#18181b"/>

    <!-- Circle 2: Store -->
    <g transform="translate(0, 0)">
      <circle cx="0" cy="0" r="140" fill="#ffffff" stroke="#ea580c" stroke-width="8"/>
      <text x="0" y="-15" font-family="Arial, sans-serif" font-size="34" font-weight="900" fill="#c2410c" text-anchor="middle">2. STORE</text>
      <text x="0" y="35" font-family="Arial, sans-serif" font-size="24" fill="#64748b" text-anchor="middle">Store of Value</text>
    </g>
    <!-- Arrow 2 -> 3 -->
    <path d="M170,0 L280,0" fill="none" stroke="#18181b" stroke-width="7" stroke-dasharray="8 6"/>
    <polygon points="280,-15 310,0 280,15" fill="#18181b"/>

    <!-- Circle 3: Measure -->
    <g transform="translate(460, 0)">
      <circle cx="0" cy="0" r="140" fill="#ffffff" stroke="#2563eb" stroke-width="8"/>
      <text x="0" y="-15" font-family="Arial, sans-serif" font-size="34" font-weight="900" fill="#1d4ed8" text-anchor="middle">3. MEASURE</text>
      <text x="0" y="35" font-family="Arial, sans-serif" font-size="24" fill="#64748b" text-anchor="middle">Unit of Account</text>
    </g>
  </g>

  <g transform="translate(960, 970)">
    <rect x="-380" y="-45" width="760" height="90" rx="20" fill="rgba(15, 23, 42, 0.92)" stroke="#f59e0b" stroke-width="4"/>
    <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="36" fill="#ffffff" text-anchor="middle" letter-spacing="2">
      ${escapeXml(badgeText.toUpperCase())}
    </text>
  </g>
</svg>`;
  }

  // 10. Perishable Fruit Decay Scene
  renderPerishableFruitDecayScene(scene = {}) {
    const badgeText = scene.onScreenText || 'SHRINKING WEALTH';
    const escapeXml = (unsafe) => String(unsafe || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#faf8f5"/>

  <g transform="translate(960, 520)">
    <!-- Stage 1: Big fresh fruit pile -->
    <g transform="translate(-500, 0)">
      <circle cx="-30" cy="40" r="50" fill="#ef4444" stroke="#18181b" stroke-width="6"/>
      <circle cx="30" cy="40" r="50" fill="#f97316" stroke="#18181b" stroke-width="6"/>
      <circle cx="0" cy="-20" r="50" fill="#eab308" stroke="#18181b" stroke-width="6"/>
      <text x="0" y="140" font-family="Arial, sans-serif" font-size="30" font-weight="bold" fill="#15803d" text-anchor="middle">DAY 1: FRESH</text>
    </g>

    <path d="M-300,0 L-200,0" stroke="#78350f" stroke-width="6" stroke-dasharray="8 6"/>

    <!-- Stage 2: Shrinking shriveled pile -->
    <g transform="translate(0, 0)">
      <circle cx="0" cy="20" r="42" fill="#ca8a04" stroke="#18181b" stroke-width="6"/>
      <text x="0" y="140" font-family="Arial, sans-serif" font-size="30" font-weight="bold" fill="#b45309" text-anchor="middle">WEEK 2: WILTING</text>
    </g>

    <path d="M200,0 L300,0" stroke="#78350f" stroke-width="6" stroke-dasharray="8 6"/>

    <!-- Stage 3: Rotten brown core -->
    <g transform="translate(500, 0)">
      <ellipse cx="0" cy="30" rx="25" ry="35" fill="#78350f" stroke="#18181b" stroke-width="6"/>
      <!-- Stink lines -->
      <path d="M-20,-20 Q-30,-40 -20,-60" fill="none" stroke="#84cc16" stroke-width="4"/>
      <path d="M20,-20 Q30,-40 20,-60" fill="none" stroke="#84cc16" stroke-width="4"/>
      <text x="0" y="140" font-family="Arial, sans-serif" font-size="30" font-weight="bold" fill="#dc2626" text-anchor="middle">MONTH 1: ZERO VALUE</text>
    </g>
  </g>

  <g transform="translate(960, 970)">
    <rect x="-380" y="-45" width="760" height="90" rx="20" fill="rgba(15, 23, 42, 0.92)" stroke="#f59e0b" stroke-width="4"/>
    <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="36" fill="#ffffff" text-anchor="middle" letter-spacing="2">
      ${escapeXml(badgeText.toUpperCase())}
    </text>
  </g>
</svg>`;
  }

  // 11. Drawer with Sleeping Banknote
  renderDrawerSleepingMoneyScene(scene = {}) {
    const badgeText = scene.onScreenText || 'MONEY DOES NOT ROT';
    const escapeXml = (unsafe) => String(unsafe || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#faf8f5"/>

  <!-- Wooden Desk Drawer -->
  <g transform="translate(960, 520)">
    <rect x="-480" y="-220" width="960" height="440" rx="22" fill="#78350f" stroke="#18181b" stroke-width="12"/>
    <rect x="-440" y="-180" width="880" height="360" rx="14" fill="#fef3c7" stroke="#b45309" stroke-width="6"/>

    <!-- Folded Banknote tucked in with peaceful sleeping face -->
    <g transform="translate(-160, 0)">
      <rect x="-140" y="-90" width="280" height="180" rx="14" fill="#86efac" stroke="#18181b" stroke-width="8"/>
      <!-- Sleeping face -->
      <path d="M-50,-20 Q-35,-10 -20,-20" fill="none" stroke="#18181b" stroke-width="6" stroke-linecap="round"/>
      <path d="M20,-20 Q35,-10 50,-20" fill="none" stroke="#18181b" stroke-width="6" stroke-linecap="round"/>
      <path d="M-15,20 Q0,35 15,20" fill="none" stroke="#18181b" stroke-width="5" stroke-linecap="round"/>
      <text x="80" y="-50" font-family="Arial, sans-serif" font-size="36" fill="#18181b">Zzz...</text>
    </g>

    <!-- Glass Smartphone on Right showing bank balance -->
    <g transform="translate(220, 0)">
      <rect x="-90" y="-140" width="180" height="280" rx="24" fill="#0f172a" stroke="#18181b" stroke-width="8"/>
      <rect x="-75" y="-120" width="150" height="240" rx="12" fill="#0284c7"/>
      <circle cx="0" cy="-30" r="35" fill="#38bdf8"/>
      <text x="0" y="-20" font-family="Arial, sans-serif" font-size="28" font-weight="900" fill="#ffffff" text-anchor="middle">$</text>
    </g>
  </g>

  <g transform="translate(960, 970)">
    <rect x="-380" y="-45" width="760" height="90" rx="20" fill="rgba(15, 23, 42, 0.92)" stroke="#f59e0b" stroke-width="4"/>
    <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="36" fill="#ffffff" text-anchor="middle" letter-spacing="2">
      ${escapeXml(badgeText.toUpperCase())}
    </text>
  </g>
</svg>`;
  }

  // 12. Open Palm Holding Note with Stick Figure Halo (Agreement is Money)
  renderOpenPalmNoteHaloScene(scene = {}) {
    const badgeText = scene.onScreenText || 'AGREEMENT IS THE MONEY';
    const escapeXml = (unsafe) => String(unsafe || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <rect width="1920" height="1080" fill="#faf8f5"/>

  <!-- Halo of Stick Figures in Circle -->
  <g transform="translate(960, 500)">
    <circle cx="0" cy="0" r="360" fill="none" stroke="#f59e0b" stroke-width="6" stroke-dasharray="14 10"/>
    <!-- Central Banknote floating in palm -->
    <rect x="-140" y="-80" width="280" height="160" rx="14" fill="#86efac" stroke="#18181b" stroke-width="8"/>
    <circle cx="0" cy="0" r="45" fill="none" stroke="#16a34a" stroke-width="5"/>
    <text x="0" y="18" font-family="Arial, sans-serif" font-weight="900" font-size="52" fill="#15803d" text-anchor="middle">$</text>

    <!-- Ring of tiny stick figures holding hands -->
    <g transform="translate(0, -360)"><circle cx="0" cy="0" r="22" fill="#fffdf5" stroke="#18181b" stroke-width="5"/></g>
    <g transform="translate(255, -255)"><circle cx="0" cy="0" r="22" fill="#fffdf5" stroke="#18181b" stroke-width="5"/></g>
    <g transform="translate(360, 0)"><circle cx="0" cy="0" r="22" fill="#fffdf5" stroke="#18181b" stroke-width="5"/></g>
    <g transform="translate(255, 255)"><circle cx="0" cy="0" r="22" fill="#fffdf5" stroke="#18181b" stroke-width="5"/></g>
    <g transform="translate(0, 360)"><circle cx="0" cy="0" r="22" fill="#fffdf5" stroke="#18181b" stroke-width="5"/></g>
    <g transform="translate(-255, 255)"><circle cx="0" cy="0" r="22" fill="#fffdf5" stroke="#18181b" stroke-width="5"/></g>
    <g transform="translate(-360, 0)"><circle cx="0" cy="0" r="22" fill="#fffdf5" stroke="#18181b" stroke-width="5"/></g>
    <g transform="translate(-255, -255)"><circle cx="0" cy="0" r="22" fill="#fffdf5" stroke="#18181b" stroke-width="5"/></g>
  </g>

  <g transform="translate(960, 970)">
    <rect x="-380" y="-45" width="760" height="90" rx="20" fill="rgba(15, 23, 42, 0.92)" stroke="#f59e0b" stroke-width="4"/>
    <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="36" fill="#ffffff" text-anchor="middle" letter-spacing="2">
      ${escapeXml(badgeText.toUpperCase())}
    </text>
  </g>
</svg>`;
  }

  /* ========================================================================= */
  /*  CASUALLY EXPLAINED HOST EXPLAINER SCENE (IMAGE 5 STYLE)                  */
  /* ========================================================================= */
  getExplainerGraphic(promptText, titleText) {
    const combined = `${promptText} ${titleText}`.toLowerCase();

    // 1. Currency / Coin / Cash / Money
    if (combined.includes('money') || combined.includes('coin') || combined.includes('currency') || combined.includes('cash') || combined.includes('banknote') || combined.includes('wealth')) {
      return `
        <circle cx="0" cy="0" r="140" fill="#fef08a" stroke="#18181b" stroke-width="9"/>
        <circle cx="0" cy="0" r="118" fill="none" stroke="#ca8a04" stroke-width="5" stroke-dasharray="10 8"/>
        <text x="0" y="32" font-family="Arial, sans-serif" font-size="96" font-weight="900" fill="#854d0e" text-anchor="middle">$</text>
        <polygon points="-120,-110 -110,-95 -95,-95 -107,-85 -102,-70 -115,-80 -128,-70 -123,-85 -135,-95 -120,-95" fill="#eab308"/>
        <polygon points="120,-120 130,-105 145,-105 133,-95 138,-80 125,-90 112,-80 117,-95 105,-105 120,-105" fill="#eab308"/>`;
    }

    // 2. Growth / Graph / Finance / Business
    if (combined.includes('growth') || combined.includes('chart') || combined.includes('graph') || combined.includes('sales') || combined.includes('profit')) {
      return `
        <circle cx="0" cy="0" r="140" fill="#f0fdf4" stroke="#16a34a" stroke-width="7"/>
        <line x1="-80" y1="60" x2="80" y2="60" stroke="#cbd5e1" stroke-width="4"/>
        <rect x="-65" y="10" width="28" height="50" rx="4" fill="#0d9488" stroke="#18181b" stroke-width="4"/>
        <rect x="-25" y="-20" width="28" height="80" rx="4" fill="#ea580c" stroke="#18181b" stroke-width="4"/>
        <rect x="15" y="-55" width="28" height="115" rx="4" fill="#16a34a" stroke="#18181b" stroke-width="4"/>
        <path d="M-60,30 L-10,-5 L35,-65" fill="none" stroke="#15803d" stroke-width="7" stroke-linecap="round"/>
        <polygon points="15,-65 38,-65 38,-42" fill="#15803d"/>`;
    }

    // 3. Tech / Computer / Code / Cloud
    if (combined.includes('code') || combined.includes('tech') || combined.includes('software') || combined.includes('server') || combined.includes('cloud')) {
      return `
        <circle cx="0" cy="0" r="140" fill="#eff6ff" stroke="#2563eb" stroke-width="7"/>
        <rect x="-80" y="-60" width="160" height="100" rx="10" fill="#1e293b" stroke="#0f172a" stroke-width="6"/>
        <rect x="-70" y="-50" width="140" height="80" rx="6" fill="#0f172a"/>
        <text x="-45" y="-10" font-family="'Courier New', monospace" font-size="34" font-weight="900" fill="#38bdf8">&lt;/&gt;</text>
        <line x1="-45" y1="12" x2="10" y2="12" stroke="#4ade80" stroke-width="4" stroke-linecap="round"/>
        <polygon points="-100,45 100,45 85,60 -85,60" fill="#94a3b8" stroke="#0f172a" stroke-width="5"/>`;
    }

    // 4. Default / Idea Lightbulb
    return `
      <circle cx="0" cy="0" r="140" fill="#fef9c3" stroke="#f59e0b" stroke-width="7"/>
      <circle cx="0" cy="-20" r="50" fill="#fef08a" stroke="#ca8a04" stroke-width="7"/>
      <path d="M-22,18 L22,18 L15,48 L-15,48 Z" fill="#94a3b8" stroke="#18181b" stroke-width="5"/>
      <line x1="-12" y1="58" x2="12" y2="58" stroke="#18181b" stroke-width="6" stroke-linecap="round"/>
      <line x1="0" y1="-85" x2="0" y2="-105" stroke="#ca8a04" stroke-width="6" stroke-linecap="round"/>
      <line x1="-55" y1="-60" x2="-70" y2="-75" stroke="#ca8a04" stroke-width="6" stroke-linecap="round"/>
      <line x1="55" y1="-60" x2="70" y2="-75" stroke="#ca8a04" stroke-width="6" stroke-linecap="round"/>`;
  }

  renderPureCasuallyExplainedHostScene(scene = {}, globalTitle = '') {
    const badgeText = (scene.onScreenText && scene.onScreenText !== 'none') ? scene.onScreenText : (globalTitle || '');
    const escapeXml = (unsafe) => String(unsafe || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="hostVignette" cx="50%" cy="45%" r="70%">
      <stop offset="55%" stop-color="#fdfbf7"/>
      <stop offset="100%" stop-color="#ebe5d8"/>
    </radialGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#hostVignette)"/>

  <!-- Centered Iconic Casually Explained Stick Figure Host (Matching User Screenshot 1!) -->
  <g transform="translate(960, 650)">
    <!-- Soft Floor Contact Shadow -->
    <ellipse cx="-5" cy="345" rx="160" ry="18" fill="rgba(24, 24, 27, 0.12)"/>

    <!-- Legs: Casual jaunty standing stance -->
    <line x1="-30" y1="0" x2="-65" y2="340" stroke="#18181b" stroke-width="15" stroke-linecap="round"/>
    <line x1="20" y1="0" x2="45" y2="340" stroke="#18181b" stroke-width="15" stroke-linecap="round"/>
    <ellipse cx="-75" cy="340" rx="22" ry="11" fill="#18181b"/>
    <ellipse cx="55" cy="340" rx="22" ry="11" fill="#18181b"/>

    <!-- Spine / Torso -->
    <line x1="0" y1="-260" x2="-5" y2="0" stroke="#18181b" stroke-width="17" stroke-linecap="round"/>

    <!-- Left Arm: Casual, resting loosely down by hip -->
    <path d="M-5,-210 Q-65,-120 -50,-25" fill="none" stroke="#18181b" stroke-width="14" stroke-linecap="round"/>
    <ellipse cx="-50" cy="-20" rx="14" ry="11" fill="#18181b"/>

    <!-- Right Arm: Pointing Upward With Raised Index Finger ☝️ -->
    <path d="M0,-210 Q85,-160 115,-85" fill="none" stroke="#18181b" stroke-width="14" stroke-linecap="round"/>
    <path d="M115,-85 Q130,-165 150,-235" fill="none" stroke="#18181b" stroke-width="14" stroke-linecap="round"/>
    <!-- Hand with raised index finger -->
    <circle cx="150" cy="-240" r="17" fill="#18181b"/>
    <line x1="150" y1="-240" x2="153" y2="-295" stroke="#18181b" stroke-width="13" stroke-linecap="round"/>
    <circle cx="138" cy="-235" r="8" fill="#18181b"/>
    <circle cx="162" cy="-235" r="8" fill="#18181b"/>

    <!-- Head: Natural organic oval, warm cream fill with hand-inked outline -->
    <ellipse cx="0" cy="-395" rx="142" ry="124" fill="#fffdf5" stroke="#18181b" stroke-width="14"/>

    <!-- Authentic Casually Explained Face -->
    <!-- Left Eyebrow: Inquisitive high raised arch -->
    <path d="M-85,-455 Q-55,-505 -15,-455" fill="none" stroke="#18181b" stroke-width="12" stroke-linecap="round"/>
    <!-- Right Eyebrow: Knowing downward tilt -->
    <path d="M25,-430 Q58,-450 92,-420" fill="none" stroke="#18181b" stroke-width="12" stroke-linecap="round"/>

    <!-- Eyes: Knowing dark dot on left, confident narrow squint on right -->
    <circle cx="-50" cy="-400" r="15" fill="#18181b"/>
    <ellipse cx="60" cy="-390" rx="16" ry="11" fill="#18181b"/>

    <!-- Trademark Wry Smirk: Grinning up with cheeky hook at right corner -->
    <path d="M-40,-330 Q10,-300 65,-325 Q78,-345 84,-358" fill="none" stroke="#18181b" stroke-width="10" stroke-linecap="round"/>
    <!-- Under-lip subtle contour -->
    <path d="M15,-295 Q35,-290 50,-298" fill="none" stroke="#18181b" stroke-width="5" stroke-linecap="round"/>
  </g>

  ${badgeText ? `
  <g transform="translate(960, 970)">
    <rect x="-380" y="-45" width="760" height="90" rx="20" fill="rgba(15, 23, 42, 0.92)" stroke="#f59e0b" stroke-width="4"/>
    <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="36" fill="#ffffff" text-anchor="middle" letter-spacing="2">
      ${escapeXml(badgeText.toUpperCase())}
    </text>
  </g>` : ''}
</svg>`;
  }

  renderGeneralExplainerScene(scene = {}, globalTitle = '') {
    const sceneNum = scene.sceneNumber || 1;
    const badgeText = (scene.onScreenText && scene.onScreenText !== 'none') ? scene.onScreenText : (globalTitle || `SCENE ${sceneNum}`);
    const conceptGraphic = this.getExplainerGraphic(scene.rawImagePrompt || '', globalTitle || '');
    const escapeXml = (unsafe) => String(unsafe || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    return `
<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="paperVignette" cx="50%" cy="50%" r="75%">
      <stop offset="60%" stop-color="#faf8f5"/>
      <stop offset="100%" stop-color="#eee9df"/>
    </radialGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#paperVignette)"/>

  <!-- Left Side: Floating Concept Doodle Graphic -->
  <g transform="translate(560, 480)">
    ${conceptGraphic}
  </g>

  <!-- Right Side: The Iconic Casually Explained Stick Figure Host (Image 5 style!) -->
  <g transform="translate(1360, 640)">
    <line x1="-30" y1="0" x2="-65" y2="340" stroke="#18181b" stroke-width="14" stroke-linecap="round"/>
    <line x1="20" y1="0" x2="45" y2="340" stroke="#18181b" stroke-width="14" stroke-linecap="round"/>
    <ellipse cx="-75" cy="340" rx="20" ry="10" fill="#18181b"/>
    <ellipse cx="55" cy="340" rx="20" ry="10" fill="#18181b"/>

    <line x1="0" y1="-260" x2="-5" y2="0" stroke="#18181b" stroke-width="16" stroke-linecap="round"/>

    <path d="M-5,-210 Q-60,-120 -50,-30" fill="none" stroke="#18181b" stroke-width="13" stroke-linecap="round"/>
    <ellipse cx="-50" cy="-25" rx="12" ry="10" fill="#18181b"/>

    <path d="M0,-210 Q80,-160 110,-90" fill="none" stroke="#18181b" stroke-width="13" stroke-linecap="round"/>
    <path d="M110,-90 Q125,-160 145,-230" fill="none" stroke="#18181b" stroke-width="13" stroke-linecap="round"/>
    <circle cx="145" cy="-235" r="16" fill="#18181b"/>
    <line x1="145" y1="-235" x2="148" y2="-285" stroke="#18181b" stroke-width="12" stroke-linecap="round"/>
    <circle cx="135" cy="-230" r="7" fill="#18181b"/>
    <circle cx="155" cy="-230" r="7" fill="#18181b"/>

    <circle cx="0" cy="-390" r="130" fill="#fffdf5" stroke="#18181b" stroke-width="13"/>

    <path d="M-80,-445 Q-55,-485 -25,-445" fill="none" stroke="#18181b" stroke-width="11" stroke-linecap="round"/>
    <path d="M25,-430 Q55,-445 85,-420" fill="none" stroke="#18181b" stroke-width="11" stroke-linecap="round"/>
    <circle cx="-50" cy="-400" r="14" fill="#18181b"/>
    <ellipse cx="55" cy="-390" rx="15" ry="11" fill="#18181b"/>
    <path d="M-40,-335 Q5,-305 60,-330 Q70,-345 75,-355" fill="none" stroke="#18181b" stroke-width="9" stroke-linecap="round"/>
  </g>

  ${badgeText ? `
  <g transform="translate(960, 970)">
    <rect x="-380" y="-45" width="760" height="90" rx="20" fill="rgba(15, 23, 42, 0.92)" stroke="#f59e0b" stroke-width="4"/>
    <text x="0" y="14" font-family="Arial, sans-serif" font-weight="900" font-size="36" fill="#ffffff" text-anchor="middle" letter-spacing="2">
      ${escapeXml(badgeText.toUpperCase())}
    </text>
  </g>` : ''}
</svg>`;
  }
}

module.exports = { DoodleSceneEngine };
