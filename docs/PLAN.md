# IKU Meal Energy: Plan

Terms in **bold** are defined in [GLOSSARY.md](GLOSSARY.md). Requirements are numbered in [ACCEPTANCE.md](ACCEPTANCE.md).

## 1. Summary

This plan builds a single plain-JavaScript userscript, `iku-meal-energy.user.js`. On eatiku.com.au it puts an **Energy Pill** on every **Card** of a **Readable Product**. The pill shows **Serving Energy** and **Serving Size**, plus the **Servings per Pack** when there is more than one, and its tooltip gives the **Pack Energy**. To make room, the script moves the **Site Badges** to the bottom-right of the card image and shortens their text. It reads each product page's **Nutrition Panel**, corrects known kinds of **Panel Error**, and caches results for 7 days.

In scope: the cards on every eatiku.com.au page, Violentmonkey and Tampermonkey, Firefox and Chromium-based browsers, desktop only. Out of scope: the brief's non-goals, which include Calories, sorting or filtering by energy, search results, mobile and an update URL.

Source of truth: [BRIEF.md](BRIEF.md). Decisions: [ADR 0001](adr/0001-read-nutrition-from-product-page-html.md)–[0005](adr/0005-parse-with-domparser-test-with-linkedom.md).

This is not a rewrite or a port, so there are no characterization tests or parity milestones.

## 2. Architecture

The whole script is one file with labelled sections. Each section is a small set of functions with one job. Only `main` touches globals (`document`, `fetch`, `GM_*`). Every other function receives the document, element, storage, fetch function or clock it needs as an argument, so Node can test it with fakes and linkedom ([ADR 0005](adr/0005-parse-with-domparser-test-with-linkedom.md)).

```
                          iku-meal-energy.user.js
 ┌───────────────────────────────────────────────────────────────────────┐
 │ main (browser only)                                                   │
 │   GM storage, fetch, MutationObserver, GM_registerMenuCommand         │
 │        │                    │                          │              │
 │        ▼                    ▼                          ▼              │
 │   cards ◄──────────── loader ───────────► cache        menu           │
 │   find, pill,       (queue ≤4, fetch,    (7 days,    "Clear kJ cache" │
 │   badges            DOMParser)            version)                    │
 │        ▲                    │                                         │
 │        │                    ▼                                         │
 │     format ◄──── correct ◄──── panel                                  │
 │   (pill text,   (Panel       (find + parse                            │
 │    tooltip)      Errors)      Nutrition Panel)                        │
 │                                                                       │
 │ export guard: module.exports = {panel, correct, format, cache,        │
 │                                 loader, cards} when run by Node       │
 └───────────────────────────────────────────────────────────────────────┘
```

| Section | Job | Input → output | ADR |
|---|---|---|---|
| `panel` | Find the element under "Nutrition information" and parse its `textContent`. | `Document` → `{kind: 'none'}` (no panel, or no figures) / `{kind: 'unreadable'}` (mentions kJ but no layout matches) / `{kind: 'ok', servingKj, per100Kj, servingSize, unit, servings, servingCal?}` | 0001, 0005 |
| `correct` | Detect and correct **Panel Errors**. | parsed panel → `{servingKj, servingSize, unit, servings, correction?}` | 0004 |
| `format` | Build the pill lines and tooltip text. Does all the rounding and thousands separators. | corrected figures → `{line1, line2?, tooltip}`; also the loading and `? kJ` states | 0002 |
| `cache` | Store one entry per product handle. Expire entries after 7 days, and ignore entries with another `CACHE_VERSION`. | storage adapter + clock | 0001 |
| `loader` | Queue product-page requests, at most 4 in flight, only on a cache miss. Parse responses with `DOMParser`. | handle → result (via cache, or fetch + `panel` + `correct`) | 0001, 0005 |
| `cards` | Find `div.byp-card.product-card` cards, add or update the pill, and move and rename the **Site Badge**. Running it again on the same card changes nothing. | `Element` → DOM changes | 0002, 0003 |
| `main` | Wire it up: process existing cards, watch for new or re-rendered ones, register the menu command. | globals | — |

