# Card mockup

Sketches of a **Card** image with the script running. See ADR 0002 (pill contents) and ADR 0003 (layout).

## Single serving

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

## More than one serving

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

## Corrected Panel Error (tooltip)

```
  Per serving: 852 kJ · 40 g
  Whole pack: 3 servings = 2,556 kJ · 120 g
  Corrected: panel says 2,852 kJ per serving
```

## Badges don't fit side by side (fallback)

```
┌────────────────────┐
│ (2,410 kJ · 400 g) │
│      [ photo ]     │
│ (Air-fry)          │
│ (Protein Rich)     │
└────────────────────┘
```

## States

| Situation | Pill |
|---|---|
| Loading | `… kJ` |
| Product page failed to load | `? kJ`, reason in tooltip |
| Panel has kJ figures the script can't read | `? kJ`, "Couldn't read the nutrition panel" |
| No panel, or a panel with no figures | no pill |
