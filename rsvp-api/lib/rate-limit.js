const WINDOW_MS = 10 * 60 * 1000;
const MAX_HITS = 12;

const hits = new Map();

export function resetRateLimit() {
  hits.clear();
}

export function rateLimit(ip, now = Date.now()) {
  const key = ip || 'unknown';
  const recent = (hits.get(key) ?? []).filter((stamp) => now - stamp < WINDOW_MS);
  if (recent.length >= MAX_HITS) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}
