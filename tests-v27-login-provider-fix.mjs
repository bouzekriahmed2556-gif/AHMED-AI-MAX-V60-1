import assert from 'node:assert/strict';
import worker, { resolveProviderCandidates, providerConfig } from './src/index.js';
const env = {
  GEMINI_API_KEY: 'gemini-test', NVIDIA_API_KEY: 'nvidia-test',
  SAMBANOVA_API_KEY: 'samba-test', OPENROUTER_API_KEY: 'router-test',
  GROQ_API_KEY: 'groq-test', ENABLE_GROQ_PAID: 'true',
  CEREBRAS_API_KEY: 'cerebras-test', ENABLE_CEREBRAS: 'true',
  AI: { async run() { return 'fallback'; } },
};
const route = await resolveProviderCandidates(env, 'general', false, false);
assert.deepEqual(route.ranked, ['nvidia','sambanova','openrouter','cloudflare']);
assert.equal(providerConfig(env, 'sambanova').url, 'https://api.sambanova.ai/v1/chat/completions');
const health = await worker.fetch(new Request('https://worker.example/api/health'), env);
assert.equal(health.status, 200);
const body = await health.json();
assert.equal(body.ok, true);
assert.equal(body.databaseConfigured, false);
assert.equal(body.version, '60.1.0');
console.log('NVIDIA-primary provider order, SambaNova endpoint, and public health probe passed.');
