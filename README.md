# IKU Meal Energy

A userscript that adds each product's per-serving energy (kJ) and serving size to the product cards on [eatiku.com.au](https://eatiku.com.au), so meals can be compared without opening every product page.

Status: scaffold (M0). The script installs and runs but does nothing yet. See [docs/PLAN.md](docs/PLAN.md) for the milestones.

## Install

You need a desktop browser (Firefox or a Chromium-based browser) with [Violentmonkey](https://violentmonkey.github.io/) or [Tampermonkey](https://www.tampermonkey.net/).

There is no update URL while the repo is private, so install and update by hand:

1. Get `iku-meal-energy.user.js` from this repo.
2. Install it in one of these ways:
   - **Open the file:** drag `iku-meal-energy.user.js` into the browser, or open it with `file://`. The manager shows its install page; click **Install** (Violentmonkey also needs "Allow access to file URLs" for the extension in Chromium).
   - **Paste it:** in the manager's dashboard, create a new script, replace its contents with the whole file, and save.
3. Reload eatiku.com.au.

To update, replace the script the same way.

## Develop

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

## Licence

MIT. See [LICENSE](LICENSE).
