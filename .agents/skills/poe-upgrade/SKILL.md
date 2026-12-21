---
name: poe-upgrade
description: Compare concrete upgrades to an existing PoE 1 3.30 build using the same PoB baseline and scenario, including resource, defense, availability and cost tradeoffs.
---

Load the current build revision and baseline. Read [the comparison procedure](../../../poe-db/docs/BUILDING.md). Options: `agent.mjs <group> <op> --help`.

## Find candidates with tools, not by hand

- Gaps first: `analyze coverage <xml>` — each gap names the command that values it.
- Supports/uniques/anoints: `analyze candidates <xml> --kind K [--slot X] --plan`, then `analyze upgrades <xml> --auto <kind> [--budget 5div|300c]` (gain per chaos inside the budget, `next_tier`, `needs_price`).
- Tree: `design optimize <xml> --metric balanced|dps|ehp [--out new.xml]`.
- Rares: `item build|pool|check` (legal pool by base and ilvl; `--check <xml> --slot X` must show no unparsed modifiers); `item appraise --file item.txt [--check <xml> --slot X]`; `item acquire --xml <xml> [--slot S] [--variants N]` lists cheaper/stronger neighbours to test.

## Compare fairly

- One change at a time in a changes file (config, `replace_items`, `gem_levels`, `add_support`…); same engine, baseline hash and scenario — `pob compare` rejects mismatches.
- Read applied supports, engine warnings, resources, max hit, recovery, requirements — not only the damage delta.
- A change that forces others is a package: evaluate it as one run.
- A crafted item from `craftsim` is verified only after `craftsim export` + `pob run <xml> --changes {"replace_items":[…]}`.

## Prices

- `price status` first; `price refresh` only when the user wants current prices (network).
- Ranking prices in `analyze candidates|upgrades` and `design optimize`: `exact` (uniques, gems, currency, clusters), `estimated` (rares: base × affix-tier band), `unknown` (never 0). They rank options; they are not a confirmed budget.
- Confirmed kit price: `price ledger finalize` (base XML, `--alternatives` or `--plans`, `--quotes`, `--budget-chaos`, `--out`). Classes `exact`, `market_snapshot_confirmed`, `craft_upper_bound_confirmed`, `rule_confirmed` count as confirmed; `estimated`/`unknown` do not (see the table in `poe-build-design`). It writes `quote-requests.json` for every unknown component.
- Structural failure beats price: an impossible item stays failed whatever it costs. Never fill missing evidence with guesses.

Record the selected/rejected upgrade, reason, calculation IDs and remaining uncertainty with the revision guard.
