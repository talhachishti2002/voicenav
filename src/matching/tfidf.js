import {
  tokenize,
  normalizeText,
  exactMatchScore,
  computeFuzzyScore,
  phoneticSimilarity
} from './fuzzy.js';

/**
 * Default weights for the Hybrid Element Matcher.
 * Designed so exact, fuzzy, phonetic (ASR error resilience), and TF-IDF signals complement each other.
 */
export const DEFAULT_MATCH_WEIGHTS = {
  exact: 0.30,
  fuzzy: 0.30,
  phonetic: 0.15,
  tfidf: 0.25
};

function expandTokens(text) {
  const tokens = tokenize(text, true);
  const expanded = [...tokens];
  // Add joined bigram for compound terms ("log in" -> "login")
  for (let i = 0; i < tokens.length - 1; i++) {
    expanded.push(tokens[i] + tokens[i + 1]);
  }
  return expanded;
}

/**
 * Build a TF-IDF index over a list of element descriptors.
 * @param {Array<{ id: number, searchableText?: string, text?: string }>} descriptors
 */
export function buildTfIdfIndex(descriptors) {
  const docs = descriptors.map((d) => {
    const text = d.searchableText || d.text || d.ariaLabel || d.placeholder || '';
    const tokens = expandTokens(text);
    const tf = new Map();
    for (const tok of tokens) {
      tf.set(tok, (tf.get(tok) || 0) + 1);
    }
    return { id: d.id, tokens, tf, length: tokens.length || 1 };
  });

  const N = docs.length || 1;
  const df = new Map();
  for (const doc of docs) {
    for (const tok of doc.tf.keys()) {
      df.set(tok, (df.get(tok) || 0) + 1);
    }
  }

  const idf = new Map();
  for (const [term, count] of df.entries()) {
    idf.set(term, Math.log((N + 1) / (count + 1)) + 1);
  }

  // Precompute normalized TF-IDF vectors for each document
  const vectors = docs.map((doc) => {
    const vec = new Map();
    let normSq = 0;
    for (const [term, count] of doc.tf.entries()) {
      const weight = (count / doc.length) * (idf.get(term) || 1);
      vec.set(term, weight);
      normSq += weight * weight;
    }
    return {
      id: doc.id,
      vec,
      norm: Math.sqrt(normSq) || 1
    };
  });

  return { idf, vectors, docCount: docs.length };
}

/**
 * Compute cosine similarity between a query string and every document in the TF-IDF index.
 */
export function scoreTfIdfQuery(query, index) {
  const qTokens = expandTokens(query);
  const scores = new Map();
  if (!qTokens.length || !index.docCount) return scores;

  const qTf = new Map();
  for (const tok of qTokens) {
    qTf.set(tok, (qTf.get(tok) || 0) + 1);
  }

  const qVec = new Map();
  let qNormSq = 0;
  for (const [term, count] of qTf.entries()) {
    const idfVal = index.idf.get(term) ?? (Math.log((index.docCount + 1) / 1) + 1);
    const w = (count / qTokens.length) * idfVal;
    qVec.set(term, w);
    qNormSq += w * w;
  }
  const qNorm = Math.sqrt(qNormSq) || 1;

  for (const docVec of index.vectors) {
    let dot = 0;
    for (const [term, qw] of qVec.entries()) {
      const dw = docVec.vec.get(term);
      if (dw) dot += qw * dw;
    }
    scores.set(docVec.id, dot > 0 ? dot / (qNorm * docVec.norm) : 0);
  }

  return scores;
}

export function rankByTfIdf(query, descriptors, existingIndex = null) {
  const index = existingIndex || buildTfIdfIndex(descriptors);
  const scoreMap = scoreTfIdfQuery(query, index);
  const ranked = descriptors.map((d) => ({
    descriptor: d,
    score: scoreMap.get(d.id) || 0
  }));
  ranked.sort((a, b) => b.score - a.score);
  return ranked;
}

/**
 * Hybrid ranker combining exact, fuzzy, phonetic, and TF-IDF scores (plus optional semantic scores).
 * Returns top-K matches sorted descending by combined score.
 */
export function rankElementsHybrid(query, descriptors, options = {}) {
  const q = normalizeText(query);
  if (!q || !descriptors?.length) return [];

  const weights = { ...DEFAULT_MATCH_WEIGHTS, ...(options.weights || {}) };
  const tfidfIndex = options.tfidfIndex || buildTfIdfIndex(descriptors);
  const tfidfScores = scoreTfIdfQuery(q, tfidfIndex);
  const semanticScores = options.semanticScores || null;
  const semanticWeight = options.semanticWeight ?? 0.35;

  const results = [];
  for (const desc of descriptors) {
    const primaryLabel = desc.text || desc.ariaLabel || desc.labelText || desc.placeholder || desc.title || desc.alt || desc.name || '';
    const searchable = desc.searchableText || primaryLabel;
    if (!searchable && !semanticScores) continue;

    const exact = exactMatchScore(q, primaryLabel, searchable);
    const fuzzy = computeFuzzyScore(q, primaryLabel, searchable);
    const phonetic = phoneticSimilarity(q, primaryLabel || searchable);
    const tfidf = tfidfScores.get(desc.id) || 0;

    let score =
      weights.exact * exact +
      weights.fuzzy * fuzzy +
      weights.phonetic * phonetic +
      weights.tfidf * tfidf;

    const semantic = semanticScores ? (semanticScores.get(desc.id) || 0) : 0;
    if (semanticScores) {
      // Blend lexical hybrid score with semantic cosine similarity
      score = (1 - semanticWeight) * score + semanticWeight * Math.max(0, semantic);
    }

    // Prioritize visible in-viewport elements cleanly over offscreen footer duplicates
    if (desc.inViewport) {
      score = Math.min(1, score * 1.08);
    }

    results.push({
      descriptor: desc,
      score,
      breakdown: { exact, fuzzy, phonetic, tfidf, semantic }
    });
  }

  results.sort((a, b) => b.score - a.score);
  return options.topK ? results.slice(0, options.topK) : results;
}
