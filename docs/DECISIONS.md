# Architectural Decisions

This document records design and implementation choices made during the development of VoiceNav.

## 1. Speech Recognition in the Side Panel (`chrome.sidePanel`)
- **Decision:** Run `SpeechRecognition` (`webkitSpeechRecognition`) inside `src/sidepanel/sidepanel.js` rather than inside a content script.
- **Rationale:** Content scripts run in the host page's origin, causing repeated per-site microphone permission prompts and failures on sites with restrictive permissions policies. Running recognition in the extension's side panel requests microphone permission once for the `chrome-extension://` origin and persists across tab switches.

## 2. ES Modules in Content Scripts
- **Decision:** Keep `src/content/content.js` as a classic script entry point that dynamically imports ES modules (`dom-scanner.js`, `highlighter.js`, `actions.js`) exposed via `web_accessible_resources` in `manifest.json`.
- **Rationale:** Chrome MV3 content scripts do not natively support `"type": "module"` in `manifest.json`, while side panel, options, service worker, and Node.js unit tests all use standard ES modules. Dynamic `import(chrome.runtime.getURL(...))` keeps a single codebase with zero build step required for core features.

## 3. Non-Persistent Service Worker State
- **Decision:** Store runtime state (listening status, command history, settings) in `chrome.storage.session` and `chrome.storage.local` rather than in-memory globals.
- **Rationale:** MV3 service workers terminate when idle; storing state in Chrome storage ensures continuity across worker restarts.

## 4. Hybrid Element Matching Weights
- **Decision:** Combine four lexical/phonetic signals using configurable weights: `exact: 0.30`, `fuzzy: 0.30` (Jaro-Winkler + Levenshtein + token overlap), `phonetic: 0.15` (normalized American Soundex), and `tfidf: 0.25` (TF-IDF cosine similarity).
- **Rationale:** Pure exact matching fails on minor ASR errors (`"sine up"`, `"setings"`), while pure fuzzy matching misses multi-word `aria-label` descriptions where TF-IDF excels. Soundex catches homophone errors from Web Speech API.

## 5. In-Browser Semantic Embeddings (Transformers.js + ONNX WASM)
- **Decision:** Run `Xenova/all-MiniLM-L6-v2` (quantized) inside the extension's side panel window (`src/sidepanel/sidepanel.js`) using prebuilt ESM/WASM artifacts in `src/vendor/` (generated via `scripts/prepare_vendor.js`), guarded by an opt-in `embeddingsEnabled` toggle and `'wasm-unsafe-eval'` in `manifest.json`.
- **Rationale:** MV3 service workers restrict `URL.createObjectURL` and worker threads needed by ONNX Runtime Web, and MV3 forbids remote script execution. Hosting the local ESM bundle and WASM in the side panel satisfies MV3 CSP while keeping zero required build step for unpacked loading.


