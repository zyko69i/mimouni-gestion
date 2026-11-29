// Render-compatible HTTP entry point for the existing MIMOUNI app.
// Keeps the existing Netlify-style Request/Response handlers and the same data store.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import apiHandler from './netlify/functions/api.mjs';
import groqHandler from './netlify/functions/groq.mjs';
import backupJob from './netlify/functions/sauvegarde-auto.mjs';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC = resolve(ROOT, 'public');
const PORT = Number(process.env.PORT || 10000);
const HOST = '0.0.0.0';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(self), geolocation=(), microphone=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; media-src 'self' blob:; worker-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

async function toWebRequest(req, pathname, search) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
  }
  const method = req.method || 'GET';
  const init = { method, headers };
  if (!['GET', 'HEAD'].includes(method)) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    init.body = Buffer.concat(chunks);
  }
  return new Request(new URL(pathname + search, `http://${req.headers.host || 'localhost'}`), init);
}

async function sendWebResponse(res, response) {
  const headers = Object.fromEntries(response.headers.entries());
  res.writeHead(response.status, headers);
  if (res.req.method === 'HEAD' || !response.body) return res.end();
  res.end(Buffer.from(await response.arrayBuffer()));
}

async function handleApi(req, res, url) {
  let response;
  const webReq = await toWebRequest(req, url.pathname, url.search);
  if (url.pathname === '/api/groq') {
    response = await groqHandler(webReq);
  } else if (url.pathname === '/api/sauvegarde') {
    if (!process.env.CRON_SECRET || webReq.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
      response = new Response('Non autorisé', { status: 401 });
    } else {
      response = await backupJob();
    }
  } else {
    response = await apiHandler(webReq);
  }
  await sendWebResponse(res, response);
}

async function handleStatic(req, res, url) {
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); }
  catch { res.writeHead(400); return res.end('Bad request'); }

  let target = resolve(PUBLIC, '.' + pathname);
  if (target !== PUBLIC && !target.startsWith(PUBLIC + sep)) {
    res.writeHead(403); return res.end('Forbidden');
  }

  let data;
  try {
    data = await readFile(target);
  } catch {
    // The equipment QR and public-share links are client-side routes.
    if (pathname === '/partage' || pathname.startsWith('/e/') || !extname(pathname)) {
      target = resolve(PUBLIC, 'index.html');
      try { data = await readFile(target); }
      catch { res.writeHead(404); return res.end('Not found'); }
    } else {
      res.writeHead(404); return res.end('Not found');
    }
  }

  const headers = {
    ...SECURITY_HEADERS,
    'Content-Type': TYPES[extname(target).toLowerCase()] || 'application/octet-stream',
  };
  if (target.endsWith('/index.html') || pathname === '/' || pathname === '/sw.js') {
    headers['Cache-Control'] = 'no-store, no-cache, must-revalidate';
  } else {
    headers['Cache-Control'] = 'public, max-age=3600';
  }
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  res.end(data);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: true, service: 'mimouni-gestion' }));
    }
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return await handleApi(req, res, url);
    }
    return await handleStatic(req, res, url);
  } catch (error) {
    console.error('HTTP server error:', error?.message || error);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Erreur serveur');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`MIMOUNI Gestion listening on ${HOST}:${PORT}`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