**Data flow.** `main` finds the cards. `cards` reads each card's `a.byp-card__image-link[data-handle]` and shows `… kJ`, then asks `loader` for that handle. `loader` returns a cached result, or queues `fetch(new URL('/products/' + handle, location.origin))` on the site's own origin. It parses the page with `DOMParser`, runs `panel` and then `correct`, and stores the result. `cards` then renders it through `format`, or removes the pill for `kind: 'none'`.

**What gets cached.** `ok`, `none` and `unreadable` results are cached. Load failures (network errors, non-2xx responses) are never cached, so they show `? kJ` with the reason and are tried again on the next visit. Each entry carries `CACHE_VERSION`. Changing the parser or the correction rules bumps it, so an updated script reads every panel again.

**Storage.** There is one GM value per product, `kj:<handle>` → `{v, at, result}`. "Clear kJ cache" deletes every `kj:` key it finds with `GM_listValues`. Per-key storage keeps two open tabs from overwriting each other's results.

**Keeping up with the page.** A `MutationObserver` on `document.body` runs `cards` on any card that is added or changed. Tabs, filters and sort can re-render cards or show hidden ones, and the site's own scripts may put badges back. Because processing a card twice changes nothing, the observer can call it as often as needed. The observer ignores mutations made by the script itself, which is easy to do because the script marks its own elements with an `ikue-` class prefix.

**Card layout** ([ADR 0003](adr/0003-move-and-shorten-site-badges.md), refined here):
- The pill goes into the site's own top-left `.byp-card__badges` container. It uses the site's `byp-badge` class, so it picks up the site's label style, plus an `ikue-pill` modifier for the two-line form. The tooltip is the native `title` attribute.
- The **Site Badge** moves into a new `div.ikue-bottom` row at the bottom of `.byp-card__media`, together with the `span.byp-card__diet` **Diet Label**. Its text is renamed: "Best Seller" → "Top", "Air Fryer" → "Air-fry".
- `ikue-bottom` is a flex row with `flex-wrap: wrap-reverse; justify-content: space-between`, with the **Diet Label** first. When the two labels fit, they sit bottom-left and bottom-right. When they don't fit (narrow card, zoom, large fonts), the badge wraps onto a line above the Diet Label, at the left. Plain CSS handles this, with no measuring in JavaScript. A card with no Diet Label gets `ikue-bottom--solo` (`justify-content: flex-end`), so its badge stays bottom-right.
- The script doesn't touch the heart (top-right), the image link, "Add to cart" or the quantity buttons.

**Header** (checked by `scripts/lint-userscript.mjs`):
- `@match https://eatiku.com.au/*` and `https://www.eatiku.com.au/*`
- `@grant GM_getValue GM_setValue GM_deleteValue GM_listValues GM_registerMenuCommand`
- `@run-at document-idle`, `@noframes`, `@license MIT`, `@version`
- No `@require`, `@connect`, `@updateURL`, `@downloadURL` or `GM_xmlhttpRequest`.

## 3. Stack

| Choice | Why | ADR / source |
|---|---|---|
| One plain JavaScript `.user.js` file, no build step | Brief constraint | Brief |
| Runs in Violentmonkey and Tampermonkey, on Firefox and Chromium | Brief constraint | Brief |
| `fetch` of same-origin product pages, `DOMParser` | The nutrition figures are only in the product-page HTML; the browser can parse it natively. | 0001, 0005 |
| `GM_getValue` / `GM_setValue` / `GM_deleteValue` / `GM_listValues` | Results cached in the userscript manager's storage | Brief, 0001 |
| `GM_registerMenuCommand` | "Clear kJ cache" | Brief |
| `MutationObserver` | Tabs, filters and sort re-render cards | Brief (Done looks like) |
| Node active LTS with `node:test` and `node:assert` | Tests use Node's built-in runner | Brief |
| linkedom (devDependency only) | A DOM for Node tests | 0005 |
| GitHub Actions | CI for the private repo `iku-meal-energy` | Brief |
| MIT licence | Brief | Brief |

