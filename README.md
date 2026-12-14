# IKU Meal Energy

A userscript that adds each product's per-serving energy (kJ) and serving size to the product cards on [eatiku.com.au](https://eatiku.com.au), so meals can be compared without opening every product page.

On every eatiku.com.au page:

- Each product card in a product grid gets an **Energy Pill** at the top left of its image (search results are left alone), such as `2,410 kJ · 400 g`. A pack with more than one serving adds a second line, such as `per serving · 2 servings`, and its tooltip gives the whole pack's energy. Where IKU's panel has a figure that doesn't add up, the pill shows the corrected one and the tooltip says what the panel printed.
- `… kJ` means the product page is still loading. `? kJ` means it couldn't be loaded or read; the tooltip says why. Products with no Nutrition Panel (merch, gift cards, curated sets) get no pill.
- The **Site Badge** moves to the bottom of the image, to the right of the **Diet Label** (or just above it on narrow cards), as "Top" (was "Best Seller"), "Air-fry" (was "Air Fryer") or "New".

The figures come from each product's own page on eatiku.com.au, at most 4 pages at a time in each tab. Each result is cached for 7 days in the userscript manager's storage. Nothing is sent anywhere else.

## Install

You need a desktop browser (Firefox or a Chromium-based browser) with [Violentmonkey](https://violentmonkey.github.io/) or [Tampermonkey](https://www.tampermonkey.net/).

1. Open **<https://raw.githubusercontent.com/lumigoh/iku-meal-energy/main/iku-meal-energy.user.js>**. The manager shows its install page.
2. Click **Install**.
3. Reload eatiku.com.au.

Use only one manager for this script: with both running it, every card gets two pills.

**Without the link:** download `iku-meal-energy.user.js` from this repo and drag it into the browser (Violentmonkey in a Chromium browser also needs "Allow access to file URLs" for the extension). Or, in the manager's dashboard, create a new script, paste the whole file over its contents, and save. A copy installed this way doesn't update itself.

## Update

Installed from the link, the script updates itself: the manager remembers the address and checks it for a newer `@version`, on its own schedule (about once a day by default). To update now, use the manager's "Check for updates" (Violentmonkey: the script's update button in the dashboard; Tampermonkey: Utilities › Check for userscript updates), or open the link again and click **Update**.

A copy installed from a file or pasted by hand: open the link and click **Install**, or paste the new file over the old one.

Then reload eatiku.com.au. The manager's dashboard shows the installed version. Cached results carry over. A release that changes how panels are read or corrected also bumps the cache version, so older cached results are ignored.

## Clear kJ cache

Each product's result is kept for 7 days, so a change IKU makes to a nutrition panel can take up to a week to show. To refresh now, on any eatiku.com.au page:

- **Violentmonkey:** click the Violentmonkey toolbar icon, then **Clear kJ cache** under IKU Meal Energy.
- **Tampermonkey:** click the Tampermonkey toolbar icon, then **Clear kJ cache** under IKU Meal Energy.

Then reload. There is no confirmation: the command deletes every cached result and nothing else, and the next page load fetches the product pages again. Product pages that failed to load are never cached, so a reload is enough to retry those. A `? kJ` that says "Couldn't read the nutrition panel" is cached like any other result: clear the cache to retry it.

## Develop

How it was planned and built:

- [`docs/BRIEF.md`](docs/BRIEF.md): what the script is for, and its constraints.
- [`docs/PLAN.md`](docs/PLAN.md): the design and the milestones M0–M8.
- [`docs/ACCEPTANCE.md`](docs/ACCEPTANCE.md): every requirement and how it's checked.
- [`docs/adr/`](docs/adr/): the decisions, and why.
- [`docs/GLOSSARY.md`](docs/GLOSSARY.md): the terms used in code and docs.
- [`docs/history/`](docs/history/README.md): the Issues and pull requests from before the repo went public (see [History](#history)).

Node 24 or later.

```bash
npm ci
```

```bash
bash scripts/check
```

`scripts/check` runs, in order: `node --check` on the script, `scripts/lint-userscript.mjs` (header, allowed URLs, no title counts, tests stay offline, licence), and `node --test`. CI runs it on Ubuntu, Windows and macOS with Node 26 and 24.

One test file: `node --test test/<name>.test.mjs`.

Live checks G11 and G12: save the Network panel as a HAR, then `node scripts/har-inflight.mjs <file.har>` prints `requests=N max_inflight=M` for the product pages the script requested (not images, `.js`, other hosts or the site's prefetches). HAR exports can contain cookies: keep them out of the repo.

### Testing notes

- Tests never touch the live site. Use the origin `https://example.test`.
- linkedom's `MutationObserver` reports a record for every kind of DOM write and none for reads, so the zero-mutation tests (P6) count records from it directly. Its records differ from a browser's: there are no `characterData` records (text writes arrive as `childList`), `childList` records target the observed root rather than the parent, and a class change gives two `attributes` records. Assert on the record count, not the record details, and build records by hand when calling `cards.onMutations`. `test/linkedom.test.mjs` pins this behaviour.

## History

This repository went public on 2026-12-14, at version 1.0.2. Development before that happened in a private repository, so this one has no Issues or pull requests from that time. The commit history is complete, but it was rewritten so the test fixtures hold no copies of IKU's pages, which changed every commit ID. In commit messages up to then, `#1`–`#25` refer to the private repository's Issues and pull requests, which are archived in [`docs/history/`](docs/history/README.md) with their original text and dates, along with a map from the old commit IDs to the new ones.

## Licence

MIT. See [LICENSE](LICENSE).
