---
name: poe-discovery
description: "Run a time-boxed PoE 1 3.30 research session: pick an open question from the ledger, predict, let local code and the pinned PoB engine compute, record the result. Use for autonomous theorycrafting, mechanic research or calibration, not for answering a single lookup."
---

Local code, the databases and PoB do every enumeration, calculation, comparison and storage step. The model picks the question, states hypotheses and predictions, and interprets what tools cannot classify. Never compute damage, defences or tree paths by hand; never keep findings only in chat.

1. **Start.** `bootstrap` (block `lab`), `lab stats`, `lab bench stats`. Pick one question: an open hypothesis, a principle to re-verify, a failed benchmark pattern, or a gap from `mechanic taxonomy --uncovered|--unparsed`. Set a budget (time, engine runs) and stop at it.
2. **Predict first.** `lab add --type hypothesis --title … --test-plan …`, `lab predict <id> --expected-revision N --metric … --direction … --magnitude …` (every ledger write takes the current `--expected-revision`). For an unanalysed build: `lab bench new <xml>` and `lab bench predict` before `lab bench score`.
3. **Compute with existing tools.** `analyze ablate|interactions|candidates|upgrades|nodes|stats|encounter|report`, `build card`, `design generate` (novelty vs the corpus is a Pareto axis), `design optimize`. Learning from ready builds: `corpus add-url|add-list|add --code` (links the user chose; never crawl Maxroll, YouTube, forums or the poe.ninja builds API), `corpus insights`, `corpus principles`, `corpus norms`. Missing operation → prefer a PoB function (calculator overrides, item/skill/tree tabs); a new local model is labelled `approximation` and kept apart from PoB numbers.
4. **Record.** `lab import ablation|interactions <json>`, `lab resolve` with the actual number (never edit the prediction), `lab evidence`, `lab status` through the gates. A failed idea is a `failure` with its reason.
5. **Promote nothing because it looks plausible.** `generalized` needs two builds and stated conditions; `game_verified` needs a user `observe` entry.
6. **End.** One short item in the `lab` journal; system gaps go to `poe-db/docs/dev/SYSTEM-PROGRESS.md` (question, records, outcome, next question).

## Long runs — only with the user's explicit consent

`corpus ablate-all`, `compare run`, `learning evaluate|effect` and full `scoreboard run` are long CPU runs under the operation lock with a code/data freeze — never inside a discovery session. Learning is frozen until the user asks (plan, `SYSTEM-ROADMAP.md`). Stored comparisons: `compare verify <dir>` (protocol hash), `compare summary <dir>` (`verdict`, `keep_baseline`, `reasons`, `by_tier`); `inconclusive` or a regression is a result, not a reason to rerun. Active model: `learning status|history`; roll back only on the user's request.
