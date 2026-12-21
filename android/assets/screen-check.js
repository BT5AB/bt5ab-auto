// One-shot inspection of visible labels only. No form values, identifiers,
// session data, coordinates, or page text leave the web page.
(()=>{
 'use strict';
 if(location.origin!=='https://quotex.com'||!/^\/(?:[a-z]{2}\/)?(?:demo-trade|trade|trade-room)(?:\/|$)/.test(location.pathname))return null;
 if(document.querySelector('input[type=password],input[type=email]'))return null;
 const visible=el=>{
   const rect=el.getBoundingClientRect();
   if(rect.width<1||rect.height<1||rect.top>=innerHeight||rect.left>=innerWidth||rect.bottom<=0||rect.right<=0)return false;
   for(let p=el;p;p=p.parentElement){
     const style=getComputedStyle(p);
     if(style.display==='none'||style.visibility!=='visible'||Number(style.opacity)===0||p.getAttribute('aria-hidden')==='true')return false;
   }
   return true;
 };
 const tidy=t=>t.replace(/[\u200e\u200f\u061c]/g,'').replace(/\s+/g,' ').trim()
    .replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).toLowerCase();
 const controls='button,a,[role=button]';
 const seen={demo:false,real:false,otc:false,amountLabel:false,timeLabel:false,minuteLabel:false};
 const up=new Set(),down=new Set();
 for(const el of document.querySelectorAll('button,a,[role=button],span,div,label,b,p,strong,small')){
  if(el.closest('form,input,textarea,[contenteditable=true],script,style'))continue;
  const labels=[el.getAttribute('aria-label')||''];
  for(const item of el.childNodes)if(item.nodeType===3&&item.length<=56)labels.push(item.data);
  for(const v of labels){
   const word=tidy(v);
   if(!word||word.length>56||!visible(el))continue;
   if(/^(?:demo(?: account)?|practice(?: account)?|(?:ال)?حساب (?:ال)?تجريبي|تجريبي)$/.test(word))seen.demo=true;
   if(/^(?:(?:live|real)(?: account)?|(?:ال)?حساب (?:ال)?حقيقي|حقيقي)$/.test(word))seen.real=true;
   if(/^[a-z]{3}\s*\/\s*[a-z]{3}\s*\(?otc\)?$/i.test(word))seen.otc=true;
   if(/^(?:investment|amount|stake|المبلغ|مبلغ الصفقة|الاستثمار)$/.test(word))seen.amountLabel=true;
   if(/^(?:time|expiration|duration|expiry|الوقت|المدة|مدة الصفقة)$/.test(word))seen.timeLabel=true;
   if(/^(?:00:01:00|1 ?min(?:ute)?|60 ?s(?:ec)?|دقيقة واحدة|60 ثانية)$/.test(word))seen.minuteLabel=true;
   const ctrl=el.closest(controls);
   if(!ctrl||ctrl.matches(':disabled,[aria-disabled=true]')||getComputedStyle(ctrl).pointerEvents==='none'||!visible(ctrl))continue;
   const r=ctrl.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
   if(!hit||!ctrl.contains(hit))continue;
   if(/^(?:buy|call|up|higher|صعود|أعلى|اعلى|ارتفاع|شراء)$/.test(word))up.add(ctrl);
   if(/^(?:sell|put|down|lower|هبوط|أسفل|اسفل|انخفاض|بيع)$/.test(word))down.add(ctrl);
  }
 }
 return {...seen,up:Math.min(2,up.size),down:Math.min(2,down.size),overlap:[...up].some(e=>down.has(e))};
})()
