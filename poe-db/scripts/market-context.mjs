// Explicit request and CLI constraints must agree with each other and with the
// quote source. Missing preferences remain null; only absent constraints may
// inherit the recorded quote context.
export function marketContext({request=null,league=null,platform=null,data=null}={}){
 const out={};
 for(const [key,cli] of [['league',league],['platform',platform]]){
  const values=[request?.[key],cli,data?.[key]].filter(v=>v!=null);
  if(values.some(v=>typeof v!=='string'||!v.trim()))throw Error('Invalid market '+key);
  if(new Set(values).size>1)throw Error('Conflicting market '+key+': request, CLI and quotes must agree');
  out[key]=values[0]??null;
 }
 return out;
}
export function chaosBudget({request=null,budgetChaos=null}={}){
 if(budgetChaos!=null&&(!Number.isFinite(budgetChaos)||budgetChaos<0))throw Error('Invalid chaos budget');
 const amount=request?.budget?.amount;
 if(amount==null)return {amount:budgetChaos,status:'confirmed'};
 if(!Number.isFinite(amount)||amount<0)throw Error('Invalid request budget');
 if(request.budget.currency!=='chaos')return {amount:null,status:'unknown',reason:'explicit_chaos_budget_required'};
 if(budgetChaos!=null&&budgetChaos!==amount)throw Error('Conflicting request and CLI budgets');
 return {amount,status:'confirmed'};
}
