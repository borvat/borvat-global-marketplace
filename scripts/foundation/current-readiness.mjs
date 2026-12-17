import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const app = path.join(root, 'apps/marketplace');
const failures = [];

// Current runtime references must resolve to files shipped in public/.
// Historical recovery manifest/fingerprints are intentionally not consulted.
const requiredAssets = [
  'public/demo/signature/gifts.webp',
  'public/demo/signature/weekend.webp',
  'public/demo/signature/assortment.webp',
  'public/demo/signature/play.webp',
  'public/demo/signature/sports.webp',
  'public/demo/v6/c1-wonen.jpg',
  'src/assets/borvat-signature.svg',
];
for (const rel of requiredAssets) {
  if (!fs.existsSync(path.join(app, rel))) failures.push(`missing current asset: ${rel}`);
}

const bannedRuntimeRefs = ['/favicon.png', '/images/hero.jpg', '/images/categories/', '/images/products/'];
function scan(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) scan(full);
    else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) {
      const text = fs.readFileSync(full, 'utf8');
      for (const ref of bannedRuntimeRefs) {
        // The clearing script/migration pattern is a cleanup predicate, not a served asset.
        if (ref === '/images/products/' && full.endsWith('assign-product-images.ts')) continue;
        if (text.includes(ref)) failures.push(`unrecovered asset reference ${ref} in ${path.relative(root, full)}`);
      }
    }
  }
}
scan(path.join(app, 'src'));

// Every literal /demo/... asset referenced by current source must exist.
function scanDemoRefs(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) scanDemoRefs(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) {
      const text = fs.readFileSync(full, 'utf8');
      for (const match of text.matchAll(/["'`](\/demo\/[^"'`$]+)["'`]/g)) {
        const rel = path.join('public', match[1]);
        if (!fs.existsSync(path.join(app, rel))) failures.push(`missing referenced asset ${match[1]} in ${path.relative(root, full)}`);
      }
    }
  }
}
scanDemoRefs(path.join(app, 'src'));

if (!fs.existsSync(path.join(app, 'tests/redaction.test.ts'))) failures.push('missing current redaction test');
console.log(JSON.stringify({ current_readiness: failures.length ? 'fail' : 'pass', failures }, null, 2));
if (failures.length) process.exitCode = 1;
