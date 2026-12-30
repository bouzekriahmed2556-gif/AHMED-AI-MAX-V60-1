import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import worker, { featureEnabled, quotaDayKey, quotaDayStartTimestamp, runModel } from './src/index.js';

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
    try {
      const results = statements.map(statement => this.sqlite.prepare(statement.sql).run(...statement.values));
      this.sqlite.exec('COMMIT');
      return results;
    } catch (error) { this.sqlite.exec('ROLLBACK'); throw error; }
  }
}

const db = new SQLiteD1();
for (const migration of ['0001_initial.sql', '0002_max_workspace.sql', '0003_max_orchestra.sql', '0004_owner_hq.sql', '0005_feature_rollouts.sql', '0006_final_expansion.sql', '0007_user_profiles.sql']) {
  db.sqlite.exec(await readFile(new URL(`./migrations/${migration}`, import.meta.url), 'utf8'));
}
// New additive owner/release migrations must be safe to re-run; they must never remove existing user data.
db.sqlite.exec(await readFile(new URL('./migrations/0004_owner_hq.sql', import.meta.url), 'utf8'));
db.sqlite.exec(await readFile(new URL('./migrations/0005_feature_rollouts.sql', import.meta.url), 'utf8'));
db.sqlite.exec(await readFile(new URL('./migrations/0006_final_expansion.sql', import.meta.url), 'utf8'));

const now = Date.now();
const dayStart = quotaDayStartTimestamp({ DAILY_QUOTA_TIMEZONE: 'Africa/Algiers' }, now);
assert.ok(dayStart <= now && now - dayStart < 24 * 60 * 60 * 1000, 'owner daily metrics must use the configured local quota day');
assert.equal(quotaDayKey({ DAILY_QUOTA_TIMEZONE: 'Africa/Algiers' }, dayStart), quotaDayKey({ DAILY_QUOTA_TIMEZONE: 'Africa/Algiers' }, now));
const ownerId = '11111111-1111-4111-8111-111111111111';
const managerId = '22222222-2222-4222-8222-222222222222';
const userId = '33333333-3333-4333-8333-333333333333';
for (const [id, email, role] of [
  [ownerId, 'owner@example.com', 'admin'],
  [managerId, 'manager@example.com', 'admin'],
  [userId, 'person@example.com', 'user'],
]) {
  db.sqlite.prepare(`INSERT INTO users (id,email,password_salt,password_hash,password_iterations,role,status,created_at)
    VALUES (?,?,'aa','bb',100000,?,'active',?)`).run(id, email, role, now - 86400000);
}
const hashToken = token => createHash('sha256').update(token).digest('hex');
const tokens = { owner: 'owner-session-token', manager: 'manager-session-token', user: 'user-session-token' };
for (const [key, id] of [['owner', ownerId], ['manager', managerId], ['user', userId]]) {
  db.sqlite.prepare('INSERT INTO sessions (token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)')
    .run(hashToken(tokens[key]), id, now, now + 86400000);
}

const env = {
  DB: db,
  OWNER_EMAIL: 'owner@example.com',
  REGISTRATION_OPEN: 'true',
  DAILY_QUOTA_TIMEZONE: 'Africa/Algiers',
  PRO_PRICE_DZD: '500',
  ULTRA_PRICE_DZD: '1000',
  GEMINI_API_KEY: 'test-gemini-key',
  NVIDIA_API_KEY: 'test-nvidia-key',
  AI_PROVIDER_ORDER: 'gemini,nvidia',
  OWNER_AI_PROVIDER_ORDER: 'gemini,nvidia',
  IMAGE_GENERATION_ENABLED: 'true',
};

