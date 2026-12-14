# IKU Meal Energy: Brief

> Source of truth for *what* we're building and *why*. Decisions about *how* go in `docs/adr/`. Terms in **bold** are defined in `docs/GLOSSARY.md`.

## Goal
A userscript for the IKU website (eatiku.com.au) that puts each **Product**'s energy (kJ) and **Serving Size** on its **Card** in the menu, so I can compare meals without opening every product page. The **Energy Pill** shows **Serving Energy**. A **Pack** with more than one **Serving** also shows how many **Servings** it holds, and its tooltip gives the **Pack Energy** for the whole **Pack**.

## Background
The IKU menu cards show image, badges, name, blurb and price, but no energy. The kJ figures only appear in the **Nutrition Panel** on each product page, so comparing meals means opening every product.

Original request (my wording):
> I want to create a userscript for IKU that shows the kJ values of each meal (total in entire meal, not just per serving) on or near the icons of each meal in the menu. See screenshot for where the value could potentially go.

The screenshot showed the Fettuccine card with a spot circled under the heart icon. Grilling changed both points: the pill now shows per-serving figures, with the whole-pack total in the tooltip (ADR 0002), and it sits top-left, where the **Site Badges** used to be (ADR 0003).

No reference code: built from scratch.

## Users and main use cases
- Me, browsing the IKU menu in a desktop browser with a userscript manager, comparing meals by energy and size before adding them to the cart. Every time I order.

## Must-haves
### Which cards
- Runs on every eatiku.com.au page and handles every **Card** it finds: today that's `/collections/build-your-own-pack`, the home page and `/collections/all`. Search-result rows use other markup and are left alone.
- Every **Readable Product** gets an **Energy Pill**: meals, bowls, breakfasts, soups, To Share, snacks, juices, anything with figures.
- No pill when the product page has no **Nutrition Panel**, or has one with no energy figures (e.g. merch, gift card, curated sets, Multi Pack Mix Juice).
- "? kJ" when the **Nutrition Panel** contains kJ figures the script can't read (e.g. a new IKU layout), with "Couldn't read the nutrition panel" in the tooltip.
- "… kJ" while loading. "? kJ" with the reason in the tooltip if the product page fails to load.

### What the pill says (ADR 0002)
- Line 1: **Serving Energy** and **Serving Size**, e.g. `2,410 kJ · 400 g`. Unit as the panel prints it (g or mL); a size with no unit is grams. kJ rounded to whole numbers with a thousands separator.
- Line 2, only when **Servings per Pack** > 1: `per serving · 2 servings`. Fractional counts print as given (`12.5 servings`).
- Tooltip: per-serving figures, plus **Pack Energy** and pack weight for the whole **Pack**, e.g. "Per serving: 2,080 kJ · 250 g / Whole pack: 2 servings = 4,160 kJ · 500 g".
- Rounding: printed sizes show as printed; a worked-out **Serving Size** is rounded to a whole g/mL; **Pack Energy** and pack weight are multiplied from unrounded figures, then rounded to whole numbers.
- **Pack Energy** = **Serving Energy** × **Servings per Pack**, as printed. Never multiplied by counts in the title ("(6 Pack)", "Multi Pack", "Three Pack").
- No Calories, no toggle between per-serving and whole-pack.

### Panel Errors (ADR 0004)
- When per-serving kJ and kJ/100 g × **Serving Size** differ by more than 10%, the Calories figure decides which one is wrong:
  - Calories agree with the calculated kJ: the printed kJ is wrong, so use the calculated kJ.
  - Calories agree with the printed kJ: the serving size is wrong, so keep the kJ and use serving size = printed kJ ÷ kJ/100 g × 100.
  - No Calories: keep the printed kJ and work out the serving size the same way.
  - Calories "agree" when per-serving Cal × 4.184 is within 10% of the kJ figure. Agreeing with both figures or neither counts as no Calories.
- The tooltip adds one line, e.g. "Corrected: panel says 2,852 kJ per serving". The pill shows no marker.

### Layout (ADR 0003)
- **Energy Pill** top-left of the card image, where the **Site Badges** were, styled like the site's own labels.
- **Site Badge** moved to the bottom-right of the image, opposite the **Diet Label**, with short names: "Best Seller" → "Top", "Air Fryer" → "Air-fry", "New" unchanged.
- If the **Diet Label** and **Site Badge** don't fit side by side, the **Site Badge** stacks above the **Diet Label**, bottom-left, rather than being cut off.
- The heart, links, "Add to cart" and quantity buttons keep working.

### Fetching and caching
- At most 4 product pages loaded at a time; only for products not already cached.
- Results cached per product for 7 days in the userscript manager's storage.
- A "Clear kJ cache" command in the userscript manager's menu.

## Non-goals
- Other nutrients and Calories on the pill.
- Totals for curated sets (e.g. "5 Day Pack (10 meals)").
- Sorting or filtering the menu by energy (v1).
- Search-result pages.
- Mobile browsers.
- Editing the cart or ordering.
- An update URL in the script header (updates come from the install URL; see Constraints).

## Constraints
- One plain JavaScript `.user.js` file, no build step.
- Must work in Violentmonkey and Tampermonkey, on Firefox and Chromium-based browsers, desktop only.
- Panel-reading logic tested with Node's built-in test runner against saved copies of real product pages, never the live site.
- Only reads pages from eatiku.com.au, the site I'm already on; sends no data anywhere else.
- No hard-coded product lists or kJ values: everything comes from the live site.
- MIT licence. Public GitHub repo `iku-meal-energy` (private until 1.0.2). Install from the raw GitHub URL of the `.user.js`: the manager remembers that address and checks it for updates, so there's no update URL in the script header. Opening or pasting the local file still works, without updates.

