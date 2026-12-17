import test from "node:test";
import assert from "node:assert/strict";
import {chartModel} from "../public/chart-sync.js";
test("selected pair and duration update reference chart with no studies",()=>{
 const m=chartModel("Pocket Option","GBP/JPY","1min");
 const q=new URL(m.chartUrl).searchParams;
 assert.equal(q.get("symbol"),"FX:GBPJPY");assert.equal(q.get("interval"),"1");assert.equal(q.get("studies"),"[]");
 assert.match(m.brokerUrl,/pocketoption\.com/);
});
test("Quotex selection opens its official demo, not Pocket Option",()=>{
 const m=chartModel("Quotex","AUD/USD","5min");
 assert.match(m.brokerUrl,/quotex\.com/);assert.equal(new URL(m.chartUrl).searchParams.get("interval"),"5");
});
test("OTC never loads a mismatched generic Forex chart",()=>{
 const m=chartModel("Pocket Option","EUR/USD OTC","1min");
 assert.equal(m.chartUrl,null);
});
