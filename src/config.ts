/**
 * Wall-clock zone for every party: the home/archive date check,
 * the .ics download, and the Google Calendar link.
 *
 * Change this one value to move the whole site. The daily Pages
 * rebuild in `.github/workflows/pages.yml` is 08:20 UTC, which is
 * after midnight Pacific in both standard time and daylight time.
 * If you switch zones, move that cron so it still runs after local midnight.
 */
export const timeZone = 'America/Los_Angeles';

/**
 * Origin of the Vercel RSVP API, no trailing slash.
 * Set PUBLIC_RSVP_API_URL at build time. The GHL token never belongs here.
 */
export const rsvpApiUrl = (import.meta.env.PUBLIC_RSVP_API_URL ?? '').replace(/\/$/, '');

/**
 * Cloudflare Turnstile site key. Empty means the widget is not rendered.
 * The matching secret lives only on the RSVP API as TURNSTILE_SECRET_KEY.
 */
export const turnstileSiteKey = (import.meta.env.PUBLIC_TURNSTILE_SITE_KEY ?? '').trim();
