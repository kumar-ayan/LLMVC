import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import axios from 'axios';

test('hosted providers use their own model, endpoint and environment key', async t => {
  const home = mkdtempSync(join(tmpdir(), 'pv-chat-'));
  process.env.HOME = process.env.USERPROFILE = home;
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const { getConfig, saveConfig, isAiConfigured } = await import('../dist/utils/config.js');
  const { callLLM, callLLMJson } = await import('../dist/utils/llm.js');
  const { configCommand } = await import('../dist/commands/config.js');
  const { default: inquirer } = await import('inquirer');
  const prompt = '  春 🐢\n'.repeat(500);
  const post = t.mock.method(axios, 'post', async () => ({
    data: { choices: [{ message: { content: '{"ok":true}' } }] }
  }));
  assert.equal(getConfig().provider, 'ollama');
  for (const [provider, env, url, model] of [
    ['openai', 'OPENAI_API_KEY', 'https://api.openai.com/v1', 'gpt-4o-mini'],
    ['groq', 'GROQ_API_KEY', 'https://api.groq.com/openai/v1', 'llama-3.3-70b-versatile'],
    ['deftrouter', 'DEFTROUTER_API_KEY', 'https://api.deftrouter.com/v1', 'gpt-6.3-astra']
  ]) {
    const ask = t.mock.method(inquirer, 'prompt', async ([question]) => {
      if (question.name === 'provider') {
        assert.ok(question.choices.some(c => c.value === provider));
        return { provider };
      }
      assert.equal(question.default, model);
      return { model, autoAnalyze: false };
    });
    await configCommand({});
    ask.mock.restore();
    assert.equal(getConfig().provider, provider);
    delete process.env[env];
    assert.equal(isAiConfigured(), false);
    const before = post.mock.callCount();
    await assert.rejects(callLLM('sys', prompt), new RegExp(env));
    assert.equal(post.mock.callCount(), before);
    process.env[env] = 'fixture-' + provider;
    assert.equal(isAiConfigured(), true);
    assert.deepEqual(await callLLMJson('return JSON', prompt), { ok: true });
    const [endpoint, body, options] = post.mock.calls.at(-1).arguments;
    assert.equal(endpoint, url + '/chat/completions');
    assert.equal(body.model, model);
    assert.equal(body.messages[1].content, prompt);
    assert.equal(options.headers.Authorization, 'Bearer fixture-' + provider);
    assert.equal(options.maxRedirects, 0);
    saveConfig({ hostedModel: 'alternate' });
    await callLLM('sys', prompt);
    assert.equal(post.mock.calls.at(-1).arguments[1].model, 'alternate');
  }
  assert.doesNotMatch(readFileSync(join(home, '.promptvault/config.json'), 'utf8'), /fixture-/);
  post.mock.mockImplementationOnce(async () => { throw { isAxiosError: true, response: { status: 401, data: 'fixture' } }; });
  await assert.rejects(callLLM('sys', prompt), /^Error: Deftrouter.*401[^]*$/);
  assert.equal(post.mock.callCount(), 7);
  post.mock.mockImplementationOnce(async () => ({ data: { choices: [] } }));
  await assert.rejects(callLLM('sys', prompt), /empty response/);
  saveConfig({ provider: 'gemini', geminiApiKey: 'fake' });
  assert.equal(getConfig().provider, 'gemini');
  saveConfig({ provider: 'ollama' });
  assert.equal(getConfig().provider, 'ollama');
});
