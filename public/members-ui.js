import {PO_OTC_PAIRS,QX_REFERENCE_OTC} from "./pairs.js";
import {chartModel,renderMarketCandles} from "./chart-sync.js";
const $=id=>document.getElementById(id);
function markMenu(){
 const links=[...$("memberNav").querySelectorAll("a")];
 const chosen=links.find(a=>a.getAttribute("href")===location.hash)||links[0];
 for(const link of links){if(link===chosen)link.setAttribute("aria-current","location");else link.removeAttribute("aria-current");}
}
window.addEventListener("hashchange",markMenu);
markMenu();
const strategies=["BT5AB القديم","RSI","MACD","EMA 20/50","Bollinger","Price Action","الذئب المنفرد"];
const adminPage=new URLSearchParams(location.search).get("admin")==="1";
let mode=adminPage?"admin":"login",page="auth",current=null,dirty=false,requesting=false;
const realPending=m=>Boolean(m?.execution?.realHistory?.some(t=>["sending","pending","open","not_found"].includes(t.result)));
const lockedSession=m=>Boolean(m?.running||m?.history.some(t=>t.result==="pending")||realPending(m));
const labels={pending:"بانتظار التفعيل",approved:"مفعّل",rejected:"مرفوض",win:"فوز افتراضي",loss:"خسارة افتراضية",draw:"تعادل",unverified:"غير متحقق"};
const usd=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
const fmt=n=>usd.format(Number(n));
const shortDate=n=>new Date(n).toLocaleString("ar",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});
const available=()=> $("platform").value==="Pocket Option"?PO_OTC_PAIRS:QX_REFERENCE_OTC;
async function api(path, data){
 const r=await fetch("/api/members"+path,{method:data===undefined?"GET":"POST",...(data===undefined?{}:{headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}),cache:"no-store"});
 const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||"تعذر الاتصال"),{status:r.status});return d;
}
function show(name){if(name!=="dashboard"&&page==="dashboard")resetChart();page=name;for(const x of ["auth","pending","dashboard","admin"])$(x).hidden=x!==name;$("logout").hidden=name==="auth";$("roleSwitch").hidden=!adminPage&&name!=="auth";}
function tab(name){mode=name;for(const t of ["login","register","admin"])$(t+"Tab").setAttribute("aria-selected",String(name===t));$("idField").hidden=name==="admin";$("memberId").required=name!=="admin";$("password").minLength=name==="admin"?12:8;$("password").autocomplete=name==="register"?"new-password":"current-password";$("passLabel").firstChild.textContent=name==="admin"?"كلمة مرور الإدارة":"كلمة المرور";$("authSubmit").textContent=name==="register"?"إرسال طلب التفعيل":"دخول";$("authError").textContent="";}
$("roleSwitch").href=adminPage?"/":"/?admin=1";
$("roleSwitch").textContent=adminPage?"دخول الأعضاء":"لوحة الإدارة";
if(adminPage){$("authTitle").textContent="لوحة إدارة الأعضاء";$("authIntro").textContent="أدخل كلمة مرور الإدارة الخاصة بك فقط.";$("loginTab").hidden=true;$("registerTab").hidden=true;$("adminTab").hidden=false;tab("admin");}
for(const t of ["login","register","admin"])$(t+"Tab").onclick=()=>{if(t==="admin"&&!adminPage){location.href="/?admin=1";return;}tab(t);};
$("authForm").onsubmit=async e=>{e.preventDefault();$("authSubmit").disabled=true;try{await api(mode==="admin"?"/admin-login":"/"+mode,mode==="admin"?{password:$("password").value}:{id:$("memberId").value,password:$("password").value});$("password").value="";await loadSession();}catch(e){$("authError").textContent=e.message;}finally{$("authSubmit").disabled=false;}};
$("logout").onclick=async()=>{try{await api(adminPage?"/admin-logout":"/logout",{});current=null;dirty=false;show("auth");}catch(e){alert(e.message);}};
function checkbox(val,checked){const label=document.createElement("label");label.className="choice";const input=document.createElement("input");input.type="checkbox";input.value=val;input.checked=checked;const text=document.createElement("span");text.textContent=val;label.append(input,text);return label;}
const picked=id=>[...$(id).querySelectorAll("input:checked")].map(x=>x.value);
function updatePairs(selected){$("pairs").replaceChildren(...available().map(p=>checkbox(p,selected.includes(p))));filterPairs();lockPairs();}
function filterPairs(){const q=$("pairSearch").value.toUpperCase();for(const l of $("pairs").children)l.hidden=!l.textContent.toUpperCase().includes(q);}
function lockPairs(){const locked=Boolean(lockedSession(current));$("pairCount").textContent=picked("pairs").length+" / "+available().length;$("allPairs").disabled=locked;for(const i of $("pairs").querySelectorAll("input"))i.disabled=locked;}
function preview(){const n=Number($("multipliers").value),s=Number($("stake").value);$("stakePreview").textContent=Array.from({length:n+1},(_,i)=>fmt(s*2**i)).join(" → ");}
function applySettings(s){$("platform").value=s.platform;$("startBalance").value=s.balance;for(const k of ["stake","multipliers","takeProfit","stopLoss"])$(k).value=s[k];$("strategies").replaceChildren(...strategies.map(x=>checkbox(x,s.strategies.includes(x))));updatePairs(s.pairs);preview();dirty=false;}
function config(){return {platform:$("platform").value,pairs:picked("pairs"),strategies:picked("strategies"),stake:Number($("stake").value),multipliers:Number($("multipliers").value),balance:Number($("startBalance").value),takeProfit:Number($("takeProfit").value),stopLoss:Number($("stopLoss").value)};}
$("settings").oninput=()=>{dirty=true;$("settingsMessage").textContent="تغييرات غير محفوظة";preview();};
$("platform").onchange=()=>updatePairs([]);
$("pairSearch").oninput=e=>{e.stopPropagation();filterPairs();};
$("pairs").onchange=lockPairs;
$("allPairs").onclick=()=>{
 if(lockedSession(current))return;
 updatePairs(available());
 dirty=true;
 $("settingsMessage").textContent="تغييرات غير محفوظة";
};
function row(values){const tr=document.createElement("tr");for(const [text,cls] of values){const td=document.createElement("td");td.textContent=text;if(cls)td.className=cls;tr.append(td);}return tr;}
function render(m,force=false){
 const prior=current;current=m;
 if(m.status!=="approved"){show("pending");$("pendingId").textContent=m.id;$("pendingText").textContent=m.status==="rejected"?"تم رفض طلب التفعيل أو إلغاء وصولك.":"تم إرسال طلبك إلى الإدارة. بعد الموافقة ستظهر إعداداتك.";return;}
 rememberSettings(m);
 const fresh=page!=="dashboard";show("dashboard");$("account").textContent=m.id;
 if(force||fresh||(!dirty&&JSON.stringify(prior?.settings)!==JSON.stringify(m.settings)))applySettings(m.settings);
 $("runningState").textContent=m.running?"قيد التحليل":"متوقف";$("runningState").classList.toggle("off",!m.running);
 $("notice").textContent=m.notice==="بانتظار موافقة الإدارة"?"الحساب مفعّل — جاهز للتشغيل":m.notice;$("balance").textContent=fmt(m.settings.balance+m.net);$("net").textContent=fmt(m.net);$("net").className=m.net<0?"bad":"good";
 const completed=m.history.filter(t=>["win","loss","draw"].includes(t.result));$("count").textContent=completed.length;$("resultsCount").textContent=completed.filter(t=>t.result==="win").length+" / "+completed.filter(t=>t.result==="loss").length;
 $("history").replaceChildren(...m.history.map(t=>row([[shortDate(t.openedAt)], [t.symbol],[t.direction,t.direction==="CALL"?"good":"bad"],[fmt(t.stake)],[t.payoutPercent+"%"],[labels[t.result]||"بانتظار التسوية",t.result==="win"?"good":t.result==="loss"?"bad":"pending"],[t.pnl===null?"—":fmt(t.pnl),t.pnl<0?"bad":"good"]])));
 $("historyEmpty").hidden=m.history.length>0;
 syncChart();renderRadar();
 const locked=lockedSession(m);
 for(const x of $("settings").querySelectorAll("input,select,button"))x.disabled=locked;
 lockPairs();$("start").disabled=locked||requesting;$("stop").disabled=!m.running||m.execution?.mode==="real"||requesting;renderReal();
}

