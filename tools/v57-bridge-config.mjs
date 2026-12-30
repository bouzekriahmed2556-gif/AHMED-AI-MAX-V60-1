import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { requestHttpsWithPublicDns } from './public-dns-https.mjs';

export function localEngineSecretPath(env = process.env, home = os.homedir()) {
  const stateRoot = String(env.APPDATA || path.join(home, '.config'));
  return path.join(stateRoot, 'AHMED AI MAX', 'local-engine.secret');
}

/**
 * Read the shared secret only after confirming that the local runner is online.
 * The helper never creates a secret itself: the runner is the single source of truth.
 */
export async function readLocalEngineSecret({
  env = process.env,
  fetchImpl = globalThis.fetch,
  secretFile = localEngineSecretPath(env),
} = {}) {
  const portValue = Number(env.AHMED_ENGINE_PORT || 8877);
  const port = Number.isInteger(portValue) && portValue >= 1 && portValue <= 65535 ? portValue : 8877;

  let health;
  try {
    const response = await fetchImpl(`http://127.0.0.1:${port}/health`, {
      signal: AbortSignal.timeout(2500),
      headers: { accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    health = await response.json();
  } catch {
    throw new Error(
      'Local Runner غير متصل. افتح نافذة CMD وشغّل START_V57_LOCAL_ENGINE.cmd، واتركها مفتوحة. ' +
      'تأكد من ظهور سطر AHMED AI MAX V57 local engine listening ثم أعد تشغيل SET_V57_BRIDGE_SECRETS.cmd.'
    );
  }

  if (health?.service !== 'ahmed-ai-max-v57-local-engine') {
    throw new Error(
      'المنفذ المحلي لا يشير إلى AHMED AI MAX V57 Local Engine. أوقف أي خدمة أخرى تشغل المنفذ 8877 ثم شغّل START_V57_LOCAL_ENGINE.cmd.'
    );
  }
  if (health?.ready !== true) {
    throw new Error(
      'Local Runner بدأ لكنه غير جاهز. تحقق من إصدار Node.js (22.19.0 أو أحدث) ومن سجل نافذة START_V57_LOCAL_ENGINE.cmd.'
    );
  }

  const envSecret = String(env.LOCAL_ENGINE_SECRET || '').trim();
  if (envSecret.length >= 32) return envSecret;

  let info;
  try {
    info = await fs.lstat(secretFile);
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(
        `ملف سر Local Runner غير موجود: ${secretFile}\n` +
        'لم ينشئ Runner السر بعد. شغّل START_V57_LOCAL_ENGINE.cmd أولاً واترك نافذته مفتوحة حتى تظهر رسالة listening، ثم أعد المحاولة. لا تنشئ الملف أو السر يدوياً.'
      );
    }
    throw new Error(`تعذر فحص ملف سر Local Runner: ${error.message}`);
  }

  if (!info.isFile() || info.isSymbolicLink()) {
    throw new Error('ملف سر Local Runner ليس ملفاً عادياً آمناً. أوقف Runner وافحص مجلد AppData قبل المتابعة.');
  }

  const secret = (await fs.readFile(secretFile, 'utf8')).trim();
  if (secret.length < 32) {
    throw new Error('ملف سر Local Runner موجود لكنه غير صالح. أوقف Runner، ولا تعدّل الملف يدوياً، ثم أعد تشغيله.');
  }
  return secret;
}

/**
 * Return a small, safe transport code for diagnostics. Never include headers,
 * request bodies, cookies, credentials, or arbitrary upstream error text.
 */
function findTransportCode(error) {
  const pending = [error];
  const seen = new Set();
  while (pending.length) {
    const item = pending.shift();
    if (!item || typeof item !== 'object' || seen.has(item)) continue;
    seen.add(item);
    const code = String(item.code || '').toUpperCase();
    if (/^[A-Z0-9_]{2,48}$/.test(code)) return code;
    if (item.cause) pending.push(item.cause);
    if (Array.isArray(item.errors)) pending.push(...item.errors.slice(0, 5));
  }
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return 'TIMEOUT';
  return 'FETCH_FAILED';
}

function transportHelp(code) {
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'تعذر حل اسم النطاق؛ راجع رابط trycloudflare وانسخه كاملاً من نافذة cloudflared.';
  if (code === 'ECONNREFUSED') return 'تم رفض الاتصال؛ تأكد أن cloudflared ما زال يعمل وأن نافذته لم تُغلق.';
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') return 'الشبكة لا تستطيع الوصول إلى عنوان Tunnel؛ افحص اتصال الإنترنت أو الجدار الناري أو VPN.';
  if (['ETIMEDOUT', 'ETIMEOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'ERR_SOCKET_TIMEOUT', 'TIMEOUT'].includes(code)) return 'انتهت مهلة الاتصال؛ افحص الإنترنت/الجدار الناري واترك نافذة cloudflared مفتوحة.';
  if (code.includes('CERT') || code.includes('TLS') || code.includes('SSL') || ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN'].includes(code)) return 'فشل التحقق من شهادة HTTPS؛ تحقق من ساعة Windows واتصال الشبكة وبرنامج الحماية.';
  if (code === 'ECONNRESET' || code === 'UND_ERR_SOCKET') return 'انقطع الاتصال أثناء المصافحة؛ أعد تشغيل Tunnel وانسخ عنوانه الجديد.';
  return 'تحقق من أن الرابط هو عنوان Tunnel الحالي وأن الشبكة تسمح بالاتصال بـ HTTPS.';
}

async function tunnelGet(fetchImpl, targetUrl, { timeoutMs, headers, tunnelHost, endpoint, publicDnsRequestImpl = requestHttpsWithPublicDns, allowPublicDnsFallback = fetchImpl === globalThis.fetch }) {
  let response;
  try {
    response = await fetchImpl(targetUrl, {
      method: 'GET',
      // Do not silently follow edge redirects: report their status/host instead.
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers,
    });
  } catch (error) {
    const code = findTransportCode(error);
    // Windows may cache a temporary NXDOMAIN for a brand-new trycloudflare
    // hostname. Retry the same HTTPS request using independent public DNS
    // resolvers while preserving TLS SNI, Host, and certificate validation.
    if (allowPublicDnsFallback && ['ENOTFOUND', 'EAI_AGAIN'].includes(code)) {
      try {
        response = await publicDnsRequestImpl(targetUrl, { method: 'GET', headers, timeoutMs });
      } catch (fallbackError) {
        const fallbackCode = findTransportCode(fallbackError);
        throw new Error(`تعذر الاتصال بعنوان Tunnel (${tunnelHost}${endpoint}) — DNS النظام: ${code}، DNS العام: ${fallbackCode}. ${transportHelp(fallbackCode)} إذا كان النفق قد أُنشئ للتو، انتظر اكتمال نشر سجله ثم أعد المحاولة. لم يتم تغيير أسرار Worker.`);
      }
    } else {
      throw new Error(`تعذر الاتصال بعنوان Tunnel (${tunnelHost}${endpoint}) — ${code}. ${transportHelp(code)} لم يتم تغيير أسرار Worker.`);
    }
  }
  if (response.status >= 300 && response.status < 400) {
    let targetHost = '';
    try {
      const location = response.headers?.get?.('location');
      if (location) targetHost = new URL(location, targetUrl).hostname;
    } catch {}
    const redirectInfo = targetHost ? ` إلى النطاق ${targetHost}` : '';
    throw new Error(`عنوان Tunnel أعاد تحويل HTTP ${response.status}${redirectInfo} عند ${endpoint}. استخدم رابط النفق الأساسي الصحيح، ولا تستخدم رابط صفحة وسيطة. لم يتم تغيير أسرار Worker.`);
  }
  return response;
}

export async function verifyLocalEngineTunnel(urlText, secret, { fetchImpl = globalThis.fetch, publicDnsRequestImpl = requestHttpsWithPublicDns, allowPublicDnsFallback = fetchImpl === globalThis.fetch } = {}) {
  let tunnelUrl;
  try { tunnelUrl = new URL(String(urlText || '').trim()); }
  catch { throw new Error('رابط Tunnel غير صالح. استخدم رابط HTTPS الذي ظهر في نافذة cloudflared.'); }
  if (tunnelUrl.protocol !== 'https:' || !tunnelUrl.hostname || tunnelUrl.username || tunnelUrl.password || tunnelUrl.search || tunnelUrl.hash || (tunnelUrl.pathname !== '/' && tunnelUrl.pathname !== '')) {
    throw new Error('يجب إدخال رابط HTTPS الأساسي للنفق فقط، دون مسار أو بيانات دخول أو استعلام.');
  }
  const bearer = String(secret || '').trim();
  if (bearer.length < 32) throw new Error('السر المحلي غير صالح؛ لم يتم تغيير أسرار Worker.');

  const healthResponse = await tunnelGet(
    fetchImpl,
    new URL('/health', tunnelUrl).toString(),
    { timeoutMs: 8000, headers: { accept: 'application/json' }, tunnelHost: tunnelUrl.hostname, endpoint: '/health', publicDnsRequestImpl, allowPublicDnsFallback },
  );
  if (healthResponse.status === 403) {
    throw new Error('رابط Tunnel نفسه أعاد HTTP 403 عند فحص /health. الرفض من طبقة Tunnel/Access أو وسيط أمام Local Runner، وليس من صلاحية OWNER. راجع سياسات Access/WAF وتأكد أنك نسخت رابط trycloudflare الحالي. لم يتم تغيير أسرار Worker.');
  }
  if (healthResponse.status === 530) {
    // Cloudflare error pages are untrusted HTML. Read only the numeric error code;
    // never include or print the raw response body.
    const errorPage = await healthResponse.clone().text().catch(() => '');
    const tunnelError = errorPage.match(/\bError\s+(10\d{2})\b/i)?.[1] || '';
    if (tunnelError === '1033') {
      throw new Error('Cloudflare Tunnel Error 1033: النطاق موجود في DNS لكن Cloudflare لا يجد جلسة Tunnel نشطة مرتبطة به. غالباً هذا رابط Quick Tunnel قديم أو أن نافذة cloudflared أُغلقت/انقطعت. شغّل START_V57_TUNNEL.cmd، واترك النافذة مفتوحة، ثم انسخ عنوان trycloudflare.com الجديد وأعد هذه الخطوة. لم يتم تغيير أسرار Worker.');
    }
    throw new Error('أعاد Cloudflare HTTP 530 أثناء فحص Tunnel. لم يتم تغيير أسرار Worker. تأكد من بقاء cloudflared متصلاً وانسخ عنوان النفق الحالي.');
  }
  if (!healthResponse.ok) {
    throw new Error(`فشل فحص Tunnel: HTTP ${healthResponse.status}. تأكد أن الرابط يصل إلى Local Runner V57. لم يتم تغيير أسرار Worker.`);
  }
  const health = await healthResponse.json().catch(() => null);
  if (health?.service !== 'ahmed-ai-max-v57-local-engine') {
    throw new Error('الرابط لا يصل إلى خدمة AHMED AI MAX V57 Local Engine (استجابة /health غير مطابقة). لم يتم تغيير أسرار Worker.');
  }
  if (health.ready !== true) {
    throw new Error('وصلنا إلى Local Runner، لكنه غير جاهز. افحص إصدار Node.js وسجل نافذة START_V57_LOCAL_ENGINE.cmd. لم يتم تغيير أسرار Worker.');
  }

  const engineResponse = await tunnelGet(
    fetchImpl,
    new URL('/v1/engines', tunnelUrl).toString(),
    { timeoutMs: 12_000, headers: { accept: 'application/json', authorization: `Bearer ${bearer}` }, tunnelHost: tunnelUrl.hostname, endpoint: '/v1/engines', publicDnsRequestImpl, allowPublicDnsFallback },
  );
  if (engineResponse.status === 403) {
    throw new Error('مسار /v1/engines عبر Tunnel أعاد HTTP 403. هذا الرفض من طبقة وسيطة/Cloudflare Access قبل وصول الطلب إلى Local Runner؛ أزل سياسة الحماية التي تمنع اتصال Worker أو استخدم Tunnel مباشرًا صحيحًا. لم يتم تغيير أسرار Worker.');
  }
  if (engineResponse.status === 401) {
    throw new Error('وصل الطلب إلى Local Runner لكنه أعاد HTTP 401: السر المحفوظ في Worker/الإعداد لا يطابق سر Runner الحالي. أعد تشغيل START_V57_LOCAL_ENGINE.cmd ثم أعد إعداد الجسر؛ لا ترسل السر. لم يتم تغيير أسرار Worker.');
  }
  if (!engineResponse.ok) {
    throw new Error(`وصل الطلب إلى Tunnel لكن مسار المحركات أعاد HTTP ${engineResponse.status}. لم يتم تغيير أسرار Worker.`);
  }
  const inventory = await engineResponse.json().catch(() => null);
  if (!inventory || !Array.isArray(inventory.engines)) {
    throw new Error('وصل الطلب لكن الاستجابة ليست قائمة محركات V57 صالحة. تحقق من أن Tunnel يشير إلى المنفذ 8877. لم يتم تغيير أسرار Worker.');
  }
  return { engineCount: inventory.engines.length, readyCount: inventory.engines.filter(engine => engine?.ready === true).length };
}
