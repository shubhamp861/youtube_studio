const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Logger } = require('./logger');

const COMMON_STOP_WORDS = new Set([
  'the', 'and', 'with', 'from', 'medium', 'shot', 'stick', 'figure', 'figures',
  'simple', 'cloth', 'showing', 'background', 'foreground', 'scene', 'illustration',
  'diagram', 'about', 'this', 'that', 'into', 'onto', 'then', 'over', 'under',
  'near', 'holding', 'sitting', 'standing', 'small', 'tiny', 'large', 'face', 'faces',
  'look', 'looks', 'looking', 'view', 'close-up', 'close', 'wide', 'two', 'one',
  'three', 'more', 'some', 'also', 'their', 'there', 'they', 'them', 'hand', 'hands',
  'between', 'down', 'left', 'right', 'center', 'side', 'front', 'back', 'where',
  'which', 'when', 'what', 'card', 'style', 'color', 'colours', 'colored'
]);

class GeminiAssetStore {
  constructor(options = {}) {
    this.storeDir = options.storeDir || path.join(__dirname, '..', 'data', 'gemini_asset_store');
    this.logger = options.logger || new Logger('GeminiAssetStore');
    this.indexFile = path.join(this.storeDir, 'index.json');
    this.ensureDir();
    this.index = this.loadIndex();
  }

  ensureDir() {
    try {
      if (!fs.existsSync(this.storeDir)) {
        fs.mkdirSync(this.storeDir, { recursive: true });
      }
    } catch (err) {
      this.logger.error(`Failed to create asset store directory: ${err.message}`);
    }
  }

  loadIndex() {
    try {
      if (fs.existsSync(this.indexFile)) {
        const raw = fs.readFileSync(this.indexFile, 'utf8');
        const data = JSON.parse(raw);
        if (data && Array.isArray(data.assets)) {
          return data;
        }
      }
    } catch (err) {
      this.logger.warn(`Failed reading index.json: ${err.message}. Initializing empty store index.`);
    }

    const defaultIndex = {
      version: 1,
      totalAssets: 0,
      totalReuses: 0,
      updatedAt: new Date().toISOString(),
      assets: []
    };
    this.saveIndex(defaultIndex);
    return defaultIndex;
  }

  saveIndex(indexData = this.index) {
    try {
      indexData.updatedAt = new Date().toISOString();
      const tmpFile = `${this.indexFile}.tmp.${Date.now()}`;
      fs.writeFileSync(tmpFile, JSON.stringify(indexData, null, 2), 'utf8');
      fs.renameSync(tmpFile, this.indexFile);
    } catch (err) {
      this.logger.error(`Failed to save index.json: ${err.message}`);
    }
  }

