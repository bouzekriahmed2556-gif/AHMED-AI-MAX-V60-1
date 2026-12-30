import assert from "node:assert/strict";
import { diagnoseProviderFailure, normalizeProviderSecret, sanitizeProviderError, rankProviderOrder, providerConfig, callOpenAICompatible } from "./src/index.js";

// Provider key normalization removes accidental whitespace/quotes/Bearer prefixes without altering the underlying token.
assert.equal(normalizeProviderSecret('  Bearer "key-value-123"  '), "key-value-123");
assert.equal(normalizeProviderSecret("   "), "");

// Provider diagnostics map common upstream failures into actionable, non-secret guidance.
assert.equal(diagnoseProviderFailure(401, "unauthorized", "invalid api key").code, "invalid_credentials");
assert.equal(diagnoseProviderFailure(400, "INVALID_ARGUMENT", "Multiple authentication credentials received").code, "duplicate_authentication");
assert.equal(diagnoseProviderFailure(400, "ACCESS_TOKEN_TYPE_UNSUPPORTED").code, "invalid_credentials");
assert.equal(diagnoseProviderFailure(403, "permission_denied", "forbidden").code, "access_denied");
assert.equal(diagnoseProviderFailure(402, "billing", "insufficient credit").code, "billing_required");
assert.equal(diagnoseProviderFailure(400, "INVALID_ARGUMENT", "Unknown model name").code, "invalid_model");
assert.equal(diagnoseProviderFailure(400, "INVALID_ARGUMENT", "bad request").code, "invalid_request");
assert.equal(diagnoseProviderFailure(404, "not_found").code, "endpoint_or_model_not_found");
assert.equal(diagnoseProviderFailure(429, "rate_limit").code, "rate_limited");
assert.equal(diagnoseProviderFailure(408, "timeout").code, "timeout");

const secret = ["sk-or-v1", "testSecretKey987654321"].join("-");
const sanitized = sanitizeProviderError(`Authorization: Bearer ${secret}; key=${secret}\nretry`, secret);
assert.equal(sanitized.includes(secret), false);
assert.equal(sanitized.includes("Bearer [REDACTED]"), true);
assert.equal(sanitized.includes("\n"), false);

// A recently successful provider diagnostic should clear stale failure bias in routing.
const now = Date.now();
const ranked = rankProviderOrder(["gemini", "cloudflare"], [
  { provider: "gemini", requests: 6, successes: 0, avg_duration: 1000, health_last_status: 200, health_updated_at: now },
  { provider: "cloudflare", requests: 6, successes: 6, avg_duration: 7000, health_last_status: 200, health_updated_at: now - 2 * 24 * 60 * 60 * 1000 },
]);
assert.equal(ranked[0], "gemini", "recent verification must rehabilitate a provider after an old run of failures");

console.log("PASS: V22 provider diagnostics, key redaction, fresh-health routing, endpoint overrides, and vendor request formats");


// Current provider endpoints/models are configurable, and NVIDIA's request follows its published sampler defaults.
const geminiConfig = providerConfig({ GEMINI_API_KEY: 'AIza-TestKey987654321', GEMINI_MODEL: 'gemini-4-hydrogen' }, 'gemini');
assert.equal(geminiConfig.url, 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
const sambanovaConfig = providerConfig({ SAMBANOVA_API_KEY: 'samba-test-key-987654321' }, 'sambanova');
assert.equal(sambanovaConfig.url, 'https://api.sambanova.ai/v1/chat/completions');
assert.equal(providerConfig({ SAMBANOVA_API_KEY: 'samba-test-key-987654321', SAMBANOVA_API_URL: 'https://api.sambanova.ai/v1/chat/completions' }, 'sambanova').url,
  'https://api.sambanova.ai/v1/chat/completions');

const originalFetch = globalThis.fetch;
let capturedRequest = null;
let capturedHeaders = null;
try {
  globalThis.fetch = async (_url, init) => {
    capturedRequest = JSON.parse(init.body);
    capturedHeaders = new Headers(init.headers);
    return new Response(JSON.stringify({ model: 'nvidia/nemotron-3.5-lightning-30b-a3b', choices: [{ message: { content: 'OK' } }] }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  const nvidiaConfig = providerConfig({ NVIDIA_API_KEY: 'nvapi-test-key-987654321' }, 'nvidia');
  const nvidiaResult = await callOpenAICompatible(nvidiaConfig, [{ role: 'user', content: 'Reply OK' }], {
    maxTokens: 128, reasoningEffort: 'high', timeoutMs: 5000
  });
  assert.equal(nvidiaResult.answer, 'OK');
  assert.equal(capturedRequest.temperature, 1);
  assert.equal(capturedRequest.top_p, 0.95);
  assert.equal(capturedRequest.reasoning_budget, 4096);
  assert.equal(capturedRequest.chat_template_kwargs.enable_thinking, true);
  assert.equal(capturedHeaders.get('authorization'), 'Bearer nvapi-test-key-987654321');

  capturedRequest = null;
  capturedHeaders = null;
  const geminiResult = await callOpenAICompatible(geminiConfig, [{ role: 'user', content: 'Reply OK' }], {
    maxTokens: 128, temperature: 0.1, reasoningEffort: 'high', timeoutMs: 5000
  });
  assert.equal(geminiResult.answer, 'OK');
  assert.equal('temperature' in capturedRequest, false);
  assert.equal('reasoning_effort' in capturedRequest, false);
  assert.equal(capturedHeaders.get('authorization'), 'Bearer AIza-TestKey987654321');
} finally {
  globalThis.fetch = originalFetch;
}
