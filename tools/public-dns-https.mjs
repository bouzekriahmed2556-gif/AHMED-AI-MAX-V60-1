/**
 * HTTPS transport for hosts whose Windows system resolver has a stale/negative
 * cache entry. Resolves A/AAAA records through independent public DNS servers,
 * then keeps the original hostname for TLS SNI and the HTTP Host header.
 * No certificate checks are disabled and redirects are never followed here.
 */
import { Resolver } from 'node:dns/promises';
import https from 'node:https';

const DEFAULT_DNS_SERVERS = ['1.1.1.1', '8.8.8.8'];
const DNS_TIMEOUT_MS = 2200;
const CACHE_TTL_MS = 15_000;

function codedError(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

async function resolveFromServer(hostname, server, ResolverClass) {
  const resolver = new ResolverClass();
  resolver.setServers([server]);
  let timeout;
  try {
    const records = await Promise.race([
      Promise.allSettled([resolver.resolve4(hostname), resolver.resolve6(hostname)]),
      new Promise((_, reject) => {
        timeout = setTimeout(() => {
          try { resolver.cancel?.(); } catch {}
          reject(codedError(`DNS query timed out via ${server}`, 'ETIMEDOUT'));
        }, DNS_TIMEOUT_MS);
      }),
    ]);
    const ipv4 = records[0].status === 'fulfilled' ? records[0].value : [];
    const ipv6 = records[1].status === 'fulfilled' ? records[1].value : [];
    const addresses = [
      ...ipv4.map(address => ({ address, family: 4 })),
      ...ipv6.map(address => ({ address, family: 6 })),
    ];
    if (addresses.length) return addresses;
    const errors = records.filter(record => record.status === 'rejected').map(record => record.reason);
    const meaningful = errors.find(error => !['ENODATA', 'ENOTFOUND', 'ENOENT'].includes(error?.code)) || errors[0];
    throw codedError(`No public DNS A/AAAA record for ${hostname} via ${server}`, meaningful?.code || 'ENOTFOUND');
  } finally {
    clearTimeout(timeout);
  }
}

/** Create a Node https.request lookup callback backed by public DNS resolvers. */
export function createPublicDnsLookup({
  servers = DEFAULT_DNS_SERVERS,
  ResolverClass = Resolver,
  now = Date.now,
} = {}) {
  const cache = new Map();

  async function resolve(hostname) {
    const cached = cache.get(hostname);
    if (cached && cached.expiresAt > now()) return cached.addresses;
    let lastError;
    for (const server of servers) {
      try {
        const addresses = await resolveFromServer(hostname, server, ResolverClass);
        cache.set(hostname, { addresses, expiresAt: now() + CACHE_TTL_MS });
        return addresses;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || codedError(`Unable to resolve ${hostname} via public DNS`, 'ENOTFOUND');
  }

  return function publicDnsLookup(hostname, options, callback) {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    const opts = typeof options === 'number' ? { family: options } : (options || {});
    resolve(String(hostname)).then(addresses => {
      const family = Number(opts.family) || 0;
      const filtered = family ? addresses.filter(item => item.family === family) : addresses;
      if (!filtered.length) throw codedError(`No IPv${family} address for ${hostname}`, 'ENOTFOUND');
      if (opts.all) callback(null, filtered);
      else callback(null, filtered[0].address, filtered[0].family);
    }).catch(error => callback(error));
  };
}

function makeResponse(status, rawHeaders, body) {
  const headerMap = new Map();
  for (let index = 0; index < rawHeaders.length; index += 2) {
    headerMap.set(String(rawHeaders[index]).toLowerCase(), String(rawHeaders[index + 1]));
  }
  const response = {
    status,
    ok: status >= 200 && status < 300,
    headers: { get(name) { return headerMap.get(String(name).toLowerCase()) ?? null; } },
    async text() { return body; },
    async json() { return JSON.parse(body); },
    clone() { return makeResponse(status, [...headerMap.entries()].flat(), body); },
  };
  return response;
}

/**
 * Perform a single HTTPS request using independent public DNS resolution.
 * The URL hostname remains the TLS SNI and Host header; only socket lookup is
 * overridden. Normal TLS certificate verification remains enabled.
 */
export function requestHttpsWithPublicDns(urlText, {
  method = 'GET',
  headers = {},
  timeoutMs = 8000,
  lookup = createPublicDnsLookup(),
} = {}) {
  const url = new URL(String(urlText));
  if (url.protocol !== 'https:') throw new Error('Public DNS fallback only supports HTTPS URLs.');

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      error ? reject(error) : resolve(value);
    };

    const request = https.request(url, {
      method,
      headers,
      lookup,
      servername: url.hostname,
      agent: false,
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(Buffer.from(chunk)));
      response.once('error', error => finish(error));
      response.once('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        finish(null, makeResponse(Number(response.statusCode || 0), response.rawHeaders || [], body));
      });
    });

    request.once('error', error => finish(error));
    request.setTimeout(timeoutMs, () => request.destroy(codedError('HTTPS request timed out', 'ETIMEDOUT')));
    timer = setTimeout(() => request.destroy(codedError('HTTPS request timed out', 'ETIMEDOUT')), timeoutMs + 1000);
    request.end();
  });
}
