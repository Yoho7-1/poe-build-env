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
