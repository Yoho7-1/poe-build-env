# S1h: selected scope recovery

## Итог: experimental, не принятая версия

Код e9f5a43, full tests 502/502 (43.29 s). Один run завершён; после прерывания процесса при передаче управления продолжен в том же output с проверкой fingerprint, шесть завершённых строк не пересчитывались. 6/10 valid, 0 certified; 1782 accounted evaluations, 5.11 min учтённого workflow времени. Это не полное wall time с паузой/прерванной работой. Отдельный final audit: 18 дополнительных PoB calls; normalized ED: 5 calls. Первичные controls: 18 calls. Не включать их в 1782.

| Task | S1f boss DPS | S1g | S1h | S1h EHP / Mana per s | Calls S1h |
|---|---:|---:|---:|---|---:|
| Ground Slam | 1542006 | omitted | 1706013 | 143241 / +47 | 196 |
| Fireball | 567027 | omitted | 394064 | 35230 / +52.4 | 196 |
| SRS | 16561 | omitted | 16561 | 25024 / +14.4 | 204 |
| Barrage | 2196398 | omitted | 2196398 | 39699 / +12.8 | 198 |
| Cyclone | 34212062 | 100901 | 44153738 | 84645 / +101.5 | 197 |
| Skeletons | 288273 | omitted | 288273 | 90004 / +30.5 | 198 |
| ED | omitted | omitted | omitted | resource fail | 151 |
| Holy Flame Totem | omitted | omitted | omitted | constraints unresolved | 150 |
| Explosive Trap | omitted | omitted | omitted | resource/budget unknown | 141 |
| Champion open | omitted | omitted | omitted | requirements/support/source/life cost failures | 151 |

Omitted здесь = нет конечного prototype, не нулевой DPS и не пустой пул. Сравнение с S1f даёт regression/keep_baseline из-за Fireball; общий счётчик 6/10 это не отменяет. Относительно S1g восстановлен полезный путь и Cyclone seed, но новая политика не принята как production upgrade. Цены/acquisition/upkeep остаются unknown; 0 certified. SRS слабый, Skeletons mandatory scenarios unknown. Без equal-budget преимущества и без gameplay proof.

Точный normalized ED control воспроизвёл S1g FullDPS **946761.90485052** на baseline, Void Manipulation и Brutality. Selected ED 329518.65 ->447478.41, Brutality ->0. Main group9, level95, sustained, active ED, warnings пусты. Маскирование сторонним FullDPS доказано без ED exception. Private ed-normalized.json, H-022 resolved simulator_verified.

Три НОВЫХ workflow artifacts проверены отдельно после refinement: exact prototype.xml SHA256, selection/scenario, full fresh run, warnings/unparsed и removal probes в private workflow-final-summary.json и *-workflow-final.json. RU guide и prototype-state.json находятся в каждой task папке. Cyclone selected sustained43.883M: все5 removals positive (without25.277–33.919M); это полезный conditional prototype, unparsed author mods и flask uptime остаются ограничениями. Ground Slam: удаление Ruthless/Multistrike ПОВЫШАЕТ выбранный damage; пять сильных Supports не доказаны. Skeletons: все5 removals positive, но два вклада около0.2%, это не доказательство strong Supports. Provider certification не достигнута.

Generation final_support_evidence относится к exported generation XML, а workflow может дальше его изменить. Этот пробел НЕ закрыт автоматической передачей evidence; отдельный final audit доказывает только три проверенных конечных artifacts. Нужен bounded совместный replacement с порогом meaningful/utility evidence и final workflow-bound diagnostic, без навязывания нового gate по сломанному измерителю. Whole author policy сохраняет связку, но проверка applied+positive whole damage недостаточна для доказательства силы каждого Support. Никаких повторных scoreboard до удачи не было.

Raw evidence: research/lab/benchmarks/scoreboard-s1h-20261126, support-scope-recovery-20261126, s1h-compare-{f,g}.json. Последняя проверка UI endpoint недоступна (сервер остановлен), до работ automation=false; глобальные настройки и main не менялись. Следующий пакет — объяснить Fireball loss и совместные Supports, не новые механики/обучение.

Прогноз до единственного scoreboard: selected main damage вместо max(FullDPS, selected) восстановит чувствительность ED/minion probes. Резерв shortlist снят; probe-stage обязательный marginal gate выключен (shadow). Whole author architecture проверяется до замены, final marginal diagnostics относятся к exported state key. Неизвестная utility остаётся unknown, это не доказательство пяти сильных Supports и не выпуск.

Контроли до изменения: ED 1179363 -> 1580343 с Void Manipulation, Brutality -> 0, старый измеритель во всех случаях 3236095. Cyclone 10700311 -> 14732050 с Melee Physical Damage, Void Manipulation без изменения. Skeletons 146992 -> 212459 с Minion Damage, Controlled Destruction -> 69438; старый измеритель во всех случаях 94378224. Девять transient/save/fresh replay пар совпали. Minion fixture имеет socket warnings и не считается допустимым билдом. Raw evidence private: research/lab/support-scope-recovery-20261126.

Один frozen run 160+24+30 на прежних десяти consumed development tasks. Предсказывается восстановление относительно S1g 1/10, но не обещается S1f 6/10: исправление измерителя меняет подбор, сохранение author links не устраняет resource/export failures. Старые independent уже consumed. Costs учитываются общим бюджетом; final diagnostic probes используют лишь остаток. Если необъяснённые потери сохранятся, пакет остаётся experimental. Resource/config fixes сохранены, mechanics/resource/budget gates не отключены. Никаких source/data изменений во время run.
