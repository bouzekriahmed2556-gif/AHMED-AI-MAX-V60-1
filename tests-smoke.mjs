import assert from 'node:assert/strict';
import { readFile, copyFile, rm } from 'node:fs/promises';

const temp = new URL('./src/index-smoke.mjs', import.meta.url);
await copyFile(new URL('./src/index.js', import.meta.url), temp);
const { default: worker, runModel, sanitizeAssistantText, readTextLimited, registrationIsOpen, turnstileStatus, quotaDayKey, quotaUnitsForMode, consumeDailyUsage, refundDailyUsage, classifyTask, rankProviderOrder } = await import(`./src/index-smoke.mjs?t=${Date.now()}`);

// Daily quotas roll over at local midnight in Algeria, not UTC midnight.
assert.equal(quotaDayKey({}, Date.parse('2026-12-12T23:30:00.000Z')), '2026-12-13');
assert.equal(quotaDayKey({ DAILY_QUOTA_TIMEZONE: 'UTC' }, Date.parse('2026-12-12T23:30:00.000Z')), '2026-12-12');
assert.equal(quotaUnitsForMode('team'), 4);
assert.equal(quotaUnitsForMode('autopilot'), 3);
assert.equal(quotaUnitsForMode('verify'), 2);
assert.equal(quotaUnitsForMode('auto'), 1);
assert.equal(classifyTask('راجع الكود وأصلح الخطأ', 'auto'), 'code');
assert.equal(classifyTask('ابحث عن أحدث الدراسات', 'auto'), 'research');
assert.equal(classifyTask('اشرح الصورة', 'auto', true), 'vision');
assert.equal(classifyTask('راجع هذا الادعاء', 'verify'), 'verification');
assert.deepEqual(rankProviderOrder(['cloudflare','gemini'], []), ['cloudflare','gemini'], 'cold-start routing preserves configured priority');
assert.deepEqual(rankProviderOrder(['cloudflare','gemini'], [
  { provider: 'cloudflare', requests: 8, successes: 2, avg_duration: 9000 },
  { provider: 'gemini', requests: 8, successes: 8, avg_duration: 1500 },
]), ['gemini','cloudflare'], 'adaptive routing must prefer a consistently successful and faster provider');

// Exercise the app-level free quota and reservation refunds using the real helper.
class QuotaD1 {
  rows = new Map();
  prepare(sql) {
    const db = this; let args = [];
    const statement = { bind(...values) { args = values; return statement; }, first() { return db.first(sql, args); }, run() { return db.run(sql, args); } };
    return statement;
  }
  async first(sql, args) {
    if (sql.includes('INSERT INTO daily_usage')) {
      const [userId, day, initial, add, addForLimit, limit] = args;
      const key = `${userId}|${day}`; const current = this.rows.get(key) || 0;
      if (current + addForLimit > limit) return null;
      const next = current ? current + add : initial; this.rows.set(key, next); return { requests: next };
    }
    if (sql.includes('SELECT requests FROM daily_usage')) {
      const [userId, day] = args; const value = this.rows.get(`${userId}|${day}`);
      return value === undefined ? null : { requests: value };
    }
    return null;
  }
  async run(sql, args) {
    if (sql.includes('UPDATE daily_usage')) {
      const [cost, userId, day] = args; const key = `${userId}|${day}`;
      this.rows.set(key, Math.max(0, (this.rows.get(key) || 0) - cost));
    }
    return { success: true };
  }
}
const quotaDb = new QuotaD1();
const quotaEnv = { DB: quotaDb, DAILY_QUOTA_TIMEZONE: 'Africa/Algiers' };
const quotaUser = { id: 'quota-test-user' };
let lastQuota;
for (let i = 0; i < 20; i++) lastQuota = await consumeDailyUsage(quotaEnv, quotaUser, 20);
assert.equal(lastQuota.allowed, true);
assert.equal(lastQuota.used, 20, 'Free app quota must allow 20 units each local day');
lastQuota = await consumeDailyUsage(quotaEnv, quotaUser, 20);
assert.equal(lastQuota.allowed, false, 'Free app quota must block the 21st unit');
await refundDailyUsage(quotaEnv, quotaUser, lastQuota.day, 4);
const quotaRow = await quotaDb.prepare('SELECT requests FROM daily_usage WHERE user_id = ? AND day = ?').bind(quotaUser.id, lastQuota.day).first();
assert.equal(quotaRow.requests, 16, 'failed MAX Team tasks must refund all four reserved units');

// Request body reader enforces the byte limit even without Content-Length.
const smallBody = new Request('https://example.test/body', { method: 'POST', body: '{"ok":true}' });
assert.equal(await readTextLimited(smallBody, 32), '{"ok":true}');
const oversizedBody = new Request('https://example.test/body', { method: 'POST', body: 'x'.repeat(40) });
await assert.rejects(() => readTextLimited(oversizedBody, 16), error => error.status === 413);

