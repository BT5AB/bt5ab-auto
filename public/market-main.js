import {ALL_PAIRS,FOREX_PAIRS} from "./pairs.js";
import {createMarketAuto} from "./market-auto.js";

const heading=document.getElementById("copyCenter");
const section=heading?.closest("section");
if(section) {
  const engine=createMarketAuto();
  const controls=section.querySelector(".controls");
  const actions=section.querySelector(".actions");
  const start=actions?.querySelector(".primary"), stop=actions?.querySelector(".danger");
  if(controls&&start&&stop){
    controls.replaceChildren();
    const choices=[];
    function field(labelText, input){
      const field=document.createElement("div");field.className="field";
      const label=document.createElement("label");label.textContent=labelText;label.htmlFor=input.id;
      field.append(label,input);controls.append(field);
    }
    for(let i=0;i<3;i++){
      const select=document.createElement("select");select.id="bt5abPair"+i;
      select.add(new Option("اختر زوجاً",""));
      const fx=document.createElement("optgroup");fx.label="Forex";
      const otc=document.createElement("optgroup");otc.label="OTC — غير متصل حالياً";
      for(const pair of ALL_PAIRS){
        const option=new Option(pair,pair);
        if(FOREX_PAIRS.includes(pair))fx.append(option);
        else {option.disabled=true;otc.append(option)}
      }
      select.append(fx,otc);choices.push(select);field("الزوج "+(i+1),select);
    }
    const interval=document.createElement("select");interval.id="bt5abDuration";
    interval.add(new Option("1 دقيقة","1min"));interval.add(new Option("5 دقائق","5min"));
    interval.value="5min";field("مدة الصفقة الافتراضية",interval);
    const notice=document.createElement("p");notice.className="sub";notice.textContent="اختر ثلاثة أزواج مختلفة؛ تظهر جميع أزواج موقعك. OTC متوقف حتى يصل مصدره الفعلي. المحاكاة في هذه الصفحة فقط.";
    controls.after(notice);
    const status=document.createElement("p");status.className="sub";status.setAttribute("role","status");status.textContent="اختر ثلاثة أزواج للبدء.";
    const results=document.createElement("div");const log=document.createElement("div");
    actions.after(status,results,log);
    const source=section.querySelector(".brokers .broker");
    if(source){source.querySelector("strong").textContent="BT5AB — مصدر الإشارات";source.querySelector("small").textContent="تحليل بيانات Forex العامة";}
    stop.disabled=true;
    let generation=0,running=false,timer,controller;
    const fields=[...choices,interval];
    function stopScan(){
      running=false;generation++;clearTimeout(timer);controller?.abort();
      fields.forEach(x=>x.disabled=false);start.disabled=false;stop.disabled=true;
      status.textContent="النسخ الافتراضي متوقف.";
    }
    start.onclick=()=>{
      const selected=choices.map(x=>x.value);
      if(selected.some(s=>!FOREX_PAIRS.includes(s))||new Set(selected).size!==3){
        status.textContent="اختر ثلاثة أزواج Forex مختلفة قبل التشغيل.";return;
      }
      if(running)return;
      running=true;generation++;fields.forEach(x=>x.disabled=true);start.disabled=true;stop.disabled=false;
      scan(generation,selected,interval.value);
    };
    stop.onclick=stopScan;
    start.textContent="تشغيل النسخ الافتراضي التلقائي";
    async function scan(v,selected,frame){
      if(!running||v!==generation)return;
      status.textContent="جارٍ تحليل الأزواج الثلاثة…";
      controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),25000);
      try{
        const query=new URLSearchParams({symbols:selected.join(","),interval:frame});
        const response=await fetch("/api/auto-scan?"+query,{signal:controller.signal,cache:"no-store"});
        if(!response.ok)throw Error("scan");
        const data=await response.json();if(!running||v!==generation)return;
        results.replaceChildren();
        let count=0;
        for(const item of data.results){
          const result=item.error?{status:item.error}:engine.evaluate(item.data,item.symbol,frame);
          const row=document.createElement("div");row.className="log";
          const labels={"market-data-unavailable":"بيانات غير متاحة",limit:"حد طلبات البيانات",waiting:"انتظار إشارة",duplicate:"الشمعة مفحوصة سابقاً","paper-copy":"إشارة افتراضية من التحليل"};
          row.textContent=item.symbol+" — "+(labels[result.status]||"غير متحقق");results.append(row);
          for(const order of result.orders||[]){
            const entry=document.createElement("div");entry.className="signal";
            const label=document.createElement("div");const title=document.createElement("b");title.textContent=order.symbol;
            const detail=document.createElement("div");detail.className="sub";detail.textContent=order.platform+" · "+order.durationSeconds/60+" دقيقة · محاكاة فقط";
            label.append(title,detail);
            const direction=document.createElement("b");direction.className=order.direction==="CALL"?"call":"put";direction.textContent=order.direction;
            entry.append(label,direction);log.prepend(entry);count++;
          }
        }
        while(log.children.length>60)log.lastElementChild.remove();
        status.textContent=count?"تم إنشاء "+count+" سجلات افتراضية":"بانتظار إشارة جديدة — لا تنفيذ على المنصة";
      }catch{if(running&&v===generation)status.textContent="تعذر جلب البيانات؛ لا توجد صفقات جديدة."}
      finally{clearTimeout(timeout);if(running&&v===generation)timer=setTimeout(()=>scan(v,selected,frame),frame==="1min"?60000:300000);}
    }
  }
}
