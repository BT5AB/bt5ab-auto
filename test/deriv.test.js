import test from "node:test";
import assert from "node:assert/strict";
import {requestFor,validateQuote,demoURL,practice} from "../deriv.js";
const request=requestFor("R_100","PUT",5,100);
function response(gross){
 const time=Math.floor(Date.now()/1000);
 return {echo_req:request,proposal:{id:"abc",date_start:time,date_expiry:time+300,spot_time:time,ask_price:1,payout:gross}};
}
test("do not substitute OTC, invalid sides or timeframes",()=>{
 for(const symbol of ["EUR/USD OTC","EURUSD_otc","R_100;"])assert.throws(()=>requestFor(symbol,"PUT",1,100));
 assert.throws(()=>requestFor("R_100","BUY",5,100));
 assert.throws(()=>requestFor("R_100","PUT",3,100));
});
test("return, expiry, ambiguity and exact cutoff",()=>{
 for(const [gross,ok] of [[1.849999,false],[1.85,true],[1.92,true],[1.920001,false]])assert.equal(validateQuote(response(gross),request).eligible,ok);
 assert.equal(validateQuote(response(1.89),request).netPct,89);
 assert.throws(()=>validateQuote(response(1.89),request,Date.now()+30000));
 assert.throws(()=>validateQuote(response(1.89),{...request,duration:1}));
});
test("reject real or untrusted sessions",()=>{
 for(const url of ["wss://api.derivws.com/trading/v1/options/ws/real?otp=x","wss://example.org/trading/v1/options/ws/demo?otp=x"])assert.throws(()=>demoURL(url));
});
test("demo only, requires explicit opt-in, high payout and durable reservation",async()=>{
 let mode="real",gross=1.84,buys=0;
 const config={token:"test",appId:"test",accountId:"demo",request,
  rest:async url=>({ok:true,json:async()=>({data:url.endsWith("/otp")?{url:"wss://api.derivws.com/trading/v1/options/ws/demo?otp=test"}:
   [{account_type:mode,status:"active",balance:10,currency:"USD",account_id:"demo"}]})}),
  connect:async()=>({close(){},send:async body=>{
   if(body.proposal)return response(gross);
   buys++;return {echo_req:body,buy:{transaction_id:5,contract_id:8,buy_price:1,payout:gross}};
  }})};
 await assert.rejects(practice(config),/demo/);
 mode="demo";
 assert.equal((await practice(config)).submitted,false);
 config.confirm=true;
 await assert.rejects(practice(config),/85/);
 gross=1.93;await assert.rejects(practice(config),/85/);
 gross=1.89;
 await assert.rejects(practice(config),/pending/);
 assert.equal(buys,0);
 assert.equal((await practice({...config,reserve:()=>true})).contractId,8);
 assert.equal(buys,1);
});
test("radar uses exact fresh demo contract and refuses open positions, stale signals or repricing",async()=>{
 const start=Date.now()-3000;
 let orders=0,contracts=[{}],price=1.89;
 const signal={symbol:"JD10",direction:"PUT",minutes:5,stake:1,gross:1.92,eligible:true,observedAt:new Date(start+1000).toISOString()};
 const opts={signalAfter:start,request:signal,token:'fake',appId:'fake',accountId:'demo',confirm:true,reserve:()=>true,
 rest:async url=>({ok:true,json:async()=>({data:url.endsWith('/otp')?{url:'wss://api.derivws.com/trading/v1/options/ws/demo?otp=test'}:
 [{account_type:'demo',status:'active',balance:10,currency:'USD',account_id:'demo'}]})}),
 connect:async()=>({close(){},send:async body=>{
 if(body.portfolio)return {portfolio:{contracts}};
 if(body.proposal){
 assert.equal(body.underlying_symbol,'JD10');assert.equal(body.contract_type,'PUT');
 return {...response(price),echo_req:body};
 }
 orders++;return {echo_req:body,buy:{buy_price:1,payout:price,contract_id:12,transaction_id:5}};
 }})};
 await assert.rejects(practice(opts),/portfolio/);
 contracts=[];
 await assert.rejects(practice({...opts,signalAfter:Date.now()}),/expired/);
 for(price of [1.84,1.93])await assert.rejects(practice(opts),/85/);
 assert.equal(orders,0);
 price=1.85;
 assert.equal((await practice(opts)).contractId,12);
 assert.equal(orders,1);
});