const radarLabels={"otc-unavailable":"المصدر غير متاح","otc-key-or-plan":"المفتاح أو الخطة غير متاحة",limit:"حد الطلبات","payout-low":"عائد منخفض","payout-unavailable":"العائد غير متحقق","otc-closed":"مغلق","otc-data-unavailable":"بيانات غير متاحة",waiting:"انتظار توافق","paper-copy":"تم اختيار فرصة",candidate:"فرصة غير مختارة",duplicate:"تم فحص الشمعة"};
function renderRadar(){
 if(!current||page!=="dashboard")return;
 const active=current.execution?.mode==="real"?current.execution.realHistory?.find(t=>["sending","pending","open","not_found"].includes(t.result)):current.history.find(t=>t.result==="pending"),now=Date.now(),radar=current.radar||{};
 $("activeTrade").textContent=active&&current.execution?.mode==="real"?(active.symbol+" · "+(active.direction==="CALL"?"صعود":"هبوط")+" · "+(active.result==="open"?"صفقة مؤكدة":"طلب غير مؤكد")):active?(active.symbol+" · "+(active.direction==="CALL"?"صعود":"هبوط")+" · "+(now<active.openedAt?"فرصة محاكاة مجدولة":now<active.expiresAt?"صفقة افتراضية قيد الاختبار":"بانتظار التسوية")):"لا توجد صفقة افتراضية مفتوحة";
 $("radarTime").textContent=active?(active.expiresAt?"الانتظار حتى "+shortDate(active.expiresAt)+" — لا فرص جديدة قبل التسوية":"بانتظار تأكيد المنفّذ — لا فرص جديدة"):current.running?"جارٍ فحص الأصول بالتناوب":"الرادار متوقف";
 $("radarList").replaceChildren(...current.settings.pairs.map(pair=>{const r=radar[pair],fresh=r&&now-r.observedAt<=60000;const tr=row([[pair],[fresh&&r.payout!==null?r.payout+"%":"—"],[r?(fresh?(radarLabels[r.status]||"انتظار"):"البيانات قديمة"):"لم يُفحص بعد"],[r?shortDate(r.observedAt):"—"]]);const b=document.createElement("button");b.className="chart-pair";b.textContent=pair;b.setAttribute("aria-pressed",String(pair===chartPair));b.onclick=()=>{selectChart(pair);renderRadar();$("chartDesk").scrollIntoView({block:"start"});};tr.firstChild.replaceChildren(b);return tr;}));
}


