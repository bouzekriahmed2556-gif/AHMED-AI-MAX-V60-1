import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import worker, { quotaUnitsForMode, decodeOpenAIEventStream, searchWeb, executeSandboxCode, isSandboxRunnerConfigured, runD1Backup, runModel } from './src/index.js';

class D1Statement {
  constructor(db, sql, values = []) { this.db = db; this.sql = sql; this.values = values; }
  bind(...values) { return new D1Statement(this.db, this.sql, values); }
  async first() { return this.db.sqlite.prepare(this.sql).get(...this.values) ?? null; }
  async all() { return { results: this.db.sqlite.prepare(this.sql).all(...this.values) }; }
  async run() { return this.db.sqlite.prepare(this.sql).run(...this.values); }
}
class SQLiteD1 {
  constructor() { this.sqlite = new DatabaseSync(':memory:'); this.sqlite.exec('PRAGMA foreign_keys = ON'); }
  prepare(sql) { return new D1Statement(this, sql); }
  async batch(statements) {
    this.sqlite.exec('BEGIN');
    try { const results = statements.map(x => this.sqlite.prepare(x.sql).run(...x.values)); this.sqlite.exec('COMMIT'); return results; }
    catch (error) { this.sqlite.exec('ROLLBACK'); throw error; }
  }
}
const db = new SQLiteD1();
for (const name of ['0001_initial.sql','0002_max_workspace.sql','0003_max_orchestra.sql','0004_owner_hq.sql','0005_feature_rollouts.sql','0006_final_expansion.sql', '0007_user_profiles.sql']) {
  db.sqlite.exec(await readFile(new URL(`./migrations/${name}`, import.meta.url), 'utf8'));
}
// Migration 0006 must be safely repeatable and preserve user rows.
db.sqlite.exec(await readFile(new URL('./migrations/0006_final_expansion.sql', import.meta.url), 'utf8'));
assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM password_reset_tokens").get().n, 0);
assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM code_execution_events").get().n, 0);
assert.equal(quotaUnitsForMode('mission'), 4);
assert.equal(quotaUnitsForMode('code'), 2);
assert.equal(quotaUnitsForMode('team'), 4);
assert.equal(quotaUnitsForMode('autopilot'), 3);

// Decode fragmented OpenAI-compatible SSE frames correctly.
const ssePayload = 'data: {"choices":[{"delta":{"content":"Hello "}}]}\n\ndata: {"choices":[{"delta":{"content":"world"}}]}\n\ndata: [DONE]\n\n';
const chunks = [ssePayload.slice(0, 17), ssePayload.slice(17, 58), ssePayload.slice(58)];
const inputStream = new ReadableStream({ start(controller) { for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk)); controller.close(); } });
const decoded = [];
for await (const chunk of decodeOpenAIEventStream(inputStream)) decoded.push(chunk);
assert.equal(decoded.join(''), 'Hello world');

// General web search should normalize and reject non-http links.
const originalFetch = globalThis.fetch;
let searchRequest;
globalThis.fetch = async (url, options = {}) => {
  searchRequest = { url: String(url), headers: options.headers };
  return new Response(JSON.stringify({ grounding: { generic: [
    { title: 'Current public result', url: 'https://example.org/a', snippets: ['An extracted, relevant page passage.'] },
    { title: 'Bad result', url: 'javascript:alert(1)', snippets: ['bad'] },
  ] }, sources: { 'https://example.org/a': { hostname: 'example.org', age: ['December 12, 2026', '2026-12-12'] } } }), { status: 200, headers: { 'content-type': 'application/json' } });
};
const searchResults = await searchWeb({ BRAVE_SEARCH_API_KEY: 'test-brave-token' }, 'AHMED AI MAX', 'ar');
assert.equal(searchResults.length, 1);
assert.equal(searchResults[0].source, 'example.org');
assert.match(searchResults[0].snippet, /extracted, relevant page passage/);
assert.match(searchRequest.url, /search_lang=ar/);
assert.match(searchRequest.url, /country=DZ/, 'Arabic web search must use Algeria as the country code, not an invalid 3-letter value');
assert.match(searchRequest.url, /llm%2Fcontext|llm\/context/);
assert.match(searchRequest.url, /maximum_number_of_tokens=6144/);
assert.equal(searchRequest.headers['X-Subscription-Token'], 'test-brave-token');

