import {choices,openSocket,publicUrl,accountList,checkUrl,balance,positions,runSession,money,validateConfig,history,catalog,label,quote,eligible} from './core.js';
const $=id=>document.getElementById(id);
const text=(id,value)=>$(id).textContent=value;
const show=(id,yes=true)=>$(id).hidden=!yes;
const fmt=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD'});
const modeName=m=>m==='demo'?'تجريبي':'حقيقي';
const el=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e};
const notice=(s,warn=false)=>{text('notice',s);$('notice').classList.toggle('warn',warn)};
function go(id){
 document.querySelectorAll('section').forEach(e=>e.hidden=e.id!==id);
 document.querySelectorAll('[data-tab]').forEach(e=>e.classList.toggle('on',e.dataset.tab===id));
 if(id==='log')logs();window.scrollTo(0,0);
}
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>go(b.dataset.tab);
function bind(id,action){
 $(id).onclick=async()=>{
   $(id).disabled=true;
   try{await action()}catch(e){notice(e.message||'تعذر إتمام العملية',true);window.scrollTo(0,0)}
   finally{$(id).disabled=false}
 };
}
let calls=new Map(),serial=0;
window.returnBT=(id,raw)=>{
 const p=calls.get(id);if(!p)return;
 calls.delete(id);clearTimeout(p.timer);
 try{
   const result=JSON.parse(raw);
   if(result.failure||result.http)throw Error(result.http===403||result.http===401?'تحققي من صلاحية الدخول أو موافقة الإدارة':'فشل الاتصال. أعيدي المحاولة بعد قليل');
   p.resolve(result);
 }catch(e){p.reject(e)}
};
function native(op,data){
 if(!window.BT5AB)return Promise.reject(Error('افتحي النسخة المثبتة على أندرويد'));
 return new Promise((resolve,reject)=>{
  const id=++serial;
  const timer=setTimeout(()=>{calls.delete(id);reject(Error('مهلة الاتصال انتهت'))},26000);
  calls.set(id,{resolve,reject,timer});
  BT5AB.call(id,op,JSON.stringify(data));
 });
}
const randomKey=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
const device=localStorage.device||randomKey();localStorage.device=device;
let owner='';
function team(path,body={}){
 const key=['/join','/next'].includes(path)?device:owner;
 if(!key)throw Error('سجلي دخول الإدارة في تبويب الفريق');
 return native(path,{key,body});
}
function renderTeam({members}){
 show('exitOwner');show('revoke',!!members.length);
 const root=$('devices');root.replaceChildren();
 if(!members.length)root.append(el('p','لا توجد طلبات حالياً'));
 for(const member of members){
  const row=el('div','');row.className='line';
  const code=el('b',member.code);code.dir='ltr';
  const b=el('button',member.allowed?'إلغاء القبول':'موافقة');
  b.onclick=async()=>{
    try{renderTeam(await team('/allow',{code:member.code,allowed:!member.allowed}))}
    catch{notice('تعذر تغيير الموافقة. حدّثي الطلبات',true)}
  };
  row.append(code,b);root.append(row);
 }
}
bind('ownerFile',()=>{
 if(session?.running)throw Error('أوقفي الجلسة قبل فتح الملف');
 window.BT5AB?.ownerFile();
});
window.importOwner=value=>{
 if(!value){notice('اختاري ملف BT5AB-owner.txt الخاص بك',true);window.scrollTo(0,0);return}
 $('owner').value=value;$('login').click();
};
bind('login',async()=>{
 const candidate=$('owner').value.trim()||owner;$('owner').value='';
 if(!candidate)throw Error('أدخلي مفتاح إدارة الفريق');
 const r=await native('/members',{key:candidate,body:{}});
 owner=candidate;renderTeam(r);notice('تم تأكيد صلاحية الإدارة');text('login','تحديث الطلبات');
});
bind('exitOwner',()=>{if(session?.running)session.stop();owner='';$('devices').replaceChildren();show('exitOwner',false);show('revoke',false);text('login','دخول الإدارة');notice('خرجتِ من الإدارة')});
bind('revoke',async()=>{
 if(!confirm('إلغاء جميع موافقات جلسة الفريق؟'))return;
 session?.stop();renderTeam(await team('/stop'));notice('أُلغيت الموافقات. تبقى العقود السابقة في المنصة');
});
bind('join',async()=>{
 const r=await team('/join');
 text('code',r.code+(r.allowed?' · مقبول':' · بانتظار الإدارة'));
 notice(r.allowed?'جهازك مقبول لهذه الجلسة':'قارني رمز الجهاز مع الإدارة');
});
let creds,account,accounts=[],ws,session,store,delta=0,version=0,publicBusy=false,selected=null,pauseCount=0;
let book=[],config;
const now=()=>Date.now()+delta;
const defaults={pairs:['frxEURUSD'],strategies:['RSI','MACD','EMA 20/50'],stake:1,max:1,loss:1,target:0,payout:85,role:'solo'};
function ledger(id){
 const key='orders:'+id;
 const read=()=>JSON.parse(localStorage.getItem(key)||'{"history":[]}');
 const save=patch=>{localStorage.setItem(key,JSON.stringify({...read(),...patch}));logs()};
 return {pending:()=>read().pending,write:pending=>save({pending}),last:()=>read().last,mark:last=>save({last}),
   finish:t=>save({pending:null,history:[t,...read().history].slice(0,100)}),records:()=>read().history};
}
function logs(){
 const list=$('orders');list.replaceChildren();
 const t=store?.pending();
 show('resolve',!!t&&!t.contract);
 text('order',!t?'لا يوجد طلب قيد المتابعة':label(t.symbol)+' · '+(t.contract?'عقد '+t.contract+' بانتظار التسوية':'طلب غير مؤكد'));
 const events=store?[t,...store.records()].filter(Boolean):[];
 if(!events.length)list.append(el('p','لا توجد عقود مسجلة لهذا الحساب'));
 for(const a of events){
   const card=el('article','');
   const status=a.profit!=null?'الصافي '+fmt(a.profit):a.manual?'مراجعة يدوية دون احتساب نتيجة':a.contract?'بانتظار التسوية':'غير مؤكد';
   card.append(el('b',label(a.symbol)+' · '+(a.side==='CALL'?'صعود':'هبوط')+' · '+fmt(a.stake)),el('p',new Date(a.issued).toLocaleString('ar')+' · '+modeName(a.mode)),el('p','رقم العقد '+(a.contract||'—')),el('b',status));
   list.append(card);
 }
}
const settingsKey=()=>account?'config:'+account.account_type+':'+account.account_id:'defaults';
const selectedValues=id=>Array.from($(id).querySelectorAll('input:checked'),e=>e.value);
function boxes(parent,values,on,display){
 $(parent).replaceChildren();
 for(const v of values){
  const l=el('label','');l.className='choice';
  const box=document.createElement('input');box.type='checkbox';box.checked=on.includes(v);box.value=v;
  const name=el('span',display(v));name.dir='auto';l.append(box,name);$(parent).append(l);
 }
}
function choicesUI(state){
 const all=[...new Set([...book.map(o=>o.code),...state.pairs])];
 boxes('indicators',choices,state.strategies,x=>x);
 boxes('forex',all.filter(v=>v.startsWith('frx')),state.pairs,label);
 boxes('indices',all.filter(v=>v.startsWith('R_')),state.pairs,label);
}
function loadSettings(){
 config=JSON.parse(localStorage.getItem(settingsKey())||localStorage.defaults||'null')||defaults;
 for(const name of ['stake','loss','max','target','payout','role'])$(name).value=config[name];
 choicesUI(config);
}
function form(){
 const c={role:$('role').value,pairs:[...selectedValues('forex'),...selectedValues('indices')],strategies:selectedValues('indicators')};
 for(const k of ['stake','loss','max','target','payout'])c[k]=$(k).valueAsNumber;
 return validateConfig(c);
}
$('all').onclick=()=>{for(const box of $('forex').querySelectorAll('input'))box.checked=true};
bind('save',()=>{
 config=form();localStorage.setItem(settingsKey(),JSON.stringify(config));
 notice('تم حفظ الإعدادات · '+config.pairs.length+' أصل');go('home');
});
function chart(rows,symbol){
 if(!rows?.length)return;
 const canvas=$('chart'),ctx=canvas.getContext('2d'),bars=rows.slice(-45);
 const lo=Math.min(...bars.map(b=>b.low)),hi=Math.max(...bars.map(b=>b.high));
 const y=p=>232-210*(p-lo)/(hi-lo||1);
 ctx.clearRect(0,0,760,256);
 ctx.fillStyle='#263039';for(let i=0;i<5;i++)ctx.fillRect(0,23+52*i,760,1);
 bars.forEach((b,i)=>{
  const x=8+16.8*i;
  ctx.fillStyle=b.close>=b.open?'#59d5b2':'#ee7f77';
  ctx.fillRect(x,y(b.high),2,Math.max(2,y(b.low)-y(b.high)));
  ctx.fillRect(x-4,Math.min(y(b.open),y(b.close)),10,Math.max(3,Math.abs(y(b.close)-y(b.open))));
 });
 const last=bars.at(-1);
 text('symbol',label(symbol));text('last',last.close);
 text('feed','Deriv · آخر شمعة '+new Date(last.epoch*1000).toLocaleString('ar'));
 text('pricing','');
}
async function market(){
 if(publicBusy||session?.running)return;
 publicBusy=true;let stream;
 const code=$('preview').value;
 $('refresh').disabled=true;$('preview').disabled=true;
 try{
  stream=await openSocket(publicUrl);
  const {request}=stream;const {time}=await request({time:1});
  const skew=time*1000-Date.now();
  book=await catalog(request);
  const existing={pairs:[...selectedValues('forex'),...selectedValues('indices')],strategies:selectedValues('indicators')};
  choicesUI(existing);
  $('preview').replaceChildren(...book.map(b=>new Option(label(b.code)+(b.open?'':' · مغلق'),b.code)));
  $('preview').value=code;
  const bars=await history(request,code);
  if(session?.running)return;
  if(!bars.length)throw Error('لا توجد شموع لهذا الأصل');
  chart(bars,code);
  if(!book.find(o=>o.code===code)?.open)text('pricing','السوق مغلق · بيانات تاريخية');
  else{
    try{
     const p=await quote(request,code,'CALL',config.stake,()=>Date.now()+skew);
     if(!session?.running)text('pricing','سعر صعود استرشادي لدقيقة · العائد '+p.percent+'%');
    }catch(e){if(!session?.running)text('pricing',e.brokerCode==='ContractBuyValidationError'?'لم تقبل المنصة تسعير الدقيقة بهذا المبلغ':'تعذر تسعير عقد دقيقة')}
  }
  if(!account)notice('وصلت بيانات السوق · الحساب غير مربوط');
 }catch(e){if(!session?.running){text('pricing','تعذر تحديث السوق');notice(e.message,true)}}
 finally{stream?.close();publicBusy=false;$('refresh').disabled=false;$('preview').disabled=!!session?.running}
}
$('refresh').onclick=market;$('preview').onchange=market;
function renderRun(r){
 text('runstate',r.running?'قيد التشغيل':'متوقف');text('net',fmt(r.net));text('count',r.count);
 if(r.balance!==undefined)text('cash',fmt(r.balance));
 if(r.candles)chart(r.candles,r.symbol);
 show('stop',r.running);show('start',!r.running);
 $('controls').disabled=r.running;$('preview').disabled=r.running;
 window.BT5AB?.running(r.running);
 notice(r.message,!r.running);logs();
}
function disconnect(reason){
 session?.stop();version++;session=null;ws?.close();ws=null;account=null;store=null;creds=null;
 accounts=[];$('token').value='';$('account').replaceChildren();show('pick',false);show('auth');show('disconnect',false);
 text('mode','غير مربوط');text('status','بدون حساب');text('cash','—');text('count','—');text('net','—');
 text('start','ربط حساب Deriv');loadSettings();logs();notice(reason);
}
bind('disconnect',()=>disconnect('تم فصل حساب Deriv'));
bind('accounts',async()=>{
 const app=$('app').value.trim(),token=$('token').value.trim();$('token').value='';
 if(!app||!token)throw Error('أدخلي معرّف التطبيق والرمز الشخصي الخاص بك');
 creds={app,token};notice('جاري التحقق من الحسابات…');
 try{accounts=accountList((await native('accounts',creds)).data)}
 catch(e){creds=null;throw e}
 if(!accounts.length){creds=null;throw Error('لم نجد حساب خيارات نشطاً بالدولار')}
 $('account').replaceChildren(new Option('اختاري الحساب',''),...accounts.map(a=>new Option(modeName(a.account_type)+' · '+a.account_id+' · '+fmt(a.balance),a.account_id)));
 show('auth',false);show('pick');show('disconnect');notice('اختاري حساباً للتحقق من رصيده');
});
bind('connect',async()=>{
 const a=accounts.find(a=>a.account_id===$('account').value);
 if(!a)throw Error('اختاري حساباً أولاً');
 const v=++version;
 let sock;
 try{
   const {data}=await native('otp',{...creds,id:a.account_id});
   if(v!==version)return;
   sock=await openSocket(checkUrl(data.url,a.account_type),()=>{if(version===v)disconnect('انقطع الاتصال. أعيدي الربط لمتابعة العقود')});
   const {request}=sock;
   const {time}=await request({time:1});if(!Number.isSafeInteger(time))throw Error('تعذر فحص ساعة المنصة');
   const cash=await balance(request,a);
   if(v!==version){sock.close();return}
   delta=time*1000-Date.now();account=a;creds=null;ws=sock;
   store=ledger(a.account_type+':'+a.account_id);
   session=runSession({request,account,store,now,team,notify:r=>{if(version===v)renderRun(r)}});
   text('status','متصل · '+modeName(a.account_type));text('mode',a.account_id);text('cash',fmt(cash));
   show('pick',false);text('start','مراجعة وتشغيل الجلسة');
   loadSettings();logs();go('home');notice('اتصل الحساب وتم التحقق من الرصيد');
 }catch(e){sock?.close();throw e}
});
bind('sync',async()=>{
 if(!ws)throw Error('اربطي حسابك أولاً');
 const v=version,cash=await balance(ws.request,account);if(v!==version)return;
 text('cash',fmt(cash));notice('تحدّث الرصيد من المنصة');go('home');
});
bind('resolve',async()=>{
 const t=store.pending();if(!t||t.contract||session?.busy)return;
 const v=version;
 if(now()<t.issued+120000||await positions(ws.request))throw Error('انتظري دقيقتين وتأكدي من انتهاء جميع العقود');
 if(v===version&&confirm('هل راجعتِ سجل المنصة وتأكدتِ من عدم وجود عقد مفتوح؟ لن يُعاد الطلب ولن تُحتسب نتيجة.'))store.finish({...t,manual:true});
});
bind('start',async()=>{
 if(!ws){go('link');return}
 if(store.pending())throw Error('يوجد عقد أو طلب يحتاج مطابقة');
 if(JSON.stringify(formFromConfig(form()))!==JSON.stringify(formFromConfig(config)))throw Error('احفظي التغييرات في الإعدادات أولاً');
 if(publicBusy)throw Error('انتظري اكتمال تحديث السوق');
 const v=version, before=pauseCount, saved=JSON.stringify(config);
 const valid=()=>v===version&&!document.hidden&&before===pauseCount&&!$('home').hidden&&saved===JSON.stringify(config);
 const progress=(i,n)=>notice('فحص دعم الدقيقة · '+i+' / '+n);
 const pairs=await eligible(ws.request,config.pairs,valid,progress);
 if(!valid())return;
 if(!pairs.length)throw Error('لا يوجد عقد دقيقة مفتوح على اختياراتك. راجعي الأصول في الإعدادات.');
 if(config.role==='lead')await team('/members');
 if(config.role==='follow')await team('/next');
 if(!valid())return;
 selected={v,id:account.account_id,config:{...JSON.parse(saved),pairs}};
 notice('يدعم الدقيقة الآن '+pairs.length+' من '+config.pairs.length+' أصول مختارة');
 const real=account.account_type==='real';
 text('confirmTitle',real?'تشغيل بأموال حقيقية':'تشغيل حساب تجريبي');
 text('summary',['Deriv · '+account.account_id,$('role').selectedOptions[0].textContent,
   'المتاح فقط · '+pairs.map(label).join('، '),'مبلغ العقد '+fmt(config.stake)+' · ٦٠ ثانية',
   'حتى '+config.max+' عقد · حد الخسارة '+fmt(config.loss),
   'الحد الأدنى للعائد '+config.payout+'%','الطلبات تلقائية. يمكنك خسارة كامل مبلغ كل عقد.'].join('\n'));
 text('yes',real?'أوافق على التشغيل بأموال حقيقية':'تشغيل الحساب التجريبي');
 $('confirm').showModal();
});
function formFromConfig(c){return {role:c.role,pairs:c.pairs.slice().sort(),strategies:c.strategies.slice().sort(),stake:c.stake,loss:c.loss,max:c.max,target:c.target,payout:c.payout}}
$('no').onclick=()=>$('confirm').close();
bind('yes',async()=>{
 $('confirm').close();
 if(!selected||selected.v!==version||document.hidden)throw Error('تغيّر الاتصال');
 const s=selected, before=pauseCount;selected=null;
 const {time}=await ws.request({time:1});
 if(s.v!==version||before!==pauseCount||document.hidden||$('home').hidden||!Number.isSafeInteger(time))return;
 delta=time*1000-Date.now();session.start(s.config,s.id);await session.tick();
});
bind('stop',()=>session?.stop());
window.pauseBT=()=>{pauseCount++;if(session?.running)session.stop('توقفت الأوامر الجديدة عند مغادرة التطبيق');if($('confirm').open)$('confirm').close();selected=null};
document.addEventListener('visibilitychange',()=>{if(document.hidden)window.pauseBT()});
for(const b of document.querySelectorAll('[data-site]'))b.onclick=()=>{
 if(session?.running){notice('أوقفي الجلسة أولاً',true);window.scrollTo(0,0);return}
 window.BT5AB?.view(b.dataset.site);
};
setInterval(()=>{if(!document.hidden&&session&&(session.running||store?.pending()?.contract))session.tick()},2000);
setInterval(async()=>{if(!ws||document.hidden)return;
 const v=version;
 try{const {time}=await ws.request({time:1});if(v===version&&Number.isSafeInteger(time))delta=time*1000-Date.now()}
 catch{if(v===version)disconnect('انقطع اتصال الحساب')};
},25000);
loadSettings();market();
