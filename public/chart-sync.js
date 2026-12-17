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
      unavailable.style.display="flex";unavailable.textContent=pair?pair+" — شارت "+model.name+" غير متصل":"اختر زوجاً من قسم النسخ لعرض الشارت";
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
