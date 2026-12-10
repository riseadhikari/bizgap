import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAIConfig, DEFAULT_OPENAI_MODEL } from '../src/lib/ai-config';
import {
  isPublicAddress,
  publicAnalysisError,
  createAnalysisModel,
} from '../src/lib/analysis/provider';

test('requires a user key with no environment fallback', () => {
  const old = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'server-key-must-never-be-used';
  try {
    assert.throws(() => parseAIConfig({ apiKey: '' }), /Enter your API key/);
  } finally {
    if (old === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = old;
  }
  assert.equal(parseAIConfig({ apiKey: 'user-key' }).model, DEFAULT_OPENAI_MODEL);
});
test('custom endpoint requires an explicit model and a clean HTTPS base URL', () => {
  assert.throws(
    () => parseAIConfig({ apiKey: 'user-key', baseURL: 'https://provider.example/v1' }),
    /model name/,
  );
  for (const baseURL of [
    'http://provider.example/v1',
    'https://user:pass@provider.example/v1',
    'https://provider.example/v1?key=secret',
    'https://provider.example/v1#secret',
    'https://provider.example/v1/chat/completions',
  ]) {
    assert.throws(() => parseAIConfig({ apiKey: 'user-key', baseURL, model: 'custom-model' }));
  }
  const config = parseAIConfig({
    apiKey: 'user-key',
    baseURL: 'https://provider.example/api/v1/',
    model: 'custom-model',
  });
  assert.equal(config.baseURL, 'https://provider.example/api/v1');
  assert.equal(config.model, 'custom-model');
  assert.equal(config.useResponsesApi, false);
});
test('private, local, mapped IPv6, metadata and reserved addresses are blocked', () => {
  for (const address of [
    '127.0.0.1',
    '10.0.0.1',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    '::ffff:127.0.0.1',
    'fc00::1',
    'fe80::1',
    '2001:db8::1',
  ])
    assert.equal(isPublicAddress(address), false, address);
  assert.equal(isPublicAddress('8.8.8.8'), true);
  assert.equal(isPublicAddress('2606:4700:4700::1111'), true);
});
test('provider error details cannot persist or display a reflected API key', () => {
  const key = 'user-private-key-must-not-appear';
  assert.ok(!publicAnalysisError(new Error(`400 provider rejected ${key}`)).includes(key));
  assert.match(
    publicAnalysisError(Object.assign(new Error(key), { status: 401 })),
    /rejected this API key/,
  );
});
test('custom providers receive their own key, model and Chat Completions requests', async () => {
  const config = parseAIConfig({
    apiKey: 'custom-user-key',
    baseURL: 'https://provider.example/v1',
    model: 'custom-model-id',
  });
  const transport: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const body = await request.json();
    assert.equal(request.url, 'https://provider.example/v1/chat/completions');
    assert.equal(request.headers.get('Authorization'), 'Bearer custom-user-key');
    assert.equal(body.model, 'custom-model-id');
    assert.equal(body.reasoning_effort, undefined);
    return Response.json({
      id: 'chat-test',
      object: 'chat.completion',
      created: 0,
      model: body.model,
      choices: [
        {
          index: 0,
          finish_reason: 'stop',
          message: { role: 'assistant', content: 'Custom provider response' },
        },
      ],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    });
  };
  const response = await createAnalysisModel(config, transport).invoke('Hello');
  assert.equal(response.content, 'Custom provider response');
});
test('OpenAI receives the user key and Responses request', async () => {
  const config = parseAIConfig({ apiKey: 'openai-user-key' });
  const transport: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const body = await request.json();
    assert.equal(request.url, 'https://api.openai.com/v1/responses');
    assert.equal(request.headers.get('Authorization'), 'Bearer openai-user-key');
    assert.equal(body.model, DEFAULT_OPENAI_MODEL);
    return Response.json({
      id: 'resp-test',
      object: 'response',
      created_at: 0,
      status: 'completed',
      model: body.model,
      output: [
        {
          id: 'msg-test',
          type: 'message',
          role: 'assistant',
          status: 'completed',
          content: [{ type: 'output_text', text: 'OpenAI response', annotations: [] }],
        },
      ],
      usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
    });
  };
  const response = await createAnalysisModel(config, transport).invoke('Hello');
  assert.equal(response.text, 'OpenAI response');
});
