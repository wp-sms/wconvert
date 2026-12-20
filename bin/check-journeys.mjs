#!/usr/bin/env node
/** The optional Pro journeys runtime budget, measured with gzip -9. */
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const size = (path) => gzipSync(readFileSync(new URL(`../${path}`, import.meta.url)), { level: 9 }).length;
const journeys = size('pro/modules/journeys/public/journeys.js');
// Guard against accidentally pulling `@renderer/css` or `@renderer/render`
// into the conditional Pro journeys runtime (currently ~8.1 kB gzip).
const cap = 9216;
if (journeys > cap) throw new Error(`Journeys runtime exceeds budget: ${journeys} B > ${cap} B gzip`);
console.log(`  ✓ journeys runtime: ${journeys} B gzipped (budget ${cap} B)`);
