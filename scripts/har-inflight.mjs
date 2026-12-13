#!/usr/bin/env node
// Counts the product-page requests the userscript started in a HAR export, and the most
// that were in flight at once (ACCEPTANCE G11, G12; PLAN §5 M4).
//
//   node scripts/har-inflight.mjs <file.har>   →   requests=N max_inflight=M
//
// A request counts only if all of these hold:
// - it goes to the host of the HAR's first document (the first entry whose _resourceType
//   is "document", or the first entry if none says)
// - its path is exactly /products/<handle>: no extension, nothing after the handle
// - it has no Sec-Purpose header and no "Purpose: prefetch" header
// - its _resourceType, when present, is "fetch"
// This leaves out images, .js/.json requests, other hosts and the site's own prefetches.
// HAR exports can contain cookies: keep them out of the repo (.gitignore).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PRODUCT_PATH = /^\/products\/[a-z0-9][a-z0-9-]*$/i;

const hostOf = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
};

function isPrefetch(headers = []) {
  return headers.some(({ name, value }) => {
    const n = String(name).toLowerCase();
    return n === 'sec-purpose' || (n === 'purpose' && /prefetch/i.test(String(value)));
  });
}

export function counted(har) {
  const entries = har?.log?.entries ?? [];
  const first = entries.find((e) => e._resourceType === 'document') ?? entries[0];
  const host = first && hostOf(first.request.url);
  if (!host) return [];
  return entries.filter((e) => {
    let url;
    try {
      url = new URL(e.request.url);
    } catch {
      return false;
    }
    return url.host === host &&
      PRODUCT_PATH.test(url.pathname) &&
      !isPrefetch(e.request.headers) &&
      (e._resourceType === undefined || e._resourceType === 'fetch');
  });
}

// Peak overlap of [start, start + time). A request ending exactly when another starts
// does not overlap it.
export function inflight(har) {
  const events = [];
  for (const e of counted(har)) {
    const start = Date.parse(e.startedDateTime);
    const time = Math.max(0, Number(e.time) || 0);
    events.push([start, 1], [start + time, -1]);
  }
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let now = 0;
  let max = 0;
  for (const [, delta] of events) {
    now += delta;
    max = Math.max(max, now);
  }
  return { requests: events.length / 2, maxInflight: max };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: node scripts/har-inflight.mjs <file.har>');
    process.exit(2);
  }
  const { requests, maxInflight } = inflight(JSON.parse(readFileSync(file, 'utf8')));
  console.log(`requests=${requests} max_inflight=${maxInflight}`);
}