## Reference material
- No reference code.
- Live site: https://eatiku.com.au/collections/build-your-own-pack (Shopify store `ikuwholefood.myshopify.com`).
- Facts gathered on 2026-12-13:
  - **Card** markup: `div.byp-card.product-card`. Inside `.byp-card__media` are `.byp-card__badges` (top-left; `span.byp-badge.byp-badge--best|--new`), the heart `span.smartwishlist.byp-card__wishlist` (top-right), `a.byp-card__image-link[data-handle]` and `span.byp-card__diet` (bottom-left). All 93 cards are in the page at load (no pagination); tabs ("Choose your own" / "Curated meal sets"), range filters and sort exist.
  - Site Badges seen: "Best Seller", "New", "Air Fryer", at most one per card. Diet Labels seen: "Protein Rich" (widest, ~118 px), "High Fibre", "Low Carb".
  - Card image width on desktop: about 210–320 px (narrowest at 768 px and ~1000–1060 px windows; 227 px at 1074; 279 at 1280; 301 at 1366; 319–321 at 1440–1920).
  - `/products/<handle>.js` has no nutrition figures. The **Nutrition Panel** is in the product page HTML under "Nutrition information", in at least four layouts:
    1. `Servings Per Pack 1 Serving Size 400 Average Quantities per serving … per 100 g Energy 2410 kJ 602 kJ 577 Cal 144.0 Cal` (size without unit)
    2. `1 Serving Per Serving 265g Per 100g Energy 2491kJ 940kJ Calories 596Cal 225Cal`
    3. `Servings per pack: 5 Per Serving 200mL Per 100g/mL Energy 483kJ 241kJ` (no Calories)
    4. `1 Serving / 300 mL Avg quantity Per Serving Per 100mL Energy 403kJ 134kJ` (no Calories)
  - Every panel with figures states its servings count; some are fractional (12.5, 8.75).
  - Products with **Servings per Pack** > 1: the four "To Share" curries (2 × 250 g), Classic Minestrone (2 × 275 g), Mushroom Burger Patties (2 × 110 g), Mushroom Meatballs (3 × 100 g), Tofu Fritters 12 Pack (4 × 81 g), Maple Kick / IKU Mix snack packs (3 × 40 g), Bonsoy (5 × 200 mL), nut mixes (8 × 50 g), pickled jars (12.5 / 8.75 × 40 g).
  - **Panel Errors** found: Maple Kick Snack Mix (printed 2852 kJ, should be 852), IKU Protein Mix Snacks (serving size "360", should be 40 g), Immunity Shot (Three Pack) (serving "300 mL", should be 50 mL). I plan to tell IKU about these.
  - Products with no figures: The Real Food Club cap/tee/socks (no panel), Multi Pack Mix Juice (heading, no figures), gift card and curated sets.

## Done looks like
Each line is a pass/fail check.
- [ ] On `/collections/build-your-own-pack`, every **Card** of a **Readable Product** shows an **Energy Pill**; merch, gift card, curated sets and Multi Pack Mix Juice show none.
- [ ] Rich Mushroom & Super Spinach Fettuccine shows `2,410 kJ · 400 g` on one line (while IKU's figures are unchanged).
- [ ] Calming Chickpea Korma – To Share shows `2,080 kJ · 250 g` / `per serving · 2 servings`, and its tooltip gives 4,160 kJ · 500 g for the whole pack.
- [ ] Maple Kick shows `852 kJ · 40 g`, IKU Protein Mix Snacks `892 kJ · 40 g`, Immunity Shot (Three Pack) `97 kJ · 50 mL`, each with a "Corrected" tooltip line (while the panels are unchanged).
- [ ] Node tests pass for each of the four panel layouts, a fractional servings count, all three Panel Error cases, a page with no panel, a panel with no figures, and an unrecognised panel containing kJ (→ "? kJ").
- [ ] "Best Seller" cards show "Top" bottom-right; "Air Fryer" cards show "Air-fry"; "New" unchanged.
- [ ] At a 768 px and a 1024 px wide window, "Protein Rich" + "Air-fry" sit side by side without overlap or clipping; with the card forced to 170 px, the Site Badge stacks above the Diet Label.
- [ ] With the script on, the heart, card links, "Add to cart" and the +/− quantity buttons still work.
- [ ] After switching tabs, filters and sort, every visible **Card** still has its pill and moved badge.
- [ ] The home page and `/collections/all` cards get pills too.
- [ ] Second visit within 7 days: no product pages are requested; all pills appear from cache. "Clear kJ cache" makes the next visit request them again.
- [ ] A first visit never has more than 4 product-page requests in flight at once.
- [ ] Installs and runs in Violentmonkey and Tampermonkey on Firefox and on a Chromium-based browser.

## Open questions
None. All resolved in grilling on 2026-12-13; see ADRs 0001–0004 and the sections above.

## Notes
- The visual layout is sketched in `docs/mockup.md`. Live mockups were done by injecting HTML into the page in the Claude browser; nothing from them is kept.

## Dev/test environment (for testing only: never hard-code)
- Linux (CachyOS). The IKU site is open in the Claude desktop app's built-in browser for inspection.
