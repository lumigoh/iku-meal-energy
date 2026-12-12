# IKU Meal Energy: Brief

> Source of truth for *what* we're building and *why*. Decisions about *how* go in `docs/adr/`.

## Goal
A userscript for the IKU website (eatiku.com.au) that shows the kJ value of each meal on or near the meal's card in the menu. The value is the total for the entire meal (whole pack), not just per serving. It is for me, choosing meals while browsing the menu.

## Background
The IKU menu cards show image, badges, name, blurb and price, but no energy. The kJ figures only appear in the "Nutrition information" panel on each product page, so comparing meals means opening every product. The panel gives energy per serving and per 100 g, plus "Servings Per Pack". The whole-meal total is not shown directly.

Original request (my wording):
> I want to create a userscript for IKU that shows the kJ values of each meal (total in entire meal, not just per serving) on or near the icons of each meal in the menu. See screenshot for where the value could potentially go.

The screenshot is a menu card ("Rich Mushroom & Super Spinach Fettuccine", $12.95). A spot is circled in the top-right corner of the image, just below the heart (favourite) icon.

No reference code: built from scratch.

## Users and main use cases
- Me, browsing the IKU menu (e.g. `/collections/build-your-own-pack`) in a desktop browser with a userscript manager, comparing meals by total energy before adding them to the cart. Every time I order.

## Must-haves
- On each meal card in the menu, show the meal's total energy in kJ (whole pack, not per serving).
- The value sits on or near the card's image icons; the candidate spot is the top-right of the image, under the heart icon (see Background).
- Total = energy per serving × servings per pack, taken from the product's own nutrition data. (Data source and parsing approach: see Open questions.)
- Cards for products with no nutrition data (gift cards, bundles/sets) show nothing or a clear "n/a", and never a wrong number.
- The site keeps working as before: favourite, add to cart, links and layout are not broken.

## Non-goals
- Other nutrients (protein, fat, Cal…) unless decided otherwise in grilling.
- Editing the cart or ordering on my behalf.
- Mobile browsers (unless decided otherwise).

## Constraints
- Runs as a userscript (Tampermonkey / Violentmonkey style) on eatiku.com.au only.
- Only reads public pages of the site the user is already on; sends no data anywhere else.
- No hard-coded product lists or kJ values: everything is read from the live site.
- Licence, build tooling and dependencies: see Open questions.

## Reference material
- No reference code.
- Live site: https://eatiku.com.au/collections/build-your-own-pack (Shopify store `ikuwholefood.myshopify.com`; about 190 product links on that page, including sets and a gift card).
- Product pages hold a "Nutrition information" panel. Observed on `/products/rich-mushroom-super-spinach-fettuccine`: "Servings Per Pack 1, Serving Size 400 [g]", Energy 2410 kJ per serving, 602 kJ per 100 g. The page also has JSON-LD with "Serving size": "400 g".
- Shopify `/products/<handle>.js` JSON does **not** contain the kJ figures (description has no kJ), so the data has to come from the product page HTML or another endpoint.

## Done looks like
Each line is a pass/fail check.
- [ ] On `/collections/build-your-own-pack`, every meal card whose product page has a nutrition panel shows a kJ value.
- [ ] For a sample of at least 5 meals, including one with more than 1 serving per pack, the shown value equals per-serving kJ × servings per pack from the product page.
- [ ] Rich Mushroom & Super Spinach Fettuccine shows 2410 kJ (1 serving × 2410 kJ), as long as the site's figures are unchanged.
- [ ] Gift card and set/bundle cards show no number, or "n/a".
- [ ] With the script on, the heart icon, "Add to cart" and card links still work.
- [ ] The value appears on cards loaded later (infinite scroll / filters / "load more"), if the menu has them. (needs a check: does the menu load cards dynamically?)
- [ ] The script does not make the menu noticeably slow. (needs a check: define a threshold, e.g. max concurrent requests or time to show all values)

## Open questions
For /grill-with-docs to resolve. Each answer becomes an ADR or a line above.
- Which menu pages should it run on: only `/collections/build-your-own-pack`, all `/collections/*`, the home page, search results, the cart?
- Data source: fetch each product page and parse the nutrition panel, or is there a cleaner source (a section render, JSON-LD, metafields)? How robust must the parsing be to wording changes?
- Caching: cache kJ per product (e.g. in GM storage / localStorage) and for how long? How to invalidate when IKU changes a recipe?
- Request strategy: fetch all cards up front, only visible cards, or on hover? Concurrency limit to stay polite to the site?
- Exact placement and look: under the heart icon as in the screenshot, as a badge like "Best Seller"/"Protein Rich", or near the price? Format ("2410 kJ", "2,410 kJ", also Cal)?
- What to show while loading and on errors.
- Products with several variants or sizes: which servings count is used?
- Should per-serving kJ or kJ per dollar also be shown (e.g. on hover)?
- Which userscript managers and browsers must it support? (Tampermonkey, Violentmonkey; Firefox, Chrome?)
- Plain single `.user.js` file, or a build step (TypeScript, bundler)? Tests: how to test parsing without hitting the live site (saved fixture pages)?
- Licence, and whether to publish it (GreasyFork, GitHub) with update URLs.
- Does the "Servings Per Pack" ever differ from 1, and is it ever missing or written differently?

## Notes
- The menu card markup (badges like "Best Seller", "Protein Rich", heart icon, "Add to cart") will decide where the value can be injected; inspect it during grilling.

## Dev/test environment (for testing only: never hard-code)
- Linux (CachyOS). The IKU site is open in the Claude desktop app's built-in browser for inspection.
- Userscript manager and browser for real use: to confirm.
