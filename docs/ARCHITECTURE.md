# VoiceNav System Architecture

## 1. High-Level Pipeline

VoiceNav separates **audio capture & neural embeddings** (Side Panel), **stateless routing & NLU orchestration** (MV3 Service Worker), and **DOM inspection & actuation** (Content Script).

```mermaid
flowchart TD
  U["User Voice / Keyboard Input"] --> SP["Side Panel (sidepanel.js)"]
  SP -->|Web Speech API Transcript| SW["Service Worker (service-worker.js)"]
  SW --> NLU["Intent Classifier (Naive Bayes -> Rule Fallback)"]
  NLU --> SE["Slot Extractor (target, text, url, number, direction)"]
  SE --> Route{"Action Scope?"}
  Route -->|Browser Tab / Zoom / URL| Tabs["chrome.tabs API"]
  Route -->|Page Action| CheckSem{"Semantic AI or LLM?"}
  CheckSem -->|Standard| CS["Content Script (content.js -> actions.js)"]
  CheckSem -->|Embeddings ON| Scan["SCAN_DOM (dom-scanner.js)"]
  Scan --> Embed["Side Panel MiniLM-L6-v2 Scoring"]
  Embed --> CS
  CheckSem -->|Multi-step / Unknown + Key| LLM["llm-fallback.js (Strict JSON Validator)"]
  LLM --> CS
  CS --> Guard{"Destructive Element?"}
  Guard -->|Yes| Pending["Store Pending in chrome.storage.session"]
  Guard -->|No| Act["Click / Type / Scroll / Highlight"]
  Act --> Toast["On-Page Status Toast"]
  SW --> TTS["Side Panel SpeechSynthesis (speak.js)"]
```

## 2. Manifest V3 Component Responsibilities

| Component | File(s) | Execution Context | Responsibilities |
| :--- | :--- | :--- | :--- |
| **Side Panel** | `src/sidepanel/sidepanel.html`, `sidepanel.js`, `sidepanel.css` | Extension Origin (`chrome-extension://`) | Hosts `SpeechRecognition` (single mic permission grant), Push-to-Talk, manual command input, `speechSynthesis` TTS, command cheat sheet, and ONNX WASM `Xenova/all-MiniLM-L6-v2` embeddings. |
| **Service Worker** | `src/background/service-worker.js` | MV3 Background Worker | Loads `data/model.json`, runs Naive Bayes + Rule NLU + Slot Extraction, manages `chrome.tabs` actions, checks restricted URLs, persists state in `chrome.storage.session`/`local`, and handles destructive confirmation state. |
| **Content Script** | `src/content/content.js`, `dom-scanner.js`, `highlighter.js`, `actions.js` | Host Web Page (Isolated World) | Dynamically imports ES modules, scans visible actionable elements (including open Shadow DOM & same-origin iframes), watches SPA DOM changes via debounced `MutationObserver`, draws numbered overlays, and executes clicks/inputs/scrolls. |
| **Options Page** | `src/options/options.html`, `options.js` | Extension Origin | Configures recognition language (`en-US`, `en-PK`, `ur-PK`), TTS speed, scroll ratio, overlay color, high-contrast mode, Semantic AI toggle, and optional local-only LLM API key. |

## 3. Data Flow Sequence (Element Click with Disambiguation)

```mermaid
sequenceDiagram
  participant User
  participant SP as Side Panel
  participant SW as Service Worker
  participant CS as Content Script
  User->>SP: "click submit"
  SP->>SW: VOICE_TRANSCRIPT
  SW->>SW: Naive Bayes + Slot Extractor -> click(target="submit")
  SW->>CS: EXECUTE_ACTION
  CS->>CS: scanDOM() + rankElementsHybrid()
  alt Multiple close matches within margin
    CS->>User: Show numbered badges 1..N + warning toast
    CS-->>SW: disambiguation=true
    SW-->>SP: Speak "I found N matches. Say click number 1 through N."
  else Clear winner & safe
    CS->>CS: scrollIntoView() + click()
    CS-->>SW: ok=true
    SW-->>SP: Speak "Clicked submit"
  end
```
