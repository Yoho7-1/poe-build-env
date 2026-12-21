# Пакет N (волна 4): охват оценки крафта rare — 09.12.2026

План: P3 в `SYSTEM-ROADMAP.md`. Свои файлы: `rare-craft-price.mjs`, `craft-estimate.mjs`, `poe-db/experiments/craft-lab/*`, `item-appraise.mjs` (только распознавание), новые тесты.
Прогноз: private `research/lab/wave4-20261209/N-forecast.json` (записан до замера). Рабочие скрипты и замеры: private `research/lab/wave4-20261209/N/`.

## Статус

Готово: код, целевые тесты, замер, отчёт. Commit не делал (координатор).

**Итог:** волна 2 — 15/88 полных оценок на опциях по умолчанию (было 10), **23/88** с опцией `craft_pricing.escalate` (прогноз 20, диапазон 14–30); волна 3 — 7/57 без изменений (прогноз +5 не сбылся).

## Находки до правок

- Метрика: 88 rare на артефактах волны 2 (`scoreboard-wave2-20261209`), офлайн-повтор `craft-measure-after` 09.12 — 10 `craft_upper_bound_confirmed`. Табло волны 3 считало craft-оценку только для 9 из 57 rare (остальные без `craft_price`), поэтому «0/88» в нём — не результат модели.
- Одна из 37 `no_success_in_episodes` — на самом деле ошибка `Ambiguous base name` (Spike-Point Arrow Quiver: legacy `Quiver13` и `QuiverNew8`). `rareCraftPrice` ставил причину `no_success_in_episodes`, если ни один маршрут не дал оценки, даже когда все маршруты упали с ошибкой.
- Главная причина провалов эссенций: `meets()` craft-lab считает tier через `tierInfo`, где essence-only моды исключены, поэтому у них tier `null`. 321 из 440 модов Deafening-эссенций — essence-only. Маршрут эссенции по такому типу не может выполнить цель никогда: принудительный мод занимает группу, и натуральный мод того же типа выпасть не может.

## Сделано (код)

- craft-lab `draw.mjs`: `essenceEquivalentTier` и `conditionTier`; `session.mjs` `meets()` берёт tier через `conditionTier`. Новое правило `tier.essence_equivalent` (confidence `model`): essence-only мод ставится на натуральную лестницу своего типа — лучший натуральный tier, минимумы всех статов которого не выше минимумов мода эссенции (те же статы, неотрицательные диапазоны). Пример: Deafening Essence of Rage (51–58 Strength) — T1 на кольце (там лестница кончается на 51–55), T2 на поясе (есть 56–60). Затрагивает только условия цели, не генерацию.
- `craft-estimate.mjs`:
  - **Шкала тиров цели.** Appraise нумерует tier среди тиров, которые база может получить на ilvl доставленного предмета (`tier_scope: base_ilvl`), а `meets()` craft-lab — на лестнице ilvl 100. Ниже уровня топ-тира номера расходятся (T3 на ilvl 84 = T4 на ilvl 100), и сырая цель требует мод лучше доставленного или вовсе недоступный на этом ilvl. `resolvedScenario` переводит цель в позицию доставленного мода на лестнице 100 («не хуже доставленного»); перевод виден в `target_scale` оценки (`targetScale()`). Затронуто 30 из 88 acquisition волны 2 (5 из `no_success`, 9 eldritch, 3 из уже подтверждённых). Правильнее экспортировать цель сразу в шкале craft-lab — запрос на проводку в `design-acquisition.mjs` ниже.
  - `resolvedScenario`: неоднозначное имя базы (legacy и новые колчаны с одним именем) выбирается по base implicits из acquisition; иначе `not_estimable: base_unresolved` вместо исключения.
  - `essencePolicies`: эссенция предлагается, только если её мод проходит целевой tier (иначе принудительный мод блокирует тип на весь маршрут); типы идут от самого трудного (наименьшая доля допустимых тиров в пуле свежего предмета, поле `target_share`).
  - маршрут с эссенцией перечисляет правило `tier.essence_equivalent` в `rules`/`approximations`.
