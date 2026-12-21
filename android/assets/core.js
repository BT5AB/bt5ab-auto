import {analyze, closedCandles} from './analysis.js';
export const choices=['RSI','MACD','EMA 20/50','Bollinger','Price Action','BT5AB القديم','الذئب المنفرد'];
export const publicUrl='wss://api.derivws.com/trading/v1/options/ws/public';
export const validSymbol=s=>/^(frx[A-Z]{6}|R_(10|25|50|75|100))$/.test(s);
export const label=s=>s.startsWith('frx')?s.slice(3,6)+'/'+s.slice(6):'Volatility '+s.slice(2);
export const money=n=>Math.round(n*100)/100;
const decimal=n=>typeof n==='number'&&Number.isFinite(n);
const positive=x=>Number.isSafeInteger(x)&&x>0;
const check=(ok,message)=>{if(!ok)throw Error(message)};
export function accountList(data){
 return data.filter(a=>a.status==='active'&&a.currency==='USD'&&['demo','real'].includes(a.account_type)
   &&/^[A-Za-z0-9_-]{2,64}$/.test(a.account_id)&&decimal(a.balance));
}
export function checkUrl(input,mode){
 const u=new URL(input);
 check(['demo','real'].includes(mode)&&u.origin==='wss://api.derivws.com'&&!u.username&&!u.password&&
   u.pathname==='/trading/v1/options/ws/'+mode&&u.searchParams.get('otp')&&!u.hash,'نوع الاتصال لا يطابق الحساب');
 return u.href;
}
export function openSocket(url,onClose=()=>{}){
 return new Promise((resolve,reject)=>{
  const ws=new WebSocket(url),waiting=new Map();
  let seq=0, live=false;
  const timer=setTimeout(()=>{reject(Error('انتهت مهلة الاتصال'));ws.close()},12000);
  ws.onopen=()=>{
   clearTimeout(timer);live=true;
   resolve({close:()=>{live=false;ws.close()},request:(body)=>new Promise((yes,no)=>{
    check(ws.readyState===1,'انقطع اتصال المنصة');
    const req_id=++seq;
    const timeout=setTimeout(()=>{waiting.delete(req_id);no(Error('تأخر رد المنصة'))},8000);
    waiting.set(req_id,{yes,no,timeout});
    ws.send(JSON.stringify({...body,req_id}));
   })});
  };
  ws.onerror=()=>reject(Error('تعذر الاتصال بالمنصة'));
  ws.onclose=()=>{
    clearTimeout(timer);
    for(const {no,timeout} of waiting.values()){clearTimeout(timeout);no(Error('انقطع الاتصال'))}
    waiting.clear();reject(Error('انقطع الاتصال'));if(live)onClose();
  };
  ws.onmessage=e=>{
    let msg;
    try{msg=JSON.parse(e.data)}catch{return}
    const p=waiting.get(msg.req_id);if(!p)return;
    clearTimeout(p.timeout);waiting.delete(msg.req_id);
    if(msg.error){
     const code=String(msg.error.code||'').replace(/[^a-zA-Z0-9_]/g,'').slice(0,50);
     p.no(Object.assign(Error('رفضت المنصة الطلب '+code),{brokerCode:code}));
    }else p.yes(msg);
  };
 });
}
export async function catalog(request){
 const {active_symbols}=await request({active_symbols:'brief'});
 return active_symbols.filter(a=>validSymbol(a.underlying_symbol)&&(!a.underlying_symbol.startsWith('frx')||a.market==='forex')).map(a=>({
  code:a.underlying_symbol,open:a.exchange_is_open===1&&a.is_trading_suspended===0
 }));
}
export async function history(request,code){
 check(validSymbol(code),'رمز غير مدعوم');
 const response=await request({ticks_history:code,adjust_start_time:1,count:151,end:'latest',granularity:60,style:'candles'});
 check(response.echo_req?.ticks_history===code&&Array.isArray(response.candles),'تعذرت مطابقة بيانات الشموع');
 return response.candles;
}
export function signal(rows,now,strategies){
 const candles=closedCandles(rows.filter(c=>positive(c.epoch)&&c.epoch%60===0).map(c=>({...c,datetime:new Date(c.epoch*1000).toISOString().slice(0,19).replace('T',' ')})),'1min',now).slice(-120);
 if (candles.length!==120||candles.some((c,i)=>i&&c.epoch!==candles[i-1].epoch+60))return null;
 const end=(candles[119].epoch+60)*1000;
 if(now<end||now-end>15000)return null;
 const {votes}=analyze(candles);
 const required=Math.ceil(strategies.length*2/3);
 const count=d=>strategies.filter(s=>votes[s]===d).length;
 const side=count(1)>=required?'CALL':count(-1)>=required?'PUT':null;
 return side?{side,end}:null;
}
export function validateConfig(c){
 check(Array.isArray(c.pairs)&&c.pairs.length>0&&c.pairs.every(validSymbol)&&new Set(c.pairs).size===c.pairs.length,'اختاري أصلاً واحداً على الأقل');
 check(Array.isArray(c.strategies)&&c.strategies.length>=2&&c.strategies.every(s=>choices.includes(s))&&new Set(c.strategies).size===c.strategies.length,'اختاري مؤشرين مختلفين على الأقل');
 check(decimal(c.stake)&&c.stake>=0.35&&c.stake<=10000&&money(c.stake)===c.stake,'تحققي من مبلغ العقد');
 check(Number.isInteger(c.max)&&c.max>=1&&c.max<=20&&decimal(c.loss)&&c.loss>=c.stake&&c.loss<=100000&&decimal(c.target)&&c.target>=0,'راجعي حدود الجلسة');
 check(decimal(c.payout)&&c.payout>=0&&c.payout<=100&&['solo','lead','follow'].includes(c.role),'تحققي من إعدادات الحساب');
 return c;
}
export async function balance(request,account){
 const {balance:b}=await request({balance:1});
 check(b?.currency==='USD'&&b.loginid===account.account_id&&decimal(b.balance)&&b.balance>=0,'تختلف هوية الرصيد عن الحساب المختار');
 return b.balance;
}
export async function positions(request){
 const {portfolio}=await request({portfolio:1});
 check(Array.isArray(portfolio?.contracts),'تعذر التحقق من العقود المفتوحة');
 return portfolio.contracts.length;
}
export async function quote(request,symbol,side,stake,now){
 check(validSymbol(symbol)&&['CALL','PUT'].includes(side),'تحققي من الإشارة');
 const args={proposal:1,amount:stake,basis:'stake',contract_type:side,currency:'USD',duration:60,duration_unit:'s',underlying_symbol:symbol};
 const {proposal:p,echo_req}=await request(args);
 check(Object.keys(args).every(k=>args[k]===echo_req?.[k])&&p&&typeof p.id==='string'&&p.id.length>0&&decimal(p.ask_price)&&
   p.ask_price===stake&&decimal(p.payout)&&p.date_expiry-p.date_start===60&&positive(p.spot_time)&&positive(p.date_start)&&
   Math.abs(now()-p.spot_time*1000)<=6000&&Math.abs(now()-p.date_start*1000)<=4500,'تعذر تأكيد سعر حديث لعقد دقيقة');
 return {id:p.id,percent:money((p.payout/stake-1)*100),at:p.date_start*1000};
}
export async function settle(request,t){
 check(positive(t.contract),'راجعي سجل المنصة لتحديد رقم العقد');
 const {proposal_open_contract:a}=await request({proposal_open_contract:1,contract_id:t.contract});
 check(a?.contract_id===t.contract&&a.underlying_symbol===t.symbol&&a.contract_type===t.side&&a.currency==='USD'&&
  Number(a.buy_price)===t.stake&&a.date_expiry-a.date_start===60&&Math.abs(a.date_start*1000-t.issued)<15000,'تفاصيل العقد لا تطابق الطلب');
 if(!a.is_sold)return null;
 check(a.is_sold===1&&['won','lost','sold','cancelled'].includes(a.status)&&a.profit!=null&&String(a.profit).trim()!==''&&
  Number.isFinite(Number(a.profit))&&Number(a.profit)>=-t.stake,'تعذرت مطابقة نتيجة العقد');
 return {result:a.status,profit:money(Number(a.profit))};
}
export function runSession({request,account,store,now,team,notify}){
 let running=false, busy=false, net=0, count=0, offset=0, settings, last=0, run=0, startTime;
 const mode=account.account_type;
 const report=(message,extra={})=>notify({running,message,net,count,...extra});
 const stop=reason=>{running=false;run++;report(reason||'توقفت الأوامر الجديدة')};
 const start=(config,confirmed)=>{
  check(!busy&&!running&&!store.pending()&&['demo','real'].includes(mode),'راجعي حالة الحساب والعقد السابق');
  check(confirmed===account.account_id,'التشغيل يتطلب موافقة على الحساب المختار');
  settings=validateConfig(config);running=true;run++;net=count=offset=last=0;startTime=now();
  report('بانتظار توافق الإشارات');
 };
 const tick=async()=>{
  if(busy)return;
  const attempt=run;
  const active=()=>running&&attempt===run;
  busy=true;
  try{
   const t=store.pending();
   if(t){
    if(!t.contract){stop('لم يصل تأكيد الشراء. راجعي سجل المنصة قبل أي طلب آخر');return}
    if(now()<t.issued+60000)return;
    const result=await settle(request,t);
    if(!result){if(now()>t.issued+120000)stop('تأخرت التسوية. راجعي المنصة');return}
    store.finish({...t,...result});net=money(net+result.profit);
    if(running&&(count>=settings.max||net-settings.stake < -settings.loss||(settings.target&&net>=settings.target)))stop('انتهت الجلسة عند الحد المحدد');
    report('تمت تسوية العقد '+t.contract,{balance:await balance(request,account)});return;
   }
   if(!active())return;
   const c=settings;
   if(now()-startTime>3600000){stop('انتهت ساعة التشغيل. راجعي الجلسة');return}
   const minute=Math.floor(now()/60000)*60000;
   let signalData;
   if(c.role==='follow'){
     const {event:e}=await team('/next');
     if(!active()||!e||e.mode!==mode||e.issued<=startTime||e.until<=now()||e.issued>now()+1000||e.until-e.issued!==10000||
       !c.pairs.includes(e.symbol)||!['CALL','PUT'].includes(e.side)||e.id===store.last())return;
     store.mark(e.id);signalData=e;
   }else{
     if(last===minute||now()-minute>14000)return;
     last=minute;
     const book=await catalog(request);
     if(!active())return;
     const open=c.pairs.filter(s=>book.some(p=>p.code===s&&p.open));
     if(!open.length){report('الأصول المختارة مغلقة حالياً');return}
     for(let i=0;i<Math.min(open.length,4);i++){
       const symbol=open[offset++%open.length];
       const candles=await history(request,symbol);
       if(!active())return;
       const s=signal(candles,now(),c.strategies);
       report('فحص '+label(symbol),{candles,symbol});
       if(!s)continue;
       signalData={side:s.side,symbol,until:s.end+15000};break;
     }
     if(!signalData){report('لم تتوافق المؤشرات على شمعة حديثة');return}
   }
   const {symbol,side,until}=signalData;
   if(now()>=until)return;
   const [available,openCount]=await Promise.all([balance(request,account),positions(request)]);
   if(!active())return;
   if(openCount){stop('يوجد عقد مفتوح في الحساب');return}
   if(available<c.stake||count>=c.max||net-c.stake < -c.loss){stop('المبلغ يتجاوز حد الجلسة أو الرصيد');return}
   let q;
   try{q=await quote(request,symbol,side,c.stake,now)}
   catch(e){if(e.brokerCode==='ContractBuyValidationError'||e.brokerCode==='MarketIsClosed'){report(label(symbol)+' غير متاح لعقد دقيقة الآن');return}throw e}
   if(q.percent<c.payout){report('العائد المتاح '+q.percent+'% أقل من الحد');return}
   if(c.role==='follow'){
    const {event}=await team('/next');
    if(event?.id!==signalData.id)return;
   }
   if(!active()||now()>=until||Math.abs(now()-q.at)>4500)return;
   const order={symbol,side,issued:now(),stake:c.stake,mode,percent:q.percent};
   store.write(order); // Never retry an ambiguous purchase. Persist before send.
   const {buy}=await request({buy:q.id,price:c.stake});
   check(positive(buy?.contract_id)&&positive(buy.transaction_id)&&buy.buy_price===c.stake&&decimal(buy.balance_after)&&
     Math.abs(buy.start_time*1000-order.issued)<15000,'لم تصل تفاصيل الشراء كاملة. راجعي المنصة');
   order.contract=buy.contract_id;order.transaction=buy.transaction_id;store.write(order);count++;
   report('أكدت المنصة فتح العقد '+order.contract,{balance:buy.balance_after});
   if(active()&&c.role==='lead')await team('/publish',{symbol,side,issued:order.issued,mode});
  }catch(e){stop(store.pending()&&!store.pending().contract?'طلب غير محسوم. لا إعادة تلقائية للشراء':e.message||'تعذر تأكيد الاتصال')}
  finally{busy=false}
 };
 return {start,stop,tick,get running(){return running},get busy(){return busy}};
}

