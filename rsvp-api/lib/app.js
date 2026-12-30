import { FIELDS, BASE_TAG } from './fields.js';
import { getEvent } from './events.js';
import { validateRsvp } from './validate.js';
import { hasTag, partySizeOf, seatsTaken } from './party-size.js';
import { corsHeaders, originAllowed, parseAllowedOrigins } from './cors.js';
import { rateLimit } from './rate-limit.js';

function json(status, body, extraHeaders = {}) {
  return {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
    body,
  };
}

function customFieldsFor(event, data) {
  return [
    { id: FIELDS.eventName, fieldValue: event.name },
    { id: FIELDS.eventDate, fieldValue: event.date },
    { id: FIELDS.eventUrl, fieldValue: event.url },
    { id: FIELDS.partySize, fieldValue: data.partySize },
    { id: FIELDS.allergies, fieldValue: data.allergies },
    { id: FIELDS.arrivalTime, fieldValue: event.arrivalTime },
    { id: FIELDS.futureInvites, fieldValue: data.futureInvites ? 'Yes' : 'No' },
  ];
}

export async function seatsPayload(ghl, event) {
  const tagged = await ghl.searchByTag(event.tag);
  const taken = seatsTaken(tagged);
  const remaining = Math.max(0, event.capacity - taken);
  return {
    event: event.slug,
    capacity: event.capacity,
    taken,
    remaining,
    full: remaining <= 0,
  };
}

export async function processSeats({ query, ghl }) {
  const slug = typeof query?.event === 'string' ? query.event : query?.slug;
  const event = getEvent(slug);
  if (!event) {
    return json(400, { error: 'invalid', message: 'That party is not open for RSVP.' });
  }
  try {
    const seats = await seatsPayload(ghl, event);
    return json(200, seats);
  } catch (error) {
    console.error('seats lookup failed', error);
    return json(502, { error: 'unavailable', message: 'Seat count is unavailable right now.' });
  }
}

export async function processRsvp({ body, ghl }) {
  const slug = body && typeof body === 'object' ? (body.event ?? body.slug) : undefined;
  const event = getEvent(typeof slug === 'string' ? slug : '');
  const parsed = validateRsvp(body, event);
  if (!parsed.ok) {
    return json(parsed.status, { error: parsed.error, message: parsed.message });
  }
  if (parsed.data.honeypot) {
    return json(200, {
      ok: true,
      updated: false,
      remaining: event?.capacity ?? 0,
      message: "You're on the list.",
    });
  }

  const data = parsed.data;
  try {
    const existing = await ghl.findByEmail(data.email);
    const alreadyIn = existing ? hasTag(existing, event.tag) : false;
    const previousSize = alreadyIn ? partySizeOf(existing) : 0;
    const tagged = await ghl.searchByTag(event.tag);
    const taken = seatsTaken(tagged);
    const projected = taken - previousSize + data.partySize;

    if (projected > event.capacity) {
      const remaining = Math.max(0, event.capacity - taken + previousSize);
      return json(409, {
        error: 'full',
        message:
          remaining <= 0
            ? "We're full. All seats for this party are taken."
            : `We're full for a party of ${data.partySize}. ${remaining} seat${remaining === 1 ? '' : 's'} remain.`,
        remaining,
        capacity: event.capacity,
      });
    }

    const upsertPayload = {
      name: data.name,
      email: data.email,
      customFields: customFieldsFor(event, data),
    };
    const contact = await ghl.upsertContact(upsertPayload);
    const contactId = contact?.id;
    if (!contactId) {
      throw new Error('Upsert did not return a contact id');
    }
    await ghl.addTags(contactId, [BASE_TAG, event.tag]);

    const remaining = Math.max(0, event.capacity - projected);
    return json(200, {
      ok: true,
      updated: alreadyIn,
      remaining,
      capacity: event.capacity,
      message: "You're on the list.",
    });
  } catch (error) {
    console.error('rsvp failed', error);
    return json(502, {
      error: 'unavailable',
      message: 'We could not save that RSVP. Please try again in a moment.',
    });
  }
}

export function rejectDisallowedOrigin(origin, allowedOriginEnv) {
  const allowed = parseAllowedOrigins(allowedOriginEnv);
  if (!originAllowed(origin, allowed)) {
    return json(403, { error: 'forbidden', message: 'Origin not allowed.' }, corsHeaders(origin, allowed));
  }
  return null;
}

export function applyCors(result, origin, allowedOriginEnv) {
  const blocked = rejectDisallowedOrigin(origin, allowedOriginEnv);
  if (blocked) return blocked;
  const allowed = parseAllowedOrigins(allowedOriginEnv);
  return { ...result, headers: { ...result.headers, ...corsHeaders(origin, allowed) } };
}

export function honeypotFilled(body) {
  if (!body || typeof body !== 'object') return false;
  const honeypot = typeof body.website === 'string' ? body.website.trim() : body.website;
  return Boolean(honeypot);
}

export function checkRateLimit(ip) {
  if (!rateLimit(ip)) {
    return json(429, { error: 'rate_limited', message: 'Please wait a moment and try again.' });
  }
  return null;
}

export function handleOptions(origin, allowedOriginEnv) {
  const allowed = parseAllowedOrigins(allowedOriginEnv);
  if (!originAllowed(origin, allowed)) {
    return json(403, { error: 'forbidden', message: 'Origin not allowed.' }, corsHeaders(origin, allowed));
  }
  return { status: 204, headers: corsHeaders(origin, allowed), body: null };
}
