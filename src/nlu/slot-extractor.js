import { normalizeUtterance } from './rule-classifier.js';

const NUMBER_WORDS = {
  zero: 0, one: 1, first: 1, '1st': 1, two: 2, second: 2, '2nd': 2, three: 3, third: 3, '3rd': 3,
  four: 4, fourth: 4, '4th': 4, five: 5, fifth: 5, '5th': 5, six: 6, sixth: 6,
  seven: 7, seventh: 7, eight: 8, eighth: 8, nine: 9, ninth: 9,
  ten: 10, tenth: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
  fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20
};

const KNOWN_SITE_DOMAINS = {
  google: 'https://www.google.com',
  youtube: 'https://www.youtube.com',
  wikipedia: 'https://www.wikipedia.org',
  github: 'https://github.com',
  reddit: 'https://www.reddit.com',
  amazon: 'https://www.amazon.com',
  gmail: 'https://mail.google.com',
  bbc: 'https://www.bbc.com'
};

export function extractNumber(text) {
  if (!text) return null;
  const digitMatch = text.match(/\b(\d+)\b/);
  if (digitMatch) return Number.parseInt(digitMatch[1], 10);

  const tokens = text.toLowerCase().split(/\s+/);
  for (const tok of tokens) {
    if (Object.hasOwn(NUMBER_WORDS, tok)) {
      return NUMBER_WORDS[tok];
    }
  }
  return null;
}

export function normalizeUrlSlot(raw) {
  if (!raw) return null;
  let cleaned = raw
    .trim()
    .replace(/\s+dot\s+/gi, '.')
    .replace(/\s+slash\s+/gi, '/')
    .replace(/\s+/g, '');

  const lower = cleaned.toLowerCase();
  if (Object.hasOwn(KNOWN_SITE_DOMAINS, lower)) {
    return KNOWN_SITE_DOMAINS[lower];
  }
  if (/^https?:\/\//i.test(cleaned)) {
    return cleaned;
  }
  if (/^[a-z0-9-]+(\.[a-z]{2,})+(\/.*)?$/i.test(cleaned)) {
    return `https://${cleaned}`;
  }
  return `https://www.${cleaned}.com`;
}

/**
 * Extract structured slots from a spoken command given its predicted intent.
 * @param {string} transcript
 * @param {string} intent
 * @returns {{ target: string|null, text: string|null, url: string|null, number: number|null, direction: string|null }}
 */
export function extractSlots(transcript, intent) {
  const norm = normalizeUtterance(transcript);
  const slots = {
    target: null,
    text: null,
    url: null,
    number: extractNumber(norm),
    direction: null
  };

  if (!norm) return slots;

  switch (intent) {
    case 'scroll_down':
      slots.direction = 'down';
      break;
    case 'scroll_up':
      slots.direction = 'up';
      break;
    case 'scroll_top':
      slots.direction = 'top';
      break;
    case 'scroll_bottom':
      slots.direction = 'bottom';
      break;
    case 'go_back':
      slots.direction = 'back';
      break;
    case 'go_forward':
      slots.direction = 'forward';
      break;
    case 'next_tab':
      slots.direction = 'next';
      break;
    case 'prev_tab':
      slots.direction = 'prev';
      break;
    case 'zoom_in':
      slots.direction = 'in';
      break;
    case 'zoom_out':
      slots.direction = 'out';
      break;

    case 'go_to_section': {
      const m = norm.match(/^(?:go\s+to|jump\s+to|scroll\s+to|skip\s+to)\s+(?:the\s+)?(.+)$/);
      slots.target = (m ? m[1] : norm).replace(/\s+section$/i, '').trim() || null;
      break;
    }

    case 'open_url': {
      const m = norm.match(/^(?:go\s+to|open|opn|visit|navigate\s+to|browse\s+to|load|take\s+me\s+to)\s+(.+)$/);
      const rawSite = m ? m[1] : norm;
      slots.url = normalizeUrlSlot(rawSite);
      break;
    }

    case 'search': {
      const m = norm.match(/^(?:search|serch|look\s+up|find|google)\s+(?:for\s+)?(.+)$/);
      let q = m ? m[1].trim() : norm;
      const playSuffix = /\s+and\s+(?:play|open(?:\s+the\s+first\s+result)?)$/i;
      if (playSuffix.test(q)) {
        q = q.replace(playSuffix, '').trim();
        slots.autoPlayFirst = true;
      }
      slots.text = q;
      break;
    }

    case 'play_media': {
      const m = norm.match(/^(?:play|watch|listen\s+to)\s+(.+)$/);
      const rawTarget = (m ? m[1] : norm).trim();
      const ordinalMatch = rawTarget.match(/\b(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th)\b/i);
      if (ordinalMatch) {
        slots.number = NUMBER_WORDS[ordinalMatch[1].toLowerCase()] || 1;
      }
      slots.target = rawTarget;
      break;
    }

    case 'type_text': {
      // Handle "type <text> into/in <target>"
      const intoMatch = norm.match(/^(?:type|tyep|enter|write|input|dictate)\s+(.+?)\s+(?:into|in)\s+(?:the\s+)?(.+)$/);
      if (intoMatch) {
        slots.text = intoMatch[1].trim();
        slots.target = intoMatch[2].trim();
      } else {
        const m = norm.match(/^(?:type|tyep|enter|write|input|dictate)\s+(.+)$/);
        slots.text = m ? m[1].trim() : norm;
      }
      break;
    }

    case 'focus': {
      const m = norm.match(/^(?:focus|focuz|select|highlight|put\s+(?:focus|cursor)\s+on)\s+(?:on\s+)?(?:the\s+)?(.+)$/);
      slots.target = (m ? m[1] : norm).replace(/\s+(?:field|box|input)$/i, '').trim() || null;
      break;
    }

    case 'click': {
      const m = norm.match(/^(?:click|clik|tap|press|select|choose|hit|activate|open|go\s+to)\s+(?:on\s+)?(?:the\s+)?(.+)$/);
      let target = (m ? m[1] : norm)
        .replace(/\s+(?:button|link|icon|tab|item|element)$/i, '')
        .trim();
      const numOnly = target.match(/^(?:number|item|#)?\s*(\d+)$/);
      if (numOnly) {
        slots.number = Number.parseInt(numOnly[1], 10);
      } else {
        // Also support spoken ordinals/numbers in "click number five" / "click third"
        const numWordMatch = target.match(/^(?:number|item)\s+([a-z]+)$/);
        if (numWordMatch && Object.hasOwn(NUMBER_WORDS, numWordMatch[1])) {
          slots.number = NUMBER_WORDS[numWordMatch[1]];
          target = String(slots.number);
        }
      }
      slots.target = target || null;
      break;
    }

    default:
      break;
  }

  return slots;
}
