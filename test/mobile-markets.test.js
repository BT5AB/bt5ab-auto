import test from "node:test";
import assert from "node:assert/strict";
import {createMobileMarkets} from "../mobile-markets.js";
import {createMemberCopy,mountMemberCopy} from "../member-copy.js";
const key="otc_live_testonly123456789",venue="quotex",code="EURUSD_otc";
function fixture(payout,open=true){
 const now=1800000000000, calls=[];
 const m=createMobileMarkets({key,clock:()=>now,fetchImpl:async(url,opts)=>{
   assert.equal(opts.headers.Authorization,"Bearer "+key);
   calls.push(url.pathname);
   return {ok:true,json:async()=>url.pathname.endsWith("symbols")?
    {venue,symbols:[{symbol:code,payout,open,isOtc:true}]}:
    {symbol:code,venue,interval:"60s",candles:Array.from({length:60},(_,i)=>({time:now/1000-(60-i)*60,open:1,low:1,high:2,close:2}))}};
 }});
 return {m,calls,now};
}
for(const pct of [84,85,85.01,100,101,null,"99"]){
 test("mobile payout "+JSON.stringify(pct),async()=>{
  const {m,calls}=fixture(pct);m.configure({enabled:true});
  const r=await m.request({venue,codes:[code]});
  const valid=pct===85.01||pct===100;
  assert.equal(r.results[0].eligible,valid);
  assert.equal(calls.length,valid?2:1);
  assert.ok(!JSON.stringify(r).includes(key));
 });
}
test("closed and unselected assets never return candles",async()=>{
 const {m,calls}=fixture(91,false);m.configure({enabled:true});
 const r=await m.request({venue,codes:[code,"GBPUSD_otc"]});
 assert.equal(calls.length,1);assert.ok(r.results.every(x=>!x.eligible));
 await assert.rejects(m.request({venue:"otc",codes:[code]}));
 await assert.rejects(m.request({venue,codes:[]}));
});
test("mobile control requires admin, member approval gates data, disabling stops reads",async()=>{
 const {m,calls}=fixture(91),routes={};
 const s=createMemberCopy({adminPassword:"local-test-password"});
 const admin="bt5ab_admin="+s.adminLogin("local-test-password");
 const member="bt5ab_member="+s.register("1234","test-membership");
 mountMemberCopy({get(){},post:(p,h)=>routes[p]=h},{service:s,mobile:m});
 async function post(path,cookie,body){
  const res={code:200,status(n){this.code=n;return this;},set(){},json(x){this.result=x;}};
  await routes["/api/members/mobile-"+path]({body,headers:{cookie},is:()=>true,get:()=>undefined},res);
  return res;
 }
 assert.equal((await post("admin",member,{enabled:true})).code,401);
 const r=await post("admin",admin,{enabled:true});
 assert.equal(r.result.enabled,true);assert.ok(!JSON.stringify(r.result).includes(key));
 assert.equal((await post("markets",member,{venue})).code,403);
 s.activate("1234","approved");
 assert.deepEqual((await post("markets",member,{venue})).result.codes,[code]);
 await post("admin",admin,{enabled:false});
 assert.equal((await post("markets",member,{venue})).result.enabled,false);
 assert.equal(calls.length,1);
});
test("settlement uses exact minute only",async()=>{
 const {m,now}=fixture(91);m.configure({enabled:true});
 const r=await m.request({venue,codes:[code],minute:now-60000});
 assert.equal(r.bar.time,(now-60000)/1000);
});
