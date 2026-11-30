# План работ над системой (с 30.11.2026)

Состояние и правила сессии — [NEXT-SESSION.md](NEXT-SESSION.md); последние результаты — [progress/metered-budget-acceptance.md](progress/metered-budget-acceptance.md). Прежние планы: [archive/SYSTEM-ROADMAP-20261127.md](archive/SYSTEM-ROADMAP-20261127.md) (architecture retention и стабилизация), [archive/SYSTEM-ROADMAP-20261126.md](archive/SYSTEM-ROADMAP-20261126.md) (S0–S8).

## Где мы

Табло из 10 нейтральных задач (160 + 24 + 30 расчётов): 10/10 replay-valid, 9 request-fit, 0 certified; artifact QA проходит 10/10. Поиск и выдача работают. Сертификацию блокируют не числа PoB, а доказательства о предметах и ценах:

| Блокер | Задач | Что стоит за ним |
|---|---|---|
| `items` unknown | 10/10 | Проверка легальности авторских предметов: несопоставленные explicit/implicit строки, неизвестный item level, неясная группировка/merged lines, неподтверждённые источники implicit (Corrupted, Heist enchant, Synthesis, Scourge, Eldritch, Mutated uniques); у 4 задач author unparsed |
| budget unconfirmed | 10/10 | Нет датированных подтверждённых quotes; готовые rare рынок не оценивает; локальный snapshot устарел |
| `sockets` unknown | 2/10 | Не назначенная skill group и непроверенное разбиение links (Champion, Jugg) |
| request budget unknown | 1/10 | Saboteur 300c: та же нехватка quotes, см. ниже |

## План по приоритету

1. **Легальность предметов — главный блокер certification.** Начать с отчёта, который по табло считает причины `items` unknown, без ручного подсчёта; затем закрывать по классам, начиная с самых частых: сопоставление explicit/implicit строк (мод-пул и tiers RePoE), item level из XML или как явный unknown, merged lines. Источники implicit разделить на доступные в 3.30 (corruption, Eldritch, enchant) и legacy (Scourge, Synthesis, Heist и т. д.): legacy — явный статус «недоступно в лиге», а не unknown и не pass. Готово, когда доля `items` unknown на табло измеренно падает и ни одна неподтверждённая строка не стала pass.
   - *Сделано 30.11 (da980b5):* PoB-роллы `{range:r}(a-b)` разрешаются по applyRange (несопоставленных строк 80 → 58); отсутствие `Item Level:` не блокирует, если все explicit-моды доступны на ilvl 86. Rare в выдаче: structural pass 36 → 45, unknown 49 → 40, fail 0; табло без изменений (10/10, 9, 0).
   - *Дальше:* источники implicit — единственная причина у 13 предметов (Corrupted, Heist enchant, Harvest alt quality, Synthesis, Scourge, Mutated, unique-implicit совпадения на rare). Доступность в 3.30 сверять с патчноутами, legacy — отдельный статус. Затем merged lines (14) и оставшиеся несопоставленные explicit (Abyssal Socket, Focus-моды, rarity, hybrid).
2. **Замена авторских rare под бюджет.** Для запросов с бюджетом генератор предлагает замену неоцениваемых rare на предметы с рыночной ценой (уникальные, базы с ценой) или явный craft estimate, сохраняя main link и проходя тот же replay/resource/defence gate. Даёт и легальность, и цену; закрывает Saboteur. Market reference не становится quote: confirmed — только с источником.
3. **Artifact QA как команда CLI.** Сейчас QA — приватный скрипт в research с жёстким лимитом 60 (израсходован полностью). Перенести в `scoreboard qa` (share/import/fresh replay, ASCII Notes, guide, support evidence, лимит из числа задач). Табло отказывает или предупреждает при запуске не из корня проекта.
4. **Полезность Supports без прироста урона.** Momentum, Endurance Charge on Melee Stun, Charged Traps: определить, какую пользу можно измерить в PoB (заряды, скорость, защита), и записать её или явно оставить unknown. Ничего не выключать ради fit.
5. **Сценарии и sockets.** Обязательные сценарии Skeletons/Champion, unassigned group и link partition (Champion, Jugg) — по конкретным XML.

Протокол каждого пакета: записать прогноз → целевые контроли → полный `node --test` → commit → frozen acceptance из корня проекта → artifact QA. Негативные прогоны сохранять; не перезапускать тот же код до удачи; не менять gates и denominator ради цифр.

## Отложено

- Свежие цены (`price refresh`) — сеть только по запросу пользователя.
- Transfer/learning: новые семейства задач с заранее разделённой выборкой; активная модель frozen, массовые ablations и retraining не начинать.
- Референсная сила по корпусу, Timeless/Tattoos/Runegrafts, вложенные Clusters — до evidence по точности.
- UI: automation=false; supervisor/GUI не проверены.
