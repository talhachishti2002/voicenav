# VoiceNav — AI Voice Web-Navigation Chrome Extension

VoiceNav is a Manifest V3 Chrome extension that lets users browse and control any website hands-free using natural voice commands. Built as an explainable, local-first AI system, it combines Web Speech API recognition, statistical and rule-based intent classification, hybrid fuzzy/phonetic/TF-IDF element matching, optional in-browser sentence embeddings (`Xenova/all-MiniLM-L6-v2`), and an optional schema-validated LLM fallback planner.

> **Demo / Screenshots Placeholder:** Add a GIF of the Side Panel + Numbered Overlays (`![VoiceNav Demo](docs/assets/demo.gif)`) after recording your walkthrough.

## Features

- **One-Time Microphone Permission:** Speech recognition runs inside the Chrome Side Panel (`chrome.sidePanel`), avoiding per-site mic prompts.
- **27 Voice Intents + Slot Extraction:** Scroll, navigate history/tabs, open URLs, click links/buttons by name or overlay number, fill forms, search, jump to sections, read pages aloud (TTS), zoom, and undo scroll/navigation.
- **Multi-Stage Explainable AI Pipeline:**
  - **ML Intent Classification:** Multinomial Naive Bayes (unigram + bigram + char-3gram) & TF-IDF Cosine Nearest-Centroid trained offline and loaded locally from `data/model.json`, with regex/keyword rule fallback.
  - **Hybrid Element Matching:** Combines Exact/Prefix, Jaro-Winkler, Levenshtein, Token-Set Overlap, Normalized Soundex Phonetic Similarity, and TF-IDF Cosine Similarity.
  - **In-Browser Semantic Embeddings (Optional Toggle):** Quantized `Xenova/all-MiniLM-L6-v2` via Transformers.js (ONNX Runtime WebAssembly) for semantic intent matching, icon/synonym button matching (`"open my cart"` → `"Shopping bag"`), and section navigation.
  - **Optional LLM Planner Fallback:** Gemini (`gemini-2.0-flash`) or OpenAI (`gpt-4o-mini`) multi-step JSON action planner with strict schema validation and zero hardcoded keys.
- **Safety & Accessibility:** Spoken confirmation guard before destructive actions (`Delete Account`, `Pay Now`, `Confirm Purchase`), numbered disambiguation overlays, keyboard-operable side panel, ARIA live regions, High-Contrast mode, Push-to-Talk, and Urdu (`ur-PK`) command mapping.

## Installation (Load Unpacked in Chrome)

1. Clone or download this repository (or unzip `voicenav-v1.0.0.zip`).
2. Open Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `voicenav/` folder.
5. Click the **VoiceNav** toolbar icon (or press `Alt+Shift+V`) to open the side panel.

## Usage & Supported Commands

| Category | Example Commands |
| :--- | :--- |
| **Scrolling & Undo** | `scroll down`, `scroll up`, `scroll to top`, `scroll to bottom`, `undo` |
| **Navigation & Tabs** | `go back`, `go forward`, `reload page`, `new tab`, `close tab`, `next tab`, `previous tab`, `go to youtube.com` |
| **Element Targeting** | `show numbers`, `hide numbers`, `click sign in`, `click number 5`, `focus search box` |
| **Forms & Search** | `type hello world`, `type laptop into search box`, `search for running shoes`, `submit form` |
| **Semantic & Sections** | `go to the reviews section`, `jump to pricing`, `open my cart` *(with Semantic AI on)* |
| **Reading & View** | `read page`, `stop reading`, `zoom in`, `zoom out` |
| **Control & Help** | `help`, `stop listening`, `confirm`, `cancel` |

See [docs/USER_GUIDE.md](docs/USER_GUIDE.md) for the full command reference and Urdu (`ur-PK`) phrases.

## Architecture Overview

