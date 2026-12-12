# IKU Meal Energy

Adds each product's per-serving energy and serving size to the product cards on the IKU website, so meals can be compared without opening every product page.

## Language

### On the IKU site

**Card**:
One product's tile in an IKU product grid (image, badges, heart, name, blurb, price, Add to cart). Only the site's menu-style cards count; search-result rows do not.
_Avoid_: tile, item, listing

**Product**:
Something IKU sells, with its own product page. A **Card** shows one **Product**.
_Avoid_: item, SKU

**Pack**:
One unit of a **Product** as the **Nutrition Panel** describes it. For multi-pack products the panel may describe a single unit (e.g. one sago cup of a 6-pack), and the **Pack** is that unit.
_Avoid_: package, container, box

**Nutrition Panel**:
The "Nutrition information" table on a **Product**'s page: energy per **Serving** and per 100 g/mL, plus **Servings per Pack** and **Serving Size** when given. It is written in several layouts.
_Avoid_: nutrition label, NIP, nutrition facts

**Serving**:
The portion the **Nutrition Panel**'s per-serving column refers to.
_Avoid_: portion

**Servings per Pack**:
How many **Servings** one **Pack** holds, as the **Nutrition Panel** prints it.

**Serving Size**:
The weight (g) or volume (mL) of one **Serving**, as the **Nutrition Panel** prints it. Without a unit it is grams.

**Site Badge**:
The site's own highlight label on a **Card**: "Best Seller", "New" or "Air Fryer".
_Avoid_: tag, label

**Diet Label**:
The site's dietary label on a **Card**, such as "Protein Rich", "High Fibre" or "Low Carb".
_Avoid_: badge

### Added by the script

**Serving Energy**:
The energy of one **Serving** in kJ, as the **Nutrition Panel** prints it, unless it is a **Panel Error**.
_Avoid_: kJ per serve, calories

**Pack Energy**:
The energy of a whole **Pack** in kJ: **Serving Energy** × **Servings per Pack**. Never multiplied by counts guessed from a **Product**'s title.
_Avoid_: total kJ, meal kJ

**Panel Error**:
A **Nutrition Panel** whose figures contradict each other, such as a per-serving energy that does not match its per-100 g energy × **Serving Size**.
_Avoid_: typo, bad data

**Energy Pill**:
The label the script adds to a **Card**, showing its **Serving Energy** and **Serving Size**, plus the **Servings per Pack** when there is more than one.
_Avoid_: badge, tag, chip

**Readable Product**:
A **Product** whose **Nutrition Panel** gives a per-**Serving** energy. Only these get an **Energy Pill**.