## 4. UI

This section includes [mockup.md](mockup.md). One refinement: the brief and ADR 0003 say the badge stacks "above the Diet Label, bottom-left" when the two don't fit. This plan makes that happen with a CSS `wrap-reverse` flex row (see Architecture) instead of measuring widths in JavaScript. The layout is unchanged from the mockup.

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

```
  Per serving: 852 kJ · 40 g
  Whole pack: 3 servings = 2,556 kJ · 120 g
  Corrected: panel says 2,852 kJ per serving
```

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

- kJ is a whole number with a thousands separator (`2,410`).
- A printed **Serving Size** shows as printed. A size with no unit is grams. A worked-out size is rounded to a whole g/mL.
- **Pack Energy** and pack weight are multiplied from unrounded figures, then rounded.
- A fractional **Servings per Pack** prints as given (`12.5 servings`). Line 2 appears only when the count is > 1.

## 5. Milestones

Each milestone is one Issue and one PR. `scripts/check` must pass locally and in CI at the end of every milestone. "Manual (live)" checks run in a desktop browser on the live site, with the script installed in a userscript manager. Tests never touch the live site.

### M0: Scaffold, `scripts/check`, CI

- **Goal:** the repo builds, lints and tests on every CI runner before any real code is written.
- **Scope:**
  - `iku-meal-energy.user.js`: the full header, empty labelled sections, the Node export guard, and a `main` that runs only inside a userscript manager.
  - `package.json` (private, `devDependencies: {linkedom}`, `"test": "node --test"`) and `package-lock.json`.
  - `scripts/check` (bash) runs `node --check iku-meal-energy.user.js`, then `node scripts/lint-userscript.mjs`, then `node --test`.
  - `scripts/lint-userscript.mjs` checks, failing on the first broken rule:
    - the header rules in §2, and that `@version` equals `package.json`'s `version`
    - the script has no URL other than eatiku.com.au, and no `GM_xmlhttpRequest`, `XMLHttpRequest`, `sendBeacon` or `WebSocket` (ACCEPTANCE F4)
    - no product handle or kJ value from `test/fixtures/` appears in the script (F5)
    - no title-count pattern such as `(6 Pack)`, `Multi Pack` or `Three Pack` (B4)
    - no file under `test/` calls `fetch(` or names `https://eatiku` (F3)
  - `test/userscript.test.mjs`: loading the file in Node exports the section objects and starts nothing (no `GM_*` calls, no DOM access).
  - `.github/workflows/ci.yml`: on push and PR, a matrix of `ubuntu-latest`, `windows-latest`, `macos-latest` × Node active LTS and maintenance LTS. Each job runs `npm ci` then `bash scripts/check`.
  - `LICENSE` (MIT), and a `README.md` with install steps (open or paste the local `.user.js`).
- **Out of scope:** any parsing or DOM behaviour.
- **Pass/fail:**
  - `bash scripts/check` exits 0 locally.
  - CI is green in all 6 matrix jobs.
  - Breaking a header rule (for example adding `@updateURL`) makes `scripts/check` exit non-zero. Verify once, then revert.
  - The script installs in Violentmonkey on Firefox and the eatiku.com.au console shows no errors.
- **Closes:** F1, F5, F6, F7.

### M1: Read the Nutrition Panel

