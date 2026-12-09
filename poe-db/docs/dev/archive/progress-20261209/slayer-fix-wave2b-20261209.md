# Wave 2b, package D+F (2026-12-09)

## D: slayer-cyclone regression (item-granted group shifts the main index)

Done:
- `scripts/pob-worker.lua`: before `replace_items` the worker snapshots the `socketGroupList` order and the main group.
  After the calculation, a re-created item-granted group (new object, `source` set, same slot, same first `skillId`)
  goes back to the position of the removed one, the main index is re-pointed by group identity (or to the
  replacement, if the main group itself was item-granted), and the calculation repeats when anything changed. The
  restore is recorded in `edit_report.item_group_restore`.
- `scripts/pob.mjs`: `ADAPTER_CONTRACT.version` 1 -> 2, `pinned: null` (the cache recalculates).
- Test `test/pob-item-granted-groups.test.mjs`: new Witch, Ring 1 grants Vulnerability, author main removed and Main
  re-added at the end, Ring 1 replaced: Main stays main, order stays [Vulnerability, Fireball], Controlled Destruction
  is applied, CombinedDPS > 0; the restore path is taken (`main_socket_group_after = 2`).

Tests: `node --check` (pob.mjs); `node --test test/pob-item-granted-groups.test.mjs test/pob-contract.test.mjs` green.

Measurement vs forecast (`research/lab/wave2b-20261209/slayer-forecast.json`, private `repro-after.log`, input
`research/lab/corpus/xml/9d2b578047074e7f-to-3_30.xml`):

| | before (repro-before.log) | after |
|---|---|---|
| replace_items=false | Main, 5 supports, CombinedDPS 62.97M | unchanged |
| replace_items=true | main -> Vulnerability, 0 supports, DPS 0 | Main, 5 supports, CombinedDPS 61.52M |

The forecast symptom and mechanism are confirmed; the fix matches the plan. The -2.3% after the replacement is the
legalized ring itself. Whether slayer seeds pass the prototype check with Boss DPS 25-54M is for the wave 2c
acceptance (scoreboard not run here, per task).

## F: fail rares in inactive sets and orphan items

Done:
- `scripts/rare-replacement.mjs` `legalizeInactiveItemSets`: a rare in an inactive item set or an orphan item with
  legality `fail` (e.g. `affix_group_conflict`, `too_many_prefixes`; wave 2 legality: 3 inactive fail rares) is now
  removed from those sets and its Item element deleted (row `status: removed`, `reason: legality_fail`, `reasons`).
  `unknown` and `pass` stay; the active set is not touched (its rares go through the gated replacement).
- `design-generate.mjs` needs no change: it already calls `legalizeInactiveItemSets` on the delivered XML and reports
  the rows in `inactive_item_sets`.
- Test in `test/rare-replacement.test.mjs`: fail inactive + fail orphan removed, active fail / unknown inactive / pass
  orphan kept, slot zeroed, second pass is a no-op.

Tests: `node --check scripts/rare-replacement.mjs`; `node --test test/rare-replacement.test.mjs` 10/10 green.

## Wiring requests

None so far.

## Open questions

None so far.