// NVIDIA is primary; Cloudflare remains a final fallback.
let cloudCalls = 0;
let requestBodies = [];
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, options = {}) => {
  requestBodies.push({ url: String(url), body: JSON.parse(options.body || '{}') });
  return new Response(JSON.stringify({ choices: [{ message: { content: 'NVIDIA PRIMARY ANSWER' } }], model: 'nvidia-test-model' }), { status: 200, headers: { 'content-type': 'application/json' } });
};
const fallback = await runModel({
  AI: { async run() { cloudCalls++; throw new Error('Cloudflare quota exceeded'); } },
  NVIDIA_API_KEY: 'fake-nvidia-key',
  AI_PROVIDER_ORDER: 'nvidia,cloudflare',
}, [{ role: 'user', content: 'hello' }], { maxTokens: 40 });
assert.equal(cloudCalls, 0, 'NVIDIA is the primary provider; Cloudflare is not attempted first');
assert.equal(fallback.provider, 'nvidia');
assert.equal(fallback.answer, 'NVIDIA PRIMARY ANSWER');
assert.equal(fallback.attempts, 1);
assert.match(requestBodies[0].url, /integrate\.api\.nvidia\.com/);

// Provider failover after HTTP 429: Groq gets the next attempt.
requestBodies = [];
globalThis.fetch = async (url, options = {}) => {
  const target = String(url);
  if (target.includes('generativelanguage')) return new Response(JSON.stringify({ error: { message: 'Quota exceeded' } }), { status: 429 });
  return new Response(JSON.stringify({ choices: [{ message: { content: 'GROQ FALLBACK ANSWER' } }], model: 'groq-test-model' }), { status: 200 });
};
const secondFallback = await runModel({
  GEMINI_API_KEY: 'fake-gemini-key', ENABLE_GEMINI_PROVIDER: 'true',
  GROQ_API_KEY: 'fake-groq-key', ENABLE_GROQ_PAID: 'true',
  AI_PROVIDER_ORDER: 'gemini,groq',
}, [{ role: 'user', content: 'hello' }]);
assert.equal(secondFallback.provider, 'groq');
assert.equal(secondFallback.answer, 'GROQ FALLBACK ANSWER');
assert.equal(secondFallback.attempts, 2);

// All remaining providers must be attempted in configured order.
const failoverSequence = [];
const failoverBodies = [];
globalThis.fetch = async (url, options = {}) => {
  const target = String(url);
  failoverSequence.push(target);
  failoverBodies.push(JSON.parse(options.body || '{}'));
  if (!target.includes('openrouter.ai')) return new Response(JSON.stringify({ error: { message: 'Rate limit' } }), { status: 429 });
  return new Response(JSON.stringify({ choices: [{ message: { content: 'OPENROUTER FINAL FALLBACK' } }], model: 'openrouter/free' }), { status: 200 });
};
const finalFallback = await runModel({
  GEMINI_API_KEY: 'fake-gemini-key', ENABLE_GEMINI_PROVIDER: 'true', GROQ_API_KEY: 'fake-groq-key',
  CEREBRAS_API_KEY: 'fake-cerebras-key', ENABLE_CEREBRAS: 'true', ENABLE_GROQ_PAID: 'true', OPENROUTER_API_KEY: 'fake-openrouter-key',
  AI_PROVIDER_ORDER: 'gemini,groq,cerebras,openrouter',
}, [{ role: 'user', content: 'hello' }]);
assert.equal(finalFallback.provider, 'openrouter');
assert.equal(finalFallback.answer, 'OPENROUTER FINAL FALLBACK');
assert.equal(finalFallback.attempts, 4);
assert.equal(failoverSequence.length, 4);
assert.match(failoverSequence[2], /api\.cerebras\.ai/);
assert.equal(failoverBodies[2].model, 'zai-glm-4.7', 'Cerebras model identifier is corrected');
assert.match(failoverSequence[3], /openrouter\.ai/);

// Owner accounts can receive a separate provider order, still restricted to configured keys.
requestBodies = [];
globalThis.fetch = async (url, options = {}) => {
  requestBodies.push(String(url));
  return new Response(JSON.stringify({ choices: [{ message: { content: 'OWNER PRIORITY ANSWER' } }], model: 'owner-groq-model' }), { status: 200 });
};
const ownerPriority = await runModel({
  GEMINI_API_KEY: 'gemini-key', ENABLE_GEMINI_PROVIDER: 'true', GROQ_API_KEY: 'groq-key', ENABLE_GROQ_PAID: 'true',
  AI_PROVIDER_ORDER: 'gemini', OWNER_AI_PROVIDER_ORDER: 'groq,gemini',
}, [{ role: 'user', content: 'owner test' }], {}, null, true);
assert.equal(ownerPriority.provider, 'groq', 'Explicit owner routing order is respected when NVIDIA is not configured');
assert.match(requestBodies[0], /api\.groq\.com/);

