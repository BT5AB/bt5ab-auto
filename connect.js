import {practice,requestFor} from "./deriv.js";
const by=id=>document.getElementById(id);
const {app,token,link,login,panel,account,asset,side,minutes,quote,buy,status}=
 Object.fromEntries("app token link login panel account asset side minutes quote buy status".split(" ").map(k=>[k,by(k)]));
let credentials,deadline=0,busy=false;
function clearSession(){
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
