# Package 31: removal evidence and contextual predictor — 2026-11-26

## Diagnosis reproduced from saved evidence

Old active b5b35fd34d122cc399252856 and rejected f462671f6d260767dc78dc43 reproduce 100/145 versus 98/145 exact predictions without PoB. All 135 baseline training hashes occur in the larger model. Of 20 changed predictions, 6 became correct, 8 became incorrect, 6 stayed incorrect. Specific-key coverage rose 132→140 (kind backoff 13→5); better coverage alone did not improve prediction. Twelve changed decisions have a candidate mode margin below 10 percentage points. Rare Amulet changes major→core at counts 108 versus 113; Desecrate core→negligible at 16 versus 17. No failed training step is required to explain these changes.

All 658 source report hashes match the immutable candidate manifest. 49,922 raw rows minus 244 errors exactly reproduce 49,678 model rows. All reports match their source card hashes. The training loader discarded warnings, detailed effects, scenario and component identity. 1,224 negligible/removal_improves rows also carry movement, resistance or requirement effects. These tiers describe measured removal effects, not real-world uselessness. 5,132 mastery rows lack the selected effect in target; the old predictor merges mastery labels. Recovering mastery effects from source XML remains necessary; no guessed effects were added.

The old algorithm is a frequency table with hard mode selection and kind fallback. It is not contextual learning. Callers use removal importance to order addition/replacement trials; the gain of an addition or replacement is not identified by those labels. Search still validates probes with PoB. New ranking remains explicitly a salience proxy.

## Implementation

- `learning-data.mjs` reads exact frozen report manifests, checks checksum/source identity, engine commit/contract, scope/scenario, thresholds, completeness/errors, finite measured effects, baseline warnings and requirements. New snapshots of BOTH algorithms apply eligibility. Excluded reports remain intact; a versioned eligibility manifest records reasons. Existing versions are not rewritten.
- `contextual-tier.mjs` implements an opt-in hierarchical probability model with family/kind balancing, smoothing, contextual keys, entropy and context/OOD diagnostics. Features are main skill, Ascendancy, damage form/type/scope and defense pool from the pre-removal card. No losses or truths enter feature keys. Specific mastery effects and addition/replacement outcomes remain absent.
- `predictTier` dispatches old and new contracts; immutable versions retain `keys` compatibility. UI insights dispatch safely. `learning contextual-candidate` participates in the operation lock, freezes a separate version and does not activate it. New versions still require the existing evaluation and activation checks; offline study cannot authorize activation. Rollback remains unchanged.
- Support search passes available main skill/Ascendancy context. Unique candidate descriptors now use canonical name and UNIQUE rarity; Anoints use tree/notable keys. Previous callers treated Anoints as items and lost unique exact keys. Historical active search order can change where descriptors are repaired; no downstream gain is claimed without an equal-budget comparison.
- Training and validation honor `chosen_group`/`saved_group`, retaining old-field fallback. The earlier callers read `chosen`/`saved` only.
- `learning-study.mjs` creates a new immutable output directory, freezes eligibility, coarse family assignments, models and predictions before scoring. Same main skill/Ascendancy/damage scope/form variants stay together. Train folds 0–2, dev 3, final 4, stable hash seed. Reports include per-kind, family-balanced accuracy, macro-F1, probabilistic diagnostics and ordinal removal ranking proxies. These are not actual addition utility, search regret or PoB probe efficiency.

## Fixed saved-data experiment

Evidence: `research/lab/mt/contextual31/{protocol,models,dev-predictions,final-predictions,report}.json`. Three predeclared algorithms, no parameter tuning. Eligibility: 409 reports / 30,421 rows; 249 excluded reports, with overlapping reasons: invalid baseline warning 193, incomplete/error 89, unmet baseline requirements 33. Train 18,641 rows. Dev 87 builds/66 coarse families/6,439 rows; final 73 builds/60 families/5,341 rows. All algorithms use identical eligible training rows and identical splits; the legacy study baseline is refitted, not the production active.

| Split / algorithm | Accuracy | Macro-F1 | Family-balanced accuracy | Ordinal pair accuracy | Top-3 ordinal regret (lower better) |
|---|---:|---:|---:|---:|---:|
| dev legacy | .63395 | .54736 | .63382 | .73597 | .28560 |
| dev contextual | .58736 | .44368 | .58422 | .77498 | .48687 |
| dev balanced without context | .62385 | .49922 | .62300 | .79475 | .40493 |
| final legacy | .63621 | .55199 | .63127 | .75226 | .25641 |
| final contextual | .59371 | .46445 | .59206 | .79307 | .45869 |
| final balanced without context | .62011 | .50451 | .61805 | .80787 | .42260 |

Neither challenger wins the required combination. Context worsens classification and top-3 selection despite improved pair ordering. Do not activate. Do not tune parameters on these final rows: this is a prospective split for this fixed study, not a claim that the historically used corpus is untouched. The old 10-build validation remains reused validation. Subsequent algorithm changes need a separate frozen protocol; a rerun cannot restore independence.

The report's legacy Brier/log-loss treats its hard output as one-hot, not a learned probability distribution. It is not a fair calibrated probabilistic baseline. Contextual confidence is uncalibrated. No calibration superiority is claimed. The first study predates addition of source-code digest/explicit calibration caveat to the runner; preserve its original evidence and use this interpretation. No repeat of final scoring was performed.

## Verification and state

Syntax checks passed. Targeted new tests cover contextual separation, duplicate-family weighting invariance, probability normalization, eligibility reasons, stable family split and canonical probe descriptors. Existing learning lifecycle/activation/rollback tests passed; training UI main-group fixture now uses actual group field names and passes. An initial strict dispatch rejected an old kind-less fixture; compatibility was restored and the failing ordering test passed. Full suite and large benchmark were not run.

No new ablations, corpus imports, network collection or downstream generator evaluation. A mistakenly selected `pob control status` command ran one bounded synthetic Fireball control; it is not evidence of model quality and was not used for training. Experimental candidates and an eligible legacy candidate were frozen locally, none accepted. Active remains b5b35fd34d122cc399252856. Automation is restored after an idle supervised UI restart; queue remains empty.

## Next concrete work

1. Obtain bounded, task-specific replacement/addition labels from saved search trajectories before collecting more removal rows. Freeze neutral tasks and equal probe budgets; record before/after state, applied supports, validation and gains. Missing trajectory outcomes stay unknown.
2. Recover mastery effect identity and exact calculation selection from source XML under a new dataset contract. Do not retroactively rewrite raw reports or rename old tiers.
3. Compare a calibrated smoothed legacy-key baseline and conservative within-tier ranking on dev only. Keep untouched final reservations fixed before tuning. The present final split is consumed.
4. Add actual valid-build outcomes and probe-efficiency checks only for a challenger that passes cheap dev gates. No broad ablation queue or acceptance-policy relaxation.

Active learning, interaction/package labels, learned gain regression and complete UI uncertainty presentation remain unimplemented. The package improves evidence admission and fixes real inference/selection mismatches; it does not establish improved generated-build quality.