- `rare-craft-price.mjs`:
  - причина `route_not_estimable`, если ни один маршрут не запустился (раньше — `no_success_in_episodes`).
  - `eldritchImplicitPrice`: eldritch implicit тира 1–4 оценивается своим маршрутом — повтор Ember (exarch) или Ichor (eater) тира implicit до точного implicit (правило craft-lab `eldritch.implicits`, стороны независимы). Компонент `eldritch_component`, в `total` добавляются суммы p10/mean/p90 по сторонам (`total.eldritch_included`), даты цен Ember/Ichor входят в `price_dates` (проверка свежести в `craftUpperBound`). Тир 5–6 (`…Uber…EldritchImplicit5/6`) достижим только через Orb of Conflict — остаётся `implicit_outside_route` с причиной `eldritch_tier_needs_conflict`. Eldritch считается до явного маршрута: если implicit не оценивается, явный крафт не симулируется.

- `rare-craft-price.mjs` `craft_pricing.escalate` (boolean, по умолчанию false): если результат `low_sample` (есть успехи, но меньше 5), оценка один раз повторяется на пределе craft-lab — эпизодов 20000/max_steps (400 при 50 шагах); в результате поле `escalation`. По умолчанию выключено: такой повтор занимает ~12–19 мин на rare.

## Пункт 3: `structure_unknown` (14 строк волны 2) — классификация, без новых маршрутов

Разбор: private `research/lab/wave4-20261209/N/structure-unknown.json` (тексты из `prototype.xml` задач).

| Класс | Строк | Строки | Что нужно |
|---|---|---|---|
| Устаревшая формулировка 3.29 «N% increased Rarity of Items found» (в 3.30 — «+N% to Item Rarity»); appraise намеренно не сопоставляет её с модом 3.30 | 4 | elem Ring 1, guardian Ring 2, necro Helmet, necro Gloves | Источник текста предмета (генератор / шаблоны предметов) должен писать текст 3.30. Это бэклог «формулировка Item Rarity», не крафт. Алиас в appraise не добавлял: устаревший текст сознательно помечается как чужой |
| Essence-only мод на готовом предмете (`ManaReservationEfficiencyEssence7`, `LocalIncreasedEnergyShieldEssenceChest7__`) | 2 | champion Helmet, guardian Body Armour (+ бенч, см. ниже) | Acquisition должен требовать маршрут эссенции с этим модом. Сейчас мод помечается `not_in_base_pool`; после правки `meets()` маршрут технически возможен, но acquisition его не строит (`design-acquisition.mjs`, не мой файл) |
| Мод мастера без маркера `{crafted}` в тексте PoB (`EinharMasterFlatArmour2_/3`) → `too_many_prefixes` | 2 | guardian Body Armour, occultist Helmet | Распознавание: строка совпала с бенч-модом и натуральным одновременно; нужно правило «бенч-мод без маркера = crafted, если иначе префиксов слишком много». Отложено: меняет структурный разбор, а не крафт |
| Veiled/unveiled мод Jun (`JunMasterVeiledMovementVelocity…`) | 1 | guardian Boots | Маршрут Veiled Orb / Betrayal unveil — вне пакета |
| Источник implicit не подтверждён: corrupted implicit (`V2ChaosResistanceCorrupted`), implicit уникальной базы (`IncreasedLifeUniqueQuiver21` на перчатках), essence-implicit (`DegenerationDamageEssence_1`) | 3 | elem Ring 2 (corrupted), champion Gloves, necro Gloves (+ Item Rarity) | Corruption/особые implicit — вне модели; `IncreasedLifeUniqueQuiver21` на перчатках, вероятно, ошибка генератора предмета |
| Натуральный мод вне пула базы: `IncreasedMana2` на Crystal Wand, `LocalIncreasedEnergyShield8/9` на Crystal Belt / Praetor Crown, `IncreasedAccuracyPercentInfluence1` на Hubris Circlet | 3 | elem Wand, occultist Belt (+ influence), occultist Helmet, elem Helmet | Предмет, скорее всего, невозможен как обычный rare (мод требует influence или чужого класса); вопрос легальности генератора, не крафта |
| Нераспознанная строка abyss jewel «10 to 13 Added Spell Chaos Damage while holding a Shield» (`merged_lines_possible`) | 1 | elem Belt Abyssal Socket 1 | Распознавание шаблона «N to M Added …» для abyss jewel; отдельная правка appraise |

