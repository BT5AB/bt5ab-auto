import {FOREX_PAIRS} from "./pairs.js";

export function chartModel(platform,pair,interval) {
  const name=platform==="Quotex"?"Quotex":"Pocket Option";
  const brokerUrl=name==="Quotex"?"https://quotex.com/en/demo-trade":"https://pocketoption.com/en/cabinet/try-demo/";
  const symbol=FOREX_PAIRS.includes(pair)?"FX:"+pair.replace("/",""):null;
  const minutes=interval==="1min"?"1":"5";
  const chartUrl=symbol?"https://s.tradingview.com/widgetembed/?"+new URLSearchParams({
    symbol,interval:minutes,theme:"dark",style:"1",locale:"en",toolbarbg:"#0b1118",
    hide_top_toolbar:"1",hide_side_toolbar:"1",allow_symbol_change:"0",saveimage:"0",calendar:"0",
    studies:"[]",hideideas:"1"
  }):null;
  return {name,brokerUrl,chartUrl,pair,minutes};
}

// The original chart is reference data, never represented as a broker chart.
export function mountChart({platform,choices,interval}) {
  const desk=document.getElementById("chartDesk");
  if(!desk)return ()=>{};
  const frameBox=desk.querySelector("#chartFrame"), frame=desk.querySelector("#tvChart");
  if(!frameBox||!frame)return ()=>{};
  desk.querySelector("h3")?.style.setProperty("display","none");
  desk.querySelector(".controls")?.style.setProperty("display","none");
  desk.querySelector("#chartInfo")?.style.setProperty("display","none");
  for(const el of [...desk.children]){
    if(el!==frameBox && (el.matches(".actions, .signal:not(#chartInfo), p.sub")))el.style.display="none";
  }
  const unavailable=document.createElement("div");
  unavailable.className="signal";unavailable.style.cssText="display:none;min-height:180px;align-items:center;justify-content:center;text-align:center";
  frameBox.before(unavailable);
  const caption=document.createElement("p");caption.className="sub";caption.style.cssText="margin:8px 0 0;line-height:1.7";
  const actions=document.createElement("div");actions.className="actions";
  const link=document.createElement("a");link.className="secondary";link.target="_blank";link.rel="noopener noreferrer";
  link.style.cssText="display:block;text-decoration:none;text-align:center;border:1px solid #354354;border-radius:12px;padding:12px;color:inherit";
  actions.append(link);frameBox.after(caption,actions);
  let active=choices.find(s=>s.value)||null;
  function refresh(){
    frameBox.querySelector("#bt5abDataChart")?.remove();frame.style.display="";
    if(!active?.value)active=choices.find(s=>s.value)||null;
    const pair=active?.value||"";
    const model=chartModel(platform.value,pair,interval.value);
    link.href=model.brokerUrl;link.textContent="فتح شارت "+model.name+" التجريبي";
    caption.textContent=model.chartUrl?pair+" · TradingView (مرجعي، ليس سعر "+model.name+"). يتبع اختيار BT5AB فقط، لا الموقع الخارجي.":"";
    if(model.chartUrl){
      unavailable.style.display="none";frameBox.style.display="block";
      if(frame.getAttribute("src")!==model.chartUrl)frame.src=model.chartUrl;
    }else{
      frameBox.style.display="none";frame.src="about:blank";
      unavailable.style.display="flex";unavailable.textContent=pair?pair+" — شارت "+model.name+" — بانتظار شموع OTC عبر OTCharts":"اختر زوجاً من قسم النسخ لعرض الشارت";
    }
    const oldPair=document.getElementById("pair");
    if(oldPair){
      if(![...oldPair.options].some(o=>o.value===pair))oldPair.add(new Option(pair,pair));
      oldPair.value=pair;
    }
    const oldPlatform=document.getElementById("platform");
    if(oldPlatform)oldPlatform.value=model.name;
    const expiry=document.getElementById("expiry");
    if(expiry)expiry.selectedIndex=model.minutes==="1"?0:2;
    const engineTf=document.getElementById("engineTf");
    if(engineTf)engineTf.selectedIndex=model.minutes==="1"?0:1;
  }
  for(const select of choices)select.addEventListener("change",()=>{if(select.value)active=select;refresh()});
  platform.addEventListener("change",refresh);interval.addEventListener("change",refresh);
  // Original document has its own DOMContentLoaded callback; run after it.
  if(document.readyState==="loading"||document.readyState==="interactive")
    window.addEventListener("DOMContentLoaded",refresh,{once:true});
  refresh();
  return refresh;
}

