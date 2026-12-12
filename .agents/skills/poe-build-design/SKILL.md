---
name: poe-build-design
description: Find and deliver the best PoE 1 3.30 Softcore builds for a user request (skill, class, playstyle, budget, defence) from real PoB-recalculated builds, then adapt the chosen one; also design a new build when the corpus has none.
---

Run `node poe-db/scripts/agent.mjs bootstrap` from the project root. Options of any command: `agent.mjs <group> <op> --help`. Unknown user preferences stay `null`: ask only when the answer changes the shortlist (budget, must-have skill or class, hardcore-style defence minimum).

## Main path: request → shortlist → package → adaptation

1. **Translate the request into flags** (English game terms):
   `design recommend [--text "<free words>"] [--skill <name>] [--ascendancy A,B] [--themes minion,totem,…] [--avoid t1,t2] [--budget 20div|3000c] [--priority balanced|boss_dps|ehp|weakest_max_hit|cost] [--max-buttons N] [--min-life N] [--min-ehp N] [--min-weakest-max-hit N] [--limit 8] [--verify 5]`
   - Themes: explosion, on_kill_explosion, minion, totem, trap, mine, brand, damage_over_time, poison, bleed, ignite, projectile, melee, spell, attack, channelling, fire, cold, lightning, chaos, physical.
   - With a budget the default priority is `cost`; otherwise `balanced`. `--verify K` recalculates the top K on the standard T16 map boss and rare (~5 s each) and re-ranks them; always verify before presenting a final top 3.
2. **Present the shortlist** (Russian text, English game terms): for each row skill + ascendancy, verified Boss DPS / weakest max hit / EHP, `price.low_divine` and `unpriced_parts`, `caveats`, source link. Say plainly: numbers are PoB calculations; price is a lower bound.
3. **Package the chosen build**: `design deliver --card <id> --out <new dir> [--budget …]` → `build.xml`, `pob-code.txt` (verified round trip), `ledger.json`, `delivery.json`, `guide-RU.md`. Read `delivery.json` → `steps.encounters`, `steps.price`, `steps.legality.items`, `steps.coverage.findings`; finish the guide (leveling, rotation, what to check in game) from these facts, not from memory.
4. **Adapt on request** (budget, defence, buttons, illegal items):
   - Whole-build adaptation with legalization of 3.30 items, repricing and robustness: `design workflow --request request.json --out <dir>` with `local_base_xml` = the delivered `build.xml` (request from `design request`; add `budget`, `minimum_requirements`).
   - Point changes: `analyze upgrades <xml> --auto supports|uniques --budget <N>c`, `design optimize <xml> --metric balanced|dps|ehp --out new.xml`, `item acquire --xml <xml> --slot S` for a rare.
   - Content risk: `analyze report <xml> --md f.md`, `design robustness --xml <xml> --request request.json`.

## Reading recommend output

| Field | Meaning |
|---|---|
| `metrics.card_dps` | PoB DPS under the author's config (often optimistic) |
| `verified.boss_dps`, `verified.weakest_max_hit` | standard T16 map boss / rare — compare builds with these |
| `price.low_chaos` | confirmed poe.ninja rows + `unique_variant_match`/`unique_floor` lines of other uniques; **rares and crafted flasks unpriced** |
| `legality.fail` | author items that cannot exist in 3.30 as written: must be replaced (workflow legalizes) |
| `caveats` | migration from 3.28/3.29, author config flags, mana not sustained |
| `population.excluded_by_reason` | why matches were dropped; relax the request when `matching` is small |

Fewer than 3 matches → `alternatives` lists relaxed requests (`same_skill_any_ascendancy`, `same_ascendancy_any_skill`, `without_themes`); offer them, or fall back to generation (below) when the user insists on the exact skill. Grow the corpus with `corpus add-url <pobb.in|pob.codes|pastebin>` or `corpus discover poebuilds` → `corpus add-list` (network, see AGENTS.md).

## Prices in a delivered kit (ledger)

| Class | Meaning |
|---|---|
| `exact` | user quote with dated v2 evidence ([contract](../../../poe-db/docs/dev/LOCAL-PRICES.md)) |
| `market_snapshot_confirmed` | dated poe.ninja row of the exact variant (unique, gem, Tattoo/Runegraft…), ≤ 7 days |
| `craft_upper_bound_confirmed` | rare or magic flask with a complete craft estimate (p90, `k` assumed); `deliver --craft` or workflow |
| `rule_confirmed` | price fixed by a rule (vendor gems) |
| `unique_variant_match` / `unique_floor` | recommend/deliver only: line of the variant named by the item text / cheapest line — a lower bound, not a confirmation |
| `estimated` / `unknown` | informational / missing — never 0, never a budget pass |

`inconsistent_currency_conversion`: do not merge Chaos and Divine. Never fill a missing price with a guess.

## Generation from scratch (fallback)

- `design candidates --request req.json` (skills × ascendancies, no engine) → `design workflow --request req.json --out <dir> --generation-calcs 40 --refinement-calcs 12` (minutes; generator + corpus seeds, legalization, refinement, ledger, robustness, RU guide).
- Read `report.json` stage statuses → `prototype_gate`, `coverage` → `budget` → `robustness.overall` → `guide-RU.md`. `prototype.xml` is an exact-state handoff; only a passed delivery gate plus robustness emits `selected.xml`/`certified`. `unknown` never passes.
- Manual design: causal chain skill → scaling → resource → defence → item/passive cost; `mechanic get <id> --related`, `corpus norms --check <xml>`, `analyze coverage <xml>`, `analyze progression <xml>`.

## Evidence and state

- PoB numbers are conditional: read `engine_warnings`, `unparsed_*`, applied supports, scenario config.
- User build state only through `build update|decision|calculate --expected-revision N`; hypotheses via `lab add/predict/resolve`; in-game results via `observe add`.
- Handoff to the user: chosen build, why it beats the alternatives on the request, price lower bound and unknowns, illegal items, next concrete test.