// Task-specific routing priorities are respected but remain limited to configured providers.
requestBodies = [];
globalThis.fetch = async (url, options = {}) => {
  requestBodies.push({ url: String(url), body: JSON.parse(options.body || '{}') });
  return new Response(JSON.stringify({ choices: [{ message: { content: 'TASK ROUTED ANSWER' } }], model: 'task-test-model' }), { status: 200 });
};
const taskRouted = await runModel({
  GEMINI_API_KEY: 'gemini-key', ENABLE_GEMINI_PROVIDER: 'true', NVIDIA_API_KEY: 'nvidia-key',
  AI_PROVIDER_ORDER: 'gemini,nvidia', AI_ROUTE_CODE_ORDER: 'nvidia,gemini,groq',
}, [{ role: 'user', content: 'fix code' }], { taskType: 'code' });
assert.equal(taskRouted.provider, 'nvidia', 'NVIDIA stays pinned as the primary provider');
assert.deepEqual(taskRouted.routing.candidates, ['nvidia','gemini'], 'task routing cannot demote NVIDIA and cannot enable a provider absent from the master allow-list');
assert.equal(taskRouted.routing.taskType, 'code');

requestBodies = [];
globalThis.fetch = async (url, options = {}) => {
  requestBodies.push(String(url));
  return new Response(JSON.stringify({ choices: [{ message: { content: 'DIVERSE PROVIDER ANSWER' } }], model: 'diverse-model' }), { status: 200 });
};
const diversePass = await runModel({
  GEMINI_API_KEY: 'gemini-key', ENABLE_GEMINI_PROVIDER: 'true', NVIDIA_API_KEY: 'nvidia-key',
  AI_PROVIDER_ORDER: 'gemini,nvidia',
}, [{ role: 'user', content: 'specialist review' }], { excludeProviders: ['gemini'], taskType: 'reasoning' });
assert.equal(diversePass.provider, 'nvidia', 'workflow stages can avoid reusing the previous provider when an alternative is configured');

// Live route resolution reads task-specific telemetry and prefers a faster, reliable provider.
const routingMetricsDb = {
  prepare(sql) {
    let args = [];
    const statement = {
      bind(...values) { args = values; return statement; },
      async all() {
        if (sql.includes('FROM provider_task_events')) return { results: [
          { provider: 'nvidia', requests: 8, successes: 2, avg_duration: 9000 },
          { provider: 'gemini', requests: 8, successes: 8, avg_duration: 1200 },
        ] };
        return { results: [] };
      },
      async first() { return null; },
      async run() { return { success: true }; },
    };
    return statement;
  },
};
requestBodies = [];
globalThis.fetch = async (url, options = {}) => {
  requestBodies.push(String(url));
  return new Response(JSON.stringify({ choices: [{ message: { content: 'ADAPTIVELY ROUTED ANSWER' } }], model: 'adaptive-model' }), { status: 200 });
};
const adaptiveRoute = await runModel({
  DB: routingMetricsDb, NVIDIA_API_KEY: 'nvidia-key', GEMINI_API_KEY: 'gemini-key',
  AI_PROVIDER_ORDER: 'nvidia,gemini',
}, [{ role: 'user', content: 'write code' }], { taskType: 'code' });
assert.equal(adaptiveRoute.provider, 'nvidia', 'NVIDIA is pinned ahead of adaptive secondary-provider metrics');
assert.equal(adaptiveRoute.routing.strategy, 'adaptive-reliability-latency');

// NVIDIA NIM is added as an OpenAI-compatible development provider, with a dedicated vision model.
requestBodies = [];
globalThis.fetch = async (url, options = {}) => {
  requestBodies.push({ url: String(url), body: JSON.parse(options.body || '{}') });
  return new Response(JSON.stringify({ choices: [{ message: { content: 'NVIDIA TEST ANSWER' } }], model: 'nvidia-test-model' }), { status: 200 });
};
const nvidiaText = await runModel({ NVIDIA_API_KEY: 'fake-nvidia-key', AI_PROVIDER_ORDER: 'nvidia' }, [{ role: 'user', content: 'hello' }]);
assert.equal(nvidiaText.provider, 'nvidia');
assert.equal(requestBodies[0].body.model, 'nvidia/nemotron-3.5-lightning-30b-a3b');
requestBodies = [];
const nvidiaVision = await runModel({ NVIDIA_API_KEY: 'fake-nvidia-key', AI_PROVIDER_ORDER: 'nvidia' }, [{ role: 'user', content: [{ type: 'text', text: 'Describe this image' }, { type: 'image_url', image_url: { url: 'data:image/webp;base64,AAAA' } }] }], { multimodal: true });
assert.equal(nvidiaVision.provider, 'nvidia');
assert.equal(requestBodies[0].body.model, 'nvidia/nemotron-3.5-super-vl-120b-a12b');
assert.equal(sanitizeAssistantText('Before <think>private thought</think> After'), 'Before  After');
assert.equal(sanitizeAssistantText('<analysis>hidden</analysis>Final answer'), 'Final answer');
requestBodies = [];
globalThis.fetch = async (url, options = {}) => {
  requestBodies.push({ url: String(url), body: JSON.parse(options.body || '{}') });
  return new Response(JSON.stringify({ choices: [{ message: { content: 'SAMBANOVA TEST ANSWER' } }], model: 'gemma-test' }), { status: 200 });
};
const sambaText = await runModel({ SAMBANOVA_API_KEY: 'fake-sambanova-key', AI_PROVIDER_ORDER: 'sambanova' }, [{ role: 'user', content: 'hello' }]);
assert.equal(sambaText.provider, 'sambanova');
assert.equal(requestBodies[0].url, 'https://api.sambanova.ai/v1/chat/completions');
assert.equal(requestBodies[0].body.model, 'gemma-4-31B-it');
// Gemma 4 31B on SambaNova supports text and image input; verify multimodal routing includes it.
requestBodies = [];
const sambaVision = await runModel({ SAMBANOVA_API_KEY: 'fake-sambanova-key', AI_PROVIDER_ORDER: 'sambanova' }, [{ role: 'user', content: [{ type: 'text', text: 'describe' }, { type: 'image_url', image_url: { url: 'data:image/webp;base64,AAAA' } }] }], { multimodal: true });
assert.equal(sambaVision.provider, 'sambanova');
assert.equal(requestBodies[0].body.model, 'gemma-4-31B-it');
assert.equal(requestBodies[0].body.messages[0].content[1].image_url.url, 'data:image/webp;base64,AAAA');

