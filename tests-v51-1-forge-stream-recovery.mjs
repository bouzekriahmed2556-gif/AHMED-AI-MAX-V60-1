import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolveChatRequestPolicy, resolveProviderCandidates, runModel } from './src/index.js';

const forge = resolveChatRequestPolicy({ forgeRequest: true, providerMode: 'ahmed', stream: true }, 'code', 'code', false);
assert.equal(forge.forgeRequest, true);
assert.equal(forge.providerMode, 'ahmed', 'Forge must retain the NVIDIA + Google Search AHMED route');
assert.equal(forge.wantsStream, false, 'Large project generations must complete before delivery to prevent partial project archives');
assert.equal(forge.modelOptions.maxTokens, 8192);
assert.equal(forge.modelOptions.timeoutMs, 110_000, 'NVIDIA receives a longer Forge generation window');
assert.equal(forge.modelOptions.geminiTimeoutMs, 110_000);
assert.equal(forge.modelOptions.fallbackBudgetMs, 180_000);

const normal = resolveChatRequestPolicy({ providerMode: 'ahmed', stream: true }, 'auto', 'general', false);
assert.equal(normal.providerMode, 'ahmed', 'Normal AHMED conversations keep their Google Search/NVIDIA path');
assert.equal(normal.wantsStream, true, 'Normal chats retain live streaming');
assert.equal(normal.modelOptions.maxTokens, 1400);

const auto = resolveChatRequestPolicy({ stream: true }, 'auto', 'general', false);
assert.equal(auto.providerMode, 'auto');
assert.equal(auto.wantsStream, true);

const env = { GEMINI_API_KEY: 'google-grounding-test-key', NVIDIA_API_KEY: 'nvidia-test', SAMBANOVA_API_KEY: 'samba-test', OPENROUTER_API_KEY: 'router-test' };
const pool = await resolveProviderCandidates(env, 'code', false, false);
assert.equal(pool.ranked[0], 'nvidia', 'NVIDIA is pinned as the default primary provider');
assert.ok(!pool.ranked.includes('gemini'), 'Gemini is not an enabled conversational provider by default');
assert.ok(pool.ranked.includes('sambanova'), 'Configured secondary providers remain available as emergency fallbacks');

// Forge's AHMED route restricts final generation to NVIDIA; Google Search is a separate retrieval call.
const previousFetch = globalThis.fetch;
const attemptedUrls = [];
try {
  globalThis.fetch = async (url) => {
    attemptedUrls.push(String(url));
    return new Response(JSON.stringify({
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      choices: [{ message: { content: 'PROJECT_FILES_OK' } }],
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const result = await runModel(env, [{ role: 'user', content: 'Create a small browser game.' }], {
    ...forge.modelOptions, stream: forge.wantsStream, onlyProviders: ['nvidia'],
  }, 'test-user', false);
  assert.equal(result.provider, 'nvidia');
  assert.equal(result.answer, 'PROJECT_FILES_OK');
  assert.equal(attemptedUrls.length, 1);
  assert.match(attemptedUrls[0], /integrate\.api\.nvidia\.com/);
} finally {
  globalThis.fetch = previousFetch;
}

const worker = await readFile(new URL('./src/index.js', import.meta.url), 'utf8');
assert.match(worker, /const executionPolicy = resolveChatRequestPolicy\(body, mode, taskType, imageAttachments\.length > 0\)/);
assert.match(worker, /const wantsStream = executionPolicy\.wantsStream/);
assert.match(worker, /const modelOptions = executionPolicy\.modelOptions/);
assert.match(worker, /onlyProviders: \["nvidia"\]/);
assert.match(worker, /!forgeRequest && providerMode === "ahmed" && !hasImageInput/);
assert.match(worker, /version: "60\.1\.0"/);
console.log('V52 Forge routing passed: NVIDIA final generation, Google Search retrieval kept separate, non-stream project delivery, and normal chat streaming preserved.');
