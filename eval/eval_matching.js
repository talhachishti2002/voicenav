import fs from 'node:fs';
import path from 'node:path';

import { normalizeText, exactMatchScore, computeFuzzyScore } from '../src/matching/fuzzy.js';
import { buildTfIdfIndex, rankByTfIdf, rankElementsHybrid } from '../src/matching/tfidf.js';
import { computeSemanticElementScores } from '../src/matching/embeddings.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const SNAPSHOTS_DIR = path.join(ROOT, 'eval', 'snapshots');

/**
 * Lightweight HTML snapshot parser that builds VoiceNav-compatible element descriptors
 * from saved HTML files in eval/snapshots/.
 */
function parseSnapshotElements(html) {
  const descriptors = [];
  const tagRe = /<(a|button|input|textarea|select)\b([^>]*)>(?:([\s\S]*?)<\/\1>)?/gi;
  let id = 1;
  let match;

  while ((match = tagRe.exec(html)) !== null) {
    const tag = match[1].toLowerCase();
    const attrStr = match[2] || '';
    const innerHtml = match[3] || '';
    const text = innerHtml.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

    const getAttr = (name) => {
      const m = attrStr.match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`, 'i'));
      return m ? m[1].trim() : '';
    };

    const ariaLabel = getAttr('aria-label');
    const placeholder = getAttr('placeholder');
    const title = getAttr('title');
    const alt = getAttr('alt');
    const name = getAttr('name');
    const type = getAttr('type');
    const href = getAttr('href');
    const role = getAttr('role');

    const parts = [text, ariaLabel, placeholder, title, alt, name, role].filter(Boolean);
    const searchableText = [...new Set(parts)].join(' ').toLowerCase();
    if (!searchableText) continue;

    descriptors.push({
      id: id++,
      tag,
      type,
      role,
      text,
      ariaLabel,
      placeholder,
      title,
      alt,
      name,
      href,
      labelText: '',
      searchableText,
      inViewport: true
    });
  }

  return descriptors;
}

/**
 * 56 labelled (command, snapshot, expectedTarget) evaluation cases covering:
 * - exact labels & aria-labels
 * - fuzzy typos & ASR homophones
 * - multi-word TF-IDF descriptions
 * - pure semantic paraphrases (where lexical methods fail and MiniLM succeeds)
 */
const MATCHING_CASES = [
  // ecommerce.html (16 cases)
  { snapshot: 'ecommerce.html', command: 'sign in', expected: 'Sign in' },
  { snapshot: 'ecommerce.html', command: 'sine in', expected: 'Sign in' },
  { snapshot: 'ecommerce.html', command: 'create account', expected: 'Create account' },
  { snapshot: 'ecommerce.html', command: 'open my cart', expected: 'Shopping bag' },
  { snapshot: 'ecommerce.html', command: 'view basket', expected: 'Shopping bag' },
  { snapshot: 'ecommerce.html', command: 'favorites list', expected: 'Saved wishlist items' },
  { snapshot: 'ecommerce.html', command: 'add to bag', expected: 'Add to Bag' },
  { snapshot: 'ecommerce.html', command: 'compare specs', expected: 'Compare product specifications' },
  { snapshot: 'ecommerce.html', command: 'write a review', expected: 'Submit Feedback' },
  { snapshot: 'ecommerce.html', command: 'pay for order', expected: 'Proceed to Checkout' },
  { snapshot: 'ecommerce.html', command: 'cheqout', expected: 'Proceed to Checkout' },
  { snapshot: 'ecommerce.html', command: 'running shoes', expected: 'Running Shoes' },
  { snapshot: 'ecommerce.html', command: 'check delivery status', expected: 'Track My Parcel' },
  { snapshot: 'ecommerce.html', command: 'refund policy', expected: 'Return and Refund Policy' },
  { snapshot: 'ecommerce.html', command: 'help desk', expected: 'Customer Support' },
  { snapshot: 'ecommerce.html', command: 'search store', expected: 'Search store' },

  // docs_portal.html (14 cases)
  { snapshot: 'docs_portal.html', command: 'toggle dark theme', expected: 'Toggle dark theme' },
  { snapshot: 'docs_portal.html', command: 'switch to night mode', expected: 'Toggle dark theme' },
  { snapshot: 'docs_portal.html', command: 'source code repository', expected: 'Open source code repository' },
  { snapshot: 'docs_portal.html', command: 'getting started', expected: 'Getting Started' },
  { snapshot: 'docs_portal.html', command: 'api reference', expected: 'API Reference' },
  { snapshot: 'docs_portal.html', command: 'api docs', expected: 'API Reference' },
  { snapshot: 'docs_portal.html', command: 'login setup guide', expected: 'Authentication Guide' },
  { snapshot: 'docs_portal.html', command: 'download sdk', expected: 'Download SDK' },
  { snapshot: 'docs_portal.html', command: 'whats new changelog', expected: 'Release Notes' },
  { snapshot: 'docs_portal.html', command: 'copy command', expected: 'Copy Install Command' },
  { snapshot: 'docs_portal.html', command: 'code examples', expected: 'Sample Projects' },
  { snapshot: 'docs_portal.html', command: 'file an issue', expected: 'Report a Bug' },
  { snapshot: 'docs_portal.html', command: 'ask the community', expected: 'Community Discussions' },
  { snapshot: 'docs_portal.html', command: 'documntation search', expected: 'Documentation search' },

  // news_site.html (13 cases)
  { snapshot: 'news_site.html', command: 'become a member', expected: 'Become a Member' },
  { snapshot: 'news_site.html', command: 'subscribe', expected: 'Become a Member' },
  { snapshot: 'news_site.html', command: 'member login', expected: 'Member Login' },
  { snapshot: 'news_site.html', command: 'international news', expected: 'World Affairs' },
  { snapshot: 'news_site.html', command: 'artificial intelligence section', expected: 'Technology & AI' },
  { snapshot: 'news_site.html', command: 'stock market', expected: 'Markets & Finance' },
  { snapshot: 'news_site.html', command: 'climate change', expected: 'Environment' },
  { snapshot: 'news_site.html', command: 'watch live stream', expected: 'Watch Live Broadcast' },
  { snapshot: 'news_site.html', command: 'listen to podcast', expected: 'Audio Briefings' },
  { snapshot: 'news_site.html', command: 'save for later', expected: 'Bookmark this story' },
  { snapshot: 'news_site.html', command: 'send to friend', expected: 'Share article link' },
  { snapshot: 'news_site.html', command: 'discussion comments', expected: 'Reader Comments' },
  { snapshot: 'news_site.html', command: 'newsletter signup', expected: 'Daily Email Digest' },

  // saas_dashboard.html (13 cases)
  { snapshot: 'saas_dashboard.html', command: 'compose new message', expected: 'Compose New Message' },
  { snapshot: 'saas_dashboard.html', command: 'write an email', expected: 'Compose New Message' },
  { snapshot: 'saas_dashboard.html', command: 'notifications', expected: 'View unread alerts' },
  { snapshot: 'saas_dashboard.html', command: 'profile menu', expected: 'User profile menu' },
  { snapshot: 'saas_dashboard.html', command: 'log out', expected: 'Sign out' },
  { snapshot: 'saas_dashboard.html', command: 'inbox', expected: 'Incoming Mail' },
  { snapshot: 'saas_dashboard.html', command: 'sent items', expected: 'Sent Messages' },
  { snapshot: 'saas_dashboard.html', command: 'manage coworkers', expected: 'Team Directory' },
  { snapshot: 'saas_dashboard.html', command: 'payment and billing', expected: 'Invoices and Subscription' },
  { snapshot: 'saas_dashboard.html', command: 'developer tokens', expected: 'API Access Keys' },
  { snapshot: 'saas_dashboard.html', command: 'preferences', expected: 'Workspace Preferences' },
  { snapshot: 'saas_dashboard.html', command: 'download spreadsheet', expected: 'Export Spreadsheet CSV' },
  { snapshot: 'saas_dashboard.html', command: 'support desk', expected: 'Help Desk' }
];

function rankExactOnly(query, descriptors) {
  const scored = descriptors.map((d) => {
    const primary = d.text || d.ariaLabel || d.placeholder || '';
    return { descriptor: d, score: exactMatchScore(query, primary, d.searchableText) };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored;
}

function rankFuzzyOnly(query, descriptors) {
  const scored = descriptors.map((d) => {
    const primary = d.text || d.ariaLabel || d.placeholder || '';
    return { descriptor: d, score: computeFuzzyScore(query, primary, d.searchableText) };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored;
}

function matchesExpected(desc, expected) {
  if (!desc) return false;
  const e = normalizeText(expected);
  const candidates = [desc.text, desc.ariaLabel, desc.placeholder, desc.searchableText].map(normalizeText);
  return candidates.some((c) => c === e || c.includes(e));
}

async function run() {
  const snapshotData = {};
  for (const file of ['ecommerce.html', 'docs_portal.html', 'news_site.html', 'saas_dashboard.html']) {
    const html = fs.readFileSync(path.join(SNAPSHOTS_DIR, file), 'utf8');
    const descriptors = parseSnapshotElements(html);
    snapshotData[file] = {
      descriptors,
      tfidfIndex: buildTfIdfIndex(descriptors)
    };
  }

  const methods = {
    exact_only: { top1: 0, top3: 0 },
    fuzzy: { top1: 0, top3: 0 },
    tfidf: { top1: 0, top3: 0 },
    hybrid: { top1: 0, top3: 0 },
    hybrid_embeddings: { top1: 0, top3: 0 }
  };

  let embeddingsAvailable = true;
  const caseDetails = [];

  for (const tc of MATCHING_CASES) {
    const { descriptors, tfidfIndex } = snapshotData[tc.snapshot];

    const rExact = rankExactOnly(tc.command, descriptors);
    const rFuzzy = rankFuzzyOnly(tc.command, descriptors);
    const rTfidf = rankByTfIdf(tc.command, descriptors, tfidfIndex);
    const rHybrid = rankElementsHybrid(tc.command, descriptors, { tfidfIndex });

    let rEmbed = rHybrid;
    if (embeddingsAvailable) {
      try {
        const semanticScores = await computeSemanticElementScores(tc.command, descriptors, tc.snapshot, 1);
        rEmbed = rankElementsHybrid(tc.command, descriptors, {
          tfidfIndex,
          semanticScores,
          semanticWeight: 0.55
        });
      } catch (err) {
        embeddingsAvailable = false;
        console.warn('Embeddings model unavailable in eval environment:', err.message);
      }
    }

    const rankings = {
      exact_only: rExact,
      fuzzy: rFuzzy,
      tfidf: rTfidf,
      hybrid: rHybrid,
      hybrid_embeddings: rEmbed
    };

    for (const [name, list] of Object.entries(rankings)) {
      if (list[0]?.score > 0 && matchesExpected(list[0].descriptor, tc.expected)) {
        methods[name].top1++;
      }
      if (list.slice(0, 3).some((item) => item.score > 0 && matchesExpected(item.descriptor, tc.expected))) {
        methods[name].top3++;
      }
    }

    caseDetails.push({
      snapshot: tc.snapshot,
      command: tc.command,
      expected: tc.expected,
      hybridTop1: rHybrid[0]?.descriptor?.text || rHybrid[0]?.descriptor?.ariaLabel || '',
      embedTop1: rEmbed[0]?.descriptor?.text || rEmbed[0]?.descriptor?.ariaLabel || ''
    });
  }

  const total = MATCHING_CASES.length;
  const summary = Object.entries(methods).map(([method, counts]) => ({
    method,
    top1Accuracy: Number((counts.top1 / total).toFixed(4)),
    top3Accuracy: Number((counts.top3 / total).toFixed(4)),
    top1Count: counts.top1,
    top3Count: counts.top3,
    total
  }));

  const outDir = path.join(ROOT, 'eval', 'results');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(
    path.join(outDir, 'matching_eval.json'),
    JSON.stringify({ evaluatedAt: new Date().toISOString(), embeddingsAvailable, total, summary, cases: caseDetails }, null, 2)
  );

  const csvLines = ['method,top1_accuracy,top3_accuracy,top1_count,top3_count,total'];
  for (const row of summary) {
    csvLines.push(`${row.method},${row.top1Accuracy},${row.top3Accuracy},${row.top1Count},${row.top3Count},${row.total}`);
  }
  fs.writeFileSync(path.join(outDir, 'matching_eval.csv'), csvLines.join('\n') + '\n');

  console.log(`\n=== VoiceNav Element Matching Evaluation (N=${total} across 4 HTML snapshots) ===`);
  console.table(
    summary.map((s) => ({
      Method: s.method,
      'Top-1 Accuracy': `${(s.top1Accuracy * 100).toFixed(2)}% (${s.top1Count}/${s.total})`,
      'Top-3 Accuracy': `${(s.top3Accuracy * 100).toFixed(2)}% (${s.top3Count}/${s.total})`
    }))
  );
}

run();
