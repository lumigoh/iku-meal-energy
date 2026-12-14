# IKU Meal Energy: Plan

Terms in **bold** are defined in [GLOSSARY.md](GLOSSARY.md). Requirements are numbered in [ACCEPTANCE.md](ACCEPTANCE.md).

## 1. Summary

This plan builds a single plain-JavaScript userscript, `iku-meal-energy.user.js`. On eatiku.com.au it puts an **Energy Pill** on every **Card** of a **Readable Product**. The pill shows **Serving Energy** and **Serving Size**, plus the **Servings per Pack** when there is more than one, and its tooltip gives the **Pack Energy**. To make room, the script moves the **Site Badges** to the bottom-right of the card image and shortens their text. It reads each product page's **Nutrition Panel**, corrects known kinds of **Panel Error**, and caches results for 7 days.

In scope: the cards on every eatiku.com.au page, Violentmonkey and Tampermonkey, Firefox and Chromium-based browsers, desktop only. Out of scope: the brief's non-goals, which include Calories, sorting or filtering by energy, search results, mobile and an update URL.

Source of truth: [BRIEF.md](BRIEF.md). Decisions: [ADR 0001](adr/0001-read-nutrition-from-product-page-html.md)–[0005](adr/0005-parse-with-domparser-test-with-linkedom.md).

This is not a rewrite or a port, so there are no characterization tests or parity milestones.

## 2. Architecture

The whole script is one file with labelled sections. Each section is a small set of functions with one job. Only `main` touches globals (`document`, `location`, `fetch`, `DOMParser`, `setTimeout`, `GM_*`). Every other function receives what it needs as an argument: the document or element, a storage adapter, a fetch function, the origin, an HTML parser, a clock or a sleep function. That way Node can test it with fakes and linkedom ([ADR 0005](adr/0005-parse-with-domparser-test-with-linkedom.md)).

```
                          iku-meal-energy.user.js
 ┌───────────────────────────────────────────────────────────────────────┐
 │ main (only when GM_info exists)                                       │
 │   location.origin, fetch, DOMParser, setTimeout, GM storage,          │
 │   MutationObserver, GM_registerMenuCommand                            │
 │        │                    │                          │              │
 │        ▼                    ▼                          ▼              │
 │   cards ◄──────────── loader ───────────► cache        menu           │
 │   find, pill,       (queue ≤4, dedupe,   (7 days,    "Clear kJ cache" │
 │   badges            429 retry, page      version)                     │
 │                     identity check)                                   │
 │        ▲                    │                                         │
 │        │                    ▼                                         │
 │     format ◄──── correct ◄──── panel                                  │
 │   (pill text,   (Panel       (find + parse                            │
 │    tooltip)      Errors)      Nutrition Panel)                        │
 │                                                                       │
 │ export guard: module.exports = {panel, correct, format, cache,        │
 │               loader, cards} only when GM_info is absent (Node)       │
 └───────────────────────────────────────────────────────────────────────┘
```

| Section | Job | Input → output | ADR |
|---|---|---|---|
| `panel` | Find the element under "Nutrition information" and parse its `textContent`. A page with no such heading whose `<main>` text still contains a kJ figure is `unreadable`, not `none`, so a renamed heading shows `? kJ` instead of silently hiding every pill (ADR 0001). A layout matches only if it accounts for every kJ figure in the panel text. Results outside the sanity bounds below are `unreadable`. | `Document` → `{kind: 'none'}` (no panel, or no figures) / `{kind: 'unreadable'}` / `{kind: 'ok', servingKj, per100Kj, servingSize, unit, sizePrinted, servings, servingCal?}` | 0001, 0005 |
| `correct` | Detect and correct **Panel Errors** with the formulas below. | parsed panel → `{servingKj, servingSize, unit, servings, correction?: {field: 'kJ' \| 'size', printed}}` | 0004 |
| `format` | Build the pill lines and tooltip text. Does all rounding and number formatting. | corrected figures → `{line1, line2?, tooltip}`; also the loading and `? kJ` states | 0002 |
| `cache` | Store one entry per product handle. Expire entries after 7 days, and ignore entries with another `CACHE_VERSION`. | storage adapter + clock | 0001 |
| `loader` | Queue product-page requests: at most 4 in flight, only on a cache miss, one request per handle at a time. Check the response is the product's own page, retry once on 429, parse, and cache. | `createLoader({fetch, origin, parseHtml, cache, sleep, limit: 4})`; `load(handle)` → result | 0001, 0005 |
| `cards` | Find `div.byp-card.product-card` cards, add or update the pill, and move and rename the **Site Badge**. `onMutations(records)` is the observer handler, including the ignore rule. Every write is skipped when the DOM already has that value, so processing a card a second time makes zero DOM mutations. | `Element` → DOM changes | 0002, 0003 |
| `main` | Wire it up: build the loader from browser globals, process existing cards, watch for new or re-rendered ones, register the menu command. | globals | — |

**Export guard.** The file ends with `if (typeof GM_info !== 'undefined') main(); else if (typeof module === 'object' && module.exports) module.exports = {…};`. The script therefore starts only inside a userscript manager, even if a page happens to define `module`, and Node only ever gets the exports.

