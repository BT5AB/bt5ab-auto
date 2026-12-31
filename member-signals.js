import {createHmac, randomBytes} from "node:crypto";

// Configuration and source identifiers are server-only. No URLs from requests.
function config(value){
  const m=/^([a-zA-Z][a-zA-Z0-9_]{4,31}):(-[1-9]\d{5,15})$/.exec(value||"");
  if(!m)throw Error("configuration");
  return {alias:m[1],id:m[2]};
}
const minute=/Ativo *: *([A-Z]{3})\/([A-Z]{3}) *(\(OTC\)).{0,40}?Direction *: *(CALL|PUT)\b.{0,40}?Time *: *(\d\d:\d\d) *\(-3\).{0,100}?Timeframe *: *M1\b/u;
const five=/^(?:🟥|🟩)? *([A-Z]{3})([A-Z]{3})(-OTC)? *🔥 *(\d\d:\d\d) *\[ *🇹🇷 *\] *⏳ *5 Minutes *⏩ *(Call UP|Put DOWN)\b/u;
const alternate=new RegExp(five.source.replace("5 Minutes","1 Minute"),"u");
function parse(html,source,slot,key,now){
  const backup=slot==="1B",minutes=backup?1:slot;
  const seen=new Set(),signals=[];
  let high=0;
  for(const block of html.split('data-post="').slice(1)){
    const post=block.match(/^([A-Za-z0-9_]+)\/([1-9]\d{0,12})"/);
    if(!post||post[1]!==source.alias)continue;
    const blob=block.slice(0,600).match(/data-view="([A-Za-z0-9_=-]+)"/)?.[1];
    if(!blob)throw Error("metadata");
    const data=JSON.parse(Buffer.from(blob,"base64url").toString("utf8"));
    if(String(data.c)!==source.id||String(data.p)!==post[2]||seen.has(post[2]))throw Error("identity");
    if(!Number.isSafeInteger(data.t)||data.t*1000<now-15000||data.t*1000>now+5000)throw Error("clock");
    seen.add(post[2]);high=Math.max(high,Number(post[2]));
    const published=Date.parse(block.match(/datetime="([^"]+(?:Z|[+-]\d\d:\d\d))"/)?.[1]);
    const line=block.match(/message_text js-message_text"[^>]*>(.*?)<\/div>/s)?.[1]
      ?.replace(/<[^>]+>|&nbsp;|\uFE0F/gu," ").replace(/\s+/gu," ").trim();
    if(!line||!Number.isFinite(published)||/\bResult\b/i.test(line))continue;
    const one=slot===1,m=(one?minute:backup?alternate:five).exec(line);
    if(!m||!m[3])continue; // Never substitute an OTC instrument for a regular market post.
    const [h,min]=m[one?5:4].split(":").map(Number);
    if(h>23||min>59||published>now+5000)throw Error("time");
    const offset=(one?-3:3)*3600000;
    let at=Math.floor((published+offset)/86400000)*86400000-offset+(h*60+min)*60000;
    if(at<published)at+=86400000;
    if(at<=published||at>published+600000)continue;
    const id=createHmac("sha256",key).update(slot+"/"+post[2]+"/"+published).digest("hex").slice(0,20);
    signals.push({id,pair:m[1]+m[2],otc:!!m[3],up:one?m[4]==="CALL":m[5]==="Call UP",published,at});
  }
  if(!high)throw Error("empty");
  signals.sort((a,b)=>b.published-a.published);
  return {high,body:{version:1,minutes,...(backup?{variant:2}:{}),checkedAt:now,signals:signals.filter((s,i)=>!i||s.at>now)}};
}
export function createSignalFeed({env=process.env,clock=Date.now,request=fetch}={}){
  const key=randomBytes(32),state=new Map();
  async function snapshot(source,minutes,address,deadline){
    const res=await request(address.href,{redirect:"error",cache:"no-store",
      headers:{"Cache-Control":"no-cache, no-store"},signal:deadline});
    if(res.status!==200)throw Error("offline");
    const html=await res.text();
    if(html.length>2000000)throw Error("size");
    return parse(html,source,minutes,key,clock());
  }
  async function load(minutes,slot){
    const source=config(env["BT5AB_FEED_M"+minutes]);
    const address=new URL("https://t.me/s/"+source.alias);
    const head=slot.high;
    let result;
    if(!head){
      result=await snapshot(source,minutes,address,AbortSignal.timeout(4400));
    }else{
      // A fresh preview timestamp may still accompany an old list. Compare
      // two overlapping views anchored to the last verified channel post.
      // All members on this source share this single in-flight refresh.
      const tail=new URL(address);
      const turn=slot.turn;
      slot.turn=(turn+1)%120;
      if(turn%3===1)address.pathname+="/"+head;
      else address.searchParams.set("before",String(head+20+turn));
      tail.searchParams.set("after",String(head-1));
      const stamp=String(clock());
      address.searchParams.set("v",stamp);
      tail.searchParams.set("v",stamp);
      const deadline=AbortSignal.timeout(3200);
      const pages=await Promise.allSettled([snapshot(source,minutes,address,deadline),
                                           snapshot(source,minutes,tail,deadline)]);
      const valid=pages.filter(r=>r.status==="fulfilled"&&r.value.high>=head).map(r=>r.value);
      if(!valid.length)throw Error("stale");
      if(valid.length===2){
        for(const a of valid[0].body.signals)for(const b of valid[1].body.signals){
          if(a.id===b.id&&(a.at!==b.at||a.pair!==b.pair||a.up!==b.up))throw Error("edit");
        }
      }
      // Never concatenate stale and fresh trades or carry a deleted post.
      result=valid.reduce((a,b)=>b.high>a.high?b:a);
    }
    slot.high=result.high;
    return result.body;
  }
  return async minutes=>{
    if(minutes!==1&&minutes!==5&&minutes!=="1B")throw Error("duration");
    if(!state.has(minutes))state.set(minutes,{high:0,turn:0});
    const slot=state.get(minutes);
    if(slot.pending)return slot.pending;
    if(slot.until>clock()){
      if(!slot.value)throw Error("offline");
      return slot.value;
    }
    slot.value=null;
    slot.pending=load(minutes,slot).then(body=>(slot.value=body)).finally(()=>{
      slot.pending=null;slot.until=clock()+600;
    });
    return slot.pending;
  };
}
export function installSignalFeed(route,service,read=createSignalFeed()){
  const reject=status=>Object.assign(Error("تعذّر تحديث الإشارات"),{status});
  route("get","/signals","member",async(q,_res,s)=>{
    const minutes=q.query.minutes==="1"?1:q.query.minutes==="5"?5:0;
    const variant=q.query.variant;
    if(!minutes||variant!==undefined&&(minutes!==1||variant!=="2"))throw reject(400);
    const check=()=>{
      const token=q.headers.cookie?.split(";").map(t=>t.trim()).find(t=>t.startsWith("bt5ab_member="))?.slice("bt5ab_member=".length);
      const current=service.authenticate(token);
      if(current.role!=="member"||current.id!==s.id||service.view(s.id).status!=="approved")throw reject(403);
    };
    check();
    let result;
    try{result=await read(variant==="2"?"1B":minutes);}catch{throw reject(503);}
    check();
    return result;
  });
  // One read-only startup check per duration. Never log the source or the signals.
  if(process.env.RENDER==="true")for(const m of [1,5,"1B"])
    read(m).then(body=>console.log("Signal reader M"+m+(body.signals.length?" ready":" empty")),
                 ()=>console.warn("Signal reader M"+m+" unavailable"));
}
