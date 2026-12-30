import assert from 'node:assert/strict';
import { chatStreamResponse } from './src/index.js';

const originalError = console.error;
const logs = [];
console.error = (...args) => logs.push(args);
try {
  async function* brokenStream() {
    yield 'جزء من الإجابة';
    throw new Error('Bearer stream_secret_token api_key=private_value');
  }
  const response = chatStreamResponse(brokenStream(), { requestId: 'req-v25-stream-123' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-request-id'), 'req-v25-stream-123');
  const body = await response.text();
  assert.match(body, /جزء من الإجابة/);
  assert.match(body, /event: error/);
  assert.match(body, /req-v25-stream-123/);
  assert.match(body, /انقطع البث/);
  assert.equal(body.includes('stream_secret_token'), false);
  assert.equal(body.includes('private_value'), false);
  assert.equal(logs.length, 1);
  const logText = JSON.stringify(logs[0]);
  assert.equal(logText.includes('stream_secret_token'), false);
  assert.equal(logText.includes('private_value'), false);
} finally {
  console.error = originalError;
}
console.log('PASS: SSE provider interruption returns safe message and trace ID without exposing secrets.');
