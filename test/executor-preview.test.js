import test from "node:test";
import assert from "node:assert/strict";
import {createMarketAuto} from "../public/market-auto.js";
import {previewAutobotSignal} from "../public/executor-preview.js";

const now=Date.UTC(2026,11,18,12);
const packet={symbol:"EUR/USD OTC",source:"OTCharts",venue:"otc",platform:"Pocket Option",interval:"1min",timezone:"UTC",stale:false,lastCandle:{datetime:"2026-12-18 11:59:00"},analysis:{direction:"CALL"}};

test("valid Pocket OTC analysis prepares the documented symbol/action/expiry without transmitting or exposing a key",()=>{
  const engine=createMarketAuto({clock:()=>now});
  const result=engine.evaluate(packet,packet.symbol,"1min",undefined,"Pocket Option");
  assert.equal(result.status,"paper-copy");
  assert.deepEqual(result.orders[0].executionPreview,{provider:"AutobotSignal",state:"preview-only",sent:false,payload:{symbol:"EURUSD_otc",action:"buy",expiry:"1m"}});
  assert.equal(engine.evaluate(packet,packet.symbol,"1min",undefined,"Pocket Option").status,"duplicate");
});
test("PUT and 5m preview are normalized correctly",()=>{
  const result=createMarketAuto({clock:()=>now}).evaluate({...packet,interval:"5min",lastCandle:{datetime:"2026-12-18 11:55:00"},analysis:{direction:"PUT"}},packet.symbol,"5min",undefined,"Pocket Option");
  assert.deepEqual(result.orders[0].executionPreview.payload,{symbol:"EURUSD_otc",action:"sell",expiry:"5m"});
});
test("stale, wrong venue, wrong platform, and WAIT cannot produce a preview",()=>{
  for(const override of [{stale:true},{venue:"quotex"},{source:"Yahoo Finance"},{platform:"Quotex"},{analysis:{direction:"WAIT"}},{lastCandle:{datetime:"2026-12-18 11:55:00"}}]){
    assert.equal(createMarketAuto({clock:()=>now}).evaluate({...packet,...override},packet.symbol,"1min",undefined,"Pocket Option").status,"waiting");
  }
});
test("the formatter rejects real orders, unsupported pairs, incorrect interval and mismatched source",()=>{
  const order={mode:"paper-only",platform:"Pocket Option",symbol:packet.symbol,direction:"CALL",durationSeconds:60};
  for(const override of [{mode:"real"},{platform:"Quotex"},{symbol:"EUR/USD"},{direction:"WAIT"},{durationSeconds:30}]) assert.equal(previewAutobotSignal({...order,...override},packet),null);
  assert.equal(previewAutobotSignal(order,{...packet,symbol:"GBP/USD OTC"}),null);
});