let chartPair="",chartPlatform="",chartReference=false,chartVersion=0,chartBusy=false,lastChartKey="",lastChartAt=0,lastActiveId="";
function resetChart(){
 chartVersion++;chartPair="";chartPlatform="";chartReference=false;lastChartKey="";lastChartAt=0;lastActiveId="";chartBusy=false;
 $("tvChart").src="about:blank";$("tvChart").hidden=true;$("chartFrame").querySelector("#bt5abDataChart")?.remove();$("chartPlaceholder").hidden=false;
}
function chartPlaceholder(message){
 $("chartFrame").querySelector("#bt5abDataChart")?.remove();$("tvChart").hidden=true;$("tvChart").src="about:blank";$("chartPlaceholder").hidden=false;$("chartPlaceholder").textContent=message;
}
function selectChart(pair){
 if(!current?.settings.pairs.includes(pair))return;
 chartVersion++;chartBusy=false;chartPair=pair;chartPlatform=current.settings.platform;chartReference=false;lastChartKey="";lastChartAt=0;
 $("chartPair").textContent=chartPair+" · "+chartPlatform+" · 1 MIN";
 $("chartReference").textContent="عرض Forex المرجعي";$("chartReference").setAttribute("aria-pressed","false");
 $("chartReference").disabled=!chartModel(chartPlatform,pair.replace(/ OTC$/,""),"1min").chartUrl;
 $("chartRefresh").disabled=Boolean(lockedSession(current));chartPlaceholder("بانتظار شموع OTC للزوج "+pair);
 $("chartCaption").textContent="شمعات دقيقة واحدة من مصدر OTC خارجي، عند توفرها.";
 void fetchChart();
}
function syncChart(){
 const s=current.settings,active=(current.execution?.mode==="real"?current.execution.realHistory?.find(t=>["sending","pending","open","not_found"].includes(t.result)):current.history.find(t=>t.result==="pending"));
 const activeKey=active?String(active.id||active.symbol+active.openedAt):"";
 const next=activeKey&&activeKey!==lastActiveId&&s.pairs.includes(active.symbol)?active.symbol:!s.pairs.includes(chartPair)||chartPlatform!==s.platform?s.pairs[0]:chartPair;
 lastActiveId=activeKey;
 if(next&&(next!==chartPair||chartPlatform!==s.platform))selectChart(next);
 else if(!chartReference&&Date.now()-lastChartAt>=10000)void fetchChart();
 $("chartRefresh").disabled=chartReference||chartBusy||Boolean(lockedSession(current));
}
async function fetchChart(refresh=false){
 if(page!=="dashboard"||!chartPair||chartReference||chartBusy)return;
 const version=chartVersion;chartBusy=true;lastChartAt=Date.now();$("chartRefresh").disabled=true;
 try{
  const result=await api(refresh?"/chart/refresh":"/chart?symbol="+encodeURIComponent(chartPair),refresh?{symbol:chartPair}:undefined);
  if(version!==chartVersion||page!=="dashboard"||result.symbol!==chartPair||result.platform!==chartPlatform)return;
  const data=result.data;
  if(!data?.candles?.length){chartPlaceholder("لا توجد شموع OTC متاحة الآن لهذا الزوج.");$("chartCaption").textContent="يمكنك طلب تحديث عند توقف الاختبار. لن تُعرض أسعار بديلة على أنها OTC.";return;}
  const key=data.symbol+":"+data.lastCandle.datetime+":"+data.stale;
  if(key!==lastChartKey||!$("chartFrame").querySelector("#bt5abDataChart")){$("chartPlaceholder").hidden=true;renderMarketCandles(data);lastChartKey=key;}
 }catch(e){if(version===chartVersion)$("chartCaption").textContent=e.message;}
 finally{if(version===chartVersion){chartBusy=false;$("chartRefresh").disabled=chartReference||Boolean(lockedSession(current));}}
}
$("chartRefresh").onclick=()=>fetchChart(true);
$("chartReference").onclick=()=>{
 if(!chartPair)return;
 if(chartReference){selectChart(chartPair);return;}
 const pair=chartPair.replace(/ OTC$/,""),model=chartModel(chartPlatform,pair,"1min");
 if(!model.chartUrl)return;
 chartVersion++;chartBusy=false;chartReference=true;lastChartKey="";
 $("chartFrame").querySelector("#bt5abDataChart")?.remove();$("chartPlaceholder").hidden=true;
 $("tvChart").style.display="";$("tvChart").hidden=false;$("tvChart").src=model.chartUrl;
 $("chartReference").textContent="العودة إلى شارت OTC";$("chartReference").setAttribute("aria-pressed","true");$("chartRefresh").disabled=true;
 $("chartCaption").textContent=pair+" · TradingView — شارت Forex مرجعي فقط، وليس سعر "+chartPlatform+" OTC ولا يُستخدم لتقييم صفقات OTC.";
};

