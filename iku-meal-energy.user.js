// ==UserScript==
// @name         IKU Meal Energy
// @namespace    iku-meal-energy
// @version      0.0.0
// @description  Adds per-serving kJ and serving size to eatiku.com.au product cards.
// @license      MIT
// @match        https://eatiku.com.au/*
// @match        https://www.eatiku.com.au/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// @noframes
// ==/UserScript==

'use strict';

// Layout: docs/PLAN.md §2. Only `main` touches globals (document, location,
// fetch, DOMParser, setTimeout, GM_*). Every other section gets what it needs
// as arguments, so Node can test it with fakes and linkedom.

// ---------------------------------------------------------------------------
// panel: find and parse the Nutrition Panel on a product page (M1, ADR 0001)
// ---------------------------------------------------------------------------
const panel = {};

// ---------------------------------------------------------------------------
// correct: detect and correct Panel Errors (M2, ADR 0004)
// ---------------------------------------------------------------------------
const correct = {};

// ---------------------------------------------------------------------------
// format: Energy Pill lines and tooltip text (M3, ADR 0002)
// ---------------------------------------------------------------------------
const format = {};

// ---------------------------------------------------------------------------
// cache: one entry per product handle, 7 days, CACHE_VERSION (M4, ADR 0001)
// ---------------------------------------------------------------------------
const cache = {};

// ---------------------------------------------------------------------------
// loader: product-page request queue, dedupe, 429 retry, identity check (M4)
// ---------------------------------------------------------------------------
const loader = {};

// ---------------------------------------------------------------------------
// cards: find Cards, add the Energy Pill, move Site Badges (M5-M7, ADR 0003)
// ---------------------------------------------------------------------------
const cards = {};

// ---------------------------------------------------------------------------
// main: wire the sections to browser globals (M5)
// ---------------------------------------------------------------------------
function main() {}

// ---------------------------------------------------------------------------
// Export guard (PLAN §2): start only inside a userscript manager; Node gets
// the sections. Keep this last.
// ---------------------------------------------------------------------------
if (typeof GM_info !== 'undefined') main();
else if (typeof module === 'object' && module.exports) module.exports = { panel, correct, format, cache, loader, cards };
