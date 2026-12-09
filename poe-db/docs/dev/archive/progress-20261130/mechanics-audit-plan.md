# План: все пункты аудита механик (progress/mechanics-patch-audit.md)

Состояние на 26.11.2026 после 6dcb026. Номера — из таблицы аудита. Каждый пакет: `node --check`, целевой тест, полный `node --test` перед коммитом; правки поиска/выдачи — с прогнозом и `scoreboard run` в конце (табло меняет код только после прогона).

## A. Доделать частично исправленное

| # | Что сделать | Файлы | Тест / готово |
|---|---|---|---|
| 5 | Лимит гнёзд по базе предмета слота: `maxSockets` из `experiments/craft-lab/v2/sockets.mjs` (1H/щит/колчан 3, 2H/лук 6), таблица слотов — только запасной путь | `design-sockets.mjs` (`socketGroupIssues` получает тексты предметов), вызов в `design-generate.mjs` `finishPrototype` | одноручное оружие с 4 камнями → `socket_capacity`; двуручное с 6 → нет |
| 12 | Hex/Mark из типов навыка в данных (`gems.types` содержит `Hex`/`Mark`), ручные `hexes`/`marks` удалить; `blasphemy_hex` и `curse_limit` на тех же типах | `mechanic-validate.mjs` | все 5 марок и все hex 3.30 находятся из данных; марка не принимается Blasphemy |
| 16 | Corpse-навыки и источники трупов — из каталога сущностей (`deriveSourceCatalog`, сущность `Corpse`), ручные списки удалить | `mechanic-validate.mjs` | Dark Bargain, Detonate Dead требуют источник; Desecrate/Unearth дают |

## B. Не исправлено

| # | Что сделать | Файлы | Тест / готово |
|---|---|---|---|
| 3 | `design-search`: не требовать цвет камня; для подсчёта гнёзд нужна только известность камня | `design-search.mjs:~223` | камень без цвета не роняет поиск |
| 4 | Удалить ветку `white`, коды `socket_recolour_required` → нет, `links_or_colours_mismatch` → `links_mismatch`; обновить потребителей кодов | `physical-sockets.mjs`, grep кодов по `scripts`/`test` | тесты сокетов с новым кодом |
| 17 | Источники Endurance: убрать `Ancestral Warchief`, источники зарядов — по данным (статы `*_charge` у камней), regex — запасной | `mechanic-validate.mjs` | regex/данные не содержат удалённых камней |
| 40 | Комментарий «gem colour affinity» → «основные атрибуты класса» | `design-blueprint.mjs` | — |
| 38 | Greater + обычная версия одного support: 1) один PoB-прогон фикстуры с обоими камнями — учитывает ли 2.68.1 приоритет; 2) если нет — правило `greater_support_pair` (fail) по парам имён из данных и исключение пары в `probeSupports`/кандидатах | `mechanic-validate.mjs`, `design-generate.mjs` `supportPool`, `analysis-candidates.mjs` | пара не выбирается генератором; при наличии — fail |

## C. Не проверено аудитом — проверить источник, затем исправить или подтвердить

| # | Вопрос | Как проверить |
|---|---|---|
| 7 | Gnarled Branch — максимум 3 гнезда | базы в knowledge DB (`query knowledge` по базе), патчноуты |
| 11 | Vendor-рецепты: R-G-B → Chromatic, 6 гнёзд → 7 Jeweller, 6L → 20 Fusing после 3.29 (цвета больше не ограничивают) | патчноуты 3.29/3.30 (форум), Wiki Vendor recipe |
| 35 | Harvest reforge и «Cannot roll Attack/Caster» (3.27) | патчноуты 3.27, craft-lab правило |
| — | PoB 2.68.1 содержит Cost Efficiency 3.29.1 и исключение Greater/обычных (3.28) | changelog PoB 2.68.x, один прогон |
| — | Tinctures занимают слоты флаконов или пояс | патчноут 3.25 (оригинал) |
| — | Instilling Orb и энчант `Used when Charges reach full` доступны в 3.30 | патчноуты 3.28–3.30 |

Сеть — по разрешению пользователя (дано для аудита); результат записать в mechanics-patch-audit.md со ссылкой.

## D. Механики 3.25–3.30, которых нет в системе

| Механика | Что добавить | Где |
|---|---|---|
| Цветные гнёзда как ресурс (3.29) | вариант предмета с цветными гнёздами: ≤ 4 через бенч, цена Chromatic/бенча из снимка, иначе unknown; +10% качества — только у таких вариантов | `design-kit.mjs`, `item-builder.mjs`, `price-ledger.mjs` |
| Item Tier (3.30) | шанс гнёзд/связей от Item Tier в craft-lab; до этого — `coverage.gaps` (уже есть) | `experiments/craft-lab/v2/sockets.mjs` |
| Awakened (3.28) / Exceptional, Coins of Knowledge/Power/Skill | путь получения exceptional и corrupted level-20 камней: `acquisition` unknown с причиной | `design-acquisition.mjs`, `analysis-candidates.mjs` |
| Twice Corrupted (3.30), новые corrupted implicits (3.29) | путь получения corrupted implicits в `item acquire` как отдельная операция с unknown ценой | `design-acquisition.mjs`, knowledge mods |
| Доступность валют крафта: Fossils только Delve; Engineer's/Harbinger's/Horizons/Chisels нет (3.28); Catalysts только Ultimatum (3.29); Veiled только Betrayal (3.30) | таблица доступности валют для маршрутов craft-lab/`craft-estimate` | `craft-estimate.mjs`, `experiments/craft-lab/v2/rules` |
| Tinctures (3.25, Living Blade +2 в 3.30) | доля в корпусе (`corpus norms`), кандидат kit при норме ≥ 0.3 | `corpus-norms.mjs`, `design-kit.mjs` |
| Banners без резерва (3.25) | `countButtons`: banner — нажимаемая кнопка | `design-blueprint.mjs` |
| Minion accuracy удалена (3.27) | проверить оси blueprint/kit на minion accuracy; удалить при наличии | `design-blueprint.mjs`, `design-kit.mjs` |
| Новые восхождения/Bloodline: Reliquarian (3.28), Luminary (3.29), Abyssal Bloodline (3.29.1) | сверить наличие в knowledge DB и PoB; отсутствие — в `gaps` | `query knowledge classes`, `pob` |

## Порядок

1. A + B (кроме #38) одним пакетом — тесты, коммит, без табло (кроме #5 → табло вместе со следующим пакетом поиска).
2. #38: PoB-проверка, затем правило.
3. C: проверка источников (сеть), запись результатов, исправления.
4. D: по одному пакету на механику; «цветные гнёзда как ресурс» и «доступность валют» — первыми (влияют на силу и цену выдачи).
