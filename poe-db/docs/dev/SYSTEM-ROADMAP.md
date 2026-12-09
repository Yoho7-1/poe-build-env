# План работ над системой (с 09.12.2026)

Состояние, волны и правила сессий — [NEXT-SESSION.md](NEXT-SESSION.md). Журнал — [SYSTEM-PROGRESS.md](SYSTEM-PROGRESS.md). Прежний план 30.11–09.12 с полными формулировками пп. 1–7 (детали 7c–7f) — [archive/SYSTEM-ROADMAP-20261130.md](archive/SYSTEM-ROADMAP-20261130.md).

## Где мы (табло волны 2, 09.12.2026)

10 нейтральных задач (160 + 24 + 30 расчётов): 10/10 replay-valid, 9 request-fit, 0 certified, artifact QA 10/10 conditional. [Отчёт](progress/acceptance-wave2-20261209.md).

| Блокер | Задач | Что стоит за ним |
|---|---|---|
| budget unconfirmed | 10/10 | 206 позиций `variant_quote_missing`: нет датированных подтверждённых quotes. Craft estimate и market reference по правилам [LOCAL-PRICES](LOCAL-PRICES.md) не quote. Без решения пользователя об источнике quotes certified = 0 |
| `items` unknown | 6/10 | `text_not_in_3_30`, `not_in_base_pool`, совпадения с bench-модами, `unique_modifier_on_rare`, неподтверждённые источники 3.30 (Talisman, Heist enchant, Harvest alt quality) |
| request budget unknown | 1/10 | Saboteur 300c: нет цен Essence/Fossil, 4 rare без успехов крафта, 2 с eldritch implicit |
| качество выдачи | 2/10 | slayer — регрессия волны 1 (чинится в волне 2b); deadeye — честный, но слабый fallback; request-fit падения силы не видит |

## Приоритеты

1. **Исправления по приёмке (волна 2b, идёт).** Регрессия slayer; fail-предметы в неактивных наборах и сиротах; информационное предупреждение о падении силы. Затем повторная приёмка.
2. **Подтверждённая цена (решено 09.12: poe.ninja).** Пакет G: точные датированные строки poe.ninja (≤7 дней, та же league/platform) — подтверждённая цена и доступность с отдельным классом `market_snapshot_confirmed`; estimated-строки остаются estimated; разобрать 43 позиции «нет в feed». Rare (119 из 206 в волне 2, есть в каждой задаче): по решению пользователя подтверждаются верхней границей полной оценки крафта с классом `craft_upper_bound_confirmed` и видимой пометкой; неполные оценки — unknown. Gates не ослаблять без явного решения.
3. **Легальность, остаток.** Сверка доступности в 3.30 (Heist enchant, Harvest alt quality, Scourge, Crucible, Talisman, Lab enchant с нулевым весом) по патчноутам — сеть с согласия пользователя. Затем классы `text_not_in_3_30`, `not_in_base_pool`, bench-моды, `unique_modifier_on_rare`.
4. **Цена крафта.** Категории poe.ninja Essence/Fossil/Resonator/Omen в fetch/refresh (`fetch-economy.mjs`, `prices-model.mjs`; refresh — сеть с согласия); цвета гнёзд только там, где цвет совпадает с камнем; калибровка `k` по quotes (без них `k` — `assumed`).
5. **Обучение.** Прогон 7a (`learning effect`, 16 задач × 2 стороны, baseline `order-off`) на замороженном коде с согласия пользователя; затем `learning evaluate` по schema 4 и пересмотр 5 отклонённых кандидатов; 7c/7d/7f — по итогам 7a (формулировки в архивном плане).
6. **Мелкое и открытые вопросы.** `dps_scope` у миньон-билдов (`analysis-encounter`); парный тест для общих метрик обучения (новая версия политики); Momentum не меняет `Speed` в PoB; Charged Traps снижает CritMultiplier без зарядов; польза Supports при сконфигурированных зарядах; применять ли бюджетные замены с потерей урона (решение пользователя).

Протокол каждого пакета: прогноз до замера → целевые контроли → полный `node --test` → commit координатором → frozen acceptance из корня проекта → artifact QA. Негативные прогоны сохранять; не перезапускать тот же код до удачи; не менять gates и denominator ради цели.

## Отложено

- Свежие цены (`price refresh`) — сеть только по запросу пользователя (последнее обновление 09.12.2026).
- Массовые ablations и retraining — только после 7a и с согласия пользователя.
- Референсная сила по корпусу, Timeless/Tattoos/Runegrafts, вложенные Clusters — до evidence по точности.
- UI: automation=false; supervisor/GUI не проверены.
