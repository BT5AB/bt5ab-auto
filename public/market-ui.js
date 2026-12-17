import {PAIRS,createMarketAuto} from "./market-auto.js";
const $=id=>document.getElementById(id);
const engine=createMarketAuto();
const pairs=$("marketPairs"), interval=$("marketInterval"), toggle=$("marketToggle"), status=$("marketStatus"), results=$("marketResults"), log=$("marketLog");
for(const [i,symbol] of PAIRS.entries()){
  const label=document.createElement("label");
  label.style.cssText="display:flex;align-items:center;gap:8px;background:#0b1118;padding:8px;border-radius:9px";
  const input=document.createElement("input"); input.type="checkbox"; input.value=symbol;input.checked=i<4;
  input.style.cssText="width:20px;height:20px;min-height:0;padding:0;accent-color:#d5b763";
  label.append(input,document.createTextNode(symbol));pairs.append(label);
}
let running=false,generation=0,timer,controller;
function selected(){return [...pairs.querySelectorAll("input:checked")].map(e=>e.value)}
function stop(){running=false;generation++;clearTimeout(timer);controller?.abort();toggle.textContent="تشغيل التحليل والنسخ الافتراضي";status.textContent="متوقف";interval.disabled=false;for(const x of pairs.querySelectorAll("input"))x.disabled=false;}
toggle.addEventListener("click",()=>{
  if(running){stop();return}
  if(!selected().length){status.textContent="اختر زوجاً واحداً على الأقل";return}
  running=true;generation++;interval.disabled=true;for(const x of pairs.querySelectorAll("input"))x.disabled=true;
  toggle.textContent="إيقاف التحليل والنسخ الافتراضي";
  scan(generation);
});
async function scan(version){
  if(!running||version!==generation)return;
  const chosen=selected(), frame=interval.value;
  status.textContent="جارٍ فحص "+chosen.length+" أزواج…";
  controller=new AbortController();
  const deadline=setTimeout(()=>controller.abort(),25000);
  try{
    const params=new URLSearchParams({symbols:chosen.join(","),interval:frame});
    const response=await fetch("/api/auto-scan?"+params,{signal:controller.signal,cache:"no-store"});
    if(!response.ok)throw Error("scan");
    const data=await response.json();
    if(!running||version!==generation)return;
    results.replaceChildren();
    let count=0,limits=0;
    for(const item of data.results){
      if(!chosen.includes(item.symbol))continue;
      const li=document.createElement("li");
      const r=item.error?{status:item.error}:engine.evaluate(item.data,item.symbol,frame);
      const message={waiting:"انتظار إشارة حديثة",duplicate:"تم فحص الشمعة سابقاً","paper-copy":"نسخ افتراضي","limit":"حد طلبات البيانات","market-data-unavailable":"البيانات غير متاحة"}[r.status]||"لم يتم التحقق";
      li.textContent=item.symbol+" — "+message;results.append(li);
      if(r.status==="limit")limits++;
      for(const o of r.orders||[]){
        const row=document.createElement("li");row.textContent=new Date(o.openedAt).toLocaleTimeString("ar-TR")+" — "+o.platform+" — "+o.symbol+" — "+o.direction+" — "+o.durationSeconds/60+" MIN (افتراضي)";
        log.prepend(row);count++;
      }
    }
    while(log.children.length>60)log.lastElementChild.remove();
    status.textContent=limits?"حد الطلبات بلغ سقفه؛ سيعاود الفحص تلقائياً":count?"تم إنشاء "+count+" نسخ افتراضية":"بانتظار إشارة جديدة؛ لا توجد صفقة الآن";
  }catch{
    if(running&&version===generation)status.textContent="تعذر جلب البيانات؛ لم تُفتح صفقات";
  }finally{
    clearTimeout(deadline);
    if(running&&version===generation)timer=setTimeout(()=>scan(version),frame==="1min"?60000:300000);
  }
}
