# Read nutrition figures from product-page HTML

Shopify's product JSON (`/products/<handle>.js`) has no nutrition figures; the **Nutrition Panel** only exists in each product page's HTML, as loosely formatted text in at least four layouts. We fetch each product page and parse that text, at most 4 requests at a time, and cache the result per product for 7 days. Parsing free text is brittle, so a panel that mentions kJ but can't be read shows "? kJ" instead of disappearing, and the parser is tested against saved copies of real pages.

## Considered Options

- **Shopify product JSON / `.js` endpoint**: rejected, no nutrition data.
- **Hard-coded table of kJ values**: rejected, goes stale with every recipe or menu change.
