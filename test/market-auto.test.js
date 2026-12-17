import test from "node:test";
import assert from "node:assert/strict";
import {createMarketAuto,PAIRS} from "../public/market-auto.js";
import {createScanBudget} from "../scan-budget.js";
const now=Date.UTC(2026,11,17,12);
const make=(symbol,dir="CALL")=>({symbol,interval:"1min",source:"Twelve Data",timezone:"UTC",stale:false,lastCandle:{datetime:"2026-12-17 11:59:00"},analysis:{direction:dir}});
test("six pairs can create independent paper copies for two platforms",()=>{
 const m=createMarketAuto({clock:()=>now});
 for(const s of PAIRS){const a=m.evaluate(make(s),s,"1min");assert.equal(a.orders.length,2);assert.equal(a.orders[0].symbol,s);assert.equal(a.orders[1].mode,"paper-only");}
});
test("wait, stale and repeated signals do not generate orders",()=>{
 const m=createMarketAuto({clock:()=>now});
 assert.equal(m.evaluate(make("EUR/USD","WAIT"),"EUR/USD","1min").status,"waiting");
 assert.equal(m.evaluate(make("EUR/USD"),"EUR/USD","1min").status,"duplicate");
 assert.equal(m.evaluate({...make("USD/JPY"),stale:true},"USD/JPY","1min").status,"waiting");
});
test("scan budget coalesces and limits provider requests",async()=>{
 const f=createScanBudget({clock:()=>now,perMinute:2,perDay:3});let calls=0;
 const load=async()=>++calls;
 assert.deepEqual(await Promise.all([f("a",load),f("a",load)]),[1,1]);
 assert.equal(await f("b",load),2);
 await assert.rejects(f("c",load),err=>err.status===429);
});