```mermaid
flowchart LR
  Mic["Microphone (Side Panel)"] --> ASR["Web Speech API"]
  ASR --> NLU["ML Naive Bayes + Rule Fallback"]
  NLU --> Slot["Slot Extractor"]
  Slot --> Sem{"Semantic AI / LLM?"}
  Sem -->|Local| Match["Hybrid Matcher (Fuzzy + Soundex + TF-IDF)"]
  Sem -->|Embeddings On| MiniLM["MiniLM-L6-v2 (ONNX WASM)"]
  Sem -->|Multi-step + Key| LLM["LLM JSON Planner (Validated)"]
  MiniLM --> Match
  Match --> Guard{"Destructive Action?"}
  LLM --> Guard
  Guard -->|Yes| Confirm["Spoken Confirm / Cancel"]
  Guard -->|No| DOM["Content Script Actions & Overlays"]
  DOM --> TTS["SpeechSynthesis Feedback"]
```

For detailed diagrams and MV3 design notes, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/DECISIONS.md](docs/DECISIONS.md).

## AI Techniques & Code Map

| AI Component | Implementation | Location |
| :--- | :--- | :--- |
| Speech Recognition & TTS | Web Speech API (`SpeechRecognition`, `speechSynthesis`) | `src/sidepanel/sidepanel.js`, `src/tts/speak.js` |
| Rule-Based Baseline NLU | Regex & keyword pattern matcher + Urdu mapper | `src/nlu/rule-classifier.js`, `src/nlu/urdu-mapper.js` |
| ML Intent Classifiers | Multinomial Naive Bayes & TF-IDF Nearest-Centroid from scratch | `src/nlu/ml-classifier.js`, `data/model.json` |
| Fuzzy & Phonetic Matching | Levenshtein, Jaro-Winkler, Token Overlap, Soundex | `src/matching/fuzzy.js` |
| Lexical Vector Ranking | TF-IDF index & cosine similarity + hybrid weighting | `src/matching/tfidf.js` |
| Semantic Embeddings | Quantized `Xenova/all-MiniLM-L6-v2` (WASM + page cache) | `src/matching/embeddings.js` |
| LLM Fallback Planner | Strict JSON schema validator + Gemini/OpenAI REST client | `src/nlu/llm-fallback.js` |

## Quantitative Evaluation Summary

- **Intent Classification (`npm run eval:intents`, $N = 162$ held-out utterances, 27 classes):**
  - Rule Baseline: **29.63%** accuracy (36.03% Macro-F1)
  - TF-IDF Nearest-Centroid: **91.98%** accuracy (91.98% Macro-F1)
  - Multinomial Naive Bayes: **96.30%** accuracy (96.21% Macro-F1)
- **Element Matching (`npm run eval:matching`, $N = 56$ cases across 4 HTML snapshots):**
  - Exact Only: **32.14%** Top-1 / **32.14%** Top-3
  - TF-IDF Only: **55.36%** Top-1 / **55.36%** Top-3
  - Fuzzy + Soundex: **62.50%** Top-1 / **69.64%** Top-3
  - Hybrid Lexical: **64.29%** Top-1 / **71.43%** Top-3
  - Hybrid + MiniLM Embeddings: **82.14%** Top-1 / **92.86%** Top-3

Full evaluation tables, confusion matrix, charts, error analysis, and user study kit: [docs/EVALUATION.md](docs/EVALUATION.md).

## Development, Tests & Packaging

```bash
npm test              # Run 28 unit tests
npm run test:coverage # Run unit tests with V8 line/branch coverage
npm run test:e2e      # Run Puppeteer Chrome extension E2E tests on 3 pages
npm run eval:intents  # Evaluate rule vs Naive Bayes vs TF-IDF centroid
npm run eval:matching # Evaluate exact vs fuzzy vs TF-IDF vs hybrid vs embeddings
npm run package       # Build clean voicenav-v1.0.0.zip release artifact
```

## Limitations & Future Work

- **Browser Restrictions:** Chrome blocks content scripts on `chrome://` pages and the Chrome Web Store; VoiceNav detects and reports these clearly.
- **Closed Shadow DOM & Cross-Origin Iframes:** Only open shadow roots and same-origin iframes can be scanned per browser security boundaries.
- **Model Download Size:** Enabling Semantic AI downloads the quantized MiniLM weights (~23 MB) on first use (cached afterwards).
- **Future Work:** Fine-tuned cross-encoder reranking, multi-language ML intent datasets beyond English/Urdu, and automated Whisper WebGPU offline speech recognition.

## License

[MIT](LICENSE)
