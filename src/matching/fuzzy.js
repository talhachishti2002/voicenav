/**
 * Fuzzy & Phonetic String Matching Utilities (implemented from scratch).
 * Includes Levenshtein distance, Jaro-Winkler similarity, token-set overlap,
 * and American Soundex phonetic similarity for ASR error resilience.
 */

const STOP_WORDS = new Set(['the', 'a', 'an', 'to', 'for', 'of', 'on', 'at', 'by', 'button', 'link', 'icon', 'tab']);

export function normalizeText(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .toLowerCase()
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(str, removeStopWords = false) {
  const norm = normalizeText(str);
  if (!norm) return [];
  const tokens = norm.split(' ').filter(Boolean);
  if (!removeStopWords) return tokens;
  const filtered = tokens.filter((t) => !STOP_WORDS.has(t));
  return filtered.length > 0 ? filtered : tokens;
}

/**
 * Compute Levenshtein edit distance between two strings.
 */
export function levenshteinDistance(a, b) {
  const s = a || '';
  const t = b || '';
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;

  const prev = new Array(t.length + 1);
  const curr = new Array(t.length + 1);
  for (let j = 0; j <= t.length; j++) prev[j] = j;

  for (let i = 1; i <= s.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        curr[j - 1] + 1,
        prev[j] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= t.length; j++) prev[j] = curr[j];
  }
  return prev[t.length];
}

export function levenshteinSimilarity(a, b) {
  const s = normalizeText(a);
  const t = normalizeText(b);
  if (!s && !t) return 1;
  if (!s || !t) return 0;
  const maxLen = Math.max(s.length, t.length);
  return Math.max(0, 1 - levenshteinDistance(s, t) / maxLen);
}

/**
 * Compute Jaro-Winkler similarity in [0, 1].
 */
