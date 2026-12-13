/**
 * Canonical intent definitions for VoiceNav.
 * Each intent includes a human-readable description, expected slots, and example utterances.
 */

export const INTENTS = [
  {
    name: 'scroll_down',
    description: 'Scroll down the current page by ~80% of the viewport height.',
    slots: ['direction', 'number'],
    examples: ['scroll down', 'page down', 'go down', 'scroll lower', 'move down a bit']
  },
  {
    name: 'scroll_up',
    description: 'Scroll up the current page by ~80% of the viewport height.',
    slots: ['direction', 'number'],
    examples: ['scroll up', 'page up', 'go up', 'scroll higher', 'move up']
  },
  {
    name: 'scroll_top',
    description: 'Scroll immediately to the top of the page.',
    slots: ['direction'],
    examples: ['scroll to top', 'go to top', 'back to top', 'top of page']
  },
  {
    name: 'scroll_bottom',
    description: 'Scroll immediately to the bottom of the page.',
    slots: ['direction'],
    examples: ['scroll to bottom', 'go to bottom', 'bottom of page', 'scroll to the end']
  },
  {
    name: 'go_back',
    description: 'Navigate back in browser tab history.',
    slots: ['direction'],
    examples: ['go back', 'previous page', 'back', 'navigate back']
  },
  {
    name: 'go_forward',
    description: 'Navigate forward in browser tab history.',
    slots: ['direction'],
    examples: ['go forward', 'next page', 'forward', 'navigate forward']
  },
  {
    name: 'reload',
    description: 'Reload the current web page.',
    slots: [],
    examples: ['reload', 'refresh', 'reload page', 'refresh this tab']
  },
  {
    name: 'new_tab',
    description: 'Open a new browser tab.',
    slots: [],
    examples: ['new tab', 'open a new tab', 'create new tab']
  },
  {
    name: 'close_tab',
    description: 'Close the active browser tab.',
    slots: [],
    examples: ['close tab', 'close this tab', 'shut tab']
  },
  {
    name: 'next_tab',
    description: 'Switch to the next tab to the right.',
    slots: ['direction'],
    examples: ['next tab', 'switch to next tab', 'tab right']
  },
  {
    name: 'prev_tab',
    description: 'Switch to the previous tab to the left.',
    slots: ['direction'],
    examples: ['previous tab', 'prev tab', 'last tab', 'tab left']
  },
  {
    name: 'open_url',
    description: 'Navigate the current tab to a spoken URL or website name.',
    slots: ['url'],
    examples: ['go to youtube.com', 'open wikipedia.org', 'visit github.com', 'navigate to google.com']
  },
  {
    name: 'click',
    description: 'Click a link, button, or numbered overlay element by name or index.',
    slots: ['target', 'number'],
    examples: ['click login', 'click sign in', 'press submit button', 'click number 5']
  },
  {
    name: 'type_text',
    description: 'Type dictated text into the focused input or a named field.',
    slots: ['text', 'target'],
    examples: ['type hello world', 'enter my email', 'type laptop into search box']
  },
  {
    name: 'search',
    description: 'Search for a query using the page search box or default search engine.',
    slots: ['text'],
    examples: ['search for running shoes', 'search artificial intelligence', 'look up weather']
  },
  {
    name: 'submit',
    description: 'Submit the currently focused form or press Enter.',
    slots: [],
    examples: ['submit', 'submit form', 'press enter', 'send form']
  },
  {
    name: 'read_page',
    description: 'Read the main content of the current page aloud using TTS.',
    slots: [],
    examples: ['read page', 'read this page aloud', 'read article', 'start reading']
  },
  {
    name: 'stop_reading',
    description: 'Stop text-to-speech playback immediately.',
    slots: [],
    examples: ['stop reading', 'be quiet', 'mute speech', 'silence']
  },
  {
    name: 'zoom_in',
    description: 'Increase browser tab zoom level.',
    slots: ['direction'],
    examples: ['zoom in', 'make text bigger', 'increase zoom', 'enlarge page']
  },
  {
    name: 'zoom_out',
    description: 'Decrease browser tab zoom level.',
    slots: ['direction'],
    examples: ['zoom out', 'make text smaller', 'decrease zoom', 'shrink page']
  },
  {
    name: 'help',
    description: 'Show available voice commands and contextual tips.',
    slots: [],
    examples: ['help', 'what can I say', 'show commands', 'list commands']
  },
  {
    name: 'stop_listening',
    description: 'Stop voice recognition.',
    slots: [],
    examples: ['stop listening', 'turn off mic', 'pause listening', 'goodbye voicenav']
  },
  {
    name: 'show_numbers',
    description: 'Display numbered overlay badges on visible actionable elements.',
    slots: [],
    examples: ['show numbers', 'number elements', 'show labels', 'display numbers']
  },
  {
    name: 'hide_numbers',
    description: 'Remove numbered overlay badges from the page.',
    slots: [],
    examples: ['hide numbers', 'clear numbers', 'remove labels', 'close numbers']
  },
  {
    name: 'focus',
    description: 'Focus an input field or named control without clicking a link.',
    slots: ['target'],
    examples: ['focus search box', 'focus email field', 'go to search bar']
  },
  {
    name: 'go_to_section',
    description: 'Scroll smoothly to a named page section or heading.',
    slots: ['target'],
    examples: ['go to the reviews section', 'jump to pricing', 'scroll to FAQ']
  },
  {
    name: 'undo',
    description: 'Undo the last scroll or page navigation action.',
    slots: [],
    examples: ['undo', 'undo last scroll', 'undo navigation']
  },
  {
    name: 'play_media',
    description: 'Play a video/song on the page or search and play it.',
    slots: ['target', 'number'],
    examples: ['play the first video', 'play this song', 'play haal e dil']
  }
];

export const INTENT_MAP = Object.fromEntries(INTENTS.map((item) => [item.name, item]));
export const INTENT_NAMES = INTENTS.map((item) => item.name);
