import test from "node:test";
import assert from "node:assert/strict";
import {createAutoDemoCopy} from "../auto-demo-copy.js";
const secret = "a".repeat(40), now = 1797537000000;
const event = {id:"demo-1", mode:"demo", kind:"trade.opened", confirmed:true,
  platform:"pocket-option", symbol:"EUR/USD OTC", direction:"CALL", durationSeconds:60, openedAt:now};
const make = () => createAutoDemoCopy({secret,clock:()=>now});
test("no configured source fails closed",()=> {
  const d=createAutoDemoCopy(); assert.equal(d.status().state,"source-not-configured");
  assert.equal(d.receive(event,secret).code,503);
});
test("rejects unauthenticated input",()=>assert.equal(make().receive(event,"bad").code,401));
test("automatically copies authenticated demo event with no manual button",()=>{
  const d=make(); const r=d.receive(event,secret);
  assert.equal(r.orders.length,2);
  for(const o of r.orders) {
    assert.equal(o.symbol,event.symbol); assert.equal(o.direction,event.direction);
    assert.equal(o.expiresAt,now+60000); assert.equal(o.executionMode,"paper-only");
  }
  assert.equal(d.status().simulatedCopies,2);
  assert.equal(d.status().brokerConnection,false);
  assert.equal(d.receive(event,secret).status,"duplicate");
});
test("rejects live, unconfirmed, expired, malformed or future events",()=>{
  const d=make();
  for(const patch of [{mode:"live"},{confirmed:false},{openedAt:now-5001},{openedAt:now+1},{durationSeconds:30},{direction:"WAIT"}])
    assert.equal(d.receive({...event,...patch},secret).code,400);
  assert.equal(d.status().simulatedCopies,0);
});
test("preserves platform and expiry in a Quotex test event",()=>{
  const r=make().receive({...event,platform:"quotex",direction:"PUT",durationSeconds:300},secret);
  assert.equal(r.orders[0].platform,"quotex"); assert.equal(r.orders[0].expiresAt,now+300000);
});

test("schedules an authenticated Quotex signal and copies it once at entry", async () => {
  let currentTime = now;
  const demo = createAutoDemoCopy({secret, clock: () => currentTime});
  const signal = {
    id: "pulse-1", mode: "demo", platform: "quotex",
    symbol: "AUD/USD OTC", direction: "CALL", entryAt: now + 10, expiresAt: now + 60_010
  };
  assert.equal(demo.schedule(signal, "bad").code, 401);
  assert.equal(demo.schedule({...signal, mode: "real"}, secret).code, 400);
  assert.equal(demo.schedule({...signal, expiresAt: now + 300_010}, secret).code, 400);
  assert.equal(demo.schedule(signal, secret).code, 202);
  assert.equal(demo.schedule(signal, secret).status, "duplicate");
  assert.equal(demo.status().scheduledSignals, 1);
  assert.equal(demo.status().simulatedCopies, 0);
  currentTime = signal.entryAt;
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal(demo.status().scheduledSignals, 0);
  assert.equal(demo.status().simulatedCopies, 2);
  assert.equal(demo.receive({
    ...event, id: signal.id, platform: signal.platform, openedAt: currentTime
  }, secret).status, "duplicate");
  currentTime += 1;
  assert.equal(demo.schedule(signal, secret).code, 400);
});
