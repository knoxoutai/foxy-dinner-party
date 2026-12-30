import { FIELDS } from './fields.js';
import { partySizeOf } from './party-size.js';

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function fieldValue(fields, id) {
  const match = (fields ?? []).find((field) => field.id === id);
  return match ? match.value : undefined;
}

/**
 * In-memory GoHighLevel stand-in. Records every write so tests can
 * assert that upsert never received tags.
 */
export function createMockGhl({ seed = [] } = {}) {
  const contacts = new Map();
  const calls = [];
  let nextId = 1;

  function remember(contact) {
    contacts.set(contact.id, contact);
    if (contact.email) contacts.set(`email:${contact.email.toLowerCase()}`, contact);
  }

  for (const item of seed) {
    const contact = {
      id: item.id ?? `mock-${nextId++}`,
      name: item.name ?? '',
      email: (item.email ?? '').toLowerCase(),
      tags: [...(item.tags ?? [])],
      customFields: clone(item.customFields ?? []),
    };
    remember(contact);
  }

  function list() {
    return [...new Set(contacts.values())];
  }

  return {
    calls,
    list,
    seatsFor(tag) {
      return list()
        .filter((contact) => contact.tags.map((t) => t.toLowerCase()).includes(tag.toLowerCase()))
        .reduce((sum, contact) => sum + partySizeOf(contact), 0);
    },

    async findByEmail(email) {
      calls.push({ op: 'findByEmail', email });
      const contact = contacts.get(`email:${String(email).toLowerCase()}`);
      return contact ? clone(contact) : null;
    },

    async searchByTag(tag) {
      calls.push({ op: 'searchByTag', tag });
      const needle = tag.toLowerCase();
      return list()
        .filter((contact) => contact.tags.map((item) => item.toLowerCase()).includes(needle))
        .map(clone);
    },

    async upsertContact(payload) {
      calls.push({ op: 'upsertContact', payload: clone(payload) });
      if (payload && Object.prototype.hasOwnProperty.call(payload, 'tags')) {
        throw new Error('Mock GHL refused upsert because tags were sent');
      }
      const email = String(payload.email ?? '').toLowerCase();
      let contact = contacts.get(`email:${email}`);
      if (!contact) {
        contact = {
          id: `mock-${nextId++}`,
          name: payload.name ?? '',
          email,
          tags: [],
          customFields: [],
        };
      }
      contact.name = payload.name ?? contact.name;
      contact.email = email;
      const incoming = Array.isArray(payload.customFields) ? payload.customFields : [];
      for (const field of incoming) {
        const value = field.fieldValue ?? field.value ?? field.field_value;
        const existing = contact.customFields.find((item) => item.id === field.id);
        if (existing) existing.value = value;
        else contact.customFields.push({ id: field.id, value });
      }
      remember(contact);
      return clone(contact);
    },

    async addTags(contactId, tags) {
      calls.push({ op: 'addTags', contactId, tags: [...tags] });
      const contact = list().find((item) => item.id === contactId);
      if (!contact) {
        const error = new Error('Contact not found');
        error.status = 404;
        throw error;
      }
      for (const tag of tags) {
        const normalized = String(tag).trim().toLowerCase();
        if (normalized && !contact.tags.map((item) => item.toLowerCase()).includes(normalized)) {
          contact.tags.push(normalized);
        }
      }
      remember(contact);
      return { tags: [...contact.tags], tagsAdded: tags };
    },

    allergiesOf(email) {
      const contact = contacts.get(`email:${email.toLowerCase()}`);
      return fieldValue(contact?.customFields, FIELDS.allergies);
    },
  };
}

export function seedFullParty(event, { exceptEmail } = {}) {
  const seed = [];
  let remaining = event.capacity;
  let n = 1;
  while (remaining > 0) {
    const size = Math.min(event.maxPartySize, remaining);
    const email = `seat${n}@example.test`;
    if (email !== exceptEmail) {
      seed.push({
        id: `full-${n}`,
        name: `Guest ${n}`,
        email,
        tags: ['foxy', event.tag],
        customFields: [{ id: FIELDS.partySize, value: size }],
      });
    }
    remaining -= size;
    n += 1;
  }
  return seed;
}
