import test from "node:test";
import assert from "node:assert/strict";
import {createOTCFeed,parseOTCCandles} from "../otc-feed.js";
import {createMarketAuto} from "../public/market-auto.js";
import {analyze,closedCandles} from "../analysis.js";
const now=Date.UTC(2026,11,18,12),symbol="EUR/USD OTC";
function fixture(platform="Pocket Option"){
 const offset=platform==="Pocket Option"?7200:0;
 return {venue:platform==="Pocket Option"?"otc":"quotex",symbol:"EURUSD_otc",interval:"60s",open:true,candles:Array.from({length:201},(_,i)=>({time:(now-(200-i)*60000)/1000+offset,open:1.1+i*.00001,high:1.10002+i*.00001,low:1.09999+i*.00001,close:1.10001+i*.00001}))};
}
const opt=platform=>({platform,symbol,interval:"1min",now,size:200});
test("Pocket Option UTC+2 and Quotex UTC normalize separately; open candle excluded",()=>{
 for(const platform of ["Pocket Option","Quotex"]){
  const packet=parseOTCCandles(fixture(platform),opt(platform));
  assert.equal(packet.values.length,200);assert.equal(packet.values[0].datetime,"2026-12-18 11:59:00");assert.equal(packet.stale,false);
  assert.equal(packet.platform,platform);assert.equal(analyze(closedCandles(packet.values,"1min",now)).candleCount,200);
 }
});
test("Reject incorrect symbol, incorrect venue, closed assets, gaps, and insufficient price history",()=>{
 for(const patch of [{symbol:"GBPUSD_otc"},{venue:"quotex"},{open:false},{candles:fixture().candles.filter((_,i)=>i!==150)},{candles:fixture().candles.slice(0,15)}])assert.throws(()=>parseOTCCandles({...fixture(),...patch},opt("Pocket Option")));
});
test("No key means no network and no fictitious OTC feed",async()=>{
 const f=createOTCFeed({fetchImpl:()=>{throw Error("network called")}});await assert.rejects(()=>f.get("Pocket Option",symbol,"1min"),e=>e.status===503);
});
test("Read-only quote request is segregated by venue and shares test quota",async()=>{
 let calls=0;const f=createOTCFeed({keys:{"Pocket Option":"otc_live_fixture_pocket_key","Quotex":"otc_live_fixture_quotex_key"},clock:()=>now,perDay:2,fetchImpl:async(url,options)=>{
  calls++;assert.equal(url.hostname,"otcharts.com");assert.equal(url.pathname,"/v1/candles");assert.match(options.headers.Authorization,/^Bearer otc_live_/);assert.equal(url.searchParams.get("timeframe"),"1m");
  return {ok:true,json:async()=>fixture(url.searchParams.get("venue")==="otc"?"Pocket Option":"Quotex")};
 }});
 await Promise.all([f.get("Pocket Option",symbol,"1min"),f.get("Pocket Option",symbol,"1min")]);assert.equal(calls,1);
 await f.get("Quotex",symbol,"1min");assert.equal(calls,2);
 await assert.rejects(()=>f.get("Pocket Option",symbol,"5min"),e=>e.status===429);
});
test("same instrument never copies a Pocket Option OTC signal to Quotex",()=>{
 const engine=createMarketAuto({clock:()=>now});
 const data={source:"OTCharts",platform:"Pocket Option",venue:"otc",symbol,interval:"1min",timezone:"UTC",stale:false,lastCandle:{datetime:"2026-12-18 11:59:00"},analysis:{direction:"CALL"}};
 assert.equal(engine.evaluate(data,symbol,"1min",undefined,"Quotex").status,"waiting");
 assert.equal(engine.evaluate({...data,source:"Twelve Data"},symbol,"1min",undefined,"Pocket Option").status,"waiting");
 const signal=engine.evaluate(data,symbol,"1min",undefined,"Pocket Option");
 assert.equal(signal.orders.length,1);assert.equal(signal.orders[0].platform,"Pocket Option");assert.equal(signal.orders[0].mode,"paper-only");
 assert.equal(engine.evaluate(data,symbol,"1min",undefined,"Pocket Option").status,"duplicate");
 assert.equal(engine.evaluate({...data,platform:"Quotex",venue:"quotex"},symbol,"1min",undefined,"Quotex").orders[0].platform,"Quotex");
});


test("Diagnostic checks actual entitlement without exposing secret or spending a candle request",async()=>{
 const messages=[];let usageCalls=0;const f=createOTCFeed({keys:{"Pocket Option":"otc_live_fixture_pocket_key"},clock:()=>now,diagnostic:x=>messages.push(x),fetchImpl:async(url)=>{
  if(url.pathname==="/v1/usage"){usageCalls++;return {ok:true,status:200,json:async()=>({books:["otc"],requests:{remaining:198},secret:"do not log"})};}
  return {ok:false,status:502};
 }});
 for(let i=0;i<2;i++)await assert.rejects(()=>f.get("Pocket Option",symbol,"1min"),e=>e.status===502&&e.message.includes("HTTP 502"));
 assert.equal(usageCalls,1);assert.deepEqual(messages[1],{platform:"Pocket Option",usageHttpStatus:200,bookAllowed:true,remaining:198});
 assert.ok(!JSON.stringify(messages).includes("secret"));
});