async function loadSession(){try{if(adminPage)renderAdmin(await api("/admin"));else render(await restoreSettings(await api("/me")),true);}catch(e){show("auth");if(e.status!==401&&e.status!==403)$("authError").textContent=e.message;}}

const realLabels={sending:"جارٍ الإرسال",pending:"بانتظار التأكيد",not_found:"لا يوجد تأكيد",open:"صفقة مفتوحة مؤكدة",win:"ربح مؤكد",loss:"خسارة مؤكدة",draw:"تعادل مؤكد",rejected:"طلب مرفوض"};
function renderReal(){
 if(!current||page!=="dashboard")return;
 const x=current.execution||{},has=Boolean(x.available);
 $("realConnection").textContent=has?"منفّذ مهيأ — ينتظر التحقق":"غير مهيأ";
 $("realConnection").classList.toggle("off",!has);
 $("realNotice").textContent=x.mode==="real"?current.notice:has?"يتحقق الخادم من الرصيد والحساب وأوامر الوسيط قبل بدء التنفيذ.":"لا يوجد منفّذ معتمد متصل. لن تُرسل أي صفقة حقيقية.";
 $("realBalance").textContent=x.realBalance===null||x.realBalance===undefined?"—":fmt(x.realBalance);
 $("realNet").textContent=x.realBalance===null||x.realBalance===undefined?"—":fmt(x.realNet||0);
 $("realConfirm").disabled=!has||lockedSession(current)||requesting;
 $("realStart").disabled=!has||lockedSession(current)||requesting||!$("realConfirm").checked;
 $("realStop").disabled=requesting||!current.running||x.mode!=="real";
 $("realHistory").replaceChildren(...(x.realHistory||[]).map(t=>row([[t.symbol],[t.direction,t.direction==="CALL"?"good":"bad"],[fmt(t.stake)],[t.payoutPercent==null?"—":t.payoutPercent+"%"],[realLabels[t.result]||"غير مؤكد",t.result==="win"?"good":t.result==="loss"?"bad":"pending"],[t.pnl==null?"—":fmt(t.pnl),t.pnl<0?"bad":"good"]])));
 $("realEmpty").hidden=Boolean(x.realHistory?.length);
}
$("realConfirm").onchange=renderReal;
$("realStart").onclick=async()=>{
 if(requesting||!$("realConfirm").checked||!$("settings").reportValidity())return;
 if(!confirm("تشغيل التداول الحقيقي يعرّض أموالك للخسارة. هل تؤكد تشغيل حسابك وفق إعداداتك؟"))return;
 busy(true);
 let error;try{if(dirty)await save();render(await api("/start-real",{confirmed:true}),true);$("realConfirm").checked=false;}catch(e){error=e.message;}finally{busy(false);if(error)$("realNotice").textContent=error;}
};
$("realStop").onclick=async()=>{busy(true);let error;try{render(await api("/stop",{}));}catch(e){error=e.message;}finally{busy(false);if(error)$("realNotice").textContent=error;}};

