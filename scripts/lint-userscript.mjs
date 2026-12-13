// scripts/lint-userscript.mjs: repo rules that tests can't express.
// Rules: docs/PLAN.md §2 (header) and §5 M0; ACCEPTANCE F1, F3, F4, F5, F6, B4.
// Stops at the first broken rule and exits 1.
//
//   node scripts/lint-userscript.mjs            lint the repo
//   import { lint } from './lint-userscript.mjs'  lint({ root, script }) -> { ok, rule?, message? }
//
// `script` is relative to `root`, so tests can lint a temporary copy (M1 test/lint.test.mjs).

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = 'iku-meal-energy.user.js';

const ALLOWED_HOSTS = new Set(['eatiku.com.au', 'www.eatiku.com.au']);
const REQUIRED_MATCHES = ['https://eatiku.com.au/*', 'https://www.eatiku.com.au/*'];
const REQUIRED_GRANTS = ['GM_getValue', 'GM_setValue', 'GM_deleteValue', 'GM_listValues', 'GM_registerMenuCommand'];
const FORBIDDEN_KEYS = ['require', 'connect', 'updateURL', 'downloadURL'];
const FORBIDDEN_APIS = /\b(GM_xmlhttpRequest|GM\.xmlHttpRequest|XMLHttpRequest|sendBeacon|WebSocket)\b/;

// B4: Pack Energy uses Servings per Pack as printed, never a count from the title (ADR 0002).
const TITLE_COUNT_PATTERNS = [
  /\(\s*\d+\s*-?\s*pack\s*\)/i, // (6 Pack)
  /\bmulti[\s-]*pack\b/i, // Multi Pack
  /\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)[\s-]+pack\b/i, // Three Pack
  /\\d[+*?]?[\s\\s*)]{0,8}pack\b/i, // a regex such as /(\d+) Pack/
];

// F5: whole numbers the script may contain even though a fixture panel prints them next to "kJ".
// Add a constant here only with a comment saying what it is.
const ALLOWED_NUMBERS = new Set([]);

const FIXTURE_PRODUCTS = join('test', 'fixtures', 'products');

const RULES = [
  ['header', ruleHeader],
  ['version', ruleVersion],
  ['F4 urls', ruleUrls],
  ['F4 network apis', ruleNetworkApis],
  ['B4 title counts', ruleTitleCounts],
  ['F3 tests offline', ruleTestsOffline],
  ['F1 package scripts', rulePackageScripts],
  ['F6 licence', ruleLicense],
  ['F5 fixture values', ruleFixtureValues],
];

export function lint({ root = REPO_ROOT, script = SCRIPT } = {}) {
  const scriptPath = join(root, script);
  if (!existsSync(scriptPath)) return { ok: false, rule: 'file', message: `${script} not found` };
  const ctx = { root, script, text: readFileSync(scriptPath, 'utf8') };
  for (const [rule, check] of RULES) {
    const message = check(ctx);
    if (message) return { ok: false, rule, message };
  }
  return { ok: true, rules: RULES.length };
}

// --- header (PLAN §2) -------------------------------------------------------

export function parseHeader(text) {
  const lines = text.split('\n');
  if (lines[0].trim() !== '// ==UserScript==') return null;
  const end = lines.findIndex((l) => l.trim() === '// ==/UserScript==');
  if (end < 0) return null;
  const entries = [];
  for (const line of lines.slice(1, end)) {
    const m = /^\/\/\s*@(\S+)(?:\s+(.*?))?\s*$/.exec(line);
    if (m) entries.push({ key: m[1], value: m[2] ?? '' });
  }
  return entries;
}

function ruleHeader({ text, script }) {
  const header = parseHeader(text);
  if (!header) return `${script} must start with a // ==UserScript== ... // ==/UserScript== block`;
  const values = (key) => header.filter((e) => e.key.toLowerCase() === key.toLowerCase()).map((e) => e.value);
  const one = (key) => {
    const v = values(key);
    return v.length === 1 ? v[0] : undefined;
  };

  for (const key of FORBIDDEN_KEYS) if (values(key).length) return `header must not have @${key}`;
  for (const key of ['name', 'namespace', 'description']) if (!one(key)) return `header needs exactly one non-empty @${key}`;
  if (one('license') !== 'MIT') return 'header needs @license MIT';
  if (one('run-at') !== 'document-idle') return 'header needs @run-at document-idle';
  if (values('noframes').length !== 1) return 'header needs @noframes';
  if (values('include').length || values('exclude-match').length) return 'use @match only, no @include or @exclude-match';

  const matches = values('match');
  if (!sameSet(matches, REQUIRED_MATCHES)) return `@match must be exactly: ${REQUIRED_MATCHES.join(', ')} (got: ${matches.join(', ') || 'none'})`;
  const grants = values('grant').flatMap((v) => v.split(/\s+/)).filter(Boolean);
  if (!sameSet(grants, REQUIRED_GRANTS)) return `@grant must be exactly: ${REQUIRED_GRANTS.join(', ')} (got: ${grants.join(', ') || 'none'})`;
  return null;
}

