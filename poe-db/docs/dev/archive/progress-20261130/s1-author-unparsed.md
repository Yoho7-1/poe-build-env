# S1: авторские нераспознанные моды seed (исправления A–D из `diag-unparsed-mods.md`)

Статус: код и целевые тесты готовы; подключение в `design-generate.mjs` / `design-blueprint.mjs` — за мастером (ниже). Не закоммичено.

## Что изменено

Общее правило — `splitUnparsed(list, authorItems)` в `scripts/design-state.mjs` (реэкспорт из `design-metrics.mjs`):

- `authorItems=false` (по умолчанию) — старое поведение: все строки `kitUnparsed` — наши (`ours`).
- `authorItems=true` — все строки авторские (`author`), без дельты.
- `authorItems=[{slot,line},…]` — **дельта**: авторские — строки, которые были в этом списке (ключ `slot|line`), остальные — наши. Поломка от нашей замены предмета по-прежнему ловится. Предпочтительный режим.

Авторские строки не прячутся: идут в отдельные поля и считаются нерассчитанными (PoB-числа — нижняя граница).

| Фикс | Файл:функция | Что |
|---|---|---|
| A | `design-metrics.mjs:summarise(final,boss,rare,gem,groups,{authorItems}={})` | `unparsed_item_mods` = только наши строки; новые поля `author_unparsed_item_mods` (число) и `author_unparsed_item_modifiers` (`[{slot,line}]`). Без опции — как раньше. `B.hardFilters` не меняется: он смотрит только `unparsed_item_mods`. |
| B | `design-state.mjs:evidenceChecks({…,authorItems})`, `calculatedState({…,authorItems})`, `verifyStateExport` | `checks.items`: `fail` только при наших строках; при авторских — `pass` с `author_unparsed: n` и `basis`. `calculatedState` пишет `state.author_items`, а `verifyStateExport` передаёт его в replay — иначе экспорт снова закрыл бы гейт. `authorItems` не входит в `scenario`/ключ состояния. |
| C | `design-state.mjs:kitUnparsed` | Белый список нестатовых строк: `^Item sells for `, `^Can have up to N Crafted Modifiers`, `^Has (no )?N (Red/Green/Blue/White) Socket(s)$`, `^Passage$`, `Footprints$`, `Fish/Fishing`, `Thaumaturgical Lure`, `Experience Gain of Gems`. Действует везде, где используется `kitUnparsed`. |
| D | `design-local-search.mjs:automaticLocalSearch` (evaluate) | Корень запоминает свой `unparsed_item_modifiers` (`rootUnparsed`); потомки судятся дельтой против него — и в `rejected_before_finalize`, и в `calculatedState(…,{authorItems:rootUnparsed})` (иначе `items: fail` делал бы потомка `valid:false`). Корень — по старому правилу. |

## Тесты

- `test/design.test.mjs` — «author unparsed lines…(S1 A, C)»: `hardFilters` с `author_unparsed_item_mods:5` → `[]`; `kitUnparsed` снимает `Item sells for…`, `Has no Blue Sockets`, оставляет `Reflects opposite Ring`; `summarise` без опции / `authorItems:true` / дельта.
- `test/design-checkpoint.test.mjs` — «items evidence…(S1 B)»: kit → `fail`; `true` → `pass` с `author_unparsed:1`; дельта без новых строк → `pass`, с новой → `fail`.
- `test/local-packages.test.mjs` — «local search … delta (S1 D)»: правило дельты против корня (чистая функция; сам `automaticLocalSearch` требует PoB и не запускался).

`node --test test/design.test.mjs test/design-checkpoint.test.mjs test/local-packages.test.mjs` — fail 0.

## Подключение (мастер)

Номера строк — по текущему `design-generate.mjs` (в диагностике они сдвинуты).

