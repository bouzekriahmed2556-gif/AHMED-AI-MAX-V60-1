import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readLocalEngineSecret, verifyLocalEngineTunnel } from './v57-bridge-config.mjs';
import { parseQuickTunnelUrl, verifyTunnelWithRetry } from './v58-deploy-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.AHMED_ENGINE_PORT || 8877);
const LOCAL_HEALTH_URL = `http://127.0.0.1:${PORT}/health`;
const STATE_ROOT = path.join(process.env.LOCALAPPDATA || process.env.APPDATA || os.tmpdir(), 'AHMED AI MAX', 'V58');
const MAX_LOCAL_START_MS = 45_000;
const MAX_TUNNEL_START_MS = 120_000;

let managedEngine = null;
let tunnelProcess = null;
let tunnelLogStream = null;
let deploymentSucceeded = false;
let shuttingDown = false;
let unexpectedShutdown = false;
let bridgeSecretsUpdated = false;
let resolveStopped = null;
const externalCommands = new Set();

function section(text) {
  console.log(`\n${'='.repeat(72)}\n${text}\n${'='.repeat(72)}`);
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function localHealth() {
  try {
    const response = await fetch(LOCAL_HEALTH_URL, { signal: AbortSignal.timeout(2500), headers: { accept: 'application/json' } });
    const body = await response.json().catch(() => null);
    return { reachable: true, status: response.status, body };
  } catch (error) {
    return { reachable: false, error: error?.code || error?.cause?.code || error?.message || 'FETCH_FAILED' };
  }
}

function attachLog(child, logFile, prefix = '') {
  const stream = createWriteStream(logFile, { flags: 'a' });
  for (const source of [child.stdout, child.stderr]) {
    if (!source) continue;
    source.on('data', chunk => {
      stream.write(chunk);
      const text = chunk.toString('utf8');
      for (const line of text.split(/\r?\n/).filter(Boolean)) {
        if (prefix === '[TUNNEL]') console.log(`${prefix} ${line}`);
        else if (/listening|startup failed|error/i.test(line)) console.log(`${prefix} ${line}`);
      }
    });
  }
  child.once('close', () => stream.end());
  return stream;
}

async function ensureLocalEngine() {
  section('[1/7] LOCAL ENGINE — check or start automatically');
  if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error('AHMED_ENGINE_PORT غير صالح.');
  const current = await localHealth();
  if (current.reachable) {
    if (current.status !== 200 || current.body?.service !== 'ahmed-ai-max-v57-local-engine') {
      throw new Error(`المنفذ ${PORT} مشغول بخدمة أخرى أو أن /health لا يطابق Local Engine V57. لم يتم إيقافها أو تغييرها.`);
    }
    if (current.body.ready !== true) throw new Error('Local Engine موجود لكنه غير جاهز؛ راجع Node.js وسجل تشغيله.');
    console.log(`PASS: Local Engine already ready on 127.0.0.1:${PORT}.`);
    return { startedHere: false };
  }

  await mkdir(STATE_ROOT, { recursive: true });
  const logFile = path.join(STATE_ROOT, 'local-engine.log');
  const child = spawn(process.execPath, ['local-engine/server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, AHMED_ENGINE_PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  managedEngine = child;
  attachLog(child, logFile, '[LOCAL]');
  child.once('error', error => console.error(`[LOCAL] Failed to start: ${error.message}`));

  const deadline = Date.now() + MAX_LOCAL_START_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode) throw new Error(`Local Engine process exited before becoming ready. Log: ${logFile}`);
    const state = await localHealth();
    if (state.reachable) {
      if (state.status !== 200 || state.body?.service !== 'ahmed-ai-max-v57-local-engine') {
        throw new Error(`المنفذ ${PORT} يستجيب بخدمة غير Local Engine V57. أوقف الفحص دون المساس بالخدمة الأخرى.`);
      }
      if (state.body.ready === true) {
        console.log(`PASS: Local Engine started and ready on 127.0.0.1:${PORT}.`);
        return { startedHere: true, logFile };
      }
    }
    await sleep(1000);
  }
  throw new Error(`انتهت مهلة تشغيل Local Engine بعد ${MAX_LOCAL_START_MS / 1000} ثانية. راجع: ${logFile}`);
}

function findCloudflared() {
  const candidates = [
    process.env.AHMED_CLOUDFLARED_PATH,
    'C:\\Program Files\\Cloudflare\\cloudflared.exe',
    'C:\\Program Files (x86)\\cloudflared\\cloudflared.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'cloudflared', 'cloudflared.exe'),
  ].filter(Boolean);
  for (const candidate of candidates) if (existsSync(candidate)) return candidate;

  const result = spawnSync(process.platform === 'win32' ? 'where.exe' : 'which', ['cloudflared'], { encoding: 'utf8', windowsHide: true });
  if (result.status === 0) {
    const found = String(result.stdout || '').split(/\r?\n/).map(line => line.trim()).find(line => line && existsSync(line));
    if (found) return found;
  }
  throw new Error('لم يتم العثور على cloudflared.exe. ثبّت cloudflared أو اضبط AHMED_CLOUDFLARED_PATH ثم أعد DEPLOY_V58.cmd.');
}

async function startQuickTunnel() {
  section('[2/7] CLOUDFLARE QUICK TUNNEL — create and wait for a live session');
  const cloudflared = findCloudflared();
  const version = spawnSync(cloudflared, ['--version'], { encoding: 'utf8', windowsHide: true });
  if (version.status !== 0) throw new Error('تم العثور على cloudflared لكن تعذر تشغيل --version.');
  console.log(String(version.stdout || version.stderr || '').trim());

  await mkdir(STATE_ROOT, { recursive: true });
  const logFile = path.join(STATE_ROOT, 'cloudflared.log');
  tunnelProcess = spawn(cloudflared, ['tunnel', '--url', `http://127.0.0.1:${PORT}`], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  tunnelLogStream = attachLog(tunnelProcess, logFile, '[TUNNEL]');

  const tunnelInfo = await new Promise((resolve, reject) => {
    let tunnelUrl = '';
    let registered = false;
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      error ? reject(error) : resolve(value);
    };
    const check = () => {
      if (tunnelUrl && registered) finish(null, { url: tunnelUrl, logFile });
    };
    const timer = setTimeout(() => finish(new Error(`لم يكتمل اتصال Quick Tunnel خلال ${MAX_TUNNEL_START_MS / 1000} ثانية. راجع: ${logFile}`)), MAX_TUNNEL_START_MS);

    for (const source of [tunnelProcess.stdout, tunnelProcess.stderr]) {
      if (!source) continue;
      const lines = createInterface({ input: source });
      lines.on('line', line => {
        const parsed = parseQuickTunnelUrl(line);
        if (parsed) tunnelUrl = parsed;
        if (/Registered tunnel connection/i.test(line)) registered = true;
        check();
      });
    }
    tunnelProcess.once('error', error => finish(new Error(`تعذر تشغيل cloudflared: ${error.message}`)));
    tunnelProcess.once('exit', (code, signal) => {
      if (!settled) finish(new Error(`انتهت عملية cloudflared قبل تسجيل النفق (code=${code}, signal=${signal || 'none'}). راجع ${logFile}`));
    });
  });

  console.log(`PASS: Tunnel connection registered. Current URL: ${tunnelInfo.url}`);
  console.log('سيبقى عنوان Quick Tunnel صالحاً ما دامت عملية cloudflared تعمل وهذه النافذة مفتوحة.');
  return tunnelInfo;
}

async function runNpm(args, label) {
  return runExternal(label, process.platform === 'win32' ? 'cmd.exe' : 'npm', process.platform === 'win32' ? ['/d', '/s', '/c', `npm ${args.join(' ')}`] : args, {});
}

async function runExternal(label, executable, args, { stdinText = undefined, cwd = ROOT } = {}) {
  console.log(`\n> ${label}`);
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd,
      env: process.env,
      windowsHide: false,
      stdio: stdinText === undefined ? 'inherit' : ['pipe', 'inherit', 'inherit'],
    });
    externalCommands.add(child);
    child.once('error', error => { externalCommands.delete(child); reject(new Error(`${label}: ${error.message}`)); });
    child.once('close', code => { externalCommands.delete(child); code === 0 ? resolve() : reject(new Error(`${label} failed with exit code ${code}.`)); });
    if (stdinText !== undefined) child.stdin.end(stdinText);
  });
}

