import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { readLocalEngineSecret, verifyLocalEngineTunnel } from './v57-bridge-config.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rl = readline.createInterface({ input, output });

function runSecretPut(name, value) {
  return new Promise((resolve, reject) => {
    const command = process.platform === 'win32' ? 'cmd.exe' : 'npx';
    const args = process.platform === 'win32' ? ['/d', '/s', '/c', `npx wrangler secret put ${name}`] : ['wrangler', 'secret', 'put', name];
    const child = spawn(command, args, { cwd: root, stdio: ['pipe', 'inherit', 'inherit'], windowsHide: false });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolve() : reject(new Error(`wrangler secret put ${name} exited with ${code}`)));
    child.stdin.end(`${value}\n`);
  });
}

try {
  const urlText = (await rl.question('Paste the HTTPS Cloudflare Tunnel URL (no path/query): ')).trim().replace(/\/+$/, '');
  const url = new URL(urlText);
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) {
    throw new Error('The tunnel URL must be a clean HTTPS origin, for example https://random.trycloudflare.com');
  }

  console.log('\nChecking Local Runner and reading its existing secret...');
  const secret = await readLocalEngineSecret();

  console.log('\nVerifying the Tunnel URL and protected engine route before changing Worker secrets...');
  const probe = await verifyLocalEngineTunnel(url.origin, secret);
  console.log(`Tunnel verified: ${probe.readyCount}/${probe.engineCount} engines ready. No secret values are displayed.`);

  console.log('\nSetting Worker secret LOCAL_ENGINE_URL...');
  await runSecretPut('LOCAL_ENGINE_URL', url.origin);
  console.log('\nSetting Worker secret LOCAL_ENGINE_SECRET...');
  await runSecretPut('LOCAL_ENGINE_SECRET', secret);
  console.log('\nBoth Worker secrets were submitted successfully. Deploy the Worker with: npx wrangler deploy');
} catch (error) {
  console.error(`\nBridge setup failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  rl.close();
}
