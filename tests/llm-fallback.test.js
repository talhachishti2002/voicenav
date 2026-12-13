import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildCompactElementList,
  validateActionPlan,
  planWithLLM,
  isMultiStepCommand
} from '../src/nlu/llm-fallback.js';

const MOCK_DESCRIPTORS = [
  { id: 1, tag: 'input', role: 'searchbox', placeholder: 'Search store', text: '' },
  { id: 2, tag: 'button', role: 'button', text: 'Search' },
  { id: 3, tag: 'a', role: 'link', text: 'Black Running Shoes' }
];

test('buildCompactElementList extracts minimal element schema', () => {
  const list = buildCompactElementList(MOCK_DESCRIPTORS);
  assert.equal(list.length, 3);
  assert.deepEqual(list[0], { id: 1, tag: 'input', role: 'searchbox', text: 'Search store' });
});

test('validateActionPlan accepts valid multi-step JSON plans (even fenced)', () => {
  const raw = '```json\n{"actions":[{"type":"type","id":1,"text":"black running shoes"},{"type":"submit"},{"type":"click","id":3}]}\n```';
  const plan = validateActionPlan(raw, MOCK_DESCRIPTORS);
  assert.equal(plan.actions.length, 3);
  assert.equal(plan.actions[0].type, 'type');
  assert.equal(plan.actions[0].id, 1);
  assert.equal(plan.actions[2].id, 3);
});

test('validateActionPlan rejects invalid schemas, hallucinated IDs, and javascript: URLs', () => {
  assert.throws(() => validateActionPlan('not json', MOCK_DESCRIPTORS));
  assert.throws(() => validateActionPlan({ actions: [] }, MOCK_DESCRIPTORS));
  assert.throws(() => validateActionPlan({ actions: [{ type: 'eval', code: 'alert(1)' }] }, MOCK_DESCRIPTORS));
  assert.throws(() => validateActionPlan({ actions: [{ type: 'click', id: 999 }] }, MOCK_DESCRIPTORS));
  assert.throws(() => validateActionPlan({ actions: [{ type: 'open_url', url: 'javascript:alert(1)' }] }, MOCK_DESCRIPTORS));
});

test('planWithLLM handles Gemini, OpenAI, API errors, and timeouts gracefully', async () => {
  const mockGeminiOk = async () => ({
    ok: true,
    json: async () => ({
      candidates: [{
        content: {
          parts: [{ text: '{"actions":[{"type":"type","id":1,"text":"shoes"},{"type":"click","id":2}]}' }]
        }
      }]
    })
  });

  const res = await planWithLLM('search for shoes and click search', MOCK_DESCRIPTORS, {
    provider: 'gemini',
    apiKey: 'fake-key-for-test',
    fetchImpl: mockGeminiOk
  });
  assert.equal(res.ok, true);
  assert.equal(res.plan.actions.length, 2);

  const mockOpenAiOk = async () => ({
    ok: true,
    json: async () => ({
      choices: [{
        message: {
          content: '{"actions":[{"type":"scroll","direction":"down"},{"type":"open_url","url":"https://example.com"}]}'
        }
      }]
    })
  });
  const openaiRes = await planWithLLM('scroll down and open example.com', MOCK_DESCRIPTORS, {
    provider: 'openai',
    apiKey: 'fake-key',
    fetchImpl: mockOpenAiOk
  });
  assert.equal(openaiRes.ok, true);
  assert.equal(openaiRes.plan.actions[0].direction, 'down');

  const mockHttpErr = async () => ({ ok: false, status: 429 });
  const errRes = await planWithLLM('test', MOCK_DESCRIPTORS, {
    provider: 'gemini',
    apiKey: 'fake-key',
    fetchImpl: mockHttpErr
  });
  assert.equal(errRes.ok, false);

  const mockAbort = async () => {
    const err = new Error('Aborted');
    err.name = 'AbortError';
    throw err;
  };
  const timeoutRes = await planWithLLM('test', MOCK_DESCRIPTORS, {
    provider: 'openai',
    apiKey: 'fake-key',
    timeoutMs: 50,
    fetchImpl: mockAbort
  });
  assert.equal(timeoutRes.ok, false);
  assert.ok(timeoutRes.error.includes('timed out'));

  // Missing key returns failure without throwing
  const noKey = await planWithLLM('test', MOCK_DESCRIPTORS, { apiKey: '' }).catch((e) => ({ ok: false, error: e.message }));
  assert.equal(noKey.ok, false);
});

test('isMultiStepCommand detects chained voice instructions', () => {
  assert.equal(isMultiStepCommand('search for black running shoes and open the first result'), true);
  assert.equal(isMultiStepCommand('scroll down'), false);
});

test('planWithLLM supports Anthropic Claude, local Ollama, and speak_answer schema', async () => {
  const mockAnthropic = async () => ({
    ok: true,
    json: async () => ({
      content: [{ text: '{"reply":"Summarizing","actions":[{"type":"speak_answer","text":"This is a test shop."}]}' }]
    })
  });
  const claudeRes = await planWithLLM('what is this page about', MOCK_DESCRIPTORS, {
    provider: 'anthropic',
    model: 'claude-sonnet-4-20250514',
    apiKey: 'fake-anthropic-key',
    fetchImpl: mockAnthropic
  });
  assert.equal(claudeRes.ok, true);
  assert.equal(claudeRes.plan.actions[0].type, 'speak_answer');

  const mockOllama = async () => ({
    ok: true,
    json: async () => ({
      choices: [{ message: { content: '{"actions":[{"type":"click","id":3}]}' } }]
    })
  });
  const ollamaRes = await planWithLLM('open the black running shoes', MOCK_DESCRIPTORS, {
    provider: 'ollama',
    model: 'qwen2.5:3b',
    fetchImpl: mockOllama
  });
  assert.equal(ollamaRes.ok, true);
  assert.equal(ollamaRes.plan.actions[0].id, 3);
});
