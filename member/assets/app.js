// Deriv Options v1. Public quotes and practice accounts only.
const base="https://api.derivws.com/trading/v1/options";
const socketBase="wss://api.derivws.com/trading/v1/options/ws/";
function check(ok,code){if(!ok)throw Error(code);}
function number(x){return typeof x==="number"?x:typeof x==="string"&&/^\d+(\.\d+)?$/.test(x)?Number(x):NaN;}

function requestFor(symbol,side,minutes,cents){
  check(typeof symbol==="string"&&/^(R_100|1HZ100V|frx[A-Z]{6})$/.test(symbol),"unsupported asset");
  check(["CALL","PUT"].includes(side)&&[1,5].includes(minutes),"invalid contract");
  check(Number.isSafeInteger(cents)&&cents>=1&&cents<=10000,"invalid practice stake");
  return {proposal:1,amount:cents/100,basis:"stake",currency:"USD",duration:minutes,
    duration_unit:"m",contract_type:side,underlying_symbol:symbol};
}
function validateQuote(res,req,now=Date.now()){
  const p=res?.proposal;
  check(p&&Object.keys(req).every(k=>res.echo_req?.[k]===req[k]),"quote mismatch");
  const ask=number(p.ask_price),gross=number(p.payout),time=number(p.spot_time)*1000;
  check(typeof p.id==="string"&&p.id.length>0&&ask===req.amount&&gross>0&&Number.isFinite(gross),"invalid price");
  check(number(p.date_expiry)-number(p.date_start)===req.duration*60&&now-time>=-1000&&now-time<=10000&&
    Math.abs(now-number(p.date_start)*1000)<=10000,"stale quote");
  const netPct=Math.round((gross/ask-1)*10000)/100;
  return {symbol:req.underlying_symbol,minutes:req.duration,direction:req.contract_type,stake:ask,
    gross,netPct,eligible:gross>=Math.round(ask*100)*185/10000&&gross<=Math.round(ask*100)*192/10000,observedAt:new Date(time).toISOString()};
}
async function socket(url){
  const ws=new WebSocket(url);
  const pending=new Map();
  let n=0;
  function fail(){for(const fn of pending.values())fn(null);pending.clear();}
  ws.onclose=fail;
  ws.onmessage=e=>{
    try{const d=JSON.parse(e.data);pending.get(d.req_id)?.(d);}
    catch{fail();}
  };
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{ws.close();reject(Error("connection timeout"));},9000);
    ws.onopen=()=>{clearTimeout(timer);resolve();};
    ws.onerror=()=>{clearTimeout(timer);fail();reject(Error("connection error"));};
  });
  return {close:()=>ws.close(),send:body=>new Promise((resolve,reject)=>{
    const id=++n;
    const finish=d=>{
      clearTimeout(timer);pending.delete(id);
      if(!d||d.error)reject(Error("request rejected or unconfirmed"));
      else resolve(d);
    };
    const timer=setTimeout(()=>finish(null),8000);
    pending.set(id,finish);
    try{ws.send(JSON.stringify({...body,req_id:id}));}catch{finish(null);}
  })};
}

const publicSocket=()=>socket(socketBase+"public");

function direction(prices){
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
async function scan(open=publicSocket){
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

function radar(run=scan,now=Date.now){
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
const local=radar();
const el=id=>document.getElementById(id);
let audio,last,expiry;
function beep(){
 const osc=audio.createOscillator(),gain=audio.createGain();
 gain.gain.value=.07;
 osc.connect(gain).connect(audio.destination);
 osc.start();osc.stop(audio.currentTime+.25);
}
el('bell').onclick=async()=>{
 if(audio){audio.close();audio=null;el('bell').textContent='تفعيل الصوت';return}
 audio=new AudioContext();await audio.resume();beep();el('bell').textContent='إيقاف الصوت';
};
function describe(q){
 return [new Date(q.observedAt).toLocaleTimeString('ar'),q.name,q.symbol,q.direction==='CALL'?'صعود ↑':'هبوط ↓',q.netPct+'%'].join(' · ');
}
async function update(){
 try{
  const start=performance.now();
  local.poll(); const data=local.status();
  const {history,latest:s,time,next,busy}=data;
  const q=history[0],left=q?10000-(time-Date.parse(q.observedAt))-(performance.now()-start):0;
  clearTimeout(expiry);
  el('live').textContent=left>0?describe(q):busy?'جارٍ المسح…':!s?'تعذّر المسح':next-time>60000?'بانتظار الجولة التالية':'لا عرض مطابق مؤكّد';
  if(left>0){
   expiry=setTimeout(()=>el('live').textContent='انتهت حداثة العرض · راجع السجل',left);
   if(audio&&last!==q.observedAt)beep();
   last=q.observedAt;
  }
  el('stats').textContent=(s?'آخر فحص '+new Date(s.at).toLocaleTimeString('ar')+' · فُحص '+s.checked+' من '+s.open+' · تطابق الاتجاه '+s.matches+' · عروض متحققة '+s.quotes:'')+(busy?'':' · الفحص التالي بعد '+Math.max(0,Math.ceil((next-time)/1000))+' ث');
  el('past').replaceChildren(...history.map(row=>{
   const section=document.createElement('section');section.textContent=describe(row);return section;
  }));
 }catch{el('live').textContent='انقطع الاتصال، جارٍ إعادة المحاولة';el('stats').textContent=''}
 setTimeout(update,2000);
}
update();
