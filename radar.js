const el=id=>document.getElementById(id);
let audio,last,expiry;
function beep(){
 const osc=audio.createOscillator(),gain=audio.createGain();
 gain.gain.value=.07;
 osc.connect(gain).connect(audio.destination);
 osc.start();osc.stop(audio.currentTime+.25);
}
el('bell').onclick=async()=>{
 if(audio){audio.close();audio=null;el('bell').textContent='تفعيل الصوت';return}
 audio=new AudioContext();await audio.resume();beep();el('bell').textContent='إيقاف الصوت';
};
function describe(q){
 return [new Date(q.observedAt).toLocaleTimeString('ar'),q.name,q.symbol,q.direction==='CALL'?'صعود ↑':'هبوط ↓',q.netPct+'%'].join(' · ');
}
async function update(){
 try{
  const start=performance.now();
  const data=await (await fetch('/radar',{cache:'no-store',signal:AbortSignal.timeout(7000)})).json();
  const {history,latest:s,time,next,busy}=data;
  const q=history[0],left=q?10000-(time-Date.parse(q.observedAt))-(performance.now()-start):0;
  clearTimeout(expiry);
  el('live').textContent=left>0?describe(q):busy?'جارٍ المسح…':!s?'تعذّر المسح':next-time>60000?'بانتظار الجولة التالية':'لا عرض مطابق مؤكّد';
  if(left>0){
   expiry=setTimeout(()=>el('live').textContent='انتهت حداثة العرض · راجع السجل',left);
   if(audio&&last!==q.observedAt)beep();
   last=q.observedAt;
  }
  el('stats').textContent=(s?'آخر فحص '+new Date(s.at).toLocaleTimeString('ar')+' · فُحص '+s.checked+' من '+s.open+' · تطابق الاتجاه '+s.matches+' · عروض متحققة '+s.quotes:'')+(busy?'':' · الفحص التالي بعد '+Math.max(0,Math.ceil((next-time)/1000))+' ث');
  el('past').replaceChildren(...history.map(row=>{
   const section=document.createElement('section');section.textContent=describe(row);return section;
  }));
 }catch{el('live').textContent='انقطع الاتصال، جارٍ إعادة المحاولة';el('stats').textContent=''}
 setTimeout(update,2000);
}
update();