1. **Seed-путь, базовая линия.** В `evaluateSeeded` уже есть немодифицированный прогон seed: `const author = runPob({ input: fs.readFileSync(file), scenario: 'sustained', full: true }).config ?? {};` (~:776). Сохранить сам прогон и передать его строки:
   ```js
   const authorRun = runPob({ input: fs.readFileSync(file), scenario: 'sustained', full: true });
   const author = authorRun.config ?? {};
   …
   finishPrototype({ …, authorItems: authorRun.unparsed_item_modifiers ?? true });   // ~:827, было authorItems: true
   ```
   (Не проверено, что `full:true`-прогон всегда отдаёт `unparsed_item_modifiers`; `?? true` — откат на режим «всё авторское».)
2. **`finishPrototype`** (~:670–713):
   - `calculatedState({ xml: …, run: final, scenario: 'sustained', authorItems })` (~:700) — чтобы `items`-гейт не закрывался; replay в `verifyStateExport` подхватит `state.author_items` сам.
   - `summarise(final, boss, rare, proto.gem, finalGroups, { authorItems })` (~:708).
   - **Удалить** `if (authorItems) failures = failures.filter(f => f.code !== 'unparsed_item_mods');` (~:713). При дельте он прятал бы поломки от наших замен.
   - Rollback-вызов (~:722) уже передаёт `authorItems` — ничего не надо.
3. **Кэш-путь** (~:989, `B.hardFilters(result.metrics, request)`): изменений не нужно — `metrics` уже без авторских строк. Но старые кэшированные `metrics` (до фикса) несут прежний `unparsed_item_mods`; это проявится только на возобновлении старых job'ов.
4. **Бюджетный финал** (~:1065 и ~:1072): `r.origin` там ещё не задан, брать из `r.seed`. Базой служат авторские строки, оставшиеся в прототипе:
   ```js
   const authorItems = r.seed ? (r.metrics?.author_unparsed_item_modifiers ?? true) : false;
   calculatedState({ xml: …, run: whole, scenario: 'sustained', authorItems })
   r.metrics = summarise(whole, boss, rare, gem, edited.groups, { authorItems });
   ```
   Пустой массив `[]` — корректная дельта («авторских строк не было, любая новая — наша»).
5. **`design-blueprint.mjs:hardFilters`** (~:369): менять не обязательно. По желанию — информационная строка без отказа, например `if (m.author_unparsed_item_mods > 0) fail.push({ code: 'author_unparsed_item_mods', status: 'info', detail: … })` — только если потребители `hardFilters` понимают `status:'info'` (не проверено: в `hardFilters` есть только `fail`/`unknown`, и вызывающие, судя по `failures.length`, считают любой элемент отказом). Надёжнее показывать `metrics.author_unparsed_item_modifiers` в отчёте прототипа («PoB-числа — нижняя граница», особенно Headhunter/Mageblood/Nimis).
6. **`design-search.mjs:272-273`** (опционально): собственная дельта `beforeUnparsed` можно заменить на `splitUnparsed(run.unparsed_item_modifiers, firstRun.unparsed_item_modifiers ?? []).ours` — тогда и белый список C там действует.

## Не проверено / риски

- PoB-прогоны, `scoreboard run`, полный suite не запускались; эффект на табло не измерен (диагностика ожидает ~1 задачу: `jugg-ground-slam`).
- **`price-finalize.mjs`** (финализатор локальных пакетов: `calculatedState` ~:133, `summarise` ~:135) не трогал — не мой файл. Для refinement от seed-корня D пропускает потомков в beam, но `finalizeKits` всё ещё судит их без `authorItems` и отклонит по авторским строкам. Нужна та же дельта против базового XML (`request.local_base_xml`) — отдельная правка для владельца файла.
- Белый список C применяется и к kit-предметам генератора (там таких строк нет, по диагностике 0 из 108 XML).
- `delivery_gate`: `items: pass` с `author_unparsed` открывает гейт, если остальные проверки прошли; `export_not_verified` / `item_structural_failure` авторских предметов (смежная причина из диагностики) не затронуты.