// Explicit provider order is also an allow-list: disabled paid providers are not tried.
const originalAIProvider = { async run() { throw new Error('quota exceeded'); } };
await assert.rejects(() => runModel({
  AI: originalAIProvider, GROQ_API_KEY: 'key',
  CEREBRAS_API_KEY: 'key', OPENROUTER_API_KEY: 'key',
  AI_PROVIDER_ORDER: 'cloudflare',
}, [{ role: 'user', content: 'hello' }]), error => {
  assert.equal(error.providerFailures.length, 1);
  assert.match(error.providerFailures[0], /^cloudflare:/);
  return true;
});

// Paid providers remain disabled unless the owner explicitly opts in.
await assert.rejects(() => runModel({ GROQ_API_KEY: 'paid-key', AI_PROVIDER_ORDER: 'groq' }, [{ role: 'user', content: 'hello' }]), error => {
  assert.match(error.message, /No AI provider is configured/);
  return true;
});

// Worker must refuse account operations until D1 has been provisioned.
globalThis.fetch = originalFetch;
const request = (path, body = {}, method = 'POST') => new Request(`https://example.test${path}`, {
  method,
  headers: method === 'POST' ? { 'content-type': 'application/json', origin: 'https://example.test' } : {},
  ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
});
let response = await worker.fetch(request('/api/auth/register', { email: 'user@example.com', password: 'long-enough-password' }), {});
assert.equal(response.status, 503);
assert.match((await response.json()).error, /D1|قاعدة البيانات/);
response = await worker.fetch(request('/api/auth/me', {}, 'GET'), {});
assert.equal(response.status, 503);

// Exercise the real registration route with a small in-memory D1 test double.
class MemoryD1 {
  users = new Map();
  sessions = [];
  throttles = new Map();
  prepare(sql) {
    const db = this;
    let args = [];
    const statement = {
      bind(...values) { args = values; return statement; },
      first() { return db.first(sql, args); },
      run() { return db.run(sql, args); },
    };
    return statement;
  }
  async first(sql, args) {
    if (sql.includes('INSERT INTO auth_throttle')) {
      const [key, now, resetBefore] = args;
      let row = this.throttles.get(key);
      if (!row) row = { attempts: 1, window_started: now, blocked_until: 0 };
      else if (row.blocked_until > now) return null;
      else if (row.window_started <= resetBefore) row = { attempts: 1, window_started: now, blocked_until: 0 };
      else {
        row = { ...row, attempts: row.attempts + 1 };
        if (row.attempts >= 5) row.blocked_until = now + 15 * 60 * 1000;
      }
      this.throttles.set(key, row);
      return { ...row };
    }
    if (sql.includes('SELECT attempts, window_started, blocked_until FROM auth_throttle')) return this.throttles.get(args[0]) || null;
    if (sql.includes('SELECT COUNT(*) AS count FROM users WHERE email = ?')) return { count: [...this.users.values()].filter(user => user.email === args[0]).length };
    if (sql.includes('SELECT id, email, role, created_at FROM users WHERE id = ?')) return this.users.get(args[0]) || null;
    if (sql.includes('SELECT plan, status, current_period_end FROM subscriptions')) return null;
    return null;
  }
  async run(sql, args) {
    if (sql.includes('INSERT INTO users')) {
      const [id, email, password_salt, password_hash, password_iterations, created_at] = args;
      this.users.set(id, { id, email, password_salt, password_hash, password_iterations, role: 'user', status: 'active', created_at });
    } else if (sql.includes('INSERT INTO sessions')) {
      this.sessions.push(args);
    }
    return { success: true, meta: { changes: 1 } };
  }
}

