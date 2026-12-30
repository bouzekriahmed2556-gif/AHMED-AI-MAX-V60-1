import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { Sandbox } from '@e2b/code-interpreter';

const PORT = Number(process.env.PORT || 8788);
const SHARED_SECRET = String(process.env.RUNNER_SHARED_SECRET || '');
const E2B_API_KEY = String(process.env.E2B_API_KEY || '');
const MAX_BODY = 512 * 1024;
const MAX_CODE = 48 * 1024;
const MAX_ACTIVE = 4;
const rateWindows = new Map();
let activeExecutions = 0;

function rateAllowed(ip) {
  const now = Date.now();
  const existing = rateWindows.get(ip);
  if (!existing || now - existing.startedAt >= 60_000) {
    if (rateWindows.size > 5000) for (const [key, value] of rateWindows) if (now - value.startedAt >= 60_000) rateWindows.delete(key);
    rateWindows.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  existing.count += 1;
  return existing.count <= 10;
}

function sameSecret(received) {
  const a = Buffer.from(String(received || ''));
  const b = Buffer.from(SHARED_SECRET);
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}
function send(res, status, payload) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(payload));
}
async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('Request body too large.'), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw Object.assign(new Error('Invalid JSON body.'), { status: 400 }); }
}


function collectArtifacts(results) {
  const artifacts = [];
  let totalBytes = 0;
  for (const result of Array.isArray(results) ? results : []) {
    if (artifacts.length >= 6 || !result || typeof result !== 'object') break;
    const candidate = result.png ? ['image/png', 'png', result.png] : result.jpeg ? ['image/jpeg', 'jpg', result.jpeg] : result.pdf ? ['application/pdf', 'pdf', result.pdf] : null;
    if (!candidate) continue;
    const [mimeType, extension, data] = candidate;
    if (typeof data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length > 5_600_000) continue;
    const byteLength = Math.floor(data.length * 3 / 4);
    if (byteLength < 100 || byteLength > 4_000_000 || totalBytes + byteLength > 8_000_000) continue;
    totalBytes += byteLength;
    artifacts.push({ name: `python-output-${artifacts.length + 1}.${extension}`, mimeType, data });
  }
  return artifacts;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, {
  ok: true,
  service: 'ahmed-ai-max-sandbox-runner',
  ready: Boolean(SHARED_SECRET.length >= 32 && E2B_API_KEY),
  checks: {
    portConfigured: Boolean(PORT),
    sharedSecretExists: Boolean(SHARED_SECRET),
    sharedSecretLengthOK: SHARED_SECRET.length >= 32,
    e2bApiKeyExists: Boolean(E2B_API_KEY)
  }
});
  }
  if (req.method !== 'POST' || url.pathname !== '/run') return send(res, 404, { error: 'Not found.' });
  if (!sameSecret((req.headers.authorization || '').replace(/^Bearer\s+/i, ''))) return send(res, 401, { error: 'Unauthorized.' });
  if (!E2B_API_KEY || SHARED_SECRET.length < 32) return send(res, 503, { error: 'Sandbox runner is not configured securely.' });
  const remoteIp = String(req.socket.remoteAddress || 'unknown');
  if (!rateAllowed(remoteIp)) return send(res, 429, { error: 'Runner rate limit exceeded.' });
  if (activeExecutions >= MAX_ACTIVE) return send(res, 503, { error: 'Sandbox capacity is temporarily full.' });

  let body;
  try { body = await readBody(req); }
  catch (error) { return send(res, error.status || 400, { error: error.message }); }
  const code = typeof body.code === 'string' ? body.code : '';
  if (body.language !== 'python') return send(res, 400, { error: 'Only Python is enabled.' });
  if (!code.trim() || code.length > MAX_CODE) return send(res, 400, { error: 'Python code is empty or exceeds 48KB.' });
  const timeoutMs = Math.max(1000, Math.min(60000, Number(body.timeoutMs) || 45000));
  let sandbox;
  let clientDisconnected = false;
  const started = Date.now();
  const stopSandbox = () => { clientDisconnected = true; if (sandbox) void sandbox.kill().catch(() => {}); };
  req.on('aborted', stopSandbox);
  res.on('close', () => { if (!res.writableEnded) stopSandbox(); });
  activeExecutions += 1;
  try {
    // A fresh, ephemeral sandbox is created per request; outbound internet is explicitly disabled.
    sandbox = await Sandbox.create({ timeoutMs: 80000, allowInternetAccess: false, network: { allowPublicTraffic: false } });
    if (clientDisconnected) return;
    const execution = await sandbox.runCode(code, { timeoutMs });
    const stdout = (execution.logs?.stdout || []).join('\n').slice(0, 18000);
    const stderr = (execution.logs?.stderr || []).join('\n').slice(0, 8000);
    const error = execution.error;
    const artifacts = collectArtifacts(execution.results);
    return send(res, 200, {
      success: !error,
      artifacts,
      stdout,
      stderr: error ? String(error.value || error.name || 'Execution failed').slice(0, 3000) : '',
      text: String(execution.text || '').slice(0, 18000),
      durationMs: Date.now() - started,
      timedOut: /timeout/i.test(String(error?.name || error?.value || '')),
    });
  } catch (error) {
    return send(res, 200, {
      success: false,
      artifacts: [],
      stdout: '',
      stderr: String(error?.message || 'Sandbox execution failed').slice(0, 3000),
      text: '',
      durationMs: Date.now() - started,
      timedOut: /timeout/i.test(String(error?.name || error?.message || '')),
    });
  } finally {
    if (sandbox) {
      try { await sandbox.kill(); } catch { /* Sandbox expiry remains the secondary cleanup boundary. */ }
    }
    activeExecutions = Math.max(0, activeExecutions - 1);
  }
});

server.requestTimeout = 90_000;
server.headersTimeout = 15_000;
server.keepAliveTimeout = 5_000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`AHMED AI MAX sandbox runner listening on ${PORT}`);
});
