import http from 'node:http';
import { readFile } from 'node:fs/promises';

const port = Number(process.env.PORT ?? 4825);
const pages = new Set(['index.html', 'studio.css', 'studio.mjs', 'motion.mjs', 'demo.mjs']);
const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', woff2: 'font/woff2' };

http.createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  const page = path === '/' ? 'index.html' : path.slice(1);
  let file;
  if (pages.has(page)) file = 'public/' + page;
  if (/^\/fonts\/[a-z-]+\.woff2$/.test(path)) file = 'public' + path;
  if (/^\/three\/(?:build|examples\/jsm)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.js$/.test(path)) {
    file = 'node_modules' + path;
  }
  try {
    if (!file || req.method !== 'GET') throw new Error();
    const data = await readFile(new URL(file, import.meta.url));
    res.writeHead(200, { 'Content-Type': types[file.split('.').pop()], 'X-Content-Type-Options': 'nosniff' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(port, '127.0.0.1', () => console.log('ClearMotion   http://127.0.0.1:' + port));
