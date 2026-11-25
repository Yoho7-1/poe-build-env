import http from 'node:http';
import { operationLock } from '../scripts/operation-lock.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import { projectRoot, atomicJson } from '../scripts/workspace.mjs';
import { inspectBuild, decodeBuild } from '../scripts/pob.mjs';
import { rawUrl } from '../scripts/corpus.mjs';
import { cachedSource } from '../scripts/source-cache.mjs';
import { readCards, qualityFilter, corpusInsights } from '../scripts/corpus-learn.mjs';
import { trainBatch } from './training.mjs';
import { learningStatus, activate, readVersion, criticalBuildWarnings } from '../scripts/learning.mjs';
import {searchBuilds} from './search.mjs';

const assets = path.dirname(fileURLToPath(import.meta.url));
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const read = (f, fallback) => {for(const file of [f,f+'.bak'])try{if(fs.existsSync(file))return JSON.parse(fs.readFileSync(file,'utf8'));}catch{}return fallback;};
const saveState=(file,value)=>{if(fs.existsSync(file))try{JSON.parse(fs.readFileSync(file,'utf8'));fs.copyFileSync(file,file+'.bak');}catch{}atomicJson(file,value);};
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

export function buildLink(value) {
  if (typeof value !== 'string' || value.length > 1000) throw fail('Укажите ссылку на билд');
  let u; try { u = new URL(value.trim().startsWith('https://') ? value.trim() : `https://${value.trim()}`); } catch { throw fail('Некорректная ссылка'); }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !['pobb.in','pob.codes','api.pob.codes','pastebin.com'].includes(u.hostname)) throw fail('Поддерживаются только HTTPS-ссылки pobb.in, pob.codes и pastebin.com');
  const patterns = { 'pobb.in': /^\/(?:u\/[^/]+\/)?([\w-]+)(?:\/raw)?\/?$/, 'pob.codes': /^\/(?:b\/)?([\w-]+)(?:\/raw)?\/?$/, 'api.pob.codes': /^\/([\w-]+)(?:\/raw)?\/?$/, 'pastebin.com': /^\/(?:raw\/)?([A-Za-z0-9]+)\/?$/ };
  const match = patterns[u.hostname].exec(u.pathname);
  if (!match) throw fail('Нужна ссылка на один PoB-билд, а не на профиль или страницу гайда');
  u.search = ''; u.hash = '';
  return { url:u.toString(), raw:rawUrl(u.toString()), name:`${u.hostname}-${match[1]}.xml` };
}

export function runCommand(args, { onChild = () => {}, timeout = 3600000, operationToken = null } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(projectRoot, 'poe-db/scripts/agent.mjs'), ...args], { cwd: projectRoot, env: {...process.env, ...(operationToken ? {POE_OPERATION_TOKEN:operationToken} : {})}, windowsHide: true, stdio: ['ignore','pipe','pipe'] });
    onChild(child);
    let stdout = '', stderr = '', bytes = 0;
    const timer = setTimeout(() => { child.kill(); reject(fail('Расчёт превысил час. Повторный запуск использует сохранённый кэш PoB.', 504)); }, timeout);
    child.stdout.on('data', b => { bytes += b.length; if (bytes > 32000000) { child.kill(); reject(fail('Ответ команды превышает 32 МБ')); } else stdout += b; });
    child.stderr.on('data', b => { stderr = (stderr + b).slice(-16000); });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', code => {
      clearTimeout(timer);
      let result; try { result = JSON.parse(stdout || stderr); } catch { return reject(fail(stderr || stdout || `Команда завершилась с кодом ${code}`, 500)); }
      if (code !== 0 || result.error) return reject(fail(typeof result.error === 'string' ? result.error : result.error?.message ?? 'Ошибка команды'));
      resolve(result);
    });
  });
}

