/** Small, dependency-free helpers for the V58 one-click deploy flow. */

export function parseQuickTunnelUrl(text) {
  const value = String(text || '');
  const match = value.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i);
  if (!match) return '';
  try {
    const url = new URL(match[0]);
    if (url.protocol !== 'https:' || !url.hostname.endsWith('.trycloudflare.com')) return '';
    return url.origin;
  } catch {
    return '';
  }
}

export function isRetryableTunnelError(message) {
  const value = String(message || '');
  return /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|ETIMEOUT|UND_ERR_|TIMEOUT|FETCH_FAILED|HTTP 530|Error 1033|تعذر حل اسم النطاق|انتهت مهلة الاتصال|تعذر الاتصال بعنوان Tunnel/i.test(value);
}

export async function verifyTunnelWithRetry(url, secret, verify, {
  attempts = 20,
  delayMs = 3000,
  wait = ms => new Promise(resolve => setTimeout(resolve, ms)),
  onRetry = () => {},
} = {}) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await verify(url, secret);
    } catch (error) {
      lastError = error;
      if (!isRetryableTunnelError(error?.message) || attempt === attempts) throw error;
      onRetry(attempt, attempts, error);
      await wait(delayMs);
    }
  }
  throw lastError || new Error('Tunnel verification failed.');
}
