# E3: протокол игровой обратной связи (observe)

Цель: дёшево получить внешнюю истину о механиках, которые PoB не считает или система помечает unknown. Одна проверка закрывает вопрос сразу для всех билдов с этой механикой. Протокол общий, без привязки к билду. Число PoB — условный расчёт; игровое наблюдение отдельно, они не смешиваются.

Состояние на подготовку: `game_verified`-наблюдений нет. Данные ниже взяты из 5 прототипов табло (`research/lab/benchmarks/scoreboard-baseline-20261126`: deadeye-barrage, elem-fireball, jugg-ground-slam, necro-srs, slayer-cyclone; у остальных 5 задач прототипа нет) и из комментариев в коде.

## Часть 1. Протокол для пользователя

### Правила

1. Прогноз пишется ДО проверки и после результата не правится (frozen after resolve).
2. Игровые названия (skill, flask, stat) записывать как в английском клиенте.
3. Каждая запись ledger требует текущий `--expected-revision`; узнать: `node poe-db/scripts/agent.mjs lab status`.
4. Измерять только то, что видно без модов клиента: числа в UI, боевой лог, показание полосы Life/Mana/ES, секундомер, Target Dummy / Atlas-босс с известным уровнем.
5. Повторить измерение 3–5 раз, записать диапазон, а не лучшее значение. Вне измерения держать условия фиксированными (те же flasks, charges, Pantheon).
6. Если игрок не уверен в условиях (стаки, charges) — записать как `null` / «не знаю», не угадывать.

### Шаг 1. Гипотеза и прогноз до проверки

Гипотеза — одна запись `hypothesis`; прогноз — к ней.

```powershell
node poe-db/scripts/agent.mjs lab add --type hypothesis --title "Sustained life under Sacrifice at ~2 casts/s" --statement "Current life settles near 40% of unreserved Life, not 100% as PoB assumes" --mechanism "Sacrifice removes 20% of current life per use; recovery R balances at R/(0.2*c)" --tags e3,game-check,sacrifice --test-plan "Cast 20 s on Target Dummy, watch Life bar minimum and steady level, 3 runs"
```

```powershell
node poe-db/scripts/agent.mjs lab predict <hypothesis-id> --expected-revision <N> --metric sustained_life_pct --direction decrease --magnitude 60 --tolerance 15
```

`--magnitude` — прогнозируемое изменение в процентах относительно PoB (здесь: −60% от условных 100%); `--tolerance` — допустимый разброс в тех же единицах. Прогноз берётся из вывода системы (`mechanic validate` / evidence правила), а не «на глаз».

### Шаг 2. Измерение в игре

| Что проверяем | Как | Что записать |
|---|---|---|
| Damage per hit / DPS | Target Dummy или лёгкий босс; одна ротация без flasks, затем с flasks; считать по урон-логу или секундомеру 30 с | значения в диапазоне, условия (charges, Onslaught, Frenzy) |
| Life/ES/Mana drop per cast | Остановиться без regen-источников, сделать ровно 10 использований, снять разность полосы (или цифры в hover) | значение до/после, число использований, время |
| Steady state ресурса | Непрерывное использование 20–30 с, записать минимум и устоявшийся уровень полосы | минимум, устоявшийся % |
| Flask uptime | Секундомер от активации до исчезновения иконки; затем 60 с боя с отметкой, сколько раз flask сработал сам | длительность, число автоактиваций за 60 с, источник зарядов (kills/crits/hits) |
| Mana bar behaviour | 30 с непрерывных использований основного skill у цели: полоса растёт, держится или падает | старт, финиш, поведение |
| Leech/on-hit в толпе | Тот же тест на одной цели и на пачке 5–8 мобов | прирост ресурса/с в обоих случаях |
| Recoup / on-kill | Получать контролируемый урон (Dummy-урон недоступен — использовать моба известной силы) / убить N мобов подряд, снять прирост | прирост ресурса за N убийств |

### Шаг 3. Запись результата

```powershell
node poe-db/scripts/agent.mjs observe add <build-id> --kind sustain_issue --date 2026-11-26 --calculation-id <id> --notes "Sacrifice 20 s on dummy: Life min 38%, steady ~40%; 3 runs 36-42%"
```

Для факта с боссом/смертью: `--kind boss_kill|death|map_clear --boss X --boss-tier pinnacle --killed-by <skill> --damage-type <T> --ttk <s>`. Неизвестные поля не заполнять — остаются `null`. `--calculation-id` и `--pob-file`/`--pob-sha256` привязывают наблюдение к расчёту.

