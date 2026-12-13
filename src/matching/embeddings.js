/**
 * In-Browser & Node Sentence Embeddings Module (Phase 6).
 * Uses Transformers.js (Xenova/all-MiniLM-L6-v2, quantized) loaded lazily and cached.
 * Provides semantic element matching, semantic intent classification, and section navigation.
 */

let extractorPromise = null;
let loadedTransformersModule = null;

// Text-level embedding cache (normalized text -> Float32Array)
const textEmbeddingCache = new Map();
const MAX_TEXT_CACHE = 1000;

// Page-level descriptor cache keyed by `${pageKey}::${cacheVersion}`
const pageDescriptorCache = new Map();

export function cosineSimilarity(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

async function importTransformers() {
  if (loadedTransformersModule) return loadedTransformersModule;

  // Browser extension context: import locally bundled vendor ESM so MV3 CSP 'self' is satisfied.
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    const bundleUrl = chrome.runtime.getURL('src/vendor/transformers.bundle.js');
    loadedTransformersModule = await import(bundleUrl);
    if (loadedTransformersModule.env) {
      loadedTransformersModule.env.allowLocalModels = false;
      loadedTransformersModule.env.useBrowserCache = true;
      if (loadedTransformersModule.env.backends?.onnx?.wasm) {
        loadedTransformersModule.env.backends.onnx.wasm.wasmPaths = chrome.runtime.getURL('src/vendor/');
        loadedTransformersModule.env.backends.onnx.wasm.numThreads = 1;
      }
    }
    return loadedTransformersModule;
  }

  // Node.js evaluation / test context
  loadedTransformersModule = await import('@xenova/transformers');
  return loadedTransformersModule;
}

/**
 * Lazily initialize the quantized Xenova/all-MiniLM-L6-v2 feature-extraction pipeline.
 */
export async function initEmbeddings({ progressCallback = null } = {}) {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      const { pipeline } = await importTransformers();
      return pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
        quantized: true,
        progress_callback: progressCallback || undefined
      });
    })().catch((err) => {
      extractorPromise = null;
      throw err;
    });
  }
  return extractorPromise;
}

export function clearEmbeddingCaches() {
  textEmbeddingCache.clear();
  pageDescriptorCache.clear();
}

export function invalidatePageCache(pageKey) {
  for (const key of pageDescriptorCache.keys()) {
    if (key.startsWith(`${pageKey}::`)) {
      pageDescriptorCache.delete(key);
    }
  }
}

/**
 * Compute or retrieve cached L2-normalized embedding for a single string.
 */
export async function embedText(text) {
  const key = (text || '').trim().toLowerCase();
  if (!key) return null;
  if (textEmbeddingCache.has(key)) {
    return textEmbeddingCache.get(key);
  }

  const extractor = await initEmbeddings();
  const output = await extractor(key, { pooling: 'mean', normalize: true });
  const vec = new Float32Array(output.data);

  if (textEmbeddingCache.size >= MAX_TEXT_CACHE) {
    const oldestKey = textEmbeddingCache.keys().next().value;
    textEmbeddingCache.delete(oldestKey);
  }
  textEmbeddingCache.set(key, vec);
  return vec;
}

/**
 * Compute embeddings for an array of strings, reusing cached vectors where available.
 */
export async function embedBatch(texts) {
  const results = new Array(texts.length).fill(null);
  const missingIndices = [];
  const missingTexts = [];

  for (let i = 0; i < texts.length; i++) {
    const key = (texts[i] || '').trim().toLowerCase();
    if (!key) continue;
    if (textEmbeddingCache.has(key)) {
      results[i] = textEmbeddingCache.get(key);
    } else {
      missingIndices.push(i);
      missingTexts.push(key);
    }
  }

  if (missingTexts.length > 0) {
    const extractor = await initEmbeddings();
    const output = await extractor(missingTexts, { pooling: 'mean', normalize: true });
    const dim = output.dims[output.dims.length - 1];
    for (let j = 0; j < missingIndices.length; j++) {
      const vec = new Float32Array(output.data.slice(j * dim, (j + 1) * dim));
      const idx = missingIndices[j];
      const key = missingTexts[j];
      if (textEmbeddingCache.size >= MAX_TEXT_CACHE) {
        const oldestKey = textEmbeddingCache.keys().next().value;
        textEmbeddingCache.delete(oldestKey);
      }
      textEmbeddingCache.set(key, vec);
      results[idx] = vec;
    }
  }

  return results;
}

/**
 * Embed all page descriptors with per-page cache invalidation via cacheVersion.
 * Returns Map<descriptorId, cosineSimilarity>.
 */
export async function computeSemanticElementScores(query, descriptors, pageKey = 'default', cacheVersion = 0) {
  const qVec = await embedText(query);
  const scores = new Map();
  if (!qVec || !descriptors?.length) return scores;

  const fullKey = `${pageKey}::${cacheVersion}`;
  let entry = pageDescriptorCache.get(fullKey);

  if (!entry) {
    // Evict older versions of this pageKey
    invalidatePageCache(pageKey);
    const texts = descriptors.map((d) =>
      (d.text || d.ariaLabel || d.labelText || d.placeholder || d.searchableText || '').trim()
    );
    const vecs = await embedBatch(texts);
    entry = new Map();
    for (let i = 0; i < descriptors.length; i++) {
      if (vecs[i]) entry.set(descriptors[i].id, vecs[i]);
    }
    pageDescriptorCache.set(fullKey, entry);
  }

  for (const desc of descriptors) {
    const vec = entry.get(desc.id);
    scores.set(desc.id, vec ? Math.max(0, cosineSimilarity(qVec, vec)) : 0);
  }

  return scores;
}

let intentPrototypesPromise = null;

/**
 * Semantic intent classifier using sentence embeddings of intent descriptions + examples.
 */
export async function classifyIntentSemantic(utterance, intents) {
  const qVec = await embedText(utterance);
  if (!qVec || !intents?.length) {
    return { intent: 'unknown', confidence: 0, source: 'semantic' };
  }

  if (!intentPrototypesPromise) {
    intentPrototypesPromise = (async () => {
      const protoTexts = intents.map((i) => `${i.description} ${i.examples.slice(0, 3).join('. ')}`);
      const vecs = await embedBatch(protoTexts);
      return intents.map((i, idx) => ({ name: i.name, vec: vecs[idx] }));
    })();
  }

  const prototypes = await intentPrototypesPromise;
  let bestIntent = 'unknown';
  let bestScore = 0;

  for (const proto of prototypes) {
    const sim = cosineSimilarity(qVec, proto.vec);
    if (sim > bestScore) {
      bestScore = sim;
      bestIntent = proto.name;
    }
  }

  return {
    intent: bestIntent,
    confidence: Math.max(0, bestScore),
    source: 'semantic'
  };
}

/**
 * Rank page headings/sections semantically for "go to reviews section" / "jump to pricing".
 */
export async function rankSectionsSemantic(query, sections) {
  if (!query || !sections?.length) return [];
  const qVec = await embedText(query);
  if (!qVec) return [];

  const texts = sections.map((s) => s.text);
  const vecs = await embedBatch(texts);

  const ranked = sections.map((sec, i) => ({
    section: sec,
    score: vecs[i] ? Math.max(0, cosineSimilarity(qVec, vecs[i])) : 0
  }));
  ranked.sort((a, b) => b.score - a.score);
  return ranked;
}