function ruleVersion({ text, root }) {
  const version = parseHeader(text).filter((e) => e.key === 'version').map((e) => e.value);
  if (version.length !== 1 || !/^\d+\.\d+\.\d+$/.test(version[0])) return 'header needs one @version in X.Y.Z form';
  const pkg = readJson(join(root, 'package.json'));
  if (!pkg) return 'package.json not found or not valid JSON';
  if (pkg.version !== version[0]) return `@version ${version[0]} must equal package.json version ${pkg.version}`;
  return null;
}

// --- F4: only eatiku.com.au, no other way to send data ------------------------

function ruleUrls({ text }) {
  for (const [url] of text.matchAll(/\b[a-z][a-z0-9+.-]*:\/\/[^\s'"`<>)\]]*/gi)) {
    let host;
    try {
      host = new URL(url).hostname;
    } catch {
      return `unparseable URL: ${url}`;
    }
    if (!ALLOWED_HOSTS.has(host)) return `URL outside eatiku.com.au: ${url}`;
  }
  const relative = /['"`]\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/i.exec(text);
  if (relative && !ALLOWED_HOSTS.has(relative[1].toLowerCase())) return `protocol-relative URL outside eatiku.com.au: //${relative[1]}`;
  return null;
}

function ruleNetworkApis({ text }) {
  const m = FORBIDDEN_APIS.exec(text);
  return m ? `forbidden network API: ${m[1]}` : null;
}

// --- B4 -------------------------------------------------------------------------

function ruleTitleCounts({ text }) {
  for (const pattern of TITLE_COUNT_PATTERNS) {
    const m = pattern.exec(text);
    if (m) return `title-count pattern in script: "${m[0]}" (Pack Energy uses Servings per Pack as printed, ADR 0002)`;
  }
  return null;
}

// --- F3: tests never touch the live site -------------------------------------

function ruleTestsOffline({ root }) {
  for (const file of walk(join(root, 'test'))) {
    if (!/\.test\.[cm]?js$/.test(file)) continue;
    const name = relative(root, file).split('\\').join('/');
    const lines = readFileSync(file, 'utf8').split('\n');
    for (const [i, line] of lines.entries()) {
      if (/https?:\/\/(?:www\.)?eatiku/i.test(line)) return `${name}:${i + 1}: live-site URL in a test; use https://example.test`;
      if (/(?<![\w$.])fetch\s*\(/.test(line) || /\b(?:globalThis|window|self|global)\s*(?:\.\s*fetch|\[\s*['"]fetch['"]\s*\])\s*\(/.test(line)) {
        return `${name}:${i + 1}: global fetch( call in a test; inject a fake fetch`;
      }
    }
  }
  return null;
}

// --- F1, F6 -----------------------------------------------------------------------

function rulePackageScripts({ root }) {
  const pkg = readJson(join(root, 'package.json'));
  if (!pkg) return 'package.json not found or not valid JSON';
  const scripts = Object.keys(pkg.scripts ?? {});
  if (!scripts.includes('test')) return 'package.json needs a "test" script';
  const extra = scripts.filter((s) => s !== 'test');
  return extra.length ? `package.json may have no script other than "test" (found: ${extra.join(', ')})` : null;
}

function ruleLicense({ root }) {
  const file = join(root, 'LICENSE');
  if (!existsSync(file)) return 'LICENSE not found';
  return readFileSync(file, 'utf8').startsWith('MIT License') ? null : 'LICENSE must start with "MIT License"';
}

// --- F5: no product handles or kJ figures from fixtures in the script ----------
// Every test/fixtures/products/*.html file. Handle = file name without extension.
// kJ figures are read from the text with tags replaced by spaces, because some panel
// layouts put the number and "kJ" in separate table cells.

function ruleFixtureValues({ root, text }) {
  const dir = join(root, FIXTURE_PRODUCTS);
  if (!existsSync(dir)) return null;
  for (const file of walk(dir)) {
    if (extname(file) !== '.html') continue;
    const handle = basename(file, '.html');
    if (new RegExp(`(?<![\\w-])${escapeRegExp(handle)}(?![\\w-])`).test(text)) return `fixture handle in script: ${handle}`;
    const fixtureText = readFileSync(file, 'utf8').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ');
    for (const [, figure] of fixtureText.matchAll(/(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d{3,})(?:\.\d+)?\s*kJ/gi)) {
      const plain = figure.replaceAll(',', '');
      if (ALLOWED_NUMBERS.has(Number(plain))) continue;
      const grouped = Number(plain).toLocaleString('en-AU');
      const token = new RegExp(`(?<![\\w.,])(?:${plain}|${escapeRegExp(grouped)})(?![\\w]|[.,]\\d)`);
      if (token.test(text)) return `fixture kJ figure in script: ${figure} (from ${basename(file)})`;
    }
  }
  return null;
}

// --- helpers --------------------------------------------------------------------

function sameSet(actual, expected) {
  return actual.length === expected.length && new Set(actual).size === actual.length && expected.every((v) => actual.includes(v));
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function* walk(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.isFile()) yield path;
  }
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// --- CLI --------------------------------------------------------------------------

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = lint();
  if (result.ok) {
    console.log(`lint: ${result.rules} rules passed`);
  } else {
    console.error(`lint failed [${result.rule}]: ${result.message}`);
    process.exit(1);
  }
}
