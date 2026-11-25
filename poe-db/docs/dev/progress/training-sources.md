# Training sources: search report (2026-11-25)

## Sources
- **Used (new paths, same host poebuilds.cc, robots allow):** feed API per class for 3.29 (allflame) and 3.28 (mirage) — the earlier search got 0 cards there (ECONNRESET, no retries); `--tags` feeds (melee, projectile, spell, minion, totem, trap, mine, mageblood, headhunter, miscellaneous) — added only ~30 new 3.30 cards. PoB links limited to pobb.in / pob.codes / pastebin.
- **Rejected:** Reddit (robots `Disallow: /`); poe.ninja builds, Maxroll, YouTube, forum (AGENTS.md); GitHub code search (needs token); pobb.in / pob.codes / pastebin have no public build index (pobb.in robots also disallow /raw, /json, /xml; pastebin disallows /raw/ — importer behaviour not changed here).
- **Asked user:** pob.codes robots has `Content-Signal ai-train=no`; user chose to keep pob.codes links.

## Code
`corpus-discover.mjs`: `withRetry` (4 tries, backoff) around feed fetches, `--tags`, `POE1_TAGS`; tests in `corpus-discover.test.mjs` (5 pass).

## Search numbers
Discovery: 3.30 319 cards / 158 links; 3.29 527 / 255; 3.28 656 / 337; merged 713 unique links (`research/lab/sources/ts-all-links.txt`).
`corpus add-list` was still running in the background at report time (cards dir grew 202 -> 642 files, not all are eligible); final added / duplicates / excluded by reason are in `ts-addlist.out` and `ts-all-links.failed.txt` (not read, tokens). Eligible family count not re-measured.

## Training
**Not run.** Requires a code freeze from the main session (not requested: out of budget). Active model before: `b5b35fd34d122cc399252856`; unchanged. Next: confirm add-list finished, `corpus summary`, request freeze, then `learning baseline|candidate|evaluate`.

## Left in background
`corpus add-list` on ts-all-links.txt (task bjnddo7q5) — may still be running; resumable by rerunning.