export function simplifyStrategies(){
  const section=document.getElementById("threshold")?.closest("section");
  if(!section)return {selected:()=>[],setDisabled:()=>{}};
  for(const node of [...section.children]){
    if(!node.matches("h3,.checks"))node.style.display="none";
  }
  const checks=section.querySelector(".checks");
  const legacyLabel=document.createElement("label");legacyLabel.className="check";
  const legacyInput=document.createElement("input");legacyInput.type="checkbox";
  legacyLabel.append(legacyInput,"BT5AB القديم");checks.append(legacyLabel);
  const labels=[...checks.querySelectorAll("label")];
  const defaults=["BT5AB القديم"];
  let initial=defaults;
  try {const saved=JSON.parse(localStorage.getItem("bt5ab-strategies-v2"));if(Array.isArray(saved))initial=saved;} catch {}
  const selected=()=>labels.filter(l=>l.querySelector("input").checked).map(l=>l.textContent.trim());
  function sync(){
    const names=selected();
    const counter=document.getElementById("strategyCount");
    if(counter){counter.textContent=String(names.length).padStart(2,"0");const em=counter.parentElement?.querySelector("em");if(em)em.textContent="المؤشرات المختارة";}
    try{localStorage.setItem("bt5ab-strategies-v2",JSON.stringify(names));}catch{}
  }
  for(const label of labels){
    const input=label.querySelector("input");
    input.checked=initial.includes(label.textContent.trim());input.disabled=false;
    input.style.display="";input.removeAttribute("onchange");input.addEventListener("change",sync);
  }
  sync();
  return {selected,setDisabled(disabled){for(const label of labels)label.querySelector("input").disabled=disabled;}};
}

export function renderMarketCandles(data){
  const box=document.getElementById("chartFrame"), frame=document.getElementById("tvChart");
  if(!box||!frame||!Array.isArray(data?.candles)||data.candles.length<2)return;
  const rows=data.candles.filter(c=>[c.open,c.high,c.low,c.close].every(Number.isFinite));
  if(rows.length<2)return;
  box.querySelector("#bt5abDataChart")?.remove();
  const canvas=document.createElement("canvas");canvas.id="bt5abDataChart";
  canvas.setAttribute("role","img");canvas.setAttribute("aria-label",data.symbol+" - "+data.source+" - closed candles");
  canvas.style.cssText="display:block;width:100%;height:320px;background:#0b1118";
  box.append(canvas);box.style.display="block";frame.style.display="none";
  const w=Math.max(300,box.clientWidth),h=320,dpr=Math.min(2,window.devicePixelRatio||1);
  canvas.width=w*dpr;canvas.height=h*dpr;
  const ctx=canvas.getContext("2d");ctx.scale(dpr,dpr);
  const lo=Math.min(...rows.map(c=>c.low)),hi=Math.max(...rows.map(c=>c.high));
  const span=hi-lo||Math.max(hi*.0001,.000001);
  const left=10,right=70,top=46,bottom=34,pw=w-left-right,ph=h-top-bottom;
  const y=x=>top+(hi-x)/span*ph;
  ctx.fillStyle="#dce7f5";ctx.font="13px sans-serif";ctx.fillText(data.symbol+" · "+data.interval+" · "+data.source+(data.stale?" · STALE":""),10,21);
  ctx.strokeStyle="#283442";ctx.fillStyle="#aab9cb";ctx.font="11px sans-serif";
  for(let i=0;i<=4;i++){const v=lo+span*i/4, yy=y(v);ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(w-right,yy);ctx.stroke();ctx.fillText(v.toFixed(hi>20?3:5),w-right+4,yy+4);}
  const dx=pw/rows.length;
  rows.forEach((c,i)=>{const x=left+(i+.5)*dx, color=c.close>=c.open?"#32d799":"#f06b71";ctx.strokeStyle=color;ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x,y(c.high));ctx.lineTo(x,y(c.low));ctx.stroke();ctx.fillRect(x-dx*.3,Math.min(y(c.open),y(c.close)),Math.max(1,dx*.6),Math.max(1,Math.abs(y(c.open)-y(c.close))));});
  ctx.fillStyle="#aab9cb";ctx.fillText(rows.at(0).datetime.slice(11,16)+" UTC",left,h-10);ctx.fillText(rows.at(-1).datetime.slice(11,16)+" UTC",w-right-55,h-10);
  const caption=box.nextElementSibling;
  if(caption?.tagName==="P")caption.textContent=data.source+" · "+data.symbol+" · "+(data.platform?data.platform+" — مصدر خارجي غير رسمي":"أسعار Forex العامة، ليست أسعار الوسيط")+(data.stale?" · البيانات قديمة":"");
}
