// Fails on rupee amounts, phone numbers or money-like literals inside screens.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
const bad = [/₹\s?\d/, /\bRs\.?\s?\d/, /\+91\d{6,}/, /['"`]\d{4,}['"`]/];
let fail = 0;
const walk = (d) => readdirSync(d).forEach((f) => {
  const p = join(d, f);
  if (statSync(p).isDirectory()) return walk(p);
  if (!/\.tsx?$/.test(p) || p.endsWith('schema.d.ts') || p.includes('i18n')) return;
  readFileSync(p, 'utf8').split('\n').forEach((l, i) => bad.forEach((r) => { if (r.test(l)) { console.log(`${p}:${i + 1}: ${l.trim()}`); fail = 1; } }));
});
walk('src');
process.exit(fail);
