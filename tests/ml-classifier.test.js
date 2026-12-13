import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  extractNgramFeatures,
  trainNaiveBayes,
  predictNaiveBayes,
  trainTfIdfCentroid,
  predictTfIdfCentroid,
  classifyML
} from '../src/nlu/ml-classifier.js';
import { classifyRule } from '../src/nlu/rule-classifier.js';

const ROOT = path.resolve(import.meta.dirname, '..');

test('dataset sizes meet minimum requirements with zero train/test overlap', () => {
  const train = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'commands_train.json'), 'utf8'));
  const testSet = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'commands_test.json'), 'utf8'));
  assert.ok(train.length >= 300, `Expected >=300 train rows, got ${train.length}`);
  assert.ok(testSet.length >= 100, `Expected >=100 test rows, got ${testSet.length}`);

  const trainTexts = new Set(train.map((r) => r.text.toLowerCase().trim()));
  for (const row of testSet) {
    assert.ok(!trainTexts.has(row.text.toLowerCase().trim()), `Leakage: ${row.text}`);
  }
});

test('extractNgramFeatures produces unigrams, bigrams, and canonical domain tokens', () => {
  const feats = extractNgramFeatures('go to example.org');
  assert.ok(feats.includes('u:go'));
  assert.ok(feats.includes('u:__URL__'));
  assert.ok(feats.includes('b:to___URL__'));
});

test('Naive Bayes and TF-IDF Centroid models train and outperform rule baseline on test set', () => {
  const train = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'commands_train.json'), 'utf8'));
  const testSet = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'commands_test.json'), 'utf8'));
  const exported = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'model.json'), 'utf8'));

  let ruleCorrect = 0;
  let nbCorrect = 0;
  let centroidCorrect = 0;

  for (const row of testSet) {
    if (classifyRule(row.text).intent === row.intent) ruleCorrect++;
    if (predictNaiveBayes(row.text, exported.naiveBayes).intent === row.intent) nbCorrect++;
    if (predictTfIdfCentroid(row.text, exported.centroid).intent === row.intent) centroidCorrect++;
  }

  const ruleAcc = ruleCorrect / testSet.length;
  const nbAcc = nbCorrect / testSet.length;
  const centroidAcc = centroidCorrect / testSet.length;

  assert.ok(nbAcc > ruleAcc, `Expected NB (${nbAcc}) > Rule (${ruleAcc})`);
  assert.ok(centroidAcc > ruleAcc, `Expected Centroid (${centroidAcc}) > Rule (${ruleAcc})`);
  assert.ok(nbAcc >= 0.85, `Expected NB accuracy >= 0.85, got ${nbAcc}`);

  // Also test classifyML wrapper
  const res = classifyML('take me down', exported);
  assert.equal(res.intent, 'scroll_down');
  assert.ok(res.confidence > 0.5);
});
