import { handleNode } from '../lib/http.js';

export default async function handler(req, res) {
  await handleNode(req, res, 'seats');
}
