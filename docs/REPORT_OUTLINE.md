# Course Report Outline: VoiceNav — AI-Powered Voice Web Navigation

## 1. Introduction
- **Motivation & Problem Statement:** Traditional mouse/keyboard web navigation poses barriers for users with motor impairments, repetitive strain injuries, and hands-free workflows. Existing keyword-only voice tools fail when users paraphrase commands or when ASR produces slight spelling errors.
- **Objectives:** Design and evaluate a Chrome Manifest V3 extension (VoiceNav) that combines local machine learning intent classification, hybrid lexical/phonetic/semantic element matching, and optional schema-validated LLM planning while preserving user privacy and safety.

## 2. Related Work
- Browser accessibility standards (WAI-ARIA labels, landmarks, Shadow DOM traversal).
- Commercial and research voice browsers (Voice Access, Talon Voice, Vimium-style numbered hints).
- Hybrid lexical + dense semantic retrieval (BM25/TF-IDF combined with MiniLM sentence embeddings).

## 3. Methodology & System Architecture
- **Speech Capture & MV3 Design:** Running `SpeechRecognition` inside `chrome.sidePanel` for persistent single-origin mic permission; stateless MV3 service worker backed by `chrome.storage.session` and `chrome.storage.local` (see `docs/ARCHITECTURE.md`).
- **Intent Classification Pipeline (27 intents):**
  - *Baseline:* Normalized regex & keyword matcher (`rule-classifier.js`).
  - *ML Models:* Multinomial Naive Bayes (Laplace $\alpha = 0.3$) and TF-IDF + Cosine Nearest-Centroid trained on unigrams, bigrams, and character 3-grams with canonical `__URL__`, `__EMAIL__`, and `__NUM__` normalization (`data/commands_train.json`, $N = 432$).
  - *Slot Extraction:* Rule-based extraction of `target`, `text`, `url`, `number`, and `direction`.
- **Element Targeting & Disambiguation:**
  - DOM scanner indexing visible elements across document, open Shadow DOM, and same-origin iframes.
  - Hybrid scoring: $S = 0.30\,\text{exact} + 0.30\,\text{fuzzy} + 0.15\,\text{phonetic} + 0.25\,\text{tfidf}$, blended with quantized `Xenova/all-MiniLM-L6-v2` cosine similarity when Semantic AI is enabled.
  - Numbered disambiguation overlays when top candidates fall within margin $\Delta = 0.05$.
- **Safety & Optional LLM Fallback:** Destructive-action confirmation gate (`Delete Account`, `Pay Now`, `Confirm Purchase`) and strict JSON schema validation for multi-step LLM plans.

## 4. Implementation
- Vanilla ES modules across `src/nlu/`, `src/matching/`, `src/content/`, `src/background/`, `src/sidepanel/`, `src/options/`, and `src/tts/`.
- Zero build step required for core offline execution; pre-bundled Transformers.js + ONNX WASM runtime in `src/vendor/`.

## 5. Experiments
- **Experiment 1 (Intent Classification):** Evaluated 3 models on $N = 162$ held-out utterances (`data/commands_test.json`, 0% train/test overlap) including ASR noise.
- **Experiment 2 (Element Matching):** Evaluated 5 progressively stronger matching strategies on $N = 56$ labelled queries across 4 saved HTML snapshots (`eval/snapshots/*.html`).
- **Experiment 3 (End-to-End Integration):** Automated Puppeteer verification of the unpacked extension in Chrome across 3 interactive test pages (`login.html`, `shop.html`, `article.html`) + 28 unit tests (`npm run test:coverage`).

## 6. Results
- **Intent Classification (`eval/results/intent_eval.json`):**
  - Rule Baseline: **29.63%** Accuracy, **70.37%** Macro-Precision, **29.63%** Macro-Recall, **36.03%** Macro-F1 (48/162).
  - TF-IDF Nearest-Centroid: **91.98%** Accuracy, **93.53%** Macro-Precision, **91.98%** Macro-Recall, **91.98%** Macro-F1 (149/162).
  - Multinomial Naive Bayes: **96.30%** Accuracy, **96.74%** Macro-Precision, **96.30%** Macro-Recall, **96.21%** Macro-F1 (156/162).
- **Element Matching (`eval/results/matching_eval.json`):**
  - Exact Only: **32.14%** Top-1 / **32.14%** Top-3 (18/56).
  - TF-IDF Only: **55.36%** Top-1 / **55.36%** Top-3 (31/56).
  - Fuzzy + Soundex: **62.50%** Top-1 / **69.64%** Top-3 (35/56, 39/56).
  - Hybrid Lexical: **64.29%** Top-1 / **71.43%** Top-3 (36/56, 40/56).
  - Hybrid + MiniLM Embeddings: **82.14%** Top-1 / **92.86%** Top-3 (46/56, 52/56).
- Include generated charts from `eval/results/intent_accuracy_comparison.png`, `confusion_matrix.png`, and `matching_accuracy_comparison.png`, plus user study SUS scores (protocol in `docs/EVALUATION.md`).

## 7. Discussion
- Why Naive Bayes with character 3-grams outperforms TF-IDF Centroid on noisy ASR inputs (probabilistic evidence aggregation across subword n-grams).
- Why semantic embeddings deliver a +17.85% Top-1 / +21.43% Top-3 gain over lexical matching on icon-only `aria-label` buttons and paraphrases.
- Error analysis of remaining failures (bag-of-ngrams topic leakage in `"type machine learning"`, synonym ties between `"Shopping bag"` and `"Proceed to Checkout"`).

## 8. Limitations & Future Work
- Web Speech API dependency on Chrome's cloud ASR service (offline Whisper WebGPU as future work).
- Browser security boundaries on `chrome://` pages and cross-origin iframes.
- Future cross-encoder reranking and expanded multilingual datasets.

## 9. Conclusion
- Summary of contributions: a fully functional, offline-capable MV3 voice browser combining classical ML, information retrieval, and transformer embeddings with strong empirical validation.

## 10. References
1. Chrome Developers — Manifest V3 & `chrome.sidePanel` API Documentation.
2. W3C Web Speech API Specification.
3. Wang, W. et al. (2020). *MiniLM: Deep Self-Attention Distillation for Task-Agnostic Compression of Pre-Trained Transformers*. NeurIPS.
4. Manning, C. D., Raghavan, P., & Schütze, H. (2008). *Introduction to Information Retrieval* (TF-IDF & Multinomial Naive Bayes).
5. Brooke, J. (1996). *SUS: A 'Quick and Dirty' Usability Scale*.
