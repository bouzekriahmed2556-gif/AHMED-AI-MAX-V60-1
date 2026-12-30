import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const batch = readFileSync(new URL('./DEPLOY_V40.bat', import.meta.url), 'utf8');
const lines = batch.split(/\r?\n/);
const packageJson = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

for (const command of ['npm ci', 'npm test', 'npx wrangler deploy']) {
  const line = lines.find((entry) => entry.toLowerCase().includes(command));
  assert.ok(line, `DEPLOY_V40.bat must invoke ${command}`);
  assert.match(line.trim(), new RegExp(`^call\\s+${command.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}$`, 'i'),
    `${command} must be prefixed with CALL so control returns to the deployment script`);
}

assert.match(batch, /:failed[\s\S]*?pause[\s\S]*?exit \/b 1/i,
  'failure path must pause and return a non-zero exit code');
assert.match(batch, /:missing_node/i, 'missing Node.js must have a handled failure path');
assert.match(batch, /22\.19\.0 or newer/i, 'deployment must enforce the documented Node.js minimum');
assert.ok(packageJson.scripts.test.includes('tests-v40-deploy.mjs'),
  'npm test must include the V40 deployment-script regression test');

console.log('V40 deployment-script regression passed: CALL is used for npm/npx, errors remain visible, and Node.js is checked.');
