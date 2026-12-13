// M4: scripts/har-inflight.mjs on a hand-made HAR (host example.test). Rows: G11, G12 (tool).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { counted, inflight } from '../scripts/har-inflight.mjs';

const HAR_FILE = fileURLToPath(new URL('fixtures/har/inflight.har', import.meta.url));
const har = JSON.parse(readFileSync(HAR_FILE, 'utf8'));

test('counts only same-host /products/<handle> fetches that are not prefetches', () => {
  const paths = counted(har).map((e) => e.request.url);
  assert.deepEqual(paths, ['a', 'b', 'c', 'd', 'e'].map((h) => `https://example.test/products/${h}`));
});

test('known overlap: 5 requests, at most 3 in flight', () => {
  assert.deepEqual(inflight(har), { requests: 5, maxInflight: 3 });
});

test('the uncounted requests would raise the peak if they were counted', () => {
  // Sanity check on the fixture: every uncounted entry overlaps a, b and c.
  const all = { log: { entries: har.log.entries.map((e) => ({ ...e, _resourceType: 'fetch', request: { ...e.request, headers: [], url: 'https://example.test/products/q' } })) } };
  assert.ok(inflight(all).maxInflight >= 4);
});

test('a request ending exactly when another starts does not overlap it', () => {
  const entry = (h, start, time) => ({
    startedDateTime: new Date(Date.UTC(2026, 11, 13) + start).toISOString(), time,
    request: { url: `https://example.test/products/${h}`, headers: [] }, _resourceType: 'fetch',
  });
  assert.deepEqual(inflight({ log: { entries: [entry('a', 0, 100), entry('b', 100, 100)] } }), { requests: 2, maxInflight: 1 });
});

test('an empty HAR counts nothing', () => {
  assert.deepEqual(inflight({ log: { entries: [] } }), { requests: 0, maxInflight: 0 });
});

test('the CLI prints requests=N max_inflight=M', () => {
  const script = fileURLToPath(new URL('../scripts/har-inflight.mjs', import.meta.url));
  assert.equal(execFileSync(process.execPath, [script, HAR_FILE], { encoding: 'utf8' }), 'requests=5 max_inflight=3\n');
});
