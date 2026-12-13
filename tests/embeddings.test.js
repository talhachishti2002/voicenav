import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { cosineSimilarity, clearEmbeddingCaches, invalidatePageCache } from '../src/matching/embeddings.js';
import { classifyRule } from '../src/nlu/rule-classifier.js';
import { extractSlots } from '../src/nlu/slot-extractor.js';

const ROOT = path.resolve(import.meta.dirname, '..');

test('cosineSimilarity computes exact normalized vector similarity', () => {
  assert.equal(cosineSimilarity([1, 0, 0], [1, 0, 0]), 1);
  assert.equal(cosineSimilarity([1, 0, 0], [0, 1, 0]), 0);
  assert.ok(Math.abs(cosineSimilarity([1, 1], [1, 0]) - Math.SQRT1_2) < 1e-6);
  assert.equal(cosineSimilarity([], []), 0);
});

test('go_to_section rule and slot extraction work cleanly', () => {
  const res = classifyRule('go to the reviews section');
  assert.equal(res.intent, 'go_to_section');
  const slots = extractSlots('go to the reviews section', res.intent);
  assert.equal(slots.target, 'reviews');
});

test('cache helpers clear cleanly without throwing', () => {
  invalidatePageCache('https://example.com');
  clearEmbeddingCaches();
  assert.ok(true);
});

test('matching_eval.json demonstrates progressive improvement with embeddings', () => {
  const evalPath = path.join(ROOT, 'eval', 'results', 'matching_eval.json');
  assert.ok(fs.existsSync(evalPath), 'eval/results/matching_eval.json should exist');
  const report = JSON.parse(fs.readFileSync(evalPath, 'utf8'));
  const byMethod = Object.fromEntries(report.summary.map((s) => [s.method, s]));

  assert.ok(report.total >= 50, `Expected >=50 matching cases, got ${report.total}`);
  assert.ok(byMethod.hybrid.top1Accuracy > byMethod.exact_only.top1Accuracy);
  if (report.embeddingsAvailable) {
    assert.ok(
      byMethod.hybrid_embeddings.top1Accuracy > byMethod.hybrid.top1Accuracy,
      'Expected hybrid_embeddings to beat hybrid on Top-1 accuracy'
    );
  }
});
