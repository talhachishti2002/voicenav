/**
 * High-Level LLM Agent Planner (Phase 7+).
 * Supports Google Gemini (2.5 Pro / 2.5 Flash), OpenAI (GPT-4o / GPT-4.1),
 * Anthropic Claude (Sonnet 4), and Local Ollama / OpenAI-compatible endpoints.
 * Always enforces strict JSON schema validation before executing any action.
 */

const ALLOWED_ACTION_TYPES = new Set([
  'click',
  'type',
  'focus',
  'submit',
  'scroll',
  'go_to_section',
  'open_url',
  'go_back',
  'go_forward',
  'reload',
  'new_tab',
  'close_tab',
  'next_tab',
  'prev_tab',
  'zoom_in',
  'zoom_out',
  'show_numbers',
  'hide_numbers',
  'read_page',
  'speak_answer'
]);

const DEFAULT_MODELS = {
  gemini: 'gemini-2.5-pro',
  openai: 'gpt-4o',
  anthropic: 'claude-sonnet-4-20250514',
  ollama: 'qwen2.5:3b'
};

export function buildCompactElementList(descriptors, limit = 120) {
  const sorted = [...(descriptors || [])].sort((a, b) => Number(b.inViewport) - Number(a.inViewport));
  return sorted
    .slice(0, limit)
    .map((d) => {
      const label = (d.text || d.ariaLabel || d.labelText || d.placeholder || d.title || d.alt || '').slice(0, 80);
      const item = {
        id: d.id,
        tag: d.tag,
        role: d.role || d.type || d.tag,
        text: label
      };
      if (d.inViewport === false) item.offscreen = true;
      if (d.href && d.href.length <= 80 && !d.href.startsWith('javascript:')) item.href = d.href;
      return item;
    })
    .filter((item) => item.text || ['input', 'textarea', 'select'].includes(item.tag));
}

export function parseJsonPlan(rawText) {
  if (typeof rawText === 'object' && rawText !== null) return rawText;
  if (typeof rawText !== 'string') throw new Error('LLM response was not text');

  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  return JSON.parse(cleaned);
}

/**
 * Strictly validate an LLM-proposed action plan against allowed schemas and known element IDs.
 * Never executes unvalidated model output.
 */
export function validateActionPlan(rawTextOrObj, validDescriptors = [], validSections = []) {
  const plan = parseJsonPlan(rawTextOrObj);
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.actions)) {
    throw new Error('Plan must be an object with an "actions" array');
  }
  if (plan.actions.length === 0 || plan.actions.length > 8) {
    throw new Error('Plan must contain between 1 and 8 actions');
  }

  const validIdSet = new Set(validDescriptors.map((d) => d.id));
  const validSecSet = new Set(validSections.map((s) => s.id));
  const validated = [];

  for (const act of plan.actions) {
    if (!act || typeof act !== 'object' || !ALLOWED_ACTION_TYPES.has(act.type)) {
      throw new Error(`Unsupported or invalid action type: ${act?.type}`);
    }

    const cleanAction = { type: act.type };

    if (['click', 'type', 'focus'].includes(act.type)) {
      if (!Number.isInteger(act.id) || (validIdSet.size > 0 && !validIdSet.has(act.id))) {
        throw new Error(`Invalid target element id "${act.id}" for action "${act.type}"`);
      }
      cleanAction.id = act.id;
    }

    if (act.type === 'type') {
      if (typeof act.text !== 'string' || !act.text.trim() || act.text.length > 500) {
        throw new Error('Action "type" requires a non-empty string "text" <= 500 chars');
      }
      cleanAction.text = act.text;
    }

    if (act.type === 'scroll') {
      const dir = String(act.direction || 'down').toLowerCase();
      if (!['up', 'down', 'top', 'bottom'].includes(dir)) {
        throw new Error(`Invalid scroll direction: ${dir}`);
      }
      cleanAction.direction = dir;
    }

    if (act.type === 'go_to_section') {
      if (Number.isInteger(act.sectionId) && (validSecSet.size === 0 || validSecSet.has(act.sectionId))) {
        cleanAction.sectionId = act.sectionId;
      } else if (typeof act.target === 'string' && act.target.trim()) {
        cleanAction.target = act.target.trim().slice(0, 100);
      } else {
        throw new Error('Action "go_to_section" requires valid "sectionId" or "target"');
      }
    }

    if (act.type === 'open_url') {
      if (typeof act.url !== 'string' || !/^https?:\/\//i.test(act.url)) {
        throw new Error('Action "open_url" requires a safe http(s) URL');
      }
      cleanAction.url = act.url;
    }

    if (act.type === 'speak_answer') {
      if (typeof act.text !== 'string' || !act.text.trim()) {
        throw new Error('Action "speak_answer" requires non-empty "text"');
      }
      cleanAction.text = act.text.trim().slice(0, 500);
    }

    validated.push(cleanAction);
  }

  return {
    actions: validated,
    reply: typeof plan.reply === 'string' ? plan.reply.trim().slice(0, 240) : ''
  };
}

