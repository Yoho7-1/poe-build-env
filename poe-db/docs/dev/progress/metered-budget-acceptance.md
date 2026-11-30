# Self-degen guard и metered job budgets — acceptance 30.11.2026

Политика табло прежняя: 10 задач, 160 generation + 24 refinement + 30 robustness. Прогнозы записаны до прогонов (private `research/lab/request-fit-20261127/*-forecast.json`).

| Код | Fingerprint (начало) | Valid | Request fit | Certified | Время | Статус |
|---|---|---|---|---|---|---|
| 4f5f10d | 835186c0 | 7/10 | 5 pass, 5 unknown | 0 | — | прежняя принятая база |
| 3b92b94 | bccf9435 | 9/10 | 8 pass, 2 unknown | 0 | 7.8 мин | отклонён: fit HFT держался на неоплаченном RF degen |
| c363a60 (self-degen) | 17f26971 | 9/10 | 8 pass, 2 unknown | 0 | 15.3 мин | Champion проходит; Skeletons регрессировал до no_prototype |
| a8b78e3 (metered) | bf829b3d | 10/10 | 9 pass, 1 unknown | 0 | 4.2 мин | несопоставим: запуск из poe-db, все refinement упали ENOENT, support evidence omitted |
| 2d1109d (path fix) | 039b8b74 | 10/10 | 9 pass, 1 unknown | 0 | 4.0 мин | текущий; refinement done везде, support evidence recorded 10/10 |

## Что исправлено

1. **Self-degen (fc8e878).** В pinned PoB `Net*Regen` уже вычитает build degeneration (RF, Blood Rage). Проверка ресурсов падает, если при `TotalBuildDegen > 0` сумма `Net*Regen` + single-target leech − стоимость умения отрицательна. Если стоимости нет, она считается нулём. Поля добавлены в урезанный вывод генератора. Реальный контроль: Fireball fixture + RF → fail life (−1624/с); RF of Arcane Devotion → degen 841/с.
2. **Metered job budgets (a8b78e3).** Доля задачи недосчитывала вспомогательные вызовы движка: запуск class defaults, encounter-анализы, export replay. Четвёртая seed-задача Skeletons упёрлась в глобальный лимит 160. Генерация остановилась как partial и отбросила уже прошедший проверку source-2 seed. Теперь `Budget.left()` учитывает расход calculation-control с начала задачи; `budget_share.metered` пишется в отчёт. Целевой контроль Skeletons: generation done 158/160, fit pass.

3. **Пути handoff (2d1109d).** Refinement-запросы содержат project-relative `local_base_xml`; при запуске CLI не из корня проекта каждый refinement падал с ENOENT. Workflow сохранял generation-кандидата, а неизвестный расход стадии обнулял бюджет final support evidence. Теперь такие пути разрешаются от корня проекта, если не существуют от текущей папки. Табло по-прежнему запускать из корня проекта (`node poe-db/scripts/agent.mjs ...`).

## Artifact QA (2d1109d, 60 metered calls)

Все 10 сборок: share export/import round trip (bytes equal, 800 stats, 0 mismatches), fresh replay без кэша без расхождений, совпадают state key и main skill, PoB Notes в ASCII, RU guides без NaN/undefined. Классификация: 10 conditional, 0 ready, 0 no_delivery. Support probes: 47 из 50 damage-positive; Momentum (Deadeye), Endurance Charge on Melee Stun (Jugg), Charged Traps (Saboteur) — damage non-positive, utility unknown. Положительный урон не сертифицирует Support как сильный.

## Проверки и ограничения

- Ни один выданный артефакт не имеет непокрытого build degen. В XML HFT есть RF of Arcane Devotion, но только в неактивном skill set; PoB `TotalBuildDegen` отсутствует. Jugg/Cyclone используют Blood Rage, регенерация его покрывает.
- Metered-доли всё ещё могут превышать cap на 1–3 вызова (безусловные финальные шаги) в пределах запаса 4. Это учёт, а не гарантия.
- Оставшийся unknown: `saboteur-explosive-trap:budget` (цены/acquisition). Certified 0: ограничения из SYSTEM-ROADMAP (author unparsed, scenarios, utility costs, gameplay upkeep) не сняты.
- Время прогона зависит от calculation cache и не доказывает ускорение.
- QA-лимит 60 вызовов израсходован полностью; при большем числе задач его нужно поднять.

## Saboteur budget (29a7753)

Единственный unknown fit — `saboteur-explosive-trap:budget` (300 chaos). Это не дефект расчёта: бюджет требует датированных подтверждённых quotes на delivered variants, а их нет ни для одной из 17 позиций (`variant_quote_missing`): 10 готовых rare предметов автора, 5 flasks, Gemcutter's Prism x20, Vaal Grace. Рыночный feed не оценивает готовые rare; локальный snapshot устарел (6 дней при пороге 3).

Найден и исправлен дефект выдачи: workflow писал `quote-requests.json` без `market_reference`, хотя LOCAL-PRICES это обещает (их добавлял только `price ledger finalize`). Теперь строки несут справочную цену локального snapshot или причину её отсутствия. Контроль Saboteur: Atziri's Foible ~4c, Prism 1.7c/шт., Vaal Grace ~130c (`variant_not_priced`), все `stale_snapshot`; rares и flasks — unknown с причиной. Справочные цены не quotes и не переводят budget в pass.

Закрыть unknown можно только данными: свежий `price refresh` (сеть, по запросу пользователя) и пользовательские quotes на 10 rares и flasks по `quote-draft.json`; либо отдельная функция — замена авторских rare на оцениваемые предметы под бюджет (не реализована).
