# План работ над системой (с 09.12.2026)

Состояние, волны и правила сессий — [NEXT-SESSION.md](NEXT-SESSION.md). Журнал — [SYSTEM-PROGRESS.md](SYSTEM-PROGRESS.md). Прежний план 30.11–09.12 с полными формулировками пп. 1–7 (детали 7c–7f) — [archive/SYSTEM-ROADMAP-20261130.md](archive/SYSTEM-ROADMAP-20261130.md).

## Где мы (09.12.2026, вечер: волны 2b и 3 в коде, приёмка 3b не проводилась)

Последнее табло — волна 2: 10/10 replay-valid, 9 request-fit, 0 certified. Офлайн-замеры волны 3 на артефактах волны 2:

| Блокер | Было (волна 2) | Сейчас (офлайн) | Что стоит за ним |
|---|---|---|---|
| budget unconfirmed | 10/10 | 10/10 | poe.ninja подтверждает 29/206 позиций; оценка крафта не закрывает ни одного rare (0/88) и флакона (0/43): `no_success_in_episodes`, `implicit_outside_route`, `structure_unknown`; у флаконов нет цены базы, enchant/quality — нижняя граница; 31 Tattoo (трансформации дерева) |
| `items` unknown/fail | 6/10 unknown | 2 unknown, 2 fail | fail — доказанная недоступность (elem, necro), генератор должен заменять; unknown — 4 настоящих мода вне пула, формулировка Item Rarity, Lab enchant с нулевым весом |
| качество выдачи | slayer, deadeye | исправлено в коде | slayer 61.5M repro, deadeye 8.1M и jugg 4.74M через ремонт seeds; necro, saboteur — нет составных ходов |

## Приоритеты

1. **Закрыть волну 3 (идёт).** Принять G, полный `node --test`, commit; приёмка 3b на замороженном коде (прогноз `research/lab/wave3-20261209/forecast.json`) с `--baseline` волны 2.
2. **Охват модели крафта — главный блокер budget.** Rare: маршруты для `no_success_in_episodes` (essence/fossil по целевым модам, alt-regal, «купить базу с модом + доделать»), цена influence/eldritch implicit (`implicit_outside_route`), `structure_unknown`. Флаконы: база у NPC, quality — Glassblower's Bauble, enchant — Instilling Orb, моды — alteration/augment. Tattoo — цена из feed, если есть. Калибровка `k` без quotes невозможна — `k` остаётся assumed.
3. **Генератор заменяет недоступные и unknown предметы в выдаче** (elem, necro fail; 4 настоящих unknown), чтобы items не блокировал certified.
4. **Ремонт seeds, остаток.** Составные ходы: снять резерв ауры + убрать Lifetap (saboteur), источник ES cost (necro); несколько кандидатов на замену support; проверить сдвиг долей jobs из-за резерва.
5. **Обучение.** 7a (`learning effect`) на замороженном коде, затем `learning evaluate` schema 4 и пересмотр 5 отклонённых кандидатов; 7c/7d/7f по итогам (формулировки в архивном плане).
6. **Мелкое.** `dps_scope` у миньонов; парный тест общих метрик обучения; Momentum и `Speed` в PoB; Charged Traps без зарядов; польза Supports при сконфигурированных зарядах; бюджетные замены с потерей урона; формулировка Item Rarity (доказательства переименования нет).

Протокол каждого пакета: прогноз до замера → целевые контроли → полный `node --test` → commit координатором → frozen acceptance из корня проекта → artifact QA. Негативные прогоны сохранять; не перезапускать тот же код до удачи; не менять gates и denominator ради цели.

## Отложено

- Свежие цены (`price refresh`) — сеть только по запросу пользователя (последнее обновление 09.12.2026).
- Массовые ablations и retraining — только после 7a и с согласия пользователя.
- Референсная сила по корпусу, Timeless/Tattoos/Runegrafts, вложенные Clusters — до evidence по точности.
- UI: automation=false; supervisor/GUI не проверены.