Если билда нет, но проверка общая (механика, а не билд) — записать результат в `lab` (шаг 4); в `observe` — для факта конкретного билда.

```powershell
node poe-db/scripts/agent.mjs lab resolve <hypothesis-id> --expected-revision <N> --actual-pct -62 --summary "Steady Life 38-42% of unreserved; PoB assumes 100%"
```

`--actual-pct` — фактическое изменение относительно PoB в процентах, того же знака и единиц, что `--magnitude` прогноза.

Сравнение с расчётами:

```powershell
node poe-db/scripts/agent.mjs observe compare <build-id> --report analysis.json
```

`analysis.json` — вывод `analyze encounter|report|mapmod-sweep` для этого билда. Результат — agreements / contradictions / unmatched: помощь калибровке, не доказательство.

### Шаг 4. Что делать с расхождением

Подтверждённое расхождение (повторилось в 3+ запусках вне tolerance) превращается в правило приближения с меткой `approximation` (custom mods / config), отдельно от чисел PoB; запись `failure` или `principle` в ledger с условиями. Совпадение — тоже результат: записать, это снимает unknown. Не менять числа PoB «под игру» без метки.

## Часть 2. Механики вне модели PoB / unknown (из прототипов табло)

«Задач» = из 5 прототипов табло. Все 5 прототипов затронуты общими пунктами; у остальных 5 задач прототипов нет, их охват неизвестен.

| # | Механика | Источник | Почему важно | Как закрывает дешёвая проверка | Затронуто |
|---|---|---|---|---|---|
| M1 | Flask "Used when Charges reach full" (автоматизация enchant) не разобрана PoB (`unparsed_item_modifiers`) и не моделируется; uptime берётся только из пассивной генерации зарядов tooltip | `unparsed_item_modifiers` в state, robustness `not_checked.flask_uptime` | uptime flasks входит в обязательные сценарии и time-weighted DPS range; завышение или занижение; разные flasks — разные эффекты | Секундомер: сколько секунд flask активен из 60 с боя; сколько раз сработал автоматически; зарядный источник (kills/crits/hits) | 5 из 5 прототипов (по 4 flask на прототип, enchant на каждом) |
| M2 | Sacrifice life cost (правило `sacrifice_life_cost`): PoB добавляет chaos damage от полного unreserved life и не вычитает жизнь; формула settled = R / (0.2·c·L), не проверена в игре | `mechanic-validate.mjs`, rule `sacrifice_life_cost` | Если settled < 50% — числа урона и защиты не достижимы (fail); между 50–95% — unknown | Шаг «steady state ресурса» с 3 запусками; сравнить полосу Life с прогнозом формулы | 1 из 5 (elem-fireball); любой билд с Sacrifice support |
| M3 | Assumed use rate 2/s (`DEFAULT_USE_RATE`, «1–2 uses per second, approximate» со слов пользователя 26.11.2026) | `analysis-core.mjs` | Решения mana/life sustain по min(PoB rate, 2/s): если реальный rate ниже/выше, вердикт sustain меняется | Секундомер: сколько реальных использований основного skill за 30 с в игровом ритме (разное для spell/attack/trap/totem) | все 5 + весь resource model |
| M4 | Single-target leech / on-hit: в картах несколько целей поднимают leech до `leech_cap_per_s`, не моделируется | комментарий в `analysis-core.mjs` | Для attacks leech может быть доминирующим источником; в паках sustain сильно выше расчёта | Тест на пачке 5–8 мобов vs одна цель; прирост ресурса/с | все билды с leech/on-hit; в 5 прототипах — не пересчитан |
| M5 | Recoup и on-kill ресурс не засчитываются (`uncounted: recoup, on_kill`) | `analysis-core.mjs`, `analysis-bosses.mjs` (EHP: MoM, recoup, flasks ignored) | Занижает sustain и EHP; может изменить вывод «не держит ресурс» | Запись ресурса за N убийств; запись recoup за контролируемый урон | всё, где есть recoup/on-kill источники |
| M6 | on-kill absent: сценарий sustained выключает Killed Recently и Onslaught, но остальные on-kill источники не перечислены | robustness `not_checked.on_kill_absent` | Ещё источники on-kill могут тихо завышать sustained | Сверить при убийстве 0 мобов (босс-фаза): какие эффекты остаются активными | 5 из 5 |
| M7 | burst_overlap: burst-сценарий — импортированная пиковая конфигурация, перекрытие эффектов в игре не доказано | robustness `not_checked.burst_overlap` | Пиковое DPS может быть недостижимо одновременно | Секундомер: окна баффов относительно друг друга за одну ротацию | 5 из 5 |
| M8 | thorns / reflect / ground degen / on-death эффекты вне PoB | robustness `not_checked.thorns_ground_on_death` | Урон по защите и добыча урона в боссах/картах | Простой тест: убить моба/ступить на ground effect, записать изменение Life | 5 из 5 |
| M9 | acquisition_order: порядок покупок между стадиями не выводится, проверяются только сохранённые стадии | robustness `not_checked.acquisition_order` | План по стадиям может быть недостижим по порядку | Не проверяется игрой — это свойство системы, не измерение | 5 из 5 (не для E3) |
| M10 | Config по умолчанию без провайдера в XML: например `conditionSacrificeMinion`, `conditionChampionIntimidate`, `maniaDebuffsCount=15`, `touchedDebuffsCount=10`, `targetBrandedEnemy`, `plagueBearerState=INC`; E2 проверяет провайдера | scenario.config в state | Условие без источника завышает DPS; E2 уже решает это в системе | Для спорных — игровой осмотр: действительно ли дебафф/состояние висит на цели; для остальных проверка не нужна | 5 из 5 (E2 разберёт, до игры не обязательно) |
| M11 | Warning «eligible items missing an anoint: Amulet» (PoB engine warning) | `engine_warnings` | Не механика, а неиспользованный слот; игрой не проверяется | — | 5 из 5 (не для E3) |
| M12 | Aura metadata consistency и Nested Clusters не установлены (`limitations`), `variant_quote_missing` в ценах | `limitations`, `unknown` | Ограничения охвата, не модельная механика | Не игровая проверка | 3–5 из 5 (не для E3) |
| M13 | PoB-wide неразобранные строки: 2756 unparsed lines в ModCache (темы: have/gain/charge/enemies/seconds/hit); 56 карточек покрывают 98.5% строк по ключевым словам (не доказательство) | `mechanic taxonomy --unparsed / --uncovered` | Фон риска: любая редкая строка на предмете может не считаться | Только по факту: когда прототип с такой строкой попадёт в выдачу, проверять конкретно | не измерено на табло |

