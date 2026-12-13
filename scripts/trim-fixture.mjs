// scripts/trim-fixture.mjs: cut a raw product page down to a test fixture (PLAN §5 M1).
//
//   curl -sL https://eatiku.com.au/products/<handle> -o /tmp/<handle>.html
//   node scripts/trim-fixture.mjs /tmp/<handle>.html test/fixtures/products/<handle>.html
//
// Keeps the <head> elements the product-identity check reads (link[rel=canonical],
// meta[property="og:type"]) and the <main>…</main> slice, copied as strings from the
// server's HTML. Never re-serialises a DOM, so nothing the site's scripts add can get in.
// Then record the file in test/fixtures/README.md.

import { readFileSync, writeFileSync } from 'node:fs';

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: node scripts/trim-fixture.mjs <raw.html> <fixture.html>');
  process.exit(2);
}

const html = readFileSync(input, 'utf8');
const head = html.slice(0, Math.max(0, html.search(/<\/head>/i)));
const canonical = /<link\b[^>]*\brel=["']?canonical["']?[^>]*>/i.exec(head)?.[0];
const ogType = /<meta\b[^>]*\bproperty=["']?og:type["']?[^>]*>/i.exec(head)?.[0];
const start = html.search(/<main[\s>]/i);
const end = html.lastIndexOf('</main>');

const missing = [!canonical && 'link[rel=canonical]', !ogType && 'meta[og:type]', (start < 0 || end < start) && '<main>'].filter(Boolean);
if (missing.length) {
  console.error(`${input}: missing ${missing.join(', ')}; is this the raw server HTML of a product page?`);
  process.exit(1);
}

const fixture = [
  '<!DOCTYPE html>',
  '<html lang="en">',
  '<head>',
  canonical,
  ogType,
  '</head>',
  '<body>',
  html.slice(start, end + '</main>'.length),
  '</body>',
  '</html>',
  '',
].join('\n');

writeFileSync(output, fixture.replace(/\r\n?/g, '\n'));
console.log(`${output}: ${fixture.length} bytes (from ${html.length})`);
