import { FIELDS } from './fields.js';

export function customFieldValue(contact, fieldId) {
  const fields = contact?.customFields;
  if (!Array.isArray(fields)) return undefined;
  const match = fields.find((field) => field && field.id === fieldId);
  if (!match) return undefined;
  if (match.value !== undefined) return match.value;
  if (match.fieldValue !== undefined) return match.fieldValue;
  if (match.field_value !== undefined) return match.field_value;
  return undefined;
}

export function partySizeOf(contact) {
  const raw = customFieldValue(contact, FIELDS.partySize);
  const size = Number(raw);
  if (!Number.isFinite(size) || size < 1) return 0;
  return Math.floor(size);
}

export function hasTag(contact, tag) {
  const tags = Array.isArray(contact?.tags) ? contact.tags : [];
  const needle = tag.toLowerCase();
  return tags.some((item) => String(item).toLowerCase() === needle);
}

export function seatsTaken(contacts) {
  return contacts.reduce((sum, contact) => sum + partySizeOf(contact), 0);
}
