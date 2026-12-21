---
name: poe-build-design
description: Build a new PoE 1 3.30 Softcore build from scratch for a user request (main damage skill gem; optional class/ascendancy, required keystones/notables, budget, priority) with the local generator and PoB, and deliver it play-ready; corpus builds are hints and a strength yardstick, never the answer.
---

Run `node poe-db/scripts/agent.mjs bootstrap` from the project root. Options of any command: `agent.mjs <group> <op> --help`. The lab designs the build itself; never hand the user a corpus/internet build as the result.

## Main path: skill → request → generation → package

1. **Request.** The basis is the active gem that deals the damage (English name). Everything else is optional; unknowns stay `null`, ask only when the answer changes the search.
   `design request --skill "<gem>" [--ascendancy A,B] [--require-node "Keystone,Notable"] [--budget 20div|3000c] [--priority balanced|boss_dps|ehp|weakest_max_hit|cost] [--themes t1,t2] [--level N] [--map-tier N]` → save `request` as `request.json`; add `minimum_requirements`, `mandatory`, `buttons.max` if the user stated them.
   - No ascendancy: the lab chooses up to 3 (corpus use of the skill, then node score; listed in `assumptions`). A required ascendancy notable names its ascendancy.
   - `required_nodes`: keystones/notables (tree or ascendancy) the tree must allocate; unknown names fail early.
   - Transfigured variants (`Cyclone of Tumult`) of the named gem are tried on the finished build and kept when PoB shows a gain (layer `main_variant`, prototype `main_variant_of`). `--no-transfigured` (`transfigured: false`) only when the user wants the named gem itself; a named variant is always exact.
   - Default priority `balanced` = geometric mean of boss DPS and EHP.
2. **Hints (seconds, optional to show):** `design hints --skill "<gem>" [--ascendancy A]` — what corpus builds of the skill use (supports, keystones, notables, uniques per slot). `own` = builds of the skill itself, `share` also counts similar skills; `yardstick` = fair strength reference (corpus builds on the generator's configuration, author conditions reset; `weak_reference` = fewer than 3 own builds; `null` → run `corpus yardstick`). Never compare a prototype with the author's DPS in a card. The generator applies hints itself.
3. **Generate:** `design workflow --request request.json --out <new dir> --generation-calcs 600 --refinement-calcs 24` (minutes; run in background). Scratch prototypes per ascendancy: hint-ordered support probes, hint-weighted tree, keystone probes, masteries, cluster, auras/curse, mana/attribute repair, legalization, refinement, ledger, robustness. Corpus seeds are off by default (`--seed` exists only for research).
   - For a bounded post-generation local search, add `optimization: {"enabled": true, "metric": "balanced", "rounds": 1, "keep": 0.97, "phases": ["tree", "supports", "items"], "max_swaps": 2, "limit": 12}` to the request. The workflow writes `optimization/optimized.xml` and its PoB report separately. It is a candidate for a fresh workflow and robustness pass, not an automatic certification.
4. **Read** `report.json` stage statuses → `prototype_gate`, `coverage` → `budget` (ledger) → `robustness.overall` → in `generation/report.json`: failures and `layers` per prototype. `prototype.xml` is an exact-state handoff; only a passed delivery gate plus robustness emits `selected.xml`/`certified`. `unknown` never passes.
5. **Package:** `design workflow --request request.json --out <new dir> --deliver` packages the exact selected prototype into `<new dir>/delivery`. The explicit alternative is `design deliver --xml <dir>/prototype.xml --out <new dir> --request request.json --progression` → `build.xml`, `pob-code.txt` (verified round trip), encounters, optional `progression.json`/`progression.md`, `ledger.json`, legality, `guide-RU.md`. Use `--progression-plan` when stage definitions are needed without PoB calculations. Finish the guide (rotation, what to check in game) from these facts.
6. **Improve if weak** (compare with the `design hints` yardstick): `design optimize <xml> --metric balanced --out new.xml`, `analyze upgrades <xml> --auto supports|uniques --budget <N>c`, `item acquire --xml <xml> --slot S`; re-run `design workflow` with `local_base_xml` = the improved XML to legalize and reprice.

## Prices in the delivered kit (ledger)

| Class | Meaning |
|---|---|
| `exact` | user quote with dated v2 evidence ([contract](../../../poe-db/docs/dev/LOCAL-PRICES.md)) |
| `market_snapshot_confirmed` | dated poe.ninja row of the exact variant (unique, gem, Tattoo/Runegraft…), ≤ 7 days |
| `craft_upper_bound_confirmed` | rare or magic flask with a complete craft estimate (p90, `k` assumed) |
| `rule_confirmed` | price fixed by a rule (vendor gems) |
| `unique_variant_match` / `unique_floor` | deliver only: line of the variant named by the item text / cheapest line — a lower bound |
| `estimated` / `unknown` | informational / missing — never 0, never a budget pass |

`inconsistent_currency_conversion`: do not merge Chaos and Divine. Never fill a missing price with a guess.

## Manual design (when the generator is not enough)

- Causal chain: skill behaviour → applicable scaling → resource supply → defence layers → item and passive costs; record competing hypotheses (`lab add`, `lab predict` before the test).
- `mechanic get <id> --related`; `mechanic taxonomy --search <stat>` (does PoB calculate it); `corpus norms --check <xml>`; `analyze coverage <xml>`; `analyze report <xml> --md f.md`; `design robustness --xml <xml> --request request.json`.

## Evidence and state

- PoB numbers are conditional: read `engine_warnings`, `unparsed_*`, applied supports, scenario config.
- User build state only through `build update|decision|calculate --expected-revision N`; in-game results via `observe add`.
- Handoff to the user: the built build, why it fits the request, metrics vs the corpus yardstick, price and unknowns, next concrete test.
