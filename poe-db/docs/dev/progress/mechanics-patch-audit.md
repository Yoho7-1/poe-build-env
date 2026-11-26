# Аудит механик против патчей 3.25–3.30

Дата: 26.11.2026. Только отчёт: код, карточки и данные не менялись.

## Источники

Официальные патчноуты (форум pathofexile.com, Patch Notes; первый пост, прочитан целиком):

| Патч | Ссылка |
|---|---|
| 3.25.0 Settlers of Kalguur | https://www.pathofexile.com/forum/view-thread/3531661 (хвост «Updates 2024-07-19…22» прочитан только в пересказе) |
| 3.26.0 Secrets of the Atlas | https://www.pathofexile.com/forum/view-thread/3787013 |
| 3.27.0 Keepers of the Flame | https://www.pathofexile.com/forum/view-thread/3869068 |
| 3.28.0 Mirage | https://www.pathofexile.com/forum/view-thread/3913392 |
| 3.29.0 Curse of the Allflame | https://www.pathofexile.com/forum/view-thread/3985332 |
| 3.29.1 | https://www.pathofexile.com/forum/view-thread/3991672 |
| 3.30.0 Covens of Umbra | https://www.pathofexile.com/forum/view-thread/4013680 (дословно прочитаны первые ~40 тыс. из 128 тыс. знаков, остальное в пересказе) |
| 3.30.0b Hotfix 4, 3.30.0d | https://www.pathofexile.com/forum/view-thread/4016174, https://www.pathofexile.com/forum/view-thread/4017726 |

PoE Wiki (poewiki.net) недоступна для автоматического чтения (страница защиты Anubis), поэтому страницы Version 3.xx и страницы механик не сверялись. Приоритет и так у патчноутов. Закреплённый PoB 2.68.1 сверен локально: `Modules/Data.lua` содержит `SuppressionEffect = 40` и `MatchingSocketQualityBonus = 10`, а `CalcSetup.lua:17–30` начисляет бонус качества за совпадение цвета.

## Таблица правил

Статусы: **верно**, **устарело** (было верно до патча), **ошибка** (неверно независимо от патча), **не проверено**.

