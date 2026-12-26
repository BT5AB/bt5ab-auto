const el=id=>document.getElementById(id);
let timer,version=0;
async function run(action){
 const v=++version;
 clearTimeout(timer);
 try{
 const r=await fetch('/member/'+action,{method:'POST',headers:{'X-BT5':'1'},cache:'no-store',signal:AbortSignal.timeout(40000)});
 const data=await r.json();
 if(v!==version)return;
 el('login').hidden=data.error!=='login';
 el('start').hidden=!data.account||data.active;
 el('stop').hidden=!data.active;
 el('logout').hidden=!data.account;
 el('info').textContent=data.error==='config'?'بانتظار تسجيل التطبيق لدى Deriv من صاحب الخدمة. لا يلزمك إدخال أي رمز.':
 data.error?(location.search?'تعذر الربط. تحقق من حساب Options التجريبي بالدولار.':'إذا ما فتحت صفحة الدخول، افتح الرابط من قائمة المتصفح في Chrome.'):
 [data.account,data.active?'النسخ يعمل':'النسخ متوقف',data.count+' / 5',data.message].filter(Boolean).join(' · ');
 if(data.active)timer=setTimeout(()=>run('poll'),2000);
 }catch{if(v===version)el('info').textContent='الاتصال غير مؤكد. راجع سجل Deriv ثم أعد تحميل الصفحة.'}
}
for(const id of ['start','stop','logout'])el(id).onclick=()=>run(id);
el('login').onclick=()=>{
 el('info').textContent='جارٍ فتح Deriv… إذا لم تفتح الصفحة، اختر فتح في Chrome من قائمة المتصفح.';
};
window.addEventListener('pageshow',e=>{if(e.persisted)run('status')});
run('status');
