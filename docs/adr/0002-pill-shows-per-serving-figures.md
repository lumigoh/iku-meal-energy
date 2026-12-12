# The Energy Pill shows per-serving figures, as printed

The original idea was to show the whole-pack total. We show **Serving Energy** and **Serving Size** instead (`2,080 kJ · 250 g`), add `per serving · N servings` when a **Pack** has more than one **Serving**, and put the **Pack Energy** in the tooltip. Per serving is what I eat in one sitting; the servings count still shows when a pack is bigger. For the ~70 single-serving meals the two numbers are the same anyway.

**Pack Energy** is **Serving Energy** × **Servings per Pack** as printed, never multiplied by a count read from the title. Multi-packs such as "Cacao Cocoa Sago Cup (6 Pack)" describe one unit in their panel, so their figures are for one cup, not six. Guessing counts from titles ("(6 Pack)", "Multi Pack", "Three Pack") would be wrong too often.

## Considered Options

- **Whole-pack total in the pill**: the original goal; dropped for per serving.
- **Toggle between per-serving and whole-pack**: rejected as unnecessary.
- **"×2" chip beside the pill**: rejected, reads like "double this".
