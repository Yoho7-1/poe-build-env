# S8 — навыки агента-билдера (25.11.2026)

Изменены только `.agents/skills/*/SKILL.md` (короткие абзацы «когда/зачем/какие поля читать», без каталога команд):

- poe-build-design: локальный цикл цен `quote-requests.json` → `poe-local-prices/1` (`design generate` с `local_prices`, `price ledger finalize`), поля `status/selected/certified/unknown_checks`; `item acquire` (probability/cost всегда null, `complete`); `design robustness` перед выдачей готового дизайна (`summary.overall`, `criteria.failed_in/unknown_in`, `missing_mandatory`, `export_valid`, `stress`, `map_mods_to_avoid/caution`, `status: partial`, `omitted`).
- poe-upgrade: `item acquire` для соседей rare как направлений проверки; `price ledger finalize` и заполнение quote-requests только из записанных пользователем свидетельств.
- poe-build-audit: `design robustness` как ограниченный стресс-аудит, stress отдельно от mandatory.
- poe-discovery: `compare verify|summary <dir>` (`valid`, `verdict`, `keep_baseline`, `reasons`, `by_tier`; `compare run` нет — только с согласия), `learning status|history`, `learning rollback --to <id> --expected <active>` только по просьбе пользователя.

Проверка: все упомянутые команды и опции сверены с `agent.mjs <group> [op] --help` и `help --full`; имена полей — по коду (design-robustness, search-compare, learning, price-finalize, design-acquisition). PoB не запускался, тесты не нужны (только документы).

Расхождения, найденные при проверке (код не трогал):

1. Политика тиров robustness уже изменена: `--help` и код (`DEFAULT_MANDATORY_SCENARIOS = boss:map_boss, rare`, опция `--mandatory-scenarios ...|all`) — минимумы запроса решают `overall` только на обязательных сценариях, остальное — stress. Описание в SYSTEM-PROGRESS 11b («проверяются на всех тирах») устарело; навыки описывают текущее поведение и отсылают к `--help`.
2. `price ledger finalize` (опции `--alternatives`, `--plans`, `--request`, `--quotes`, `--budget-chaos`, `--out`) и `design generate --local-prices` реализованы, но отсутствуют в CLI help (`price --help`, `design generate --help`, `help --full`). Нужна строка help — это изменение скриптов, вне этой задачи.
3. Существующие навыки написаны по-английски; новые абзацы следуют их стилю (английский), а не правилу «объяснения по-русски» для гайдов.

Дополнение (по сообщению основной сессии): в poe-build-design добавлено поле запроса `robustness: {budget_calcs, mandatory_scenarios?}` для локального `design generate`/job и поля `report.robustness` (status/omitted reason, overall, criteria, missing_mandatory, stress_failed, map_mods_to_avoid, report) — сверено с кодом design-generate.mjs; в `design generate --help` это поле не упомянуто.