// Secure runner proxy must send only the allowed language and bounded time.
let runnerRequest;
globalThis.fetch = async (url, options = {}) => {
  runnerRequest = { url: String(url), headers: options.headers, body: JSON.parse(options.body) };
  return new Response(JSON.stringify({ success: true, stdout: '42', stderr: '', text: '42', artifacts: [{ name: 'plot.png', mimeType: 'image/png', data: Buffer.alloc(240, 65).toString('base64') }, { name: 'bad.svg', mimeType: 'image/svg+xml', data: Buffer.alloc(240, 65).toString('base64') }], durationMs: 19 }), { status: 200 });
};
const runnerSecret = 'v21-test-runner-secret-0123456789abcdef';
assert.equal(isSandboxRunnerConfigured({ RUNNER_URL: 'https://runner.example', RUNNER_SHARED_SECRET: runnerSecret }), true);
assert.equal(isSandboxRunnerConfigured({ RUNNER_URL: 'https://user:pass@runner.example', RUNNER_SHARED_SECRET: runnerSecret }), false);
assert.equal(isSandboxRunnerConfigured({ RUNNER_URL: 'https://runner.example?token=x', RUNNER_SHARED_SECRET: runnerSecret }), false);
assert.equal(isSandboxRunnerConfigured({ RUNNER_URL: 'http://public-runner.example', RUNNER_SHARED_SECRET: runnerSecret }), false);
assert.equal(isSandboxRunnerConfigured({ RUNNER_URL: 'https://runner.example', RUNNER_SHARED_SECRET: 'short' }), false);
const runnerResult = await executeSandboxCode({ RUNNER_URL: 'https://runner.example/', RUNNER_SHARED_SECRET: runnerSecret }, { code: 'print(6 * 7)', timeoutMs: 999999 });
assert.equal(runnerRequest.url, 'https://runner.example/run');
assert.equal(runnerRequest.headers.authorization, `Bearer ${runnerSecret}`);
assert.equal(runnerRequest.body.timeoutMs, 60000);
assert.equal(runnerResult.stdout, '42');
assert.equal(runnerResult.artifacts.length, 1, 'Worker only forwards validated raster/PDF sandbox artifacts');
assert.equal(runnerResult.artifacts[0].mimeType, 'image/png');
assert.equal(runnerResult.artifacts[0].name, 'python-output-1.png');
await assert.rejects(() => executeSandboxCode({ RUNNER_URL: 'https://runner.example', RUNNER_SHARED_SECRET: 'x' }, { code: 'print(1)' }), /32 حرفاً/);
await assert.rejects(() => executeSandboxCode({ RUNNER_URL: 'https://runner.example', RUNNER_SHARED_SECRET: runnerSecret }, { code: ' '.repeat(32001) }), /32KB/);
await assert.rejects(() => executeSandboxCode({ RUNNER_URL: 'http://public-runner.example', RUNNER_SHARED_SECRET: runnerSecret }, { code: 'print(1)' }), /HTTPS/);

// Website-only release: Runner is external on Render and R2 backups are not configured.
// Verify the Worker still proxies securely to the existing Runner, while backup calls
// remain unavailable without an explicit private storage binding.
const backupDb = new SQLiteD1();
for (const name of ['0001_initial.sql','0002_max_workspace.sql','0003_max_orchestra.sql','0004_owner_hq.sql','0005_feature_rollouts.sql','0006_final_expansion.sql', '0007_user_profiles.sql']) backupDb.sqlite.exec(await readFile(new URL(`./migrations/${name}`, import.meta.url), 'utf8'));
await assert.rejects(
  () => runD1Backup({ DB: backupDb, CLOUDFLARE_ACCOUNT_ID: 'account-test', CLOUDFLARE_D1_DATABASE_ID: 'database-test', CF_D1_EXPORT_TOKEN: 'test-token' }),
  /configuration is incomplete/,
  'website-only release must not attempt cloud backups without an R2 binding'
);
const wranglerConfig = await readFile(new URL('./wrangler.toml', import.meta.url), 'utf8');
assert.doesNotMatch(wranglerConfig, /^\s*\[\[r2_buckets\]\]/m, 'website-only Worker must not bind an R2 bucket');
assert.doesNotMatch(wranglerConfig, /^\s*crons\s*=/m, 'website-only Worker must not enable scheduled R2 backups');

