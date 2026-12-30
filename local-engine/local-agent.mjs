import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP_DIR = path.join(process.env.APPDATA || path.join(os.homedir(), '.config'), 'AHMED AI MAX');
const CONFIG_FILE = path.join(APP_DIR, 'local-agent.json');
const SECRET_FILE = path.join(APP_DIR, 'local-engine.secret');
const LOG_FILE = path.join(APP_DIR, 'local-agent.log');
const PID_FILE = path.join(APP_DIR, 'local-agent.pid');
const ENGINE_PORT = Math.max(1, Math.min(65535, Number(process.env.AHMED_ENGINE_PORT || 8877)));
const ENGINE_ORIGIN = `http://127.0.0.1:${ENGINE_PORT}`;
const SERVICE_NAME = 'ahmed-ai-max-v57-local-engine';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let stopping = false;
let engineProcess = null;
let logHandle = null;
let sharedSecret = '';

function log(message) {
  const line = `[${new Date().toISOString()}] ${String(message).replace(/[\r\n]+/g, ' ').slice(0, 900)}\n`;
  if (logHandle) void logHandle.write(line).catch(() => {});
  else process.stdout.write(line);
}

export function validateAgentConfig(value) {
  const workerUrl = String(value?.workerUrl || '').trim();
  const token = String(value?.token || '').trim();
  const deviceId = String(value?.deviceId || '').trim();
  let parsed;
  try { parsed = new URL(workerUrl); } catch { throw new Error('Worker URL is missing or invalid.'); }
  if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password || parsed.search || parsed.hash || !/^\/$/.test(parsed.pathname)) {
    throw new Error('Worker URL must be an HTTPS origin without path, credentials, or query.');
  }
  if (token.length < 48 || token.length > 256) throw new Error('Local Agent token must contain 48–256 characters.');
  if (!/^[0-9a-f-]{36}$/i.test(deviceId)) throw new Error('Local Agent device ID is invalid.');
  return { workerUrl: parsed.origin, token, deviceId };
}

async function readConfig() {
  const raw = JSON.parse(await fs.readFile(CONFIG_FILE, 'utf8'));
  return validateAgentConfig(raw);
}

async function checkEngine() {
  try {
    const response = await fetch(`${ENGINE_ORIGIN}/health`, { signal: AbortSignal.timeout(2500), headers: { accept: 'application/json' } });
    const data = await response.json().catch(() => null);
    if (response.status !== 200 || data?.service !== SERVICE_NAME) throw new Error(`Port ${ENGINE_PORT} is occupied by another service or an incompatible Local Engine.`);
    if (data.ready !== true) throw new Error('Local Engine is responding but not ready. Check Node.js version and local engine log.');
    return data;
  } catch (error) {
    if (/occupied|not ready/i.test(error.message)) throw error;
    return null;
  }
}

async function ensureEngine() {
  const existing = await checkEngine();
  if (existing) return existing;
  log(`Starting Local Engine on 127.0.0.1:${ENGINE_PORT}.`);
  engineProcess = spawn(process.execPath, ['local-engine/server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, AHMED_ENGINE_PORT: String(ENGINE_PORT) },
    stdio: 'ignore',
    windowsHide: true,
    detached: false,
  });
  engineProcess.once('error', error => log(`Local Engine start error: ${error.message}`));
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline && !stopping) {
    if (engineProcess.exitCode !== null || engineProcess.signalCode) throw new Error(`Local Engine exited during startup (code=${engineProcess.exitCode}).`);
    const state = await checkEngine();
    if (state) return state;
    await sleep(1000);
  }
  throw new Error('Timed out while starting Local Engine.');
}

async function readEngineSecret() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      const secret = (await fs.readFile(SECRET_FILE, 'utf8')).trim();
      if (secret.length >= 32) return secret;
    } catch {}
    await sleep(250);
  }
  throw new Error('Local Engine secret file was not created or is invalid.');
}

