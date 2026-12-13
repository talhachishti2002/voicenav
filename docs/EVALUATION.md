# VoiceNav Evaluation & User Study Kit

## 1. Quantitative Evaluation Results

### 1.1 Intent Classification (Held-Out Test Set, $N = 162$, 27 Intents)

Trained on $432$ utterances (`data/commands_train.json`) and evaluated on $162$ strictly held-out utterances (`data/commands_test.json`) containing natural paraphrases and noisy ASR-style variants (`scrol down`, `clik register`, `zom in`, `serch for running shoes`). Zero train/test overlap was verified programmatically.

| Model | Accuracy | Macro Precision | Macro Recall | Macro F1 | Correct / Total |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Rule-Based Baseline** (`rule-classifier.js`) | 29.63% | 70.37% | 29.63% | 36.03% | 48 / 162 |
| **TF-IDF + Cosine Nearest-Centroid** | 91.98% | 93.53% | 91.98% | 91.98% | 149 / 162 |
| **Multinomial Naive Bayes** (unigram + bigram + char-3gram) | **96.30%** | **96.74%** | **96.30%** | **96.21%** | **156 / 162** |

![Intent Classification Comparison](../eval/results/intent_accuracy_comparison.png)

![Naive Bayes Confusion Matrix](../eval/results/confusion_matrix.png)

**Key Takeaway:** The rule-based baseline achieves high precision (70.37%) on exact canonical phrasings, but low recall (29.63%) on unseen paraphrases and ASR spelling errors. Adding unigram, bigram, and character 3-gram features in Multinomial Naive Bayes raises test accuracy by **+66.67 percentage points** (to 96.30%).

---

### 1.2 Element Matching Across Real-Style HTML Snapshots ($N = 56$)

Evaluated across 4 static HTML snapshots (`eval/snapshots/ecommerce.html`, `docs_portal.html`, `news_site.html`, `saas_dashboard.html`) covering exact text, `aria-label` icons, ASR typos, multi-word descriptions, and semantic paraphrases.

| Method | Top-1 Accuracy | Top-3 Accuracy | Top-1 Count | Top-3 Count |
| :--- | :---: | :---: | :---: | :---: |
| **Exact / Substring Only** | 32.14% | 32.14% | 18 / 56 | 18 / 56 |
| **TF-IDF Cosine Only** | 55.36% | 55.36% | 31 / 56 | 31 / 56 |
| **Fuzzy + Soundex Phonetic** | 62.50% | 69.64% | 35 / 56 | 39 / 56 |
| **Hybrid Lexical** (Exact + Fuzzy + Phonetic + TF-IDF) | 64.29% | 71.43% | 36 / 56 | 40 / 56 |
| **Hybrid + MiniLM Embeddings** (`Xenova/all-MiniLM-L6-v2`) | **82.14%** | **92.86%** | **46 / 56** | **52 / 56** |

![Element Matching Accuracy Comparison](../eval/results/matching_accuracy_comparison.png)

**Key Takeaway:** Hybrid lexical + phonetic matching doubles Top-1 accuracy over exact matching (32.14% → 64.29%). Adding in-browser `Xenova/all-MiniLM-L6-v2` sentence embeddings boosts Top-1 accuracy to **82.14%** and Top-3 accuracy to **92.86%** (enabling numbered disambiguation to recover almost all remaining cases).

---

### 1.3 Automated Unit & Chrome Extension Integration Tests

- **Unit Tests (`npm run test:coverage`):** 28/28 tests passing (`node:test`). Line coverage on `src/nlu/` and `src/matching/`:
  - `nlu/intents.js`: 100.00%
  - `nlu/rule-classifier.js`: 98.41%
  - `nlu/slot-extractor.js`: 97.55%
  - `nlu/ml-classifier.js`: 97.26%
  - `nlu/urdu-mapper.js`: 97.33%
  - `nlu/llm-fallback.js`: 95.94%
  - `matching/fuzzy.js`: 100.00%
  - `matching/tfidf.js`: 98.28%
  - `matching/embeddings.js`: 89.08%
- **Chrome Extension E2E (`npm run test:e2e`):** Loaded unpacked in Google Chrome via Puppeteer (`tests/e2e/extension.e2e.js`) across 3 test pages (`tests/pages/login.html`, `shop.html`, `article.html`), verifying form input, clicking, destructive-action confirmation guard, search submission, `aria-label` targeting, section scrolling, numbered overlay badges (`show numbers` / `click number 1`), smooth scrolling, and `undo` with **0 console/extension errors**.

---

## 2. Error Analysis & Mitigations

