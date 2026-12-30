import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import worker from './src/index.js';

const [app, source, version, pkg, lock, serviceWorker] = await Promise.all([
  readFile(new URL('./public/app.js', import.meta.url), 'utf8'),
  readFile(new URL('./src/index.js', import.meta.url), 'utf8'),
  readFile(new URL('./public/version.json', import.meta.url), 'utf8').then(JSON.parse),
  readFile(new URL('./package.json', import.meta.url), 'utf8').then(JSON.parse),
  readFile(new URL('./package-lock.json', import.meta.url), 'utf8').then(JSON.parse),
  readFile(new URL('./public/sw.js', import.meta.url), 'utf8'),
]);

assert.equal(pkg.version, '60.1.0');
assert.equal(lock.version, '60.1.0');
assert.equal(lock.packages[''].version, '60.1.0');
assert.equal(version.version, '60.1.0');
assert.equal(version.cache, 'ahmed-ai-v60-omega-genesis');
assert.match(serviceWorker, /ahmed-ai-v60-omega-genesis/);

// The composer must wrap chat fetch failures and run a health probe instead of
// exposing the browser's opaque "Load failed" message with no context.
assert.match(app, /async function fetchChatResponse\(payload\)/);
assert.match(app, /diagnoseChatTransportFailure\(requestId,error\)/);
assert.match(app, /fetch\('\/api\/health'/);
assert.match(app, /x-max-request-id/);
assert.match(app, /The request was not retried automatically/);
assert.match(app, /لم أكرر الطلب تلقائياً/);
assert.match(app, /const \{response,requestId:chatRequestId\}=await fetchChatResponse\(chatPayload\)/);
assert.match(app, /catch\(bodyError\).*diagnoseChatTransportFailure\(chatRequestId,bodyError\)/s);

// Correlation IDs from the client are accepted only in the bounded MAX format.
assert.match(source, /const suppliedRequestId = String\(request\.headers\.get\("x-max-request-id"\)/);
assert.match(source, /\^max-\[A-Za-z0-9-\]\{8,72\}\$/);

const requestId = 'max-v52-health-test-0001';
const healthResponse = await worker.fetch(new Request('https://worker.example/api/health', {
  method: 'GET',
  headers: { 'x-max-request-id': requestId },
}), {});
assert.equal(healthResponse.status, 200);
assert.equal(healthResponse.headers.get('x-request-id'), requestId);
const healthBody = await healthResponse.json();
assert.equal(healthBody.ok, true);
assert.equal(healthBody.version, '60.1.0');

const invalidIdResponse = await worker.fetch(new Request('https://worker.example/api/health', {
  method: 'GET',
  headers: { 'x-max-request-id': 'bad/id with spaces' },
}), {});
assert.equal(invalidIdResponse.status, 200);
assert.notEqual(invalidIdResponse.headers.get('x-request-id'), 'bad/id with spaces');

console.log('V52 chat transport diagnostics passed: client trace ID, public Worker health probe, safe ID validation, and localized network-failure diagnosis.');
