import test from "node:test";
import assert from "node:assert/strict";
import {createSequentialPaper} from "../public/sequential-paper.js";
import {createOTCFeed} from "../otc-feed.js";
const platform="Pocket Option",symbols=["EUR/USD OTC","AUD/USD OTC","GBP/USD OTC"],strategies=["RSI","MACD","EMA 20/50"];
let now=Date.UTC(2026,11,18,12);
const options={symbols,strategies,platform,interval:"1min"};
function packet(symbol,percent=92,votes={RSI:1,MACD:1,"EMA 20/50":1}){
 const datetime=new Date(now-60000).toISOString().slice(0,19).replace("T"," ");
 return {symbol,payout:{source:"OTCharts",platform,symbol,open:true,observedAt:now,percent},data:{symbol,platform,source:"OTCharts",venue:"otc",interval:"1min",timezone:"UTC",stale:false,lastCandle:{datetime},analysis:{votes}}};
}
test("one selected eligible opportunity, exact minute, no overlap, diversity on equally strong pairs, max 10",()=>{
 now=Date.UTC(2026,11,18,12);
 const s=createSequentialPaper({clock:()=>now});
 const scan=()=>s.scan(symbols.map(x=>packet(x)),options);
 const a=scan();
 assert.equal(a.order.symbol,symbols[0]);assert.equal(a.order.expiresAt-a.order.openedAt,60000);
 assert.equal(a.opened,1);assert.equal(a.order.mode,"paper-only");
 assert.equal(s.reset(),false);
 assert.equal(scan().state,"active");now+=59999;assert.equal(scan().order,null);now++;
 const b=scan();assert.notEqual(b.order.symbol,a.order.symbol);assert.equal(b.opened,2);
 for(let i=3;i<=10;i++){now+=60000;assert.equal(scan().opened,i);}
 now+=60000;assert.equal(scan().state,"complete");assert.equal(scan().order,null);
});
test("reject absent, stale, closed, low, mismatched payouts, weak/conflicting votes, unselected pairs, and wrong duration",()=>{
 const s=createSequentialPaper({clock:()=>now});
 const d=packet(symbols[0]);
 for(const bad of [{...d,payout:null},{...d,payout:{...d.payout,percent:84}},{...d,payout:{...d.payout,observedAt:now-60001}},{...d,payout:{...d.payout,open:false}},{...d,payout:{...d.payout,platform:"Quotex"}},packet(symbols[0],92,{RSI:1,MACD:-1,"EMA 20/50":0}),packet("USD/BRL OTC")]){
  assert.equal(s.scan([bad],options).order,null);
 }
 assert.equal(s.scan([d],{...options,interval:"5min"}).order,null);
 assert.equal(s.scan([d],{...options,strategies:["RSI"]}).order,null);
 assert.equal(s.scan([d],{...options,symbols:[symbols[1]]}).order,null);
});
test("documented catalogue returns only current open matching payouts; shares quota and caches",async()=>{
 let calls=0;
 const f=createOTCFeed({keys:{[platform]:"otc_live_fixture_pocket_key"},clock:()=>now,perDay:1,fetchImpl:async(url)=>{
  calls++;assert.equal(url.pathname,"/v1/symbols");assert.equal(url.searchParams.get("venue"),"otc");
  return {ok:true,json:async()=>({venue:"otc",symbols:[
   {symbol:"EURUSD_otc",payout:92,isOtc:true,open:true},
   {symbol:"AUDUSD_otc",payout:null,isOtc:true,open:true},
   {symbol:"GBPUSD_otc",payout:92,isOtc:true,open:false}
  ]})};
 }});
 const p=await f.getPayouts(platform);assert.deepEqual(Object.keys(p),["EUR/USD OTC"]);assert.equal(p["EUR/USD OTC"].percent,92);
 await f.getPayouts(platform);assert.equal(calls,1);
 await assert.rejects(f.get(platform,"EUR/USD OTC","1min"),e=>e.status===429);
});
test("continuous manual session can exceed ten simulated opportunities without overlap; another session is independent",()=>{
 now=Date.UTC(2026,11,18,12);
 const a=createSequentialPaper({clock:()=>now,limit:Infinity}),b=createSequentialPaper({clock:()=>now,limit:Infinity});
 for(let i=1;i<=11;i++){
   assert.equal(a.scan([packet(symbols[0])],options).opened,i);
   assert.equal(a.scan([packet(symbols[0])],options).state,"active");
   now+=60000;
 }
 assert.equal(a.status().complete,false);assert.equal(b.status().opened,0);
 assert.equal(b.scan([packet(symbols[1])],options).opened,1);
});
