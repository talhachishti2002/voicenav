/**
 * Optional LLM Fallback Planner (Phase 7).
 * Only runs when explicitly enabled by the user with their own locally stored API key.
 * Requests a strict JSON action plan and validates its schema before execution.
 */

const ALLOWED_ACTION_TYPES = new Set([
  'click',
  'type',
  'focus',
  'submit',
  'scroll',
  'open_url',
  'go_back',
  'read_page'
]);

export function buildCompactElementList(descriptors, limit = 60) {
  return (descriptors || [])
    .slice(0, limit)
    .map((d) => ({
      id: d.id,
      tag: d.tag,
      role: d.role || d.type || d.tag,
      text: (d.text || d.ariaLabel || d.labelText || d.placeholder || d.title || '').slice(0, 80)
    }))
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
  return JSON.parse(cleaned);
}

/**
 * Strictly validate an LLM-proposed action plan against allowed schemas and known element IDs.
 * Never executes unvalidated model output.
 */
export function validateActionPlan(rawTextOrObj, validDescriptors = []) {
  const plan = parseJsonPlan(rawTextOrObj);
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.actions)) {
    throw new Error('Plan must be an object with an "actions" array');
  }
  if (plan.actions.length === 0 || plan.actions.length > 6) {
    throw new Error('Plan must contain between 1 and 6 actions');
  }

  const validIdSet = new Set(validDescriptors.map((d) => d.id));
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

    if (act.type === 'open_url') {
      if (typeof act.url !== 'string' || !/^https?:\/\//i.test(act.url)) {
        throw new Error('Action "open_url" requires a safe http(s) URL');
      }
      cleanAction.url = act.url;
    }

    validated.push(cleanAction);
  }

  return { actions: validated };
}

function buildPlannerPrompt(transcript, compactElements) {
  return [
    'You are VoiceNav, an assistant that converts a user voice command into a strict JSON browser action plan.',
    'Respond ONLY with raw JSON matching this schema:',
    '{"actions":[{"type":"click|type|focus|submit|scroll|open_url|go_back|read_page","id":12,"text":"...","direction":"down|up|top|bottom","url":"https://..."}]}',
    'Rules:',
    '- Only use element "id" values from the provided visible elements list.',
    '- Include "id" for click, type, and focus actions.',
    '- Include "text" for type actions.',
    '- Never output explanations or markdown outside JSON.',
    `User command: ${JSON.stringify(transcript)}`,
    `Visible elements: ${JSON.stringify(compactElements)}`
  ].join('\n');
}

/**
 * Call Gemini or OpenAI with timeout and return a schema-validated action plan.
 */
export async function planWithLLM(transcript, descriptors, options = {}) {
  const {
    provider = 'gemini',
    apiKey = '',
    timeoutMs = 10000,
    fetchImpl = globalThis.fetch
  } = options;

  if (!apiKey) {
    throw new Error('No LLM API key configured in Options.');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch API unavailable.');
  }

  const compactElements = buildCompactElementList(descriptors);
  const prompt = buildPlannerPrompt(transcript, compactElements);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let rawText = '';

    if (provider === 'openai') {
      const res = await fetchImpl('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }]
        }),
        signal: controller.signal
      });
      if (!res.ok) throw new Error(`OpenAI API error (${res.status})`);
      const data = await res.json();
      rawText = data.choices?.[0]?.message?.content || '';
    } else {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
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

    const plan = validateActionPlan(rawText, descriptors);
    return { ok: true, plan, provider };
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
 * Heuristic check for multi-step commands that benefit from LLM planning when enabled.
 */
export function isMultiStepCommand(transcript) {
  if (!transcript || typeof transcript !== 'string') return false;
  return /\b(?:and\s+(?:then\s+)?(?:click|open|select|submit|press|type|go\s+to)|then\s+(?:click|open|submit))\b/i.test(transcript);
}
