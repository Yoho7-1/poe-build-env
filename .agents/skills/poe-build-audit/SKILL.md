---
name: poe-build-audit
description: "Audit a local PoB build for PoE 1 3.30: verify scope, requirements, applied supports, configuration assumptions, resources and defense; use before trusting a guide or proposed build."
---

Follow [the audit procedure](../../../poe-db/docs/BUILDING.md). Options: `agent.mjs <group> <op> --help`.

## Import and scope

- `pob inspect <local-file>`; URLs are not downloaded implicitly. Saved `PlayerStat` numbers are claims until recalculated.
- Old standard trees: `pob migrate <old.xml> --save-xml <new.xml> --out <migration.json>`; keep the original, check node deltas and every tree count. Never use a `quarantined` reference or call a local migration the author's current build. Ruthless/historical inputs stay separate.
- Minion stats are not player stats; verify entity counts before totalling damage.

## Recalculate and read

- `pob run` with the imported config and an explicit stress scenario; `sustained`/`unbuffed` change only their listed flags.
- Read `engine_warnings`, unparsed item modifiers, applied supports, allocated points, resource cost vs recovery. A number can exist despite unmet requirements.
- For each important condition: source, magnitude, uptime, evidence. Compare max hit by type, recovery, DoT, series of hits; TotalEHP depends on the scenario.

## Content and stress

- `analyze report <xml> --md f.md` (map rares/bosses, PoB boss presets, map-mod sweep); `analyze encounter <xml> --enemy <type> --map-tier N --mods a,b` for the user's content. Map-mod `method` `translated`/`partial` is a model; `not_modelled` and `manual`/`risk` checks are open items. Boss life is unknown without `--enemy-life`.
- With a request file: `design robustness --xml <xml> --request <request.json> --budget-calcs N`; report `summary.overall`, `criteria` (`failed_in`, `unknown_in`), `missing_mandatory`, `export_valid`, then stress failures and `map_mods_to_avoid` as risks. `unknown` never passes.

## What carries the build

- `analyze ablate <xml> --md f.md`: tiers core/major/minor/negligible/removal_improves. Cite the tier, not "strong builds have it". Single removals are not additive — test packages in one run; `negligible` means only that measured metrics did not move.
- `analyze interactions <xml> --from <ablation.json>` for synergy/overlap; `build card <xml> --ablation <json> --save`; `lab import ablation <json> --build <id>`.
- Completeness: `analyze coverage <xml>`; basics vs corpus: `corpus norms --check <xml>` (warnings, not failures).

## Report

Separate a concrete failure, an unverified assumption and a supported result. Cite mechanic cards and calculation IDs. Unsupported mechanisms are reported as missing calculations, the hypothesis stays open. Save only compact findings and evidence in build state.
