import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateAgentConfig } from './local-engine/local-agent.mjs';

const validConfig = {
  workerUrl: 'https://ahmed-ai.example-account.workers.dev',
  token: 'a'.repeat(96),
  deviceId: '123e4567-e89b-42d3-a456-426614174000',
};
assert.deepEqual(validateAgentConfig(validConfig), validConfig);
assert.throws(() => validateAgentConfig({ ...validConfig, workerUrl: 'http://ahmed-ai.example.workers.dev' }), /HTTPS/);
assert.throws(() => validateAgentConfig({ ...validConfig, token: 'short' }), /48/);
assert.throws(() => validateAgentConfig({ ...validConfig, deviceId: 'not-a-uuid' }), /device ID/);
assert.throws(() => validateAgentConfig({ ...validConfig, workerUrl: 'https://user:pass@example.workers.dev' }), /HTTPS/);

const deploy = await readFile(new URL('./tools/deploy-v60.mjs', import.meta.url), 'utf8');
const worker = await readFile(new URL('./src/index.js', import.meta.url), 'utf8');
const agent = await readFile(new URL('./local-engine/local-agent.mjs', import.meta.url), 'utf8');
const migration = await readFile(new URL('./migrations/0011_local_agent_relay.sql', import.meta.url), 'utf8');
const ui = await readFile(new URL('./public/app.js', import.meta.url), 'utf8');
const wranglerConfig = await readFile(new URL('./wrangler.toml', import.meta.url), 'utf8');
const packageJson = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'));
const commandFile = await readFile(new URL('./DEPLOY_V59.cmd', import.meta.url), 'utf8');
const localEngineServer = await readFile(new URL('./local-engine/server.mjs', import.meta.url), 'utf8');

const requiredStages = [
  'await ensureDependencies();',
  'await ensureCloudflareLogin();',
  'await applyAdditiveMigration();',
  'await setAgentSecret(config.token);',
  'config.workerUrl = await deployWorker',
  'await saveAgentConfig(config);',
  'await startLocalAgent();',
];
let previous = -1;
for (const stage of requiredStages) {
  const position = deploy.indexOf(stage);
  assert.ok(position > previous, `safe one-click order includes ${stage}`);
  previous = position;
}
assert.match(deploy, /wrangler\s+d1\s+execute[\s\S]*0011_local_agent_relay\.sql/);
assert.match(deploy, /verifyWorkerHealth\(url\)/, 'deploy waits for a versioned health response before starting the agent');
assert.match(deploy, /redirect: 'manual'/, 'health probe must reveal redirects instead of accepting a redirected SPA 200');
assert.match(deploy, /cache: 'no-store'/, 'health probe must avoid stale cached health responses');
assert.match(deploy, /wrangler\s+secret\s+bulk[\s\S]*LOCAL_AGENT_TOKEN/);
assert.match(wranglerConfig, /workers_dev\s*=\s*true/);
assert.equal(packageJson.version, '60.1.0');
assert.equal(packageJson.scripts.deploy, 'node tools/deploy-v60.mjs', 'npm run deploy must launch the complete cloud + local-agent orchestrator');
assert.equal(packageJson.scripts['deploy:worker-only'], 'wrangler deploy', 'worker-only deployment must be explicit');
assert.match(commandFile, /node tools\\deploy-v59\.mjs/, 'the Windows deploy button invokes the complete orchestrator');
assert.doesNotMatch(deploy, /spawn\([^)]*cloudflared|trycloudflare|LOCAL_ENGINE_URL|LOCAL_ENGINE_SECRET/i);
assert.match(agent, /\/api\/local-agent\/poll/);
assert.match(agent, /127\.0\.0\.1/);
assert.match(agent, /\/v1\/jobs/);
assert.match(agent, /sleep\(10_000\)/, 'idle relay polling is throttled to a 10-second interval');
assert.match(worker, /version: \"60\.1\.0\"/, 'Worker health announces the patched release version');
assert.match(worker, /\/api\/local-agent\/poll/);
assert.match(worker, /request\.method !== \"POST\"/, 'Local Agent relay accepts POST only');
assert.ok(worker.includes('resultMatch = url.pathname.match'), 'Worker accepts Local Agent job-result callbacks');
assert.match(worker, /local_agent_devices/);
assert.match(worker, /local_agent_jobs/);
assert.match(migration, /CREATE TABLE IF NOT EXISTS local_agent_devices/i);
assert.match(migration, /CREATE TABLE IF NOT EXISTS local_agent_jobs/i);
assert.doesNotMatch(migration, /DROP\s+TABLE|DELETE\s+FROM|ALTER\s+TABLE\s+.*DROP/i);
assert.match(ui, /V59 LOCAL AGENT/);
assert.doesNotMatch(ui, /START_V57_TUNNEL\.cmd|SET_V57_BRIDGE_SECRETS\.cmd/);
assert.match(localEngineServer, /V59 Local Agent uses it locally; no manual Tunnel or Bridge setup is required/);
assert.doesNotMatch(localEngineServer, /Connect it to Cloudflare using SET_V57_BRIDGE_SECRETS/);

console.log('PASS: V59 Agent config validation, outbound HTTPS relay, local-only engine binding, additive D1 schema, and one-click deployment order.');
