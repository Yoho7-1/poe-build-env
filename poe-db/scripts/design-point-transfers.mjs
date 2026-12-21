// Atomic point transfers. Costs are proposal estimates; PoB remains the authority.
import {allocationRoutes,rootsFor,connectedSet} from './tree-graph.mjs';
export function pointTransfers({t,cls,allocated,masteries=[],jewels=new Map(),unspent=0,scoreNode=()=>0,jewelOptions=[],clusters=[],round=0,coverage={}}){
 const out=[],main=[...allocated].filter(id=>t.nodes.get(id)&&!t.nodes.get(id).ascendancy&&id!==cls.start);
 const cuts=[{root:null,remaining:new Set(allocated),removed:[]}];
 const ranked=main.filter(id=>!['class_start','ascendancy_start'].includes(t.nodes.get(id).type)).map(id=>{
  const remain=new Set([...allocated].filter(x=>x!==id)),connected=connectedSet(t,cls.start,remain);
  const removed=main.filter(x=>!connected.has(x));
  return {root:id,remaining:new Set([...allocated].filter(x=>!removed.includes(x))),removed,loss:removed.reduce((n,x)=>n+Math.max(0,scoreNode(t.nodes.get(x).stats)),0)};
 }).filter(c=>c.removed.length&&c.removed.length<=24&&!c.removed.some(id=>jewels.get(id))).sort((a,b)=>a.loss/a.removed.length-b.loss/b.removed.length||a.root-b.root);
 // Preserve a rotating low-ranked cut as well as cheap cuts; do not confuse an omitted cut with no route.
 cuts.push(...ranked.slice(0,8));if(ranked.length>8)cuts.push(ranked[8+round%(ranked.length-8)]);
 coverage.omitted??=[];if(ranked.length>9)coverage.omitted.push({pool:'tree_cuts',reason:'bounded_cut_pool',count:ranked.length-9});
 const effects=new Map(masteries.map(m=>[m.effect,m.node])),chosen=new Map(masteries.map(m=>[m.node,m.effect]));
 const add=(cut,id,kind,tree,points,extra={},resource='tree')=>out.push({id:'transfer-'+(cut.root??0)+'-'+id,kind,resource,proposal_family:'points-'+kind,architecture:kind+':'+id,points:{freed:cut.removed.length,estimated_added:points,delta:points-cut.removed.length,authority:'PoB required'},sacrifice:cut.removed,changes:{tree:{...(cut.root?{deallocate:[cut.root]}:{}),...tree},...extra}});
 for(const cut of cuts){
  const available=unspent+cut.removed.length,routes=allocationRoutes(t,rootsFor(t,cls,cut.remaining,null),cut.remaining);
  const nodes=[...t.nodes.values()].filter(n=>!n.ascendancy&&n.eligibility==='tree_defined');
  const targets=nodes.filter(n=>['notable','keystone'].includes(n.type)&&!allocated.has(n.id)).map(n=>({n,d:routes.dist.get(n.id),score:scoreNode(n.stats)})).filter(x=>x.d>0&&x.d<=available).sort((a,b)=>b.score/a.d-a.score/b.d||a.n.id-b.n.id);
  const picks=[...targets.slice(0,2),...targets.filter(x=>x.d>=5).slice(0,1),...targets.filter(x=>/reservation|mana/i.test(x.n.stats.join(' '))).slice(0,2)];
  if(targets.length>5)picks.push(targets[5+round%(targets.length-5)]);
  for(const {n,d} of picks)add(cut,'node-'+n.id,'tree',{allocate:[n.id]},d);
  for(const mastery of nodes.filter(n=>n.type==='mastery')){
   const current=chosen.get(mastery.id),retained=cut.remaining.has(mastery.id);
   // An existing selection is changed at zero cost. A new group is accessed through one notable.
   const existing=nodes.some(n=>n.group===mastery.group&&n.type==='notable'&&cut.remaining.has(n.id));
   const access=existing?{id:null,d:0}:targets.filter(x=>x.n.group===mastery.group&&x.n.type==='notable').map(x=>({id:x.n.id,d:x.d})).sort((a,b)=>a.d-b.d)[0];
   if(!access)continue;const cost=access.d+(retained?0:1);if(cost>available)continue;
   for(const effect of mastery.mastery_effects??[]){if(effect.effect===current&&retained)continue;if(effects.has(effect.effect)&&effects.get(effect.effect)!==mastery.id&&!cut.removed.includes(effects.get(effect.effect)))continue;
    add(cut,'mastery-'+mastery.id+'-'+effect.effect,'mastery',{...(access.id?{allocate:[access.id]}:{}),masteries:[{node:mastery.id,effect:effect.effect}]},cost);
   }
  }
  for(const socket of nodes.filter(n=>n.type==='jewel_socket'&&!jewels.get(n.id)).sort((a,b)=>(routes.dist.get(a.id)??Infinity)-(routes.dist.get(b.id)??Infinity)).slice(0,4)){
   const cost=cut.remaining.has(socket.id)?0:routes.dist.get(socket.id);if(cost==null||cost>available)continue;
   for(const jewel of jewelOptions)add(cut,'jewel-'+socket.id+'-'+jewel.base,'jewel',(cut.remaining.has(socket.id)?{}:{allocate:[socket.id]}),cost,{jewels:[{node:socket.id,text:jewel.text}]},'jewel-'+socket.id);
   if(socket.expansion?.size!==2||socket.expansion?.parent)continue;
   for(const cluster of clusters)if(cost+cluster.points<=available)add(cut,'cluster-'+socket.id+'-'+cluster.name,'cluster',(cut.remaining.has(socket.id)?{}:{allocate:[socket.id]}),cost+cluster.points,{jewels:[{node:socket.id,text:cluster.text,allocate:cluster.notables.map(n=>n.name)}]},'jewel-'+socket.id);
  }
 }
 // Keep both the lower-spend option and a comparable filled variant. Exact PoB points must be checked after evaluation.
 const filled=[],refillKinds=new Map();for(const move of out){const key=move.kind;if(!refillKinds.has(key))refillKinds.set(key,[]);refillKinds.get(key).push(move);}
 const refillPool=[...refillKinds.values()].flatMap(b=>[...b.slice(0,2),...(b.length>2?[b[2+round%(b.length-2)]]:[])]);
 if(out.length>refillPool.length)coverage.omitted.push({pool:'equal_point_refill',reason:'bounded_refill_quota',count:out.length-refillPool.length});
 for(const move of refillPool){
  const cut=cuts.find(c=>(c.root??0)===(move.changes.tree.deallocate?.[0]??0));
  let left=unspent+move.points.freed-move.points.estimated_added;if(left<=0)continue;
  const current=new Set(cut.remaining),allocatedPaths=[];
  const seedRoutes=allocationRoutes(t,rootsFor(t,cls,current,null),current);
  for(const id of move.changes.tree.allocate??[])for(const node of seedRoutes.path(id))current.add(node);
  for(const m of move.changes.tree.masteries??[])current.add(m.node);
  let refillSteps=0;
  while(left>0&&refillSteps++<4){
   const routes=allocationRoutes(t,rootsFor(t,cls,current,null),current);
   const candidates=[...t.nodes.values()].filter(n=>!n.ascendancy&&!n.proxy&&!n.blighted&&n.eligibility==='tree_defined'&&['normal','notable','keystone'].includes(n.type)&&!current.has(n.id)&&!cut.removed.includes(n.id)).map(n=>({n,path:routes.dist.has(n.id)?routes.path(n.id):[]})).filter(x=>x.path.length>0&&x.path.length<=left&&!x.path.some(id=>cut.removed.includes(id))).sort((a,b)=>scoreNode(b.n.stats)/b.path.length-scoreNode(a.n.stats)/a.path.length||a.n.id-b.n.id);
   if(!candidates.length)break;const pick=candidates[0];pick.path.forEach(id=>current.add(id));allocatedPaths.push(...pick.path);left-=pick.path.length;
  }
  if(allocatedPaths.length)filled.push({...move,id:move.id+'-filled',proposal_family:move.proposal_family+'-filled',changes:{...move.changes,tree:{...move.changes.tree,allocate:[...new Set([...(move.changes.tree.allocate??[]),...allocatedPaths])]}},points:{...move.points,estimated_added:move.points.estimated_added+allocatedPaths.length,delta:move.points.delta+allocatedPaths.length,estimated_unspent:left,comparison:left===0?'equal_estimated_point_budget':'incomplete_refill'}});
  if(left>0)coverage.omitted.push({pool:'equal_point_refill',move:move.id,reason:'no_allowed_path_fits',unspent:left});
 }
 out.push(...filled);
 for(const move of out){const tree=move.changes.tree;const text=[...(tree.allocate??[]).flatMap(id=>t.nodes.get(id)?.stats??[]),...(tree.masteries??[]).flatMap(m=>t.nodes.get(m.node)?.mastery_effects?.find(e=>e.effect===m.effect)?.stats??[]),...(move.changes.jewels??[]).map(j=>j.text)].join(' ');move.resource_solution=/reservation|mana|Enlighten/i.test(text);}
 coverage.generated=(coverage.generated??0)+out.length;return out;
}
