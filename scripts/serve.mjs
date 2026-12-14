// Small static server for dist/ on node:http, for local checks only. Run: npm run serve
// (PORT=4174 by default). The site is served twice: at / (as on its own domain) and at the
// subfolder /case-studies/, to check that every path of the pages is relative and works at any
// depth. An address that does not exist gets dist/404.html with the status 404, as on GitHub
// Pages.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIST = path.join(ROOT, 'dist');
export const PREVIEW_BASE = '/case-studies';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

async function fileAt(dir, pathname) {
  const file = path.normalize(path.join(dir, pathname));
  if (!file.startsWith(dir + path.sep) && file !== dir) return null;
  const info = await stat(file).catch(() => null);
  if (info && info.isFile()) return file;
  if (info && info.isDirectory()) {
    const index = path.join(file, 'index.html');
    if (await stat(index).catch(() => null)) return index;
  }
  return null;
}

export function createStaticServer(dir = DIST) {
  return createServer(async (req, res) => {
    try {
      let pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (pathname === PREVIEW_BASE) {
        res.writeHead(301, { Location: `${PREVIEW_BASE}/` });
        res.end();
        return;
      }
      if (pathname.startsWith(`${PREVIEW_BASE}/`)) pathname = pathname.slice(PREVIEW_BASE.length);
      let file = await fileAt(dir, pathname);
      // a folder without its slash: GitHub Pages redirects /rimma to /rimma/
      if (file && file.endsWith('index.html') && !pathname.endsWith('/') && !pathname.endsWith('.html')) {
        res.writeHead(301, { Location: `${req.url.split('?')[0]}/` });
        res.end();
        return;
      }
      let status = 200;
      if (!file) {
        file = path.join(dir, '404.html');
        status = 404;
        if (!(await stat(file).catch(() => null))) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('Not found');
          return;
        }
      }
      res.writeHead(status, {
        'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
        // no-cache, not no-store: a preloaded font must be reusable, as with the caching of GitHub Pages
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*', // fonts for the link cards, drawn from a page without an origin
      });
      res.end(await readFile(file));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end(String(error));
    }
  });
}

export function startServer(port = 0, dir = DIST) {
  return new Promise((resolve, reject) => {
    const server = createStaticServer(dir);
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const actual = server.address().port;
      resolve({ server, port: actual, url: `http://127.0.0.1:${actual}` });
    });
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT) || 4174;
  const { url } = await startServer(port);
  console.log(`Serving dist/ at ${url}/ and ${url}${PREVIEW_BASE}/ (Ctrl+C to stop)`);
}