export function jaroWinkler(a, b) {
  const s = normalizeText(a);
  const t = normalizeText(b);
  if (!s || !t) return 0;
  if (s === t) return 1;

  const matchWindow = Math.max(0, Math.floor(Math.max(s.length, t.length) / 2) - 1);
  const sMatches = new Array(s.length).fill(false);
  const tMatches = new Array(t.length).fill(false);

  let matches = 0;
  for (let i = 0; i < s.length; i++) {
    const start = Math.max(0, i - matchWindow);
    const end = Math.min(i + matchWindow + 1, t.length);
    for (let j = start; j < end; j++) {
      if (tMatches[j] || s[i] !== t[j]) continue;
      sMatches[i] = true;
      tMatches[j] = true;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0;

  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < s.length; i++) {
    if (!sMatches[i]) continue;
    while (!tMatches[k]) k++;
    if (s[i] !== t[k]) transpositions++;
    k++;
  }

  const jaro = (matches / s.length + matches / t.length + (matches - transpositions / 2) / matches) / 3;

  // Winkler common-prefix boost (up to 4 chars)
  let prefix = 0;
  for (let i = 0; i < Math.min(4, s.length, t.length); i++) {
    if (s[i] === t[i]) prefix++;
    else break;
  }

  return jaro + prefix * 0.1 * (1 - jaro);
}

/**
 * Token-set overlap (combines Jaccard and query-coverage containment).
 */
export function tokenOverlapScore(query, candidate) {
  const qTokens = new Set(tokenize(query, true));
  const cTokens = new Set(tokenize(candidate, true));
  if (!qTokens.size || !cTokens.size) return 0;

  let intersection = 0;
  for (const tok of qTokens) {
    if (cTokens.has(tok)) intersection++;
  }
  if (intersection === 0) return 0;

  const union = new Set([...qTokens, ...cTokens]).size;
  const jaccard = intersection / union;
  const queryCoverage = intersection / qTokens.size;
  return 0.45 * jaccard + 0.55 * queryCoverage;
}

/**
 * American Soundex encoding for phonetic matching ("sine" -> S500, "sign" -> S250; wait:
 * let's handle silent 'g' before 'n' in Soundex normalization or compare phonetic stem too!).
 */
export function soundex(word) {
  const cleaned = (word || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!cleaned) return '';

  // Mild English phonetic normalization for common ASR homophones (kn->n, gn->n, ph->f, wr->r, wh->w)
  const phoneticWord = cleaned
    .replace(/^(?:kn|gn)/, 'n')
    .replace(/igh/g, 'ay')
    .replace(/gn$/g, 'n')
    .replace(/ph/g, 'f')
    .replace(/^wr/, 'r')
    .replace(/^wh/, 'w');

  const map = {
    b: '1', f: '1', p: '1', v: '1',
    c: '2', g: '2', j: '2', k: '2', q: '2', s: '2', x: '2', z: '2',
    d: '3', t: '3',
    l: '4',
    m: '5', n: '5',
    r: '6'
  };

  const first = phoneticWord[0].toUpperCase();
  let code = first;
  let prev = map[phoneticWord[0]] || '';

  for (let i = 1; i < phoneticWord.length && code.length < 4; i++) {
    const ch = phoneticWord[i];
    const digit = map[ch] || '';
    if (digit && digit !== prev) {
      code += digit;
    }
    if (ch !== 'h' && ch !== 'w') {
      prev = digit;
    }
  }

  return code.padEnd(4, '0');
}

/**
 * Compare phonetic similarity across query and candidate word tokens.
 */
export function phoneticSimilarity(query, candidate) {
  const qTokens = tokenize(query, true);
  const cTokens = tokenize(candidate, true);
  if (!qTokens.length || !cTokens.length) return 0;

  const cCodes = cTokens.map(soundex).filter(Boolean);
  if (!cCodes.length) return 0;

  let totalBest = 0;
  for (const qt of qTokens) {
    const qCode = soundex(qt);
    if (!qCode) continue;
    let bestTokenScore = 0;
    for (const cc of cCodes) {
      if (qCode === cc) {
        bestTokenScore = 1;
        break;
      }
      // Partial Soundex match (same initial + 2 digits)
      let matches = 0;
      for (let i = 0; i < 4; i++) {
        if (qCode[i] === cc[i]) matches++;
      }
      bestTokenScore = Math.max(bestTokenScore, matches >= 3 ? 0.6 : 0);
    }
    totalBest += bestTokenScore;
  }

  const coverage = totalBest / qTokens.length;
  // Penalize slightly if candidate has many extra unrelated tokens
  const lengthRatio = Math.min(1, qTokens.length / Math.max(1, cTokens.length * 0.8));
  return coverage * (0.75 + 0.25 * lengthRatio);
}

/**
 * Compute exact/substring/compact match score in [0, 1].
 */
export function exactMatchScore(query, primaryLabel, fullSearchableText) {
  const q = normalizeText(query);
  const p = normalizeText(primaryLabel);
  const h = normalizeText(fullSearchableText || primaryLabel);
  if (!q || !h) return 0;

  const qCompact = q.replace(/\s+/g, '');
  const pCompact = p.replace(/\s+/g, '');
  const hCompact = h.replace(/\s+/g, '');

  if (p === q || (pCompact && pCompact === qCompact)) return 1.0;
  if (p.startsWith(q) || (pCompact && pCompact.startsWith(qCompact))) return 0.9;
  if (h.includes(q) || (qCompact.length >= 4 && hCompact.includes(qCompact))) return 0.8;
  if (p.length >= 3 && q.includes(p)) return 0.68;
  return 0;
}

/**
 * Compute combined fuzzy similarity in [0, 1] using Jaro-Winkler, Levenshtein,
 * and token-set overlap (also checking best individual candidate token/field).
 */
export function computeFuzzyScore(query, primaryLabel, fullSearchableText) {
  const q = normalizeText(query);
  const p = normalizeText(primaryLabel || fullSearchableText);
  const h = normalizeText(fullSearchableText || primaryLabel);
  if (!q || !h) return 0;

  const jwPrimary = jaroWinkler(q, p);
  const levPrimary = levenshteinSimilarity(q, p);
  const compactLev = levenshteinSimilarity(q.replace(/\s+/g, ''), p.replace(/\s+/g, ''));
  const overlap = tokenOverlapScore(q, h);

  // Also check sliding token windows inside longer searchableText
  const hTokens = tokenize(h, true);
  const qTokens = tokenize(q, true);
  let bestWindowJW = 0;
  if (hTokens.length > 0 && qTokens.length > 0) {
    const winSize = Math.min(hTokens.length, qTokens.length);
    for (let i = 0; i <= hTokens.length - winSize; i++) {
      const slice = hTokens.slice(i, i + winSize).join(' ');
      bestWindowJW = Math.max(bestWindowJW, jaroWinkler(q, slice));
    }
  }

  return Math.max(
    0.45 * jwPrimary + 0.30 * Math.max(levPrimary, compactLev) + 0.25 * overlap,
    0.65 * bestWindowJW + 0.35 * overlap
  );
}
