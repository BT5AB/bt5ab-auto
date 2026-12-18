import {ALL_PAIRS,FOREX_PAIRS,PO_OTC_PAIRS,QX_REFERENCE_OTC} from "./pairs.js";
import {createSequentialPaper} from "./sequential-paper.js";
import {mountChart,simplifyStrategies,renderMarketCandles} from "./chart-sync.js";

const heading=document.getElementById("copyCenter");
const section=heading?.closest("section");
if(section) {
  const engine=createSequentialPaper({limit:Infinity});
  const controls=section.querySelector(".controls");
  const actions=section.querySelector(".actions");
  const start=actions?.querySelector(".primary"), stop=actions?.querySelector(".danger");
  if(controls&&start&&stop){
    controls.replaceChildren();
    const memberLink=document.createElement("a");
    memberLink.href="/members.html";memberLink.textContent="لوحة حسابي والنسخ الافتراضي";
    memberLink.style.cssText="display:block;padding:14px;margin:12px 0;background:#12382f;border:1px solid #43c5a1;color:#a6f5de;border-radius:10px;text-align:center;text-decoration:none;font-weight:bold";
    controls.before(memberLink);
    const choices=[];
    function field(labelText, input){
      const field=document.createElement("div");field.className="field";
      const label=document.createElement("label");label.textContent=labelText;label.htmlFor=input.id;
      field.append(label,input);controls.append(field);
    }
    const platform=document.createElement("select");platform.id="bt5abPlatform";
    platform.add(new Option("Pocket Option","Pocket Option"));platform.add(new Option("Quotex","Quotex"));
    field("المنصة المرجعية",platform);
    const market=document.createElement("select");market.id="bt5abMarket";
    market.add(new Option("OTC","otc"));market.add(new Option("Forex","forex"));
    market.value="forex";field("نوع الأزواج",market);
    function availablePairs(){return market.value==="forex"?FOREX_PAIRS:(platform.value==="Pocket Option"?PO_OTC_PAIRS:QX_REFERENCE_OTC)}
    function fill(select){
      const old=select.value;
      select.replaceChildren(new Option("اختر زوجاً",""));
      const fx=document.createElement("optgroup");fx.label="Forex";
      const otc=document.createElement("optgroup");otc.label="OTC — "+platform.value+" (OTCharts)";
      for(const pair of availablePairs()){
        const option=new Option(pair,pair);
        if(FOREX_PAIRS.includes(pair))fx.append(option);else otc.append(option);
      }
      select.append(market.value==="otc"?otc:fx);if(availablePairs().includes(old))select.value=old;
    }
    for(let i=0;i<3;i++){
      const select=document.createElement("select");select.id="bt5abPair"+i;
      fill(select);if(i===0)select.value="EUR/USD";choices.push(select);field("الزوج "+(i+1)+(i>0?" (اختياري)":""),select);
    }
    platform.addEventListener("change",()=>choices.forEach(fill));
    market.addEventListener("change",()=>choices.forEach(fill));
    const interval=document.createElement("select");interval.id="bt5abDuration";
    interval.add(new Option("1 دقيقة","1min"));
    interval.value="1min";field("مدة الاختبار الافتراضي",interval);
    function disableDuplicates(){
      for(const select of choices){
        const other=new Set(choices.filter(x=>x!==select).map(x=>x.value).filter(Boolean));
        for(const option of select.options)option.disabled=Boolean(option.value&&other.has(option.value));
      }
    }
    choices.forEach(select=>select.addEventListener("change",disableDuplicates));
    platform.addEventListener("change",disableDuplicates);
    market.addEventListener("change",disableDuplicates);
    // Preserve only valid user-selected controls in this browser.
    try{
      const saved=JSON.parse(localStorage.getItem("bt5ab-selection-v1")||"null");
      if(saved){
        if(["Pocket Option","Quotex"].includes(saved.platform))platform.value=saved.platform;
        if(["otc","forex"].includes(saved.market))market.value=saved.market;
        choices.forEach((select,i)=>{fill(select);select.value=availablePairs().includes(saved.pairs?.[i])?saved.pairs[i]:"";});
      }
    }catch{}
    const saveSelection=()=>{try{localStorage.setItem("bt5ab-selection-v1",JSON.stringify({platform:platform.value,market:market.value,pairs:choices.map(s=>s.value),interval:interval.value}));}catch{}};
    [platform,market,...choices,interval].forEach(x=>x.addEventListener("change",saveSelection));
    disableDuplicates();const refreshChart=mountChart({platform,choices,interval});
    market.addEventListener("change",refreshChart);
    const strategies=simplifyStrategies();
    const notice=document.createElement("p");notice.className="sub";notice.textContent="Forex: Twelve Data أو Yahoo Finance. OTC: مصدر OTCharts الخارجي، يتطلب مفتاحاً منفصلاً لكل منصة؛ حد الاختبار 5 طلبات يومياً إجمالاً. لن نستبدل أسعار OTC بأسعار Forex.";
    const executorStatus=document.createElement("p");executorStatus.className="sub";
    executorStatus.textContent="ربط التنفيذ الخارجي: معاينة الصيغة فقط — بانتظار تطبيق الاستقبال على الكمبيوتر. لم يُرسل أي أمر.";
    controls.after(notice,executorStatus);
    const status=document.createElement("p");status.className="sub";status.setAttribute("role","status");status.textContent="اختر من زوج إلى ثلاثة أزواج ومؤشرين على الأقل. اختبار متسلسل مستقل في هذا المتصفح: 60 ثانية لكل فرصة، عائد 85% على الأقل (يفضل 90–92%). التشغيل والإيقاف بيدك.";
    const results=document.createElement("div");const log=document.createElement("div");
    const summary=document.getElementById("signals"), total=document.getElementById("signalCount"), topStart=document.getElementById("startBtn");
    const engineState=document.getElementById("engineState"), engineHint=document.getElementById("engineHint");
    let signalCount=0;
    function updateTotal(){if(total){total.textContent=String(signalCount).padStart(2,"0");const em=total.parentElement?.querySelector("em");if(em)em.textContent="إشارات هذه الجلسة";}}
    updateTotal();
    function setEngine(on){if(engineState)engineState.textContent=on?"قيد التحليل":"متوقف";if(engineHint)engineHint.textContent=on?(market.value==="otc"?"تحليل OTC عبر OTCharts":"بيانات Forex العامة"):"جاهز للتحليل";if(topStart)topStart.textContent=on?"■ إيقاف التحليل":"▶ تحليل السوق الآن";}
    if(topStart){topStart.removeAttribute("onclick");topStart.onclick=()=>{if(running)stopScan();else start.click();section.scrollIntoView({behavior:"smooth",block:"start"});};}
    const clear=summary?.parentElement?.querySelector("button");
    if(clear){clear.removeAttribute("onclick");clear.onclick=()=>{summary.replaceChildren();log.replaceChildren();signalCount=0;updateTotal();};}
    actions.after(status,results,log);
    const source=section.querySelector(".brokers .broker");
    if(source){source.querySelector("strong").textContent="BT5AB — مصدر الإشارات";source.querySelector("small").textContent="Forex / OTC عبر مصادر بيانات منفصلة";}
    stop.disabled=true;
    let generation=0,running=false,timer,controller;
    const fields=[platform,market,...choices,interval];
    function stopScan(){
      running=false;generation++;clearTimeout(timer);controller?.abort();setEngine(false);
      fields.forEach(x=>x.disabled=false);strategies.setDisabled(false);start.disabled=false;stop.disabled=true;
      status.textContent="الإشارات التلقائية متوقفة.";
    }
    start.onclick=()=>{
      const selected=choices.map(x=>x.value).filter(Boolean);
      if(!selected.length||selected.some(s=>!availablePairs().includes(s))||new Set(selected).size!==selected.length){
        status.textContent="اختر زوجاً واحداً على الأقل دون تكرار.";return;
      }
      if(running)return;
      const enabled=strategies.selected();if(enabled.length<2){status.textContent="اختر مؤشرين على الأقل للتحقق من التوافق.";return;}
      if(!engine.reset()){status.textContent="انتظر انتهاء الفرصة الافتراضية الحالية.";return;}
      if(market.value!=="otc"){status.textContent="العائد الخاص بالوسيط غير متوفر لبيانات Forex العامة؛ اختر OTC للاختبار المتسلسل.";return;}
      saveSelection();
      running=true;generation++;setEngine(true);fields.forEach(x=>x.disabled=true);strategies.setDisabled(true);start.disabled=true;stop.disabled=false;
      scan(generation,selected,interval.value,platform.value,enabled);
    };
    stop.onclick=stopScan;
    start.textContent="تشغيل الاختبار المتسلسل";
    stop.textContent="إيقاف الاختبار";
    async function scan(v,selected,frame,selectedPlatform,enabled){
      if(!running||v!==generation)return;
      if(engine.status().active){timer=setTimeout(()=>scan(v,selected,frame,selectedPlatform,enabled),Math.max(1,engine.status().expiresAt-Date.now()));return;}
      status.textContent="جارٍ تحليل الأزواج المختارة…";
      let nextDelay=60000;
      controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),25000);
      try{
        const query=new URLSearchParams({symbols:selected.join(","),interval:frame,platform:selectedPlatform,sequential:"1"});
        const response=await fetch("/api/auto-scan?"+query,{signal:controller.signal,cache:"no-store"});
        if(!response.ok)throw Error("scan");
        const data=await response.json();if(!running||v!==generation)return;
        results.replaceChildren();
        const chartPair=document.getElementById("pair")?.value||selected[0];
        const chartPacket=data.results.find(x=>x.symbol===chartPair)?.data;
        if(chartPacket)renderMarketCandles(chartPacket);
        let count=0;
        const batch=engine.scan(data.results,{symbols:selected,strategies:enabled,platform:selectedPlatform,interval:frame});
        for(const item of data.results.filter(x=>selected.includes(x.symbol))){
          const record=batch.results.find(x=>x.symbol===item.symbol);
          const result={status:record?.status||batch.state,orders:batch.order?.symbol===item.symbol?[batch.order]:[]};
          const row=document.createElement("div");row.className="log";
          const labels={"otc-unavailable":"مفتاح OTC غير مهيأ","otc-key-or-plan":"المفتاح أو الخطة لا يدعمان الزوج","otc-closed":"الزوج مغلق","otc-data-unavailable":"بيانات OTC غير متاحة أو غير مكتملة","market-data-unavailable":"بيانات غير متاحة",limit:"حد طلبات البيانات","payout-low":"العائد أقل من 85%","payout-unavailable":"العائد الحالي غير متحقق",candidate:"فرصة لم تُنتخب",active:"انتظار انتهاء الفرصة الحالية",complete:"اكتمل الاختبار",waiting:"انتظار إشارة",duplicate:"الشمعة مفحوصة سابقاً","paper-copy":"إشارة افتراضية من التحليل"};
          row.textContent=item.symbol+" — "+(labels[result.status]||"غير متحقق")+(item.data?.source?" · "+item.data.source:"");results.append(row);
          for(const order of (result.orders||[]).filter(o=>o.platform===selectedPlatform)){
            const entry=document.createElement("div");entry.className="signal";
            const label=document.createElement("div");const title=document.createElement("b");title.textContent=order.symbol;
            const detail=document.createElement("div");detail.className="sub";detail.textContent=order.platform+" · "+order.durationSeconds/60+" دقيقة · عائد "+order.payoutPercent+"% · توافق "+order.aligned+"/"+order.indicators+" · "+item.data.source+" · فرصة افتراضية فقط";
            label.append(title,detail);
            if(order.executionPreview){
              const preview=document.createElement("div");preview.className="sub";
              const p=order.executionPreview.payload;
              preview.textContent="معاينة الربط: "+p.symbol+" · "+p.action+" · "+p.expiry+" — غير مُرسل";
              label.append(preview);
            }
            const direction=document.createElement("b");direction.className=order.direction==="CALL"?"call":"put";direction.textContent=order.direction;
            entry.append(label,direction);log.prepend(entry);
            if(summary){if(signalCount===0)summary.replaceChildren();summary.prepend(entry.cloneNode(true));while(summary.children.length>60)summary.lastElementChild.remove();}
            signalCount++;updateTotal();count++;
          }
        }
        while(log.children.length>60)log.lastElementChild.remove();
        status.textContent=count?"فرصة افتراضية "+batch.opened+" — انتظار دقيقة قبل التالية":batch.state==="active"?"انتظار انتهاء الفرصة الحالية":"بانتظار توافق المؤشرات وعائد متحقق — لا تنفيذ على المنصة";
        if(data.results.length&&data.results.every(x=>["otc-unavailable","otc-key-or-plan","limit"].includes(x.error))){nextDelay=300000;status.textContent="الاختبار مشغّل ولكن بانتظار مصدر البيانات أو الحصة المتاحة؛ لن تُنشأ فرص الآن. يمكنك الإيقاف يدوياً."; }
      }catch{if(running&&v===generation)status.textContent="تعذر جلب البيانات؛ لا توجد صفقات جديدة."}
      finally{clearTimeout(timeout);if(running&&v===generation)timer=setTimeout(()=>scan(v,selected,frame,selectedPlatform,enabled),nextDelay);}
    }
  }
}