- **Goal:** `panel.read(doc)` returns the right figures for every known layout.
- **Scope:**
  - Save product pages from the live site into `test/fixtures/products/`, trimmed to `<main>`, with each file's URL and capture date listed in `test/fixtures/README.md`. One manual capture.
  - Fixtures needed:
    - Fettuccine (layout 1, size without a unit)
    - one layout-2 product
    - Bonsoy (layout 3, 5 servings)
    - one layout-4 juice
    - one pickled jar (12.5 servings)
    - Calming Chickpea Korma – To Share
    - Maple Kick, IKU Protein Mix Snacks, Immunity Shot (Three Pack)
    - a merch item (no panel)
    - Multi Pack Mix Juice (heading, no figures)
    - one synthetic "unrecognised layout" made from a real page with its panel text rearranged, marked as synthetic in the README
  - `test/panel.test.mjs` uses linkedom on each fixture.
- **Out of scope:** Panel Error correction, formatting.
- **Pass/fail:** `node --test test/panel.test.mjs` passes with at least one assertion per fixture above:
  - Fettuccine → `servingKj 2410, servingSize 400, unit 'g', servings 1, servingCal 577`
  - Korma → `servings 2, servingSize 250`
  - pickled jar → `servings 12.5`
  - Bonsoy → `unit 'mL', servings 5`, no Calories
  - merch and Multi Pack Mix Juice → `kind 'none'`
  - synthetic → `kind 'unreadable'`
- **Closes:** A3, A4 (parser part), F3, G5 (layouts, fractional, no panel, no figures, unrecognised).

### M2: Correct Panel Errors

- **Goal:** `correct()` applies ADR 0004 exactly.
- **Scope:**
  - The 10% mismatch test.
  - Calories "agree" when Cal × 4.184 is within 10%. Agreeing with both figures or neither counts as no Calories.
  - The three outcomes, and the `correction` note.
- **Out of scope:** text formatting.
- **Pass/fail:** `node --test test/correct.test.mjs` passes:
  - Maple Kick fixture → `servingKj 852, servingSize 40`, correction "kJ"
  - Protein Mix → `892, 40`, correction "size"
  - Immunity Shot → `97, 50 mL`, correction "size"
  - Fettuccine → unchanged, no correction
  - synthetic cases: within 10% (no correction); Calories agree with both; Calories agree with neither
- **Closes:** C1, C2, C3, G5 (Panel Error part).

### M3: Format the pill and tooltip

- **Goal:** `format()` produces the exact strings in the brief and the mockup.
- **Scope:** line 1, line 2, the tooltip lines, the "Corrected" line, the loading and `? kJ` states, and the number rules in §4.
- **Out of scope:** the DOM.
- **Pass/fail:** `node --test test/format.test.mjs` asserts exact strings:
  - `2,410 kJ · 400 g` with no line 2
  - `2,080 kJ · 250 g` / `per serving · 2 servings` / tooltip `Per serving: 2,080 kJ · 250 g` + `Whole pack: 2 servings = 4,160 kJ · 500 g`
  - `12.5 servings`
  - Maple Kick tooltip including `Corrected: panel says 2,852 kJ per serving`
  - `… kJ`; `? kJ` with `Couldn't read the nutrition panel`; `? kJ` with a load-failure reason
  - no output ever contains "Cal" or "kcal"
- **Closes:** A4 (text), A5 (text), B1–B5, C4 (text).

### M4: Loader, cache and menu command

- **Goal:** product pages are fetched at most 4 at a time, only on a cache miss, and cached for 7 days.
- **Scope:**
  - `cache` with a storage adapter, a clock and `CACHE_VERSION`.
  - The `loader` queue.
  - `clearCache` and its menu wiring.
  - If the site answers 429, wait for `Retry-After` and try once more, then show `? kJ`.
- **Out of scope:** cards.
- **Pass/fail:** `node --test test/loader.test.mjs test/cache.test.mjs` passes, using a fake fetch with manually resolved promises, a `Map` storage and a fake clock:
  - Max in flight is ≤ 4 across 93 handles, and exactly 4 at peak.
  - A cached handle makes 0 fetches.
  - An entry is a hit at 7 d − 1 ms and a miss at 7 d + 1 ms.
  - A `CACHE_VERSION` mismatch is a miss.
  - `none` and `unreadable` are cached; a fetch rejection and a 500 response are not.
  - `clearCache` removes every `kj:` key and leaves other keys alone.
  - One request goes to the same origin per handle, and only to `/products/<handle>`.
