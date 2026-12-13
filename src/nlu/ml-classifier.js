import { normalizeUtterance } from './rule-classifier.js';

/**
 * Extract unigram and bigram features from an utterance.
 * Normalizes URLs, emails, and numbers into canonical feature tokens so
 * unseen domains/values generalize cleanly.
 */
export function extractNgramFeatures(text, { includeCharTrigrams = false } = {}) {
  const norm = normalizeUtterance(text);
  if (!norm) return [];

  const tokens = norm
    .split(/\s+/)
    .map((tok) => {
      if (/^https?:\/\//.test(tok) || /^[a-z0-9-]+\.[a-z]{2,}(\/\S*)?$/.test(tok)) return '__URL__';
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(tok)) return '__EMAIL__';
      if (/^\d+$/.test(tok)) return '__NUM__';
      return tok;
    })
    .filter(Boolean);

  const features = [];
  // Unigrams
  for (const tok of tokens) {
    features.push(`u:${tok}`);
  }
  // Bigrams (with start/end boundary markers)
  const bounded = ['<s>', ...tokens, '</s>'];
  for (let i = 0; i < bounded.length - 1; i++) {
    features.push(`b:${bounded[i]}_${bounded[i + 1]}`);
  }

  // Optional character 3-grams for ASR typo robustness (e.g., "scrol" vs "scroll")
  if (includeCharTrigrams) {
    for (const tok of tokens) {
      if (tok.startsWith('__') || tok.length < 3) continue;
      const padded = `^${tok}$`;
      for (let i = 0; i <= padded.length - 3; i++) {
        features.push(`c:${padded.slice(i, i + 3)}`);
      }
    }
  }

  return features;
}

/**
 * Train a Multinomial Naive Bayes classifier with Laplace smoothing.
 */
export function trainNaiveBayes(dataset, { alpha = 0.5, includeCharTrigrams = true } = {}) {
  const classDocCounts = {};
  const classTokenTotals = {};
  const featureCountsByClass = {};
  const vocab = new Set();

  for (const { text, intent } of dataset) {
    classDocCounts[intent] = (classDocCounts[intent] || 0) + 1;
    if (!featureCountsByClass[intent]) {
      featureCountsByClass[intent] = {};
      classTokenTotals[intent] = 0;
    }
    const feats = extractNgramFeatures(text, { includeCharTrigrams });
    for (const f of feats) {
      vocab.add(f);
      featureCountsByClass[intent][f] = (featureCountsByClass[intent][f] || 0) + 1;
      classTokenTotals[intent] += 1;
    }
  }

  const classes = Object.keys(classDocCounts).sort();
  const totalDocs = dataset.length || 1;
  const vocabSize = vocab.size || 1;

  const logPriors = {};
  const logLikelihoods = {};
  const defaultLogLikelihood = {};

  for (const cls of classes) {
    logPriors[cls] = Math.log(classDocCounts[cls] / totalDocs);
    const denom = classTokenTotals[cls] + alpha * vocabSize;
    defaultLogLikelihood[cls] = Math.log(alpha / denom);
    logLikelihoods[cls] = {};
    for (const [feat, count] of Object.entries(featureCountsByClass[cls])) {
      logLikelihoods[cls][feat] = Math.log((count + alpha) / denom);
    }
  }

  return {
    type: 'naive_bayes',
    alpha,
    includeCharTrigrams,
    classes,
    logPriors,
    logLikelihoods,
    defaultLogLikelihood
  };
}

/**
 * Predict intent probabilities using a trained Multinomial Naive Bayes model.
 */
export function predictNaiveBayes(text, model) {
  const feats = extractNgramFeatures(text, { includeCharTrigrams: model.includeCharTrigrams });
  if (!feats.length || !model?.classes?.length) {
    return { intent: 'unknown', confidence: 0, source: 'ml-nb', scores: {} };
  }

  const logScores = {};
  let maxLog = -Infinity;

  for (const cls of model.classes) {
    let score = model.logPriors[cls] ?? -10;
    const clsMap = model.logLikelihoods[cls] || {};
    const fallback = model.defaultLogLikelihood[cls] ?? -12;
    for (const f of feats) {
      score += Object.hasOwn(clsMap, f) ? clsMap[f] : fallback;
    }
    logScores[cls] = score;
    if (score > maxLog) maxLog = score;
  }

  // Softmax normalization for calibrated probability confidence
  let sumExp = 0;
  const probs = {};
  for (const cls of model.classes) {
    const e = Math.exp(logScores[cls] - maxLog);
    probs[cls] = e;
    sumExp += e;
  }

  let bestIntent = 'unknown';
  let bestProb = 0;
  let secondProb = 0;
  for (const cls of model.classes) {
    probs[cls] /= sumExp || 1;
    if (probs[cls] > bestProb) {
      secondProb = bestProb;
      bestProb = probs[cls];
      bestIntent = cls;
    } else if (probs[cls] > secondProb) {
      secondProb = probs[cls];
    }
  }

  return {
    intent: bestIntent,
    confidence: bestProb,
    margin: bestProb - secondProb,
    source: 'ml-nb',
    scores: probs
  };
}

