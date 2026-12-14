// scripts/trim-fixture.mjs: cut a raw product page down to a test fixture (PLAN §5 M1, §8).
//
//   curl -sL https://eatiku.com.au/products/<handle> -o /tmp/<handle>.html
//   node scripts/trim-fixture.mjs /tmp/<handle>.html test/fixtures/products/<handle>.html
//
// Keeps only what the tests read, so the public repo holds no IKU copy (descriptions,
// reviews, marketing text): the <head> tags the product-identity check reads
// (link[rel=canonical], meta[property="og:type"]), copied as strings, and inside <main> only
// the block that holds the Nutrition Panel: the parent of each heading that starts with
// "Nutrition" (the panel is that heading's following siblings, PLAN §2). A page with no such
// heading keeps an empty <main>. The input is raw server HTML (or an older, longer fixture):
// linkedom parses it without running any script, so nothing a browser adds can get in.
// Then record the file in test/fixtures/README.md.

import { readFileSync, writeFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: node scripts/trim-fixture.mjs <raw.html> <fixture.html>');
  process.exit(2);
}

const MAX_BLOCK = 40_000;
const fail = (message) => {
  console.error(`${input}: ${message}`);
  process.exit(1);
};

const html = readFileSync(input, 'utf8');
const head = html.slice(0, Math.max(0, html.search(/<\/head>/i)));
const canonical = /<link\b[^>]*\brel=["']?canonical["']?[^>]*>/i.exec(head)?.[0];
const ogType = /<meta\b[^>]*\bproperty=["']?og:type["']?[^>]*>/i.exec(head)?.[0];
const start = html.search(/<main[\s>]/i);
const end = html.lastIndexOf('</main>');

const missing = [!canonical && 'link[rel=canonical]', !ogType && 'meta[og:type]', (start < 0 || end < start) && '<main>'].filter(Boolean);
if (missing.length) fail(`missing ${missing.join(', ')}; is this the raw server HTML of a product page?`);

const { document } = parseHTML(`<!DOCTYPE html><html><body>${html.slice(start, end + '</main>'.length)}</body></html>`);
const main = document.querySelector('main');
const blocks = [];
for (const heading of main.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
  if (!/^\s*nutrition\b/i.test(heading.textContent)) continue;
  const block = heading.parentElement;
  if (!block || block === main) fail('the Nutrition heading sits directly in <main>; cut this page by hand');
  if (!blocks.includes(block)) blocks.push(block);
}
if (blocks.length === 0 && /\d\s*kJ\b/i.test(main.textContent)) {
  fail('kJ figures but no heading starting with "Nutrition"; cut this page by hand');
}
const kept = blocks.map((block) => block.outerHTML);
for (const block of kept) if (block.length > MAX_BLOCK) fail(`a Nutrition block is ${block.length} bytes; cut this page by hand`);

const fixture = [
  '<!DOCTYPE html>',
  '<html lang="en">',
  '<head>',
  canonical,
  ogType,
  '</head>',
  '<body>',
  '<main>',
  ...kept,
  '</main>',
  '</body>',
  '</html>',
  '',
].join('\n');

writeFileSync(output, fixture.replace(/\r\n?/g, '\n'));
console.log(`${output}: ${fixture.length} bytes (from ${html.length})`);
