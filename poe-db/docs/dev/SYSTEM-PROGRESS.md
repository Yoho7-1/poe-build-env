# Прогресс SYSTEM-ROADMAP

Новые записи сверху. Записи до 27.11.2026 — [archive/SYSTEM-PROGRESS-journal-20261127.md](archive/SYSTEM-PROGRESS-journal-20261127.md) и [archive/SYSTEM-PROGRESS-journal-20261125.md](archive/SYSTEM-PROGRESS-journal-20261125.md).

## 09.12.2026 — волна 2: приёмка на замороженном коде

[Отчёт](progress/acceptance-wave2-20261209.md). Код `9ea902d`, fingerprint 02617a52, `task_set_sha256` 3f26f8b5. 10/10 replay-valid, 9 request-fit, 0 certified, QA 10/10 conditional, 10.9 мин, 2089 расчётов. items pass 4/10 (было 2), sockets unknown 0/10 (было 2), unavailable в активных наборах 0. Найдена регрессия волны 1 у slayer-cyclone (seeds теряют supports главного линка после легализации кольца с item-granted skill, выдан fallback 0.15M вместо 44M); deadeye честно отклонил seed с Ornate Quiver (fallback 31k вместо 2.2M). Главный блокер certification — budget 10/10 (206 `variant_quote_missing`).

## 09.12.2026 — волна 1: легальность, цена крафта, движок

Отчёты: [legality](progress/legality-wave1-20261209.md), [price](progress/price-wave1-20261209.md), [engine](progress/engine-wave1-20261209.md). Коммиты af6f792, f0566f9, 4c68de2; tests 617/617. Все item sets в отчёте легальности, решатель гибридных merged lines, масштаб магнитуды, привязка enchant (85 rare: 57/21/7/0). Sockets/links/colours/quality в craft estimate, база по ilvl, kit-проверка бюджетных замен, легализация неактивных наборов; у Saboteur `craft_pricing: {routes: basic}`. Ключ кэша PoB по `ADAPTER_CONTRACT.version` (кэш не сброшен), encounter в процессе (3–5×), детерминированные `engine_warnings`, протокол 7a `learning effect`.

## 09.12.2026 — волна 0: пакеты параллельных сессий

[Итог](progress/baseline-20261209.md). Коммиты 8b9fd06…fd25dfb; tests 588/588. Легальность шаг 2 ([отчёт](progress/item-legality-20261209.md)), sockets и обязательные сценарии ([отчёт](progress/sockets-scenarios-20261209.md)), полезность Supports ([отчёт](progress/support-utility-20261209.md)), обучение 7b/7e ([отчёт](progress/learning-speed-20261209.md)), цена rare через крафт ([отчёт](progress/craft-pricing-20261209.md)), замена rare ([отчёт](progress/rare-replacement-20261209.md)), `scoreboard qa` ([отчёт](progress/scoreboard-qa-20261209.md)). С этого дня главная сессия — координатор, исполнители — отдельные сессии (до 3).

## 09.12.2026 — курс Currency: биржа poe.ninja вместо stash currency/overview

Цены обновлены по просьбе пользователя. Устаревший эндпоинт `stash/current/currency/overview` дал Divine `chaosEquivalent` 130.8: это среднее из редких выборок pay/receive (14–20 объявлений). poe.ninja показывает 251 (скриншот пользователя), а `divineValue` предметных фидов даёт 250.8. Currency теперь берётся из `exchange/current/overview` (`normalizeExchange` в `fetch-economy.mjs`, `overviewUrl` в `price-refresh.mjs`): цена = `primaryValue` при `core.primary = chaos`, имена — из `items`. Divine 250.8, в категории 108 позиций вместо 38. Добавлен тест в `enrichment.test.mjs`. Снимок Currency 13:20 со значением 130.8 сохранён в истории как ошибочный источник.

## 09.12.2026 — план: цена rare через стоимость крафта

Код не менялся. В SYSTEM-ROADMAP добавлен п. 2: craft-backed estimate для rare (база + p90 расхода маршрута + bench, режимы craft/buy с коэффициентом `k`, калибровка `k` по quotes, отдельный вердикт `estimated_within_budget`, confirmed/certified не затрагиваются). Прежние п. 2–5 сдвинуты на 3–6. Добавлен п. 7 «Обучение»: аудит кода показал, что модель почти не влияет на генератор (только `orderByModel`, 0 из 11 кандидатов принято, цель — потеря при удалении, а не прирост при добавлении); план 7a–7f: замер против «без модели», честная приёмка, цель из траекторий поиска, доведение до решений, скорость, данные.

## 30.11.2026 — легальность предметов, шаг 1

da980b5, tests 527/527. PoB-роллы `{range:r}(a-b)` разрешаются по pinned applyRange; неизвестный ilvl не блокирует при модах ≤ ilvl 86. Rare в выдаче табло: structural pass 36 → 45, unknown 49 → 40, fail 0. Frozen acceptance из корня (fingerprint 58c4f21b): 10/10 valid, 9 fit, 0 certified — как в прогнозе; `items` unknown остаётся на всех задачах.

## 30.11.2026 — self-degen, metered budgets, пути refinement, market references

[Отчёт](archive/progress-20261130/metered-budget-acceptance.md). Коммиты fc8e878, a8b78e3, 2d1109d, 29a7753; tests 525/525. Frozen acceptance из корня проекта: 10/10 replay-valid, 9 request-fit, 0 certified; artifact QA 10/10. Промежуточные прогоны c363a60 (Skeletons no_prototype из-за недосчёта бюджета) и a8b78e3 (запуск из poe-db, refinement ENOENT — несопоставим) сохранены как негативные. Saboteur budget unknown — нехватка quotes на 10 author rares, не дефект. Блокер certification на всех задачах — `items` unknown и неподтверждённый бюджет; новый план — [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md).

## 27.11.2026 — сохранение архитектуры и paid-event boundaries

[Отчёт](archive/progress-20261130/architecture-boundary-retention.md). Код4f5f10d, tests516/516. 7/10 replay-valid, 5 request-fit, 0 certified, 1890logical evaluations +42artifact checks, те же160+24+30. Сохранены прежние пять fits; цель+2fit не достигнута. Native Champion даёт conditional Bladefall; ED/HFT upkeep и Saboteur300Chaos не доказаны. Inactive variant diagnostics исправлены через PoB; active unparsed не скрыты. Model/main frozen, UIautomationfalse.


