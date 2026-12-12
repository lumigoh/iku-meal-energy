# Correct Panel Errors, using Calories to decide which figure is wrong

Some IKU panels contradict themselves. When per-serving kJ and kJ/100 g × **Serving Size** differ by more than 10%, the Calories figure decides which one is wrong. If Calories match the calculated kJ, we use the calculated kJ. If they match the printed kJ, we keep the kJ and work out the serving size from it. With no Calories, we keep the printed kJ and work out the serving size. The tooltip notes the correction; the pill shows no marker.

Calories "agree" with a kJ figure when the per-serving Calories × 4.184 is within 10% of it, the same tolerance as the error test. If the Calories agree with both figures or with neither, we treat the panel as having no Calories: keep the printed kJ and work out the serving size.

Always trusting the calculated kJ would be wrong two times out of three. On 2026-12-13: Maple Kick (printed 2852 kJ, should be 852: the kJ was wrong), IKU Protein Mix Snacks (serving "360" g, should be 40 g: the size was wrong) and Immunity Shot (Three Pack) (serving "300 mL", should be 50 mL: the size was wrong).

## Considered Options

- **Show as printed**: rejected, shows a 3× overestimate for Maple Kick.
- **Show as printed with a "⚠" marker**: rejected in favour of correcting.
- **Always swap in kJ/100 g × serving size**: rejected, gives 8,028 kJ for the Protein Mix and 582 kJ for the Immunity Shot.
