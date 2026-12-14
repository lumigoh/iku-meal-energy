# Development history: Issues and pull requests #1–#25

The project was developed in a private repository. Before it went public on 2026-12-14, its history was rewritten so that every commit holds only cut-down test fixtures (no IKU page copy; see `test/fixtures/README.md`). The Issues and pull requests could not move with it: GitHub can't transfer Issues from a private repository to a public one, or pull requests at all.

They are archived here instead, one file per number, with their text as written and their original dates. In commit messages up to 2026-12-14, `#1`–`#25` mean these items, not this repository's Issues and pull requests with the same numbers. Commit IDs quoted in them are from the private history: the map below gives the matching commit here.

| # | Type | Title | Opened | Closed / merged |
|---|---|---|---|---|
| [1](01.md) | Issue | M0: Scaffold, scripts/check, CI | 2026-12-12 | 2026-12-13 (closed) |
| [2](02.md) | Issue | M1: Read the Nutrition Panel | 2026-12-12 | 2026-12-13 (closed) |
| [3](03.md) | Issue | M2: Correct Panel Errors | 2026-12-12 | 2026-12-13 (closed) |
| [4](04.md) | Issue | M3: Format the pill and tooltip | 2026-12-12 | 2026-12-13 (closed) |
| [5](05.md) | Issue | M4: Loader and cache | 2026-12-12 | 2026-12-13 (closed) |
| [6](06.md) | Issue | M5: Pills on cards (page load) | 2026-12-12 | 2026-12-13 (closed) |
| [7](07.md) | Issue | M6: Keeping up with the page | 2026-12-12 | 2026-12-13 (closed) |
| [8](08.md) | Issue | M7: Move and rename Site Badges | 2026-12-12 | 2026-12-13 (closed) |
| [9](09.md) | Issue | M8: Cross-browser sign-off and v1.0.0 | 2026-12-12 | 2026-12-14 (closed) |
| [10](10.md) | Pull request | chore: bootstrap repo tooling | 2026-12-12 | 2026-12-12 (merged) |
| [11](11.md) | Pull request | M0: Scaffold, scripts/check, CI | 2026-12-12 | 2026-12-13 (merged) |
| [12](12.md) | Pull request | M1: Read the Nutrition Panel | 2026-12-13 | 2026-12-13 (merged) |
| [13](13.md) | Pull request | feat: correct Panel Errors (M2) | 2026-12-13 | 2026-12-13 (merged) |
| [14](14.md) | Pull request | feat: format the pill and tooltip (M3) | 2026-12-13 | 2026-12-13 (merged) |
| [15](15.md) | Pull request | feat: loader and cache (M4) | 2026-12-13 | 2026-12-13 (merged) |
| [16](16.md) | Pull request | feat: pills on cards at page load (M5) | 2026-12-13 | 2026-12-13 (merged) |
| [17](17.md) | Pull request | M6: keep up with the page (observer and loop rules) | 2026-12-13 | 2026-12-13 (merged) |
| [18](18.md) | Pull request | M7: Move and rename Site Badges | 2026-12-13 | 2026-12-13 (merged) |
| [19](19.md) | Pull request | M8: Cross-browser sign-off and v1.0.0 | 2026-12-13 | 2026-12-14 (merged) |
| [20](20.md) | Issue | Fix review findings in 1.0.0 (stuck pill, drink units, stale pill, refetching failures) | 2026-12-14 | 2026-12-14 (closed) |
| [21](21.md) | Pull request | Fix review findings in 1.0.0 (1.0.1) | 2026-12-14 | 2026-12-14 (merged) |
| [22](22.md) | Issue | Prevent stale energy pills on repointed and cloned cards in 1.0.2 | 2026-12-14 | 2026-12-14 (closed) |
| [23](23.md) | Pull request | Fix stale energy pills on repointed and cloned cards in 1.0.2 | 2026-12-14 | 2026-12-14 (merged) |
| [24](24.md) | Issue | Cut fixtures and update the README for a public repo | 2026-12-14 | 2026-12-14 (closed) |
| [25](25.md) | Pull request | Cut fixtures and update the README for a public repo | 2026-12-14 | 2026-12-14 (merged) |

