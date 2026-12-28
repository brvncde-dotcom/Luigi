#!/usr/bin/env node
// Zero-dependency static server + LAN controller bridge for the game.
//
//   npm start              -> http://localhost:5173  (and http://<LAN-IP>:5173)
//   PORT=8080 npm start    -> custom port
//
// Endpoints:
//   GET  /                 game
//   GET  /controller       phone / tablet / handheld-controller page (Player 2)
//   POST /api/pad          controller -> game (state + queued one-shot presses)
//   GET  /api/pad          game <- controller (latest state + queued presses)
//
// The game can also be hosted statically (GitHub Pages) — in that case the
// gamepad and keyboard modes work and the LAN bridge is simply unavailable.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const PAD_TIMEOUT_MS = 1500;

function clampNum(v, fallback = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(-1, Math.min(1, n));
}

// Shared mutable pad state + tiny HTTP handler factory (exported for tests).
export function createLanServer({ root = __dirname } = {}) {
  const pad = {
    connected: false,
    lastPost: 0,
    moveX: 0,
    moveY: 0,
    sprint: false,
    shootHeld: false,
    pass: false,
    switch: false,
    dribble: false,
    posts: 0,
  };

  function resetPad(now) {
    if (now - pad.lastPost > PAD_TIMEOUT_MS) {
      pad.moveX = 0;
      pad.moveY = 0;
      pad.sprint = false;
      pad.shootHeld = false;
      pad.pass = false;
      pad.switch = false;
      pad.dribble = false;
    }
  }

  function json(res, code, body) {
    const data = JSON.stringify(body);
    res.writeHead(code, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    });
    res.end(data);
  }

  function serveFile(res, filePath) {
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'content-type': MIME[ext] || 'application/octet-stream',
        'cache-control': 'no-cache',
      });
      res.end(data);
    });
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === '/api/pad') {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'GET, POST, OPTIONS',
          'access-control-allow-headers': 'content-type',
        });
        res.end();
        return;
      }
      if (req.method === 'POST') {
        let body = '';
        let size = 0;
        req.on('data', (chunk) => {
          size += chunk.length;
          if (size > 4096) {
            req.destroy();
            return;
          }
          body += chunk;
        });
        req.on('end', () => {
          let data = {};
          try {
            data = JSON.parse(body || '{}');
          } catch {
            json(res, 400, { ok: false, error: 'bad json' });
            return;
          }
          const now = Date.now();
          resetPad(now);
          pad.lastPost = now;
          pad.connected = true;
          pad.posts += 1;
          pad.moveX = clampNum(data.moveX);
          pad.moveY = clampNum(data.moveY);
          pad.sprint = Boolean(data.sprint);
          pad.shootHeld = Boolean(data.shootHeld);
          // One-shot presses queue until the game reads them.
          if (data.pass) pad.pass = true;
          if (data.switch) pad.switch = true;
          if (data.dribble) pad.dribble = true;
          json(res, 200, { ok: true });
        });
        return;
      }
      if (req.method === 'GET') {
        const now = Date.now();
        resetPad(now);
        const connected = pad.connected && now - pad.lastPost <= PAD_TIMEOUT_MS;
        const out = {
          connected,
          moveX: connected ? pad.moveX : 0,
          moveY: connected ? pad.moveY : 0,
          sprint: connected ? pad.sprint : false,
          shootHeld: connected ? pad.shootHeld : false,
          pass: connected ? pad.pass : false,
          switch: connected ? pad.switch : false,
          dribble: connected ? pad.dribble : false,
        };
        // Clear queued one-shots once read.
        pad.pass = false;
        pad.switch = false;
        pad.dribble = false;
        json(res, 200, out);
        return;
      }
      json(res, 405, { ok: false, error: 'method not allowed' });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Method not allowed');
      return;
    }

    let rel = pathname === '/' ? '/index.html' : pathname;
    if (rel === '/controller' || rel === '/controller/') rel = '/controller.html';
    if (rel === '/sw.js') {
      // Service worker must be served from the scope root.
      serveFile(res, path.join(root, 'sw.js'));
      return;
    }
    const safeRoot = path.resolve(root);
    const target = path.resolve(safeRoot, `.${rel}`);
    if (!target.startsWith(safeRoot + path.sep) && target !== safeRoot) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }
    serveFile(res, target);
  });

  return { server, pad, resetPad };
}

export function lanAddresses(port) {
  const out = [];
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) out.push(`http://${net.address}:${port}`);
    }
  }
  return out;
}

async function main() {
  const port = Number(process.env.PORT) || 5173;
  const { server } = createLanServer({ root: __dirname });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${port} is already in use. Try: PORT=${port + 1} npm start`);
    } else {
      console.error(err);
    }
    process.exit(1);
  });
  server.listen(port, '0.0.0.0', () => {
    console.log(`\n  Luigi Soccer — Baercelona vs Bavaria Munich\n`);
    console.log(`  Game:              http://localhost:${port}/`);
    for (const addr of lanAddresses(port)) {
      console.log(`  On your Wi-Fi:     ${addr}/`);
      console.log(`  Phone controller:  ${addr}/controller  (Player 2 · Bavaria Munich)`);
    }
    console.log('\n  LAN pad: open the phone-controller URL on a device in the same Wi-Fi.');
    console.log('  Ctrl+C to stop.\n');
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) main();
