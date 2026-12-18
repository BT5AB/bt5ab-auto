import test from "node:test";
import assert from "node:assert/strict";
import {createMarketFeed,parseYahoo} from "../market-feed.js";
import {createMarketAuto} from "../public/market-auto.js";
const now=Date.UTC(2026,11,18,11);
const data={chart:{result:[{meta:{symbol:"EURUSD=X"},timestamp:Array.from({length:200},(_,i)=>(now-(200-i)*60000)/1000),indicators:{quote:[{open:Array(200).fill(1.1),close:Array(200).fill(1.11),high:Array(200).fill(1.12),low:Array(200).fill(1.09)}]}}]}};
test("fallback returns verified closed Yahoo Forex candles when Twelve Data unavailable",async()=>{
 const urls=[];const get=createMarketFeed({apiKey:"test",clock:()=>now,fetchImpl:async url=>{urls.push(url.hostname);return url.hostname==="api.twelvedata.com"?{ok:false,status:429}:{ok:true,json:async()=>data};}});
 const packet=await get("EUR/USD","1min",200);
 assert.deepEqual(urls,["api.twelvedata.com","query1.finance.yahoo.com"]);
 assert.equal(packet.source,"Yahoo Finance");assert.equal(packet.stale,false);assert.equal(packet.values.length,200);
});
test("OTC is rejected before any network request",async()=>{
 const get=createMarketFeed({fetchImpl:()=>{throw Error("unexpected request")}});await assert.rejects(()=>get("EUR/USD OTC","1min"),e=>e.status===400);
});
test("wrong symbol and missing candles cannot create a signal",()=>{
 assert.throws(()=>parseYahoo(data,"GBP/USD"));
 const auto=createMarketAuto({clock:()=>now});
 const signal={source:"Yahoo Finance",symbol:"EUR/USD",interval:"1min",timezone:"UTC",stale:false,lastCandle:{datetime:"2026-12-18 10:59:00"},analysis:{direction:"CALL"}};
 assert.equal(auto.evaluate(signal,"EUR/USD","1min").status,"paper-copy");
 assert.equal(auto.evaluate({...signal,source:"unknown"},"EUR/USD","1min").status,"waiting");
});
