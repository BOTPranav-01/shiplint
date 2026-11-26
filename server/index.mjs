import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { getAllExperimentRecords, recordExperimentEvent } from './store.mjs';

const PORT = Number(process.env.PORT || 3000);
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${PORT}`);

  if (url.pathname === '/api/experiment/results' && req.method === 'GET') {
    return sendJson(res, 200, getAllExperimentRecords());
  }

  if (url.pathname === '/api/experiment/event' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 64 * 1024) req.destroy();
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const result = recordExperimentEvent(parsed);
        sendJson(res, result.ok ? 200 : 400, result);
      } catch {
        sendJson(res, 400, { ok: false, error: 'Malformed JSON body' });
      }
    });
    return;
  }

  // Static serving from dist/
  const relPath = url.pathname === '/' ? '/index.html' : url.pathname;
  const candidate = path.join(DIST_DIR, relPath);
  const safePath = candidate.startsWith(DIST_DIR) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()
    ? candidate
    : path.join(DIST_DIR, 'index.html');

  if (!fs.existsSync(safePath)) {
    res.writeHead(404);
    return res.end('Build not found. Run `npm run build` first.');
  }

  const ext = path.extname(safePath);
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(safePath).pipe(res);
});

server.listen(PORT, () => {
  console.log(`ShipLint production server listening on http://localhost:${PORT}`);
});
