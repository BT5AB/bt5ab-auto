import {ALL_PAIRS,FOREX_PAIRS,PO_OTC_PAIRS,QX_REFERENCE_OTC} from "./pairs.js";
import {createMarketAuto} from "./market-auto.js";
import {mountChart,simplifyStrategies} from "./chart-sync.js";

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
    const platform=document.createElement("select");platform.id="bt5abPlatform";
    platform.add(new Option("Pocket Option","Pocket Option"));platform.add(new Option("Quotex","Quotex"));
    field("منصة العضو — المحاكاة",platform);
    function availablePairs(){return [...FOREX_PAIRS,...(platform.value==="Pocket Option"?PO_OTC_PAIRS:QX_REFERENCE_OTC)]}
    function fill(select){
      const old=select.value;
      select.replaceChildren(new Option("اختر زوجاً",""));
      const fx=document.createElement("optgroup");fx.label="Forex";
      const otc=document.createElement("optgroup");otc.label=platform.value==="Pocket Option"?"OTC — بيانات غير متصلة":"OTC — قائمة مرجعية غير مكتملة";
      for(const pair of availablePairs()){
        const option=new Option(pair,pair);
        if(FOREX_PAIRS.includes(pair))fx.append(option);else otc.append(option);
      }
      select.append(fx,otc);if(availablePairs().includes(old))select.value=old;
    }
    for(let i=0;i<3;i++){
      const select=document.createElement("select");select.id="bt5abPair"+i;
      fill(select);choices.push(select);field("الزوج "+(i+1),select);
    }
    platform.addEventListener("change",()=>choices.forEach(fill));
    const interval=document.createElement("select");interval.id="bt5abDuration";
    interval.add(new Option("1 دقيقة","1min"));interval.add(new Option("5 دقائق","5min"));
    interval.value="5min";field("مدة الصفقة الافتراضية",interval);
    function disableDuplicates(){
      for(const select of choices){
        const other=new Set(choices.filter(x=>x!==select).map(x=>x.value).filter(Boolean));
        for(const option of select.options)option.disabled=Boolean(option.value&&other.has(option.value));
      }
    }
    choices.forEach(select=>select.addEventListener("change",disableDuplicates));
    platform.addEventListener("change",disableDuplicates);
    disableDuplicates();mountChart({platform,choices,interval});simplifyStrategies();
    const notice=document.createElement("p");notice.className="sub";notice.textContent="اختر ثلاثة أزواج مختلفة. يمكن اختيار OTC لكن لا تُولّد صفقات له قبل اتصال بيانات المنصة. قائمة Quotex مرجعية غير مكتملة. المحاكاة فقط.";
    controls.after(notice);
    const status=document.createElement("p");status.className="sub";status.setAttribute("role","status");status.textContent="اختر ثلاثة أزواج للبدء.";
    const results=document.createElement("div");const log=document.createElement("div");
    actions.after(status,results,log);
    const source=section.querySelector(".brokers .broker");
    if(source){source.querySelector("strong").textContent="BT5AB — مصدر الإشارات";source.querySelector("small").textContent="تحليل بيانات Forex العامة";}
    stop.disabled=true;
    let generation=0,running=false,timer,controller;
    const fields=[platform,...choices,interval];
    function stopScan(){
      running=false;generation++;clearTimeout(timer);controller?.abort();
      fields.forEach(x=>x.disabled=false);start.disabled=false;stop.disabled=true;
      status.textContent="النسخ الافتراضي متوقف.";
    }
    start.onclick=()=>{
      const selected=choices.map(x=>x.value);
      if(selected.some(s=>!availablePairs().includes(s))||new Set(selected).size!==3){
        status.textContent="اختر ثلاثة أزواج مختلفة قبل التشغيل.";return;
      }
      if(running)return;
      running=true;generation++;fields.forEach(x=>x.disabled=true);start.disabled=true;stop.disabled=false;
      scan(generation,selected,interval.value,platform.value);
    };
    stop.onclick=stopScan;
    start.textContent="تشغيل النسخ الافتراضي التلقائي";
    async function scan(v,selected,frame,selectedPlatform){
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
          const labels={"otc-unavailable":"بانتظار اتصال بيانات OTC","market-data-unavailable":"بيانات غير متاحة",limit:"حد طلبات البيانات",waiting:"انتظار إشارة",duplicate:"الشمعة مفحوصة سابقاً","paper-copy":"إشارة افتراضية من التحليل"};
          row.textContent=item.symbol+" — "+(labels[result.status]||"غير متحقق");results.append(row);
          for(const order of (result.orders||[]).filter(o=>o.platform===selectedPlatform)){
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
      finally{clearTimeout(timeout);if(running&&v===generation)timer=setTimeout(()=>scan(v,selected,frame,selectedPlatform),frame==="1min"?60000:300000);}
    }
  }
}