**Data flow.** `main` finds the cards. `cards` reads each card's `a.byp-card__image-link[data-handle]` and shows `… kJ` on a new or cloned card or when its handle changes, then calls `loader.load(handle)`. A second pass for the same handle leaves the existing result in place.
- If the handle is cached, the loader returns the cached result.
- If this loader has already seen a load failure for the handle, it returns that failure.
- If a request for the handle is already in flight, it returns that same promise. Two cards for one product, or the observer re-running, make one request.
- Otherwise it queues `fetch(new URL('/products/' + handle, origin))`, calls `parseHtml(text)`, then runs `panel` and `correct`, and caches the result.

`cards` then renders the result through `format`, or removes the pill for `kind: 'none'`. `main` passes in `origin = location.origin`, `parseHtml = html => new DOMParser().parseFromString(html, 'text/html')` and `sleep = ms => new Promise(r => setTimeout(r, ms))`.

**Is it really the product page?** A 2xx response counts only if both of these hold:
- `response.url`'s path is `/products/<handle>`.
- The parsed document identifies itself as that product. M1 picks the marker from the fixtures (`link[rel=canonical]` ending in `/products/<handle>`, or `meta[property="og:type"][content="product"]`) and records it in `test/fixtures/README.md`.

Anything else (a bot challenge, a password page, a redirect) is a load failure with the reason "Not a product page". It is never cached as `none`.

**Rate limiting.** On a 429 the loader waits `Retry-After` seconds, capped at 10 s (2 s if the header is missing or unreadable), then tries once more. A second 429 is a load failure: "Site is rate-limiting (429)".

**What gets cached.** `ok`, `none` and `unreadable` results from a real product page are cached. Load failures (network errors, non-2xx, not a product page, repeated 429) stay in memory for the page and show `? kJ` with the reason. They never enter GM storage. Clearing GM storage leaves them in memory until the next visit, when the loader tries again. Each entry carries `CACHE_VERSION`. Changing the parser or the correction rules bumps it, so an updated script reads every panel again.

**Storage.** There is one GM value per product, `kj:<handle>` → `{v, at, result}`. "Clear kJ cache" deletes every `kj:` key it finds with `GM_listValues`. Per-key storage keeps two open tabs from overwriting each other's results.