function busy(on){requesting=on;$("start").disabled=on||lockedSession(current);$("stop").disabled=on||!current?.running||current?.execution?.mode==="real";renderReal();}
const settingsKey = id => "bt5ab:confirmed-settings:" + id;
function rememberSettings(member){
 if(!member.settingsSaved)return;
 try{localStorage.setItem(settingsKey(member.id),JSON.stringify(member.settings));}catch{}
}
async function restoreSettings(member){
 if(member.status!=="approved"||member.settingsSaved||lockedSession(member))return member;
 let backup;
 try{backup=JSON.parse(localStorage.getItem(settingsKey(member.id)));}catch{return member;}
 if(!backup)return member;
 try{return await api("/settings/restore",backup);}catch{return member;}
}
async function save(){const d=await api("/settings",config());dirty=false;render(d,true);$("settingsMessage").textContent="تم الحفظ";}
$("settings").onsubmit=async e=>{e.preventDefault();if(requesting)return;busy(true);try{await save();}catch(e){$("settingsMessage").textContent=e.message;}finally{busy(false);}};
$("start").onclick=async()=>{if(requesting||!$("settings").reportValidity())return;busy(true);try{if(dirty)await save();render(await api("/start",{}),true);}catch(e){$("notice").textContent=e.message;}finally{busy(false);}};
$("stop").onclick=async()=>{busy(true);try{render(await api("/stop",{}));}catch(e){$("notice").textContent=e.message;}finally{busy(false);}};
$("refresh").onclick=loadSession;
function renderAdmin(members){show("admin");$("members").replaceChildren(...members.map(m=>{const tr=row([[m.id],[labels[m.status]||m.status,m.status==="approved"?"good":m.status==="rejected"?"bad":"pending"],[shortDate(m.createdAt)]]);const td=document.createElement("td");for(const [status,text] of [["approved","تفعيل"],["rejected","رفض / إلغاء"],["pending","تعليق"]]){const b=document.createElement("button");b.textContent=text;b.disabled=m.status===status;b.style.marginInlineEnd="5px";b.onclick=async()=>{b.disabled=true;try{renderAdmin(await api("/admin/activate",{id:m.id,status}));}catch(e){$("adminError").textContent=e.message;b.disabled=false;}};td.append(b);}tr.append(td);return tr;}));$("membersEmpty").hidden=members.length>0;}
$("adminRefresh").onclick=async()=>{try{renderAdmin(await api("/admin"));}catch(e){$("adminError").textContent=e.message;}};
setInterval(async()=>{if(requesting||document.hidden||!["dashboard","pending"].includes(page))return;try{render(await api("/me"));}catch(e){if(e.status===401)show("auth");}},5000);
loadSession();


