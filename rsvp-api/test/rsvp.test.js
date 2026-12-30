import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { processRsvp, processSeats, applyCors, handleOptions } from '../lib/app.js';
import { handleNode } from '../lib/http.js';
import { createMockGhl, seedFullParty } from '../lib/mock-ghl.js';
import { getEvent } from '../lib/events.js';
import { FIELDS } from '../lib/fields.js';
import { createGhlClient } from '../lib/ghl.js';
import { resetRateLimit } from '../lib/rate-limit.js';
import { validateRsvp } from '../lib/validate.js';

process.env.GHL_FORBID_LIVE = '1';
process.env.GHL_MOCK = '1';

const event = getEvent('february-2027');

function validBody(overrides = {}) {
  return {
    event: 'february-2027',
    name: 'Justin Knox',
    email: 'justin@example.test',
    partySize: 2,
    allergies: 'No shellfish',
    futureInvites: true,
    website: '',
    ...overrides,
  };
}

describe('RSVP validation', () => {
  it('rejects a missing name', () => {
    const result = validateRsvp(validBody({ name: '  ' }), event);
    assert.equal(result.ok, false);
  });

  it('rejects party size outside 1-6', () => {
    assert.equal(validateRsvp(validBody({ partySize: 0 }), event).ok, false);
    assert.equal(validateRsvp(validBody({ partySize: 7 }), event).ok, false);
  });

  it('strips tags from allergy notes', () => {
    const result = validateRsvp(validBody({ allergies: '<b>nuts</b>' }), event);
    assert.equal(result.ok, true);
    assert.equal(result.data.allergies, 'nuts');
  });
});

describe('RSVP against mock GHL', () => {
  let ghl;

  beforeEach(() => {
    ghl = createMockGhl();
    resetRateLimit();
  });

  it('creates a contact, sets custom fields, and adds tags separately', async () => {
    const result = await processRsvp({ body: validBody(), ghl });
    assert.equal(result.status, 200);
    assert.equal(result.body.ok, true);
    assert.equal(result.body.remaining, 28);

    const upsert = ghl.calls.find((call) => call.op === 'upsertContact');
    assert.ok(upsert);
    assert.equal('tags' in upsert.payload, false);
    const ids = upsert.payload.customFields.map((field) => field.id);
    assert.deepEqual(ids, [
      FIELDS.eventName,
      FIELDS.eventDate,
      FIELDS.eventUrl,
      FIELDS.partySize,
      FIELDS.allergies,
      FIELDS.arrivalTime,
      FIELDS.futureInvites,
    ]);
    const arrival = upsert.payload.customFields.find((field) => field.id === FIELDS.arrivalTime);
    assert.equal(arrival.fieldValue, 'Doors 2:00 PM PT · Dinner 5:00 PM PT');
    const allergies = upsert.payload.customFields.find((field) => field.id === FIELDS.allergies);
    assert.equal(allergies.fieldValue, 'No shellfish');
    const optIn = upsert.payload.customFields.find((field) => field.id === FIELDS.futureInvites);
    assert.equal(optIn.fieldValue, 'Yes');

    const tags = ghl.calls.find((call) => call.op === 'addTags');
    assert.deepEqual(tags.tags, ['foxy', 'foxy-rsvp-february-2027']);
  });

  it('does not write a contact when the honeypot is filled', async () => {
    const result = await processRsvp({ body: validBody({ website: 'http://spam.test' }), ghl });
    assert.equal(result.status, 200);
    assert.equal(ghl.calls.length, 0);
  });

  it('rejects an unknown event slug', async () => {
    const result = await processRsvp({ body: validBody({ event: 'christmas-2026' }), ghl });
    assert.equal(result.status, 400);
  });

  it('returns full when the party cannot take another seat', async () => {
    ghl = createMockGhl({ seed: seedFullParty(event) });
    const seats = await processSeats({ query: { event: 'february-2027' }, ghl });
    assert.equal(seats.body.remaining, 0);
    assert.equal(seats.body.full, true);

    const result = await processRsvp({ body: validBody({ email: 'late@example.test', partySize: 1 }), ghl });
    assert.equal(result.status, 409);
    assert.equal(result.body.error, 'full');
  });

  it('lets a repeat RSVP change party size without double counting', async () => {
    const first = await processRsvp({ body: validBody({ partySize: 2 }), ghl });
    assert.equal(first.status, 200);
    assert.equal(first.body.remaining, 28);

    const second = await processRsvp({
      body: validBody({ partySize: 4, allergies: 'Vegetarian, no dairy' }),
      ghl,
    });
    assert.equal(second.status, 200);
    assert.equal(second.body.updated, true);
    assert.equal(second.body.remaining, 26);

    const seats = await processSeats({ query: { event: 'february-2027' }, ghl });
    assert.equal(seats.body.taken, 4);
    assert.equal(ghl.allergiesOf('justin@example.test'), 'Vegetarian, no dairy');

    const tagged = await ghl.searchByTag(event.tag);
    assert.equal(tagged.length, 1);
  });

  it('rejects a repeat RSVP that would exceed capacity', async () => {
    ghl = createMockGhl({
      seed: [
        {
          id: 'table',
          name: 'Full Table',
          email: 'table@example.test',
          tags: ['foxy', event.tag],
          customFields: [{ id: FIELDS.partySize, value: 28 }],
        },
        {
          id: 'justin',
          name: 'Justin Knox',
          email: 'justin@example.test',
          tags: ['foxy', event.tag],
          customFields: [{ id: FIELDS.partySize, value: 1 }],
        },
      ],
    });
    const seats = await processSeats({ query: { event: 'february-2027' }, ghl });
    assert.equal(seats.body.taken, 29);
    const grow = await processRsvp({ body: validBody({ partySize: 3 }), ghl });
    assert.equal(grow.status, 409);
    assert.equal(grow.body.error, 'full');
    const keep = await processRsvp({ body: validBody({ partySize: 2 }), ghl });
    assert.equal(keep.status, 200);
    assert.equal(keep.body.remaining, 0);
  });
});