**Keeping up with the page.** `main` attaches a `MutationObserver` on `document.body` to `cards.onMutations(records)`, which runs `cards.process` on any card that is added or changed. The handler and its ignore rule live in `cards`, which is exported, so tests call `cards.onMutations` directly; `main` only creates and attaches the observer. Tabs, filters and sort can re-render cards or show hidden ones, and the site's own scripts may put badges back. (Checked live in M6: on the BYOP page and the home page, tabs, filters and sort hide or move the same card elements, and `/collections/all` pages with plain links. The observer is the safety net for cards the site does add or rebuild.) It observes `childList`, `characterData` and changes to the `data-handle` attribute in the subtree (`cards.OBSERVE`). The attribute filter excludes unrelated wishlist changes. `characterData` catches a moved **Site Badge** whose text node is edited in place (M7 review); `childList` alone only sees text replaced through `textContent`. Three things stop the observer looping:
1. `cards.process` writes nothing when the card is already right (compare before every write, move only what isn't in place).
2. Mutations inside the pill (`.ikue-pill`), attribute changes on the `ikue-bottom` row itself, and records that only add our own pill, badges container or `ikue-bottom` row are ignored.
3. `… kJ` shows if the last result on this card was for a different handle or the card has no recorded result yet. Rendering the same loading pill twice makes no additional writes. A card whose result is `none` has no pill; without this, every pass would insert `… kJ` and remove it again, and the removal would set the observer off once more. Changes to the moved **Site Badge** and **Diet Label** are *not* ignored: if the site rewrites the badge in place, the next pass renames it again (P9). Rule 1 keeps that pass from looping.

The renamed **Site Badge** is a site element. Only the text node that reads "Best Seller" or "Air Fryer" is rewritten, so a second pass leaves it alone, and anything else in the badge (an icon, say) stays.

**Card layout** ([ADR 0003](adr/0003-move-and-shorten-site-badges.md), refined here):
- **Pill.** It goes into the site's own top-left `.byp-card__badges` container. It uses the site's `byp-badge` class, so it picks up the site's label style, plus an `ikue-pill` modifier for the two-line form. The tooltip is the native `title` attribute. If a card has no `.byp-card__badges` container (for example, it has no Site Badge), the script creates one in the same place, with the site's class plus `ikue-badges`. A `max-width` leaves room for the heart at top-right; if a line doesn't fit, it wraps inside the pill rather than running under the heart.
- **Which badge moves.** `moveBadge` only ever selects `.byp-badge:not(.ikue-pill)`, so the pill is never treated as a **Site Badge**.
- **Bottom row.** The **Site Badge** moves into a new `div.ikue-bottom` row at the bottom of `.byp-card__media`, together with the `span.byp-card__diet` **Diet Label**. Its text is renamed: "Best Seller" → "Top", "Air Fryer" → "Air-fry". The row sits where the site put the Diet Label (11 px from the left and right, 16 px from the bottom; 8 px and 12 px below 768 px), so a Diet Label looks where it did. A card with no Site Badge gets no row, and its Diet Label stays where the site put it. If a card loses its Site Badge later, its Diet Label goes back just before the row (where it was), and the row is removed once it is empty. Anything the site adds to the row is left there, even then; only the Diet Label and badges are put back in order.
- **When the labels don't fit.** `ikue-bottom` is a flex row with `flex-wrap: wrap-reverse; justify-content: space-between`, with the **Diet Label** first. When the two labels fit, they sit bottom-left and bottom-right, tops aligned. When they don't fit (narrow card, zoom, large fonts), the badge wraps onto a line above the Diet Label, at the left. Plain CSS handles this, with no measuring in JavaScript. The gap is 4 px (the site's badge gap is 8 px): measured live in M7, the widest pair, "Protein Rich" + "Air-fry", is 118 + 66 px, so it fits side by side from a 211 px card. With 8 px it stacked on the 214 px cards of a 768 px window. A card with no Diet Label gets `ikue-bottom--solo` (`justify-content: flex-end`), so its badge stays bottom-right.
- **Untouched.** The script doesn't touch the heart (top-right), the image link, "Add to cart" or the quantity buttons.

**Header** (checked by `scripts/lint-userscript.mjs`):
- `@match https://eatiku.com.au/*` and `https://www.eatiku.com.au/*`
- `@grant GM_getValue GM_setValue GM_deleteValue GM_listValues GM_registerMenuCommand`
- `@run-at document-idle`, `@noframes`, `@license MIT`, `@version`
- No `@require`, `@connect`, `@updateURL`, `@downloadURL` or `GM_xmlhttpRequest`.

### Panel rules (ADR 0004, with the formulas this plan pins down)

- **Calculated kJ:** `calcKj = per100Kj × servingSize / 100`.
- **Panel Error:** `|servingKj − calcKj| > 0.10 × calcKj`. If `per100Kj` or `servingSize` is 0, there is no check.
- **Calories agree with figure X:** `|servingCal × 4.184 − X| ≤ 0.10 × X`.
- **Outcomes:**
  - agree with `calcKj` only → `servingKj = calcKj`, correction `{field: 'kJ'}`
  - agree with `servingKj` only, or no Calories, or agree with both or neither → keep `servingKj`, `servingSize = servingKj / per100Kj × 100`, correction `{field: 'size'}`
- **Sanity bounds** (outside them → `unreadable`): `0 ≤ servingKj ≤ 10,000`; `0 ≤ per100Kj ≤ 4,000` (pure fat is ~3,700); `0 < servingSize ≤ 2,000` (so a panel with no **Serving Size** is `unreadable`: every known panel has one, and `? kJ` is the visible signal if one ever doesn't); `0 < servings ≤ 100`.

## 3. Stack

| Choice | Why | ADR / source |
|---|---|---|
| One plain JavaScript `.user.js` file, no build step | Brief constraint | Brief |
| Runs in Violentmonkey and Tampermonkey, on Firefox and Chromium | Brief constraint | Brief |
| `fetch` of same-origin product pages, `DOMParser` (both passed in by `main`) | The nutrition figures are only in the product-page HTML; the browser can parse it natively. | 0001, 0005 |
| `GM_getValue` / `GM_setValue` / `GM_deleteValue` / `GM_listValues` | Results cached in the userscript manager's storage | Brief, 0001 |
| `GM_registerMenuCommand` | "Clear kJ cache" | Brief |
| `MutationObserver` | Tabs, filters and sort re-render cards | Brief (Done looks like) |
| `Intl.NumberFormat('en-AU')` | Thousands separators that don't depend on the browser's language | Brief (`2,410`) |
| Node active LTS with `node:test` and `node:assert` | Tests use Node's built-in runner | Brief |
| linkedom (devDependency only) | A DOM for Node tests | 0005 |
| GitHub Actions | CI for the repo `iku-meal-energy` | Brief |
| MIT licence | Brief | Brief |

## 4. UI

This section includes [mockup.md](mockup.md), with three refinements:
1. The badge stacks above the Diet Label using a CSS `wrap-reverse` flex row instead of measured widths (ADR 0003 says *what*, this says *how*).
2. Two tooltip variants the mockup doesn't show: a single-serving product, and a corrected serving size. Their wording follows the brief's kJ example.
3. The pill's `max-width` keeps it clear of the heart.

The card layout itself is unchanged from the mockup.

### Single serving

```
┌──────────────────────────────┐
│ (2,410 kJ · 400 g)        ♡  │
│                              │
│          [ photo ]           │
│                              │
│ (Protein Rich)        (Top)  │
└──────────────────────────────┘
  Rich Mushroom & Super Spinach Fettuccine

Tooltip:
  Per serving: 2,410 kJ · 400 g
```

### More than one serving

```
┌──────────────────────────────┐
│ ╭─────────────────────────╮  │
│ │ 2,080 kJ · 250 g        │♡ │
│ │ per serving · 2 servings│  │
│ ╰─────────────────────────╯  │
│          [ photo ]           │
│                       (New)  │
└──────────────────────────────┘
  Calming Chickpea Korma – To Share

Tooltip:
  Per serving: 2,080 kJ · 250 g
  Whole pack: 2 servings = 4,160 kJ · 500 g
```

### Corrected Panel Error (tooltip)

The kJ was wrong (Maple Kick):

```
  Per serving: 852 kJ · 40 g
  Whole pack: 3 servings = 2,556 kJ · 120 g
  Corrected: panel says 2,852 kJ per serving
```

The serving size was wrong (IKU Protein Mix Snacks, then Immunity Shot (Three Pack)):

```
  Per serving: 892 kJ · 40 g
  Whole pack: 3 servings = 2,676 kJ · 120 g
  Corrected: panel says 360 g per serving

  Per serving: 97 kJ · 50 mL
  Corrected: panel says 300 mL per serving
```

(Whole-pack figures above assume the servings counts in the brief. Tests take them from the fixtures.)

### Badges don't fit side by side (fallback)

```
┌────────────────────┐
│ (2,410 kJ · 400 g) │
│      [ photo ]     │
│ (Air-fry)          │
│ (Protein Rich)     │
└────────────────────┘
```

### States

| Situation | Pill |
|---|---|
| Loading | `… kJ` |
| Product page failed to load | `? kJ`, reason in tooltip |
| Panel has kJ figures the script can't read | `? kJ`, "Couldn't read the nutrition panel" |
| No panel, or a panel with no figures | no pill |

### Number rules (from the brief and ADRs 0002 and 0004)

- All numbers use `Intl.NumberFormat('en-AU')` grouping, so kJ shows as `2,410` and a pack size as `1,000 mL` (Bonsoy: 5 × 200 mL).
- kJ is always a whole number.
- A printed **Serving Size** keeps its printed digits, decimals included (`62.5 g`). A size with no unit is grams. A worked-out size is rounded to a whole g/mL.
- **Pack Energy** and pack weight are multiplied from unrounded figures, then rounded to whole numbers.
- A fractional **Servings per Pack** prints as given (`12.5 servings`).
- Line 2 and the tooltip's "Whole pack" line appear only when **Servings per Pack** > 1.
- The "Corrected" line is the last tooltip line, and only appears after a correction.

## 5. Milestones

Each milestone is one Issue and one PR. `scripts/check` must pass locally and in CI at the end of every milestone. "Manual (live)" checks run in a desktop browser on the live site, with the script installed in a userscript manager. Tests never touch the live site.

### M0: Scaffold, `scripts/check`, CI

- **Goal:** the repo builds, lints and tests on every CI runner before any real code is written.
- **Scope:**
  - `iku-meal-energy.user.js`: the full header, empty labelled sections, the export guard (§2), and an empty `main`.
  - `package.json` (private, `devDependencies: {linkedom}`, `"test": "node --test"`) and `package-lock.json`.
  - `scripts/check` (bash) runs `node --check iku-meal-energy.user.js`, then `node scripts/lint-userscript.mjs`, then `node --test`.
  - `scripts/lint-userscript.mjs`, failing on the first broken rule:
    - the header rules in §2, and that `@version` equals `package.json`'s `version`
    - the script has no URL other than eatiku.com.au, and no `GM_xmlhttpRequest`, `XMLHttpRequest`, `sendBeacon` or `WebSocket` (ACCEPTANCE F4)
    - no title-count pattern such as `(6 Pack)`, `Multi Pack` or `Three Pack` (B4)
    - in `test/**/*.test.mjs` only: no bare global `fetch(` call and no `https://eatiku` (F3). Fixtures and their README may name eatiku URLs. Tests use the origin `https://example.test`.
    - `package.json` has no script other than `test` (F1)
    - `LICENSE` exists and starts with "MIT License" (F6)
    - the fixture rule (F5) is written here but has nothing to check until M1 adds fixtures
  - `test/userscript.test.mjs`:
    - `require` in Node returns the section objects and calls no `GM_*`.
    - Running the file in `node:vm` with a stub `GM_info`, stub `GM_*` functions, a stub `document` and a defined `module` throws nothing and leaves `module.exports` untouched. From M5 on, the context also gets stubs for every other global `main` reads (`location`, `fetch`, `DOMParser`, `setTimeout`, `MutationObserver`), listed in one place in the test, and the test also asserts that the stub `GM_registerMenuCommand` was called, which proves `main` ran.
  - `.github/workflows/ci.yml`: on push and PR, a matrix of `ubuntu-latest`, `windows-latest`, `macos-latest` × Node active LTS and maintenance LTS. Each job runs `npm ci` then `bash scripts/check`.
  - `.gitattributes` with `* text=auto eol=lf`, so Windows runners check out `scripts/check` and the script with LF line endings.
  - `LICENSE` (MIT), and a `README.md` with install steps (open or paste the local `.user.js`).
  - Confirm linkedom's `MutationObserver` reports `childList`, `attributes` and `characterData` changes. M6 and M7 rely on it; if it doesn't, M0 adds a small write-counting test helper instead and notes it in the README.
- **Out of scope:** any parsing or DOM behaviour.
- **Pass/fail:**
  - `bash scripts/check` exits 0 locally.
  - CI is green in all 6 matrix jobs.
  - Breaking a header rule (for example adding `@updateURL`) makes `scripts/check` exit non-zero. Verify once, then revert.
  - The script installs in Violentmonkey on Firefox and the eatiku.com.au console shows no errors.
- **Closes:** F1, F3 (lint part), F4 (lint part), F6, F7, P1.

### M1: Read the Nutrition Panel

- **Goal:** `panel.read(doc)` returns the right figures for every known layout, and `unreadable` rather than a wrong number for anything it can't account for.
- **Scope:**
  - Save the raw HTML the server returns: `curl -sL https://eatiku.com.au/products/<handle>`, or `await (await fetch('/products/<handle>')).text()` in the console. Never use a browser "Save page as" or an `outerHTML` copy: those include markup the site's JavaScript adds, which `fetch` never sees. Store it in `test/fixtures/products/`, trimmed to `<main>` plus the `<head>` elements used for the product-identity check. Record each file's URL, capture date and handle in `test/fixtures/README.md`. One manual capture.
  - Fixtures needed:
    - Fettuccine (layout 1, size without a unit)
    - one layout-2 product
    - Bonsoy (layout 3, 5 servings)
    - one layout-4 juice
    - one pickled jar (12.5 servings)
    - Calming Chickpea Korma – To Share
    - Cacao Cocoa Sago Cup (6 Pack), whose panel describes one cup
    - Maple Kick, IKU Protein Mix Snacks, Immunity Shot (Three Pack)
    - a merch item (no panel)
    - the gift card and one curated set (no figures)
    - Multi Pack Mix Juice (heading, no figures)
    - five synthetic files, each marked synthetic in the README:
      - "unrecognised layout": a real page with its panel text rearranged
      - "partial match": a layout-1 panel with an extra kJ figure
      - "out of bounds": a layout-1 panel with 99,999 kJ
      - "renamed heading": a real page with "Nutrition information" changed to another heading
      - "no size": a layout-2 panel with its serving size removed
  - Pick the product-identity marker (§2) from what all real fixtures share, and record it in the README.
  - Turn on the F5 lint rule. It fails if any fixture handle, or any whole number of 3 or more digits printed next to "kJ" in a fixture panel, appears as a whole-number token in the script. Constants the script needs go in an explicit allowlist inside the lint file.
  - `test/panel.test.mjs` uses linkedom on each fixture. `test/lint.test.mjs` runs the lint against temporary copies of the script.
- **Out of scope:** Panel Error correction, formatting.
- **Pass/fail:**
  - `node --test test/panel.test.mjs` passes with at least one named assertion per fixture:
    - Fettuccine → `servingKj 2410, servingSize 400, unit 'g', servings 1, servingCal 577`
    - Korma → `servings 2, servingSize 250`
    - Sago Cup → `servings 1`
    - pickled jar → `servings 12.5`
    - Bonsoy → `unit 'mL', servings 5`, no Calories
    - merch, gift card, curated set and Multi Pack Mix Juice → `kind 'none'`
    - all five synthetic files → `kind 'unreadable'`
  - `node --test test/lint.test.mjs` passes:
    - a copy with `2410` planted → lint fails
    - a copy with a fixture handle planted → lint fails
    - the real script → lint passes
- **Closes:** A2 (parser part), A3, A4 (parser part), B4 (Sago Cup fixture), F3, F5, P2, P8, G5 (layouts, fractional, no panel, no figures, unrecognised).

### M2: Correct Panel Errors

- **Goal:** `correct()` applies ADR 0004 with the formulas in §2.
- **Scope:** the mismatch test, the Calories-agreement test, the outcomes and the `correction` record.
- **Out of scope:** text formatting.
- **Pass/fail:** `node --test test/correct.test.mjs` passes:
  - Maple Kick fixture → `servingKj 852, servingSize 40`, correction `{field: 'kJ', printed: 2852}`
  - Protein Mix → `892, 40 g`, correction `{field: 'size', printed: 360}`
  - Immunity Shot → `97, 50 mL`, correction `{field: 'size', printed: 300}`
  - Fettuccine → unchanged, no correction
  - synthetic cases:
    - a 9% mismatch → no correction
    - an 11% mismatch → correction
    - Calories agree with both figures → size worked out
    - Calories agree with neither figure → size worked out
    - `per100Kj` 0 → no check
- **Closes:** C1, C2, C3, G5 (Panel Error part).

### M3: Format the pill and tooltip

- **Goal:** `format()` produces the exact strings in §4.
- **Scope:** line 1, line 2, all tooltip variants, the "Corrected" lines, the loading and `? kJ` states, and the number rules in §4. `test/pipeline.test.mjs` runs fixtures through `panel` → `correct` → `format`.
- **Out of scope:** the DOM.
- **Pass/fail:** `node --test test/format.test.mjs test/pipeline.test.mjs` asserts exact strings:
  - Fettuccine → `2,410 kJ · 400 g`, no line 2, tooltip exactly `Per serving: 2,410 kJ · 400 g`
  - Korma → `2,080 kJ · 250 g` / `per serving · 2 servings` / tooltip `Per serving: 2,080 kJ · 250 g` + `Whole pack: 2 servings = 4,160 kJ · 500 g`
  - Bonsoy → whole pack `… · 1,000 mL`
  - pickled jar → `per serving · 12.5 servings`
  - Sago Cup (6 Pack) → no line 2 and no "Whole pack" line, whatever its title says
  - Maple Kick → last tooltip line `Corrected: panel says 2,852 kJ per serving`
  - Protein Mix → `Corrected: panel says 360 g per serving`
  - Immunity Shot → `Corrected: panel says 300 mL per serving`
  - a synthetic decimal kJ → rounded after multiplying
  - a worked-out size → rounded to a whole g/mL
  - a synthetic printed size of 62.5 → `62.5 g` (printed sizes are never rounded)
  - `… kJ`; `? kJ` with `Couldn't read the nutrition panel`; `? kJ` with a load-failure reason
  - no output matches `/cal/i`
  - with `Intl.NumberFormat` and `Number.prototype.toLocaleString` wrapped to throw unless called with the locale `en-AU`, every case above still passes. This proves the separator is pinned, on every OS, without depending on the runner's locale.
- **Closes:** A4 (text), A5 (text), B1–B5, C4, G5 (unrecognised → `? kJ`).

### M4: Loader and cache

- **Goal:** product pages are fetched at most 4 at a time, once per handle, only on a cache miss, only accepted from the real product page, and cached for 7 days.
- **Scope:** `cache` (storage adapter, clock, `CACHE_VERSION`, `clearCache`) and `createLoader` (queue, in-flight dedupe, product-identity check, 429 retry). The menu command is M5.
  - `scripts/har-inflight.mjs <file.har>`, a dev tool for G11 and G12. It prints `requests=N max_inflight=M` for the product-page requests the script started in a HAR export. A request counts only if all of these hold:
    - it goes to the host of the HAR's first document
    - its path is exactly `/products/<handle>` (no extension, nothing after the handle, not under `/cdn/`)
    - it has no `Sec-Purpose` or `Purpose: prefetch` request header
    - its `_resourceType`, when present, is `fetch`

    This leaves out the site's own link prefetches.
- **Out of scope:** cards, menu registration.
- **Pass/fail:** `node --test test/loader.test.mjs test/cache.test.mjs` passes. The tests use a fake fetch whose promises are resolved by hand (with `url`, `status`, `headers`), linkedom as `parseHtml`, a `Map` storage, a fake clock and a fake `sleep` that records its argument.
  - Max in flight is 4 across 93 handles, never 5.
  - A cached handle makes 0 fetches.
  - `load('x')` twice while the first is in flight → 1 fetch, both calls resolve to the same result.
  - An entry is a hit at 7 d − 1 ms and a miss at 7 d + 1 ms.
  - A `CACHE_VERSION` mismatch is a miss.
  - `none` and `unreadable` from a real product page are cached.
  - A fetch rejection, a 500, and a 200 whose page fails the identity check are not cached.
  - The identity-failure reason is "Not a product page".
  - 429 handling:
    - 429 with `Retry-After: 3` → sleeps 3,000 ms, then retries once.
    - `Retry-After: 120` → sleeps 10,000 ms.
    - No header → sleeps 2,000 ms.
    - 429 twice → failure "Site is rate-limiting (429)", not cached, and no third fetch.
  - `clearCache` removes every `kj:` key and leaves other keys alone.
  - Every fetch URL equals `https://example.test/products/<handle>` for the injected origin.
  - `node --test test/har-inflight.test.mjs` passes on a hand-made HAR (host `example.test`). It has a known overlap of 3 counted requests, plus overlapping requests that must not be counted: `/cdn/shop/products/x.jpg`, `/products/x.js`, `https://other.test/products/x`, and a `/products/y` sent with `Sec-Purpose: prefetch`. The expected `requests` and `max_inflight` are written in the test.
- **Closes:** A5 (failure reasons), E1, E2, E3 (logic), F4 (code part), P3, P4, P5.

### M5: Pills on cards (page load)

- **Goal:** every card present at page load on BYOP gets the right pill, and the menu command works.
- **Scope:**
  - The pill part of `cards.process(card)`.
  - `main`: build the loader from browser globals, process the cards present at start, the real GM storage adapter, `GM_registerMenuCommand('Clear kJ cache')`.
  - A card fixture `test/fixtures/cards/byop.html`, saved from the live, rendered DOM of `/collections/build-your-own-pack` (the product grid's `outerHTML` once the page has settled, with the script turned off) and trimmed. Unlike product pages (M1), cards are processed in the live page, so the fixture must include markup the site's own scripts add, such as the wishlist heart. The fixture README records this. It includes at least one card with no Site Badge, plus a search-result row (real if one can be captured, otherwise synthetic).
- **Out of scope:** the observer (M6), badge move and rename (M7).
- **Pass/fail:**
  - `node --test test/cards.test.mjs` passes:
    - processing inserts exactly one `.ikue-pill` into `.byp-card__badges`, with class `byp-badge`
    - processing again leaves one, and a second pass for the same handle on a card that already shows a result never shows `… kJ`
    - a Sago Cup card whose title says "(6 Pack)", given the Sago Cup fixture's result, shows no line 2 and no "Whole pack" line
    - a card with no Site Badge (and no `.byp-card__badges`) gets one pill top-left, in a created container
    - `kind 'none'` leaves no pill
    - loading, then ok, updates the same element
    - the search-result row is untouched
    - the pill contains no `button` or `input`
  - Manual (live), smoke test of the sandbox `fetch`: pills appear on `/collections/build-your-own-pack` in Violentmonkey and Tampermonkey on both Firefox and Chromium (all four).
  - Manual (live): rows A1, A5, D1, E3, F4, G1–G4, G11 and G12 in ACCEPTANCE.md pass in one browser.
- **Closes:** A1, A2, A3 (DOM part), A5, B4 (title part), B5 (no controls in the pill), D1, E3 (menu), F4 (live part), G1, G2, G3, G4, G11, G12.

### M6: Keeping up with the page

- **Goal:** pills survive tabs, filters and sort, and appear on the home page and `/collections/all`.
- **Scope:** `cards.onMutations` with its "ignore our own mutations" rule, attaching it with a `MutationObserver` in `main`, and the compare-before-write and "`… kJ` on new cards and handle changes" rules.
- **Out of scope:** badges (M7).
- **Pass/fail:**
  - `node --test test/cards.test.mjs` passes the new cases:
    - with a linkedom `MutationObserver` attached, a second `process(card)` records 0 mutation records
    - removing a card and inserting a fresh copy, then calling `cards.onMutations` with the matching records, gives the new card one pill
  - Manual (live): G9a and G10 pass.
- **Closes:** G9a, G10, P6 (pill part).

### M7: Move and rename Site Badges

- **Goal:** the layout in ADR 0003 and the mockup.
- **Scope:** `cards.moveBadge(card)`, the `ikue-bottom` row and its CSS, renaming the badges, the solo case, and the pill's `max-width`.
- **Out of scope:** pill contents.
- **Pass/fail:**
  - `node --test test/badges.test.mjs` passes:
    - "Best Seller" → "Top", "Air Fryer" → "Air-fry", "New" unchanged
    - the badge and Diet Label end up inside `.ikue-bottom`, Diet Label first
    - `ikue-bottom--solo` appears when there is no Diet Label
    - after `moveBadge`, the pill is still in `.byp-card__badges` with its text unchanged, and is not in `.ikue-bottom`
    - with a linkedom `MutationObserver` attached, a second full `process(card)` (pill and badges) records 0 mutation records
    - a "Best Seller" badge re-inserted by the site is moved and renamed again
    - the site resetting the moved badge's text to "Best Seller" in place → after `cards.onMutations` with that record it reads "Top" again
  - Manual (live): rows D2–D5, G6, G7, G8 and G9b pass.
- **Closes:** D2, D3, D4, D5, G6, G7, G8, G9b, P6 (badge part), P7, P9.

### M8: Cross-browser sign-off and v1.0.0

- **Goal:** the whole ACCEPTANCE table passes on every supported manager and browser.
- **Scope:** run every Manual (live) row on Violentmonkey and Tampermonkey × Firefox and one Chromium-based browser, finish the README (install, update by re-pasting, "Clear kJ cache"), and set `@version 1.0.0` and tag `v1.0.0`.
- **Out of scope:** new features.
- **Pass/fail:**
  - Every row in ACCEPTANCE.md is ticked, with the browser and manager versions recorded in the PR description.
  - CI is green.
- **Closes:** F2, G13.

## 6. Testing strategy

| Layer | How it is tested | Where | Why |
|---|---|---|---|
| `panel`, `correct`, `format` | Unit tests with `node:test` on saved product pages parsed by linkedom, plus small synthetic cases for edge rules, plus a fixture-to-string pipeline test | CI and locally | The brief requires saved real pages, never the live site. These rules are where wrong numbers would come from. |
| `cache`, `loader` | Unit tests with fakes: a hand-resolved fake `fetch` that counts in-flight requests, a `Map` storage adapter, a fake clock, a fake `sleep`, an injected origin and linkedom as `parseHtml` | CI and locally | Makes "≤4 in flight", dedupe, 429 timing and the 7-day boundary exact and deterministic. |
| `cards` (DOM structure, idempotence) | Unit tests with linkedom on a trimmed saved copy of the BYOP grid. Its `MutationObserver` proves a second pass is silent. | CI and locally | Idempotency and badge moves are easy to break, and a noisy second pass would make the observer loop. ADR 0005 chose linkedom for this. |
| Userscript file shape, export guard, lint | `scripts/lint-userscript.mjs`, `test/userscript.test.mjs` (Node and a `vm` context with `GM_info`), and `test/lint.test.mjs` (planted values) | CI and locally | Enforces header, origin and no-hard-coding rules, and proves the lint actually catches things. |
| Layout, clicks, observer timing, real `fetch` in each manager sandbox, cache across visits | Manual (live) checks from ACCEPTANCE.md, using console snippets and `scripts/har-inflight.mjs` where a number is needed | Locally only, in a real browser | Needs real layout, real userscript managers and the live site, none of which CI has. Tests must not hit the live site. |

Fixtures are trimmed copies of real pages (see Risks: licensing). The fixture README records where and when each was captured. When IKU changes a layout, add a new fixture; don't edit the old one.

## 7. Packaging and CI

- **Packaging:** none. The deliverable is `iku-meal-energy.user.js` at the repo root. Install it from its raw GitHub URL (README): the manager remembers that address and checks it for updates. Opening the local file or pasting it into a new script still works, without updates. There is no `@updateURL` or `@downloadURL` in the header (brief). `@version` follows semver and must equal `package.json`'s `version` (lint). Releases are git tags `vX.Y.Z`.
- **CI:** GitHub Actions `ci.yml`, on push and pull request.
  - Matrix: `ubuntu-latest`, `windows-latest` and `macos-latest` × Node active LTS and maintenance LTS.
  - Steps: checkout, setup-node with npm cache, `npm ci`, `bash scripts/check`.
  - The script itself only runs in browsers. The OS matrix is cheap (each job takes about a minute) and keeps the Node tooling honest on every desktop OS a user might develop on.

## 8. Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| IKU adds a **Nutrition Panel** layout no rule recognises | Medium | Medium | It shows `? kJ` (ADR 0001). Add a fixture, extend `panel`, bump `CACHE_VERSION`. |
| IKU renames or moves the "Nutrition information" heading | Low–medium | High: every pill would vanish for 7 days if treated as `none` | A page with no heading but a kJ figure in `<main>` is `unreadable` (`? kJ`), never `none` (P8). Fix the heading lookup and bump `CACHE_VERSION`. |
| A new layout partly matches a known one and gives a plausible but wrong number | Low–medium | High: a wrong figure that looks right | A layout matches only if it accounts for every kJ figure in the panel. Sanity bounds turn absurd values into `unreadable`. The kJ/100 g × size cross-check in `correct` flags any remaining mismatch in the tooltip. The "partial match" synthetic fixture guards this. |
| IKU changes card markup (`byp-card` classes, `data-handle`) | Medium | High: no pills at all | All selectors live in one place in `cards`. The card fixture shows what changed. Re-capture the fixture and fix. |
| IKU's figures change, so the exact numbers in G2 and G3 stop matching | High over time | Low | Those rows say "while IKU's figures are unchanged". Fixtures freeze the reference values for CI. |
| IKU fixes the three known Panel Errors, so G4's live check no longer sees a "Corrected" line | Medium (the user plans to tell IKU) | Low | G4 is conditional on the panels being unchanged. The fixtures keep the erroneous panels, so C1–C4 stay covered in CI. If they are fixed, G4's live check becomes "shows the panel figures with no Corrected line". |
| The sandbox `fetch` behaves differently in Tampermonkey or Violentmonkey on Firefox or Chromium (relative URLs, cookies, CORS) | Medium | High | Always use an absolute same-origin URL built from the injected origin. Smoke-test all four combinations in M5, not only at M8. |
| Shopify rate-limits the ~93 first-visit requests (429) | Low–medium | Medium | Max 4 in flight, one capped retry after `Retry-After`, and failures are never cached. |
| A bot challenge, password page or redirect returns 2xx with no panel and would be cached as `none` for 7 days | Low | Medium: pills disappear for a week | The product-identity check makes it a load failure, which is never cached (P5). |
| The observer loops because a pass rewrites something | Low | High: page hangs | Compare before every write; ignore only mutations inside `.ikue-pill` and attribute changes on `.ikue-bottom` itself (§2); CI asserts a second pass records 0 mutations (P6). |
| Site scripts re-render cards or undo the badge move | Medium | Medium | `MutationObserver` plus idempotent `cards.process`. Covered by G9a and G9b. |
| A long pill (`per serving · 12.5 servings`) reaches the heart on narrow cards | Medium | Medium: covers the wishlist button | The pill's `max-width` leaves room for the heart and wraps lines inside it. D5 checks at 768 and 1024 px. |
| Moving `span.byp-card__diet` into `ikue-bottom` breaks site CSS or JS | Low | Medium | G8 checks interactions. Fallback: leave the Diet Label in place and position only the badge, with a measured overlap check. |
| linkedom behaves differently from real browsers | Medium | Medium | Panel parsing (`textContent`, whitespace, entities), DOM structure and mutation counts are all tested on linkedom, which is not a browser. Fixtures are raw server HTML (M1), and the live checks G2–G4 at M5 confirm the browser reads the same figures. Layout and behaviour are checked live (M5–M8). |
| A **Panel Error** correction fires on a correct panel | Low | Medium | 10% tolerance, the Calories cross-check, and the tooltip always says when a correction was made. |
| A stale cache hides a recipe change for up to 7 days | Medium | Low | Accepted by the brief. "Clear kJ cache" forces a refresh. |
| **Licensing: fixtures.** Saved IKU pages are IKU's copyrighted content. | High that they're needed | Medium if the repo goes public | Fixtures keep only what the tests read: for product pages the head identity tags and the Nutrition Panel block, for cards no blurbs or image URLs (`scripts/trim-fixture.mjs`, #24). Done before the repo went public. |
| **Licensing: dependencies.** linkedom is ISC. | — | Low | Compatible with MIT. Dev-only and never shipped (ADR 0005). Check its licence whenever the lockfile changes. |
| The site's badge text is deliberately rewritten and might be "fixed back" | Low | Low | ADR 0003 says don't. G6 checks it. |

## 9. Open items

| Item | Resolved by |
|---|---|
| Exact Node versions for the CI matrix (active and maintenance LTS as of the bootstrap date) | M0 |
| Whether linkedom's `MutationObserver` is enough for the zero-mutation tests, or a write-counting helper is needed | M0 |
| A layout-2 product and a layout-4 juice to use as fixtures (the brief gives the layouts but not the product names) | M1 fixture capture |
| Which product-identity marker IKU's pages carry (`canonical` or `og:type`) | M1 fixture capture |
| Whether any real panel lacks a **Serving Size** (today it would show `? kJ`; if one does, decide how the pill shows it) | M1 fixture capture; G1 at M5 |
| Whether a real search-result row can be captured for the "left alone" test; if not, a synthetic row | M5 |
| An `@updateURL` or `@downloadURL` in the header | A new ADR (brief, Constraints). Not needed so far: managers update from the install URL (#24). |
| Sorting or filtering the menu by energy | Non-goal for v1; a new brief section and ADR if wanted |
| Reporting the three Panel Errors to IKU | The user, outside this project (brief) |
