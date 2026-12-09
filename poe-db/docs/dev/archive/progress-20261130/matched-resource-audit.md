# Matched resource checkpoint, 2026-11-26

H-020; private evidence: `research/lab/matched-resource-20261126`, helper `research/matched-resource-audit.mjs`. Four actual saved s1e source-to-seed pairs, selected before calculation; migrated corpus source is the pinned 3.30 author baseline, not an untouched historical XML. Request hashes, exact XML hashes, main groups, all skills/config/items/tree/masteries and engine outputs saved. Evaluation-use, not held-out/popularity evidence.

## Shared scenario and action scope

Eight exploratory calculations exposed PoB default conditions missing from XML. Eight corrected calculations remove explicit AND engine-default external conditions/charges/ailment stacks/Spectre buffs/aura toggles, disable equipped flask slots and remove custom modifier blocks. `provider-contract.mjs` supplies the shared conservative intervention. Intrinsic gem/item/tree effects remain conditional: this is a conservative comparison, not proof of every provider's uptime. Engine defaults such as cooldown bypass still require action-specific scope review.

Main action uses continuous PoB; upstream trigger/attack, simultaneous utility upkeep, summon replacement cadence, ramp/burst and combat recovery remain unknown. Life/ES action costs are zero in these eight calculations; this does not certify whole-rotation sustain. Unparsed item lines remain unresolved (10–13 per calculation). Guardian author has socket warnings; Fireball has attribute warnings. No clean gameplay pass is claimed.

| Saved task | Author Mana/s | Adapted seed Mana/s | Diagnosis |
|---|---:|---:|---|
| Occultist Essence Drain | -95.29 | -95.87 | deficit predates adaptation; continuous casting is a stress assumption for DoT upkeep |
| Guardian Skeletons | +37.30 | -77.50 | author attack/minion architecture becomes Summon Skeletons; player attack leech no longer pays summon casting |
| Slayer Cyclone | +30.14 | -98.24 | level trim removes Life and Mana Leech node 36704; proven adaptation regression |
| Elementalist Fireball | +69.77 | -8.55 | main/support arrangement and cast rate change; attribute warnings and item-granted supports prevent simple strength comparison |

All eight can pay one selected action in this scenario. Guardian's original reported 32<45 failure is not reproduced for this first source under the shared intervention; do not generalize to its second source or raw scenario. Items are identical within each pair; removed tree nodes and exact main/support changes are in snapshots. Strong support validity is not established merely by `applied_supports`: e.g. nominal Bonechill in Essence Drain needs a damage-relevance check.

## Final-stage identity and bounded repair

Occultist has no final. Guardian, Cyclone and Fireball workflow refinement requests point to scratch prototypes, not these seeds: final stays null, with explicit request-path evidence. Do not attach unrelated workflow finals to a seed.

One bounded Cyclone repair preserves the author's mana recovery node and removes another leaf, retaining the seed's five supports and all items. PoB: Mana +105.317/s, event cost 5 / payable pool 121, 118/118 passive points, no disconnected nodes. Saved `slayer-bounded-repair.xml` and calculation JSON. This is a repaired seed stage, not the historical s1e final or a gameplay certification.

General fix: level trimming preserves explicit mana leech, on-hit, regeneration and cost-reduction nodes; if insufficient removable leaves remain, the existing budget gate rejects the short trim. No skill exception list, no changes to source XML or personal main. Regression tests cover preservation and honest short trim.

Provider normalization has regressions for implicit Sacrifice/Spectre defaults and custom modifier blocks overriding the legacy customMods input. It is used for this audit; generator-wide provider validation remains partial.

Next: frozen S1f scoreboard with committed prediction, then inspect second Guardian source/payment and support relevance before further bounded repairs. S3 strength remains pending; do not tune the consumed independent split.