describe('CORS and live-call guard', () => {
  it('echoes an allowed origin and rejects others', () => {
    const allowed = applyCors(
      { status: 200, headers: {}, body: { ok: true } },
      'https://foxydinnerparty.com',
      'https://foxydinnerparty.com,http://localhost:4321',
    );
    assert.equal(allowed.headers['Access-Control-Allow-Origin'], 'https://foxydinnerparty.com');

    const blocked = applyCors(
      { status: 200, headers: {}, body: { ok: true } },
      'https://evil.example',
      'https://foxydinnerparty.com',
    );
    assert.equal(blocked.status, 403);

    const preflight = handleOptions('http://localhost:4321', 'https://foxydinnerparty.com,http://localhost:4321');
    assert.equal(preflight.status, 204);
  });

  it('never calls GHL when the request origin is not allowed', async () => {
    const ghl = createMockGhl();
    const req = {
      method: 'POST',
      url: '/api/rsvp',
      headers: {
        origin: 'https://evil.example',
        host: 'localhost',
        'content-type': 'application/json',
      },
      body: validBody({ email: 'blocked@example.test' }),
      socket: { remoteAddress: '127.0.0.1' },
    };
    const res = {
      statusCode: 200,
      headers: {},
      body: '',
      setHeader(key, value) {
        this.headers[key] = value;
      },
      end(chunk) {
        this.body = chunk ?? '';
      },
    };
    await handleNode(req, res, 'rsvp', {
      ghl,
      allowedOrigin: 'https://foxydinnerparty.com,http://localhost:4321',
    });
    assert.equal(res.statusCode, 403);
    assert.equal(ghl.calls.length, 0);
    assert.equal(ghl.list().length, 0);
  });

  it('never calls GHL when the honeypot is filled', async () => {
    const ghl = createMockGhl();
    const req = {
      method: 'POST',
      url: '/api/rsvp',
      headers: {
        origin: 'https://foxydinnerparty.com',
        host: 'localhost',
      },
      body: validBody({ website: 'http://spam.test', email: 'bot@example.test' }),
      socket: { remoteAddress: '127.0.0.1' },
    };
    const res = {
      statusCode: 200,
      headers: {},
      body: '',
      setHeader(key, value) {
        this.headers[key] = value;
      },
      end(chunk) {
        this.body = chunk ?? '';
      },
    };
    await handleNode(req, res, 'rsvp', {
      ghl,
      allowedOrigin: 'https://foxydinnerparty.com',
    });
    assert.equal(res.statusCode, 200);
    assert.equal(ghl.calls.length, 0);
  });

  it('never calls GHL when the RSVP method is wrong', async () => {
    const ghl = createMockGhl();
    const req = {
      method: 'GET',
      url: '/api/rsvp',
      headers: {
        origin: 'https://foxydinnerparty.com',
        host: 'localhost',
      },
      socket: { remoteAddress: '127.0.0.1' },
    };
    const res = {
      statusCode: 200,
      headers: {},
      body: '',
      setHeader(key, value) {
        this.headers[key] = value;
      },
      end(chunk) {
        this.body = chunk ?? '';
      },
    };
    await handleNode(req, res, 'rsvp', {
      ghl,
      allowedOrigin: 'https://foxydinnerparty.com',
    });
    assert.equal(res.statusCode, 405);
    assert.equal(ghl.calls.length, 0);
  });

  it('refuses to construct a live client call while tests forbid GHL', async () => {
    const client = createGhlClient({
      token: 'not-a-real-token',
      locationId: 'ZKvkLDQhy0dTCZHmg12P',
      fetchImpl: async () => {
        throw new Error('fetch should not run');
      },
    });
    await assert.rejects(() => client.findByEmail('justin@example.test'), /forbidden/i);
  });
});

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(key, value) {
      this.headers[key] = value;
    },
    end(chunk) {
      this.body = chunk ?? '';
    },
  };
}