| Failure Mode | Observed Examples from Evaluation | Root Cause | Mitigation in VoiceNav |
| :--- | :--- | :--- | :--- |
| **Slot Payload Topic Bias in BoW/N-gram ML** | `"type machine learning"` predicted `search` instead of `type_text`; `"undo scroll down"` predicted `scroll_down` instead of `undo` | Open-ended slot words (`machine learning`) or nested phrases (`scroll down`) occurred frequently in another class's training examples. | Combine ML classifier with deterministic rule fallback (`classifyRule`), prioritize leading command verbs in slot extraction, and optionally route ambiguous commands to LLM fallback. |
| **ASR Homophones & Misspellings** | `"sine in"` vs `"Sign in"`, `"scrol down"`, `"zom in"` | Web Speech API outputs phonetically plausible or truncated words under background noise. | Added normalized American Soundex (`phoneticSimilarity`), Jaro-Winkler + Levenshtein (`fuzzy.js`), and character 3-gram features in `ml-classifier.js`. |
| **Ambiguous or Duplicate Labels** | Multiple `"Read More"` or `"Buy"` buttons; `"pay for order"` scoring close on `"Buy Now"` vs `"Proceed to Checkout"` | Several controls share lexical or semantic overlap on dense e-commerce/news pages. | When runner-up score is within `disambiguationMargin` (0.05), `actions.js` pauses execution and draws numbered badges only on top candidates (`"Say click number 1 through N"`). |
| **Icon-Only Buttons** | `<button aria-label="Shopping bag">0</button>` or `<button aria-label="Saved wishlist items">♡</button>` | Visible text is `0` or an emoji/SVG, giving zero lexical match for `"open my cart"` or `"favorites list"`. | `dom-scanner.js` indexes `aria-label`, `title`, `alt`, and `label[for]` into `searchableText`; `embeddings.js` bridges synonyms (`cart` ↔ `Shopping bag`) semantically. |
| **Shadow DOM & Restricted Pages** | Web components hiding buttons inside `#shadow-root`; `chrome://extensions` blocking content scripts | Standard `document.querySelectorAll` ignores shadow roots; Chrome blocks content script injection on internal `chrome://` URLs. | `dom-scanner.js` recursively traverses open `shadowRoot` and same-origin `iframe`s (skipping cross-origin safely); `service-worker.js` detects restricted URLs and alerts the user clearly. |

---

## 3. User Study Kit (Course Evaluation Protocol)

Use this protocol with 5–10 participants to evaluate real-world usability.

### 3.1 Participant Task List

Ask each participant to complete the following 5 tasks using voice commands (after a 1-minute warm-up):

1. **Task 1 (Navigation & Search):** Navigate to Wikipedia (`"go to wikipedia.org"`), search for `"artificial intelligence"` (`"search for artificial intelligence"`), and scroll down twice.
2. **Task 2 (Numbered Overlay Targeting):** Say `"show numbers"`, then click the 3rd result/link using `"click number 3"`.
3. **Task 3 (Section Jump & TTS):** Say `"go to the references section"`, then `"read page"` for 5 seconds, followed by `"stop reading"`.
4. **Task 4 (Form Filling & Undo):** On `tests/pages/login.html`, focus email (`"focus email"`), dictate `"type student@university.edu"`, click Sign In (`"click sign in"`), and test `"undo"` after scrolling on `article.html`.
5. **Task 5 (Safety Guard):** Say `"click delete account"` on `login.html` and verify that VoiceNav asks for confirmation before executing; say `"cancel"`.

### 3.2 Task Completion & Timing Log Template

| Participant ID | Task 1 Time (s) / Pass | Task 2 Time (s) / Pass | Task 3 Time (s) / Pass | Task 4 Time (s) / Pass | Task 5 Time (s) / Pass | Total Retries | Notes / ASR Issues |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| P01 | / | / | / | / | / | | |
| P02 | / | / | / | / | / | | |
| P03 | / | / | / | / | / | | |
| P04 | / | / | / | / | / | | |
| P05 | / | / | / | / | / | | |

### 3.3 System Usability Scale (SUS) Questionnaire

Rate each statement from **1 (Strongly Disagree)** to **5 (Strongly Agree)**:

1. I think that I would like to use VoiceNav frequently.
2. I found VoiceNav unnecessarily complex.
3. I thought VoiceNav was easy to use.
4. I think that I would need the support of a technical person to be able to use VoiceNav.
5. I found the various functions in VoiceNav were well integrated.
6. I thought there was too much inconsistency in VoiceNav.
7. I would imagine that most people would learn to use VoiceNav very quickly.
8. I found VoiceNav very cumbersome to use.
9. I felt very confident using VoiceNav.
10. I needed to learn a lot of things before I could get going with VoiceNav.

**SUS Scoring Formula:**
$$\text{SUS} = 2.5 \times \left(\sum_{i \in \{1,3,5,7,9\}} (q_i - 1) + \sum_{j \in \{2,4,6,8,10\}} (5 - q_j)\right)$$
A SUS score above **68** indicates above-average usability; **80+** indicates excellent usability.
