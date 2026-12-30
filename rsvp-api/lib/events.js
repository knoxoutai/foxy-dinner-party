/**
 * Per-event RSVP config. The slug is the allowlist key.
 * Arrival time is the event's published door/dinner text, never guest input.
 */
export const EVENTS = {
  'february-2027': {
    slug: 'february-2027',
    name: "Foxy's Duck Hunt: NES, Genesis, and a Very Serious Retro Game Night",
    date: '2027-02-27',
    url: 'https://foxydinnerparty.com/events/february-2027',
    arrivalTime: 'Doors 2:00 PM PT · Dinner 5:00 PM PT',
    capacity: 30,
    maxPartySize: 6,
    tag: 'foxy-rsvp-february-2027',
  },
};

export function getEvent(slug) {
  if (typeof slug !== 'string') return undefined;
  return EVENTS[slug];
}
