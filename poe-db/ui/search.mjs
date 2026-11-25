import fs from 'node:fs';
import path from 'node:path';
import { discoverPoebuilds, POE1_CLASSES } from '../scripts/corpus-discover.mjs';

export async function searchBuilds({root,target,load,update,stopped,discover=discoverPoebuilds,delayMs=1500}){
  const seen=new Set(),result={found:0,added:0,duplicates:0,excluded:0,errors:[],feeds:[]};
  const sourceDir=path.join(root,'research/lab/sources');
  // Saved feed snapshots remain useful when the live API temporarily fails. Fetch provenance remains dated.
  const saved=fs.existsSync(sourceDir)?fs.readdirSync(sourceDir).filter(n=>n.startsWith('poebuilds-')).map(n=>path.join(sourceDir,n,'index.json')).filter(f=>fs.existsSync(f)):[];
  const consume=async cards=>{
    for(const card of cards){
      for(const url of card.pob){
        if(stopped()||result.added>=target)break;
        if(!/^https:\/\/(pobb\.in|pob\.codes|api\.pob\.codes|pastebin\.com)\//.test(url)||seen.has(url))continue;
        seen.add(url);result.found++;
        update({...result,text:`Проверяем ${result.found}: ${card.title}`});
        try{const r=await load(url);if(r.duplicate||r.already_used)result.duplicates++;else result.added++;}
        catch(e){result.excluded++;result.errors.push({url,reason:e.message});}
        update({...result});
        if(delayMs)await new Promise(r=>setTimeout(r,delayMs));
      }
    }
  };
  for(const [version,league] of [['3.30','covens'],['3.29','allflame'],['3.28','mirage']]){
    if(stopped()||result.added>=target)break;
    for(const file of saved){const old=JSON.parse(fs.readFileSync(file,'utf8'));if(old.version===version)await consume(old.cards);}
    if(stopped()||result.added>=target)break;
    update({...result,text:`Поиск ${version}: каталог poebuilds.cc`});
    const out=path.join(root,'research/lab/sources',`auto-${version.replaceAll('.','')}`);
    const report=await discover({version,league,out,views:['latest','popular'],classes:POE1_CLASSES,maxPages:30,untagged:true,minimumAgeMs:86400000,stopped});
    result.feeds.push({version,pages:report.pages,feeds:report.feeds});
    for(const feed of report.feeds??[])if(feed.stop?.startsWith('fetch_error'))result.errors.push({url:'poebuilds.cc '+version,reason:feed.stop});
    const index=JSON.parse(fs.readFileSync(path.join(out,'index.json'),'utf8'));
    await consume(index.cards);
  }
  return {...result,text:stopped()?'Поиск остановлен':result.added>=target?'Цель набора достигнута':'Доступные источники исчерпаны; количество не дополнено дубликатами'};
}