- **Closes:** E1, E2, E3 (logic), F4 (code part).

### M5: Pills on cards

- **Goal:** every card on every page gets the right pill state, and keeps it through tabs, filters and sort.
- **Scope:**
  - `cards.process(card)` for the pill.
  - `main`: process cards at start, the `MutationObserver`, the real GM storage adapter, the menu command.
  - A card fixture `test/fixtures/cards/byop.html`, trimmed from `/collections/build-your-own-pack` and including a search-result row if one can be captured.
- **Out of scope:** badge move and rename (M6).
- **Pass/fail:**
  - `node --test test/cards.test.mjs` passes:
    - processing inserts exactly one `.ikue-pill` into `.byp-card__badges`, and processing again leaves one
    - `kind 'none'` leaves no pill
    - loading, then ok, updates the same element
    - non-card markup (search rows) is untouched
  - Manual (live), in Violentmonkey and Tampermonkey on both Firefox and Chromium (all four), as a smoke test of the sandbox `fetch`: pills appear on `/collections/build-your-own-pack`.
  - Manual (live): rows G1–G4, G9, G10, G11 and G12 in ACCEPTANCE.md pass in one browser.
- **Closes:** A1, A2, A5, D1 (position), G1, G2, G3, G4, G9, G10, G11, G12, E3 (menu), F4 (live part).

### M6: Move and rename Site Badges

- **Goal:** the layout in ADR 0003 and the mockup.
- **Scope:** `cards.moveBadge(card)`, the `ikue-bottom` row and its CSS, renaming the badges, and the solo case.
- **Out of scope:** pill contents.
- **Pass/fail:**
  - `node --test test/badges.test.mjs` passes:
    - "Best Seller" → "Top", "Air Fryer" → "Air-fry", "New" unchanged
    - the badge and Diet Label end up inside `.ikue-bottom`, Diet Label first
    - `ikue-bottom--solo` appears when there is no Diet Label
    - processing twice leaves one row and one badge
    - an untouched site badge re-inserted by the site is moved again
  - Manual (live): rows D1–D4, G6, G7 and G8 pass.
- **Closes:** D1 (style), D2, D3, D4, G6, G7, G8.

### M7: Cross-browser sign-off and v1.0.0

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
| `panel`, `correct`, `format` | Unit tests with `node:test` on saved product pages parsed by linkedom, plus small synthetic cases for edge rules | CI and locally | The brief requires saved real pages, never the live site. These pure rules are where wrong numbers would come from. |
| `cache`, `loader` | Unit tests with fakes: a fake `fetch` with controllable promises that counts in-flight requests, a `Map`-backed storage adapter, a fake clock | CI and locally | Makes "≤4 in flight" and the "7 days" boundary exact and deterministic. |
| `cards` (DOM structure) | Unit tests with linkedom on a trimmed saved copy of the BYOP grid | CI and locally | Idempotency and badge moves are easy to break; ADR 0005 chose linkedom for this. |
| Userscript file shape | `scripts/lint-userscript.mjs` and `test/userscript.test.mjs` | CI and locally | Enforces header, origin and no-hard-coding rules. |
| Layout, clicks, observer timing, real `fetch` in each manager sandbox, cache across visits | Manual (live) checks from ACCEPTANCE.md | Locally only, in a real browser | Needs real layout, real userscript managers and the live site, none of which CI has. Tests must not hit the live site. |

Fixtures are trimmed copies of real pages (see Risks: licensing). The fixture README records where and when each was captured. When IKU changes a layout, add a new fixture; don't edit the old one.

## 7. Packaging and CI

