import fs from 'node:fs';
import path from 'node:path';
import { trainNaiveBayes, trainTfIdfCentroid } from '../src/nlu/ml-classifier.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const trainData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'commands_train.json'), 'utf8'));

const naiveBayes = trainNaiveBayes(trainData, { alpha: 0.3, includeCharTrigrams: true });
const centroid = trainTfIdfCentroid(trainData, { includeCharTrigrams: true });

const model = {
  version: '1.0.0',
  trainedAt: new Date().toISOString(),
  trainSize: trainData.length,
  naiveBayes,
  centroid
};

const outPath = path.join(ROOT, 'data', 'model.json');
fs.writeFileSync(outPath, JSON.stringify(model));
console.log(`Trained and saved model.json (${(fs.statSync(outPath).size / 1024).toFixed(1)} KB) from ${trainData.length} utterances.`);