async function runWrangler(args, label, stdinText) {
  if (process.platform === 'win32') {
    const commandLine = `npx wrangler ${args.join(' ')}`;
    return runExternal(label, process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', commandLine], { stdinText });
  }
  return runExternal(label, 'npx', ['wrangler', ...args], { stdinText });
}

async function installAndTest() {
  section('[3/7] DEPENDENCIES + REGRESSION TESTS');
  const wranglerEntry = path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  if (!existsSync(wranglerEntry)) {
    console.log('Dependencies are missing. Running npm ci with the locked package versions...');
    await runNpm(['ci'], 'npm ci');
  } else {
    console.log('PASS: Locked dependencies already exist; npm ci skipped.');
  }

  const checks = [
    ['src/index.js'], ['public/app.js'], ['local-engine/server.mjs'],
    ['tools/set-v57-bridge-secrets.mjs'], ['tools/deploy-v58.mjs'], ['tools/v58-deploy-core.mjs'], ['tools/public-dns-https.mjs'],
  ];
  for (const [file] of checks) await runExternal(`node --check ${file}`, process.execPath, ['--check', file]);
  await runNpm(['test'], 'npm test — V21 through V58 regression suite');
  console.log('PASS: Syntax and regression test suite completed.');
}

async function ensureWranglerLogin() {
  section('[4/7] CLOUDFLARE AUTHENTICATION');
  try {
    await runWrangler(['whoami'], 'wrangler whoami');
  } catch {
    console.log('Wrangler is not authenticated. Starting the official browser login flow...');
    await runWrangler(['login'], 'wrangler login');
    await runWrangler(['whoami'], 'wrangler whoami — verify login');
  }
  console.log('PASS: Wrangler authentication is available.');
}

async function verifyTunnel(url, secret) {
  section('[5/7] BRIDGE PREFLIGHT — DNS + public health + Bearer-authenticated engine inventory');
  const result = await verifyTunnelWithRetry(url, secret, verifyLocalEngineTunnel, {
    attempts: 40,
    delayMs: 3000,
    onRetry: (attempt, total, error) => console.log(`Tunnel DNS/health check is retrying (${attempt}/${total}): ${error.message}`),
  });
  console.log(`PASS: Tunnel verified. ${result.readyCount}/${result.engineCount} engines currently report ready.`);
  return result;
}

function getWorkerName() {
  const config = requireText(path.join(ROOT, 'wrangler.toml'));
  const match = config.match(/^\s*name\s*=\s*["']([^"']+)["']/m);
  if (!match) throw new Error('لم أستطع قراءة اسم Worker من wrangler.toml.');
  return match[1];
}

function requireText(file) {
  const { readFileSync } = require('node:fs');
  return readFileSync(file, 'utf8');
}

async function updateBridgeSecrets(url, secret) {
  section('[6/7] BRIDGE — update both Worker secrets in one Wrangler bulk request');
  const workerName = getWorkerName();
  const payload = JSON.stringify({ LOCAL_ENGINE_URL: url, LOCAL_ENGINE_SECRET: secret });
  // Wrangler reads JSON from stdin when no file is supplied. Secrets are not written to disk or printed.
  await runWrangler(['secret', 'bulk', '--name', workerName], 'wrangler secret bulk — LOCAL_ENGINE_URL + LOCAL_ENGINE_SECRET', payload);
  console.log('PASS: Both bridge secrets were submitted together. Existing unrelated Worker secrets are not included in this update.');
}

async function deployWorker() {
  section('[7/7] CLOUDFLARE WORKER DEPLOY');
  await runWrangler(['deploy'], 'wrangler deploy');
  console.log('PASS: Wrangler deploy command completed successfully. No D1 migration or database reset was run.');
}

async function waitUntilStopped({ deployed }) {
  console.log('\n' + '='.repeat(72));
  console.log(deployed ? 'V58 DEPLOY COMPLETE — Local Engine + Quick Tunnel remain active.' : 'BRIDGE VALUES UPDATED — Worker deploy did not complete; Tunnel remains active to avoid breaking the current bridge.');
  console.log('Keep this window open while OWNER HQ needs the local engines.');
  console.log('Press Ctrl+C to stop the Tunnel and the Local Engine started by this script.');
  console.log('='.repeat(72));
  await new Promise(resolve => {
    resolveStopped = resolve;
    if (shuttingDown) return resolve();
    const finish = () => {
      if (shuttingDown) return;
      shuttingDown = true;
      resolve();
    };
    const monitor = () => {
      if (tunnelProcess && tunnelProcess.exitCode !== null) {
        console.error('\nWARNING: cloudflared stopped. OWNER HQ local engine bridge is now offline; run DEPLOY_V58.cmd again to refresh it.');
        unexpectedShutdown = true;
        finish();
      } else if (managedEngine && managedEngine.exitCode !== null) {
        console.error('\nWARNING: Local Engine stopped. OWNER HQ local engine bridge is now offline.');
        unexpectedShutdown = true;
        finish();
      } else if (!shuttingDown) setTimeout(monitor, 2000).unref();
    };
    setTimeout(monitor, 2000).unref();
  });
}

async function cleanup() {
  for (const child of [...externalCommands, tunnelProcess, managedEngine]) {
    if (child && child.exitCode === null && child.signalCode === null) {
      try { child.kill(); } catch {}
    }
  }
  if (tunnelLogStream && !tunnelLogStream.closed) tunnelLogStream.end();
  await sleep(300);
}

export async function main() {
  console.log('AHMED AI MAX V58 — ONE-CLICK LOCAL + TUNNEL + BRIDGE + DEPLOY');
  console.log('No D1 migration, database reset, provider-order change, or API-key rotation is performed.');
  try {
    if (Number(process.versions.node.split('.')[0]) < 22 || (Number(process.versions.node.split('.')[0]) === 22 && Number(process.versions.node.split('.')[1]) < 19)) {
      throw new Error(`Node.js 22.19.0 or newer is required. Current version: ${process.versions.node}`);
    }
    await installAndTest();
    await ensureWranglerLogin();
    await ensureLocalEngine();
    const { url } = await startQuickTunnel();
    const secret = await readLocalEngineSecret({ env: process.env });
    await verifyTunnel(url, secret);
    await updateBridgeSecrets(url, secret);
    bridgeSecretsUpdated = true;
    await deployWorker();
    deploymentSucceeded = true;
    console.log(`\nACTIVE BRIDGE URL: ${url}`);
    await waitUntilStopped({ deployed: true });
    if (unexpectedShutdown) process.exitCode = 1;
  } catch (error) {
    if (shuttingDown) {
      console.log('\nتم إيقاف V58 بطلب المستخدم.');
      process.exitCode = 130;
    } else {
      console.error(`\nV58 DEPLOY STOPPED SAFELY: ${error?.message || error}`);
      console.error('لم يتم تجاوز خطوة فاشلة، ولم يتم تنفيذ أي D1 migration أو reset.');
      process.exitCode = 1;
      if (bridgeSecretsUpdated && tunnelProcess?.exitCode === null) await waitUntilStopped({ deployed: false });
    }
  } finally {
    if (!deploymentSucceeded || shuttingDown) await cleanup();
  }
}


function handleProcessSignal(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  process.exitCode = signal === 'SIGINT' ? 130 : 143;
  console.log(`\nReceived ${signal}; stopping V58-managed processes...`);
  for (const child of [...externalCommands, tunnelProcess, managedEngine]) {
    if (child && child.exitCode === null && child.signalCode === null) {
      try { child.kill(); } catch {}
    }
  }
  if (resolveStopped) resolveStopped();
}

process.once('SIGINT', () => handleProcessSignal('SIGINT'));
process.once('SIGTERM', () => handleProcessSignal('SIGTERM'));

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === pathToFileURL(fileURLToPath(import.meta.url)).href) {
  main();
}
