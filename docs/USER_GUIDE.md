# VoiceNav User Guide & Command Reference

## Getting Started

1. Click the **VoiceNav** extension icon in Chrome's toolbar (or press **`Alt+Shift+V`**) to open the side panel.
2. Click **Start Listening** and grant microphone access when Chrome prompts (only required once).
3. Speak any command naturally—or type commands into the quick command input bar inside the side panel.

## Full Command Reference (English)

| Intent | Spoken Examples | What It Does |
| :--- | :--- | :--- |
| `scroll_down` | `"scroll down"`, `"page down"`, `"go lower"` | Smoothly scrolls down ~80% of viewport height (configurable). |
| `scroll_up` | `"scroll up"`, `"page up"`, `"go higher"` | Smoothly scrolls up ~80% of viewport height. |
| `scroll_top` | `"scroll to top"`, `"back to top"` | Scrolls smoothly to the top of the page. |
| `scroll_bottom` | `"scroll to bottom"`, `"go to footer"` | Scrolls smoothly to the bottom of the page. |
| `undo` | `"undo"`, `"undo last scroll"` | Restores previous scroll position (or navigates back). |
| `go_back` | `"go back"`, `"previous page"` | Navigates back in tab history. |
| `go_forward` | `"go forward"`, `"next page"` | Navigates forward in tab history. |
| `reload` | `"reload page"`, `"refresh"` | Reloads the current tab. |
| `new_tab` | `"new tab"`, `"open a new tab"` | Opens a new browser tab. |
| `close_tab` | `"close tab"`, `"close this tab"` | Closes the active browser tab. |
| `next_tab` | `"next tab"`, `"tab right"` | Switches to the next tab in the window. |
| `prev_tab` | `"previous tab"`, `"tab left"` | Switches to the previous tab in the window. |
| `open_url` | `"go to youtube.com"`, `"open github"` | Navigates the active tab to the spoken website. |
| `show_numbers` | `"show numbers"`, `"label links"` | Overlays numbered badges on all visible clickable elements. |
| `hide_numbers` | `"hide numbers"`, `"clear overlays"` | Removes numbered overlay badges from the page. |
| `click` | `"click login"`, `"click number 5"` | Clicks a control by fuzzy/semantic name or overlay badge number. |
| `focus` | `"focus search box"`, `"focus email"` | Focuses a named input field without clicking links. |
| `type_text` | `"type hello world"`, `"type shoes into search"` | Types text into the focused field or named target field. |
| `search` | `"search for running shoes"` | Fills the site's search bar and submits (or searches Google). |
| `submit` | `"submit form"`, `"press enter"` | Submits the active form or dispatches Enter. |
| `go_to_section` | `"go to the reviews section"`, `"jump to pricing"` | Scrolls smoothly to the matching heading or page section. |
| `read_page` | `"read page"`, `"read article aloud"` | Reads the main text of the page aloud using TTS. |
| `stop_reading` | `"stop reading"`, `"silence"` | Stops TTS playback immediately. |
| `zoom_in` | `"zoom in"`, `"make text bigger"` | Increases tab zoom by 15%. |
| `zoom_out` | `"zoom out"`, `"make text smaller"` | Decreases tab zoom by 15%. |
| `help` | `"help"`, `"what can I say"` | Shows contextual page tips and the command cheat sheet. |
| `stop_listening` | `"stop listening"`, `"mic off"` | Pauses speech recognition. |

## Urdu (`ur-PK`) & Roman-Urdu Support

Switch **Speech Recognition Language** to `ur-PK` in Settings (`⚙`) to speak Urdu commands:
- **Scroll:** `نیچے جاؤ` / `neeche jao` (scroll down), `اوپر جاؤ` / `oopar jao` (scroll up)
- **Navigation:** `واپس جاؤ` / `wapas jao` (go back), `آگے جاؤ` / `aage jao` (go forward), `تازہ کریں` (reload)
- **Tabs:** `نیا ٹیب` / `naya tab` (new tab), `ٹیب بند کریں` / `tab band karo` (close tab)
- **Overlays & Actions:** `نمبر دکھاؤ` / `number dikhao`, `نمبر چھپاؤ`, `کلک <target>`, `تلاش کریں <query>`, `پڑھو`, `پڑھنا بند کرو`, `مدد`

## Safety Rule (Destructive Actions)

VoiceNav **never** clicks or submits elements matching destructive patterns (such as `Delete Account`, `Pay Now`, `Confirm Purchase`, `Place Order`, `Checkout`) without confirmation. When triggered, VoiceNav announces a warning and waits for you to say **`"confirm"`** (or **`"cancel"`**).

## Troubleshooting

- **Microphone Permission Denied:** Open `chrome://settings/content/microphone` or click the site settings icon in Chrome to allow microphone access for VoiceNav.
- **`chrome://` Pages:** Chrome restricts extensions from scripting internal browser pages (`chrome://`, Chrome Web Store). Navigate to any regular website (`https://...`).
- **Semantic AI Slow First Load:** Toggling **Semantic AI** downloads quantized `Xenova/all-MiniLM-L6-v2` (~23 MB) once and caches it locally in Chrome's Cache Storage.
