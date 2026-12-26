import test from "node:test";
import assert from "node:assert/strict";
import {monitor} from "../signal-monitor.js";
test("read-only report expires signals and discloses no order data",async()=>{
 let now=0;
 const service=monitor(async()=>[{posted:0,entryAt:20000,symbol:"test"}],()=>now);
 assert.equal(service.report().sources[0].status,"starting");
 await service.poll(60);
 assert.equal(service.report().sources[0].upcoming,true);
 assert.equal(JSON.stringify(service.report()).includes("test"),false);
 now=20000;
 assert.equal(service.report().sources[0].upcoming,false);
 now=46000;
 assert.equal(service.report().sources[0].status,"stale");
 assert.equal(service.report().executionEnabled,false);
});
test("failed or empty source is never shown as connected",async()=>{
 const service=monitor(async seconds=>{if(seconds===60)throw Error();return [];});
 await Promise.all([service.poll(60),service.poll(300)]);
 assert.ok(service.report().sources.every(s=>s.status==="unavailable"&&!s.upcoming));
});