// Quotes are always obtained again immediately before a buy. A market being
// open alone does not imply that it lists 60-second rise/fall contracts.
export function supportsMinute(contracts){
 const seconds=d=>{
  const parts=/^(\d+)([smhd])$/.exec(d);
  return parts?Number(parts[1])*({s:1,m:60,h:3600,d:86400})[parts[2]]:NaN;
 };
 return ['CALL','PUT'].every(side=>contracts.some(c=>c.contract_type===side&&
   c.expiry_type==='intraday'&&seconds(c.min_contract_duration)<=60&&seconds(c.max_contract_duration)>=60));
}
export async function eligible(request,pairs,checkActive,progress){
 const listed=await catalog(request),valid=[];
 for(const [i,code] of pairs.entries()){
   if(!checkActive())throw Error('توقف فحص العقود');
   if(!listed.some(row=>row.code===code&&row.open))continue;
   progress(i+1,pairs.length);
   const r=await request({contracts_for:code});
   check(r.echo_req?.contracts_for===code&&Array.isArray(r.contracts_for?.available),'تعذر التحقق من مدة العقد');
   if(supportsMinute(r.contracts_for.available))valid.push(code);
   if(i+1<pairs.length)await new Promise(r=>setTimeout(r,200));
 }
 return valid;
}
