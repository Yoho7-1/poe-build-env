# Stabilization: resource architecture and reservation

Development H-025/H-026; starting code df8232e, implementation d322713. No model/corpus/network/main changes. Full suite 507/507, 59.633s (private full-tests-package1.log). This is correctness work, not a production quality claim.

Confirmed defects fixed:
- Corpus sustain repair replaced the last chosen damage Support with Inspiration for mana. Resource repair now preserves the chosen link; ordinary damage search can still select Inspiration.
- Unknown corpus sustain was counted as sustained. Only finite values now enter the sustained/deficit split; unknown count is explicit.
- Eldritch Battery payable pool hid negative unreserved Mana. Reservation is validated separately from event payment in hard filters, state evidence, search and seed/scratch repair. Positive EB event payment remains supported.

Six exact stored XML controls replayed with noCache:true on pinned PoB; raw results private under research/lab/stabilization-20261126. These are artifact replays, not six generator passes. Ground Slam, Fireball, Barrage, Cyclone had no engine warnings; SRS has a missing-anoint warning. Skeletons exposes ManaUnreserved=-458 despite payable pool1621 and Mana+30.5/s. Its old resource pass is invalid; the corrected exact resource control fails. No negative outcome is omitted. Earlier cache-enabled exploratory calls are not fresh evidence.

Four historical no-prototype diagnoses: ED continuous deficit plus another seed with curse/item failures; Hierophant continuous deficit and one max-hit failure; Saboteur resources and unverified complete acquisition cost (300 chaos cannot be confirmed locally); Champion seed quota/attributes/missing Lingering Blade provider plus incomplete scratch supports/life-cost deficit. None justifies arbitrary lower action rate or unknown budget=zero.

Development workflow control: Skeletons at160+24+30, same generation limit3/screen6/both. Forecast: reservation repair can drop reserving utility, preserves main Supports; outcomes/strength unknown. Do not proceed to frozen general acceptance with a fixable known reservation failure left unexplained.

Frozen acceptance remains pending. E-010 forecast is provisional and must be updated before the run to account for corrected invalid historical Skeletons semantics. Joint remains default off; marginal policy remains shadow. No five-strong/gameplay certification claim.
## Second package forecast

H-027: resource repair stopped after its first failed batch (4/22 SRS candidates), wasting the remaining bounded repair rounds. New code tracks attempted exact changes and uses remaining rounds for untested candidates. Supports remain unchanged. Synthetic coverage control tests six distinct candidates across two rejected batches; no duplicate probes. No prediction of SRS feasibility, since continuous deficit and two curse-limit-invalid seeds remain known. Initial SRS workflow on d322713 is retained as negative evidence (151 calculations).

Skeletons d322713 development control: exact final main links retained, boss288273, EHP76574, weakest8929, Mana+30.5, 189 total calls. Reservation repair removes Spectre Buffs & Auras, unreserved Mana becomes32; EB covers event cost42. Exact support diagnostic no engine warnings. Mandatory robustness overall fail despite capped baseline; this remains a conditional prototype, not a fulfilled request/certificate. Selected minion diagnostic CombinedDPS46399 has a different scope from workflow boss288273 and is not interchangeable.
## Exact Curse repair and handoff fields

H-028 before controls: resource-valid SRS seeds were rejected only for two Curse gems at engine limit1. External AG application is not established by a socket label. Bounded repair reserves two calls only when author data already shows exactly two distinct enabled Curse gems at limit1, excludes main/item-granted groups, compares both exact XML alternatives, and keeps the strongest payable/sustained alternative. Insufficient coverage remains omitted; existing mechanics/export gates remain authoritative. No general provider assumption or arbitrary frequency is introduced.

Direct no-cache SRS seed controls: removing Despair ->384199 selected minion CombinedDPS; removing Temporal Chains ->474919. Both exact states validation.valid=true; main action and supports preserved, including item-granted Added Chaos Damage. These are conditional PoB controls, not gameplay certification or equal-budget winners. Whole workflow and acceptance still required.

