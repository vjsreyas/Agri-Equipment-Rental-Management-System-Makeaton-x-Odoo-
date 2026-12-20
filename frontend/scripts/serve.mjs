// Production server for the built app (zero dependencies). Use this behind ngrok instead of `vite`:
//   npm run build && node scripts/serve.mjs      (or: npm start)
// - serves dist/ with gzip and long-lived caching for hashed assets, SPA fallback, security headers + CSP
// - proxies /api and /legal to the backend and /<bucket>/ to MinIO (Host header kept, so presigned URLs stay valid)
import http from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist');
const PORT = Number(process.env.PORT ?? 5173);
const API = new URL(process.env.API_TARGET ?? 'http://localhost:8000');
const MINIO = new URL(process.env.MINIO_TARGET ?? 'http://localhost:9100');
const BUCKET = process.env.MINIO_BUCKET ?? 'dharti-media';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.map': 'application/json' };
const COMPRESS = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg']);
const SEC = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(self)', 'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http:; media-src 'self' blob: https: http:; "
    + "connect-src 'self'; font-src 'self' data:; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};
const cache = new Map();

function proxy(req, res, target) {
  const headers = { ...req.headers };
  headers['x-forwarded-for'] = req.socket.remoteAddress ?? '';
  const up = http.request({ host: target.hostname, port: target.port, method: req.method, path: req.url, headers }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
  });
  up.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' }); res.end('{"code":"INTERNAL","message":"Backend unreachable."}'); });
  res.on('close', () => up.destroy());
  req.pipe(up);
}

function file(req, res, path) {
  const ext = extname(path);
  const hashed = path.includes('/assets/');
  const headers = { ...SEC, 'content-type': TYPES[ext] ?? 'application/octet-stream',
    'cache-control': hashed ? 'public, max-age=31536000, immutable' : path.endsWith('sw.js') || ext === '.html' ? 'no-cache' : 'public, max-age=3600' };
  const st = statSync(path);
  if (COMPRESS.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
    let e = cache.get(path);
    if (!e || e.mtime !== st.mtimeMs) { e = { mtime: st.mtimeMs, body: gzipSync(readFileSync(path), { level: 9 }) }; cache.set(path, e); }
    res.writeHead(200, { ...headers, 'content-encoding': 'gzip', vary: 'Accept-Encoding', 'content-length': e.body.length });
    return res.end(req.method === 'HEAD' ? undefined : e.body);
  }
  res.writeHead(200, { ...headers, 'content-length': st.size });
  if (req.method === 'HEAD') return res.end();
  createReadStream(path).pipe(res);
}

http.createServer((req, res) => {
  const url = req.url ?? '/';
  if (url.startsWith('/api/') || url.startsWith('/legal')) return proxy(req, res, API);
  if (url.startsWith(`/${BUCKET}/`)) return proxy(req, res, MINIO);
  const clean = normalize(decodeURIComponent(url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  let path = join(root, clean);
  if (!path.startsWith(root) || !existsSync(path) || statSync(path).isDirectory()) path = join(root, 'index.html');
  file(req, res, path);
}).listen(PORT, '0.0.0.0', () => console.log(`Dharti web on :${PORT} -> api ${API.origin}, media ${MINIO.origin}/${BUCKET}`));
