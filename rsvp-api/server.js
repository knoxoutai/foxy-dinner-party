import http from 'node:http';
import { handleNode } from './lib/http.js';
import { createRuntime } from './lib/runtime.js';

process.env.GHL_MOCK = '1';
process.env.GHL_FORBID_LIVE = '1';

const port = Number(process.env.PORT ?? 8787);
const runtime = createRuntime(process.env);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  if (url.pathname === '/api/rsvp' || url.pathname === '/rsvp') {
    await handleNode(req, res, 'rsvp', runtime);
    return;
  }
  if (url.pathname === '/api/seats' || url.pathname === '/seats') {
    await handleNode(req, res, 'seats', runtime);
    return;
  }
  if (url.pathname === '/health') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: true, mock: true }));
    return;
  }
  res.statusCode = 404;
  res.end('Not found');
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Foxy RSVP mock API on http://127.0.0.1:${port} (GoHighLevel mocked)`);
});
