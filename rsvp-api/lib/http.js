import {
  applyCors,
  checkRateLimit,
  handleOptions,
  honeypotFilled,
  processRsvp,
  processSeats,
  rejectDisallowedOrigin,
} from './app.js';
import { createRuntime } from './runtime.js';
import { getEvent } from './events.js';
import { turnstileRequired } from './turnstile.js';

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress ?? 'unknown';
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body);
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  const raw = Buffer.concat(chunks.map((chunk) => (Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))).toString(
    'utf8',
  );
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}

function send(res, result) {
  res.statusCode = result.status;
  for (const [key, value] of Object.entries(result.headers ?? {})) {
    res.setHeader(key, value);
  }
  if (result.body == null) {
    res.end();
    return;
  }
  res.end(JSON.stringify(result.body));
}

function queryFrom(req) {
  const host = req.headers.host ?? 'localhost';
  const url = new URL(req.url ?? '/', `http://${host}`);
  return Object.fromEntries(url.searchParams.entries());
}

export async function handleNode(req, res, route, runtime = createRuntime()) {
  const origin = req.headers.origin;
  try {
    if (req.method === 'OPTIONS') {
      send(res, handleOptions(origin, runtime.allowedOrigin));
      return;
    }

    // Origin / CORS must fail closed before any GoHighLevel read or write.
    const blocked = rejectDisallowedOrigin(origin, runtime.allowedOrigin);
    if (blocked) {
      send(res, blocked);
      return;
    }

    if (route === 'seats') {
      if (req.method !== 'GET') {
        send(res, applyCors({ status: 405, headers: {}, body: { error: 'method', message: 'GET only.' } }, origin, runtime.allowedOrigin));
        return;
      }
      const result = await processSeats({ query: queryFrom(req), ghl: runtime.ghl });
      send(res, applyCors(result, origin, runtime.allowedOrigin));
      return;
    }

    if (route === 'rsvp') {
      if (req.method !== 'POST') {
        send(res, applyCors({ status: 405, headers: {}, body: { error: 'method', message: 'POST only.' } }, origin, runtime.allowedOrigin));
        return;
      }
      const limited = checkRateLimit(clientIp(req));
      if (limited) {
        send(res, applyCors(limited, origin, runtime.allowedOrigin));
        return;
      }
      let body;
      try {
        body = await readJson(req);
      } catch {
        send(
          res,
          applyCors(
            { status: 400, headers: {}, body: { error: 'invalid', message: 'Send the RSVP as JSON.' } },
            origin,
            runtime.allowedOrigin,
          ),
        );
        return;
      }
      if (honeypotFilled(body)) {
        const slug = typeof body?.event === 'string' ? body.event : body?.slug;
        const event = getEvent(typeof slug === 'string' ? slug : '');
        send(
          res,
          applyCors(
            {
              status: 200,
              headers: {},
              body: {
                ok: true,
                updated: false,
                remaining: event?.capacity ?? 0,
                message: "You're on the list.",
              },
            },
            origin,
            runtime.allowedOrigin,
          ),
        );
        return;
      }
      if (turnstileRequired(runtime.turnstileSecret)) {
        const verify = runtime.verifyTurnstile
          ? await runtime.verifyTurnstile({ token: body?.turnstileToken, ip: clientIp(req) })
          : { ok: false };
        if (!verify?.ok) {
          send(
            res,
            applyCors(
              {
                status: 400,
                headers: {},
                body: {
                  error: 'captcha',
                  message: 'Please complete the captcha and try again.',
                },
              },
              origin,
              runtime.allowedOrigin,
            ),
          );
          return;
        }
      }
      const result = await processRsvp({ body, ghl: runtime.ghl });
      send(res, applyCors(result, origin, runtime.allowedOrigin));
      return;
    }

    send(res, applyCors({ status: 404, headers: {}, body: { error: 'not_found', message: 'Not found.' } }, origin, runtime.allowedOrigin));
  } catch (error) {
    console.error(error);
    send(
      res,
      applyCors(
        { status: 500, headers: {}, body: { error: 'unavailable', message: 'Something went wrong.' } },
        origin,
        runtime.allowedOrigin,
      ),
    );
  }
}