async function engineRequest(route, { method = 'GET', body } = {}) {
  const response = await fetch(`${ENGINE_ORIGIN}${route}`, {
    method,
    headers: { authorization: `Bearer ${sharedSecret}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }), accept: 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Local Engine returned HTTP ${response.status}.`);
  return data;
}

async function workerRequest(config, route, body) {
  const response = await fetch(`${config.workerUrl}${route}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${config.token}`, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
    redirect: 'error',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Cloud Worker returned HTTP ${response.status}.`);
  return data;
}

async function inventorySnapshot() {
  const inventory = await engineRequest('/v1/engines');
  return {
    checkedAt: new Date().toISOString(),
    platform: inventory.platform || process.platform,
    nodeVersion: inventory.nodeVersion || process.version,
    workspaceReady: inventory.workspaceReady === true,
    workspaceLabel: String(inventory.workspaceLabel || 'AHMED_AI_MAX_WORKSPACES').slice(0, 100),
    queue: inventory.queue || { waiting: 0, active: 0 },
    engines: Array.isArray(inventory.engines) ? inventory.engines.slice(0, 20) : [],
  };
}

async function runEngineJob(payload) {
  const accepted = await engineRequest('/v1/jobs', { method: 'POST', body: payload });
  const localJobId = String(accepted.id || '');
  if (!/^[0-9a-f-]{36}$/i.test(localJobId)) throw new Error('Local Engine did not return a valid job ID.');
  const deadline = Date.now() + 10 * 60 * 1000 + 10_000;
  while (!stopping && Date.now() < deadline) {
    await sleep(1500);
    const job = await engineRequest(`/v1/jobs/${localJobId}`);
    if (['succeeded', 'failed'].includes(job.status)) return job;
  }
  throw new Error(stopping ? 'Local Agent is stopping.' : 'Local Engine job exceeded its 10-minute execution window.');
}

async function processJob(config, job) {
  if (job.action !== 'engine_job') throw new Error(`Unsupported Local Agent task: ${job.action}`);
  const payload = JSON.parse(job.payload_json || '{}');
  const result = await runEngineJob(payload);
  await workerRequest(config, `/api/local-agent/jobs/${encodeURIComponent(job.id)}/result`, {
    deviceId: config.deviceId,
    status: result.status === 'succeeded' ? 'succeeded' : 'failed',
    result,
  });
  log(`Completed local job ${job.id} with status ${result.status}.`);
}

async function acquirePidLock() {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const handle = await fs.open(PID_FILE, 'wx');
      await handle.writeFile(`${process.pid}\n`, 'utf8');
      await handle.close();
      return;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const previous = Number((await fs.readFile(PID_FILE, 'utf8').catch(() => '')).trim());
      if (previous > 0 && previous !== process.pid) {
        try { process.kill(previous, 0); throw new Error(`AHMED AI MAX Local Agent is already running (PID ${previous}).`); }
        catch (probeError) { if (probeError.message.includes('already running')) throw probeError; }
      }
      await fs.rm(PID_FILE, { force: true });
    }
  }
  throw new Error('Could not acquire the Local Agent process lock.');
}

async function run() {
  await fs.mkdir(APP_DIR, { recursive: true });
  await acquirePidLock();
  logHandle = await fs.open(LOG_FILE, 'a');
  const config = await readConfig();
  log(`V59 Local Agent starting. Worker=${config.workerUrl} device=${config.deviceId}.`);
  await ensureEngine();
  sharedSecret = await readEngineSecret();
  let lastInventoryAt = 0;
  let inventory = null;
  let lastFailureAt = 0;

  let connectionEverLogged = false;
  let disconnectedSinceLastSuccess = false;
  while (!stopping) {
    try {
      if (!inventory || Date.now() - lastInventoryAt > 30_000) {
        inventory = await inventorySnapshot();
        lastInventoryAt = Date.now();
      }
      const response = await workerRequest(config, '/api/local-agent/poll', {
        deviceId: config.deviceId,
        hostname: os.hostname().slice(0, 120),
        platform: process.platform,
        nodeVersion: process.version,
        inventory,
      });
      if (!connectionEverLogged || disconnectedSinceLastSuccess) {
        log('Connected to V59 Local Agent Relay.');
        connectionEverLogged = true;
        disconnectedSinceLastSuccess = false;
      }
      if (response.job) {
        try { await processJob(config, response.job); }
        catch (error) {
          log(`Local job ${response.job.id} failed: ${error.message}`);
          await workerRequest(config, `/api/local-agent/jobs/${encodeURIComponent(response.job.id)}/result`, {
            deviceId: config.deviceId,
            status: 'failed',
            result: { id: response.job.id, action: response.job.action, status: 'failed', success: false, error: error.message.slice(0, 800), stdout: '', stderr: '', outputName: '', timedOut: false },
          }).catch(resultError => log(`Could not report job failure: ${resultError.message}`));
        }
      } else {
        await sleep(10_000);
      }
    } catch (error) {
      disconnectedSinceLastSuccess = true;
      if (Date.now() - lastFailureAt > 15_000) {
        log(`Relay temporarily unavailable: ${error.message}`);
        lastFailureAt = Date.now();
      }
      await sleep(10_000);
    }
  }
}

async function stop(signal = 'SIGTERM') {
  if (stopping) return;
  stopping = true;
  log(`Stopping Local Agent (${signal}).`);
  if (engineProcess && engineProcess.exitCode === null && engineProcess.signalCode === null) {
    try { engineProcess.kill(); } catch {}
  }
  if (logHandle) { await logHandle.close().catch(() => {}); logHandle = null; }
  const storedPid = Number((await fs.readFile(PID_FILE, 'utf8').catch(() => '')).trim());
  if (storedPid === process.pid) await fs.rm(PID_FILE, { force: true }).catch(() => {});
}

process.once('SIGINT', () => { void stop('SIGINT'); });
process.once('SIGTERM', () => { void stop('SIGTERM'); });

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === pathToFileURL(fileURLToPath(import.meta.url)).href) {
  run().catch(error => {
    log(`FATAL: ${error.message}`);
    process.exitCode = 1;
  });
}
