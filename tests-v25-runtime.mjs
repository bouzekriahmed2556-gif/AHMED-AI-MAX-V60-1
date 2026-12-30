import assert from 'node:assert/strict';
import Worker from './src/index.js';
import { readFile } from 'node:fs/promises';

// Regression test for the production HTTP 500 reported by the user:
// /api/chat previously read `owner` for personalization before its const declaration.
const source = await readFile(new URL('./src/index.js', import.meta.url), 'utf8');
const chatRouteStart = source.indexOf('if (url.pathname === "/api/chat")');
assert.notEqual(chatRouteStart, -1, 'chat route must exist');
const chatRouteEnd = source.indexOf('if (url.pathname === "/api/projects"', chatRouteStart);
const chatRoute = source.slice(chatRouteStart, chatRouteEnd === -1 ? undefined : chatRouteEnd);
const ownerDeclaration = chatRoute.indexOf('const owner = ownerRequest;');
const ownerPersonalizationRead = chatRoute.indexOf('if (!owner && sub.displayName)');
assert.ok(ownerDeclaration >= 0, 'chat route must define the owner flag');
assert.ok(ownerPersonalizationRead >= 0, 'chat route must retain non-owner personalization');
assert.ok(ownerDeclaration < ownerPersonalizationRead, 'owner must be initialized before personalization reads it');
assert.equal((chatRoute.match(/const owner\s*=/g) || []).length, 1, 'chat route must not redeclare owner later');

const originalError = console.error;
const logged = [];
console.error = (...args) => logged.push(args);
try {
  const response = await Worker.fetch(
    new Request('https://ahmed-ai.example/not-a-static-file'),
    { ASSETS: { fetch: async () => { throw new Error('Bearer super_secret_token_value'); } } },
  );
  assert.equal(response.status, 500);
  assert.equal(response.headers.get('x-request-id')?.length > 8, true);
  const payload = await response.json();
  assert.equal(payload.requestId, response.headers.get('x-request-id'));
  assert.match(payload.error, /خطأ داخلي/);
  assert.equal(JSON.stringify(payload).includes('super_secret_token_value'), false);
  assert.equal(logged.length, 1);
  const logText = JSON.stringify(logged[0]);
  assert.equal(logText.includes('super_secret_token_value'), false);
} finally {
  console.error = originalError;
}

console.log('PASS: chat owner initialization order, Worker unexpected-error boundary, correlation ID, safe public message, and secret-safe diagnostics.');