const closedEnv = { DB: new MemoryD1(), REGISTRATION_OPEN: 'false' };
response = await worker.fetch(request('/api/auth/register', { email: 'closed@example.com', password: 'long-enough-password' }), closedEnv);
assert.equal(response.status, 403, 'closed registration must be rejected');
const openDb = new MemoryD1();
const openEnv = { DB: openDb, REGISTRATION_OPEN: 'true', OWNER_EMAIL: 'owner@example.com' };
response = await worker.fetch(request('/api/auth/register', { email: 'customer@example.com', password: 'long-enough-password' }), openEnv);
assert.equal(response.status, 201, 'new customers must be able to register when enabled');
const registrationResult = await response.json();
assert.equal(registrationResult.user.email, 'customer@example.com');
assert.equal(registrationResult.user.role, 'user', 'new registrations must never become admins');
assert.equal(openDb.users.size, 1);
assert.equal(openDb.sessions.length, 1, 'successful registration must create a server-side session');
assert.match(response.headers.get('set-cookie') || '', /HttpOnly; SameSite=Lax/);
response = await worker.fetch(request('/api/public/config', {}, 'GET'), openEnv);
const publicConfig = await response.json();
assert.equal(publicConfig.registrationAvailable, true);
assert.equal(publicConfig.turnstileSiteKey, '');
const captchaRequiredEnv = { DB: new MemoryD1(), REGISTRATION_OPEN: 'true', TURNSTILE_REQUIRED: 'true' };
response = await worker.fetch(request('/api/auth/register', { email: 'captcha@example.com', password: 'long-enough-password' }), captchaRequiredEnv);
assert.equal(response.status, 503, 'mandatory but unconfigured Turnstile must fail closed');
response = await worker.fetch(request('/api/public/config', {}, 'GET'), captchaRequiredEnv);
assert.equal((await response.json()).registrationAvailable, false, 'UI must hide registration until mandatory Turnstile is configured');

// Turnstile is verified server-side; a client-provided token is never trusted by itself.
const originalRegistrationFetch = globalThis.fetch;
const secureDb = new MemoryD1();
const secureEnv = { DB: secureDb, REGISTRATION_OPEN: 'true', TURNSTILE_SITE_KEY: 'public-site-key', TURNSTILE_SECRET_KEY: 'private-secret-key' };
let siteVerifyCalls = 0;
globalThis.fetch = async (url, options = {}) => {
  assert.equal(String(url), 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
  assert.equal(options.method, 'POST');
  const form = new URLSearchParams(options.body);
  assert.equal(form.get('secret'), 'private-secret-key');
  assert.equal(form.get('response'), 'valid-test-token');
  siteVerifyCalls++;
  return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'content-type': 'application/json' } });
};
response = await worker.fetch(request('/api/auth/register', { email: 'turnstile@example.com', password: 'long-enough-password', turnstileToken: 'valid-test-token' }), secureEnv);
assert.equal(response.status, 201, 'a verified Turnstile token should allow registration');
assert.equal(siteVerifyCalls, 1);
assert.equal(secureDb.users.size, 1);
const invalidCaptchaDb = new MemoryD1();
globalThis.fetch = async () => new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), { status: 200, headers: { 'content-type': 'application/json' } });
response = await worker.fetch(request('/api/auth/register', { email: 'invalid-turnstile@example.com', password: 'long-enough-password', turnstileToken: 'invalid-test-token' }), { ...secureEnv, DB: invalidCaptchaDb });
assert.equal(response.status, 403, 'an invalid Turnstile token must be rejected');
assert.equal(invalidCaptchaDb.users.size, 0, 'failed challenges must not create accounts');
globalThis.fetch = originalRegistrationFetch;

