export function parseAllowedOrigins(raw) {
  const fallback = ['https://foxydinnerparty.com', 'http://localhost:4321', 'http://127.0.0.1:4321'];
  const list = (raw ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return list.length > 0 ? list : fallback;
}

export function corsHeaders(origin, allowed) {
  const headers = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
  if (origin && allowed.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

export function originAllowed(origin, allowed) {
  if (!origin) return true;
  return allowed.includes(origin);
}