М9–М12 перечислены для полноты — это не кандидаты на игровую проверку.

## Часть 3. Ранжирование по информации на усилие

Критерий: сколько билдов/задач закрывает проверка × насколько меняет вердикт ÷ время пользователя в игре.

| Ранг | Проверка | Усилие | Закрывает | Почему здесь |
|---|---|---|---|---|
| 1 | M1: Flask uptime и автозапуск «Used when Charges reach full» (секундомер 60 с боя, 2–3 flask) | ~5 мин | 5/5 прототипов, все обязательные сценарии | Затрагивает все прототипы, измерение секундомером, не требует особых условий |
| 2 | M3: реальный use rate основного skill за 30 с | ~2 мин на skill | весь resource model, все 5 | Одно число сдвигает вердикты sustain у всех; сейчас лишь оценка «1–2/с» |
| 3 | M2: Sacrifice steady-state Life | ~5 мин | 1/5, но самый большой разрыв модели (до >2x урона/защиты) | Резкий эффект; формула проверяемая и конкретная |
| 4 | M4: leech/on-hit на пачке vs одна цель | ~5 мин | билды с leech (attack-архетипы) | Решает, занижен ли sustain; один тест на любом attack-билде |
| 5 | M5: recoup/on-kill прирост за N убийств | ~5–10 мин | билды с этими источниками | Нужен контролируемый урон, шумное измерение |
| 6 | M6/M7: on-kill остаточные эффекты, overlap баффов в одной ротации | ~5 мин | 5/5, но эффект менее ясный | Низкая точность измерения |
| 7 | M8: thorns/ground/on-death | ~10 мин, разные источники | отдельные билды | Мало билдов, плохо стандартизируется |

Начать с рангов 1–3: две минуты секундомера и один тест на Life закрывают механики, затрагивающие все 5 прототипов табло. После первого `observe compare` с согласованным или подтверждённым расхождением — критерий готовности E3.

## Команды для справки

- `node poe-db/scripts/agent.mjs observe --help`
- `node poe-db/scripts/agent.mjs lab predict --help` / `lab resolve --help` / `lab add --help`
- `node poe-db/scripts/agent.mjs mechanic taxonomy --unparsed` / `--uncovered` (чтение, без записи)