describe('Turnstile verification', () => {
  it('skips verification when TURNSTILE_SECRET_KEY is unset', async () => {
    const ghl = createMockGhl();
    const req = {
      method: 'POST',
      url: '/api/rsvp',
      headers: { origin: 'https://foxydinnerparty.com', host: 'localhost' },
      body: validBody({ email: 'nosecret@example.test' }),
      socket: { remoteAddress: '127.0.0.1' },
    };
    const res = mockRes();
    await handleNode(req, res, 'rsvp', {
      ghl,
      allowedOrigin: 'https://foxydinnerparty.com',
      turnstileSecret: '',
    });
    assert.equal(res.statusCode, 200);
    assert.equal(ghl.calls.some((call) => call.op === 'upsertContact'), true);
  });

  it('requires a token when the secret is set', async () => {
    const ghl = createMockGhl();
    let verified = 0;
    const req = {
      method: 'POST',
      url: '/api/rsvp',
      headers: { origin: 'https://foxydinnerparty.com', host: 'localhost' },
      body: validBody({ email: 'notoken@example.test' }),
      socket: { remoteAddress: '127.0.0.1' },
    };
    const res = mockRes();
    await handleNode(req, res, 'rsvp', {
      ghl,
      allowedOrigin: 'https://foxydinnerparty.com',
      turnstileSecret: 'test-secret',
      verifyTurnstile: async () => {
        verified += 1;
        return { ok: false };
      },
    });
    assert.equal(res.statusCode, 400);
    assert.match(JSON.parse(res.body).message, /captcha/i);
    assert.equal(verified, 1);
    assert.equal(ghl.calls.length, 0);
  });

  it('never calls GHL when Turnstile verification fails', async () => {
    const ghl = createMockGhl();
    const req = {
      method: 'POST',
      url: '/api/rsvp',
      headers: { origin: 'https://foxydinnerparty.com', host: 'localhost' },
      body: validBody({ email: 'badtoken@example.test', turnstileToken: 'bad-token' }),
      socket: { remoteAddress: '127.0.0.1' },
    };
    const res = mockRes();
    await handleNode(req, res, 'rsvp', {
      ghl,
      allowedOrigin: 'https://foxydinnerparty.com',
      turnstileSecret: 'test-secret',
      verifyTurnstile: async ({ token }) => {
        assert.equal(token, 'bad-token');
        return { ok: false };
      },
    });
    assert.equal(res.statusCode, 400);
    assert.equal(ghl.calls.length, 0);
    assert.equal(ghl.list().length, 0);
  });

  it('accepts a mocked successful Turnstile check', async () => {
    const ghl = createMockGhl();
    const req = {
      method: 'POST',
      url: '/api/rsvp',
      headers: { origin: 'https://foxydinnerparty.com', host: 'localhost' },
      body: validBody({ email: 'goodtoken@example.test', turnstileToken: 'good-token' }),
      socket: { remoteAddress: '127.0.0.1' },
    };
    const res = mockRes();
    await handleNode(req, res, 'rsvp', {
      ghl,
      allowedOrigin: 'https://foxydinnerparty.com',
      turnstileSecret: 'test-secret',
      verifyTurnstile: async ({ token }) => {
        assert.equal(token, 'good-token');
        return { ok: true };
      },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(ghl.calls.some((call) => call.op === 'upsertContact'), true);
  });
});
