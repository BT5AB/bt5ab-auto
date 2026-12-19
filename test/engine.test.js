import test from "node:test";
import assert from "node:assert/strict";
import { analyze, closedCandles, AnalysisError } from "../analysis.js";
import { DemoCopier } from "../public/demo-copy.js";

const now = Date.UTC(2026,11,17,12);
function candle(time, close=1.1) {
  return {datetime:new Date(time).toISOString().slice(0,19).replace("T"," "),open:close,high:close,low:close,close};
}
test("closed candles are sorted, deduplicated, and invalid/incomplete bars removed",()=>{
  const a=candle(now-120000), b=candle(now-60000);
  assert.deepEqual(closedCandles([b,candle(now),a,b,{...a,high:0}], "1min",now),[a,b]);
});
test("flat market is neutral, not biased toward PUT",()=>{
  const candles=Array.from({length:70},(_,i)=>candle(now-(70-i)*60000));
  const a=analyze(candles);
  assert.equal(a.direction,"WAIT");
  assert.equal(a.score,0);
  assert.equal(a.indicators.RSI14,50);
});
test("insufficient closed bars are rejected",()=>assert.throws(()=>analyze([]),AnalysisError));
test("trending markets give opposite signals on synthetic candles",()=>{
  const values=Array.from({length:100},(_,i)=>1.1+i*i*0.000001);
  assert.equal(analyze(values.map(close=>({close}))).direction,"CALL");
  assert.equal(analyze(values.map(close=>({close:2-close}))).direction,"PUT");
});
const event = {id:"1",mode:"simulation",platform:"pocket-option",symbol:"EUR/USD",direction:"CALL",durationSeconds:60,openedAt:now};
test("leader event fans out unchanged to two members; duplicate is blocked",()=>{
  const d=new DemoCopier({clock:()=>now});
  d.start();
  const r=d.receive(event);
  assert.equal(r.status,"copied");
  assert.equal(r.orders.length,2);
  for(const o of r.orders) {
    assert.equal(o.direction,event.direction);
    assert.equal(o.symbol,event.symbol);
    assert.equal(o.expiresAt,now+60000);
    assert.equal(o.mode,"simulation");
  }
  assert.equal(d.receive(event).status,"duplicate");
  assert.equal(d.orders.length,2);
});
test("stopped copier never replays missed trades upon start",()=>{
  const d=new DemoCopier({clock:()=>now});
  assert.equal(d.receive(event).status,"stopped");
  d.start();
  assert.equal(d.receive(event).status,"duplicate");
  d.stop();
  assert.equal(d.receive({...event,id:"2"}).status,"stopped");
  assert.equal(d.orders.length,0);
});
test("second platform supports independent 5 min PUT demo",()=>{
  const d=new DemoCopier({clock:()=>now});
  d.start();
  d.receive(event);
  const q=d.receive({...event,platform:"quotex",direction:"PUT",durationSeconds:300});
  assert.equal(q.status,"copied");
  assert.equal(q.orders[0].direction,"PUT");
  assert.equal(q.orders[0].expiresAt,now+300000);
});
test("rejects live, invalid, stale and future events",()=>{
  const d=new DemoCopier({clock:()=>now});
  d.start();
  for(const patch of [{mode:"live"},{durationSeconds:10},{openedAt:now-5001},{openedAt:now+1},{platform:"unknown"},{symbol:"test"},{direction:"WAIT"},{id:""}]) {
    assert.equal(d.receive({...event,...patch}).status,"rejected");
  }
  assert.equal(d.orders.length,0);
});
test("conflicting closed bars stay excluded in either order until a clean refresh",()=>{
  const a=candle(now-120000), b=candle(now-60000);
  const revised={...b,close:1.2,high:1.2};
  for(const rows of [[b,revised,b],[revised,b,revised]]){
    assert.deepEqual(closedCandles([a,...rows],"1min",now),[a]);
  }
  assert.deepEqual(closedCandles([a,revised],"1min",now),[a,revised]);
});