## Commit map

Private history → this repository, for every commit on `main` up to the move. Only the test fixtures differ between each pair.

| Private | Here | Subject |
|---|---|---|
| `dede310` | `dede310` | docs: brief and docs-phase rules |
| `0c3087c` | `0c3087c` | docs: grill brief into decisions, glossary, ADRs and mockup |
| `16394bb` | `16394bb` | docs: PLAN and ACCEPTANCE drafts |
| `b9be03b` | `b9be03b` | docs: apply plan review round 1 |
| `6f9eafc` | `6f9eafc` | docs: apply plan review round 2 |
| `44f16fc` | `44f16fc` | docs: apply plan review round 3 |
| `f932d91` | `f932d91` | docs: apply plan review round 4 |
| `18ccd03` | `18ccd03` | chore: bootstrap repo tooling |
| `1c1ff45` | `d8fb490` | Merge pull request #10 from lumigoh/chore/bootstrap |
| `27c79e2` | `10a46d3` | chore: M0 scaffold, scripts/check, CI |
| `272a60c` | `4638287` | Merge pull request #11 from lumigoh/chore/1-m0-scaffold |
| `4879852` | `a2db1d6` | feat: read the Nutrition Panel (M1) |
| `3fd4911` | `316c7af` | Merge pull request #12 from lumigoh/feat/2-read-nutrition-panel |
| `f93e9a4` | `ff97beb` | feat: correct Panel Errors (M2) |
| `412b1eb` | `45bca4e` | Merge pull request #13 from lumigoh/feat/3-correct-panel-errors |
| `428b025` | `84a25d1` | feat: format the pill and tooltip (M3) |
| `771e2a3` | `cd36135` | Merge pull request #14 from lumigoh/feat/4-format-pill-tooltip |
| `693a7ec` | `0376e1e` | feat: loader and cache (M4) |
| `9d92dff` | `6364dd6` | Merge pull request #15 from lumigoh/feat/5-loader-cache |
| `a1a15af` | `b2a9cc2` | feat: pills on cards at page load (M5) |
| `9355fd2` | `68e8310` | Merge pull request #16 from lumigoh/feat/6-pills-on-cards |
| `b3fb736` | `03cc41a` | feat: keep up with the page (M6) |
| `f7152cb` | `bf7e7fd` | Merge pull request #17 from lumigoh/feat/7-keep-up-with-page |
| `94f267b` | `d595c81` | feat: move and rename Site Badges (M7) |
| `53a7a46` | `99ad88c` | fix: address the M7 code review (badge edits, row removal, rename) |
| `15e28e8` | `3949be3` | Merge pull request #18 from lumigoh/feat/8-move-rename-badges |
| `ef8ebea` | `10459e6` | chore: release 1.0.0 and finish the README (M8) |
| `b0e28f1` | `f1fd94b` | docs: address the M8 review in the README |
| `a42731d` | `26f4740` | docs: fix the A5 request-blocking step for current browsers |
| `d41a5cd` | `eab7137` | fix: address the 1.0.0 review (stuck pill, drink units, stale pill, refetching failures) |
| `b50f41d` | `cec7816` | docs: say search results get no Energy Pill |
| `85f212b` | `7985d54` | chore: release 1.0.1 |
| `ac69656` | `f5dff7f` | Merge pull request #19 from lumigoh/chore/9-v1-signoff |
| `35c86f0` | `1c340ab` | Merge pull request #21 from lumigoh/fix/20-review-fixes |
| `0717817` | `3a97cff` | Fix stale energy pills on repointed and cloned cards for 1.0.2 (#22) |
| `34a08cb` | `dc74a13` | Merge pull request #23 from lumigoh/fix/22-stale-card-pills |
| `9b0619d` | `a8b32af` | test: cut fixtures down to what the tests read, for a public repo |
| `3927b14` | `35484fb` | docs: install and update from the public raw URL |
| `4e5f5dc` | `9be0965` | docs: BRIEF and PLAN describe the public repo |
| `bb4faba` | `5ac6e78` | Merge pull request #25 from lumigoh/chore/24-public-fixtures |
