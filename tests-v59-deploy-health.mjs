import assert from 'node:assert/strict';
import { verifyWorkerHealth } from './tools/deploy-v60.mjs';

const response = (status, body, headers = { 'content-type': 'application/json; charset=utf-8' }) => new Response(body, { status, headers });
let calls = 0;
const health = await verifyWorkerHealth('https://ahmed-ai.example-account.workers.dev', {
  attempts: 3,
  intervalMs: 0,
  wait: async () => {},
  fetchImpl: async (url, options) => {
    calls += 1;
    assert.equal(new URL(url).pathname, '/api/health');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.cache, 'no-store');
    if (calls === 1) return response(200, JSON.stringify({ ok: true, service: 'ahmed-ai-max', version: '59.0.1', localAgentRelay: true }));
    return response(200, JSON.stringify({ ok: true, service: 'ahmed-ai-max', version: '60.1.0', localAgentRelay: true }));
  },
});
assert.equal(calls, 2, 'health check waits for the deployed release to propagate at the edge');
assert.equal(health.version, '60.1.0');

let mismatchCalls = 0;
await assert.rejects(() => verifyWorkerHealth('https://ahmed-ai.example-account.workers.dev', {
  attempts: 2,
  intervalMs: 0,
  wait: async () => {},
  fetchImpl: async () => {
    mismatchCalls += 1;
    return response(200, '<html>old deployment</html>', { 'content-type': 'text/html' });
  },
}), /HTTP 200; content-type=text\/html; service=\(missing\/non-JSON\)/);
assert.equal(mismatchCalls, 2, 'a generic SPA/HTML HTTP 200 must not be mistaken for a healthy Worker');

let forbiddenCalls = 0;
await assert.rejects(() => verifyWorkerHealth('https://ahmed-ai.example-account.workers.dev', {
  attempts: 5,
  intervalMs: 0,
  wait: async () => {},
  fetchImpl: async () => { forbiddenCalls += 1; return response(403, JSON.stringify({ error: 'Access denied' })); },
}), /HTTP 403/);
assert.equal(forbiddenCalls, 1, 'an access denial stops without wasting retries');

console.log('PASS: V60.1.0 post-deploy health polling, no-cache/manual-redirect checks, useful HTTP 200 diagnostics, and safe 401/403 stop.');
