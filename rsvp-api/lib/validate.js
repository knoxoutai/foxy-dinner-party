const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const TAG_RE = /<[^>]*>/g;

export function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(CONTROL_RE, '').replace(TAG_RE, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function cleanMultiline(value, max) {
  if (typeof value !== 'string') return '';
  return value
    .replace(CONTROL_RE, '')
    .replace(TAG_RE, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, max);
}

export function parseBoolean(value) {
  return value === true || value === 'true' || value === 'on' || value === 'Yes' || value === 1 || value === '1';
}

/**
 * @returns {{ ok: true, data: object } | { ok: false, status: number, error: string, message: string }}
 */
export function validateRsvp(body, event) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status: 400, error: 'invalid', message: 'Send the RSVP as JSON.' };
  }

  const honeypot = typeof body.website === 'string' ? body.website.trim() : body.website;
  if (honeypot) {
    return { ok: true, data: { honeypot: true } };
  }

  const slug = cleanText(body.event ?? body.slug ?? '', 64);
  if (!event || slug !== event.slug) {
    return { ok: false, status: 400, error: 'invalid', message: 'That party is not open for RSVP.' };
  }

  const name = cleanText(body.name, 80);
  if (name.length < 1) {
    return { ok: false, status: 400, error: 'invalid', message: 'Please enter your name.' };
  }

  const email = cleanText(body.email, 120).toLowerCase();
  if (!EMAIL_RE.test(email)) {
    return { ok: false, status: 400, error: 'invalid', message: 'Please enter a valid email address.' };
  }

  const partySize = Number(body.partySize ?? body.party_size);
  if (!Number.isInteger(partySize) || partySize < 1 || partySize > event.maxPartySize) {
    return {
      ok: false,
      status: 400,
      error: 'invalid',
      message: `Party size must be a whole number from 1 to ${event.maxPartySize}.`,
    };
  }

  const allergies = cleanMultiline(body.allergies ?? body.allergiesNotes ?? '', 1000);
  const futureInvites = parseBoolean(body.futureInvites ?? body.future_invites);

  return {
    ok: true,
    data: { honeypot: false, slug, name, email, partySize, allergies, futureInvites },
  };
}
