# Test fixtures

Cut-down copies of IKU's pages, for tests only. The repo is public, so they hold only what the tests read: no product descriptions, reviews, images or other IKU copy (PLAN §8). Every fixture was cut down on 2026-12-14 (#24); the cut changed no test result.

Never edit a fixture once it's committed. When IKU changes a layout, capture a new one and add a row here.

## Product pages (`products/`)

Raw server HTML, as `fetch` sees it: never "Save page as" or an `outerHTML` copy, which include markup the site's scripts add.

To add one:

```bash
curl -sL https://eatiku.com.au/products/<handle> -o /tmp/<handle>.html
node scripts/trim-fixture.mjs /tmp/<handle>.html test/fixtures/products/<handle>.html
```

`scripts/trim-fixture.mjs` keeps the `link[rel=canonical]` and `meta[property="og:type"]` tags from `<head>`, copied as strings, and inside `<main>` only the block holding the Nutrition Panel: the parent of each heading that starts with "Nutrition" (the panel heading, the table and the allergen advice). A page without one keeps an empty `<main>`. It refuses a page it can't cut safely (kJ figures with no such heading, or a block over 40 KB): cut that one by hand. The file name is the product handle. The F5 lint reads handles and kJ figures from every file here, so none of them can be hard-coded in the script.

If curl gets `429 local_rate_limited` (`Retry-After: 60`), slow down. A VPN made it much worse on 2026-12-13: on a normal connection, 12 requests a minute were fine.

**Product-identity marker** (for the M4 loader): `link[rel=canonical]`, whose `href` path is `/products/<handle>`. All 63 product pages captured on 2026-12-13 had it, including the gift card, merch and curated sets. They also all had `meta[property="og:type"][content="product"]`, but that doesn't name the product, so the canonical link is the check.

### Real

All captured on 2026-12-13 from `https://eatiku.com.au/products/<handle>` with `curl -sL`.

| File (handle) | Product | Layout | Covers |
|---|---|---|---|
| `rich-mushroom-super-spinach-fettuccine.html` | Rich Mushroom & Super Spinach Fettuccine | 1 | Serving Size with no unit; G2 |
| `chunky-pumpkin-tempeh-pie.html` | Chunky Pumpkin & Tempeh Pie | 2 | layout 2 with Calories |
| `bonsoy-1l.html` | Bonsoy 1L | 3 | mL, 5 servings, no Calories |
| `glow-green.html` | Glow | 4 | layout-4 juice, no Calories |
| `beetroot-and-red-cabbage-pickled.html` | Pickled Beetroot and Red Cabbage | 2 | fractional servings (12.5) |
| `calming-chickpea-korma-to-share.html` | Calming Chickpea Korma – To Share | 1 | 2 servings; G3 |
| `cacao-cocoa-sago-cup-6-pack.html` | Cacao Cocoa Sago Cup (6 Pack) | 2 | panel describes one cup: 1 serving (B4) |
| `maple-kick-snack-mix.html` | Maple Kick Snack Mix | 1 | Panel Error: printed kJ wrong (M2) |
| `iku-protein-mix-snacks.html` | IKU Protein Mix | 1 | Panel Error: serving size wrong (M2); panel says 1 serving |
| `immunity-shot-three-pack.html` | Immunity Shot (Three Pack) | 4 | Panel Error: serving size wrong, no Calories (M2); decimal kJ |
| `the-real-food-club-cap.html` | The Real Food Club Cap | — | merch: no panel → `none` |
| `iku-gift-card.html` | IKU Gift Card | — | no panel → `none` |
| `real-food-reset.html` | Real Food Reset | — | curated set: no panel → `none` |
| `multi-pack-mix-juice.html` | Multi Pack Mix Juice | — | heading, no figures → `none` |

### Synthetic

Each is a copy of a real fixture above with one edit. Each one must read as `unreadable`.

| File | Made from | Edit |
|---|---|---|
| `synthetic-unrecognised-layout.html` | Fettuccine | The Energy table row moved above the "Servings Per Pack" row. |
| `synthetic-partial-match.html` | Fettuccine | An extra row after Energy: "Energy from fat", 900 kJ, 225 kJ. |
| `synthetic-out-of-bounds.html` | Fettuccine | Per-serving energy cell `2410` → `99,999`. |
| `synthetic-renamed-heading.html` | Fettuccine | Heading "Nutrition information: …" → "Nutrition facts: …". |
| `synthetic-no-size.html` | Chunky Pumpkin & Tempeh Pie | Header cell "Per Serving 290g" → "Per Serving". |

## HAR (`har/`)

Hand-made, not exported from a browser: it has no cookies and only `example.test` and `other.test` hosts. Real HAR exports stay out of the repo (`.gitignore`).

| File | Used by | Contents |
|---|---|---|
| `inflight.har` | `test/har-inflight.test.mjs` (M4) | Host `example.test`. Five counted `/products/<handle>` fetches, with at most 3 in flight; `d` starts exactly when `a` ends. Seven uncounted requests overlapping `a`–`c`: `/cdn/shop/products/x.jpg`, `/products/x.js`, `/products/x/reviews`, `other.test/products/x`, `/products/y` with `Sec-Purpose: prefetch`, `/products/z` with `Purpose: prefetch`, and a `document` load of `/products/w`. The tool prints `requests=5 max_inflight=3`. |

## Cards (`cards/`)

Unlike product pages, cards are processed in the live page, so this fixture is the **rendered** DOM (after the site's own scripts ran, e.g. the wishlist heart), not server HTML. Captured 2026-12-13 in a browser with no userscript running: the product grid's `outerHTML`, trimmed to the cards below in their own sections. The copy was checked byte-for-byte against the page (SHA-256 of the grid). Line endings are LF. Then cut down for the public repo (#24): every `p.byp-card__desc` blurb emptied and every `src` and `data-src` value blanked, so the file has no IKU copy or image links. The tests read neither. Cut a new card fixture the same way.

| File | Contents |
|---|---|
| `byop.html` | **Real** grid of `/collections/build-your-own-pack`, 10 cards: Miso Soba Protein Bowl (`New`, Protein Rich), Shiitake Udon (empty badges container), Crispy Tofu Katsu Curry (`Air Fryer`, Protein Rich), Rich Mushroom & Super Spinach Fettuccine (`Best Seller`, Protein Rich), Smoky Pinto Enchiladas (`Air Fryer`, no Diet Label), Calming Chickpea Korma – To Share (`New`, no Diet Label), Maple Kick Snack Mix, Cacao Cocoa Sago Cup (6 Pack), Bonsoy 1L, The Real Food Club Cap (merch). **Synthetic** (`[data-fixture="synthetic-no-badges-container"]`): the Bonsoy card with its `.byp-card__badges` container removed; every live card has one, empty or not. **Real** search-result row: the first row of `/search?q=korma` (`div.product-card.product-card--list`, not a Card). |

On 2026-12-13 all 93 BYOP cards had a `.byp-card__badges` container (70 empty), Site Badges were only `New`, `Best Seller` and `Air Fryer` (`Air Fryer` uses the `byp-badge--new` class), and 7 products appeared in two sections.
