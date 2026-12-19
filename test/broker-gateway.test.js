import test from "node:test";
import assert from "node:assert/strict";
import {createBrokerGateway} from "../broker-gateway.js";
import {createMemberCopy} from "../member-copy.js";
const platform="Pocket Option",symbol="EUR/USD OTC";
const config={platform,pairs:[symbol],strategies:["RSI","MACD"],stake:5,multipliers:0,takeProfit:0,stopLoss:0,balance:1000};
function fixture({timeout=false,beforeSend}={}){
 let now=Date.UTC(2026,11,18,11), calls=[], submitted,settled=false,accountOverride={};
 const gateway=createBrokerGateway({url:"https://executor.example.test/v1",token:"test-token-not-real-1234567890123456",approvedBrokers:[platform],clock:()=>now,fetchImpl:async(url,init)=>{
  calls.push({url,method:init.method});const u=new URL(url);
  if(u.pathname.includes("/accounts/")){
   if(calls.length===3)beforeSend?.();
   const id=u.pathname.split("/").at(-1);
   return {ok:true,json:async()=>({memberId:id,brokerAccountId:id,platform,mode:"real",authorized:true,balance:200,openOrders:0,...accountOverride})};
  }
  if(init.method==="POST"){submitted=JSON.parse(init.body);if(timeout)throw Error("timeout");}
  return {ok:true,json:async()=>({...submitted,brokerAccountId:submitted.memberId,mode:"real",brokerOrderId:"broker-verified-id",openedAt:submitted.issuedAt,expiresAt:submitted.issuedAt+60000,payoutPercent:92,status:settled?"win":"open",pnl:settled?4.6:null})};
 }});
 const scan=async(p,pairs)=>pairs.map(symbol=>({symbol,payout:{source:"OTCharts",platform:p,symbol,open:true,observedAt:now,percent:92},data:{symbol,platform:p,source:"OTCharts",venue:"otc",interval:"1min",timezone:"UTC",stale:false,lastCandle:{datetime:new Date(now-60000).toISOString().slice(0,19).replace("T"," ")},analysis:{votes:{RSI:1,MACD:1}}}}));
 const s=createMemberCopy({gateway,clock:()=>now,scan});
 for(const id of ["1234","5678"]){s.register(id,"unique-pass-"+id);s.activate(id,"approved");s.settings(id,config);}
 return {s,gateway,calls,advance:n=>now+=n,settle:()=>settled=true,override:o=>accountOverride=o};
}
test("no approved real executor means the real button cannot start an actual session",async()=>{
 const s=createMemberCopy();s.register("1234","unique-password");s.activate("1234","approved");
 await assert.rejects(s.startReal("1234",true,platform),{status:503});
 assert.equal(s.view("1234").execution.available,false);
 assert.equal(s.view("1234").running,false);
});
test("wrong account or demo mode fails closed; member confirmation mandatory",async()=>{
 const {s,override,calls}=fixture();
 await assert.rejects(s.startReal("1234",false),{status:400});assert.equal(calls.length,0);
 override({mode:"demo"});await assert.rejects(s.startReal("1234",true,platform),{status:503});
 override({mode:"real",brokerAccountId:"5678"});await assert.rejects(s.startReal("1234",true,platform),{status:503});
 assert.equal(calls.filter(c=>c.method==="POST").length,0);
});
test("isolated real order path sends exactly once, verifies settlement and does not alter paper history",async()=>{
 const {s,calls,advance,settle}=fixture();
 await s.startReal("1234",true,platform);await s.tick("1234");
 assert.equal(calls.filter(c=>c.method==="POST").length,1);
 assert.equal(s.view("1234").execution.realHistory[0].result,"open");
 assert.equal(s.view("1234").history.length,0);assert.equal(s.view("5678").execution.realHistory.length,0);
 await s.tick("1234");assert.equal(calls.filter(c=>c.method==="POST").length,1);
 s.stop("1234");advance(60000);settle();await s.tick("1234");
 assert.equal(s.view("1234").execution.realHistory[0].result,"win");
 assert.equal(s.view("1234").execution.realNet,4.6);assert.equal(s.view("1234").net,0);
 await s.tick("1234");assert.equal(calls.filter(c=>c.method==="POST").length,1);
});
test("uncertain delivery stops and cannot be resubmitted or restarted before reconciliation",async()=>{
 const {s,calls,advance}=fixture({timeout:true});
 await s.startReal("1234",true,platform);await s.tick("1234");
 assert.equal(s.view("1234").running,false);
 assert.equal(s.view("1234").execution.realHistory[0].result,"sending");
 await assert.rejects(s.startReal("1234",true,platform),{status:409});
 advance(10000);await s.tick("1234");
 assert.equal(calls.filter(c=>c.method==="POST").length,1);
 assert.equal(s.view("1234").execution.realHistory[0].result,"open");
});
for(const scenario of ["open order","low balance","manual stop","expired signal","authorization revoked"]){
 test("no order if account check before submission detects "+scenario,async()=>{
  const {s,calls,override,advance}=fixture({beforeSend:()=>{
   if(scenario==="open order")override({openOrders:1});
   if(scenario==="low balance")override({balance:4});
   if(scenario==="manual stop")s.stop("1234");
   if(scenario==="expired signal")advance(15000);
   if(scenario==="authorization revoked")override({authorized:false});
  }});
  await s.startReal("1234",true,platform);
  await s.tick("1234");
  assert.equal(calls.length,3);
  assert.ok(calls.every(c=>c.method==="GET"));
  assert.equal(s.view("1234").execution.realHistory.length,0);
  assert.equal(s.view("1234").running,["open order","expired signal"].includes(scenario));
 });
}
test("switching brokers requires fresh platform confirmation before any account request",async()=>{
 const {s,calls}=fixture();
 s.settings("1234",{...config,platform:"Quotex"});
 assert.equal(s.view("1234").execution.available,false);
 await assert.rejects(s.startReal("1234",true,platform),{status:409});
 await assert.rejects(s.startReal("1234",true,"Quotex"),{status:503});
 s.settings("1234",config);
 await assert.rejects(s.startReal("1234",true,"Quotex"),{status:409});
 await assert.rejects(s.startReal("1234",true),{status:409});
 assert.equal(calls.length,0);
});
