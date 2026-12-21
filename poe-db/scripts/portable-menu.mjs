import { createInterface } from 'node:readline/promises';
import { execFileSync } from 'node:child_process';
import { agent } from './agent.mjs';
import { atomicJson } from './workspace.mjs';

const ui = createInterface({ input: process.stdin, output: process.stdout });
try {
  for (;;) {
    console.log('\nPoE 1 / 3.30 / Softcore\n1  Собрать билд\n2  Открыть панель обучения\n3  Проверить установку\n0  Выйти');
    const choice = (await ui.question('> ')).trim();
    if (choice === '0') break;
    try {
      if (choice === '2') {
        execFileSync('wscript.exe', ['start-training.vbs'], { windowsHide: true });
      } else if (choice === '3') {
        const result = await agent(['doctor', '--deep']);
        console.log(result.ready ? 'Проверка пройдена.' : result.checks.filter(c => c.status !== 'ok'));
      } else if (choice === '1') {
        const skill = (await ui.question('Камень урона на английском [Fireball] > ')).trim() || 'Fireball';
        const asc = (await ui.question('Ascendancy на английском [автовыбор] > ')).trim();
        const { request } = await agent(['design', 'request', '--skill', skill, ...(asc ? ['--ascendancy', asc] : [])]);
        const dir = 'research/lab/designs/test-' + Date.now();
        request.robustness = { budget_calcs: 30 };
        atomicJson(dir + '/input.json', request);
        console.log('Расчёт в PoB займёт несколько минут. Результаты в ' + dir);
        const result = await agent(['design', 'workflow', '--request', dir + '/input.json', '--out', dir, '--generation-seed', 'none', '--deliver']);
        console.log('Статус', result.status, ' | certified', result.certified);
        console.log(result.delivery?.status === 'ready' ? 'Пакет в ' + dir + '/delivery' : 'Пакет не готов. См. ' + result.report);
        console.log('Расчёт PoB зависит от условий. Проверьте цены и предупреждения в отчёте.');
      }
    } catch (error) { console.error(error.message); }
  }
} finally { ui.close(); }
