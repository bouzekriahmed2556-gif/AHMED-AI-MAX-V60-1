import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseQuickTunnelUrl, isRetryableTunnelError, verifyTunnelWithRetry } from './tools/v58-deploy-core.mjs';
import { createPublicDnsLookup } from './tools/public-dns-https.mjs';

assert.equal(
  parseQuickTunnelUrl('INF | Your quick Tunnel has been created! Visit it at https://noted-skins-reason-christina.trycloudflare.com'),
  'https://noted-skins-reason-christina.trycloudflare.com',
);
assert.equal(parseQuickTunnelUrl('documentation: https://developers.cloudflare.com/tunnel/'), '');
assert.equal(parseQuickTunnelUrl('http://not-a-tunnel.example.com'), '');
assert.equal(isRetryableTunnelError('getaddrinfo ENOTFOUND demo.trycloudflare.com'), true);
assert.equal(isRetryableTunnelError('DNS resolver ETIMEOUT'), true);
assert.equal(isRetryableTunnelError('Cloudflare Tunnel Error 1033'), true);
assert.equal(isRetryableTunnelError('HTTP 403 from Cloudflare Access'), false);
assert.equal(isRetryableTunnelError('Local Engine secret mismatch HTTP 401'), false);

class FakeResolver {
  setServers(servers) { this.server = servers[0]; }
  async resolve4(hostname) {
    assert.equal(hostname, 'fresh.trycloudflare.com');
    return ['104.16.230.132', '104.16.231.132'];
  }
  async resolve6() {
    const error = new Error('no AAAA record');
    error.code = 'ENODATA';
    throw error;
  }
}
const publicLookup = createPublicDnsLookup({ servers: ['1.1.1.1'], ResolverClass: FakeResolver });
const publicAddresses = await new Promise((resolve, reject) => publicLookup('fresh.trycloudflare.com', { all: true }, (error, addresses) => error ? reject(error) : resolve(addresses)));
assert.deepEqual(publicAddresses, [
  { address: '104.16.230.132', family: 4 },
  { address: '104.16.231.132', family: 4 },
], 'public DNS lookup returns A records without relying on the Windows system resolver');

let calls = 0;
const verified = await verifyTunnelWithRetry('https://demo.trycloudflare.com', 'hidden-secret', async () => {
  calls += 1;
  if (calls < 3) throw new Error('ENOTFOUND');
  return { readyCount: 2, engineCount: 3 };
}, { attempts: 4, delayMs: 0, wait: async () => {} });
assert.equal(calls, 3);
assert.deepEqual(verified, { readyCount: 2, engineCount: 3 });

calls = 0;
await assert.rejects(() => verifyTunnelWithRetry('https://demo.trycloudflare.com', 'hidden-secret', async () => {
  calls += 1;
  throw new Error('HTTP 403 from Cloudflare Access');
}, { attempts: 5, delayMs: 0, wait: async () => {} }), /HTTP 403/);
assert.equal(calls, 1, 'permanent access denials must fail without repeated retries');

console.log('PASS: V58 automatic URL extraction, public DNS lookup fallback, transient retry, permanent-denial stop, and pre-deploy safety helpers.');

const orchestrator = await readFile(new URL('./tools/deploy-v58.mjs', import.meta.url), 'utf8');
const orderedStages = [
  'await installAndTest();',
  'await ensureWranglerLogin();',
  'await ensureLocalEngine();',
  'const { url } = await startQuickTunnel();',
  'await verifyTunnel(url, secret);',
  'await updateBridgeSecrets(url, secret);',
  'await deployWorker();',
];
let previousIndex = -1;
for (const stage of orderedStages) {
  const index = orchestrator.indexOf(stage);
  assert.ok(index > previousIndex, `deployment stage is ordered safely: ${stage}`);
  previousIndex = index;
}
assert.match(orchestrator, /secret', 'bulk'/, 'both bridge secrets are uploaded with one Wrangler bulk call');
assert.doesNotMatch(orchestrator, /d1\s+(?:execute|delete|drop)|db:migrate:remote|DROP TABLE/i, 'the one-click deploy must not mutate or reset D1');

console.log('PASS: V58 guarded deploy stage order, bulk-secret handoff, and no-D1-mutation guarantees.');
