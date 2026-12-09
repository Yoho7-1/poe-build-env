---
name: poe-build-design
description: Design a new PoE 1 3.30 Softcore build using the local data, mechanics cards and PoB engine; use for choosing an architecture and planning progression, not just looking up an item.
---

Run `node poe-db/scripts/agent.mjs bootstrap` from the project root. Unknown user preferences stay `null`; ask only for constraints that change the pending choice. Read [the design procedure](../../../poe-db/docs/BUILDING.md) when constructing a candidate. Options of any command: `agent.mjs <group> <op> --help`.

## Main path: request → workflow

1. Build `request.json` with `design request --profile <build.json>` (or edit one): skill/ascendancy/priority/minimums/budget; unknowns stay null.
2. `design workflow --request request.json --out <new dir> --generation-calcs 40 --refinement-calcs 12` with `robustness.budget_calcs` set. It generates scratch and corpus-seeded prototypes, repairs strong rejected seeds, legalizes items for 3.30, refines, prices the delivered kit and runs robustness. Pass `local_base_xml` (1–4 XMLs) to refine existing prototypes instead.
3. Read in this order: `report.json` stage statuses → `prototype_gate` and `coverage` → `budget` (ledger, below) → `robustness.overall` → `price_tie_break` → in `generation/report.json`: `seed_repairs`, `rare_replacement` (what was swapped and its `strength_cost`) → `guide-RU.md`, `quote-requests.json` (`feasibility_actions`).
4. `prototype.xml` is an exact-state handoff, not `selected.xml`. Only the delivery gate plus completed passing robustness emits `selected.xml` and `certified`. `unknown` never passes; `partial` on a limit is not a pass.

## Prices in the delivered kit (ledger)

Every component gets one class; sums and blockers come from these:

| Class | Meaning |
|---|---|
| `exact` | user quote with dated v2 evidence ([contract](../../../poe-db/docs/dev/LOCAL-PRICES.md)) |
| `market_snapshot_confirmed` | dated poe.ninja row of the exact variant (unique, gem, Tattoo/Runegraft…), ≤ 7 days |
| `craft_upper_bound_confirmed` | rare or magic flask with a complete craft estimate: p90 upper bound, `k` assumed, flagged in the guide |
| `rule_confirmed` | price fixed by a rule (vendor gems) |
| `estimated` / `unknown` | informational / missing — never 0, never a budget pass |

- Market: explicit league/platform constrain it; when both are null the ledger uses the local price database market (`pricing_context`). User quotes need an explicit market.
- Incomplete craft estimates (`no_success_in_episodes`, `low_sample`, `structure_unknown`, influence/fracture, bounds above the Mirror price) stay `unknown` with reasons.
- `inconsistent_currency_conversion`: do not merge Chaos and Divine.
- Never fill a missing price with a guess or a base-price multiplier.

## Manual design (when workflow is not enough)

- Causal chain: skill behaviour → applicable scaling → resource supply → defence layers → item and passive costs. Record competing hypotheses and why one is chosen.
- Mechanics: `mechanic get <id> --related`; `mechanic taxonomy --search <stat>` shows whether PoB calculates a stat.
- Basics from real builds: `corpus norms --ascendancy A --skill-tag attack|spell|minion`, `corpus norms --check <xml>`; `corpus principles` gives hypotheses, not rules.
- Search: `design generate` (scratch + `--seed both`), `design optimize <xml>` (PoB-measured node swaps under defence constraints).
- Items: check `availability` before making an item mandatory; `item acquire --xml <xml> [--slot S]` shows what a rare is made of; `craftsim` is a model with stated assumptions, not acquisition proof.
- Completeness: `analyze coverage <xml>` (unspent points, masteries, sockets, flasks, anoint, eldritch implicits, open affixes, Pantheon, curse, free mana).
- Stages: `analyze progression <xml>` for every tree/item/skill set; `analyze report` for maps and bosses.
- Stress: `design robustness --xml <xml> --request <request.json> --budget-calcs N` — only mandatory scenarios decide `overall`; other failures are reported as risks.

## Evidence and state

- Ledger first: `lab add --type hypothesis`, `lab predict` before a test, `lab resolve` + `lab evidence` after; every write takes `--expected-revision`. Never edit a prediction after its outcome; rejected candidates are `failure` with a reason.
- Build state only through the CLI: `build update|decision|calculate --expected-revision N`; read the revision right before writing.
- PoB numbers are conditional: read `engine_warnings`, `unparsed_*`, `applied_supports`, scenario config. In-game results: `observe add`, `observe compare`.
- Handoff: decisions, open questions, next concrete test.
