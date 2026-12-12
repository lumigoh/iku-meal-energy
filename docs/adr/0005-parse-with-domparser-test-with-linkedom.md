# Parse pages with DOMParser; test in Node with linkedom

The **Nutrition Panel** and the **Cards** are read and changed through the DOM. In the browser, a fetched product page is turned into a document with the built-in `DOMParser`, and the panel is read from the `textContent` of the element under the "Nutrition information" heading. Every function that touches the DOM takes the document or element it works on as an argument, so Node's built-in test runner can call the same functions on documents made by **linkedom** from saved pages.

The single `.user.js` file ends with a guard that exports its functions through `module.exports` when it is loaded by Node and starts the script only when it runs in a userscript manager. There is still no build step and no `@require`: what is installed is the one file, which uses only what the browser provides.

linkedom is a `devDependency` only (ISC licence). It adds a `package.json`, a lockfile and `npm ci` in CI, and it never reaches the installed script. In exchange, the card layer (pill insertion, badge move and rename, idempotent re-processing) is unit-tested in CI, not only by hand. linkedom is not a browser and does no layout, so anything about sizes, overlap and stacking is still checked in a real browser.

## Considered Options

- **Parse the HTML as a string** (strip tags with regexes, no DOM, zero dependencies): rejected. A hand-made tag stripper is fragile on odd markup and entities, and the card layer would get no automated tests.
- **jsdom instead of linkedom**: rejected, much larger for no benefit here.
- **A build step that bundles modules into the `.user.js`**: rejected by the brief (one plain file, no build step).