export function createTrainingServer({ root = projectRoot, runner = runCommand, train = trainBatch, fetchSource = cachedSource, autoDelay = 4000 } = {}) {
  const workspace = path.join(root, 'research/lab/ui'), uploadsFile = path.join(workspace, 'uploads.json'), runsDir = path.join(workspace, 'runs');
  fs.mkdirSync(workspace,{recursive:true});
  const owner=new DatabaseSync(path.join(workspace,'owner.sqlite'));let ownerClosed=false;
  try{owner.exec('PRAGMA busy_timeout=0; BEGIN EXCLUSIVE');}catch{owner.close();throw fail('Лаборатория уже запущена для этого проекта. Откройте существующее окно.',409);}
  const releaseOwner=()=>{if(!ownerClosed){ownerClosed=true;try{owner.exec('ROLLBACK');}finally{owner.close();}}};
  const jobs = new Map();
  const searchFile=path.join(workspace,'search.json');
  let search=read(searchFile,null);
  if(search?.status==='running')search={...search,status:'interrupted',text:'Поиск прерван; можно запустить повторно, дубликаты будут пропущены.'};
  const automationFile = path.join(workspace, 'automation.json');
  const automation = read(automationFile, { enabled:true, pending:[], error:null });
  let autoTimer;
  let shuttingDown = false, shutdownAcknowledged = false;
  function closeWhenIdle() {
    if (shuttingDown && shutdownAcknowledged && !active() && search?.status!=='running') server.close();
  }
  const saveAutomation = () => saveState(automationFile, automation);
  function scheduleAuto() {
    clearTimeout(autoTimer);
    if (shuttingDown || search?.status==='running' || !automation.enabled || !automation.pending.length || active()) return;
    autoTimer = setTimeout(async () => {
      if (shuttingDown || !automation.enabled || active()) return;
      try { await action('/api/train', { files:automation.pending.slice(0,20) }); }
      catch(e) { automation.error=e.message; automation.enabled=false; saveAutomation(); }
    }, autoDelay);
    autoTimer.unref();
  }
  if (fs.existsSync(runsDir)) for (const name of fs.readdirSync(runsDir)) {
    const file = path.join(runsDir, name, 'session.json');
    if (!fs.existsSync(file)) continue;
    const j = read(file, null);
    if(!j)continue;
    if (j.status === 'running' || j.status === 'stopping') {
      const completed=new Set((j.results??[]).filter(r=>r.status==='done').map(r=>r.upload));
      if(!j.stop_requested){const unfinished=(j.files??[]).filter(id=>!completed.has(id));const resume=unfinished.length?unfinished:(j.files??[]).slice(-1);automation.pending=[...new Set([...resume,...automation.pending])];saveAutomation();}
      j.status='interrupted';j.text='Процесс прерван; незавершённые файлы восстановлены в очередь, кэш расчётов сохранён.';saveState(file,j);
    }
    jobs.set(j.id, j);
  }
  const uploads = () => read(uploadsFile, []);
  async function queueBuild(input, name, provenance = {}) {
    let { xml } = decodeBuild(input);
    const originalHash=createHash('sha256').update(xml).digest('hex');
    const previous=uploads().find(f=>f.original_sha256===originalHash||f.sha256===originalHash);
    if(previous){const used=[...jobs.values()].some(j=>(j.results??[]).some(r=>r.upload===previous.id&&r.status==='done'));return {...previous,duplicate:true,already_used:used||previous.already_used,warning:used?'Билд уже использовался в обучении. Повторно в очередь не добавлен.':'Этот XML уже загружен. Повторно в очередь не добавлен.'};}
    const audit = inspectBuild(xml);
    const versions=[audit.tree_version,...audit.tree_specs.map(s=>s.version)];
    if(versions.some(v=>!['3_28','3_29','3_30'].includes(v)))throw fail(`Дерево ${versions.find(v=>!['3_28','3_29','3_30'].includes(v))??'unknown'} не поддерживается. Принимаются стандартные деревья 3.28, 3.29 и 3.30; Ruthless и неизвестные версии нельзя автоматически переносить.`);
    let migration=null;
    if(versions.some(v=>v!=='3_30')){
      const dir=path.join(workspace,'migrations',randomUUID());fs.mkdirSync(dir,{recursive:true});
      const original=path.join(dir,'original.xml'),converted=path.join(dir,'converted.xml');
      fs.writeFileSync(original,xml,{flag:'wx'});
      try{
        const report=await runner(['pob','migrate',original,'--save-xml',converted]);
        xml=fs.readFileSync(converted,'utf8');
        const after=inspectBuild(xml);
        if(after.tree_version!=='3_30'||after.tree_specs.length!==audit.tree_specs.length||after.tree_specs.some(s=>s.version!=='3_30'))throw new Error('Не все наборы дерева перенесены в 3.30');
        atomicJson(path.join(dir,'report.json'),report);
        migration={from:[...new Set(versions)],to:'3_30',original:path.relative(root,original).replaceAll('\\','/'),report:path.relative(root,path.join(dir,'report.json')).replaceAll('\\','/'),warnings:report.warnings??[]};
      }catch(e){throw fail('Автоматический перенос в 3.30 не завершён: '+e.message);}
    }
    const hash = createHash('sha256').update(xml).digest('hex');
    const list = uploads(), exists = list.find(f => f.sha256 === hash);
    if (exists) return { ...exists, duplicate:true,warning:'Этот XML уже загружен. Повторно в очередь не добавлен.' };
    const id = randomUUID(), dir = path.join(workspace,'uploads');
    fs.mkdirSync(dir,{recursive:true}); fs.writeFileSync(path.join(dir,`${id}.xml`),xml,{flag:'wx'});
    const cards=readCards(path.join(root,'research/lab/cards'));
    const known=cards.find(c=>c.identity?.pob_sha256===hash);
    const prior=known?read(path.join(root,'research/lab/corpus/ablation',path.basename(known.identity.file,'.xml')+'.json'),null):null;
    const used=prior?.rows?.length&&!prior.truncated&&prior.rows.every(r=>!r.error&&r.tier!=='error');
    if(provenance.discovery&&!used){
      const card=await runner(['build','card',path.join(dir,`${id}.xml`)]);
      if(!(card.identity?.level>=90)||!card.features?.ascendancy||card.features.ascendancy==='None'||!card.features.main_skill||card.quality?.skill_disabled_reason||criticalBuildWarnings(card.quality?.engine_warnings).length)throw fail('Не пройден фильтр качества: уровень 90+, Ascendancy, работающий основной Skill, требования и сокеты');
      const heldout=readCards(path.join(root,'research/lab/corpus/heldout/cards'));
      if(heldout.some(c=>c.signature===card.signature||c.identity?.pob_sha256===card.identity.pob_sha256))throw fail('Билд относится к held-out; обучение запрещено');
      const similar=cards.some(c=>c.signature===card.signature)||uploads().some(f=>f.signature&&f.signature===card.signature);
      provenance={...provenance,signature:card.signature,similar_family:similar};
    }
    const rec = { id,name:path.basename(name),sha256:hash,original_sha256:originalHash,migration,already_used:!!used,warning:used?'Билд уже использовался для анализа корпуса; повторно в очередь не добавлен.':null,uploaded_at:new Date().toISOString(),patch:'3.30',...provenance };
    saveState(uploadsFile,[...uploads(),rec]);
    if(!used)automation.pending.push(id); saveAutomation(); scheduleAuto();
    return rec;
  }
  function model() {
    const file = path.join(root, 'research/lab/corpus/tier-model.json');
    const status=learningStatus(root);
    const version=status.active?readVersion(status.active.id,root):null;
    const m = version?.model ?? read(file, null);
    return m ? { id:version?.id??null, builds: m.builds, components: m.rows, keys: Object.keys(m.keys ?? {}).length, updated_at: version?.created_at??fs.statSync(file).mtime.toISOString(), insights: corpusInsights(m, { top: 6 }) } : null;
  }
  const publicJob = ({ child, ...j }) => j;
  const saveJob = j => saveState(path.join(runsDir, j.id, 'session.json'), publicJob(j));
  const active = () => [...jobs.values()].find(j => ['running','stopping'].includes(j.status));
  function snapshot() {
    const cards = readCards(path.join(root, 'research/lab/cards')), q = qualityFilter(cards,{allowSimilar:true});
    return { search, shutdown:shuttingDown, automation:{ ...automation }, learning:learningStatus(root), uploads: uploads(), runs: [...jobs.values()].map(publicJob).sort((a,b) => b.started_at.localeCompare(a.started_at)), model: model(),
      corpus: { cards: cards.length, eligible: q.kept, families:new Set(cards.filter(c=>q.keep.has(path.basename(c.identity.file,'.xml'))).map(c=>c.signature??c.identity.file)).size, excluded: q.excluded.length, held_out: readCards(path.join(root, 'research/lab/corpus/heldout/cards')).length } };
  }
  async function body(req) { let data = ''; for await (const b of req) { data += b; if (Buffer.byteLength(data) > 8500000) throw fail('Максимальный размер файла — 8 МБ', 413); } try { return JSON.parse(data || '{}'); } catch { throw fail('Некорректный запрос'); } }
  async function action(url, b) {
    if (url === '/api/shutdown') {
      shuttingDown=true;
      if(search?.status==='running')search.stop_requested=true;
      clearTimeout(autoTimer);
      automation.enabled=false; saveAutomation();
      const job=active();
      if(job){job.stop_requested=true;job.status='stopping';job.text='Выключаем лабораторию после текущего этапа; очередь сохранена.';saveJob(job);}
      return { shutdown:true, waiting:!!job };
    }
    if (shuttingDown) throw fail('Лаборатория выключается; очередь сохранена.',503);
    if(url==='/api/search/stop'){if(search)search.stop_requested=true;return search;}
    if(url==='/api/search'){
      if(search?.status==='running'||active())throw fail('Дождитесь текущего поиска или обучения',409);
      if(!Number.isInteger(b.target)||b.target<1||b.target>600)throw fail('Цель поиска: от 1 до 600 новых билдов');
      const releaseSearch = operationLock(root);
      try {
      if(search)atomicJson(path.join(workspace,'search-history',randomUUID()+'.json'),search);
      search={status:'running',target:b.target,found:0,added:0,duplicates:0,excluded:0,text:'Начинаем поиск'};
      automation.enabled=true;saveAutomation();clearTimeout(autoTimer);
      const update=extra=>{Object.assign(search,extra);atomicJson(searchFile,search);};update({});
      searchBuilds({root,target:b.target,stopped:()=>shuttingDown||search.stop_requested,update,load:async url=>{
        const known=readCards(path.join(root,'research/lab/cards')).find(c=>c.identity?.source===url);
        if(known)return {duplicate:true,already_used:true};
        const link=buildLink(url),source=await fetchSource(link.raw,{minimumAgeMs:7*86400000,maxBytes:8000000});
        return queueBuild(Buffer.from(source.bytes),link.name,{source:link.url,discovery:true,obtained_at:source.metadata?.obtained_at??null});
      }}).then(result=>update({...result,status:search.stop_requested?'stopped':'done'})).catch(e=>update({status:'failed',text:e.message})).finally(()=>{releaseSearch();scheduleAuto();closeWhenIdle();});
      return search;
      } catch (e) { releaseSearch(); throw e; }
    }
    if (url === '/api/queue') {
      if (!['cancel','add'].includes(b.operation) || !Array.isArray(b.files) || !b.files.length || b.files.length>1000 || b.files.some(id=>typeof id!=='string') || new Set(b.files).size!==b.files.length) throw fail('Укажите действие и от 1 до 1000 разных билдов');
      const available=new Set(uploads().map(f=>f.id));
      if(b.files.some(id=>!available.has(id)))throw fail('Загруженный билд не найден',404);
      const running=new Set(active()?.files??[]);
      if(b.files.some(id=>running.has(id)))throw fail('Билд уже обрабатывается. Для остановки используйте безопасную остановку.',409);
      if(b.operation==='cancel') {
        if(b.files.some(id=>!automation.pending.includes(id)))throw fail('Очередь изменилась. Обновите список и повторите.',409);
        automation.pending=automation.pending.filter(id=>!b.files.includes(id));
      } else automation.pending=[...new Set([...automation.pending,...b.files])];
      saveAutomation();scheduleAuto();
      return { ...automation };
    }
    if (url === '/api/automation') {
      if (typeof b.enabled !== 'boolean') throw fail('Укажите режим автоматического обучения');
      automation.enabled=b.enabled; automation.error=null; saveAutomation(); scheduleAuto();
      return { ...automation };
    }
    if (url === '/api/upload') {
      if (typeof b.xml !== 'string' || typeof b.name !== 'string' || b.name.length > 200 || Buffer.byteLength(b.xml) > 8000000) throw fail('Нужен XML-файл до 8 МБ');
      return queueBuild(b.xml,b.name);
    }
    if (url === '/api/link') {
      const link = buildLink(b.url);
      const source = await fetchSource(link.raw, { minimumAgeMs:7*86400000,maxBytes:8000000 });
      return queueBuild(Buffer.from(source.bytes),link.name,{source:link.url,obtained_at:source.metadata?.obtained_at??null,cache_hit:source.cache_hit??null});
    }
    if (url === '/api/train') {
      if(search?.status==='running')throw fail('Сначала дождитесь завершения поиска и проверки набора',409);
      if (active()) throw fail('Обучение уже идёт', 409);
      if (!Array.isArray(b.files) || !b.files.length || b.files.length > 20 || new Set(b.files).size !== b.files.length) throw fail('Выберите от 1 до 20 разных билдов');
      const available = uploads();
      const files = b.files.map(id => { const f = available.find(f => f.id === id); if (!f) throw fail('Файл не найден в загрузках'); return { ...f, path: path.join(workspace, 'uploads', `${f.id}.xml`) }; });
      const releaseOperation = operationLock(root);
      try {
      const id = randomUUID(), before = model();
      const job = { id, status: 'running', stage: 'validate', text: 'Начинаем обучение', started_at: new Date().toISOString(), files: b.files, results: [], completed: 0, total: files.length, events: [], before: before ? { builds: before.builds, components: before.components, keys: before.keys } : null };
      jobs.set(id, job); saveJob(job);
      clearTimeout(autoTimer);
      automation.pending=automation.pending.filter(id=>!b.files.includes(id)); saveAutomation();
      const update = event => { Object.assign(job, event); job.events.push({ at: new Date().toISOString(), stage: event.stage, text: event.text }); if (job.events.length > 150) job.events.shift(); saveJob(job); };
      const command = args => runner(args, { operationToken:releaseOperation.token, onChild: child => { job.child = child; } });
      Promise.resolve().then(()=>train({ root, files, id, command, update, stopped: () => job.stop_requested === true })).then(result => {
        job.result = result; job.results = result.results; job.status = result.status; job.stage = 'summary'; job.text = result.note;
      }).catch(e => { job.status = e.stopped||job.stop_requested ? 'stopped' : 'failed'; job.error = e.message; job.text = e.message; }).finally(() => {
        releaseOperation();
        delete job.child; job.finished_at = new Date().toISOString(); saveJob(job);
        if (job.status === 'failed') { if(!['validate_model','decision'].includes(job.stage))automation.enabled=false;automation.error=job.error;saveAutomation(); }
        scheduleAuto();
        closeWhenIdle();
      });
      return { id };
      } catch (e) { releaseOperation(); throw e; }
    }
    if(url === '/api/rollback'){
      if(active())throw fail('Дождитесь завершения обучения',409);
      const status=learningStatus(root);
      if(!status.active?.previous)throw fail('Нет предыдущей версии');
      const release = operationLock(root);
      try { return activate(status.active.previous,{expected:b.expected,root,rollback:true}); } finally { release(); }
    }
    if (url === '/api/stop') {
      const job = active(); if (!job || job.id !== b.id) throw fail('Активная задача не найдена');
      automation.enabled=false; saveAutomation(); clearTimeout(autoTimer);
      job.stop_requested = true; job.status = 'stopping'; job.text = 'Остановимся после текущего этапа; завершённые расчёты сохранятся.'; saveJob(job); return { id: job.id };
    }
    throw fail('Неизвестное действие', 404);
  }
  const server = http.createServer(async (req, res) => {
    const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(JSON.stringify(data)); };
    try {
      const port = server.address()?.port;
      if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)) throw fail('Недопустимый Host', 403);
      const url = new URL(req.url, `http://${req.headers.host}`);
      if (url.pathname.startsWith('/api/')) {
        if (req.method === 'GET' && url.pathname === '/api/state') return send(200, snapshot());
        const ev=/^\/api\/evaluations\/([a-f0-9]{24})$/.exec(url.pathname);
        if(req.method==='GET'&&ev){const file=path.join(root,'research/lab/learning/evaluations',ev[1]+'.json');if(!fs.existsSync(file))throw fail('Отчёт не найден',404);return send(200,read(file,null));}
        if (req.method !== 'POST') throw fail('Метод не поддерживается', 405);
        if (req.headers['x-lab-ui'] !== '1' || req.headers.origin !== `http://${req.headers.host}` || !req.headers['content-type']?.startsWith('application/json')) throw fail('Действия доступны только из локального интерфейса', 403);
        const result=await action(url.pathname, await body(req));
        if(url.pathname==='/api/shutdown')res.once('finish',()=>{shutdownAcknowledged=true;closeWhenIdle();});
        return send(200,result);
      }
      if (req.method !== 'GET') throw fail('Метод не поддерживается', 405);
      const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      if (!['index.html','app.js','style.css'].includes(name)) throw fail('Страница не найдена', 404);
      res.writeHead(200, { 'Content-Type': mime[path.extname(name)], 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'" });
      fs.createReadStream(path.join(assets, name)).pipe(res);
    } catch(e) { send(e.status ?? 500, { error: e.message }); }
  });
  server.on('listening', scheduleAuto);
  server.on('close', ()=>clearTimeout(autoTimer));
  server.on('close',releaseOwner);server.on('error',releaseOwner);
  return server;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.POE_LAB_PORT ?? 4317);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw fail('POE_LAB_PORT must be 1024-65535');
  const server = createTrainingServer();
  server.listen(port, '127.0.0.1', () => {
    console.log(`PoE Learning Lab: http://127.0.0.1:${port}`);
    if (process.argv.includes('--open') && process.platform === 'win32') {
      const opener = spawn('cmd.exe', ['/c','start','',`http://127.0.0.1:${port}`], { windowsHide: true, stdio: 'ignore' });
      opener.on('error', () => console.log('Open the Local URL in your browser.'));
    }
  });
  server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. Set POE_LAB_PORT to another port.` : e.message); process.exitCode = 1; });
}
