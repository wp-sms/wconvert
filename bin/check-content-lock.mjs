#!/usr/bin/env node
/** The optional Pro content-lock runtime budget, measured with gzip -9. */
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const size = (path) => gzipSync(readFileSync(new URL(`../${path}`, import.meta.url)), { level: 9 }).length;
const lock = size('pro/modules/content-lock/public/content-lock.js');
const cap = 3584;
if (lock > cap) throw new Error(`Content-lock runtime exceeds budget: ${lock} B > ${cap} B gzip`);
console.log(`  ✓ content-lock runtime: ${lock} B gzipped (budget ${cap} B)`);
