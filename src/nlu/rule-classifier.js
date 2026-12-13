/**
 * Rule-based baseline intent classifier using normalized regex and keyword rules.
 * Ordered from most specific patterns to general patterns to avoid collisions.
 */

import { mapUrduCommand } from './urdu-mapper.js';

export function normalizeUtterance(text) {
  if (!text || typeof text !== 'string') return '';
  const mapped = mapUrduCommand(text);
  return mapped
    .toLowerCase()
    .trim()
    .replace(/[?!.,;]+$/g, '')
    .replace(/^(?:hey\s+voicenav|voicenav|please|can you|could you|would you)[,\s]+/i, '')
    .replace(/\s+(?:please|now)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const RULE_TABLE = [
  // Stop/control commands first so they don't collide with generic verbs
  {
    intent: 'stop_listening',
    patterns: [
      { re: /^(?:stop|pause|disable|turn off)\s+(?:listening|microphone|mic|voice)$/, score: 0.96 },
      { re: /^(?:mic off|mute mic|sleep|goodbye voicenav)$/, score: 0.92 }
    ]
  },
  {
    intent: 'stop_reading',
    patterns: [
      { re: /^(?:stop|pause|cancel|end)\s+(?:reading|speaking|speech|voiceover|tts)$/, score: 0.96 },
      { re: /^(?:be quiet|shut up|silence|stop talking)$/, score: 0.9 }
    ]
  },
  {
    intent: 'read_page',
    patterns: [
      { re: /^(?:read|speak)\s+(?:the\s+|this\s+)?(?:page|article|content|text)(?:\s+aloud)?$/, score: 0.95 },
      { re: /^(?:start\s+reading|read\s+aloud|read\s+to\s+me)$/, score: 0.92 }
    ]
  },
  // Scroll extremes before general scroll_up / scroll_down
  {
    intent: 'scroll_top',
    patterns: [
      { re: /^(?:scroll|go|jump|back)\s+(?:to\s+)?(?:the\s+)?top(?:\s+of\s+(?:the\s+)?page)?$/, score: 0.96 },
      { re: /^(?:top\s+of\s+(?:the\s+)?page|page\s+top|to\s+the\s+top)$/, score: 0.91 }
    ]
  },
  {
    intent: 'scroll_bottom',
    patterns: [
      { re: /^(?:scroll|go|jump)\s+(?:to\s+)?(?:the\s+)?(?:bottom|end)(?:\s+of\s+(?:the\s+)?page)?$/, score: 0.96 },
      { re: /^(?:bottom\s+of\s+(?:the\s+)?page|page\s+bottom|to\s+the\s+bottom)$/, score: 0.91 }
    ]
  },
  {
    intent: 'scroll_down',
    patterns: [
      { re: /^(?:scroll|move|go|page)\s+down(?:\s+.*)?$/, score: 0.94 },
      { re: /^(?:scroll\s+lower|down\s+a\s+bit|next\s+screen)$/, score: 0.85 }
    ]
  },
  {
    intent: 'scroll_up',
    patterns: [
      { re: /^(?:scroll|move|go|page)\s+up(?:\s+.*)?$/, score: 0.94 },
      { re: /^(?:scroll\s+higher|up\s+a\s+bit|previous\s+screen)$/, score: 0.85 }
    ]
  },
  // Tabs
  {
    intent: 'new_tab',
    patterns: [
      { re: /^(?:open\s+(?:a\s+)?)?new\s+tab$/, score: 0.96 },
      { re: /^(?:create|make)\s+(?:a\s+)?(?:new\s+)?tab$/, score: 0.9 }
    ]
  },
  {
    intent: 'close_tab',
    patterns: [
      { re: /^(?:close|shut)\s+(?:this\s+|current\s+|the\s+)?tab$/, score: 0.96 }
    ]
  },
  {
    intent: 'next_tab',
    patterns: [
      { re: /^(?:switch\s+to\s+|go\s+to\s+)?next\s+tab$/, score: 0.96 },
      { re: /^(?:tab\s+right|right\s+tab)$/, score: 0.88 }
    ]
  },
  {
    intent: 'prev_tab',
    patterns: [
      { re: /^(?:switch\s+to\s+|go\s+to\s+)?(?:previous|prev|last)\s+tab$/, score: 0.96 },
      { re: /^(?:tab\s+left|left\s+tab)$/, score: 0.88 }
    ]
  },
  // Browser history & reload
  {
    intent: 'go_back',
    patterns: [
      { re: /^(?:go|navigate|move)\s+back(?:\s+a\s+page)?$/, score: 0.95 },
      { re: /^(?:back|previous\s+page|last\s+page)$/, score: 0.88 }
    ]
  },
  {
    intent: 'go_forward',
    patterns: [
      { re: /^(?:go|navigate|move)\s+forward(?:\s+a\s+page)?$/, score: 0.95 },
      { re: /^(?:forward|next\s+page)$/, score: 0.88 }
    ]
  },
  {
    intent: 'reload',
    patterns: [
      { re: /^(?:reload|refresh)(?:\s+(?:this\s+|the\s+)?(?:page|tab|site))?$/, score: 0.95 }
    ]
  },
  // Zoom
  {
    intent: 'zoom_in',
    patterns: [
      { re: /^zoom\s+in(?:\s+.*)?$/, score: 0.96 },
      { re: /^(?:increase\s+zoom|make\s+(?:text|page|font)\s+(?:bigger|larger)|enlarge\s+page)$/, score: 0.88 }
    ]
  },
  {
    intent: 'zoom_out',
    patterns: [
      { re: /^zoom\s+out(?:\s+.*)?$/, score: 0.96 },
      { re: /^(?:decrease\s+zoom|make\s+(?:text|page|font)\s+smaller|shrink\s+page)$/, score: 0.88 }
    ]
  },
  // Undo
  {
    intent: 'undo',
    patterns: [
      { re: /^(?:undo|undo\s+(?:that|last|last\s+scroll|last\s+action|navigation)|revert)$/, score: 0.96 }
    ]
  },
  // Help
  {
    intent: 'help',
    patterns: [
      { re: /^(?:help|help\s+me|what\s+can\s+i\s+say|show\s+commands|list\s+commands|commands)$/, score: 0.95 }
    ]
  },
  // Numbered overlays
  {
    intent: 'show_numbers',
    patterns: [
      { re: /^(?:show|display|turn on)\s+(?:the\s+)?(?:numbers|labels|badges|overlays|hints)$/, score: 0.96 },
      { re: /^(?:number\s+(?:elements|links|buttons)|label\s+page)$/, score: 0.92 }
    ]
  },
  {
    intent: 'hide_numbers',
    patterns: [
      { re: /^(?:hide|clear|remove|close|turn off)\s+(?:the\s+)?(?:numbers|labels|badges|overlays|hints)$/, score: 0.96 }
    ]
  },
  // Focus field
  {
    intent: 'focus',
    patterns: [
      { re: /^focus\s+(?:on\s+)?(?:the\s+)?(.+)$/, score: 0.93 }
    ]
  },
  // Submit / press enter
  {
    intent: 'submit',
    patterns: [
      { re: /^(?:submit|submit\s+(?:the\s+)?form|send\s+form|press\s+enter|hit\s+enter)$/, score: 0.94 }
    ]
  },
  // Play media / video / song (before generic search or click)
  {
    intent: 'play_media',
    patterns: [
      { re: /^(?:play|watch|listen\s+to)\s+(.+)$/, score: 0.94 },
      { re: /^(?:the\s+)?(?:first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th)\s+(?:song|video|result|link|item|one)$/, score: 0.92 }
    ]
  },
  // Search
  {
    intent: 'search',
    patterns: [
      { re: /^(?:search|look\s+up|find|google)\s+(?:for\s+)?(.+)$/, score: 0.91 }
    ]
  },
  // Type text
  {
    intent: 'type_text',
    patterns: [
      { re: /^(?:type|enter|write|input|dictate)\s+(.+)$/, score: 0.91 }
    ]
  },
  // Section navigation
  {
    intent: 'go_to_section',
    patterns: [
      { re: /^(?:go\s+to|jump\s+to|scroll\s+to|skip\s+to)\s+(?:the\s+)?(.+?)\s+section$/, score: 0.95 },
      { re: /^(?:jump\s+to|skip\s+to)\s+(?:the\s+)?(.+)$/, score: 0.86 }
    ]
  },
  // Open URL ONLY when target looks like a domain, URL, or well-known external site.
  // Otherwise "go to login" or "open cart" should target elements/sections on the current page.
  {
    intent: 'open_url',
    patterns: [
      { re: /^(?:go\s+to|open|visit|navigate\s+to|browse\s+to|load)\s+(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z]{2,})+(?:\/\S*)?$/, score: 0.96 },
      { re: /^(?:go\s+to|open|visit|navigate\s+to|browse\s+to|load)\s+[a-z0-9-]+\s+dot\s+(?:com|org|net|edu|io|dev|pk|uk)$/, score: 0.95 },
      { re: /^(?:go\s+to|open|visit|navigate\s+to)\s+(?:google|youtube|wikipedia|github|reddit|amazon|gmail|bbc)$/, score: 0.93 }
    ]
  },
  // Click element
  {
    intent: 'click',
    patterns: [
      { re: /^(?:click|tap|press|select|choose|hit|activate)\s+(?:on\s+)?(?:the\s+)?(.+)$/, score: 0.93 },
      { re: /^(?:go\s+to|open)\s+(?:the\s+)?(.+)$/, score: 0.84 }
    ]
  }
];

/**
 * Classify an utterance with the rule-based baseline.
 * @param {string} transcript
 * @returns {{ intent: string, confidence: number, source: string, normalized: string }}
 */
export function classifyRule(transcript) {
  const normalized = normalizeUtterance(transcript);
  if (!normalized) {
    return { intent: 'unknown', confidence: 0, source: 'rule', normalized: '' };
  }

  for (const rule of RULE_TABLE) {
    for (const { re, score } of rule.patterns) {
      if (re.test(normalized)) {
        return {
          intent: rule.intent,
          confidence: score,
          source: 'rule',
          normalized
        };
      }
    }
  }

  // Fallback keyword heuristics with lower confidence
  if (/\bscroll\b/.test(normalized) && /\bdown\b/.test(normalized)) {
    return { intent: 'scroll_down', confidence: 0.65, source: 'rule', normalized };
  }
  if (/\bscroll\b/.test(normalized) && /\bup\b/.test(normalized)) {
    return { intent: 'scroll_up', confidence: 0.65, source: 'rule', normalized };
  }

  return { intent: 'unknown', confidence: 0, source: 'rule', normalized };
}