Строки пересекаются (у одной строки бывает две причины), поэтому в сумме больше 14. Ни один класс не даёт полной оценки крафта без нового маршрута или правки чужого модуля.

## Запросы на проводку (чужие файлы)

1. **`design-acquisition.mjs` (цель в шкале craft-lab).** `craftsim_scenario.target` сейчас несёт tier на лестнице ilvl предмета (`tier_scope: base_ilvl`), а `min_tier` craft-lab считается на лестнице ilvl 100. Сейчас перевод делает `craft-estimate.resolvedScenario`; правильнее экспортировать цель сразу в шкале craft-lab. Правка в строке 91: вместо `{type:m.type,tier:m.tier}` писать позицию мода на лестнице 100 — `tierInfo(cat,item,cat.mods.get(m.id),tags,100).tier` (как в `scenarioOf` в `craft-estimate.mjs`). После этого перевод в `craft-estimate` станет пустым (оставить как страховку).
2. **`design-acquisition.mjs` (essence-only моды в доставленном предмете).** Мод вроде `ManaReservationEfficiencyEssence7` сейчас даёт `not_in_base_pool` → `structure_unknown`. Если мод — мод эссенции для этого класса (`catalog.essences[*].mods[item_class] === mod.id`), acquisition может записать `{op:'essence', essence, mod}` и цель «этот тип с essence-equivalent tier», а маршрут эссенции этим модом уже работает после правки `meets()`. Это открывает 2 строки из 14; новый маршрут, поэтому в этом пакете не делал.
3. **Источник текстов предметов (генератор / шаблоны, сессия O или владелец шаблонов).** Строки «N% increased Rarity of Items found» — текст 3.29; в 3.30 — «+N% to Item Rarity». Appraise намеренно считает старый текст чужим, поэтому 4 rare волны 2 стоят в `structure_unknown` только из-за этого.
4. **Табло (`scoreboard*.mjs`, координатор).** В табло волны 3 `craft_price` есть только у 9 из 57 rare (у 48 его нет вовсе), поэтому `craft_upper_bound_confirmed = 0` в табло — не результат модели. Нужно проверить, что табло вызывает craft pricing для всех rare (ограничение `limit` в `priceCraftRequests` = 12 строк за вызов, или задача не просит craft pricing).

## Замер против прогноза (офлайн, без сети, полное табло не запускалось)

Скрипты: private `research/lab/wave4-20261209/N/measure.mjs` (повтор craft-оценки rare с опциями `request.json` задачи и `craftUpperBound`), `combine.mjs`; сводка `w2-summary-after2.json`. Цены — локальный снимок 09.12 (Currency + BaseType + Essence/Fossil, Covens/pc).

**Волна 2, 88 rare, те же опции (routes basic, 40×50):** `craft_upper_bound_confirmed` **15** (было 10). Прогноз: 20, диапазон 14–30 — попали в диапазон, ниже точки.

| Причина в волне 2 | Строк | → confirmed | → low_sample | без изменений / другое |
|---|---|---|---|---|
| confirmed | 10 | 10 | — | — |
| no_success_in_episodes | 37 | 2 (колчан deadeye — бывшая ошибка базы; кольцо 1 deadeye — эссенция Rage) | 3 | 32 |
| implicit_outside_route | 20 | 2 (jugg Helmet, Boots) | 8 | 9 → no_success явной части; 1 остался (tier 5, Orb of Conflict) |
| low_sample | 3 | 1 | 2 | — |
| structure_unknown / fracture / influence / lower_bound_only | 18 | 0 | — | 18 (классификация, ожидаемо) |

