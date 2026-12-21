import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import {spawnSync} from 'node:child_process';import {dbRoot} from './workspace.mjs';
export const QUALITY_CASES=['tree','masteries','items','links','jewels_clusters'];
const files=['test/design-integrity.test.mjs','test/item-builder.test.mjs','test/design-search.test.mjs'];
export const qualitySuiteHash=()=>createHash('sha256').update(files.map(f=>fs.readFileSync(path.join(dbRoot,f))).join('\n')).digest('hex');
export function runQualitySuite(){
 const r=spawnSync(process.execPath,['--test','--test-reporter=tap',...files],{cwd:dbRoot,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:2000000});
 const labels={tree:'tree scores the entire connected route',masteries:'masteries require an allocated notable',items:'ordinary jewels use legal mid-roll rare items without corruptions',links:'three plain auras share one Enlighten',jewels_clusters:'rare archetypes still reserve mastery and cluster probes'};
 const checks=Object.fromEntries(QUALITY_CASES.map(k=>[k,r.status===0&&r.stdout.includes(labels[k])]));
 return {passed:Object.values(checks).every(Boolean),checks,tests_sha256:qualitySuiteHash(),exit_code:r.status,diagnostic:r.status===0?null:(r.error?.message??r.stderr??r.stdout).slice(-2000)};
}
export const hasQualityProof=q=>q?.passed===true&&q.tests_sha256===qualitySuiteHash()&&QUALITY_CASES.every(k=>q.checks?.[k]===true);
