import {createMarketAuto, selectedDirection} from "./market-auto.js";

// Session-local simulation; no transport to any broker. Never invent a payout.
export function createSequentialPaper({clock=Date.now,limit=10,minPayout=85}={}) {
  let engine=createMarketAuto({clock}), opened=0, expiresAt=0, previous=null;
  const status=()=>({opened,limit,expiresAt,active:clock()<expiresAt,complete:opened>=limit&&clock()>=expiresAt});
  function reset() {
    if(status().active)return false;
    engine=createMarketAuto({clock});opened=0;expiresAt=0;previous=null;return true;
  }
  function scan(items,{symbols,strategies,platform,interval}) {
    const now=clock();
    if(status().active)return {state:"active",results:[],order:null,...status()};
    if(opened>=limit)return {state:"complete",results:[],order:null,...status()};
    if(interval!=="1min"||!Array.isArray(strategies)||strategies.length<2)
      return {state:"invalid",results:[],order:null,...status()};
    const allowed=new Set(symbols), candidates=[], rows=[];
    for(const item of items) {
      if(!allowed.has(item.symbol))continue;
      let state=item.error, order=null;
      if(!state){
        const d=item.data,p=item.payout;
        if(!p||p.source!=="OTCharts"||p.platform!==platform||p.symbol!==item.symbol||
          p.open!==true||!Number.isFinite(p.percent)||p.percent>100||
          !Number.isFinite(p.observedAt)||p.observedAt>now||now-p.observedAt>60000)
          state="payout-unavailable";
        else if(p.percent<minPayout)state="payout-low";
        else {
          const dir=selectedDirection(d?.analysis?.votes,strategies);
          if(dir==="WAIT")state="waiting";
          else {
            const evaluated=engine.evaluate(d,item.symbol,interval,strategies,platform);
            state=evaluated.status;
            order=(evaluated.orders||[]).find(x=>x.platform===platform);
            if(order){
              const aligned=strategies.filter(s=>d.analysis.votes[s]===(dir==="CALL"?1:-1)).length;
              candidates.push({order:{...order,payoutPercent:p.percent,aligned,indicators:strategies.length},item,state,rank:aligned/strategies.length});
              state="candidate";
            }
          }
        }
      }
      rows.push({symbol:item.symbol,status:state,payout:item.payout?.percent??null});
    }
    // Prefer aligned strategies first, then the requested payout band and diversity on ties.
    const preferred=p=>p>=90&&p<=92;
    candidates.sort((a,b)=>b.rank-a.rank||Number(preferred(b.order.payoutPercent))-Number(preferred(a.order.payoutPercent))||
      Number(a.order.symbol===previous)-Number(b.order.symbol===previous)||b.order.payoutPercent-a.order.payoutPercent);
    const best=candidates[0];
    if(!best)return {state:"waiting",results:rows,order:null,...status()};
    opened++;previous=best.order.symbol;expiresAt=now+60000;
    const order={...best.order,openedAt:now,expiresAt,durationSeconds:60};
    rows.find(r=>r.symbol===order.symbol).status="paper-copy";
    return {state:"paper-copy",results:rows,order,...status()};
  }
  return {status,reset,scan};
}