Generation compact report previously dropped already computed mana cost/unreserved/payable pool, continuous balance/use-rate, ES, per-type max-hit, boss hit survival and damage basis. These fields now reach workflow/guide. Guide no longer claims every active/utility gem absent from applied_supports has no effect. No numerical model change in this reporting correction.

Integration controls on14e4f5c and held-reserve variant remained negative (no final Curse probes); preserved separately as srs-curse-workflow and srs-held-curse-workflow. Reservation based on the unadapted author output did not establish coverage for the normalized final state. Reserve is now tied to the already measured normalized whole-author baseline, preserving the existing explicit quota. Full final output supplies EnemyCurseLimit to the exact stage. These are development iterations, not scoreboard reruns.

Normalized-baseline SRS workflow control succeeded: boss497534/minion CombinedDPS basis, rare610610, EHP64981, weakest16026, Mana+38.8 continuous, event88/unreserved847/EB payable3057. Both seed alternatives passed exact Curse repair; Temporal Chains disabled.189 total metered calls. Exact final XML/state/support diagnostic/quote requests/RU guide saved under srs-normalized-curse-workflow. Items/sockets/EB-MoM shared-pool checks remain unknown; no certificate. Scratch negative remains recorded.

Final frozen forecast (E-010, before run): one full ten-task160+24+30 scoreboard on committed final code. Expect6 valid prototypes vs S1j5, with SRS seed recovery and corrected Skeletons reservation; certification remains0 expected. Preserve Fireball/Cyclone/Barrage/GroundSlam; compare S1j/S1i/S1f by name, including Skeletons defence cost and scope changes. Four no-prototype requests may remain; no unknown cost/resource/provider may pass. Development tasks already consumed; no untouched/held-out claim. All negative controls retained. A concrete fixable defect in acceptance requires a new code version and separate forecast/run, never a retry of the same code.

## First frozen acceptance and continued correction

Codef3ca567/fingerprint09de8c820e5e56cfebec706caf64ff0464dce00b2d475ea1e75a05cb9eff7019:6/10 replay-valid,5 request-fit,0 certified,1783 logical evaluations,4.68min,errors0. CompareS1j/S1i/S1f all regression because Skeletons EHP90004->76574. This is the measured cost of removing impossible reservation; the old negative-Mana baseline is not a valid feasible prior. GroundSlam3346463,Fireball596649,Barrage2196398,Cyclone44153738 retained;SRS497534;Skeletons288273. No overall release acceptance. All results retained in scoreboard-stabilization-20261126.

H-029 refusal review found SEED_MIN_CALCS11 includes finish4, but the check followed subtracting finish4, incorrectly omitting total shares11-14. Check now uses total share before splitting. Real Champion control157/160 generation calls evaluated the previously omitted Boneshatter seeds and another BladeBlast seed; all rejected for life minimum/support count/provider/attributes, not unavailable calculation scope. No new valid result claimed. Remaining CorruptingFever seed is omitted for actual engine headroom. New forecast:6/10 valid,0certified, unchanged strong paths, expanded measured seed coverage. Separate frozen run required on new code.

Second frozen acceptance6c7f7b0/fingerprinte9423a8bc0a71e520c7ee9a59d151a9119a361dcf873490acb1a9ec33d8c210c:6valid,5fit,0certified,1854 logical evaluations,3.98min,errors0; six reported outputs unchanged. Additional seeds now evaluated within the original budgets. Delivery QA verified four share/import/fresh XML replays, then failed on literal undefined in Barrage guide explosion source. Partial verification artifacts retained under delivery; this was not a completed package.

H-030 reporting-only correction: missing explosion source/chance/amount/type render unknown; known zero remains zero. No DPS/resource/selection policy change. Forecast for a separate final fingerprint: identical six numeric results,6valid/5fit/0certified,1854logical evaluations. Final artifact QA and UI still required; do not substitute the second scoreboard for changed final code.
