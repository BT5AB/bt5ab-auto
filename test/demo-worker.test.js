import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {parsePosts,upcoming,journal,attempt} from "../demo-worker.js";
import {createBrokerGateway} from "../broker-gateway.js";
const html=(source,time,text)=>'<div data-post="'+source+'/1"><div class="message_text js-message_text">'+text+'</div><time datetime="'+time+'"></time></div>';
const m1=html("ggjjuygff","2026-01-02T02:59:20Z","Ativo: USD/COP (OTC) Direction&nbsp;: PUT Time: 00:00 (-3) Timeframe: M1");
const m5=html("TeleBinary_Q5M","2026-01-01T20:58:30Z","🟥 USDNGN-OTC 🔥 00:00 [🇹🇷] ⏳ 5 Minutes ⏩ Call UP");
test("fixed time zones, midnight, duplicate posts, invalid times and channels",()=>{
 const one=parsePosts(m1+m1,60);
 assert.equal(one.length,1);
 assert.equal(one[0].entryAt,Date.parse("2026-01-02T03:00:00Z"));
 assert.equal(parsePosts(m5,300)[0].entryAt,Date.parse("2026-01-01T21:00:00Z"));
 for(const input of [m5,m1.replace("00:00","25:99"),m1.replace("M1","M15"),m1.replace("Ativo","Result Ativo")])assert.deepEqual(parsePosts(input,60),[]);
 assert.equal(upcoming(one,one[0].entryAt),null);
 assert.equal(upcoming([...one,{...one[0],direction:"CALL"}],one[0].posted),null);
});
for(const seconds of [60,300])test("source to demo gateway with simulated responses and restart "+seconds,async()=>{
 const [signal]=parsePosts(seconds===60?m1:m5,seconds);
 const dir=mkdtempSync(join(tmpdir(),"bt5-test-")),path=join(dir,"ledger.db");
 let ledger=journal(path),now=signal.posted,sent=0,pct=85;
 const clock=()=>now,wait=async ms=>{now+=ms;};
 const base={memberId:"test",brokerAccountId:"demo1",platform:"Quotex",mode:"demo"};
 const plan={...base,selected:[signal.symbol],stakeCents:100,remainingLossCents:200,profitReached:false};
 const gateway=createBrokerGateway({url:"https://example.invalid",token:"x".repeat(32),demoBrokers:["Quotex"],clock,fetchImpl:async(url,opt)=>{
   const p=new URL(url).pathname,ok=data=>({ok:true,json:async()=>data});
   if(p==="/accounts/test")return ok({...base,balance:20,authorized:true});
   if(p==="/demo/quote")return ok({...base,symbol:signal.symbol,durationSeconds:seconds,payoutPercent:pct,open:true,observedAt:now});
   assert.equal(p,"/demo/orders");sent++;
   return ok({...JSON.parse(opt.body),brokerOrderId:"test",openedAt:now,expiresAt:now+seconds*1000,payoutPercent:pct,status:"open"});
 }});
 const run=(rows=[signal])=>attempt({signal,plan,gateway,ledger,clock,wait,read:async()=>rows});
 try{
   await assert.rejects(run([]),/changed/);
   await assert.rejects(run(),/quote/);assert.equal(sent,0);
   now=signal.posted;pct=90;
   assert.equal((await run()).status,"open");
   ledger.close();ledger=journal(path);now=signal.posted;
   await assert.rejects(run(),/duplicate/);assert.equal(sent,1);
 }finally{ledger.close();rmSync(dir,{recursive:true});}
});
