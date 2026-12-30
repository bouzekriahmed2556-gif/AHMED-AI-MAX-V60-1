import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isOwnerAccount } from './src/index.js';

const config = await readFile(new URL('./wrangler.toml', import.meta.url), 'utf8');
const worker = await readFile(new URL('./src/index.js', import.meta.url), 'utf8');
const tunnelLauncher = await readFile(new URL('./START_V57_TUNNEL.cmd', import.meta.url), 'utf8');
const localCheck = await readFile(new URL('./CHECK_V57_LOCAL_ENGINE.cmd', import.meta.url), 'utf8');
const bridgeHelper = await readFile(new URL('./tools/v57-bridge-config.mjs', import.meta.url), 'utf8');

assert.match(config, /^compatibility_flags\s*=\s*\[[^\]]*fetch_redirect_error[^\]]*\]/m);
assert.match(worker, /redirect:\s*['"]error['"]/);
assert.match(worker, /LOCAL_ENGINE_SECRET/);
assert.match(bridgeHelper, /Error 1033/);
assert.match(tunnelLauncher, /\/health/);
assert.match(tunnelLauncher, /Every Quick Tunnel restart can generate a DIFFERENT URL/);
assert.match(localCheck, /\/health/);
assert.match(localCheck, /GET \/ returns Unauthorized by design/);

const ownerEnv = { OWNER_EMAIL: 'BOUZEKRI.AHMED@example.com' };
assert.equal(isOwnerAccount(ownerEnv, { email: 'bouzekri.ahmed@example.com', role: 'admin' }), true);
assert.equal(isOwnerAccount(ownerEnv, { email: ' BOUZEKRI.AHMED@example.com ', role: 'user' }), true);
assert.equal(isOwnerAccount(ownerEnv, { email: 'other@example.com', role: 'admin' }), false);
assert.equal(isOwnerAccount({ OWNER_EMAIL: '' }, { email: 'bouzekri.ahmed@example.com', role: 'admin' }), false);

console.log('PASS: V57 bridge compatibility — owner identity, strict email isolation, authenticated redirect:error bridge, Cloudflare 1033 diagnosis, and Windows Quick Tunnel preflight checks.');
