const BASE = 'https://services.leadconnectorhq.com';
const VERSION = '2021-07-28';

function assertLiveAllowed() {
  if (process.env.GHL_FORBID_LIVE === '1') {
    throw new Error('Live GoHighLevel calls are forbidden in this process.');
  }
}

export function createGhlClient({ token, locationId, fetchImpl = fetch } = {}) {
  if (!token) throw new Error('GHL_TOKEN is required');
  if (!locationId) throw new Error('GHL_LOCATION_ID is required');

  async function request(path, { method = 'GET', body } = {}) {
    assertLiveAllowed();
    const response = await fetchImpl(`${BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Version: VERSION,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = { raw: text };
      }
    }
    if (!response.ok) {
      const error = new Error(`GHL ${method} ${path} failed (${response.status})`);
      error.status = response.status;
      error.body = json;
      throw error;
    }
    return json;
  }

  return {
    locationId,

    async findByEmail(email) {
      const params = new URLSearchParams({ locationId, email });
      const json = await request(`/contacts/search/duplicate?${params.toString()}`);
      return json?.contact ?? null;
    },

    async searchByTag(tag) {
      const contacts = [];
      let page = 1;
      const pageLimit = 100;
      for (;;) {
        const json = await request('/contacts/search', {
          method: 'POST',
          body: {
            locationId,
            page,
            pageLimit,
            filters: [{ field: 'tags', operator: 'eq', value: tag }],
          },
        });
        const batch = Array.isArray(json?.contacts) ? json.contacts : [];
        contacts.push(...batch);
        if (batch.length < pageLimit) break;
        page += 1;
        if (page > 50) break;
      }
      return contacts;
    },

    async upsertContact({ name, email, customFields }) {
      const payload = {
        locationId,
        name,
        email,
        customFields,
      };
      if ('tags' in payload) {
        throw new Error('Refusing to send tags on upsert');
      }
      const json = await request('/contacts/upsert', { method: 'POST', body: payload });
      return json?.contact ?? json;
    },

    async addTags(contactId, tags) {
      return request(`/contacts/${encodeURIComponent(contactId)}/tags`, {
        method: 'POST',
        body: { tags },
      });
    },
  };
}
