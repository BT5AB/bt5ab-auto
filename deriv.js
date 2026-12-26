// Deriv Options v1. Public quotes and practice accounts only.
const base="https://api.derivws.com/trading/v1/options";
const socketBase="wss://api.derivws.com/trading/v1/options/ws/";
function check(ok,code){if(!ok)throw Error(code);}
function number(x){return typeof x==="number"?x:typeof x==="string"&&/^\d+(\.\d+)?$/.test(x)?Number(x):NaN;}

export function requestFor(symbol,side,minutes,cents){
  check(typeof symbol==="string"&&/^(R_100|1HZ100V|frx[A-Z]{6})$/.test(symbol),"unsupported asset");
  check(["CALL","PUT"].includes(side)&&[1,5].includes(minutes),"invalid contract");
  check(Number.isSafeInteger(cents)&&cents>=1&&cents<=10000,"invalid practice stake");
  return {proposal:1,amount:cents/100,basis:"stake",currency:"USD",duration:minutes,
    duration_unit:"m",contract_type:side,underlying_symbol:symbol};
}
export function validateQuote(res,req,now=Date.now()){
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

export const publicSocket=()=>socket(socketBase+"public");
export async function publicMarket(){
  const ws=await socket(socketBase+"public");
  try{
    const {active_symbols:list}=await ws.send({active_symbols:"brief"});
    check(Array.isArray(list)&&list.length,"market unavailable");
    const open=list.filter(a=>a.exchange_is_open===1&&a.is_trading_suspended===0);
    const forex=open.filter(a=>a.market==="forex");
    const symbols=["frxEURUSD","R_100"].filter(s=>open.some(a=>a.underlying_symbol===s));
    const offers=await Promise.allSettled(symbols.flatMap(s=>[1,5].map(async m=>{
      const req=requestFor(s,"CALL",m,100);
      return validateQuote(await ws.send(req),req);
    })));
    return {at:Date.now(),openForex:forex.length,quotes:offers.filter(r=>r.status==="fulfilled").map(r=>r.value)};
  }finally{ws.close();}
}

export function demoURL(raw){
  const url=new URL(raw);
  check(url.origin==="wss://api.derivws.com"&&url.pathname==="/trading/v1/options/ws/demo"&&
    !url.username&&!url.password&&!url.hash&&url.searchParams.get("otp"),"not a demo session");
  return url.href;
}
export async function practice({token,appId,accountId,request,confirm=false,rest=fetch,connect=socket,reserve,signalAfter}){
  check(token&&appId&&accountId&&/^[a-zA-Z0-9_-]+$/.test(accountId),"missing demo credentials");
  async function api(path,method="GET"){
    const res=await rest(base+path,{method,redirect:"error",signal:AbortSignal.timeout(9000),
      headers:{"Deriv-App-ID":appId,Authorization:"Bearer "+token}});
    check(res.ok,"account authorization failed");
    return (await res.json()).data;
  }
  const accounts=await api("/accounts");
  const a=accounts.find(x=>x.account_id===accountId);
  check(a?.account_type==="demo"&&a.status==="active"&&a.currency==="USD","active USD demo account required");
  const automatic=signalAfter!==undefined;
  const req=automatic?signalOrder(request,signalAfter):requestFor(request.underlying_symbol,request.contract_type,request.duration,Math.round(request.amount*100));
  check(number(a.balance)>=req.amount,"insufficient demo balance");
  const session=await api("/accounts/"+accountId+"/otp","POST");
  const ws=await connect(demoURL(session.url));
  try{
    if(automatic){
      const {portfolio}=await ws.send({portfolio:1});
      check(Array.isArray(portfolio?.contracts)&&portfolio.contracts.length===0,"portfolio");
      signalOrder(request,signalAfter);
    }
    const proposal=await ws.send(req);
    const quote=validateQuote(proposal,req);
    if(!confirm)return {mode:"demo",quote,submitted:false};
    check(confirm===true&&quote.eligible,"payout outside 85-92");
    check(typeof reserve==="function"&&await reserve()===true,"previous attempt pending");
    validateQuote(proposal,req);
    if(automatic)signalOrder(request,signalAfter);
    const result=await ws.send({buy:proposal.proposal.id,price:req.amount});
    const b=result.buy;
    check(result.echo_req?.buy===proposal.proposal.id&&b?.contract_id&&b.transaction_id&&
      number(b.buy_price)===req.amount&&number(b.payout)===quote.gross,"unconfirmed; check broker history");
    return {mode:"demo",submitted:true,contractId:b.contract_id,quote};
  }finally{ws.close();}
}
if(typeof process!=="undefined"&&import.meta.main){
  try{
    const env=process.env;
    if(process.argv.length===2)console.log(JSON.stringify(await publicMarket(),null,2));
    else{
      const [action,symbol,side,duration,cents]=process.argv.slice(2);
      check(["check","demo-once"].includes(action),"unknown action");
      const request=requestFor(symbol,side,Number(duration),Number(cents));
      const fs=await import("node:fs");
      const result=await practice({token:env.DERIV_DEMO_TOKEN,appId:env.DERIV_APP_ID,accountId:env.DERIV_DEMO_ACCOUNT,
        request,confirm:action==="demo-once",reserve:()=>{
          const path=env.DERIV_ATTEMPT_FILE;
          check(path?.startsWith("/"),"absolute persistent attempt file required");
          fs.writeFileSync(path,JSON.stringify({request,at:Date.now()}),{flag:"wx",mode:0o600,flush:true});
          return true;
        }});
      console.log(result);
    }
  }catch{console.error("Could not verify the request. Check account, market and contract history before any further action.");process.exitCode=1;}
}

export function signalOrder(q,after,now=Date.now()){
  const at=Date.parse(q?.observedAt);
  check(Number.isFinite(after)&&at>after&&now>=at&&now-at<10000,"expired");
  check(q.eligible===true&&q.minutes===5&&q.stake===1&&q.gross>=1.85&&q.gross<=1.92&&
    typeof q.symbol==="string"&&/^[A-Za-z0-9_.-]{1,48}$/.test(q.symbol)&&!/otc/i.test(q.symbol),"invalid signal");
  return {...requestFor("1HZ100V",q.direction,5,100),underlying_symbol:q.symbol};
}
