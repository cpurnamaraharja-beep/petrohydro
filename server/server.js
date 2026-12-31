/**
 * PetroHydro v4.0 — Full-Stack HTTP Server (Static PWA + REST API + SQLite)
 * Usage: PORT=8080 DB_PATH=./data/petrohydro.db node server/server.js
 */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createDatabase } = require('./db.js');
const { createApiHandler } = require('./router.js');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function createAppServer(options = {}) {
  const staticRoot = path.resolve(options.staticRoot || path.join(__dirname, '..'));
  const store = createDatabase(options.dbPath || process.env.DB_PATH || path.join(__dirname, '..', 'data', 'petrohydro.db'));
  const handleApi = createApiHandler(store);

  const server = http.createServer((req, res) => {
    // CORS & Security Headers
    res.setHeader('Access-Control-Allow-Origin', options.corsOrigin || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

    // Route /api/* to REST API
    if (urlObj.pathname.startsWith('/api/')) {
      return handleApi(req, res, urlObj);
    }

    // Serve Offline-First PWA static files (prevent path traversal & block /server/)
    const relPath = urlObj.pathname === '/' ? 'index.html' : urlObj.pathname.replace(/^\/+/, '');
    if (relPath.startsWith('server/') || relPath.startsWith('data/') || relPath.includes('..')) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    const fullPath = path.resolve(staticRoot, relPath);
    if (!fullPath.startsWith(staticRoot)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    fs.stat(fullPath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not Found');
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
  });

  return { server, store };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8080);
  const { server } = createAppServer();
  server.listen(port, () => {
    console.log(`PetroHydro Full-Stack v4.0 running on http://localhost:${port}`);
    console.log(`  PWA Frontend : http://localhost:${port}/`);
    console.log(`  API Health   : http://localhost:${port}/api/health`);
  });
}

module.exports = { createAppServer };
