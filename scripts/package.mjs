#!/usr/bin/env node
// Package the game as a self-contained offline folder + ZIP, ready to run on
// any device/browser (including console browsers) via `npm start` or any
// static server, or to install as a PWA when hosted over HTTPS.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const outRoot = path.join(root, 'dist');
const outDir = path.join(outRoot, 'luigi-soccer');
const zipName = `luigi-soccer-${pkg.version}.zip`;
const zipPath = path.join(outRoot, zipName);

const FILES = [
  'index.html',
  'controller.html',
  'styles.css',
  'manifest.webmanifest',
  'sw.js',
  'server.mjs',
  'package.json',
  'README.md',
  'src',
  'icons',
];

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const entry of FILES) {
  const src = path.join(root, entry);
  if (!fs.existsSync(src)) continue;
  fs.cpSync(src, path.join(outDir, entry), { recursive: true });
}

// Write a tiny launcher next to the copy for non-technical users.
fs.writeFileSync(
  path.join(outDir, 'START.txt'),
  [
    'Baercelona vs Bavaria Munich — offline package',
    '',
    '1. Install Node.js (18+).',
    '2. Open a terminal in this folder and run:',
    '     node server.mjs',
    '3. Open the "Game" URL it prints (http://localhost:5173/).',
    '   To use a phone/tablet as controller on the same Wi-Fi, open',
    '   the printed "Phone controller" URL on that device.',
    '',
    'No Node? Serve this folder with any static file server (python3 -m http.server).',
    'The PWA install ("Add to Home Screen") works when served over HTTPS.',
    '',
  ].join('\n'),
);

let zipOk = false;
try {
  fs.rmSync(zipPath, { force: true });
  const res = spawnSync('zip', ['-qr', zipPath, 'luigi-soccer'], { cwd: outRoot, stdio: 'inherit' });
  zipOk = res.status === 0;
} catch {
  zipOk = false;
}

console.log(`Packaged ${FILES.length} entries into ${outDir}`);
if (zipOk) console.log(`ZIP: ${zipPath} (${(fs.statSync(zipPath).size / 1024).toFixed(0)} KB)`);
else console.log('zip command unavailable — folder package is still ready in dist/luigi-soccer');
