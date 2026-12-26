// Read-only quotes for the Android simulator. Broker credentials and orders
// are never accepted. A temporary provider key lives only in this process.
import {createScanBudget} from "./scan-budget.js";
const fail=(status=503)=>Object.assign(Error("البيانات غير متاحة حالياً. راجع الإدارة."),{status});
const venueOK=v=>v==="quotex"||v==="quotex_live";
const codeOK=x=>typeof x==="string"&&/^[A-Za-z0-9_.#/+:-]{1,100}$/.test(x);
export function createMobileMarkets({key="",clock=Date.now,fetchImpl=fetch,perDay=5}={}){
 let active=null;
 const budget=createScanBudget({clock,perMinute:8,perDay});
 let generation=0;
 const status=()=>({enabled:!!active,configured:!!key,perDay});
 function configure({enabled,token=""}){
   if(typeof enabled!=="boolean"||typeof token!=="string")throw fail(400);
   const next=token.trim()||key;
   if(enabled&&!/^otc_live_[a-zA-Z0-9_-]{12,256}$/.test(next))throw fail(400);
   active=enabled?{key:next,id:++generation}:null;
   return status();
 }
 async function read(session,path,params){
   if(!session||session!==active)throw fail();
   const url=new URL("https://otcharts.com/v1/"+path);
   url.search=new URLSearchParams(params);
   const result=await budget(session.id+":"+url.href,async()=>{
     const response=await fetchImpl(url,{headers:{Authorization:"Bearer "+session.key},redirect:"error",signal:AbortSignal.timeout(8500)});
     if(!response.ok)throw fail();
     return {data:await response.json(),observedAt:clock()};
   });
   if(active!==session)throw fail();
   return result;
 }
 async function catalog(session,venue){
   if(!venueOK(venue))throw fail(400);
   const {data,observedAt}=await read(session,"symbols",{venue});
   if(data?.venue!==venue||!Array.isArray(data.symbols))throw fail();
   const rows=new Map();
   for(const row of data.symbols){
     if(!codeOK(row?.symbol))continue;
     rows.set(row.symbol,rows.has(row.symbol)?null:row);
   }
   return {rows,observedAt};
 }
 async function candles(session,venue,code){
   const {data}=await read(session,"candles",{venue,symbol:code,tf:60,limit:121});
   if(data?.symbol!==code||data.interval!=="60s"||(data.venue!==undefined&&data.venue!==venue)||!Array.isArray(data.candles))throw fail();
   const bars=new Map(),now=clock();
   for(const c of data.candles){
     if(!Number.isSafeInteger(c?.time)||c.time<=0||c.time%60||c.time*1000+60000>now||c.closed===false)continue;
     const {open,high,low,close}=c;
     if(![open,high,low,close].every(n=>Number.isFinite(n)&&n>0)||high<Math.max(open,close)||low>Math.min(open,close)||bars.has(c.time))throw fail();
     bars.set(c.time,{time:c.time,open,high,low,close});
   }
   const values=[...bars.values()].sort((a,b)=>a.time-b.time).slice(-120);
   return {bars:values,open:data.open!==false};
 }
 async function request({venue,codes,minute}){
   const session=active;
   if(!venueOK(venue))throw fail(400);
   if(!session)return {enabled:false};
   if(codes!==undefined&&(!Array.isArray(codes)||!codes.length||codes.length>3||!codes.every(codeOK)||new Set(codes).size!==codes.length))throw fail(400);
   if(minute!==undefined){
     if(codes?.length!==1||!Number.isSafeInteger(minute)||minute%60000||minute+60000>clock())throw fail(400);
     const {bars}=await candles(session,venue,codes[0]);
     if(session!==active)throw fail();
     return {enabled:true,venue,code:codes[0],bar:bars.find(b=>b.time*1000===minute)??null};
   }
   const {rows,observedAt}=await catalog(session,venue);
   if(!codes)return {enabled:true,venue,codes:[...rows.keys()].filter(c=>rows.get(c)).sort()};
   const results=await Promise.all(codes.map(async code=>{
     const q=rows.get(code),pct=q?.payout;
     const closed={code,eligible:false};
     if(q?.open!==true||q.isOtc!==(venue==="quotex")||!Number.isFinite(pct)||pct<0||pct>100)return closed;
     if(pct<=85)return {...closed,pct};
     try{
       const {bars,open}=await candles(session,venue,code);
       const now=clock(),age=now-bars.at(-1)?.time*1000-60000;
       if(!open||bars.length<60||bars.some((b,i)=>i&&b.time-bars[i-1].time!==60)||!(age>=0&&age<60000)||now<observedAt||now-observedAt>=60000)return closed;
       return {code,eligible:true,pct,observedAt,bars};
     }catch{return closed;}
   }));
   if(session!==active)throw fail();
   return {enabled:true,venue,results};
 }
 return {status,configure,request};
}