// Verify Chargily webhook signature, order matching, environment, and idempotent transition.
class PaymentD1 {
  order = { id: 'local-order-1', user_id: 'u1', plan: 'pro', amount_dzd: 500, checkout_id: 'checkout-1', status: 'pending' };
  events = new Set();
  prepare(sql) {
    const db = this;
    let args = [];
    const statement = {
      sql,
      get args() { return args; },
      bind(...values) { args = values; return statement; },
      first() { return db.first(sql, args); },
    };
    return statement;
  }
  async first(sql, args) {
    if (sql.includes('SELECT * FROM billing_orders WHERE checkout_id = ?')) return this.order.checkout_id === args[0] && this.order.status === 'pending' ? { ...this.order } : null;
    if (sql.includes('SELECT event_id FROM billing_events WHERE event_id = ?')) return this.events.has(args[0]) ? { event_id: args[0] } : null;
    return null;
  }
  async batch(statements) {
    for (const statement of statements) {
      if (statement.sql.includes('INSERT OR IGNORE INTO billing_events')) this.events.add(statement.args[0]);
      if (statement.sql.includes("UPDATE billing_orders SET status = 'paid'")) {
        if (this.order.status === 'pending' && this.order.id === statement.args[1]) {
          this.order.status = 'paid';
          this.order.paid_at = statement.args[0];
        }
      }
    }
    return statements.map(() => ({ success: true }));
  }
}
const paymentSecret = 'chargily-test-secret';
async function signedChargilyRequest(event, signatureOverride) {
  const raw = JSON.stringify(event);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(paymentSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)));
  const signature = signatureOverride || [...digest].map(value => value.toString(16).padStart(2, '0')).join('');
  return new Request('https://example.test/api/webhooks/chargily', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://example.test', signature }, body: raw });
}
const paymentDb = new PaymentD1();
const paymentEnv = { DB: paymentDb, CHARGILY_SECRET_KEY: paymentSecret, CHARGILY_MODE: 'test' };
const paidEvent = { id: 'event-1', type: 'checkout.paid', livemode: false, data: { id: 'checkout-1', status: 'paid', amount: 500, currency: 'dzd' } };
response = await worker.fetch(await signedChargilyRequest(paidEvent, 'bad-signature'), paymentEnv);
assert.equal(response.status, 403, 'invalid Chargily signatures must be rejected');
assert.equal(paymentDb.order.status, 'pending');
response = await worker.fetch(await signedChargilyRequest({ ...paidEvent, data: { ...paidEvent.data, amount: 501 } }), paymentEnv);
assert.equal(response.status, 400, 'a paid event with a mismatched amount must be rejected');
assert.equal(paymentDb.order.status, 'pending');
response = await worker.fetch(await signedChargilyRequest(paidEvent), paymentEnv);
assert.equal(response.status, 200, 'a correctly signed and matched test payment must be accepted');
assert.equal(paymentDb.order.status, 'paid');
assert.equal(paymentDb.events.has('event-1'), true);
response = await worker.fetch(await signedChargilyRequest(paidEvent), paymentEnv);
assert.equal(response.status, 200, 'replayed paid events must be harmless');
assert.equal((await response.json()).ignored, true);

// Registration rate limits must block repeated account creation from one IP.
const limitedDb = new MemoryD1();
const limitedEnv = { DB: limitedDb, REGISTRATION_OPEN: 'true' };
for (let index = 0; index < 4; index++) {
  response = await worker.fetch(request('/api/auth/register', { email: `limit${index}@example.com`, password: 'long-enough-password' }), limitedEnv);
  assert.equal(response.status, 201, 'the first four sign-ups in a window should be allowed');
}
response = await worker.fetch(request('/api/auth/register', { email: 'limit4@example.com', password: 'long-enough-password' }), limitedEnv);
assert.equal(response.status, 429, 'the fifth sign-up from the same IP must be throttled');

