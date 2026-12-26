import test from "node:test";
import assert from "node:assert/strict";
import {createBrokerGateway} from "../broker-gateway.js";

const plan={memberId:"1234",brokerAccountId:"demo123",symbol:"EUR/USD OTC",selected:["EUR/USD OTC"],direction:"CALL",entryAt:60000,durationSeconds:60,stakeCents:200,remainingLossCents:300,profitReached:false};
function fixture(quote={},receipt={}){
 let count=0;
 const reserved=new Set();
 const clock=()=>61000;
 const gateway=createBrokerGateway({clock,url:"https://test.invalid",token:"_".repeat(32),demoBrokers:["Quotex"],fetchImpl:async(url,opt)=>{
  const u=new URL(url);
  const base={memberId:"1234",brokerAccountId:"demo123",mode:"demo",platform:"Quotex"};
  const ok=data=>({ok:true,json:async()=>data});
  if(u.pathname==="/accounts/1234")return ok({...base,authorized:true,balance:20});
  if(u.pathname==="/demo/quote")return ok({...base,open:true,symbol:plan.symbol,durationSeconds:Number(u.searchParams.get("durationSeconds")),observedAt:60900,payoutPercent:90,...quote});
  assert.equal(u.pathname,"/demo/orders");assert.equal(opt.method,"POST");count++;
  const o=JSON.parse(opt.body);assert.equal(o.mode,"demo");
  return ok({...o,status:"open",brokerOrderId:"test",openedAt:61000,expiresAt:61000+o.durationSeconds*1000,payoutPercent:90,...receipt});
 }});
 const run=gateway.demoDispatcher(o=>{if(reserved.has(o.clientOrderId))return false;reserved.add(o.clientOrderId);return true;});
 return {run,count:()=>count};
}
for(const durationSeconds of [60,300])test("demo only "+durationSeconds,async()=>{
 const f=fixture();assert.equal((await f.run({...plan,durationSeconds})).status,"open");assert.equal(f.count(),1);
});
test("block foreign, missing, stale or low quotes before submission",async()=>{
 for(const quote of [{memberId:"x"},{mode:"real"},{open:false},{observedAt:50000},{payoutPercent:undefined},{payoutPercent:85},{symbol:"X"}]){
  const f=fixture(quote);await assert.rejects(f.run(plan),/quote/);assert.equal(f.count(),0);
 }
});
test("risk and time checks",async()=>{
 const f=fixture();for(const patch of [{stakeCents:400},{profitReached:true},{selected:[]},{entryAt:0},{entryAt:120000}]){
  await assert.rejects(f.run({...plan,...patch}));
 }assert.equal(f.count(),0);
});
test("unconfirmed receipt stays reserved",async()=>{
 const f=fixture({},{mode:"real"});await assert.rejects(f.run(plan),/unconfirmed/);
 await assert.rejects(f.run(plan),/duplicate/);assert.equal(f.count(),1);
});