- **Packaging:** none. The deliverable is `iku-meal-energy.user.js` at the repo root. Install it by opening the local file in Violentmonkey or Tampermonkey, or by pasting it into a new script. Updates work the same way: replace the script. There is no `@updateURL` or `@downloadURL` while the repo is private (brief). `@version` follows semver and must equal `package.json`'s `version` (lint). Releases are git tags `vX.Y.Z`.
- **CI:** GitHub Actions `ci.yml`, on push and pull request.
  - Matrix: `ubuntu-latest`, `windows-latest` and `macos-latest` × Node active LTS and maintenance LTS.
  - Steps: checkout, setup-node with npm cache, `npm ci`, `bash scripts/check`.
  - The script itself only runs in browsers. The OS matrix is cheap (each job takes about a minute) and keeps the Node tooling honest on every desktop OS a user might develop on.

## 8. Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| IKU adds a new **Nutrition Panel** layout | Medium | Medium | It shows `? kJ` instead of a wrong number (ADR 0001). Add a fixture, extend `panel`, bump `CACHE_VERSION`. |
| IKU changes card markup (`byp-card` classes, `data-handle`) | Medium | High: no pills at all | All selectors live in one place in `cards`. The card fixture shows what changed. Re-capture the fixture and fix. |
| IKU's figures change, so the exact numbers in G2–G4 stop matching | High over time | Low | Those rows say "while IKU's figures are unchanged". Fixtures freeze the reference values for CI. |
| The sandbox `fetch` behaves differently in Tampermonkey or Violentmonkey on Firefox or Chromium (relative URLs, cookies, CORS) | Medium | High | Always use an absolute same-origin URL (`new URL(..., location.origin)`). Smoke-test all four combinations in M5, not only at M7. |
| Shopify rate-limits the ~93 first-visit requests (429) | Low–medium | Medium | Max 4 in flight, one retry after `Retry-After`, and failures are never cached. |
| Site scripts re-render cards or undo the badge move | Medium | Medium | `MutationObserver` plus idempotent `cards.process`. Covered by G9. |
| Moving `span.byp-card__diet` into `ikue-bottom` breaks site CSS or JS | Low | Medium | G8 checks interactions. Fallback: leave the Diet Label in place and position only the badge, with a measured overlap check. |
| linkedom behaves differently from real browsers | Medium | Low | Node tests check only DOM structure. Layout and behaviour are checked live (M5–M7). |
| A **Panel Error** correction fires on a correct panel | Low | Medium | 10% tolerance, the Calories cross-check, and the tooltip always says when a correction was made. |
| A stale cache hides a recipe change for up to 7 days | Medium | Low | Accepted by the brief. "Clear kJ cache" forces a refresh. |
| **Licensing: fixtures.** Saved IKU pages are IKU's copyrighted content. | High that they're needed | Medium if the repo goes public | Trim fixtures to `<main>` (or less). The repo is private. Before making it public, cut fixtures down to the nutrition section or replace them with synthetic panels. |
| **Licensing: dependencies.** linkedom is ISC. | — | Low | Compatible with MIT. Dev-only and never shipped (ADR 0005). Check its licence whenever the lockfile changes. |
| The site's badge text is deliberately rewritten and might be "fixed back" | Low | Low | ADR 0003 says don't. G6 checks it. |

## 9. Open items

| Item | Resolved by |
|---|---|
| Exact Node versions for the CI matrix (active and maintenance LTS as of the bootstrap date) | M0 |
| A layout-2 product and a layout-4 juice to use as fixtures (the brief gives the layouts but not the product names) | M1 fixture capture |
| Whether a search-result row can be captured for the "left alone" test; if not, a synthetic row | M5 |
| An `@updateURL` if the repo goes public | A new ADR at that time (brief, Constraints) |
| Sorting or filtering the menu by energy | Non-goal for v1; a new brief section and ADR if wanted |
| Reporting the three Panel Errors to IKU | The user, outside this project (brief) |