function buildPlannerPrompt(transcript, compactElements, pageContext = {}) {
  const {
    url = '',
    title = '',
    sections = [],
    pageSnippet = '',
    recentHistory = []
  } = pageContext;

  const compactSections = (sections || []).slice(0, 20).map((s) => ({ id: s.id, tag: s.tag, text: s.text }));
  const compactHistory = (recentHistory || []).slice(0, 4).map((h) => `${h.text} -> ${h.intent}`);

  return [
    'You are VoiceNav, a high-level AI browser navigation agent.',
    'Convert the user\'s spoken command into a safe, minimal JSON action plan.',
    'Respond ONLY with raw JSON matching this schema:',
    '{"reply":"short confirmation (optional)","actions":[{"type":"click|type|focus|submit|scroll|go_to_section|open_url|go_back|go_forward|reload|new_tab|close_tab|next_tab|prev_tab|zoom_in|zoom_out|show_numbers|hide_numbers|read_page|speak_answer","id":12,"text":"...","direction":"down|up|top|bottom","sectionId":1,"target":"...","url":"https://..."}]}',
    'Rules:',
    '- Pick exact element "id" values from Visible Elements when clicking, focusing, or typing.',
    '- For searching on the current page: emit a "type" action on the search input id, then a "submit" action (or click the search button).',
    '- For questions about the page ("what is this", "summarize"), emit {"type":"speak_answer","text":"..."} using Page Snippet.',
    '- Never invent ids. Never output markdown or prose outside JSON.',
    url ? `Page URL: ${url}` : '',
    title ? `Page Title: ${title}` : '',
    compactHistory.length ? `Recent commands: ${JSON.stringify(compactHistory)}` : '',
    compactSections.length ? `Page sections: ${JSON.stringify(compactSections)}` : '',
    pageSnippet ? `Page snippet: ${JSON.stringify(pageSnippet.slice(0, 500))}` : '',
    `User command: ${JSON.stringify(transcript)}`,
    `Visible elements: ${JSON.stringify(compactElements)}`
  ].filter(Boolean).join('\n');
}

/**
 * Call Gemini, OpenAI, Anthropic, or Local Ollama / OpenAI-compatible API with timeout
 * and return a strict schema-validated action plan.
 */
export async function planWithLLM(transcript, descriptors, options = {}) {
  const {
    provider = 'gemini',
    model = '',
    endpoint = 'http://localhost:11434/v1/chat/completions',
    apiKey = '',
    timeoutMs = 15000,
    fetchImpl = globalThis.fetch,
    pageContext = {}
  } = options;

  if (provider !== 'ollama' && !apiKey) {
    throw new Error('No LLM API key configured in Options.');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch API unavailable.');
  }

  const chosenModel = (model || DEFAULT_MODELS[provider] || DEFAULT_MODELS.gemini).trim();
  const compactElements = buildCompactElementList(descriptors);
  const prompt = buildPlannerPrompt(transcript, compactElements, pageContext);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let rawText = '';

    if (provider === 'openai' || provider === 'ollama') {
      const targetUrl = provider === 'ollama'
        ? (endpoint || 'http://localhost:11434/v1/chat/completions')
        : 'https://api.openai.com/v1/chat/completions';

      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

      const body = {
        model: chosenModel,
        temperature: 0,
        messages: [
          { role: 'system', content: 'You output strictly valid JSON action plans.' },
          { role: 'user', content: prompt }
        ]
      };
      if (provider === 'openai') {
        body.response_format = { type: 'json_object' };
      }

      const res = await fetchImpl(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal
      });
      if (!res.ok) {
        const hint = provider === 'ollama' && res.status === 403
          ? ' (Start Ollama with OLLAMA_ORIGINS=* to allow extension requests)'
          : '';
        throw new Error(`${provider} API error (${res.status})${hint}`);
      }
      const data = await res.json();
      rawText = data.choices?.[0]?.message?.content || '';
    } else if (provider === 'anthropic') {
      const res = await fetchImpl('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true'
        },
        body: JSON.stringify({
          model: chosenModel,
          max_tokens: 512,
          temperature: 0,
          messages: [{ role: 'user', content: prompt }]
        }),
        signal: controller.signal
      });
      if (!res.ok) throw new Error(`Anthropic API error (${res.status})`);
      const data = await res.json();
      rawText = data.content?.[0]?.text || '';
    } else {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json'
          }
        }),
        signal: controller.signal
      });
      if (!res.ok) throw new Error(`Gemini API error (${res.status})`);
      const data = await res.json();
      rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    }

    const plan = validateActionPlan(rawText, descriptors, pageContext.sections || []);
    return { ok: true, plan, provider, model: chosenModel };
  } catch (err) {
    if (err.name === 'AbortError') {
      return { ok: false, error: `LLM request timed out after ${timeoutMs}ms` };
    }
    return { ok: false, error: err.message };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Heuristic check for multi-step or complex natural commands that benefit from a high-level LLM.
 */
export function isMultiStepCommand(transcript) {
  if (!transcript || typeof transcript !== 'string') return false;
  return /\b(?:and\s+(?:then\s+)?(?:click|open|select|submit|press|type|go\s+to|search|scroll)|then\s+(?:click|open|submit))\b/i.test(transcript);
}

export function isComplexOrConversationalCommand(transcript) {
  if (!transcript || typeof transcript !== 'string') return false;
  const trimmed = transcript.trim();
  if (isMultiStepCommand(trimmed)) return true;
  if (/^(?:what|who|where|when|why|how|summarize|explain|tell\s+me|find\s+the\s+(?:first|second|third|best|cheapest|latest))\b/i.test(trimmed)) {
    return true;
  }
  if (/\b(?:first|second|third|fourth|fifth|last)\s+(?:result|link|video|item|article|product|button)\b/i.test(trimmed)) {
    return true;
  }
  return trimmed.split(/\s+/).length >= 7;
}
