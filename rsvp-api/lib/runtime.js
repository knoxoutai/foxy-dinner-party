import { createGhlClient } from './ghl.js';
import { createMockGhl, seedFullParty } from './mock-ghl.js';
import { getEvent } from './events.js';
import { verifyTurnstileToken } from './turnstile.js';

let mockSingleton;

export function useMock(env = process.env) {
  if (env.GHL_FORBID_LIVE === '1') return true;
  if (env.GHL_MOCK === '1') return true;
  return false;
}

export function getMockClient(env = process.env) {
  if (!mockSingleton) {
    const event = getEvent('february-2027');
    const seed = env.MOCK_SEED_FULL === '1' && event ? seedFullParty(event) : [];
    mockSingleton = createMockGhl({ seed });
  }
  return mockSingleton;
}

export function resetMockClient() {
  mockSingleton = undefined;
}

export function createRuntime(env = process.env) {
  const ghl = useMock(env)
    ? getMockClient(env)
    : createGhlClient({
        token: env.GHL_TOKEN,
        locationId: env.GHL_LOCATION_ID,
      });
  return {
    ghl,
    allowedOrigin: env.ALLOWED_ORIGIN,
    mock: useMock(env),
    turnstileSecret: env.TURNSTILE_SECRET_KEY ?? '',
    verifyTurnstile: (args) => verifyTurnstileToken({ ...args, secret: env.TURNSTILE_SECRET_KEY ?? '' }),
  };
}
