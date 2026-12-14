# IKU Meal Energy

Userscript that adds per-serving kJ and serving size to eatiku.com.au product cards.
Plan: `docs/PLAN.md` · Acceptance: `docs/ACCEPTANCE.md` · Decisions: `docs/adr/` · Terms: `docs/GLOSSARY.md` (use its words in code and docs)

## Commands
- All checks (syntax + userscript lint + tests): `bash scripts/check`
- One test file: `node --test test/<name>.test.mjs`
- Install deps (linkedom, dev only): `npm ci`
- Run the script: no dev server. Open or paste `iku-meal-energy.user.js` into Violentmonkey/Tampermonkey, then reload eatiku.com.au.

## Workflow
- One Issue → branch (`feat/`, `fix/`, `chore/`, `docs/`) → PR "Closes #n". Never commit to `main`.
- Plan before editing anything non-trivial. Show `scripts/check` output as evidence.
- Each milestone's pass/fail list is in PLAN §5; tick ACCEPTANCE rows by ID in the PR.
- New dependency, or a change to an ADR decision: ask me first. A new decision gets a new ADR.

## Conventions
- One plain `.user.js` file at the repo root: no build step, no `@require`, no bundler (brief; ADR 0005).
- Only `main` touches globals (`document`, `location`, `fetch`, `DOMParser`, `setTimeout`, `GM_*`). Every other function gets them as arguments so Node can test it (PLAN §2).
- The file ends with the export guard: `main()` only when `GM_info` exists, otherwise `module.exports`. Don't change that order (P1).
- Every DOM write compares first; a second `cards.process(card)` must make zero mutations, or the observer loops (P6).
- Renaming "Best Seller" → "Top" and "Air Fryer" → "Air-fry" is deliberate. Don't "fix" it back (ADR 0003).
- Pack Energy = Serving Energy × Servings per Pack as printed. Never parse counts from titles (ADR 0002).
- `Intl.NumberFormat('en-AU')` for every number shown; never the runner's locale.
- `@version` in the header must equal `package.json`'s `version` (lint).

## Gotchas
- Tests never touch the live site: no bare `fetch(` or `https://eatiku` in `test/**/*.test.mjs`. Use the origin `https://example.test`.
- Product-page fixtures are the raw server HTML (`curl` or `fetch().text()`), never "Save page as" or `outerHTML`. The card fixture is the opposite: rendered DOM (M5).
- When IKU changes a layout, add a fixture; don't edit an old one. Record each fixture in `test/fixtures/README.md`.
- No product handles or kJ numbers from fixtures in the script: lint F5 fails on them.
- Changing the parser or correction rules → bump `CACHE_VERSION`.
- linkedom does no layout: sizes, overlap and stacking are checked by hand in a real browser (ACCEPTANCE Manual rows).
- The repo is public: fixtures hold only what the tests read. Cut every new product page with `scripts/trim-fixture.mjs`, and strip blurbs and image URLs from card fixtures (`test/fixtures/README.md`). Never commit a full IKU page.
- `.gitattributes` forces LF: CI runs `scripts/check` on Windows too.