- Eldritch: implicit оценён у 19 из 20 строк (Ember/Ichor тира 1–4); полная оценка у 2 — остальные упираются в явную часть (как и rare без eldritch).
- Прогноз по eldritch (2, диапазон 0–6) совпал; по `no_success` (8, диапазон 3–15) — ниже диапазона: 2.
- Почему мало: прокси трудности (private `N/difficulty.json`) — у 33 из 37 целей нужно ≥ 1,7·10⁵ бросков на 5 успехов (4–6 модов уровня T1–T3, кольца с T1 Life + атрибуты + Mana Regeneration и т. п.), а предел craft-lab — 20 000 шагов на оценку. Это не лечится эпизодами: такие предметы в игре делают иначе (alt-regal-exalt, «купить базу + доделать», мета-крафт) — бэклог по постановке.
- Абсурдные верхние границы остались (hiero Body Armour 3,2·10¹¹, saboteur 9,1·10⁶, champion 2,1·10⁵): p90 бутстрепа по 5–8 успехам при очень редком успехе. Подтверждение не ложное (граница сверху), но бесполезное для бюджета; см. открытые вопросы.

**Волна 3, 57 rare (офлайн, до правок):** 7 подтверждено (табло показывало 0, потому что `craft_price` был только у 9 строк — запрос на проводку 4).

**Больше эпизодов (только `low_sample`, 400×50 = предел craft-lab):** из 13 строк `low_sample` после правок 8 стали полными (амулеты deadeye/slayer — Aberrant Fossil; Body Armour, Helmet, Gloves deadeye/slayer — эссенции + eldritch), 5 остались `low_sample` (оружие guardian/necro/jugg, Gloves и Body Armour jugg). Итог волны 2 с эскалацией — **23/88**. Время: 12–19 мин на строку. Сводка — private `N/w2x-summary-ep400.json`.

**Волна 3, после правок:** 7/57 — без изменений (прогноз +5, диапазон 1–12 — промах). 7 из 8 eldritch-строк получили оценку implicit, но явная часть у них без успехов на 40×50; эскалацию на волне 3 не прогонял. Сводка — private `N/w3-summary-after2.json`.

## Тесты

- `node --check` всех изменённых модулей.
- craft-lab: `node --test v2/test/ test/` из `poe-db/experiments/craft-lab` — 38/38 (новый тест `tier.essence_equivalent`).
- `poe-db`: `test/craft-coverage-n.test.mjs` (новый, 7 тестов: eldritch-маршрут, тир 5–6 и цена без снимка, `route_not_estimable`, выбор эссенций, неоднозначная база, перевод шкалы тиров, эскалация), `rare-craft-price`, `craft-estimate`, `craft-upper-bound` — 30/30.
- Полный `node --test` и smoke-табло не запускал (координатор).

## Открытые вопросы

- **Остаток `no_success` (32 + 9 eldritch-строк с тем же упором):** не решается эпизодами — у большинства целей нужно ≥ 1,7·10⁵ бросков. Нужны маршруты alt-regal-exalt и «купить базу + доделать» (бэклог по постановке). Альтернатива — P2: генератор предпочитает оцениваемые rare.
- **Абсурдные границы:** hiero Body Armour 3,2·10¹¹, saboteur 9,1·10⁶, champion и амулеты — около 2·10⁵ chaos. Подтверждение формально верное (это верхняя граница), но для бюджета бесполезно. Предлагаю отдельно решить: (а) считать p90 по формуле геометрического распределения из оценки p с доверительным интервалом вместо бутстрепа по 5–8 успехам или (б) не подтверждать строку, если граница выше, например, 100× бюджета задачи — это решение координатора.
- **Эскалация по умолчанию:** включать ли `escalate` в задачах табло (время +12–19 мин на каждую `low_sample` строку; на волне 2 это 13 строк) — решение координатора.
- **Правило `tier.essence_equivalent`** — модельное (confidence `model`): в игре у модов эссенций свои тиры; сравнение по минимумам консервативно, но не проверено в игре.
- Изменения craft-lab меняют `contract` каталога (хэш модулей): кэшированные craft-оценки по старому контракту пересчитаются.
