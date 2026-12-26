import {practice,requestFor,signalOrder} from "./deriv.js";
const by=id=>document.getElementById(id);
const {app,token,link,login,panel,account,asset,side,minutes,quote,buy,status}=
 Object.fromEntries("app token link login panel account asset side minutes quote buy status".split(" ").map(k=>[k,by(k)]));
let credentials,deadline=0,busy=false;
function clearSession(){
  active=null;
  credentials=null;
  token.value=app.value="";
  account.replaceChildren();
  panel.hidden=true;
  login.hidden=false;
  status.textContent="انتهت الجلسة المحلية.";
}
window.onpagehide=clearSession;
by("exit").onclick=()=>location.reload();
link.onclick=async()=>{
  if(!app.value.trim()||!token.value.trim())return status.textContent="أدخل معرّف التطبيق والرمز.";
  link.disabled=true;
  const auth={appId:app.value.trim(),token:token.value.trim()};
  token.value="";
  status.textContent="جارٍ التحقق من Deriv…";
  try{
    const res=await fetch("https://api.derivws.com/trading/v1/options/accounts",{
      headers:{"Deriv-App-ID":auth.appId,Authorization:"Bearer "+auth.token},
      redirect:"error",credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(10000)});
    if(!res.ok)throw Error();
    const {data}=await res.json();
    const demos=data.filter(a=>a.account_type==="demo"&&a.status==="active"&&a.currency==="USD");
    if(!demos.length)return status.textContent="لم نجد حساب Options تجريبياً نشطاً بالدولار.";
    account.replaceChildren(...demos.map(a=>new Option(a.account_id+" · $"+a.balance,a.account_id)));
    credentials=auth;
    login.hidden=true;
    panel.hidden=false;
    status.textContent="تم التحقق من الحساب. اختر السوق والاتجاه لطلب عرض فقط.";
  }catch{status.textContent="تعذر التحقق. راجع الاتصال ومعرّف تطبيق PAT وصلاحيات الرمز.";}
  finally{link.disabled=false;}
};
panel.onchange=()=>{buy.disabled=true;deadline=0;status.textContent="اطلب عرضاً للإعدادات الجديدة.";};
async function run(confirm){
  if(busy||!credentials)return;
  if(!asset.value||!side.value)return status.textContent="اختر السوق والاتجاه.";
  if(confirm&&(buy.disabled||Date.now()>deadline))return panel.onchange();
  const request=requestFor(asset.value,side.value,Number(minutes.value),100);
  const accountId=account.value;
  if(confirm&&!window.confirm([accountId,asset.value,side.value,minutes.value+" د","تنفيذ عقد واحد بدولار تجريبي بسعر جديد بعائد بين 85٪ و92٪؟"].join(" • ")))return;
  busy=true;
  buy.disabled=true;
  const controls=[account,asset,side,minutes,quote];
  controls.forEach(c=>c.disabled=true);
  status.textContent="جارٍ التحقق من العقد…";
  let reserved=false;
  try{
    const result=await practice({...credentials,accountId,request,confirm,
      reserve:()=>navigator.locks.request("bt5-demo",()=>{
        const key="bt5-demo-lock";
        if(Date.now()<Number(localStorage.getItem(key)))return false;
        localStorage.setItem(key,String(Date.now()+320000));
        return reserved=true;
      })});
    if(result.submitted){
      status.textContent="أكدت Deriv العقد التجريبي رقم "+result.contractId+" • راجع سجل المنصة للنتيجة والرصيد.";
      return;
    }
    status.textContent="صافي العائد عند الربح "+result.quote.netPct+"٪ • لم يُرسل أمر. "+(result.quote.eligible?"ضمن النطاق":"خارج النطاق")+" • يُعاد فحص السعر عند التنفيذ.";
    deadline=Date.now()+30000;
    buy.disabled=!result.quote.eligible;
  }catch(e){
    status.textContent=reserved?"التنفيذ غير مؤكد. راجع سجل Deriv قبل أي محاولة أخرى.":
      e.message==="previous attempt pending"?"هناك محاولة سابقة. راجع السجل وانتظر حتى تنتهي مهلة الحماية (٣٢٠ ثانية).":
      "لم يُرسل أمر. تحقق من السوق والرصيد والصلاحيات والعائد المطلوب.";
  }finally{busy=false;controls.forEach(c=>c.disabled=false);}
}
quote.onclick=()=>run(false);
buy.onclick=()=>run(true);

let active=null;
const arm=by("arm"),stop=by("stop");
function finish(message){
 active=null;
 busy=false;
 arm.hidden=false;
 stop.hidden=true;
 for(const c of [account,asset,side,minutes,quote])c.disabled=false;
 status.textContent=message;
}
stop.onclick=()=>finish("توقف الانتظار. لم يتم إرسال أمر.");
arm.onclick=async()=>{
 if(busy||!credentials)return;
 if(active)return;
 if(!navigator.locks)return finish("افتح في Chrome لتفعيل حماية التكرار.");
 const accountId=account.value;
 if(!window.confirm("نسخ إشارة جديدة واحدة تلقائياً على الحساب التجريبي "+accountId+"؟ دولار واحد لمدة ٥ دقائق بعائد ٨٥–٩٢٪. قد تخسر الدولار التجريبي."))return;
 const session=active={start:Date.now()};
 busy=true;
 arm.hidden=true;
 stop.hidden=false;
 for(const c of [account,asset,side,minutes,quote,buy])c.disabled=true;
 const current=()=>active===session&&Date.now()-session.start<900000;
 let reserved=false;
 try{
  while(current()){
   status.textContent="بانتظار إشارة جديدة من الماسح • "+Math.ceil((session.start+900000-Date.now())/1000)+" ث";
   const res=await fetch("/radar",{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(7000)});
   if(!res.ok)throw Error("offline");
   const {history,time}=await res.json();
   if(!current())break;
   if(!(Math.abs(time-Date.now())<5000))throw Error("clock");
   const q=history[0];
   if(q&&Date.parse(q.observedAt)>session.start){
    signalOrder(q,session.start);
    status.textContent="التحقق من عرض جديد • "+q.symbol+" "+q.direction;
    const result=await practice({...credentials,accountId,request:q,signalAfter:session.start,confirm:true,
     reserve:()=>navigator.locks.request("bt5-demo",()=>{
      if(!current()||Date.now()<Number(localStorage.getItem("bt5-demo-lock")))return false;
      signalOrder(q,session.start);
      localStorage.setItem("bt5-demo-lock",String(Date.now()+320000));
      reserved=true;
      stop.hidden=true;
      status.textContent="جارٍ إرسال الطلب والتحقق من الرد";
      return true;
     })});
    if(active===session)finish("أكدت Deriv العقد التجريبي "+result.contractId+" • "+q.symbol+" "+q.direction+" • "+result.quote.netPct+"٪. توقف النسخ.");
    return;
   }
   await new Promise(resolve=>setTimeout(resolve,1500));
  }
  if(active===session)finish("انتهت مهلة الانتظار بلا تنفيذ.");
 }catch(e){
  if(active===session)finish(reserved?"تعذر تأكيد التنفيذ. راجع سجل المنصة قبل أي محاولة أخرى.":
   e.message==="portfolio"?"يوجد عقد مفتوح أو تعذر التحقق من العقود. توقف النسخ.":
   e.message==="clock"?"تحقق من ساعة جهازك. توقف النسخ.":
   "توقف النسخ دون إرسال أمر. راجع الاتصال والصلاحيات وحداثة الإشارة والعائد ومهلة حماية التكرار.");
 }
};