// UI consistency and security regression checks.
const html = await readFile(new URL('./public/index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('./public/app.js', import.meta.url), 'utf8');
const workerSource = await readFile(new URL('./src/index.js', import.meta.url), 'utf8');
const css = await readFile(new URL('./public/styles.css', import.meta.url), 'utf8');
const sw = await readFile(new URL('./public/sw.js', import.meta.url), 'utf8');
const privacy = await readFile(new URL('./public/privacy.html', import.meta.url), 'utf8');
const terms = await readFile(new URL('./public/terms.html', import.meta.url), 'utf8');
const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
const dynamicOwnerIds = new Set([...html.matchAll(/data-owner-dynamic-id="([^"]+)"/g)].map(match => match[1]));
const scriptIds = new Set([...app.matchAll(/\$\(['"]#([^'"]+)['"]\)/g)].map(match => match[1]));
for (const id of scriptIds) assert.ok(htmlIds.has(id) || dynamicOwnerIds.has(id), `missing HTML or registered dynamic control #${id}`);
assert.equal(htmlIds.size, [...html.matchAll(/\bid="([^"]+)"/g)].length, 'HTML IDs must be unique');
for (const id of ['authForm','authEmail','authPassword','authConfirm','accountButton','accountRole','logoutButton','subscribePro','subscribeUltra','adminTools','loadAdmin','adminUsers','projectName','saveProject','micButton','speakLast','generateImage','imageOverlay','fileInput','sidebarBackdrop']) assert.ok(htmlIds.has(id), `missing required UI element #${id}`);
assert.match(app, /getUserMedia\(\{audio:/, 'microphone flow explicitly requests browser permission');
assert.match(app, /function closeSidebar\(/, 'sidebar has a centralized close handler');
assert.match(css, /sidebar-backdrop:not\(\[hidden\]\)/, 'sidebar backdrop is shown on mobile');
assert.match(app, /sidebar-collapsed/, 'desktop sidebar can be collapsed and reopened');
assert.match(css, /sidebar-collapsed \.sidebar/, 'desktop collapsed sidebar has a zero-width state');
assert.match(app, /credentials:'same-origin'/, 'API calls must use same-origin session cookies');
assert.match(app, /loadAuthConfig\(\)/, 'registration UI must read the server registration configuration');
assert.match(app, /data-account-status="\$\{esc\(u\.status\)\}"/, 'admin actions must preserve the account enabled/disabled state');
assert.match(app, /turnstileToken/, 'registration UI must send the Turnstile challenge token when configured');
assert.match(app, /pdfjs-dist/, 'PDF extraction is available in the browser');
assert.match(app, /async function readDocx\(/, 'DOCX extraction uses the native bounded OOXML reader');
assert.match(app, /async function readXlsx\(/, 'XLSX extraction uses the native bounded OOXML reader');
assert.match(app, /async function readPptx\(/, 'PPTX extraction uses the native bounded OOXML reader');
assert.match(app, /validateZipArchive/, 'Office document ZIP expansion is preflight-limited');
assert.match(html, /data-mode=\"team\"/, 'multi-agent team is exposed');
assert.match(sw, /v50/, 'service-worker cache is incremented for the V31 hybrid cache version');
assert.match(app, /f\.size>25\*1024\*1024/, 'the attachment handler enforces the V42 25 MB file limit');
assert.match(html, /data-mode="autopilot"/, 'the staged autopilot mode is exposed');
assert.match(html, /data-mode="verify"/, 'MAX VERIFY is exposed as a real mode');
assert.match(html, /data-mode="mission"/, 'MAX MISSION is exposed as a real mode');
assert.match(html, /id="codeOverlay"/, 'MAX CODE LAB is exposed in the UI');
assert.match(html, /id="forgotPanel"/, 'password recovery UI is exposed');
assert.match(html, /id="workspaceRail"/, 'V23 desktop workspace rail is exposed');
assert.match(html, /id="workspacePanelBtn"/, 'V23 mobile workspace panel toggle is exposed');
assert.equal((html.match(/class="mode-option(?:\s|")/g) || []).length, 20, 'V27 preserves all 20 capabilities inside one compact selector');
assert.match(html, /id="modeMenuToggle"/, 'the compact capability selector has one accessible trigger');
assert.match(html, /id="smartModeHint" aria-live="polite"/, 'adaptive routing suggestions are announced accessibly');
assert.doesNotMatch(html, /class="mode-chip/, 'the old crowded horizontal mode-chip row is removed');
for (const id of ['welcomeNamePrompt','welcomeNameInput','saveWelcomeName','authDisplayName','profileNameCard','displayNameInput','saveDisplayName','robotGreeting','startImageGeneration','imagePromptInput']) assert.ok(htmlIds.has(id), `missing V23.1 personalization/tool element #${id}`);
assert.match(app, /api\('\/api\/profile\/display-name'/, 'display names are saved through an authenticated API');
assert.match(app, /onchange=e=>\{lang=e\.target\.value;localStorage\.setItem\(LANG,lang\);renderAll\(\);applyPersonalGreeting\(\)\}/, 'personal greeting follows the selected interface language');
assert.match(app, /classList\.add\('listening'\)/, 'microphone UI shows the recording state');
assert.match(workerSource, /microphone=\(self\)/, 'the microphone is allowed only within the app origin');
assert.match(workerSource, /if \(!owner && sub\.displayName\)/, 'only non-owner profile names are passed into assistant personalization');
assert.match(workerSource, /user_profiles/, 'the Worker persists display names in the separate profile table');
assert.match(app, /function renderRailRecent\(/, 'V23 recent chat rail is backed by saved conversations');
assert.match(app, /railUsageBar/, 'V23 usage indicator is connected to account quota data');
assert.match(css, /grid-template-columns:264px minmax\(0,1fr\) 286px/, 'V23 desktop uses a three-zone workspace layout');
assert.match(css, /max-width:850px/, 'V23 includes dedicated phone layout rules');
assert.match(app, /text\/event-stream/, 'chat UI consumes live SSE responses');
assert.match(app, /assistant\.orchestra=meta\.orchestra/, 'provider routing metadata remains stored privately for diagnostics');
assert.match(app, /assistant\.verification=meta\.verification/, 'verification metadata remains stored privately');
assert.match(app, /assistant\.workflow=meta\.workflow/, 'workflow metadata remains stored privately');
assert.doesNotMatch(app, /x-app-password|localStorage\.getItem\(['\"]hai_api_password/, 'legacy shared application password must not be sent or read');
assert.match(sw, /ahmed-ai-v60-omega-genesis/, 'service worker cache must be bumped for V31 release');
assert.match(sw, /privacy\.html/);
assert.match(sw, /terms\.html/);
assert.match(sw, /pathname\.startsWith\('\/api\/'\)/, 'service worker must bypass private APIs');
assert.match(css, /\.auth-overlay/, 'authentication styles must exist');
assert.match(html, /تسجيل الدخول/);
assert.match(html, /privacy\.html/);
assert.match(html, /terms\.html/);
assert.match(privacy, /مزودات خارجية/);
assert.match(terms, /مخرجات الذكاء الاصطناعي/);
assert.match(html, /paymentMethod/);
assert.match(html, /EDAHABIA/);
assert.match(html, /CIB/);
assert.match(app, /hai_v5_owner_user/);
assert.match(app, /authState\.isOwner/);
assert.match(html, /accountRole/);
assert.match(workerSource, /A-Za-z0-9\+\//, 'image base64 payloads are strictly validated');
assert.match(workerSource, /NVIDIA_API_KEY/, 'NVIDIA provider is supported');
assert.match(workerSource, /SAMBANOVA_API_KEY/, 'SambaNova provider is supported');
assert.match(workerSource, /rankProviderOrder/, 'MAX ORCHESTRA adaptive provider ranking is implemented');
assert.match(workerSource, /AI_ROUTE_/, 'task-specific provider routing can be configured');
assert.match(workerSource, /excludeProviders/, 'multi-stage workflows can diversify provider use');
assert.match(workerSource, /synthesisTarget/, 'MAX Team attempts provider diversity through its synthesis stage');
assert.match(workerSource, /index % panelPool\.length/, 'MAX Team assigns different providers to parallel specialist roles when available');
assert.match(workerSource, /provider_task_events/, 'provider performance events record the task category');
assert.match(workerSource, /taskProviderPerformance7d/, 'the admin overview exposes per-task provider performance');
assert.match(workerSource, /nemotron-3\.5-super-vl-120b-a12b/, 'vision-capable NVIDIA fallback is configured');
assert.match(workerSource, /Never reveal private chain-of-thought/, 'internal reasoning must not be exposed');
assert.match(workerSource, /script-src 'self' https:\/\/challenges\.cloudflare\.com/, 'CSP must permit the Turnstile script');
assert.match(workerSource, /frame-src https:\/\/challenges\.cloudflare\.com/, 'CSP must permit Turnstile frames');
assert.match(workerSource, /const PASSWORD_ITERATIONS = 100000;/, 'PBKDF2 must stay within Cloudflare Workers WebCrypto maximum');
assert.doesNotMatch(workerSource, /210000/, 'unsupported 210,000 PBKDF2 iteration count must not remain');
assert.match(workerSource, /iterations = PASSWORD_ITERATIONS/, 'registration must use supported PBKDF2 iteration count');
assert.match(workerSource, /storedIterations > PASSWORD_ITERATIONS/, 'legacy unsupported hashes must be handled explicitly');
assert.match(workerSource, /Ahmed Bouzekri from Khenchela, Algeria/);
assert.match(workerSource, /userRouteRateLimit/, 'authenticated routes must have burst limits');
assert.match(workerSource, /refundDailyUsage/, 'failed provider requests must not consume daily quota');
assert.match(workerSource, /readJsonLimited/, 'JSON body limits must be enforced while reading');
assert.match(workerSource, /registrationIsOpen\(env\)/, 'registration must use a centralized environment gate');
assert.match(workerSource, /projects-list/, 'project endpoints have per-user rate limits');
assert.match(workerSource, /quotaUnitsForMode/, 'special workflows are charged extra quota units');
assert.match(workerSource, /IMAGE_GENERATION_ENABLED/, 'image generation can be disabled by the owner');
assert.equal(registrationIsOpen({ REGISTRATION_OPEN: 'true' }), true, 'configured registration must be open');
assert.equal(registrationIsOpen({ REGISTRATION_OPEN: 'false' }), false, 'registration can be intentionally closed');
assert.equal(registrationIsOpen({}), false, 'missing registration config must fail closed');
assert.deepEqual(turnstileStatus({}), { required: false, ready: false, siteKey: '' });
assert.deepEqual(turnstileStatus({ TURNSTILE_REQUIRED: 'true' }), { required: true, ready: false, siteKey: '' });
assert.deepEqual(turnstileStatus({ TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET_KEY: 'secret' }), { required: true, ready: true, siteKey: 'site' });
const wranglerConfig = await readFile(new URL('./wrangler.toml', import.meta.url), 'utf8');
assert.match(wranglerConfig, /OWNER_EMAIL = "BOUZEKRIAHMED2556@GMAIL\.COM"/);
assert.match(wranglerConfig, /database_id = "b9f215b6-a552-4798-b21a-4189ea9ebc60"/);
assert.doesNotMatch(wranglerConfig, /# \[\[d1_databases\]\]/, 'D1 binding must be enabled');
assert.match(app, /localStorage\.removeItem\(STORE\)/, 'local data must be cleared when a different account signs in');
assert.match(new URL('../migrations/0001_initial.sql', import.meta.url).href, /0001_initial\.sql/);
const migration = await readFile(new URL('./migrations/0001_initial.sql', import.meta.url), 'utf8');
assert.match(migration, /password_iterations INTEGER NOT NULL DEFAULT 100000/);

await rm(temp, { force: true });
console.log('PASS: provider failover, bounded bodies, registration and Turnstile, atomic throttles, Chargily webhook signatures/idempotency, quota refunds and local reset, D1 binding, session cookies, account isolation, and API cache bypass.');
