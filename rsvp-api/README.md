# Foxy RSVP API

Standalone Vercel project that accepts on-site RSVPs for foxydinnerparty.com and writes them to GoHighLevel. The GHL token stays on the server.

The static site never talks to GoHighLevel. It posts to this API. After a successful RSVP, an existing GHL workflow sends the confirmation email when the `foxy-rsvp-february-2027` tag is added. This function does not send mail.

## Environment variables

Set these on the Vercel project (Production, and Preview if you use it):

| Name | Value |
| --- | --- |
| `GHL_TOKEN` | Private integration token for the Foxy location. Server only. |
| `GHL_LOCATION_ID` | `ZKvkLDQhy0dTCZHmg12P` |
| `ALLOWED_ORIGIN` | `https://foxydinnerparty.com` — comma-separate extras such as `http://localhost:4321` for local site work |

Optional:

| Name | Value |
| --- | --- |
| `GHL_MOCK` | `1` forces the in-memory mock. Local `npm run dev` always mocks. |

Never put `GHL_TOKEN` in the Astro site, GitHub Pages, or any `PUBLIC_` variable.

## Deploy

1. Create a Vercel project from this GitHub repo.
2. Set **Root Directory** to `rsvp-api`.
3. Framework preset: Other. Leave the build command empty. Vercel serves `api/rsvp.js` at `/api/rsvp` and `api/seats.js` at `/api/seats`.
4. Add the environment variables above.
5. Deploy. Note the production URL, for example `https://foxy-rsvp-api.vercel.app`.
6. On the GitHub repo, set the Actions variable `PUBLIC_RSVP_API_URL` to that origin (no trailing slash). The Pages workflow reads it at build time.
7. Rebuild the Pages site (`workflow_dispatch` on **Deploy to GitHub Pages**, or push to `main`).

CLI, from this folder:

```bash
cd rsvp-api
npx vercel
npx vercel env add GHL_TOKEN
npx vercel env add GHL_LOCATION_ID
npx vercel env add ALLOWED_ORIGIN
npx vercel --prod
```

## Endpoints

- `GET /api/seats?event=february-2027` — `{ capacity, taken, remaining, full }`
- `POST /api/rsvp` — JSON body: `event`, `name`, `email`, `partySize`, `allergies`, `futureInvites`, `website` (honeypot)

CORS is limited to `ALLOWED_ORIGIN`. A disallowed Origin, the wrong method, or a filled honeypot is rejected before any GoHighLevel call.

## Local mock

Tests and local runs never call GoHighLevel.

```bash
cd rsvp-api
npm test
npm run dev
```

The mock server listens on `http://127.0.0.1:8787`. Point the site at it:

```bash
PUBLIC_RSVP_API_URL=http://127.0.0.1:8787 npm run dev
```

Fill the party for a “we're full” check:

```bash
MOCK_SEED_FULL=1 npm run dev
```

## Adding a later party

Add the slug to `lib/events.js` with capacity, date, URL, arrival-time text, and the GHL tag that should trigger that party's email workflow. The site form posts the slug; unknown slugs are rejected.