/**
 * Train a TF-IDF + Cosine Nearest-Centroid classifier.
 */
export function trainTfIdfCentroid(dataset, { includeCharTrigrams = true } = {}) {
  const N = dataset.length || 1;
  const df = {};
  const tokenizedDocs = dataset.map((item) => {
    const feats = extractNgramFeatures(item.text, { includeCharTrigrams });
    const unique = new Set(feats);
    for (const f of unique) {
      df[f] = (df[f] || 0) + 1;
    }
    return { intent: item.intent, feats };
  });

  const idf = {};
  for (const [feat, count] of Object.entries(df)) {
    idf[feat] = Math.log((N + 1) / (count + 1)) + 1;
  }

  const classSums = {};
  const classCounts = {};

  for (const doc of tokenizedDocs) {
    if (!classSums[doc.intent]) {
      classSums[doc.intent] = {};
      classCounts[doc.intent] = 0;
    }
    classCounts[doc.intent] += 1;

    const tf = {};
    for (const f of doc.feats) tf[f] = (tf[f] || 0) + 1;

    const len = doc.feats.length || 1;
    const vec = {};
    let normSq = 0;
    for (const [f, count] of Object.entries(tf)) {
      const w = (count / len) * (idf[f] || 1);
      vec[f] = w;
      normSq += w * w;
    }
    const norm = Math.sqrt(normSq) || 1;
    for (const [f, w] of Object.entries(vec)) {
      classSums[doc.intent][f] = (classSums[doc.intent][f] || 0) + w / norm;
    }
  }

  const classes = Object.keys(classSums).sort();
  const centroids = {};
  for (const cls of classes) {
    const sumVec = classSums[cls];
    const count = classCounts[cls] || 1;
    let normSq = 0;
    const avgVec = {};
    for (const [f, val] of Object.entries(sumVec)) {
      const avg = val / count;
      avgVec[f] = avg;
      normSq += avg * avg;
    }
    const norm = Math.sqrt(normSq) || 1;
    centroids[cls] = {};
    for (const [f, val] of Object.entries(avgVec)) {
      centroids[cls][f] = val / norm;
    }
  }

  return {
    type: 'tfidf_centroid',
    includeCharTrigrams,
    classes,
    idf,
    centroids
  };
}

/**
 * Predict intent using TF-IDF + Cosine Nearest-Centroid.
 */
export function predictTfIdfCentroid(text, model) {
  const feats = extractNgramFeatures(text, { includeCharTrigrams: model.includeCharTrigrams });
  if (!feats.length || !model?.classes?.length) {
    return { intent: 'unknown', confidence: 0, source: 'ml-centroid', scores: {} };
  }

  const tf = {};
  for (const f of feats) tf[f] = (tf[f] || 0) + 1;

  const qVec = {};
  let qNormSq = 0;
  for (const [f, count] of Object.entries(tf)) {
    const idfVal = model.idf[f] || 0;
    if (!idfVal) continue;
    const w = (count / feats.length) * idfVal;
    qVec[f] = w;
    qNormSq += w * w;
  }
  const qNorm = Math.sqrt(qNormSq);
  if (!qNorm) {
    return { intent: 'unknown', confidence: 0, source: 'ml-centroid', scores: {} };
  }

  const scores = {};
  let bestIntent = 'unknown';
  let bestSim = -1;

  for (const cls of model.classes) {
    const centroid = model.centroids[cls] || {};
    let dot = 0;
    for (const [f, qw] of Object.entries(qVec)) {
      if (centroid[f]) dot += (qw / qNorm) * centroid[f];
    }
    scores[cls] = Math.max(0, dot);
    if (scores[cls] > bestSim) {
      bestSim = scores[cls];
      bestIntent = cls;
    }
  }

  return {
    intent: bestIntent,
    confidence: Math.max(0, bestSim),
    source: 'ml-centroid',
    scores
  };
}

/**
 * Predict intent using the exported bundled model (supports both NB and Centroid).
 */
export function classifyML(text, exportedModel, preferred = 'naive_bayes') {
  if (!exportedModel) {
    return { intent: 'unknown', confidence: 0, source: 'ml' };
  }
  if (preferred === 'tfidf_centroid' && exportedModel.centroid) {
    return predictTfIdfCentroid(text, exportedModel.centroid);
  }
  if (exportedModel.naiveBayes) {
    return predictNaiveBayes(text, exportedModel.naiveBayes);
  }
  if (exportedModel.centroid) {
    return predictTfIdfCentroid(text, exportedModel.centroid);
  }
  return { intent: 'unknown', confidence: 0, source: 'ml' };
}
