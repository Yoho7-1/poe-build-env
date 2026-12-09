# S1: структурные отказы seed и требования scratch (F8, F9, F10)

Источник диагноза: `diag-task-failures.md` (baseline `scoreboard-baseline-20261126`). Проверка — на XML прототипов baseline и исходных XML корпуса через `inspectFeasibility` / `physicalSocketCheck`, без прогонов PoB. Ничего не закоммичено.

## F9 — acquisition: master-моды и `too_many_prefixes`

**Причина (подтверждена на данных, два разных случая):**

1. Шлем occultist seed 1 (Praetor Crown): строка `+109 to Armour` **без** `{crafted}` сопоставлена `item-appraise` с бенч-модом `EinharMasterFlatArmour2_` (recipe 147) и посчитана natural-префиксом. От этого неверного сопоставления пошли `too_many_prefixes`, `affix_group_conflict:BaseLocalDefences` и `not_in_base_pool:LocalIncreasedEnergyShield9`. Текст предмета не позволяет однозначно разложить моды на группы → **ложный `fail`, правильный статус — `unknown`**.
2. Convening Wand guardian source-3: по данным каталога все четыре строки бывают **только префиксами** на wand (`LocalAddedPhysicalDamage3`; у `LightningDamagePercent*`-суффиксов вес для wand 0, эссенций с этим статом для Wand нет; `IncreasedManaWeapon7`; `MinionGemLevel1h1`). Неоднозначного разложения нет. **Отказ честный**: предмет автора (скорее всего собранный в PoB) получить в игре нельзя. Проверку не ослаблял.

**Изменение:** `scripts/design-acquisition.mjs` → `acquisitionOf` (+ помощник `benchOnly`): natural-мод вне пула базы, который есть только в рецептах бенча (или в домене `crafted`), записывается как `natural_line_matched_bench_mod:<id>`, а в операциях — как `unmarked_bench_mod` (а не `natural_affix`). Структурные проверки на подсчёте сторон и групп пропускаются, как при `ambiguous_mod_grouping`, поэтому статус — `unknown`. `build-feasibility.mjs` менять не понадобилось: он берёт `structural.status`.

**Тест:** `test/design-acquisition.test.mjs` — «unmarked bench mod makes structure unknown; four real prefixes still fail» (шлем → `unknown`, wand → `fail` из-за `too_many_prefixes`). На реальном XML шлем occultist seed 1 теперь `unknown`, wand guardian source-3 по-прежнему `fail`.

**Мастеру:** подключать ничего не нужно, действует сразу через `feasibilityOf`. Задачи от этого не разблокируются: у шлема остаются `unknown` (`implicit_source_unverified`), а seed остаётся непригодным по другим причинам (`tree_budget` и т. п.).

**Не проверено:** не просмотрены остальные seed-предметы с `EinharMaster*`/`JunMaster*`, у которых в тексте **есть** `{crafted}` (они и так считаются `bench_craft`). Сам матчер в `item-appraise.mjs` не исправлен (файл не мой): он выбирает бенч-мод для строки без маркера. Если исправить его там, будет точнее.

## F10 — `socketGroupIssues` только для scratch

**Причина (подтверждена частично):** жёсткая таблица `caps` (`Helmet:4, Gloves:4…`) повторяет физическую проверку, но не читает настоящие `Sockets:` у предметов автора. На исходных XML корпуса (`1c3292f6…`, `91d972be…`) группы автора действительно не помещаются в сокеты: в 4-сокетных перчатках или шлеме 5 гемов. Лишний гем всегда последний, уровня 1 и качества 0, с `enableGlobal2="true"` (так PoB помечает гем, добавленный вручную, а не импортированный из игры). Значит, в реальной экипировке этого гема нет, и `physical_socket_capacity` у исходного seed — **честный** отказ. Таблица его только дублирует.
Дополнительно (не моё, но это источник `socket_class_capacity`): `finishPrototype` в `design-generate.mjs` строит сокеты seed заново через `physicalSocketPlans`/`socketedItemText`, из групп. Получается, например, `Sockets: B-B-B-B-B` на 4-сокетных Legion Gloves, и физическая проверка падает уже на `socket_class_capacity`. **Этот отказ создаёт генератор.**

