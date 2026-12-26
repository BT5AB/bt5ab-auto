import {publicSocket,requestFor,validateQuote} from './deriv.js';

export function direction(prices){
 if(!Array.isArray(prices)||prices.length<100||prices.some(p=>!Number.isFinite(p)||p<=0))return null;
 const ema=n=>prices.reduce((s,x)=>s+(x-s)*2/(n+1));
 const mean=prices.slice(-50).reduce((a,b)=>a+b)/50;
 let u=0,d=0;
 for(let i=1;i<prices.length;i++){
  const diff=prices[i]-prices[i-1];
  u+=(Math.max(0,diff)-u)/14;
  d+=(Math.max(0,-diff)-d)/14;
 }
 const r=100*u/(u+d);
 if(ema(9)>ema(21)&&ema(12)>ema(26)&&prices.at(-1)>mean&&r>=52&&r<=70)return 'CALL';
 if(ema(9)<ema(21)&&ema(12)<ema(26)&&prices.at(-1)<mean&&r>=30&&r<=48)return 'PUT';
 return null;
}
export async function scan(open=publicSocket){
 const ws=await open();
 const start=Date.now();
 try{
  const {active_symbols:list}=await ws.send({active_symbols:'brief'});
  const pool=list.filter(x=>x.market==='synthetic_index'&&x.exchange_is_open===1&&x.is_trading_suspended===0&&/^[A-Za-z0-9_.-]+$/.test(x.underlying_symbol));
  const stats={open:pool.length,checked:0,matches:0,quotes:0};
  const offers=[];
  for(let i=0;i<pool.length&&Date.now()-start<22000;i+=5){
   await Promise.allSettled(pool.slice(i,i+5).map(async x=>{
    const symbol=x.underlying_symbol;
    const {history:h}=await ws.send({ticks_history:symbol,count:300,end:'latest',style:'ticks'});
    if(!h||h.times.length!==h.prices.length||h.prices.length<100||!(Math.abs(Date.now()-h.times.at(-1)*1000)<8000)||!h.prices.every(Number.isFinite))return;
    stats.checked++;
    const side=direction(h.prices);
    if(!side)return;
    stats.matches++;
    const req={...requestFor('1HZ100V',side,5,100),underlying_symbol:symbol};
    const quote=validateQuote(await ws.send(req),req);
    stats.quotes++;
    if(quote.eligible)offers.push({...quote,name:x.underlying_symbol_name});
   }));
  }
  const best=offers.filter(q=>Date.now()-Date.parse(q.observedAt)<10000).sort((a,b)=>b.netPct-a.netPct||a.symbol.localeCompare(b.symbol))[0];
  return {...stats,at:Date.now(),best};
 }finally{ws.close()}
}
if(import.meta.main)console.log(await scan());

export function radar(run=scan,now=Date.now){
 let latest=null,next=0,busy=false;
 const history=[];
 async function poll(){
  if(busy||now()<next)return;
  busy=true;
  try{
   const {best,...stats}=await run();
   latest=stats;
   if(best?.eligible&&best.netPct>=85&&best.netPct<=92&&Math.abs(now()-Date.parse(best.observedAt))<10000){
    history.unshift(best);
    if(history.length>12)history.pop();
    next=now()+300000;
   }else next=now()+60000;
  }catch{latest=null;next=now()+60000}
  finally{busy=false}
 }
 return {poll,status:()=>({latest,next,busy,history:[...history],time:now()})};
}
