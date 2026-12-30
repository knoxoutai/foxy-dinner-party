const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export function turnstileRequired(secret) {
  return typeof secret === 'string' && secret.trim().length > 0;
}

export async function verifyTurnstileToken({ token, secret, ip, fetchImpl = fetch }) {
  if (!turnstileRequired(secret)) {
    return { ok: true, skipped: true };
  }
  if (typeof token !== 'string' || !token.trim()) {
    return { ok: false, reason: 'missing' };
  }

  const body = new URLSearchParams({
    secret: secret.trim(),
    response: token.trim(),
  });
  if (ip) body.set('remoteip', ip);

  const response = await fetchImpl(SITEVERIFY, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const json = await response.json().catch(() => ({}));
  return { ok: json?.success === true, skipped: false };
}
