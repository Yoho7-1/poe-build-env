# PoE 3.30 build environment for AI agents

## Быстрый запуск для тестирования на Windows x64

1. Скачайте [PoE-Lab-win-x64.zip](https://github.com/Yoho7-1/poe-build-env/releases/download/lab-3.30-test.1/PoE-Lab-win-x64.zip) из GitHub Releases. Оставьте 3 ГБ свободного места.
2. Полностью распакуйте ZIP в короткий путь с правом записи. Откройте папку `PoE-Lab` и дважды нажмите **START.cmd**.
3. Первый запуск распакует данные и скачает около 92 МБ файлов Path of Building с raw.githubusercontent.com. Дождитесь проверки SHA-256 и контрольного расчёта. Если связь оборвалась, запустите START.cmd повторно.
4. Нажмите **1** для сборки билда. Например, введите `Fireball` и `Elementalist`. Пункт **2** открывает панель обучения, **3** проверяет установку. Для обычной генерации после настройки интернет не нужен.

В ZIP уже есть Node.js, npm-зависимости и снимок данных. Нужны Windows PowerShell 5.1 и tar из Windows 10/11. Личные билды и обучающий корпус в архив не входят. При успешной выдаче откройте `delivery/guide-RU.md` и `delivery/pob-code.txt` в указанной программой папке. Статус `unconfirmed` означает, что полнота проверки или стоимость комплекта остаются неподтверждёнными.

Для агента в распакованной папке используйте `.\runtime\node.exe poe-db/scripts/agent.mjs bootstrap`. Инструкции ниже относятся к установке из исходников.

Local, offline toolkit that lets an AI coding agent (Codex, Claude Code, etc.) design and audit **Path of Exile 1 / 3.30 / Softcore** builds with real data instead of memory:

- SQLite knowledge base: 98 870 records in 40 sections (gems by level, mods, bases, tree, ascendancies, bloodlines, essences, fossils...), uniques catalog filtered by 3.30 availability, 56 mechanic cards with sources;
- headless **Path of Building 2.68.1** runner: import, scenarios (`sustained`, `burst`, ...), compare, explicit 3.28/3.29 -> 3.30 tree migration;
- dated price snapshots (poe.ninja) with exact/estimated/unknown cost quotes for build components, craft-bench recipes, audited reference PoBs;
- build-from-scratch generator: give the main damage skill gem (class, required keystones/notables, budget optional); `design workflow` builds PoB-verified prototypes (tree, gems, items, auras) using corpus statistics only as hints, and `design deliver` packages the result (PoB code, prices, legality, Russian guide);
- versioned build state with decisions and evidence; agent skills in `.agents/skills`.

Documentation is in Russian; game terms stay in English. Entry point for agents: [`AGENTS.md`](AGENTS.md).

## Requirements

- Windows x64 (the PoB runner uses the bundled LuaJIT `lua51.dll` via PowerShell);
- Node.js >= 24, Git; PowerShell 7 (`pwsh.exe`) if installed, otherwise the built-in Windows PowerShell 5.1 is used;
- ~1.5 GB free disk after setup.

## Install

```powershell
git clone https://github.com/Yoho7-1/poe-build-env.git PoE-env
cd PoE-env
node poe-db/scripts/setup.mjs --deep
```

The data archive is downloaded anonymously from the public release. If the repository is made private, ask the owner for collaborator access, install [GitHub CLI](https://cli.github.com/) and run `gh auth login`: `setup.mjs` then falls back to `gh release download`. Offline alternative: `setup.mjs --archive <file>`.

`setup.mjs` downloads the data snapshot pinned in `poe-db/data-release.json` from GitHub Releases and checks its SHA-256, runs `npm ci --ignore-scripts`, fetches the pinned PoB commit, creates an empty build `main` and runs `doctor`. Nothing already present is overwritten. After that everything works offline.

## Use

```powershell
.\poe.ps1 bootstrap
.\poe.ps1 design request --skill "Cyclone" --budget 30div
.\poe.ps1 design workflow --request request.json --out research/lab/my-build
.\poe.ps1 design deliver --xml research/lab/my-build/prototype.xml --out research/lab/my-build/package
.\poe.ps1 query knowledge gem Fireball --level 20
.\poe.ps1 mechanic get resource-sustain --related
.\poe.ps1 pob run poe-db/fixtures/fireball-control.xml --scenario sustained
```

Point your agent at the folder and tell it to read `AGENTS.md`.

For a local training UI, double-click `start-training.vbs`: the lab starts in the background and opens your browser. Upload PoB XML builds and start automatic corpus analysis and empirical-model training. Russian launch and usage guide: [`poe-db/ui/README.md`](poe-db/ui/README.md).

## Update

```powershell
git pull
node poe-db/scripts/setup.mjs
```

Code, skills and mechanic cards come with `git pull`. When a new data snapshot is published, `data-release.json` changes; move the old `poe-db/data` aside (or delete it) and rerun `setup.mjs`. Your `builds/` stay local and are never committed. Maintainers: see [`poe-db/docs/dev/RELEASING.md`](poe-db/docs/dev/RELEASING.md).

## Licenses

Code: [MIT](LICENSE). Data is **not** covered by the code license: PoE Wiki content is CC BY-NC-SA 3.0 (non-commercial, share-alike), Path of Building is MIT, game content belongs to Grinding Gear Games. Details: [`NOTICE.md`](NOTICE.md). This is an unofficial fan project, not affiliated with or endorsed by Grinding Gear Games.

---

## Кратко по-русски

Локальное окружение, с которым нейросеть-агент собирает и проверяет билды PoE 1 3.30 по реальным данным и расчётам PoB, а не по памяти. Установка — три команды выше (Windows, Node.js 24+, PowerShell 7, Git), дальше работает без сети. Обновление — `git pull` и повторный `setup.mjs`. Личные билды хранятся в `builds/` и в репозиторий не попадают. Инструкции для агента — `AGENTS.md`, методика — `poe-db/docs/BUILDING.md`, устройство — `poe-db/docs/dev/ENVIRONMENT.md`.