**Изменение:** `scripts/design-sockets.mjs` → `socketGroupIssues(groups,{physical=false})`: при `physical:true` таблица `caps` не применяется. `duplicate_enlighten` и `unassigned_main_sockets` остаются.

**Тест:** `test/design-integrity.test.mjs` — «class socket table applies to scratch only; seeds use physical sockets».

**Мастеру подключить** (`design-generate.mjs`, `finishPrototype`):
- `socketGroupIssues(finalGroups,{physical:authorItems})`;
- при `authorItems` не переписывать сокеты предметов автора через `physicalSocketPlans`/`socketedItemText`: сокеты автора оценит `physicalSocketCheck` в feasibility;
- чтобы seed проходил: убирать из группы seed гемы сверх физических сокетов. Кандидаты на удаление — последние гемы уровня 1 и качества 0. Это решение генератора, моя правка его не делает.

**Не проверено:** шлем и перчатки guardian source-2 после переписывания сокетов. Этот случай может быть связан с F11 (`ItemsTab.lua:2215` при `replace_items` с сокетами), но это не проверялось.

## F8 — scratch: источник скилла и атрибуты гемов

**Причина (подтверждена по данным):**
- Blade Blast: `sourceCatalog().requirementsOf('Blade Blast')` → нужен `Lingering Blade`, его дают Bladefall и Ethereal Knives. Scratch собирает одну основную группу и утилиты, источник не добавляет, поэтому `skill_source_required` неизбежно даёт `fail`. Corpse-скиллы (Detonate Dead, Volatile Dead, Cremation) в каталоге тоже требуют внешний источник (`Corpse`) и тоже будут отсеяны.
- Anger у Duelist: в knowledge DB `static.stat_requirements` у Anger = `{str:null,int:null,dex:0}` (null — требование есть, величина зависит от уровня; 0 — требования нет). Значит, Anger нужен Int, а у Duelist атрибуты str/dex. Цвет гема (`r`) эту зависимость не показывает. Int у Blade Blast берётся не из гема (у него только dex), а из базы Imbued Wand.

**Изменение (только помощники, сам генератор не трогал):**
- `scripts/mechanic-validate.mjs`: `externalSourceNeeds(key)` — сущности, которые скилл получает только от другого скилла; `gemAttributeRequirements()` — `Map` id/name → нужные атрибуты из snapshot. Без snapshot обе функции возвращают `null`.
- `scripts/design-blueprint.mjs`: `scratchSkillBlocker(needs)` → `{reason:'needs_skill_source',entities,providers}` или `null`; `missingClassAttributes(attrs,cls)` → атрибуты гема вне `CLASS_ATTRIBUTES` класса. Строку `unparsed_item_mods` (`hardFilters`) не менял.

**Тест:** `test/mechanic-source.test.mjs` — «scratch blocker: external skill source and off-class gem attributes» (Blade Blast блокируется, Bladefall и Boneshatter — нет; Anger → `['str','int']`, у Duelist не хватает `int`; Grace подходит Duelist).

**Мастеру подключить** (`design-generate.mjs`):
1. При постановке scratch-задания: `const b=B.scratchSkillBlocker(externalSourceNeeds(row.skill)); if(b)` — не запускать scratch (`skipped: b.reason`) и отдать его долю бюджета seed этого скилла. Seed-задания не трогать: у автора источник может быть.
2. В `utilityPools`/`probeUtility` и в выборе мана-ауры (`repairManaFromCorpus`) для scratch ставить вперёд ауры с `missingClassAttributes(gemAttributeRequirements()?.get(a.name),cls)?.length===0`. Остальные оставить запасными: их по-прежнему чинит существующий `underlevel_utility_gem`. Жёстко не отсекать: дерево или кит могут дать атрибут.

**Не проверено:** как подключение повлияет на champion в scoreboard (прогон не запускался); пересчёт с понижением уровня Anger на champion тоже не запускался.

## F11

Не делал (время). Есть одна гипотеза, которая связывает F11 с F10: сокеты seed переписываются заново, и `replace_items` получает предмет с числом сокетов больше, чем допускает база. Не проверено.

## Проверки

`node --check` для четырёх изменённых скриптов; `node --test test/design-acquisition.test.mjs` (6/6), `test/design-integrity.test.mjs` + `test/mechanic-source.test.mjs` (14/14). Полный suite, scoreboard и `pob run` не запускались.
