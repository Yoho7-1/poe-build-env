# Sockets и обязательные сценарии — 2026-12-09

Пункт дорожной карты «Сценарии и sockets». Прогноз записан до правки кода: `research/lab/plan-20261209/sockets-forecast.json`. Не закоммичено.

## Почему `sockets` был unknown

| Задача | Код | Причина на XML |
|---|---|---|
| champion-open-skill | `unassigned_skill_group` (группа 2) | Группа `Shield Charge + Faster Attacks + Frostblink` без слота в PoB. Проверка ставила unknown, не ища физическое место. |
| champion-open-skill | `socket_relink_required` (Boots) | Boots `R-R-R-R` (один 4L): `Flesh and Stone + Enlighten` (связанная группа) и `Molten Shell` (без supports). Свободный камень мог стоять только в компонентах, которые связанные группы не используют; в одном 4L таких нет. |
| jugg-ground-slam | `group_link_partition_unverified` (Gloves) | Gloves `R-R-R-R`: `Precision + Arrogance Support` и `War Banner (выкл.) + More Duration`. Двум связанным группам нужны два компонента, а есть один 4L; общий линк не проверялся. |

## Что изменено (`scripts/physical-sockets.mjs`)

- **Общий линк.** Если раздельные компоненты не помещаются, группы могут делить один линк, только если ни один support одной группы не может поддержать активный камень другой. Это проверяется по `support_gem.allowed_types`/`excluded_types` по семантике PoB (`doesTypeExpressionMatch`, RPN с AND/OR/NOT). Возможное «да» трактуется широко: учитываются minion types, `added_types` других supports, дубликаты записей и secondary effect активного камня. Когда взаимодействия нет, раздельная модель групп в PoB совпадает с реальным линком, поэтому pass. Если взаимодействие есть, статус unknown `shared_link_cross_support` с перечнем пар. Без данных о правилах — unknown `support_type_data_unavailable`.
- **Enlighten.** Если Enlighten достаёт до камня другой группы, это принимается: он только снижает cost/reservation, а значит PoB завышает стоимость, то есть ошибается в безопасную сторону. Пары выводятся в `notes[].code=cost_only_cross_support`. Упаковка групп Enlighten в `design-sockets` не менялась.
- **Группа без слота.** Её размещаем в предмет активного набора, если сокеты и линки вмещают её рядом с уже стоящими группами (с тем же правилом общего линка). Предметы с модификаторами `Socketed` пропускаются: PoB не применял их к этой группе. Слоты с выключенными группами пробуются последними. Результат пишется в `placements[]` (слот, основание, пропущенные слоты с причинами), а у назначения ставится `inferred_slot`.
  - Места нет ни в одном предмете при всех шести занятых gear-слотах (только по числу сокетов) — fail `unassigned_skill_group_no_room`.
  - Во всех остальных случаях (relink, socketed-моды, пустой слот, нет данных) — unknown `unassigned_skill_group` с `tried[]`.
- Логика проверки одного предмета вынесена в `solveSlot`. Прежние коды и правило для заблокированных (Corrupted/Mirrored) предметов сохранены. Форма отчёта расширена только новыми полями `placements` и `notes`, поэтому delivery gate менять не нужно.

## Замер до/после (офлайн, без PoB)

183 XML в `research/lab/request-fit-20261127/delivery-metered` и `research/lab/benchmarks/scoreboard-item-legality-1-20261130`:

| | pass | unknown | fail |
|---|---|---|---|
| до | 160 | 21 | 2 |
| после | 171 | 10 | 2 |

- Изменились только переходы unknown → pass (11 XML: все варианты bladeblast-champion seed/repair/prototype/candidate и groundslam-jugg). Ни одного перехода pass → unknown/fail.
- Сданные XML: champion-open-skill → **pass**, группа 2 размещена в `Weapon 2` (пустой 3L `Titanium Spirit Shield`), в Boots пара Enlighten → Molten Shell помечена как cost-only. jugg-ground-slam → **pass**: `Arrogance` требует `HasReservation`, а у War Banner его нет; `More Duration` требует `Duration`, а у Precision его нет. Прогноз подтвердился.
- Оставшиеся unknown честные: bladeblast-champion source-2 — `shared_link_cross_support` (Efficacy/Brutality реально поддержали бы Frostblink в общем линке); summonragingspirit-necromancer — `socket_relink_required` на Weapon 2 (одна группа, линков не хватает). Два fail — `physical_socket_capacity` (boneshatter-champion seed, Helmet).

## Обязательные сценарии (`scripts/design-robustness.mjs`)

В `scoreboard-item-legality-1-20261130`:
- Skeletons: обязательные `boss:map_boss:partial_flasks` и `rare:partial_flasks`, оба pass.
- Champion: флаконов нет, поэтому обязательные сводятся к `boss:map_boss` и `rare`, оба pass.
- `missing_mandatory` пуст в обоих отчётах. Пробелы были не в покрытии, а в устойчивости и в точности отчёта.

Изменения:
- Обязательные сценарии считаются первыми, затем их чистые двойники (fallback для flask-двойника и источник baseline summary), стресс-сценарии — потом. При тесном бюджете первыми отрезаются стресс-сценарии. Порядок в отчёте прежний — порядок плана.
- Новое поле `missing_mandatory_detail` (в `summary` и в `request_assessment`): `[{id, reason, cost?, left?, error?}]`. `reason` — причина пропуска, `error` или `not_planned`, если опции не запланировали сценарий. `missing_mandatory` остался массивом строк, scoreboard не затронут. Политика обязательности не ослаблена.

## Проверка

- `node --check` по обоим файлам.
- `node --test test/physical-sockets.test.mjs` (новый, синтетические данные), `test/feasibility-budget.test.mjs`, `test/design-integrity.test.mjs`: 25/25.
- `test/feasibility-pob.test.mjs`: 3/3.
- `test/design-robustness.test.mjs` с фильтром «calculation limit», куда добавлены проверка `missing_mandatory_detail` и прогон «обязательный сначала»: 1/1.
- Scoreboard не запускался.

## Вне моей зоны (на будущее)

- В отчёте Skeletons `dps_scope: "player"` при `dps_basis: "FullDPS"` у миньон-билда. Обязательные критерии задачи — только резисты, поэтому на вердикт это не влияет. Но для запроса с `minimum_boss_dps` у миньонов метку области стоит проверить (`analysis-encounter`).
- В `design-workflow.mjs` (строка 167) можно выводить `missing_mandatory_detail` вместо голых id. Файл не мой.
