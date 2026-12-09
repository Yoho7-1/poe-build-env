# Сохранение архитектуры и границы ресурсов — 27.11.2026

Финальный код 4f5f10d. **7/10 replay-valid, 5 request-fit, 0 certified**; 1890 logical evaluations, 3.52 min. Те же десять задач и лимиты160+24+30; поимённая база e25f0f5/62daa96 сохранена без повторного прогона старого кода. Цель двух дополнительных request fits не достигнута. Общий production upgrade и независимый перенос не доказаны.

Полный node --test перед code commit:516/516,59.211s; git diff --check. Все 7 выданных XML прошли exact share/export/import/fresh replay, bound state/main/supports/config и ASCII Notes; 42 дополнительных metered calls. RU guides прошли undefined/NaN QA. Fingerprint: "835186c0cf4917c2359857f2165de85fbf2cfb2af3c34b9e377cd39637b9cf64".

|Задача|Boss DPS базы|Boss DPS финала|EHP финала|Воспроизводимость|Request fit|
|---|---:|---:|---:|---|---|
|jugg-ground-slam|3346463|3346463|143241|valid|pass|
|elem-fireball|596649|596649|37084|valid|pass|
|necro-srs|497534|497534|64981|valid|pass|
|deadeye-barrage|2196398|2196398|39699|valid|pass|
|slayer-cyclone|44153738|44153738|84645|valid|pass|
|guardian-skeletons|288273|288273|76574|valid|unknown|
|occultist-essence-drain|unknown|unknown|unknown|нет prototype|unknown|
|hiero-holy-flame-totem|unknown|unknown|unknown|нет prototype|unknown|
|saboteur-explosive-trap|unknown|unknown|unknown|нет prototype|unknown|
|champion-open-skill|unknown|7748750|100136|valid|unknown|

Числа — условные расчёты PoB. FullDPS и selected CombinedDPS имеют разную область; fitted request, сила, полезность пяти Supports и certification оцениваются отдельно. Прежние пять fits сохранены; их численные результаты не стали доказательством gameplay или оптимальности. Новый Champion — дополнительный conditional artifact, а не новый подтверждённый fit.

## Essence Drain и Holy Flame Totem

H-031: сохранены32 outputs для author raw, author normalized95, adapted с возвращёнными обрезанными points и adapted final. Возвращённые points — over-budget diagnostic, не результат для выдачи. Вторичные источники с другим выбранным action помечены несопоставимыми. Точные XML hashes, scenario/config, Supports, warnings и unparsed сохранены в lineages.json.

У первичного Essence Drain continuous deficit уже у автора: -83.39 Mana/s raw, -96.19 после normalization, -81.71 перед trim и -79.06 в прежнем final. В авторском main group два active gems и четыре Supports; при адаптации Blight исчезает, а link заменяется пятью Supports. Прежний final платит62 за cast при regeneration50.7 и continuous2.092857 casts/s: regen-only fluid boundary0.817742 оплаченных casts/s; normalized author0.956604/s при cost53. Duration9.042s не доказывает реальную частоту refresh, попадания, переключение целей или оплату utility.

У первичного Holy Flame Totem raw -7.3 Mana/s опирается на TotemsSummoned16 при ActiveTotemLimit4. Нормализация снимает override: config0, но engine TotemsSummoned4. Regeneration420.2->132.8, balance -294.7 у normalized author и -361.2 в прежней адаптации. Авторский main group имеет семь gems: добавленный Infused Channelling1/0 не даёт сохранить исходный link. Удаление только overflow позволяет измерить пять исходных Supports целиком; CLI control улучшает balance до-194.9, но sustain всё ещё не проходит; в исправленном exact XML cost69, regen-only boundary1.924638 placements/s, Life cost20 за placement. Прежний cost104 при4.75 placements/s даёт regen-only boundary1.276923 placements/s; normalized author1.475556/s. TotemDuration20.031s — условная жизнь Totem, не доказательство replacement cadence. Player оплачивает placement, а не каждый выстрел Totem.

В штатный resource assessment добавлена воспроизводимая граница из PoB cost/rate для каждого ресурса: approximation, ограниченная скоростью PoB, с привязкой к exact state. Leech/on-hit, recharge, recoup/on-kill, utility/upstream costs и shared EB/MoM recovery не засчитываются. Неизвестные входы остаются unknown. Эта граница не подставляет меньшую частоту в filters; continuous stress и gameplay unknown сохранены.

## Champion: первое разрушение и связанное исправление

Earthshatter source уже ниже Life4000: raw3327, normalized3246. Замена на Boneshatter теряет исходный link; затем trim удаляет Golem's Blood/Life/Strength, оставляя2928. Возврат native action восстанавливает link, но не устраняет Life/socket отказ. Lacerate/General's Cry и Blade Blast без provider/attributes остаются отрицательными контролями.

