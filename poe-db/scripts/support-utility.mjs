// Utility of a support whose damage delta is non-positive, read only from PoB outputs of the same
// calculation path (with support vs without support). No local model: a field PoB does not output stays
// unknown/not_modelled. Diagnostic only: never certifies a support as strong or required.

// direction: which side PoB value is favourable for the player; null = no fixed direction.
const H='higher',L='lower';
export const UTILITY_METRICS={
 charges:{EnduranceCharges:H,FrenzyCharges:H,PowerCharges:H,EnduranceChargesMax:H,FrenzyChargesMax:H,PowerChargesMax:H,EnduranceChargesDuration:H,FrenzyChargesDuration:H,PowerChargesDuration:H,TotalCharges:H},
 speed:{Speed:H,HitSpeed:H,TrapThrowingSpeed:H,MineLayingSpeed:H,TotemPlacementSpeed:H,WarcryCastTime:L,Cooldown:L,MovementSpeedMod:H,EffectiveMovementSpeedMod:H,ActionSpeedMod:H},
 defence:{TotalEHP:H,PhysicalMaximumHitTaken:H,FireMaximumHitTaken:H,ColdMaximumHitTaken:H,LightningMaximumHitTaken:H,ChaosMaximumHitTaken:H,EffectiveBlockChance:H,EffectiveSpellBlockChance:H,EffectiveSpellSuppressionChance:H,PhysicalDamageReduction:H,StunAvoidChance:H,StunThreshold:H,Life:H,EnergyShield:H,Armour:H,Evasion:H},
 resource:{ManaCost:L,LifeCost:L,ESCost:L,RageCost:L,ManaPerSecondCost:L,LifePerSecondCost:L,ESPerSecondCost:L,ManaUnreserved:H,LifeUnreserved:H,NetManaRegen:H,NetLifeRegen:H,ManaLeechGainRate:H,LifeLeechGainRate:H,ManaRegenRecovery:H,LifeRegenRecovery:H},
 duration_area:{Duration:H,DurationMod:H,AreaOfEffectRadius:H,AreaOfEffectMod:H,TrapTriggerRadius:H,TotemDuration:H},
 control:{EnemyStunDuration:H,EnemyStunThresholdMod:L,EnemyStunChance:H,FreezeDurationMod:H,EnemyChillEffect:H}
};
// PoB takes charge counts and stack counts from configuration; it never derives them from a generation chance.
export const ALWAYS_NOT_MODELLED=[{metric:'charge_generation_rate',reason:'not_modelled',note:'PoB charge counts come from config, not from on-hit/on-stun/on-trigger generation chances'},{metric:'uptime_from_generation',reason:'not_modelled'}];
const PREFIX=['','MainHand:','OffHand:'];
const num=v=>typeof v==='number'&&Number.isFinite(v);
export function supportUtility({withOutput,withoutOutput,sameSelection=true,eps=1e-9}={}){
 const r={status:'utility_unknown',claims:{strong:'unknown',required:'unknown'},metrics:[],favourable:[],unfavourable:[],not_modelled:[...ALWAYS_NOT_MODELLED]};
 if(!withOutput||!withoutOutput){r.reason='missing_pob_output';return r;}
 if(!sameSelection){r.reason='selection_or_damage_basis_changed';return r;}
 for(const [category,fields] of Object.entries(UTILITY_METRICS)){
  let present=0;
  for(const [field,direction] of Object.entries(fields))for(const p of PREFIX){
   const key=p+field,a=withOutput[key],b=withoutOutput[key];
   if(!num(a)&&!num(b))continue;present++;
   if(!num(a)||!num(b)){r.metrics.push({category,metric:key,with:a??null,without:b??null,delta:null,effect:'unknown'});continue;}
   const d=a-b;if(Math.abs(d)<=eps*Math.max(1,Math.abs(a),Math.abs(b)))continue;
   const effect=direction===H?(d>0?'favourable':'unfavourable'):direction===L?(d<0?'favourable':'unfavourable'):'unknown';
   const m={category,metric:key,with:a,without:b,delta:d,relative:b?d/Math.abs(b):null,effect};r.metrics.push(m);
   if(effect==='favourable')r.favourable.push(key);else if(effect==='unfavourable')r.unfavourable.push(key);
  }
  if(!present)r.not_modelled.push({metric:category,reason:'not_modelled',note:'no PoB output field for this category'});
 }
 if(r.favourable.length)r.status='utility_measured';
 else r.reason=r.unfavourable.length?'only_unfavourable_pob_deltas':'no_pob_utility_delta';
 return r;
}
