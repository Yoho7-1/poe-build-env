import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { projectRoot, readJson } from './workspace.mjs';
import { predictTier } from './corpus-learn.mjs';

const cache=new Map();
function frozen(file){const st=fs.statSync(file),key=st.mtimeMs+':'+st.size,old=cache.get(file);if(old?.key===key)return old.record;const record=readJson(file);if(record.model_sha256&&createHash('sha256').update(JSON.stringify(record.model)).digest('hex')!==record.model_sha256)throw new Error('Model checksum mismatch');cache.set(file,{key,record});return record;}
export const learningDirectory = (root = projectRoot) => path.join(root, 'research/lab/learning');
export function selectedModel({ file = process.env.POE_LEARNING_MODEL, root = projectRoot } = {}) {
  if (file === 'none') return null;
  if (file) {
    const record = frozen(path.resolve(file));
    if (!record.id || !record.model?.keys || !Array.isArray(record.training_hashes)) throw new Error('Expected a frozen learning model version');
    return record;
  }
  const pointer = path.join(learningDirectory(root), 'active.json');
  if (!fs.existsSync(pointer)) return null;
  const id = readJson(pointer).id;
  if (!/^[a-f0-9]{24}$/.test(id)) throw new Error('Invalid active model id');
  const record = frozen(path.join(learningDirectory(root), 'versions', `${id}.json`));
  if (record.id !== id) throw new Error('Active model identity mismatch');
  return record;
}
// POE_LEARNING_ORDER=off keeps the selected model (corpus norms still use its cards) but leaves the generator's probe
// order as without a model: the baseline side of the 7a comparison (learning-effect.mjs) isolates the ordering use.
export const modelOrderEnabled = () => process.env.POE_LEARNING_ORDER !== 'off';
// Model orders probes only. One in five slots explores the original pool in stable hash order.
export function orderByModel(pool, describe, { limit = pool.length, version = selectedModel() } = {}) {
  if (!version || !modelOrderEnabled()) return pool.slice(0, limit);
  const weight = { core:4, major:3, minor:2, negligible:0, removal_improves:-1 };
  const rows = pool.map((value,index) => ({value,index,pred:predictTier(version.model,describe(value)), key:createHash('sha256').update(JSON.stringify(describe(value))).digest('hex')}));
  const score=p=>p.expected_weight??weight[p.tier]??0;
  const ranked = [...rows].sort((a,b)=>score(b.pred)-score(a.pred)||a.index-b.index);
  const explore = [...rows].sort((a,b)=>a.key.localeCompare(b.key)), used=new Set(), out=[];
  for(let i=0;i<Math.min(limit,pool.length);i++) {
    const row=(i%5===4?explore:ranked).find(r=>!used.has(r.index));
    used.add(row.index);out.push(row.value);
  }
  return out;
}
export function modelProvenance() { const v=selectedModel();return v?{id:v.id,kind:v.model.kind,trained_task:'removal',ranking_use:'salience proxy, not predicted addition or replacement gain',dataset_sha256:v.dataset_sha256,exploration_fraction:0.2,...(modelOrderEnabled()?{}:{ordering:'off (POE_LEARNING_ORDER=off): pool order without the model'})}:null; }
