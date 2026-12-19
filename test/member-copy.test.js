import {closedCandles} from "../analysis.js";
import test from "node:test";
import assert from "node:assert/strict";
import {createMemberCopy,validateSettings,mountMemberCopy} from "../member-copy.js";
import {mkdtempSync,rmSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
const platform="Pocket Option",pair="EUR/USD OTC";
const config={platform,pairs:[pair],strategies:["RSI","MACD"],stake:10,multipliers:0,takeProfit:0,stopLoss:0,balance:1000};
function fixtures(loadCandles){
 let now=Date.UTC(2026,11,18,11,0,0), outcome="win",calls=0;
 const s=createMemberCopy({clock:()=>now,adminKey:"long-demo-admin-secret-only",scan:async(p,pairs)=>{calls++;return pairs.map(symbol=>({symbol,payout:{source:"OTCharts",platform:p,symbol,open:true,observedAt:now,percent:92},data:{symbol,platform:p,source:"OTCharts",venue:"otc",interval:"1min",timezone:"UTC",stale:false,lastCandle:{datetime:new Date(now-60000).toISOString().slice(0,19).replace("T"," ")},analysis:{votes:{RSI:1,MACD:1}}}}));},loadCandles:loadCandles ?? (async()=>[{datetime:new Date(now-60000).toISOString().slice(0,19).replace("T"," "),open:1,close:outcome==="win"?2:.5}])});
 for(const id of ["1234","5678"]){s.register(id,"unique-pass-"+id);s.activate(id,"approved");s.settings(id,config);}
 return {s,advance:n=>now+=n,outcome:x=>outcome=x,calls:()=>calls};
}
test("approval required, admin secret checked, member sessions independently authenticated",()=>{
 const s=createMemberCopy({adminKey:"long-demo-admin-secret-only"});
 const token=s.register("1234","my-password");
 assert.equal(s.authenticate(token).id,"1234");
 assert.throws(()=>s.start("1234"),{status:403});
 assert.throws(()=>s.adminLogin("wrong"),{status:401});
 assert.equal(s.authenticate(s.adminLogin("long-demo-admin-secret-only")).role,"admin");
 s.activate("1234","approved");s.settings("1234",config);
 assert.equal(s.view("1234").settings.stake,10);
 assert.throws(()=>s.login("1234","wrong-password"),{status:401});
 assert.equal(s.authenticate(s.login("1234","my-password")).id,"1234");
 s.activate("1234","rejected");assert.throws(()=>s.start("1234"),{status:403});
 assert.equal(s.view("1234").passwordHash,undefined);
});
test("settings reject invalid, duplicate, unselected and excessive values",()=>{
 for(const s of [{...config,stake:-1},{...config,multipliers:4},{...config,pairs:[pair,pair]},{...config,strategies:["RSI"]},{...config,stopLoss:101},{...config,platform:"unknown"}])assert.throws(()=>validateSettings(s),{status:400});
});
test("member sessions use their own settings; one pending trade, no actual trade, exact minute and settlement",async()=>{
 const {s,advance,calls}=fixtures();
 s.settings("5678",{...config,stake:20,pairs:["GBP/USD OTC"]});
 s.start("1234");await s.tick("1234");await s.tick("1234");
 assert.equal(calls(),1);assert.equal(s.view("1234").history.length,1);assert.equal(s.view("5678").history.length,0);
 s.start("5678");await s.tick("5678");
 const t=s.view("1234").history[0];assert.equal(t.expiresAt-t.openedAt,60000);assert.equal(t.stake,10);assert.equal(s.view("5678").history[0].stake,20);
 s.stop("1234");advance(120000);await s.tick("1234");await s.tick("5678");
 assert.equal(s.view("1234").net,9.2);assert.equal(s.view("5678").net,18.4);assert.equal(s.view("1234").running,false);assert.equal(s.view("5678").running,true);
 await s.tick("1234");assert.equal(s.view("1234").history.length,1);
});
test("optional profit cap halts future simulated trades, optional multipliers apply after a loss",async()=>{
 const {s,advance,outcome}=fixtures();
 s.settings("1234",{...config,takeProfit:.5});s.start("1234");await s.tick("1234");advance(120000);await s.tick("1234");assert.equal(s.view("1234").running,false);
 s.settings("5678",{...config,multipliers:1});s.start("5678");outcome("loss");await s.tick("5678");advance(120000);await s.tick("5678");assert.equal(s.view("5678").step,1);
 await s.tick("5678");assert.equal(s.view("5678").history[0].stake,20);
});
test("persist approvals and settings without passwords or tokens, restart stops a running session",()=>{
 const dir=mkdtempSync(join(tmpdir(),"bt5ab-test-")),file=join(dir,"members.json");
 try{
  const a=createMemberCopy({file}),token=a.register("1234","private-password");a.activate("1234","approved");a.settings("1234",config);a.start("1234");
  const stored=readFileSync(file,"utf8");assert.ok(!stored.includes("private-password"));assert.ok(!stored.includes(token));
  const b=createMemberCopy({file});assert.equal(b.view("1234").status,"approved");assert.equal(b.view("1234").settings.stake,10);assert.equal(b.view("1234").running,false);assert.throws(()=>b.authenticate(token),{status:401});
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test("radar rotates three assets per scan, retaining per-member observed state",async()=>{
 let now=Date.UTC(2026,11,18,11),calls=[];
 const s=createMemberCopy({clock:()=>now,scan:async(p,pairs)=>{calls.push(pairs);return pairs.map(symbol=>({symbol,error:"payout-low",payout:{percent:80}}));}});
 const pairs=[pair,"GBP/USD OTC","AUD/USD OTC","USD/JPY OTC","EUR/JPY OTC"];
 s.register("1234","separate-password");s.activate("1234","approved");
 s.settings("1234",{...config,pairs});s.start("1234");await s.tick("1234");
 now+=60000;await s.tick("1234");
 assert.deepEqual(calls,[pairs.slice(0,3),[pairs[3],pairs[4],pairs[0]]]);
 assert.equal(Object.keys(s.view("1234").radar).length,5);
 assert.equal(s.view("1234").history.length,0);
});


test("admin password overrides legacy key; isolated member and admin browser sessions",async()=>{
 const s=createMemberCopy({adminKey:"old-long-test-secret-only",adminPassword:"test-admin-password"});
 assert.throws(()=>s.adminLogin("old-long-test-secret-only"),{status:401});
 assert.throws(()=>createMemberCopy({adminPassword:"short"}).adminLogin("short"),{status:503});
 const handlers=new Map();
 const app={get:(p,h)=>handlers.set("get"+p,h),post:(p,h)=>handlers.set("post"+p,h)};
 mountMemberCopy(app,{service:s});
 async function call(method,path,body={},cookies=""){
  const headers={};const res={statusCode:200,set(k,v){headers[k]=v;return this;},status(n){this.statusCode=n;return this;},json(v){this.result=v;return this;}};
  await handlers.get(method+"/api/members"+path)({headers:{cookie:cookies},body,ip:"test",secure:true,get:()=>undefined,is:()=>true},res);
  return {status:res.statusCode,body:res.result,cookie:headers["Set-Cookie"]?.split(";")[0]};
 }
 const admin=await call("post","/admin-login",{password:"test-admin-password"});
 assert.equal(admin.status,200);assert.match(admin.cookie,/^bt5ab_admin=/);
 const member=await call("post","/register",{id:"1234",password:"member-test-password"},admin.cookie);
 assert.match(member.cookie,/^bt5ab_member=/);
 const both=admin.cookie+"; "+member.cookie;
 assert.equal((await call("get","/admin",{},both)).status,200);
 assert.equal((await call("get","/me",{},both)).body.id,"1234");
 assert.equal((await call("get","/admin",{},member.cookie)).status,401);
 assert.equal((await call("get","/me",{},admin.cookie)).status,401);
 await call("post","/logout",{},both);
 assert.equal((await call("get","/admin",{},admin.cookie)).status,200);
 assert.equal((await call("get","/me",{},member.cookie)).status,401);
 await call("post","/admin-logout",{},admin.cookie);
 assert.equal((await call("get","/admin",{},admin.cookie)).status,401);
});

test("chart snapshots respect member approval, saved pairs, and manual-only data requests",async()=>{
 let loads=0;const snapshot={symbol:pair,source:"OTCharts",candles:[{close:1}]};
 const s=createMemberCopy({readChart:(platform,symbol)=>loads&&platform==="Pocket Option"&&symbol===pair?snapshot:null,loadChart:async()=>{loads++;}});
 s.register("1234","private-test-password");
 await assert.rejects(s.chart("1234",pair),{status:403});
 s.activate("1234","approved");
 await assert.rejects(s.chart("1234","USD/JPY OTC",true),{status:400});
 assert.equal((await s.chart("1234",pair)).data,null);
 assert.equal(loads,0);
 assert.deepEqual((await s.chart("1234",pair,true)).data,snapshot);
 assert.equal(loads,1);
 s.start("1234");
 await s.chart("1234",pair,true);assert.equal(loads,1);
 s.stop("1234");
 s.activate("1234","rejected");
 await assert.rejects(s.chart("1234",pair,true),{status:403});
});
test("paper settlement retries conflicting prices without booking a loss",async()=>{
 let rows=[];
 const {s,advance}=fixtures(async()=>closedCandles(rows,"1min",expiry));
 s.start("1234");await s.tick("1234");
 const {openedAt,expiresAt:expiry}=s.view("1234").history[0];
 const bar={datetime:new Date(openedAt).toISOString().slice(0,19).replace("T"," "),open:1,high:2,low:.5,close:2};
 rows=[bar,{...bar,close:.5}];
 advance(120000);await s.tick("1234");
 assert.equal(s.view("1234").history[0].result,"pending");
 assert.equal(s.view("1234").net,0);
 rows=[bar];advance(60000);await s.tick("1234");
 assert.equal(s.view("1234").net,9.2);
 assert.equal(s.view("1234").history.length,1);
});