function request(path, { method = 'GET', token = tokens.owner, body } = {}) {
  const headers = { cookie: `__Host-ahmed_session=${token}`, origin: 'https://app.example.test' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  return new Request(`https://app.example.test${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

let response = await worker.fetch(request('/api/owner/overview', { token: tokens.manager }), env);
assert.equal(response.status, 403, 'a manager must not enter OWNER HQ without the configured owner identity');

response = await worker.fetch(request('/api/owner/overview'), env);
assert.equal(response.status, 200, 'the configured owner must reach OWNER HQ');
// V59 keeps the local engine OWNER-only but no longer proxies to a public Tunnel.
// Legacy Bridge variables must be ignored; the D1-backed Local Agent relay is authoritative.
response = await worker.fetch(request('/api/owner/engines', { token: tokens.manager }), { ...env, LOCAL_ENGINE_URL: 'https://tunnel.example.test', LOCAL_ENGINE_SECRET: 'x'.repeat(48) });
assert.equal(response.status, 403, 'a manager must not reach local engines');
const originalFetchForEngine = globalThis.fetch;
let legacyTunnelWasCalled = false;
try {
  globalThis.fetch = async () => { legacyTunnelWasCalled = true; throw new Error('legacy Tunnel must not be used in V59'); };
  response = await worker.fetch(request('/api/owner/engines'), { ...env, LOCAL_ENGINE_URL: 'https://tunnel.example.test', LOCAL_ENGINE_SECRET: 'x'.repeat(48) });
  assert.equal(response.status, 503, 'without the V59 additive D1 relay table the local engine must be reported unavailable');
  const engineFailure = await response.json();
  assert.equal(engineFailure.reachable, false);
  assert.equal(engineFailure.code, 'LOCAL_AGENT_NOT_READY');
  assert.equal(legacyTunnelWasCalled, false, 'V59 must not call the legacy public Tunnel even when old secrets exist');
} finally { globalThis.fetch = originalFetchForEngine; }
response = await worker.fetch(request('/api/owner/overview'), env);
assert.equal(response.status, 200);
let overview = await response.json();
assert.equal(overview.users, 3);
assert.equal(overview.activeSessions, 3);
assert.ok('revenueLast30dDzd' in overview);
assert.ok('notices' in overview, 'unknown provider costs and geolocation must be disclosed, not fabricated');
const secondManagerId = '44444444-4444-4444-8444-444444444444';
db.sqlite.prepare(`INSERT INTO users (id,email,password_salt,password_hash,password_iterations,role,status,created_at)
  VALUES (?,?,'aa','bb',100000,'admin','active',?)`).run(secondManagerId, 'manager-two@example.com', now);
response = await worker.fetch(request('/api/admin/users/update', { token: tokens.manager, method: 'POST', body: { userId: secondManagerId, status: 'disabled' } }), env);
assert.equal(response.status, 403, 'a manager must not disable or manage another administrator');
db.sqlite.prepare('DELETE FROM users WHERE id=?').run(secondManagerId);
for (const path of ['/api/owner/billing', '/api/owner/providers', '/api/owner/security', '/api/owner/sentinel', '/api/owner/settings', '/api/owner/incidents', '/api/owner/audit']) {
  const pageResponse = await worker.fetch(request(path), env);
  assert.equal(pageResponse.status, 200, `OWNER HQ data endpoint ${path} must load`);
}
response = await worker.fetch(request('/api/owner/features/rollout', { method: 'POST', body: { key: 'max_team', rolloutPercent: 0, betaUserIds: [userId] } }), env);
assert.equal(response.status, 200);
assert.equal(await featureEnabled(env, 'max_team', true, userId), true, 'a beta-allowlisted account must receive a 0% rollout feature');
assert.equal(await featureEnabled(env, 'max_team', true, managerId), false, 'non-beta accounts must remain excluded from a 0% rollout');
response = await worker.fetch(request('/api/owner/features/update', { method: 'POST', body: { key: 'max_team', enabled: false } }), env);
assert.equal(response.status, 200);
assert.equal(await featureEnabled(env, 'max_team', true, userId), false, 'the global kill switch must override beta allowlisting');
response = await worker.fetch(request('/api/owner/features/update', { method: 'POST', body: { key: 'max_team', enabled: true } }), env);
assert.equal(response.status, 200);
response = await worker.fetch(request('/api/owner/features/rollout', { method: 'POST', body: { key: 'max_team', rolloutPercent: 101, betaUserIds: [] } }), env);
assert.equal(response.status, 400, 'rollout percentages above 100 must be rejected');
response = await worker.fetch(request('/api/owner/features/rollout', { method: 'POST', body: { key: 'max_team', rolloutPercent: 0, betaUserIds: ['not-a-user-id'] } }), env);
assert.equal(response.status, 400, 'beta allowlists must reject malformed user identifiers');
// Seed more than the legacy 250-user ceiling and verify real pagination.
for (let i = 0; i < 257; i++) {
  const id = `bulk-user-${String(i).padStart(4, '0')}`;
  db.sqlite.prepare(`INSERT INTO users (id,email,password_salt,password_hash,password_iterations,role,status,created_at)
    VALUES (?,?, 'aa','bb',100000,'user','active',?)`).run(id, `bulk-${i}@example.test`, now - i);
}
response = await worker.fetch(request('/api/owner/users?page=1&limit=25'), env);
let users = await response.json();
assert.equal(users.total, 260, 'OWNER HQ user directory must include all users, not only the first 250');
assert.equal(users.users.length, 25);
response = await worker.fetch(request('/api/owner/users?page=11&limit=25'), env);
users = await response.json();
assert.equal(users.users.length, 10, 'pagination must retrieve users after the first 250');

response = await worker.fetch(request('/api/owner/users?q=person%40example.com&page=1&limit=25'), env);
assert.equal(response.status, 200);
users = await response.json();
assert.equal(users.total, 1);
assert.equal(users.users[0].id, userId);
response = await worker.fetch(request('/api/owner/users?q=%25&page=1&limit=25'), env);
users = await response.json();
assert.equal(users.total, 0, 'email wildcard characters must be treated literally in owner search');

// Owner billing directory must support real pagination and status/email filters.
for (let i = 0; i < 12; i++) {
  db.sqlite.prepare(`INSERT INTO billing_orders (id,user_id,plan,amount_dzd,status,created_at,paid_at)
    VALUES (?,?,?,? ,?, ?, ?)`)
    .run(`test-order-${String(i).padStart(2,'0')}`, userId, i % 2 ? 'ultra' : 'pro', i % 2 ? 1000 : 500,
      i % 2 ? 'pending' : 'paid', now - i, i % 2 ? null : now - i);
}
response = await worker.fetch(request('/api/owner/billing?page=1&limit=10'), env);
let ownerBilling = await response.json();
assert.equal(response.status, 200);
assert.equal(ownerBilling.total, 12);
assert.equal(ownerBilling.pages, 2);
assert.equal(ownerBilling.orders.length, 10);
response = await worker.fetch(request('/api/owner/billing?page=2&limit=10'), env);
ownerBilling = await response.json();
assert.equal(ownerBilling.orders.length, 2, 'billing pagination must include all orders beyond the first page');
response = await worker.fetch(request('/api/owner/billing?status=paid&q=person%40example.com&page=1&limit=10'), env);
ownerBilling = await response.json();
assert.equal(ownerBilling.total, 6, 'billing filters must combine status and owner-searchable account email');
assert.ok(ownerBilling.orders.every(order => order.status === 'paid' && order.email === 'person@example.com'));

response = await worker.fetch(request('/api/owner/users/update', { method: 'POST', body: {
  userId, status: 'active', role: 'user', plan: 'pro', dailyLimit: 42, quotaTtlDays: 30, quotaReason: 'V20 automated test'
} }), env);
assert.equal(response.status, 200);
response = await worker.fetch(request('/api/owner/users/update', { method: 'POST', body: { userId: ownerId, role: 'user' } }), env);
assert.equal(response.status, 400, 'owner must not be able to demote their own account');

response = await worker.fetch(request('/api/billing/status', { token: tokens.user } ), env);
assert.equal(response.status, 200);
let billing = await response.json();
assert.equal(billing.user.dailyLimit, 42, 'a user-specific daily quota override must affect the actual account quota');
assert.equal(billing.user.plan, 'pro');

response = await worker.fetch(request(`/api/owner/users/${userId}/notes`, { method: 'POST', body: { note: 'متابعة دعم داخلية للاختبار.' } }), env);
assert.equal(response.status, 200);
response = await worker.fetch(request(`/api/owner/users/${userId}`), env);
assert.equal(response.status, 200);
let detail = await response.json();
assert.equal(detail.notes.length, 1);
assert.equal(detail.notes[0].note, 'متابعة دعم داخلية للاختبار.');
assert.ok(!JSON.stringify(detail).includes('password_hash'), 'user detail must never include password hashes');
assert.ok(!JSON.stringify(detail).includes('payload_json'), 'user detail must not expose private chat/project payloads');

response = await worker.fetch(request(`/api/owner/users/${userId}/revoke-sessions`, { method: 'POST', body: {} }), env);
assert.equal(response.status, 200);
assert.equal((await response.json()).revoked, 1);
response = await worker.fetch(request(`/api/owner/users/${userId}`), env);
detail = await response.json();
assert.equal(detail.sessions.length, 0, 'revoke-sessions must invalidate all active sessions');
tokens.user = 'user-session-token-after-revoke';
db.sqlite.prepare('INSERT INTO sessions (token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)')
  .run(hashToken(tokens.user), userId, Date.now(), Date.now() + 86400000);

response = await worker.fetch(request('/api/owner/providers/update', { method: 'POST', body: { provider: 'gemini', enabled: false, priority: 0 } }), env);
assert.equal(response.status, 200);
response = await worker.fetch(request('/api/owner/providers/update', { method: 'POST', body: { provider: 'nvidia', enabled: false, priority: 0 } }), env);
assert.equal(response.status, 409, 'OWNER HQ must prevent disabling the last configured AI provider');
let routedUrl = '';
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  routedUrl = String(url);
  return new Response(JSON.stringify({ choices: [{ message: { content: 'provider test answer' } }], model: 'nvidia-test-model' }), { status: 200, headers: { 'content-type': 'application/json' } });
};
try {
  const routed = await runModel(env, [{ role: 'user', content: 'route test' }], { taskType: 'general' }, userId, false);
  assert.equal(routed.provider, 'nvidia');
  assert.match(routedUrl, /integrate\.api\.nvidia\.com/, 'a disabled Gemini provider must be removed from live provider routing');
} finally { globalThis.fetch = originalFetch; }

response = await worker.fetch(request('/api/owner/features/update', { method: 'POST', body: { key: 'max_team', enabled: false } }), env);
assert.equal(response.status, 200);
response = await worker.fetch(request('/api/chat', { token: tokens.user, method: 'POST', body: { message: 'test team feature gate', mode: 'team' } }), env);
assert.equal(response.status, 503, 'disabled features must be blocked in the Worker, not merely hidden in the UI');
for (const [key, path, body] of [
  ['max_verify', '/api/chat', { message: 'test verify feature gate', mode: 'verify' }],
  ['max_autopilot', '/api/chat', { message: 'test autopilot feature gate', mode: 'autopilot' }],
]) {
  response = await worker.fetch(request('/api/owner/features/update', { method: 'POST', body: { key, enabled: false } }), env);
  assert.equal(response.status, 200);
  response = await worker.fetch(request(path, { token: tokens.user, method: 'POST', body }), env);
  assert.equal(response.status, 503, `${key} must be enforced server-side`);
}
response = await worker.fetch(request('/api/owner/features/update', { method: 'POST', body: { key: 'image_generation', enabled: false } }), env);
assert.equal(response.status, 200);
response = await worker.fetch(request('/api/image/generate', { token: tokens.user, method: 'POST', body: { prompt: 'test image feature gate' } }), env);
assert.equal(response.status, 503, 'image generation flag must be enforced before checking the image binding');

response = await worker.fetch(request('/api/owner/settings/update', { method: 'POST', body: {
  registrationOpen: false, maintenanceMode: false, announcementEnabled: true,
  announcementText: 'V20 announcement test', proPriceDzd: 650, ultraPriceDzd: 1250
} }), env);
assert.equal(response.status, 200);
response = await worker.fetch(new Request('https://app.example.test/api/public/config'), env);
let config = await response.json();
assert.equal(config.registrationOpen, false);
assert.equal(config.announcement, 'V20 announcement test');
response = await worker.fetch(request('/api/billing/status'), env);
billing = await response.json();
assert.equal(billing.prices.pro, 650, 'owner price settings must affect the live billing status');
assert.equal(billing.prices.ultra, 1250);
response = await worker.fetch(new Request('https://app.example.test/api/auth/register', {
  method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://app.example.test' },
  body: JSON.stringify({ email: 'closed@example.com', password: 'long-enough-password' }),
}), env);
assert.equal(response.status, 403, 'closing registrations in OWNER HQ must be enforced server-side');

response = await worker.fetch(request('/api/owner/settings/update', { method: 'POST', body: { registrationOpen: true, maintenanceMode: true } }), env);
assert.equal(response.status, 200);
response = await worker.fetch(new Request('https://app.example.test/api/public/config'), env);
config = await response.json();
assert.equal(config.registrationAvailable, false, 'maintenance must hide public account registration');
response = await worker.fetch(new Request('https://app.example.test/api/auth/register', {
  method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://app.example.test' },
  body: JSON.stringify({ email: 'maintenance-register@example.com', password: 'long-enough-password' }),
}), env);
assert.equal(response.status, 503, 'maintenance must block new public registrations server-side');
response = await worker.fetch(request('/api/billing/status', { token: tokens.user }), env);
assert.equal(response.status, 503, 'maintenance mode must block ordinary authenticated user APIs');
response = await worker.fetch(request('/api/billing/status', { token: tokens.owner }), env);
assert.equal(response.status, 200, 'owner access must remain available during maintenance');
response = await worker.fetch(request('/api/admin/overview', { token: tokens.manager }), env);
assert.equal(response.status, 503, 'manager APIs must not bypass owner maintenance mode');

response = await worker.fetch(request('/api/owner/incidents/create', { method: 'POST', body: { title: 'اختبار انقطاع المزود', description: 'حادثة تجريبية', severity: 'warning' } }), env);
assert.equal(response.status, 200);
const incident = await response.json();
response = await worker.fetch(request('/api/owner/incidents/update', { method: 'POST', body: { id: incident.id, status: 'resolved' } }), env);
assert.equal(response.status, 200);
response = await worker.fetch(request('/api/owner/incidents'), env);
const incidentList = await response.json();
assert.equal(incidentList.incidents.find(item => item.id === incident.id).status, 'resolved');

response = await worker.fetch(request('/api/owner/audit'), env);
assert.equal(response.status, 200);
const audit = await response.json();
const actions = new Set(audit.entries.map(row => row.action));
for (const action of ['user.update', 'user.note_added', 'user.revoke_sessions', 'provider.update', 'feature.update', 'feature.rollout', 'settings.update', 'incident.created', 'incident.status']) {
  assert.ok(actions.has(action), `missing immutable audit event: ${action}`);
}

// The read-only CEO Copilot must work on aggregate operations data only.
let copilotRequestBody = '';
const fetchBeforeCopilot = globalThis.fetch;
globalThis.fetch = async (_url, init = {}) => {
  copilotRequestBody = String(init.body || '');
  return new Response(JSON.stringify({ choices: [{ message: { content: 'ملخص تشغيلي اختباري.' } }], model: 'nvidia-test-model' }), { status: 200, headers: { 'content-type': 'application/json' } });
};
try {
  response = await worker.fetch(request('/api/owner/copilot', { method: 'POST', body: { message: 'لخص أداء المنصة' } }), env);
  assert.equal(response.status, 200);
  const copilot = await response.json();
  assert.equal(copilot.answer, 'ملخص تشغيلي اختباري.');
  assert.equal(copilot.provider, 'nvidia');
  assert.ok(!copilotRequestBody.includes('person@example.com'), 'Copilot provider prompt must not contain user identities');
} finally { globalThis.fetch = fetchBeforeCopilot; }

// Audit and security trails are append-only at the SQLite schema layer.
assert.throws(() => db.sqlite.prepare("UPDATE admin_audit_logs SET action='tampered' WHERE id=1").run(), /append-only/);
assert.throws(() => db.sqlite.prepare('DELETE FROM admin_audit_logs WHERE id=1').run(), /append-only/);
assert.throws(() => db.sqlite.prepare("UPDATE security_events SET event_type='tampered' WHERE id=1").run(), /append-only/);
assert.throws(() => db.sqlite.prepare('DELETE FROM security_events WHERE id=1').run(), /append-only/);

// Disabling a user atomically revokes all their active sessions.
response = await worker.fetch(request('/api/owner/users/update', { method: 'POST', body: { userId, status: 'disabled', role: 'user' } }), env);
assert.equal(response.status, 200);
const disabledChange = await response.json();
assert.equal(disabledChange.changed, true);
const remainingSessions = await db.prepare('SELECT COUNT(*) AS total FROM sessions WHERE user_id = ?').bind(userId).first();
assert.equal(Number(remainingSessions.total), 0, 'disabling an account must revoke its sessions');
response = await worker.fetch(request('/api/billing/status', { token: tokens.user }), env);
assert.equal(response.status, 401, 'disabled account sessions must no longer authenticate');
response = await worker.fetch(request('/api/owner/users/update', { method: 'POST', body: { userId: ownerId, status: 'disabled' } }), env);
assert.equal(response.status, 400, 'the current owner must not be able to disable their own account');

response = await worker.fetch(request('/api/owner/export/metadata'), env);
assert.equal(response.status, 200);
const metadata = await response.json();
assert.ok(metadata.warning.includes('لا يُعد نسخة احتياطية'));
assert.ok(!JSON.stringify(metadata).includes('password_hash'));
assert.ok(!JSON.stringify(metadata).includes('password_salt'));
assert.ok(metadata.audit.some(row => row.action === 'metadata.export'), 'metadata export itself must be audited');

// Verify static owner UI is present and all owner controls are registered for dynamic templates.
const html = await readFile(new URL('./public/index.html', import.meta.url), 'utf8');
const app = await readFile(new URL('./public/app.js', import.meta.url), 'utf8');
for (const name of ['OWNER HQ', 'data-owner-view="overview"', 'data-owner-view="users"', 'data-owner-view="copilot"', 'data-owner-view="health"', 'ownerContent']) assert.ok(html.includes(name), `missing OWNER HQ UI element ${name}`);
assert.ok(app.includes('MAX RELEASE GUARD'), 'missing staged feature rollout UI');
for (const route of ['/api/owner/overview', '/api/owner/users', '/api/owner/providers', '/api/owner/security', '/api/owner/settings', '/api/owner/audit', '/api/owner/copilot', '/api/owner/diagnostics']) assert.ok(app.includes(route), `missing OWNER HQ client integration ${route}`);
assert.match(html, /owner-launch/);


// V22.1 Owner diagnostics endpoint must expose only safe status flags and report schema completeness.
const visionProbeCalls = [];
env.AI = {
  async run(model, input) {
    visionProbeCalls.push({ model, input });
    return { response: "AHMED AI MAX VISION OK" };
  },
};
response = await worker.fetch(request('/api/owner/diagnostics'), env);
assert.equal(response.status, 200);
const diagnostics = await response.json();
assert.equal(diagnostics.database.schemaReadable, true);
assert.equal(diagnostics.database.schemaReady, true);
assert.deepEqual(diagnostics.database.missingTables, []);
assert.equal(diagnostics.bindings.workersAI, true);
assert.equal(diagnostics.providers.cloudflare.present, true);
assert.ok(!JSON.stringify(diagnostics).includes('test-gemini-key'), 'diagnostics must never expose provider secret values');

// Runner health is probed over HTTPS without sending its shared secret.
const originalOwnerFetch = globalThis.fetch;
env.RUNNER_URL = 'https://runner.example.test';
env.RUNNER_SHARED_SECRET = 'x'.repeat(40);
globalThis.fetch = async (url, init) => {
  assert.equal(String(url), 'https://runner.example.test/health');
  assert.equal(init.method, 'GET');
  assert.equal(new Headers(init.headers).has('authorization'), false, 'health probe must not send the runner secret');
  return new Response(JSON.stringify({ ready: true, checks: { sharedSecretLengthOK: true, e2bApiKeyExists: true } }), {
    status: 200, headers: { 'content-type': 'application/json' },
  });
};
try {
  response = await worker.fetch(request('/api/owner/diagnostics'), env);
  assert.equal(response.status, 200);
  const runnerDiagnostics = await response.json();
  assert.equal(runnerDiagnostics.runnerHealth.reachable, true);
  assert.equal(runnerDiagnostics.runnerHealth.ready, true);
} finally {
  globalThis.fetch = originalOwnerFetch;
}

response = await worker.fetch(request('/api/owner/providers/diagnose', {
  method: 'POST',
  body: { provider: 'cloudflare', multimodal: true },
}), env);
assert.equal(response.status, 200);
const visionDiagnosis = await response.json();
assert.equal(visionDiagnosis.ok, true);
assert.equal(visionDiagnosis.multimodal, true);
assert.equal(visionDiagnosis.model, '@cf/meta/llama-4-scout-17b-16e-instruct');
assert.equal(visionProbeCalls.length, 1);
assert.ok(visionProbeCalls[0].input.messages[1].content.some(part => part.type === 'image_url'));
assert.ok(visionProbeCalls[0].input.messages[1].content.find(part => part.type === 'image_url').image_url.url.startsWith('data:image/png;base64,'));

console.log('PASS: V22.1 OWNER HQ diagnostics and vision probe, V20 auth boundary, paginated user and billing directories, staged release rollout and beta allowlists, quota overrides, notes, session revocation, provider controls with last-provider protection, all feature flags, 260-user pagination, dynamic settings, maintenance registration blocking, incidents, Copilot aggregate-only prompt, append-only logs, auto session revocation, metadata export and OWNER UI.');
