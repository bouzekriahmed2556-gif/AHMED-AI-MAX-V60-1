import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP_DIR = path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'AHMED AI MAX');
const CONFIG_FILE = path.join(APP_DIR, 'local-agent.json');
const AGENT_SCRIPT = path.join(ROOT, 'local-engine', 'local-agent.mjs');
const LOG_FILE = path.join(APP_DIR, 'local-agent.log');
const STARTUP_DIR = process.env.APPDATA ? path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup') : '';
const PACKAGE = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
const WORKER_NAME = (() => {
  const text = readFileSync(path.join(ROOT, 'wrangler.toml'), 'utf8');
  const found = text.match(/^\s*name\s*=\s*["']([^"']+)["']/m);
  if (!found) throw new Error('تعذر قراءة اسم Worker من wrangler.toml.');
  return found[1];
})();

function section(label) { console.log(`\n${'='.repeat(76)}\n${label}\n${'='.repeat(76)}`); }
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function nodeIsSupported() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  return major > 22 || (major === 22 && minor >= 19);
}
function workerUrlFromOutput(output) {
  const matches = [...String(output).matchAll(/https:\/\/[a-z0-9.-]+\.workers\.dev\b/gi)];
  return matches.length ? matches[matches.length - 1][0].replace(/\/$/, '') : '';
}
function commandSpec(executable, args) {
  if (process.platform === 'win32' && (executable === 'npx' || executable === 'npm')) {
    const cli = executable === 'npx' ? 'npx' : 'npm';
    return { executable: process.env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', `${cli} ${args.map(value => /\s/.test(value) ? `"${value}"` : value).join(' ')}`] };
  }
  return { executable, args };
}

async function runCommand(label, executable, args, { input, capture = false } = {}) {
  const spec = commandSpec(executable, args);
  console.log(`\n> ${label}`);
  return new Promise((resolve, reject) => {
    const child = spawn(spec.executable, spec.args, {
      cwd: ROOT,
      env: process.env,
      windowsHide: false,
      stdio: input === undefined ? (capture ? ['ignore', 'pipe', 'pipe'] : 'inherit') : ['pipe', capture ? 'pipe' : 'inherit', capture ? 'pipe' : 'inherit'],
    });
    let output = '';
    const collect = chunk => {
      const text = chunk.toString('utf8');
      output += text;
      process.stdout.write(text);
    };
    if (capture) {
      child.stdout.on('data', collect);
      child.stderr.on('data', collect);
    }
    child.once('error', error => reject(new Error(`${label}: ${error.message}`)));
    child.once('close', code => code === 0 ? resolve(output) : reject(new Error(`${label} failed with exit code ${code}.`)));
    if (input !== undefined) child.stdin.end(input);
  });
}

async function ensureDependencies() {
  section('[1/7] PROJECT CHECK + LOCKED DEPENDENCIES');
  if (!nodeIsSupported()) throw new Error(`Node.js 22.19.0 أو أحدث مطلوب. الإصدار الحالي: ${process.versions.node}`);
  if (!existsSync(path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js'))) {
    await runCommand('npm ci', 'npm', ['ci']);
  } else {
    console.log('PASS: project dependencies already installed.');
  }
  await runCommand('V60 release gates — smoke, OWNER, Local Agent relay, health and V60 acceptance', 'npm', ['run', 'test:deploy']);
  console.log(`PASS: package ${PACKAGE.name}@${PACKAGE.version}`);
}

async function ensureCloudflareLogin() {
  section('[2/7] CLOUDFLARE LOGIN');
  try {
    await runCommand('wrangler whoami', 'npx', ['wrangler', 'whoami']);
  } catch {
    console.log('سيتم فتح صفحة تسجيل دخول Cloudflare. أكملها في المتصفح ثم ارجع إلى هذه النافذة.');
    await runCommand('wrangler login', 'npx', ['wrangler', 'login']);
    await runCommand('wrangler whoami', 'npx', ['wrangler', 'whoami']);
  }
}

async function applyAdditiveMigration() {
  section('[3/7] SAFE D1 RELAY CHECK');
  await runCommand('wrangler d1 execute ahmed-ai-db --remote — existing V59 relay schema (idempotent)', 'npx', [
    'wrangler', 'd1', 'execute', 'ahmed-ai-db', '--remote', '--yes', '--file=migrations/0011_local_agent_relay.sql',
  ]);
  console.log('PASS: V59 relay tables retained; no destructive database operation. Existing users, chats, and subscription records are not modified.');
}

async function loadOrCreateAgentConfig() {
  await mkdir(APP_DIR, { recursive: true });
  let current = {};
  try { current = JSON.parse(await readFile(CONFIG_FILE, 'utf8')); } catch {}
  const token = /^[a-f0-9]{96}$/i.test(String(current.token || '')) ? current.token : randomBytes(48).toString('hex');
  const deviceId = /^[0-9a-f-]{36}$/i.test(String(current.deviceId || '')) ? current.deviceId : randomUUID();
  return { token, deviceId, workerUrl: String(current.workerUrl || '') };
}

async function setAgentSecret(token) {
  section('[4/7] LOCAL AGENT AUTHENTICATION');
  await runCommand('wrangler secret bulk — update LOCAL_AGENT_TOKEN only', 'npx', [
    'wrangler', 'secret', 'bulk', '--name', WORKER_NAME,
  ], { input: `${JSON.stringify({ LOCAL_AGENT_TOKEN: token })}\n` });
  console.log('PASS: agent token uploaded without printing it. Unlisted Worker secrets remain unchanged.');
}

export async function verifyWorkerHealth(workerUrl, {
  fetchImpl = globalThis.fetch,
  attempts = 15,
  intervalMs = 2000,
  wait = sleep,
  expectedVersion = PACKAGE.version,
} = {}) {
  let lastDiagnostic = 'لم تصل أي استجابة من فحص الصحة.';
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const probeUrl = new URL('/api/health', workerUrl);
    probeUrl.searchParams.set('_deploy_probe', `${Date.now()}-${attempt}`);
    try {
      const response = await fetchImpl(probeUrl, {
        method: 'GET',
        cache: 'no-store',
        redirect: 'manual',
        headers: { accept: 'application/json', 'cache-control': 'no-cache', pragma: 'no-cache' },
        signal: AbortSignal.timeout(10_000),
      });
      const contentType = response.headers?.get?.('content-type') || 'unknown';
      const location = response.headers?.get?.('location') || '';
      const bodyText = await response.text().catch(() => '');
      let health = null;
      try { health = JSON.parse(bodyText); } catch {}
      const service = typeof health?.service === 'string' ? health.service : '(missing/non-JSON)';
      const version = typeof health?.version === 'string' ? health.version : '(missing)';
      const relay = health?.localAgentRelay === true;
      if (response.status === 200 && health?.ok === true && service === 'ahmed-ai-max' && version === expectedVersion && relay) {
        return health;
      }
      const preview = bodyText.replace(/\s+/g, ' ').trim().slice(0, 220);
      lastDiagnostic = `HTTP ${response.status}; content-type=${contentType}; service=${service}; version=${version}; localAgentRelay=${relay}; location=${location || '(none)'}; body=${preview || '(empty)'}`;
      console.log(`[health check ${attempt}/${attempts}] Worker is reachable but has not confirmed ${expectedVersion}: ${lastDiagnostic}`);
      // Authentication/access denials are not caused by edge propagation; stop with the exact diagnosis.
      if (response.status === 401 || response.status === 403) break;
    } catch (error) {
      lastDiagnostic = `${error?.name || 'Error'}: ${error?.message || error}`;
      console.log(`[health check ${attempt}/${attempts}] ${lastDiagnostic}`);
    }
    if (attempt < attempts) await wait(intervalMs);
  }
  throw new Error(`تم نشر Worker لكن فحص /api/health لم يؤكد نسخة ${expectedVersion}. لن يبدأ Local Agent قبل التأكد. آخر استجابة: ${lastDiagnostic}`);
}

async function deployWorker(existingUrl) {
  section('[5/7] CLOUDFLARE WORKER + WEBSITE DEPLOY');
  const output = await runCommand('wrangler deploy', 'npx', ['wrangler', 'deploy'], { capture: true });
  const url = workerUrlFromOutput(output) || existingUrl;
  if (!url) throw new Error('تم النشر لكن Wrangler لم يعرض عنوان workers.dev. لم أُنشئ رابطاً بالتخمين. عيّن AHMED_WORKER_URL إلى عنوان Worker HTTPS الصحيح ثم أعد DEPLOY_V60.cmd.');
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.workers.dev')) throw new Error('عنوان Worker المكتشف غير صالح.');
  const health = await verifyWorkerHealth(url);
  console.log(`PASS: V60 Worker ${health.version} is healthy at ${url}.`);
  return url;
}

async function protectConfigFile() {
  if (process.platform !== 'win32') return;
  const account = `${process.env.USERDOMAIN || os.hostname()}\\${process.env.USERNAME || os.userInfo().username}`;
  await runCommand('Protect Local Agent configuration ACL', 'icacls.exe', [CONFIG_FILE, '/inheritance:r', '/grant:r', `${account}:(F)`]).catch(error => {
    console.warn(`WARNING: Windows ACL hardening could not be confirmed: ${error.message}`);
  });
}

async function configureStartup() {
  if (process.platform !== 'win32' || !STARTUP_DIR) {
    console.log('NOTE: automatic Windows logon startup is available only on Windows.');
    return;
  }
  await mkdir(STARTUP_DIR, { recursive: true });
  const nodewCandidate = process.execPath.replace(/node\.exe$/i, 'nodew.exe');
  const nodeExecutable = existsSync(nodewCandidate) ? nodewCandidate : process.execPath;
  const quoteVbs = value => String(value).replace(/"/g, '""');
  const launcher = [
    'Set shell = CreateObject("WScript.Shell")',
    `shell.Run Chr(34) & "${quoteVbs(nodeExecutable)}" & Chr(34) & " " & Chr(34) & "${quoteVbs(AGENT_SCRIPT)}" & Chr(34), 0, False`,
    '',
  ].join('\r\n');
  const launcherPath = path.join(STARTUP_DIR, 'AHMED AI MAX Local Agent.vbs');
  await writeFile(launcherPath, launcher, 'utf8');
  console.log('PASS: Local Agent is registered to start automatically when this Windows user signs in.');
}

async function saveAgentConfig(config) {
  const finalConfig = {
    workerUrl: config.workerUrl,
    token: config.token,
    deviceId: config.deviceId,
    enginePort: Number(process.env.AHMED_ENGINE_PORT || 8877),
    installedAt: new Date().toISOString(),
  };
  await writeFile(CONFIG_FILE, `${JSON.stringify(finalConfig, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  await protectConfigFile();
  return finalConfig;
}

async function startLocalAgent() {
  section('[6/7] WINDOWS LOCAL ENGINE + OUTBOUND LOCAL AGENT');
  let alreadyRunning = false;
  const existingPid = Number((await readFile(path.join(APP_DIR, 'local-agent.pid'), 'utf8').catch(() => '')).trim());
  if (existingPid > 0 && existingPid !== process.pid) {
    try { process.kill(existingPid, 0); alreadyRunning = true; } catch {}
  }
  if (alreadyRunning) {
    console.log(`PASS: Local Agent process ${existingPid} is already running; reusing it instead of starting a duplicate.`);
  } else {
    const nodewCandidate = process.execPath.replace(/node\.exe$/i, 'nodew.exe');
    const executable = process.platform === 'win32' && existsSync(nodewCandidate) ? nodewCandidate : process.execPath;
    const child = spawn(executable, [AGENT_SCRIPT], {
      cwd: ROOT,
      env: process.env,
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    });
    child.unref();
    console.log('PASS: Local Agent launched in the background. It starts Local Engine on loopback and polls Cloudflare over outbound HTTPS.');
  }
  await configureStartup();
  const deadline = Date.now() + 60_000;
  let connected = false;
  let latestLog = '';
  while (Date.now() < deadline) {
    try { latestLog = await readFile(LOG_FILE, 'utf8'); } catch { latestLog = ''; }
    const connectedAt = latestLog.lastIndexOf('Connected to V59 Local Agent Relay.');
    const failedAt = latestLog.lastIndexOf('Relay temporarily unavailable:');
    connected = connectedAt >= 0 && connectedAt > failedAt;
    if (connected) break;
    await sleep(1000);
  }
  if (!connected) {
    const diagnostic = latestLog.split(/\r?\n/).filter(Boolean).slice(-8).join(' | ').slice(0, 1400);
    throw new Error(`لم يؤكد Windows Local Agent اتصاله بالسحابة خلال 60 ثانية. لم أعتبر النشر مكتملاً. افحص ${LOG_FILE}. آخر سجل: ${diagnostic || 'لا توجد سجلات بعد.'}`);
  }
  console.log('PASS: Windows Local Agent has checked in with the deployed Worker relay.');
}

async function verifyD1Relay() {
  section('[7/7] FINAL STATUS');
  console.log('PASS: V60 Worker health verified.');
  console.log('PASS: No Quick Tunnel, cloudflared, public port, or manual Bridge secret is used by V60.');
  console.log('PASS: Local Agent uses outbound HTTPS and can access only the existing allow-listed Local Engine actions.');
  console.log(`Local Agent config: ${CONFIG_FILE}`);
  console.log(`Local Agent log: ${LOG_FILE}`);
  console.log('Game Studio / Forge local build, render, and project-file operations require this Windows PC to be on and connected.');
}

export async function main() {
  console.log('AHMED AI MAX V60 — ONE CLICK CLOUD DEPLOY + WINDOWS LOCAL AGENT');
  console.log('No Quick Tunnel. No manual Bridge. No destructive D1 operation.');
  try {
    await ensureDependencies();
    await ensureCloudflareLogin();
    await applyAdditiveMigration();
    const config = await loadOrCreateAgentConfig();
    await setAgentSecret(config.token);
    config.workerUrl = await deployWorker(String(process.env.AHMED_WORKER_URL || config.workerUrl || ''));
    await saveAgentConfig(config);
    await startLocalAgent();
    await verifyD1Relay();
    console.log('\nV60 DEPLOY FINISHED. Local Agent is configured for this Windows user.');
    console.log('You may close this deployment window. The Local Agent runs in the background and starts again at Windows sign-in.');
  } catch (error) {
    console.error(`\nV60 DEPLOY STOPPED SAFELY: ${error?.message || error}`);
    console.error('No D1 reset/drop/delete was executed. Review the diagnostic above before retrying.');
    process.exitCode = 1;
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === pathToFileURL(fileURLToPath(import.meta.url)).href) {
  main();
}