  normalizeText(text) {
    return String(text || '')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, ' ');
  }

  extractKeywords(promptText, badgeText = '') {
    const combined = `${promptText} ${badgeText}`.toLowerCase();
    const words = combined.match(/[a-z0-9]{3,}/g) || [];
    const filtered = words.filter(word => !COMMON_STOP_WORDS.has(word));
    return Array.from(new Set(filtered)).sort();
  }

  computeHash(promptText, badgeText = '') {
    const normalizedPrompt = this.normalizeText(promptText);
    const normalizedBadge = this.normalizeText(badgeText);
    return crypto.createHash('sha256').update(`${normalizedPrompt}::${normalizedBadge}`).digest('hex');
  }

  calculateSimilarity(keywordsA, keywordsB) {
    if (!keywordsA || !keywordsB || keywordsA.length === 0 || keywordsB.length === 0) return 0;
    const setA = new Set(keywordsA);
    const setB = new Set(keywordsB);
    let intersection = 0;
    for (const item of setA) {
      if (setB.has(item)) intersection++;
    }
    const union = new Set([...keywordsA, ...keywordsB]).size;
    return union === 0 ? 0 : intersection / union;
  }

  /**
   * Find an existing reusable asset from the local store
   * Returns { id, svg, metadata, matchType } or null
   */
  findAsset(promptText, badgeText = '', options = {}) {
    if (!promptText && !badgeText) return null;

    const hash = this.computeHash(promptText, badgeText);
    const normalizedPrompt = this.normalizeText(promptText);
    const queryKeywords = this.extractKeywords(promptText, badgeText);
    const threshold = options.similarityThreshold || 0.65;

    // 1. Exact SHA256 hash match (100% precision)
    const exactMatch = this.index.assets.find(a => a.hash === hash);
    if (exactMatch) {
      const svgPath = path.join(this.storeDir, exactMatch.svgFile);
      if (fs.existsSync(svgPath)) {
        try {
          const svg = fs.readFileSync(svgPath, 'utf8');
          exactMatch.usageCount = (exactMatch.usageCount || 0) + 1;
          exactMatch.lastUsedAt = new Date().toISOString();
          this.index.totalReuses = (this.index.totalReuses || 0) + 1;
          this.saveIndex();
          this.logger.info(`[GeminiAssetStore] Exact cache hit: ${exactMatch.id} (used ${exactMatch.usageCount} times)`);
          return {
            id: exactMatch.id,
            svg,
            metadata: exactMatch,
            matchType: 'exact_hash'
          };
        } catch (_) {}
      }
    }

    // 2. Exact normalized prompt text match
    const promptMatch = this.index.assets.find(a => a.normalizedPrompt === normalizedPrompt);
    if (promptMatch) {
      const svgPath = path.join(this.storeDir, promptMatch.svgFile);
      if (fs.existsSync(svgPath)) {
        try {
          const svg = fs.readFileSync(svgPath, 'utf8');
          promptMatch.usageCount = (promptMatch.usageCount || 0) + 1;
          promptMatch.lastUsedAt = new Date().toISOString();
          this.index.totalReuses = (this.index.totalReuses || 0) + 1;
          this.saveIndex();
          this.logger.info(`[GeminiAssetStore] Exact prompt hit: ${promptMatch.id} (used ${promptMatch.usageCount} times)`);
          return {
            id: promptMatch.id,
            svg,
            metadata: promptMatch,
            matchType: 'exact_prompt'
          };
        } catch (_) {}
      }
    }

    // 3. Semantic keyword similarity match (if allowed)
    if (options.allowSemanticReuse !== false && queryKeywords.length >= 3) {
      let bestMatch = null;
      let highestScore = 0;

      for (const asset of this.index.assets) {
        if (!asset.keywords || asset.keywords.length === 0) continue;
        const score = this.calculateSimilarity(queryKeywords, asset.keywords);
        if (score > highestScore && score >= threshold) {
          highestScore = score;
          bestMatch = asset;
        }
      }

      if (bestMatch) {
        const svgPath = path.join(this.storeDir, bestMatch.svgFile);
        if (fs.existsSync(svgPath)) {
          try {
            const svg = fs.readFileSync(svgPath, 'utf8');
            bestMatch.usageCount = (bestMatch.usageCount || 0) + 1;
            bestMatch.lastUsedAt = new Date().toISOString();
            this.index.totalReuses = (this.index.totalReuses || 0) + 1;
            this.saveIndex();
            this.logger.info(`[GeminiAssetStore] Keyword similarity hit (${Math.round(highestScore * 100)}% match): ${bestMatch.id}`);
            return {
              id: bestMatch.id,
              svg,
              metadata: bestMatch,
              matchType: 'keyword_similarity',
              similarityScore: highestScore
            };
          } catch (_) {}
        }
      }
    }

    return null;
  }

  /**
   * Save a newly generated SVG into the local Gemini Asset Store
   */
  saveAsset(promptText, badgeText = '', svgContent, metadata = {}) {
    if (!svgContent || typeof svgContent !== 'string') {
      throw new Error('Valid SVG content string required to save asset');
    }

    const hash = this.computeHash(promptText, badgeText);
    const id = `doodle_${hash.slice(0, 12)}`;
    const svgFile = `${id}.svg`;
    const metaFile = `${id}.json`;

    const normalizedPrompt = this.normalizeText(promptText);
    const keywords = this.extractKeywords(promptText, badgeText);

    const assetRecord = {
      id,
      hash,
      promptText: promptText || '',
      badgeText: badgeText || '',
      normalizedPrompt,
      keywords,
      svgFile,
      metaFile,
      model: metadata.model || 'gemini-2.5-flash',
      createdAt: new Date().toISOString(),
      lastUsedAt: new Date().toISOString(),
      usageCount: 1,
      fileSize: Buffer.byteLength(svgContent, 'utf8')
    };

    // Save SVG file
    fs.writeFileSync(path.join(this.storeDir, svgFile), svgContent, 'utf8');

    // Save JSON metadata file
    fs.writeFileSync(path.join(this.storeDir, metaFile), JSON.stringify(assetRecord, null, 2), 'utf8');

    // Update catalog index
    const existingIndex = this.index.assets.findIndex(a => a.id === id || a.hash === hash);
    if (existingIndex !== -1) {
      this.index.assets[existingIndex] = assetRecord;
    } else {
      this.index.assets.unshift(assetRecord);
      this.index.totalAssets = this.index.assets.length;
    }
    this.saveIndex();

    this.logger.info(`[GeminiAssetStore] Saved asset ${id} (${assetRecord.fileSize} bytes, ${keywords.length} keywords) to local store`);
    return assetRecord;
  }

  /**
   * Get store summary and asset list
   */
  getStats() {
    return {
      storeDir: this.storeDir,
      totalAssets: this.index.assets ? this.index.assets.length : 0,
      totalReuses: this.index.totalReuses || 0,
      updatedAt: this.index.updatedAt,
      assets: (this.index.assets || []).map(a => ({
        id: a.id,
        badgeText: a.badgeText,
        promptSnippet: (a.promptText || '').slice(0, 80),
        keywords: a.keywords,
        usageCount: a.usageCount || 1,
        createdAt: a.createdAt,
        model: a.model
      }))
    };
  }

  /**
   * Get a single asset by ID
   */
  getAsset(id) {
    const meta = this.index.assets.find(a => a.id === id);
    if (!meta) return null;
    const svgPath = path.join(this.storeDir, meta.svgFile);
    if (!fs.existsSync(svgPath)) return null;
    const svg = fs.readFileSync(svgPath, 'utf8');
    return { ...meta, svg };
  }
}

module.exports = { GeminiAssetStore };
