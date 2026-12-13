import fs from 'node:fs';
import path from 'node:path';

import { classifyRule } from '../src/nlu/rule-classifier.js';
import {
  trainNaiveBayes,
  predictNaiveBayes,
  trainTfIdfCentroid,
  predictTfIdfCentroid
} from '../src/nlu/ml-classifier.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const trainData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'commands_train.json'), 'utf8'));
const testData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'commands_test.json'), 'utf8'));

function computeMetrics(labels, predictions, classes) {
  const confusion = {};
  for (const actual of classes) {
    confusion[actual] = {};
    for (const pred of [...classes, 'unknown']) {
      confusion[actual][pred] = 0;
    }
  }

  let correct = 0;
  for (let i = 0; i < labels.length; i++) {
    const actual = labels[i];
    const pred = predictions[i] || 'unknown';
    if (actual === pred) correct++;
    if (!confusion[actual]) confusion[actual] = {};
    confusion[actual][pred] = (confusion[actual][pred] || 0) + 1;
  }

  const perClass = {};
  let sumP = 0;
  let sumR = 0;
  let sumF1 = 0;

  for (const cls of classes) {
    let tp = confusion[cls][cls] || 0;
    let fp = 0;
    let fn = 0;
    for (const other of classes) {
      if (other !== cls) {
        fp += confusion[other]?.[cls] || 0;
        fn += confusion[cls]?.[other] || 0;
      }
    }
    fn += confusion[cls]?.['unknown'] || 0;

    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

    perClass[cls] = {
      tp, fp, fn,
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      f1: Number(f1.toFixed(4))
    };
    sumP += precision;
    sumR += recall;
    sumF1 += f1;
  }

  const nClasses = classes.length || 1;
  return {
    accuracy: Number((correct / labels.length).toFixed(4)),
    correct,
    total: labels.length,
    macroPrecision: Number((sumP / nClasses).toFixed(4)),
    macroRecall: Number((sumR / nClasses).toFixed(4)),
    macroF1: Number((sumF1 / nClasses).toFixed(4)),
    perClass,
    confusion
  };
}

const classes = [...new Set([...trainData, ...testData].map((d) => d.intent))].sort();
const labels = testData.map((d) => d.intent);

const nbModel = trainNaiveBayes(trainData, { alpha: 0.3, includeCharTrigrams: true });
const centroidModel = trainTfIdfCentroid(trainData, { includeCharTrigrams: true });

const rulePreds = testData.map((d) => classifyRule(d.text).intent);
const nbPreds = testData.map((d) => predictNaiveBayes(d.text, nbModel).intent);
const centroidPreds = testData.map((d) => predictTfIdfCentroid(d.text, centroidModel).intent);

const results = {
  evaluatedAt: new Date().toISOString(),
  trainSize: trainData.length,
  testSize: testData.length,
  numClasses: classes.length,
  models: {
    rule_baseline: computeMetrics(labels, rulePreds, classes),
    naive_bayes: computeMetrics(labels, nbPreds, classes),
    tfidf_centroid: computeMetrics(labels, centroidPreds, classes)
  }
};

// Also record misclassified examples for error analysis
const errors = {};
for (const [name, preds] of [['rule_baseline', rulePreds], ['naive_bayes', nbPreds], ['tfidf_centroid', centroidPreds]]) {
  errors[name] = [];
  for (let i = 0; i < testData.length; i++) {
    if (preds[i] !== labels[i]) {
      errors[name].push({ text: testData[i].text, actual: labels[i], predicted: preds[i] });
    }
  }
}
results.errors = errors;

const resultsDir = path.join(ROOT, 'eval', 'results');
fs.mkdirSync(resultsDir, { recursive: true });
fs.writeFileSync(path.join(resultsDir, 'intent_eval.json'), JSON.stringify(results, null, 2));

// Write summary CSV
const csvRows = ['model,accuracy,macro_precision,macro_recall,macro_f1,correct,total'];
for (const [name, m] of Object.entries(results.models)) {
  csvRows.push(`${name},${m.accuracy},${m.macroPrecision},${m.macroRecall},${m.macroF1},${m.correct},${m.total}`);
}
fs.writeFileSync(path.join(resultsDir, 'intent_eval.csv'), csvRows.join('\n') + '\n');

// Write confusion matrix CSV for best ML model
const bestMlName = results.models.naive_bayes.accuracy >= results.models.tfidf_centroid.accuracy
  ? 'naive_bayes'
  : 'tfidf_centroid';
const cm = results.models[bestMlName].confusion;
const cmCols = [...classes, 'unknown'];
const cmLines = ['actual\\predicted,' + cmCols.join(',')];
for (const actual of classes) {
  cmLines.push([actual, ...cmCols.map((p) => cm[actual]?.[p] || 0)].join(','));
}
fs.writeFileSync(path.join(resultsDir, 'confusion_matrix.csv'), cmLines.join('\n') + '\n');

// Print summary table
console.log('\n=== VoiceNav Intent Classification Evaluation (Held-out Test Set: N=' + testData.length + ') ===');
console.table(
  Object.entries(results.models).map(([name, m]) => ({
    Model: name,
    Accuracy: `${(m.accuracy * 100).toFixed(2)}%`,
    MacroPrecision: `${(m.macroPrecision * 100).toFixed(2)}%`,
    MacroRecall: `${(m.macroRecall * 100).toFixed(2)}%`,
    MacroF1: `${(m.macroF1 * 100).toFixed(2)}%`,
    Correct: `${m.correct}/${m.total}`
  }))
);
console.log(`Saved JSON/CSV evaluation artifacts to ${resultsDir}`);