$("checkDemo").onclick=async()=>{
 const button=$("checkDemo");
 const status=$("demoAccountStatus");
 button.disabled=true;
 status.textContent="جارٍ التحقق من حساب الوسيط…";
 try{
  const account=await api("/demo-account");
  status.textContent=account.platform+" · Demo · "+account.brokerAccountId+" · الرصيد "+fmt(account.balance);
 }catch(error){
  status.textContent=error.message;
 }finally{
  button.disabled=false;
 }
};

$("checkAlpacaPaper").onclick=async()=>{
 const button=$("checkAlpacaPaper");
 const status=$("alpacaPaperStatus");
 button.disabled=true;
 status.textContent="جارٍ قراءة رصيد Alpaca Paper…";
 try{
  const account=await api("/alpaca-paper-account");
  status.textContent="الرصيد النقدي التجريبي لدى Alpaca "+fmt(account.balance);
 }catch(error){
  status.textContent=error.message;
 }finally{
  button.disabled=false;
 }
};

function showAlpacaSession(session){
 const last=session.history[0];
 const receipt=last?.exitStatus||last?.entryStatus;
 $("alpacaSessionStatus").textContent=(session.running?"قيد التشغيل · ":"متوقف · ")+
  session.notice+(session.lastCheckedAt?" · آخر فحص "+shortDate(session.lastCheckedAt):"")+(session.active?" · أمر قيد المتابعة "+(session.active.symbol||"BTC/USD"):"")+(receipt?" · آخر حالة في Alpaca "+receipt:"");
}
async function updateAlpacaSession(action){
 try{
  showAlpacaSession(await api("/alpaca-paper-"+(action||"session"),action?{}:undefined));
 }catch(error){
  if(action)$("alpacaSessionStatus").textContent=error.message;
 }
}
$("startAlpacaPaper").onclick=()=>updateAlpacaSession("start");
$("stopAlpacaPaper").onclick=()=>updateAlpacaSession("stop");
setInterval(()=>{if(page==="dashboard"&&!document.hidden)void updateAlpacaSession();},10000);

$("checkRealBalance").onclick=async()=>{
 const button=$("checkRealBalance");
 const status=$("realBalanceStatus");
 button.disabled=true;
 status.textContent="جارٍ قراءة الرصيد الحقيقي من الوسيط…";
 try{
  const account=await api("/real-balance");
  status.textContent=account.platform+" · الرصيد الحقيقي "+fmt(account.balance);
 }catch(error){
  status.textContent=error.message;
 }finally{
  button.disabled=false;
 }
};
