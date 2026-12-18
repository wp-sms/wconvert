#!/usr/bin/env node
//
// build-assets.mjs — run Vite bundle builds in parallel with bounded concurrency.
//
//     node bin/build-assets.mjs all
//     node bin/build-assets.mjs free
//     node bin/build-assets.mjs pro
//
// Every Vite config in this repository writes to a disjoint outDir, so running
// them concurrently produces the exact same bundles in a fraction of the time.
// Largest builds start first so small bundles fill the remaining slots.

import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VITE_BIN = resolve(ROOT, 'node_modules/vite/bin/vite.js');

const FREE = [
  ['admin', 'vite.config.admin.mjs'],
  ['loader', 'vite.config.loader.mjs'],
  ['block', 'vite.config.block.mjs'],
  ['phone', 'vite.config.phone.mjs'],
  ['inspector', 'vite.config.inspector.mjs'],
  ['protection', 'vite.config.protection.mjs'],
];

const PRO = [
  ['admin:pro', 'vite.config.admin-pro.mjs'],
  ['loader:pro', 'vite.config.loader-pro.mjs'],
  ['block:pro', 'vite.config.block-pro.mjs'],
  ['inspector:pro', 'vite.config.inspector-pro.mjs'],
  ['analytics', 'vite.config.analytics.mjs'],
  ['commerce', 'vite.config.commerce.mjs'],
  ['content-lock', 'vite.config.content-lock.mjs'],
  ['journeys', 'vite.config.journeys.mjs'],
  ['revenue', 'vite.config.revenue.mjs'],
];

const TARGETS = {
  free: FREE,
  pro: PRO,
  // Interleave the two heaviest builds first so they run side by side.
  all: [FREE[0], PRO[0], FREE[1], PRO[1], ...FREE.slice(2), ...PRO.slice(2)],
};

const target = process.argv[2] ?? 'all';
const queue = TARGETS[target];

if (!queue) {
  console.error(`Usage: node bin/build-assets.mjs <all|free|pro> (got "${target}")`);
  process.exit(1);
}

const envConcurrency = Number.parseInt(process.env.WCONVERT_BUILD_CONCURRENCY ?? '', 10);
const concurrency = Number.isInteger(envConcurrency) && envConcurrency > 0
  ? envConcurrency
  : Math.min(availableParallelism(), 6);

function runBuild(label, config) {
  return new Promise((resolveRun) => {
    const started = Date.now();
    const child = spawn(process.execPath, [VITE_BIN, 'build', '-c', config], {
      cwd: ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.on('error', (error) => {
      resolveRun({ label, config, code: 1, ms: Date.now() - started, output: `${output}\n${error.message}` });
    });
    child.on('close', (code) => {
      resolveRun({ label, config, code: code ?? 1, ms: Date.now() - started, output });
    });
  });
}

const totalStarted = Date.now();
const pending = [...queue];
const results = [];

async function worker() {
  while (pending.length > 0) {
    const [label, config] = pending.shift();
    const result = await runBuild(label, config);
    results.push(result);
    const secs = (result.ms / 1000).toFixed(1);
    if (result.code === 0) {
      console.log(`  ✓ ${label.padEnd(14)} ${secs.padStart(5)}s`);
    } else {
      console.error(`  ✗ ${label.padEnd(14)} ${secs.padStart(5)}s (${config})`);
      if (result.output.trim()) console.error(result.output.trim());
    }
  }
}

console.log(`==> build-assets (${target}, ${queue.length} bundles, concurrency ${concurrency})`);
await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));

const failed = results.filter((r) => r.code !== 0);
const totalSecs = ((Date.now() - totalStarted) / 1000).toFixed(1);
console.log(`==> ${results.length - failed.length}/${results.length} built in ${totalSecs}s`);

if (failed.length > 0) {
  console.error(`Failed bundles: ${failed.map((r) => r.label).join(', ')}`);
  process.exit(1);
}