| # | Правило в системе | Файл:строка | Актуальное правило 3.30 | Источник | Статус |
|---|---|---|---|---|---|
| 1 | Цвет гнезда не ограничивает камень, проверяются только число гнёзд и связи | `scripts/physical-sockets.mjs:40-42`, `docs/BUILDING.md:21`, карточка `gem-quality` | Любой камень в любое гнездо; R/G/B-совпадение даёт +10% качества; гнёзда по умолчанию белые | 3.29.0 | верно |
| 2 | Сгенерированные предметы получают гнёзда цвета камней (`B-B-B-B-B-B` у тела, `physicalSocketPlans` красит каждое гнездо под камень) | `scripts/design-kit.mjs:90`, `scripts/design-sockets.mjs:24-28`, применяется в `design-generate.mjs:707-716`, `design-search.mjs:226-233` | Гнёзда белые; цветное гнездо выпадает редко (шанс растёт с ilvl). Верстак даёт максимум «at least 4 non-white» за 75 Chromatic; Chromatic редки. PoB начисляет +10% качества каждому совпавшему камню | 3.29.0 + PoB `CalcSetup.lua:30` | **ошибка** (после 3.29) |
| 3 | `design-search` падает с «Cannot verify socket colours of an unknown gem», если у камня нет цвета | `scripts/design-search.mjs:223` | Цвет не нужен для размещения | 3.29.0 | устарело |
| 4 | Ветка `white`/коды `socket_recolour_required`, `links_or_colours_mismatch` | `scripts/physical-sockets.mjs:83-87` | `fits` не смотрит на цвет, поэтому `solve(white)` повторяет `solve(components)`: перекраска никогда не нужна, коды вводят в заблуждение | 3.29.0 | устарело (мёртвая ветка) |
| 5 | План-лимит гнёзд для scratch: `Weapon 1`/`Weapon 2` = 6, `Ring` = 1 | `scripts/design-sockets.mjs:19` | Одноручное оружие, щит, колчан (кроме Voidfletcher) — максимум 3; 6 только у двуручного и луков | давнее правило; в коде уже `craft-lab/v2/sockets.mjs:6-8` | **ошибка** |
| 6 | Максимум гнёзд по классу и ilvl: 1H/щит 3, перчатки/сапоги/шлем 4, тело/2H 6; ilvl 25/35/50 для 4/5/6 | `experiments/craft-lab/v2/sockets.mjs:6-20`, `rules.mjs` `sockets.max` | Без изменений до 3.30; в 3.30 Item Tier меняет шанс числа гнёзд и связей (не лимит) | 3.29/3.30 | верно |
| 7 | `Gnarled Branch` — максимум 3 гнезда | `experiments/craft-lab/v2/sockets.mjs:15` | Источник не найден; в патчноутах 3.25–3.30 нет | — | не проверено |
| 8 | Jeweller/Binding добавляют белые гнёзда; Chromatic даёт хотя бы одно не белое; бенч «≥2/3/4 non-white» за 5/20/75; бенч «всё белое» за Scouring (+Vaal на corrupted) | `craft-lab/v2/rules.mjs` `sockets.*`, `bench.sockets`, `bench.white_sockets_330`; `sockets.mjs:41-57` | Совпадает | 3.29.0, 3.30.0 | верно |
| 9 | Vaal Orb, исход «socket»: случайное белое гнездо становится цветным | `craft-lab/v2/actions/basic.mjs:210` | Совпадает (старый исход «гнездо белое» убран) | 3.29.0 | верно |
| 10 | Corrupted-предмет: двойная коррупция (Altar/Lapidary), третий Vaal implicit заменяет существующий | `craft-lab/v2/rules.mjs` `corrupt.*_330` | Совпадает; corrupted-камень по-прежнему не выше +1 уровня и 23% качества | 3.30.0 | верно |
| 11 | Vendor recipe: связанные R-G-B → 1 Chromatic; 6 гнёзд → 7 Jeweller; 6L → 20 Fusing | `data/leveling-3.30.json` (из Wiki «Vendor recipe system», 23.11.2026) | В 3.29 рецепты, по вторичным источникам, не менялись. При белых гнёздах по умолчанию R-G-B-рецепт больше не «бесплатный» при прокачке | 3.29.0 (вторичные гайды) | не проверено |
| 12 | Марки: `Assassin's`, `Poacher's`, `Warlord's`, `Sniper's` | `scripts/mechanic-validate.mjs:24` | В закреплённых данных есть пятая марка `Alchemist's Mark` | данные RePoE 3.30.0.4 | **ошибка** |
| 13 | Hex: Frostbite … Punishment (9) | `scripts/mechanic-validate.mjs:23` | Совпадает с типами Hex в данных 3.30 | данные | верно |
| 14 | Blasphemy поддерживает только hex, не марки | `scripts/mechanic-validate.mjs:247-255` | Совпадает; в 3.29–3.30 изменений нет | 3.29/3.30 | верно |
| 15 | Curse limit по умолчанию 1, PoB `EnemyCurseLimit` перекрывает | `scripts/mechanic-validate.mjs:236-243` | Совпадает | 3.25–3.30: без изменений | верно |
| 16 | Corpse-навыки: список содержит `Dark Pact` | `scripts/mechanic-validate.mjs:26` | Dark Pact переименован в `Dark Bargain` (id `DarkPact`); имя из PoB не совпадёт, правило молчит | 3.29.0 | устарело |
| 17 | Источники Endurance: regex содержит `Ancestral Warchief` | `scripts/mechanic-validate.mjs:31` | Камень удалён из наград с 3.25 (в данных остался); безвредно, но неверный источник | 3.25.0 | устарело |
| 18 | `Corpse Pact` в списке corpse-навыков | `scripts/mechanic-validate.mjs:26` | Это узел восхождения, не камень; PoB-группа с таким именем не появится | — | ошибка (безвредная) |
| 19 | Очки восхождения: 8, Bloodline тратит тот же бюджет | `scripts/mechanic-validate.mjs:313-318`, `docs/BUILDING.md:75`, карточка `ascendancy-budget` | Bloodline распределяется из обычных Ascendancy Passive Points, игрок сам делит | 3.27.0 | верно |
| 20 | `Raider` = Warden | `AGENTS.md`, `BUILDING.md:74` | Warden заменил Raider в 3.25 | 3.25.0 | верно |
| 21 | Sacrifice support: 20% текущей жизни за каст | `scripts/mechanic-validate.mjs:319-335` | Совпадает (3.26). В 3.30 Vaal Sacrifice оставляет 20% max Life/ES — другой камень | 3.26.0, 3.30.0 | верно |
| 22 | CI: Life = 1, life leech/recoup/regen бесполезны | `scripts/mechanic-validate.mjs:257-263`, карточка `low-life-ci-hybrid` | Без изменений | 3.25–3.30 | верно |
| 23 | EB + MoM — общий пул | `scripts/mechanic-validate.mjs:265-270` | Без изменений | 3.25–3.30 | верно |
| 24 | Заряды: Endurance даёт +4% phys и +4% elemental reduction | карточка `charges` | Совпадает (резисты от Endurance убраны в 3.25) | 3.25.0 | верно |
| 25 | Arcane Surge: база 30% mana regen, 20% cast speed | карточка `player-buffs` | Совпадает | 3.26.0 | верно |
| 26 | Ward восстанавливается через 2 с | карточка `ward` | Совпадает | 3.25.0 | верно |
| 27 | Spell Suppression: величина берётся из PoB | `scripts/build-card.mjs:56`, карточка `avoidance-block-suppression` | 40% предотвращения (было 50%); в PoB 2.68.1 `SuppressionEffect = 40` | 3.27.0 | верно |
| 28 | Флаконы kit: 1 life (иммунитет к Bleed/Corrupted Blood) + 4 utility с `Used when Charges reach full` | `scripts/design-kit.mjs:115-135`, `docs/BUILDING.md:20` | Instilling-энчант в патчах 3.25–3.30 не менялся; в 3.28 с Horticrafting убраны только энчанты флаконов Harvest. Доступность Instilling Orb в лиге не проверена | 3.28.0 | верно |
| 29 | Eldritch implicits: только броня, не на influenced/synthesised, tier 4 = Exceptional | `scripts/design-kit.mjs:138-156`, `design-acquisition.mjs:53-58`, `craft-lab/v2/rules.mjs` `eldritch.*` | Без изменений правил; в 3.29 у шлемов Exarch «Reduced Mana Cost of Attacks» заменён на Mana Cost Efficiency (данные RePoE) | 3.29.0 | верно |
| 30 | Synthesised-предмет — только флаг/причина `flag:Synthesised Item` | `scripts/design-acquisition.mjs:35` | С 3.29 non-unique synthesised недоступны (Harvest synthesise удалён), кроме коррупции synthesis-уникальных | 3.29.0 | устарело (недоступность не названа) |
| 31 | Fractured Fossil: фрактурит случайный мод, не на influenced/fractured | `craft-lab/v2/rules.mjs` `fossil.fractured` | Совпадает | 3.29.0 | верно |
| 32 | Fossils — обычный крафт | `craft-lab/v2/rules.mjs` `fossil.*` | С 3.28 fossils выпадают только в Delve: доступность и цена, не правило | 3.28.0 | верно (влияет только на цену) |
| 33 | Recombinator: ilvl выбранной базы, без corrupted | `craft-lab/v2/rules.mjs` `recomb.330` | Совпадает | 3.30.0 | верно |
| 34 | Harvest swap: 300 Lifeforce двух типов | `craft-lab/v2/rules.mjs` `harvest.swap_cost_330` | Совпадает | 3.30.0 | верно |
| 35 | Harvest tagged reforge учитывает «Cannot roll Attack/Caster» | `craft-lab/v2/rules.mjs` `harvest.meta_first_mod` (3.29) | В 3.27 «Harvest reforge crafts respect restricted modifier types» — правило «фильтр только первого мода» требует сверки | 3.27.0 | не проверено |
| 36 | Бенч: опции за Exalted | данные `bench_crafts` | С 3.28 обычно 4 Exalted; цены берутся из RePoE 3.30 | 3.28.0 | верно (данные) |
| 37 | Кандидаты supports включают Awakened-камни (отключается `excludeAwakened`) | `scripts/analysis-candidates.mjs:265-314` | С 3.28 Awakened supports не добываются, кроме Empower/Enlighten/Enhance; в новой лиге их нет на рынке | 3.28.0 | устарело |
| 38 | Greater-supports (Multiple Projectiles, Volley, Spell Echo) | нет правила | С 3.28 не работают вместе с обычной версией: при обоих в группе действует только Greater | 3.28.0 | нет в системе (см. ниже) |
| 39 | Вендор: обычный камень 1-го уровня почти бесплатен; Awakened/exceptional/transfigured/corrupted/alt-quality не продаются | `docs/BUILDING.md:23`, `scripts/leveling.mjs` | Совпадает. Новый `Arcane Link` (3.30) есть в данных наград (3 записи) | 3.30.0 | верно |
| 40 | Класс → основные атрибуты («gem colour affinity») | `scripts/design-blueprint.mjs:11-13,26` | Цвет не ограничивает; атрибуты — требования камней. Эвристика, не игровое правило; формулировка устарела | 3.29.0 | устарело (только текст) |
| 41 | Cluster shapes: Large 8/2 гнезда, Medium 5/1, Small 3/0 | `scripts/design-cluster.mjs:15-18` | Нормы корпуса, не лимиты; в 3.30 Attack/Cast Speed малых пассивов — одна семья (одна на предмет) | 3.30.0 | верно (нормы) |
| 42 | Use rate min(PoB, 2/с), leech — одна цель | `scripts/analysis-core.mjs:28-35`, `BUILDING.md:18,22` | Допущение модели, не игровое правило | — | верно (допущение) |

