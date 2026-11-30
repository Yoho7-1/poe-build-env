# Следующая сессия (передача 30.11.2026)

## Старт

`AGENTS.md` → `node poe-db/scripts/agent.mjs bootstrap` → этот файл → `HANDOFF.local.md` (если есть) → [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md). Карта документов — [HANDOFF.md](HANDOFF.md). Один integration owner, без параллельных сессий, пока их не попросят.

## Состояние

- Код: `da980b5` и новее, ветка `wp2-wp9-corpus-generator`; push/PR/merge не делались. Тесты 527/527 (`node --test` из `poe-db`, ~60 с).
- Табло (fingerprint 58c4f21b, 160 + 24 + 30, ~4 мин с кэшем): 10/10 replay-valid, 9 request-fit (unknown — Saboteur budget), 0 certified. Artifact QA 10/10. Подробности: [progress/metered-budget-acceptance.md](progress/metered-budget-acceptance.md).
- Последние исправления: неоплаченный build degen (RF, Blood Rage) роняет resource check; бюджет задачи учитывает фактические вызовы PoB; refinement находит XML при запуске не из корня; в выдаче есть справочные рыночные цены.
- Почему 0 certified: у всех 10 `items` unknown (легальность авторских предметов) и неподтверждённый бюджет. Это первый пункт плана; шаг 1 (PoB-роллы, ilvl) сделан, следующий — источники implicit.

## Правила, которые легко нарушить

- Табло и CLI запускать **из корня проекта**: `node poe-db/scripts/agent.mjs scoreboard run --out research/lab/benchmarks/<имя> --generation-calcs 160 --refinement-calcs 24 --robustness-calcs 30`. Прогон долгий — только с согласия пользователя; на время прогона код и данные не менять.
- Прогноз записывать до прогона (private `research/lab/request-fit-20261127/*-forecast.json` или `lab predict`).
- Unknown не становится pass или нулём; market reference — не quote; positive damage Support — не «сильный Support».
- Сеть (цены, ссылки) — только по запросу; main build, профиль, активная модель и глобальные настройки не менять.
- Commits законченных пакетов в текущую ветку разрешены; push/PR/merge — нет.

## Private evidence

`research/lab/request-fit-20261127/` (прогнозы, логи, контроли, `delivery-metered/manifest.json`), табло в `research/lab/benchmarks/scoreboard-item-legality-1-20261130`. Прежняя история: `research/lab/architecture-boundary-20261127/delivery-final/INDEX-RU.md`.
