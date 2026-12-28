import test from "node:test";
import assert from "node:assert/strict";
import {createSignalFeed,installSignalFeed} from "../member-signals.js";
import {createMemberCopy,mountMemberCopy} from "../member-copy.js";
const env={BT5AB_FEED_M1:"sampleOne:-123456789",BT5AB_FEED_M5:"sampleFive:-987654321"};
const stamp=Date.parse("2026-01-01T09:01:23Z");
function page(m=1,id=7777777){
  const [name,c]=env["BT5AB_FEED_M"+m].split(":");
  const meta=Buffer.from(JSON.stringify({p:id,c:Number(c),t:stamp/1000})).toString("base64url");
  const content=m===1?"Ativo : AUD/CAD (OTC) Direction&nbsp;: PUT Time : 06:02 (-3) Timeframe: M1":"🟩 EURGBP 🔥 12:02 [ 🇹🇷 ] ⏳ 5 Minutes ⏩ Call UP";
  return '<div data-post="'+name+'/'+id+'" data-view="'+meta+'"><div class="message_text js-message_text">'+content+'</div><time datetime="2026-01-01T09:01:20Z"></time></div>';
}
test("verified, bounded, de-identified signals and simultaneous reads",async()=>{
  let n=0,now=stamp,data=page();
  const read=createSignalFeed({env,clock:()=>now,request:async(url,opts)=>{
    n++;assert.equal(opts.redirect,"error");
    return {status:200,text:async()=>url.endsWith("Five")?page(5):data};
  }});
  const [one,again,other]=await Promise.all([read(1),read(1),read(5)]);
  assert.equal(n,2);assert.equal(one,again);assert.equal(one.signals.length,1);
  assert.equal(one.signals[0].pair,"AUDCAD");assert.equal(one.signals[0].up,false);
  assert.equal(one.signals[0].otc,true);assert.equal(other.signals[0].otc,false);
  assert.equal(other.signals[0].up,true);assert.equal(one.signals[0].at,stamp+37000);
  assert.doesNotMatch(JSON.stringify(one),/sample|t\.me|7777777|123456789|Ativo|data-view/);
  now+=1500;assert.equal((await read(1)).signals[0].id,one.signals[0].id);
  now+=1500;data=page(1,7777776);await assert.rejects(read(1));await assert.rejects(read(1));
  now+=1500;data=page().replace("7777777","8888888");await assert.rejects(read(1));
  now+=1500;data=page().replace("Ativo","Result Ativo");assert.deepEqual((await read(1)).signals,[]);
  now+=16000;await assert.rejects(read(5));await assert.rejects(read(30));
});
test("approval required when requested and again before delivery, no upstream error details",async()=>{
  const service=createMemberCopy(),token=service.register("99999999","localtest1");
  let handler,reads=0;
  const route=(method,path,role,fn)=>{assert.equal(role,"member");handler=()=>fn({headers:{cookie:"bt5ab_member="+token},query:{minutes:"1"}},{},service.authenticate(token));};
  installSignalFeed(route,service,async()=>{reads++;if(reads===2)service.activate("99999999","rejected");return {ok:true};});
  await assert.rejects(handler(),{status:403});assert.equal(reads,0);
  service.activate("99999999","approved");assert.deepEqual(await handler(),{ok:true});
  await assert.rejects(handler(),{status:403});
  service.activate("99999999","approved");
  installSignalFeed(route,service,async()=>{throw Error("private");});
  await assert.rejects(handler(),e=>e.status===503&&!e.message.includes("private"));
  let call,status,headers={};
  mountMemberCopy({get:(path,fn)=>{if(path==="/api/members/signals")call=fn},post(){}},{service});
  await call({headers:{},query:{minutes:"1"}},{set:(k,v)=>headers[k]=v,status(n){status=n;return this},json(){}});
  assert.equal(status,401);assert.equal(headers["Cache-Control"],"no-store");
});
