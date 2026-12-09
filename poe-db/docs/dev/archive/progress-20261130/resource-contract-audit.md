# Resource contract audit — 26.11.2026

## Scope and evidence

User withdrew the universal 2/s assumption during this session. Default resource metrics now use continuous PoB cost and recovery in the same context. An explicit lower use rate remains a scenario assumption, not a gameplay observation. Continuous placement/summoning spam can overestimate actual upkeep; channel ticks and triggers cannot inherit a player-button cap. No claim of universal resource correctness or game verification.

Pinned `CalcOffence.lua` defines each `*LeechGainRate` as `*LeechRate + *OnHitRate`. The shared model added on-hit again for Mana, Life and ES. Fixed the aggregate accounting; regression covers an old false pass (+15 becoming -5). Analysis cache version advanced to invalidate derived metric rows. Raw engine calculation cache need not change: its outputs are unchanged.

Payment is reported separately for each pool: event cost, available pool, affordable true/false/null. Mana uses PoB `ManaCostPayablePool` (includes ES protecting Mana), falling back to unreserved Mana for legacy outputs. Extractor, search, seed reservation repair, layers, metrics and state gate use this same pool. Missing pool/cost stays unknown. A fluid depletion estimate is explicitly approximate (steady immediate recovery, no ramp or discrete timing). ES available pool is maximum ES, not evidence that ES is currently full.

## Corpus evaluation

Prediction H-019 was recorded before output inspection. Selection manifest and raw evidence: local `research/lab/resource-audit-20261126/`; helper `research/resource-audit-sample.mjs`. Eight native 3.30 community cards, level >=90, at least five supports, no disabled main: two attacks, two minions, trap, self-cast, totem, trigger. These are evaluation-use corpus members, not untouched tests. Native mine pool meeting these criteria was omitted. Completeness does not establish author reputation or gameplay quality.

Each XML was recalculated with the same pinned engine and explicit saved main group under `imported` and `sustained` (16 runs). The configurations retain author conditions: `sustained` is not a provider-clean normalization. Warnings, unparsed lines, applied supports, active skill flags and configuration are retained in the local outputs. All eight had no engine warnings; unparsed modifiers remain unresolved evidence, not supported modifiers.

| Selected main | Continuous mana balance /s | Previous 2/s balance /s |
|---|---:|---:|
| Earthshatter | +157.9 | +157.9 |
| Cyclone of Tumult | -2.9 | +131.9 |
| Summon Raging Spirit of Enormity | +31.1 | +31.1 |
| Animate Weapon of Ranged Arms | 0 | 0 |
| Explosive Trap | +11.0 | +39.0 |
| Ethereal Knives | +86.1 | +335.8 |
| Lightning Tendrils of Eccentricity / Spell Totem | +373.8 | +430.0 |
| Ice Spear of Splitting / Cast On Critical Strike | -14.8 | +73.9 |

SRS gives one proven false affordability rejection: ManaCost 117, ManaUnreserved 13, ManaCostPayablePool 356. Pinned CalcOffence.lua defines payable pool as unreserved Mana plus ES when ES protects Mana. Corrected gate accepts payment; its ES continuous cost is 429.975/s with no ES regen/leech in this output, so payment is not a sustain pass. Verdict for gameplay playability remains insufficient evidence for all eight. Two conditional continuous mana deficits were hidden by the arbitrary cap; none of these eight showed a negative old 2/s balance. This sample does not establish excessive rejection of good builds. Zero mana cost in some rows transfers attention to Life/ES and does not certify resource sustain. The double-counting bug is proven by the engine contract and regression, but no nonzero mana-on-hit instance occurred in this sample.

No matching adapted/generated lineage was established for these eight: both stages remain null, not fabricated pairs. Triggers can incur upstream attack and other triggered costs; the current shared metric covers the selected main skill, not a whole rotation. Enabled utility skills are not summed by this model. Leech ramp, burst timing, provider-clean conditions and persistent-entity upkeep still need explicit modelling/evidence.

## Integration boundary and remaining package

Validation: full `node --test` on the working tree: 489/489 passed, 51.0s. This includes the pre-existing audit hunks; they are excluded from this commit. Targeted resource/foundation controls also passed. The extractor coverage test caught missing LifeCost/ESCost in reduced output; both fields were added before the final successful suite.

Started at 03c59e0 with 11 uncommitted mechanics-audit files. Their pre-existing hunks are preserved separately and excluded from this package's commit. Only resource hunks in shared search/generate/blueprint files belong to this package. UI snapshot: automation disabled, pending 0, active 0, search done; no UI writes. Audit owner completion/commit was not established from the available chat inventory. Do not run the final scoreboard over this unaccepted integration state.

Remaining authorized work: accept mechanics-audit completion; establish real author → adapted seed → final matched lineage and provider-clean scenarios; implement evidence-based action/upkeep/trigger contracts and caller/gate/guide scope; bounded final seed repair preserving strong supports; one frozen scoreboard with a committed prediction against s1e/s1d. No new repair strategy or training was introduced in this checkpoint. General order remains S3 → S2 seed-first → S4/S5 → S6/S7, E3 in parallel.