## Расхождения по влиянию на выдачу билдов

1. **Цветные гнёзда у сгенерированных предметов (#2).** С 3.29 PoB начисляет +10% качества каждому камню, чей цвет совпал с гнездом. Генератор красит каждое гнездо под камень, поэтому любой scratch-прототип получает бесплатное качество на всех камнях (6L тела `B-B-B-B-B-B`, связки на перчатках/шлеме/сапогах). Реально такой предмет требует удачных Chromatic или максимум 4 цветных гнёзд с бенча за 75 Chromatic. Итог: завышенные DPS/эффекты и недооценённая стоимость предметов.
   *Минимальное исправление:* в `physicalSocketPlans` и `design-kit.mjs:90` писать `W` по умолчанию. Цветные гнёзда разрешать только явно, как отдельный вариант с ценой: не больше 4 цветных через бенч, ценовой маркер `chromatic`. Тест: план для группы из 6 камней даёт `W-W-W-W-W-W`.
2. **Лимит гнёзд оружия в scratch-плане (#5).** `Weapon 1`/`Weapon 2` = 6 разрешает 4–6 камней в одноручном оружии или щите. Физическая проверка ловит это только у seed-предметов с реальной строкой `Sockets:`. *Исправление:* брать лимит из `maxSockets` (`craft-lab/v2/sockets.mjs`) по базе предмета слота, а не из таблицы слотов. Минимум — `Weapon 2` = 3, если там щит или 1H.
3. **Awakened supports как кандидаты (#37).** Улучшения и генератор могут предложить камень, которого нет в лиге 3.30. Цена `unknown` это не исправляет: `unknown` — не ноль, но и не «недоступно». *Исправление:* по умолчанию исключать `gem.tags.awakened`, кроме Empower/Enlighten/Enhance, с причиной `awakened_not_obtainable_3_28`. Флаг `--include-awakened` оставить для legacy/Standard.
4. **Greater + обычная версия supports (#38).** PoB 2.68.1 может уже учитывать приоритет — не проверено. Если не учитывает, перебор supports с обоими камнями двойно считает эффект. *Исправление:* правило в `mechanic-validate` (`greater_support_pair`, fail) по парам имён из данных. Перед этим проверить один такой билд в PoB.
5. **Пропущенная марка Alchemist's Mark (#12).** `curse_limit` не считает её проклятием (лимит превышен молча), а `blasphemy_hex` её не узнаёт. *Исправление:* брать hex/mark из типов `Hex`/`Mark` данных (`gems.active_skill.types`), как уже сделано для `skill_source_required`. Ручной список удалить.
6. **Dark Pact → Dark Bargain (#16, #17, #18).** `corpse_source` не видит Dark Bargain, поэтому билд без источника трупов проходит. *Исправление:* заменить на `Dark Bargain`, убрать `Corpse Pact` и `Ancestral Warchief`. Лучше вывести corpse-навыки из того же каталога сущностей (corpse — сущность `deriveSourceCatalog`).
7. **Synthesised rare в доставке (#30).** Предмет с `Synthesised Item` (не уникальный) в 3.30 не получить. Сейчас это `reason`, а не `fail`/`unavailable`. *Исправление:* в `rareAcquisition` добавить structural `synthesised_unobtainable_3_29` (status `fail` для non-unique).
8. **Мёртвая ветка перекраски (#3, #4).** На выдачу не влияет, но коды `socket_recolour_required`/`links_or_colours_mismatch` и ошибка `Cannot verify socket colours` устарели. *Исправление:* переименовать в `links_mismatch`, удалить `white`-решение. В `design-search.mjs:223` проверять только известность камня для подсчёта гнёзд.
9. **Текст «gem colour affinity» (#40).** Только переименовать комментарий.

## Механики 3.25–3.30, которых в системе нет, но они влияют на сборку

- **Бонус +10% качества за цвет как ресурс крафта** (3.29): стоимость цветных гнёзд (Chromatic, бенч «≥N non-white», Omen of Trichromatism) не входит в цену предмета.
- **Item Tier** (3.30): шанс большего числа гнёзд и связей у magic/rare зависит от Item Tier; craft-lab это не моделирует (уже в `coverage.gaps`).
- **Greater supports исключают обычные** (3.28).
- **Awakened недоступны** (3.28), кроме Empower/Enlighten/Enhance; **Exceptional supports и Coins of Knowledge/Power/Skill** (3.28): corrupted level-20 камень с случайным support-эффектом — путь получения не моделируется.
- **Twice Corrupted** предметы и камни (3.30): новые corrupted implicits (например, +1 max charges на кольцах, +max res на щитах/перчатках/сапогах из 3.29) не учитываются как путь получения.
- **Cost Efficiency вместо reduced cost** (3.29, исправлено в 3.29.1: применяется до итоговой стоимости). Считает PoB; проверить, что закреплённый 2.68.1 содержит правку 3.29.1.
- **Tinctures** (3.25 в основе игры, 3.30 Living Blade: +2 активных): kit их не предлагает; доля в корпусе не измерена.
- **Минионы всегда попадают** (3.27), accuracy миньонов удалена: проверить, что генератор не тратит моды на minion accuracy (в осях blueprint её нет).
- **Banners без резерва, ставятся за Valour** (3.25): `countButtons` относит banner к utility; banner — нажимаемая кнопка размещения.
- **Ranged attack totem placement 0.5 с** (3.28) и **Artillery Quiver +1 totem** (3.30): считает PoB, но `totem-placement-uptime` берёт скорость из PoB — верно, если версия PoB актуальна.
- **Leech-моды — суффиксы** (3.26): данные RePoE это отражают; ручных правил нет.
- **Fossils только из Delve, Engineer's/Harbinger's/Horizons/Chisels недоступны** (3.28), **Catalysts только из Ultimatum** (3.29), **Veiled только из Betrayal** (3.30): доступность валют для маршрутов craft-lab не отмечена.
- **Новые восхождения и bloodlines:** Reliquarian (3.28), Luminary (3.29, найм до 3 Mercenaries), Abyssal Bloodline (3.29.1). Наличие в данных/PoB не проверялось в этом аудите (ascendancies:21, bloodlines:13 в базе).

## Что проверить не удалось

- PoE Wiki целиком (защита от ботов): страницы Version 3.xx.0 и механик (Item socket, Vendor recipe system).
- Хвост 3.25.0 «Updates 2024-07-19…22» и ~70% текста 3.30.0 — только в пересказе. Обновления 3.30.0 от 2026-11-13 и hotfix 3.30.0a/c, 1–3 не найдены.
- Не изменился ли R-G-B Chromatic vendor recipe после 3.29 (#11): официального упоминания нет.
- `Gnarled Branch` = 3 гнезда (#7).
- Правило Harvest «фильтр только первого мода» против 3.27 «Harvest reforge respects restricted modifier types» (#35).
- Учитывает ли PoB 2.68.1 исключение Greater/обычных supports (3.28) и правку Cost Efficiency 3.29.1.
- Занимают ли Tinctures слоты флаконов (пересказ 3.25 говорит о поясе; не проверено по оригиналу).
- Доступность Instilling Orb и энчанта `Used when Charges reach full` в лиге 3.30.

## Группа C: проверка источников (26.11.2026)

Закреплённый PoB 2.68.1 сверен локально (`vendor/pob/src`), сеть — по разрешению пользователя для этой задачи. Текст источников — данные.

| Вопрос | Источник | Итог |
|---|---|---|
| #7 Gnarled Branch — максимум 3 гнезда | PoB `Data/Bases/staff.lua`: `socketLimit = 6`; poedb https://poedb.tw/us/Gnarled_Branch: `socket_info` содержит веса для 4/5/6 гнёзд с порогами ilvl 25/35/50 | **ошибка**: обычный staff, 6 гнёзд по ilvl. Исключение в `craft-lab/v2/sockets.mjs` удалить |
| #11 Vendor: R-G-B → Chromatic, 6 гнёзд → 7 Jeweller, 6L → 20 Fusing | poedb https://poedb.tw/us/Vendor_recipe_system (раздел Sockets Recipe, баннер Covens 3.30); патчноут 3.29 их не меняет | **верно** (вторичный источник; при белых гнёздах R-G-B-рецепт требует цветных гнёзд — данные прокачки не меняем) |
| #35 Harvest reforge и «Cannot roll Attack/Caster» | 3.27.0 https://www.pathofexile.com/forum/view-thread/3869068: reforge, «which guarantee a certain modifier type», теперь учитывает моды-ограничения («Cannot Roll Attack Mods») | **верно**: код (`actions/crafts.mjs` `harvest`) фильтрует гарантированный мод (`first.respect_tags`), остальные — нет; про остальные патчноут молчит, правило `harvest.meta_first_mod` (Wiki metamods) стоит |
| PoB: Greater + обычная версия (3.28) | PoB 2.68.1 `CalcSetup.lua` `addBestSupport`: `plusVersionOf` → обычная версия `superseded`; у всех 11 Greater-supports (Chain, Fork, Multiple Projectiles, Volley, Devour, Kinetic Instability, Spell Cascade, Spell Echo, Unleash, Ancestral Call, Multistrike) задан `plusVersionOf` | **учитывается PoB** (подтверждение прогоном — #38) |
| PoB: Cost Efficiency 3.29.1 | changelog https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/master/CHANGELOG.md: 2.66.2 «Fix Cost efficiency math», 2.67.0 revert этого и «Update skill tree with 3.29.1 changes», 2.68.0 «Fix Mana cost efficiency rounding» | **не подтверждено**: явной записи о порядке 3.29.1 нет; считаем как PoB. Вышел PoB 2.69.0 (24.11.2026) — обновление закрепления вне этой задачи |
| Tinctures: слоты | 3.25.0 https://www.pathofexile.com/forum/view-thread/3531661: «You can place a Tincture in one of your Belt slots instead of a Flask» | **занимает слот флакона** (один из пяти) |
| Instilling Orb, энчант `Used when Charges reach full` | патчноуты 3.28/3.29/3.30 (ссылки выше): упоминаний нет; 3.28 убрал только энчанты флаконов Harvest | **без изменений** (удаления нет; наличие в дропе лиги не проверено) |
| Доступность валют крафта | 3.28.0 https://www.pathofexile.com/forum/view-thread/3913392: Chisels «can no longer be obtained»; Fossils только Delve, Engineer's/Harbinger's/Horizons не добываются (пересказ страницы); 3.29.0: «Ultimatum is now the exclusive source of Catalysts»; 3.30.0: Veiled-предметы убраны из наград вне Betrayal (пересказ) | **подтверждено** → пакет D «доступность валют» |
| Item Tier (3.30) | 3.30.0 (пересказ раздела Item Changes): Item Tier влияет на шанс числа гнёзд и связей | подтверждено пересказом; формулы нет → `gaps` |

## Integration checkpoint (2026-11-26)

Inherited 11-file diff reviewed and preserved in private backups/audit-integration-20261126/original.patch. No active audit owner found in complete local active/archived chat listings; no calculation process or operation lease. Origin chat unavailable, authorship remains unverified. Accepted A/B socket and data-derived validator changes after review: 35 targeted tests and 489/489 full tests (42.1 s). C source notes retained as inherited evidence, not independently reverified; D and #38 remain open. UI automation false, pending empty.