Перспективный source Bladefall of Impaling заменялся на Blade Blast: так впервые терялись main action, Supports и provider validity. Теперь при open skill сохраняется native action, если он уже допустим в отфильтрованном candidate pool той же ascendancy/family. Fixed-skill requests не меняются; task IDs не используются. Явный level1/quality0 overflow Support удаляется только ради размера link; active providers и обычные Supports не обрезаются.

У source Wand конфликтуют два natural prefixes. Общий bounded repair проверяет оба точных удаления, re-appraisal и exact replay; два вызова резервируются внутри прежнего160, без изменения общего бюджета. Удаление Lightning Damage сильнее удаления Spell Damage: selected damage7.696M против6.905M в сохранённом control. Итог CLI control: Bladefall of Impaling, Life5220, boss7.749M, EHP100136, weakest14387, Mana+96.9, cost41/pool53. Обе альтернативы, исходный XML и последствия сохранены; acquisition/implicit sources не придуманы.

Fresh lineage показывает цену адаптации: raw author11.234M selected damage/Life5373, normalized11.234M/Life5220, delivered7.696M/Life5220. Это потеря силы относительно условного автора, не strength upgrade. Сам автор с конфликтующим Wand не является легальным эталоном. Applied Supports, включая exceptional gem levels, не доказывают доступность или пять strong Supports; нужны точные acquisition quotes и final support evidence.

Найден отдельный дефект диагностики: worker включал невыбранные варианты Watcher's Eye в active unparsed. Теперь используется pinned PoB CheckModLineVariant; inactive unknown lines сохранены отдельно, выбранные unknown не скрываются. У Champion остаются четыре active и десять inactive raw lines; активный drawback Dawnbreaker не рассчитан. Mandatory scenarios не подтверждены, gate не ослаблен.

## Explosive Trap и300 Chaos

По четырём конечным кандидатам сохранены exact manifests/ledgers/quote requests. Подтверждённых датированных delivered-variant цен нет: confirmed market spend=null, не0. Vendor gem routes выделены отдельно. League/platform остаются null, когда не заданы.300 Chaos не подтверждены и не доказаны невозможными; snapshot references не становятся ценой готового предмета.

У source2 событие оплачивается:49, EB payable845, ManaUnreserved7, Mana+20/s. Однако ES cost143.733/s при нулевых modelled regeneration/leech/on-hit — отдельный continuous deficit; recharge/rotation/shared pool не сертифицированы. Есть structural failures Weapon2/Helmet/Body Armour и unknown implicit sources. Другие кандидаты имеют Mana deficit, недостаточный link или acquisition gaps. Положительный Mana balance сам по себе не доказывает ресурсы.

Первый frozen acceptance1a2de11 сохранён отдельно:7valid/5fit/0certified,1890calls,21.41min. Artifact QA отклонил ложную формулировку lower bound для author unparsed. Финальный4f5f10d исправляет только эту формулировку и effect_direction=unknown; прогноз и отдельный полный прогон сохранены. Разница времени холодного и повторно использованного calculation cache не является доказательством ускорения поиска.

## Перенос, отрицательные результаты и следующий шаг

До настройки baseline manifest зафиксировал ограничение: по локальной истории нельзя доказать свежие семейства. Corpus ablations/learning, reused heldout validation и все десять задач уже использовались; полного family exposure registry нет. Незатронутый transfer не заявлен. Native-only отказ, HFT отказ, обе Wand alternatives и точные decision pairs сохранены для будущего обучения; active model/corpus/pinned engine не менялись, обучения и массовых ablations не было.

Остаются три no-delivery запроса: ED — continuous ресурсы и/или items/Curse/link у альтернатив; HFT — mandatory sustain и отдельные max-hit/item/link отказы; Saboteur — ресурсы, item legality и complete300 Chaos acquisition. Skeletons и Champion имеют conditional artifacts, но mandatory scenarios остаются unknown. Unstarted pools — omitted, не доказательство отсутствия решений. В protocol и модели критерии не смягчались ради числа fits.

Следующий шаг — точное разрешение активных unparsed/provider/acquisition gaps и измеренные utility/upkeep schedules. Повторять этот же код до удачи нельзя. UI остаётся load-only, automation=false; main revision28 и active model прежние. Push/PR/merge и global settings не менялись.

Private evidence: research/lab/architecture-boundary-20261127; final scoreboard: scoreboard-architecture-retention-release-20261127. Delivery index: delivery-final/INDEX-RU.md. Оба формальных сравнения: inconclusive, keep_baseline=true, численных regressions0. Против базы Champion имеет new_valid_result, шесть прежних valid rows unchanged, три no-result пары inconclusive; consumed задачи не дают независимого доказательства качества.