// Password-reset link is single-use, expires, and revokes existing sessions.
const authDb = new SQLiteD1();
for (const name of ['0001_initial.sql','0002_max_workspace.sql','0003_max_orchestra.sql','0004_owner_hq.sql','0005_feature_rollouts.sql','0006_final_expansion.sql', '0007_user_profiles.sql']) authDb.sqlite.exec(await readFile(new URL(`./migrations/${name}`, import.meta.url), 'utf8'));
const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
authDb.sqlite.prepare("INSERT INTO users(id,email,password_salt,password_hash,password_iterations,role,status,created_at) VALUES(?,?,'aa','old-hash',100000,'user','active',?)").run(userId, 'member@example.com', Date.now());
const sessionHash = createHash('sha256').update('old-session').digest('hex');
authDb.sqlite.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)').run(sessionHash, userId, Date.now(), Date.now()+86400000);
let resetToken = '';
globalThis.fetch = async (url, options = {}) => {
  assert.equal(String(url), 'https://api.resend.com/emails');
  const payload = JSON.parse(options.body);
  assert.match(payload.text, /https:\/\/canonical\.example\/\?reset=/, 'reset link must use the configured public origin');
  const match = payload.text.match(/reset=([^\s]+)/);
  assert.ok(match, 'reset URL should be in the email text');
  resetToken = decodeURIComponent(match[1]);
  return new Response(JSON.stringify({ id: 'resend-test-id' }), { status: 200 });
};
const authEnv = { DB: authDb, RESEND_API_KEY: 'resend-test-key', EMAIL_FROM: 'AHMED AI MAX <support@example.com>', PUBLIC_APP_URL: 'https://canonical.example', OWNER_EMAIL: 'owner@example.com' };
const forgotResponse = await worker.fetch(new Request('https://app.example/api/auth/password/forgot', { method: 'POST', headers: { origin: 'https://app.example', 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' }, body: JSON.stringify({ email: 'member@example.com' }) }), authEnv);
assert.equal(forgotResponse.status, 200);
assert.ok(resetToken.length > 30);
const resetResponse = await worker.fetch(new Request('https://app.example/api/auth/password/reset', { method: 'POST', headers: { origin: 'https://app.example', 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' }, body: JSON.stringify({ token: resetToken, password: 'NewVeryStrongPassword!123' }) }), authEnv);
assert.equal(resetResponse.status, 200);
assert.notEqual(authDb.sqlite.prepare('SELECT password_hash FROM users WHERE id=?').get(userId).password_hash, 'old-hash');
assert.equal(authDb.sqlite.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id=?').get(userId).n, 0);
const replayReset = await worker.fetch(new Request('https://app.example/api/auth/password/reset', { method: 'POST', headers: { origin: 'https://app.example', 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' }, body: JSON.stringify({ token: resetToken, password: 'AnotherStrongPassword!123' }) }), authEnv);
assert.equal(replayReset.status, 400, 'reset tokens must not be reusable');

// Provider SSE path must request streaming upstream and preserve token order.
let upstreamRequest;
globalThis.fetch = async (url, options = {}) => {
  upstreamRequest = { url: String(url), body: JSON.parse(options.body) };
  const body = 'data: {"choices":[{"delta":{"content":"streamed"}}]}\n\ndata: [DONE]\n\n';
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode(body)); controller.close(); } });
  return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
};
const streamResult = await runModel({ GEMINI_API_KEY: 'test-key', ENABLE_GEMINI_PROVIDER: 'true', AI_PROVIDER_ORDER: 'gemini' }, [{ role: 'user', content: 'hello' }], { stream: true, maxTokens: 20 });
const streamedText = [];
for await (const chunk of streamResult.stream) streamedText.push(chunk);
assert.equal(streamedText.join(''), 'streamed');
assert.equal(upstreamRequest.body.stream, true);
assert.equal('temperature' in upstreamRequest.body, false, 'Gemini 4 Hydrogen ignores custom temperature values');
assert.equal('reasoning_effort' in upstreamRequest.body, false, 'avoid undocumented OpenAI-compatibility extensions for Gemini 4 Hydrogen');
assert.equal('stream_options' in upstreamRequest.body, false, 'avoid a provider-specific usage chunk that breaks some compatible APIs');
assert.equal(streamResult.provider, 'gemini');

globalThis.fetch = originalFetch;
console.log('PASS: V21 password reset one-time tokens/session revocation, SSE decoding and live provider streaming, Brave web search normalization, secure proxy to the existing Render Runner, idempotent migration, and disabled cloud backup configuration for the website-only release.');
