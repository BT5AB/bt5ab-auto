import {installSignalFeed} from "./member-signals.js";
import {randomBytes, scryptSync, timingSafeEqual, createHash} from "node:crypto";
import {mkdirSync, readFileSync, writeFileSync, renameSync} from "node:fs";
import {dirname} from "node:path";
import {PO_OTC_PAIRS,QX_REFERENCE_OTC} from "./public/pairs.js";
import {createAlpacaPaperSession} from "./alpaca-paper-session.js";
import {createSequentialPaper} from "./public/sequential-paper.js";

export const STRATEGIES=["BT5AB القديم","RSI","MACD","EMA 20/50","Bollinger","Price Action","الذئب المنفرد"];
const PAPER_MIN_PAYOUT = 90;
const PAPER_SCAN_INTERVAL_MS = 6 * 60_000;
const PREFERRED_PAPER_PAIR = "EUR/USD OTC";
const presets=()=>({platform:"Pocket Option",pairs:[PREFERRED_PAPER_PAIR],strategies:["BT5AB القديم","RSI"],stake:1,multipliers:0,takeProfit:0,stopLoss:0,balance:1000});
const pairsFor=p=>p==="Pocket Option"?PO_OTC_PAIRS:p==="Quotex"?QX_REFERENCE_OTC:[];
const money=x=>Math.round(x*100)/100;
const err=(message,code=400)=>Object.assign(new Error(message),{status:code});
export function validateSettings(s){
 const numeric=(x,min,max,integer=false)=>typeof x==="number"&&Number.isFinite(x)&&x>=min&&x<=max&&(!integer||Number.isInteger(x));
 const valid=(a,allowed,min,max)=>Array.isArray(a)&&a.length>=min&&a.length<=max&&new Set(a).size===a.length&&a.every(x=>allowed.includes(x));
 if(!s||!valid(s.pairs,pairsFor(s.platform),1,pairsFor(s.platform).length)||!valid(s.strategies,STRATEGIES,2,6)||!numeric(s.stake,1,10000)||!numeric(s.multipliers,0,3,true)||!numeric(s.takeProfit,0,100)||!numeric(s.stopLoss,0,100)||!numeric(s.balance,1,1000000)||s.stake>s.balance)throw err("تحقق من الإعدادات والأزواج والمؤشرات.");
 return {platform:s.platform,pairs:[...s.pairs],strategies:[...s.strategies],stake:money(s.stake),multipliers:s.multipliers,takeProfit:s.takeProfit,stopLoss:s.stopLoss,balance:money(s.balance)};
}
const hash=x=>createHash("sha256").update(String(x)).digest("hex");
const eq=(a,b)=>timingSafeEqual(Buffer.from(hash(a),"hex"),Buffer.from(hash(b),"hex"));
const passwordHash=(p,salt)=>scryptSync(p,salt,64).toString("hex");
const stamp=c=>Date.parse(c.datetime.replace(" ","T")+"Z");

export function createMemberCopy({file,adminKey="",adminPassword="",clock=Date.now,scan,loadCandles,gateway,readChart,loadChart,readAlpacaPaper,alpacaOrders,quotexPreferenceMemberId}={}){
 let members=Object.create(null);
 if(file){try{Object.assign(members,JSON.parse(readFileSync(file,"utf8")));}catch(e){if(e.code!=="ENOENT")throw e;}}
 const memberDefaults=id=>id===quotexPreferenceMemberId
  ? {...presets(),platform:"Quotex",pairs:[...QX_REFERENCE_OTC]}
  : presets();
 const matches=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 for(const m of Object.values(members)){
  if(!m.settingsSaved&&matches(m.settings,presets()))m.settings=memberDefaults(m.id);
 }
 const runtime=new Map(),tokens=new Map(),busy=new Set();
 const save=()=>{if(file){mkdirSync(dirname(file),{recursive:true,mode:0o700});writeFileSync(file+".tmp",JSON.stringify(members),{mode:0o600});renameSync(file+".tmp",file);}};
 const alpacaSession=createAlpacaPaperSession({orders:alpacaOrders,save,clock});
 for(const m of Object.values(members))if(m.alpacaPaper)m.alpacaPaper.running=false;
 // A restart never silently resumes a user's session.
 for(const m of Object.values(members)){if(m.running){m.running=false;m.notice="توقفت الجلسة بعد إعادة تشغيل الخادم. شغّلها يدوياً.";}}
 save();
 const get=id=>{const m=members[id];if(!m)throw err("العضو غير موجود",404);return m;};
 const approved=id=>{const m=get(id);if(m.status!=="approved")throw err("بانتظار تفعيل الإدارة",403);return m;};
 const issue=(id,role)=>{const token=randomBytes(32).toString("hex");tokens.set(hash(token),{id,role,expires:clock()+86400000});return token;};
 function authenticate(token){const key=hash(token||"");const session=tokens.get(key);if(!session||session.expires<=clock()){tokens.delete(key);throw err("سجّل الدخول أولاً",401);}return session;}
 function register(id,password,displayName=""){
  // Older clients register by ID alone. A name is display-only, never proof of identity.
  if(typeof displayName!=="string"||displayName.length>160)throw err("اسم العضو غير صالح");
  if(displayName!==""){
   displayName=displayName.normalize("NFC").trim().replace(/ +/g," ");
   if([...displayName].length>40||!/^\p{L}[\p{L}\p{M}\p{Nd} .'’_-]*$/u.test(displayName))throw err("اسم العضو غير صالح");
  }
  if(typeof id!=="string"||!/^[0-9]{4,30}$/.test(id)||typeof password!=="string"||password.length<8||password.length>128)throw err("أدخل رقم حساب التداول وكلمة مرور خاصة من 8 أحرف على الأقل.");
  if(members[id])throw err("هذا الرقم مسجل مسبقاً. سجّل الدخول.",409);
  if(Object.keys(members).length>=2000)throw err("الحد الأقصى للأعضاء",503);
  const salt=randomBytes(16).toString("hex");
  members[id]={id,displayName,status:"pending",salt,passwordHash:passwordHash(password,salt),createdAt:clock(),settings:memberDefaults(id),history:[],running:false,net:0,step:0,notice:"بانتظار موافقة الإدارة"};
  save();return issue(id,"member");
 }
 function login(id,password){
  const m=members[id];if(typeof password!=="string"||password.length>128||!m||!eq(passwordHash(password,m.salt),m.passwordHash))throw err("رقم الحساب أو كلمة المرور غير صحيحة",401);
  return issue(id,"member");
 }
 function adminLogin(key){
  const configured=adminPassword||adminKey;
  const minimum=adminPassword?12:20;
  if(typeof configured!=="string"||configured.length<minimum||configured.length>128)throw err("لم يتم إعداد كلمة مرور الإدارة على الخادم بعد",503);
  if(typeof key!=="string"||key.length>128||!eq(key,configured))throw err("كلمة مرور الإدارة غير صحيحة",401);
  return issue("admin","admin");
 }
 function list(){return Object.values(members).map(({id,displayName="",status,createdAt,running})=>({id,displayName,status,createdAt,running}));}
 function activate(id,status){
  if(!["approved","rejected","pending"].includes(status))throw err("حالة غير صحيحة");
  const m=get(id);m.status=status;
  if(status!=="approved"){m.sessionVersion=(m.sessionVersion||0)+1;m.running=false;runtime.delete(id);m.notice="تم إيقاف تفعيل العضو";}
  save();
 }
 const hasSavedSettings=m=>m.settingsSaved===true||(!matches(m.settings,presets())&&!matches(m.settings,memberDefaults(m.id)));
 function view(id){const m=get(id);return {id:m.id,displayName:m.displayName||"",status:m.status,settings:m.settings,settingsSaved:hasSavedSettings(m),history:m.history,running:m.running,net:m.net,step:m.step,notice:m.notice,sessionStart:m.sessionStart??null,radar:m.radar??{},execution:{available:Boolean(gateway?.enabled(m.settings.platform)),mode:m.mode||"paper",realHistory:m.realHistory||[],realNet:m.realNet||0,realBalance:m.realBalance??null}};}
 async function chart(id,symbol,refresh=false){
  const m=approved(id),s=m.settings;
  if(typeof symbol!=="string"||!s.pairs.includes(symbol))throw err("اختر زوجاً من إعداداتك المحفوظة أولاً.",400);
  // Polling only reads cached public candles; the manual button uses the shared quota.
  if(refresh&&!m.running&&!realPending(m)&&!pending(m)&&loadChart){
   try{await loadChart(s.platform,symbol);}catch(e){throw err(e.status===429?"تم بلوغ حد طلبات البيانات؛ حاول لاحقاً.":"تعذر تحديث شموع OTC من المصدر.",e.status===429?429:503);}
  }
  if(m.status!=="approved"||m.settings!==s)throw err("غيّر العضو حالة الحساب أو الإعدادات.",409);
  return {symbol,platform:s.platform,data:readChart?.(s.platform,symbol)||null};
 }
 const pending=m=>m.history.find(t=>t.result==="pending");
 const realPending=m=>m.realHistory?.find(t=>["sending","pending","open","not_found"].includes(t.result));
 function settings(id,s,restoreOnly=false){const m=approved(id);if(restoreOnly&&hasSavedSettings(m))return view(id);if(m.running||pending(m)||realPending(m))throw err("أوقف الجلسة وانتظر نهاية الصفقة الافتراضية أولاً",409);m.settings=validateSettings(s);m.settingsSaved=true;save();return view(id);}
 function start(id){const m=approved(id);if(m.running)return view(id);if(pending(m)||realPending(m))throw err("انتظر تسوية الصفقة السابقة",409);m.mode="paper";m.running=true;m.net=0;m.step=0;m.sessionStart=clock();m.radar={};m.notice="بانتظار البيانات والأسعار";runtime.set(id,{engine:createSequentialPaper({limit:Infinity,clock,minPayout:PAPER_MIN_PAYOUT}),at:0});save();return view(id);}
 async function startReal(id,confirmed){
  const m=approved(id);
  if(confirmed!==true)throw err("يجب أن يؤكد العضو بنفسه تشغيل التنفيذ الحقيقي",400);
  if(m.running||pending(m)||realPending(m)||busy.has(id))throw err("أوقف الجلسة أو انتظر تسوية الصفقة السابقة",409);
  if(!gateway?.enabled(m.settings.platform))throw err("لم يتم ربط منفّذ معتمد لهذا الوسيط بعد",503);
  // Verify the exact member's broker account again before arming a real session.
  const s=m.settings,version=m.sessionVersion||0;busy.add(id);
  try{
   const a=await gateway.account(id,s.platform);
   if(m.status!=="approved"||m.settings!==s||(m.sessionVersion||0)!==version||m.running||a.openOrders!==0||a.balance<s.stake)throw err("الحساب غير جاهز أو توجد صفقة مفتوحة",409);
   if(s.stopLoss>0&&s.stake>a.balance*s.stopLoss/100)throw err("مبلغ الصفقة يتجاوز حد الخسارة المحدد",409);
   m.mode="real";m.running=true;m.realNet=0;m.realBalance=a.balance;m.realInitialBalance=a.balance;m.realStep=0;m.realHistory??=[];m.sessionStart=clock();m.radar={};m.notice="متصل بالمنفّذ المعتمد — بانتظار إشارة";
   runtime.set(id,{engine:createSequentialPaper({limit:Infinity,clock}),at:0,offset:0});save();return view(id);
  }finally{busy.delete(id);}
 }
 function realHalt(m,notice){m.running=false;runtime.delete(m.id);m.notice=notice;save();}
 function applyRealReceipt(m,t,receipt){
  if(t.brokerOrderId&&(t.brokerOrderId!==receipt.brokerOrderId||t.openedAt!==receipt.openedAt||t.expiresAt!==receipt.expiresAt||t.payoutPercent!==receipt.payoutPercent))throw err("تغيّرت بيانات الصفقة المؤكدة؛ يجب التحقق",503);
  t.result=receipt.status;t.brokerOrderId=receipt.brokerOrderId;
  for(const k of ["openedAt","expiresAt","payoutPercent"])if(receipt[k]!==null)t[k]=receipt[k];
  if(["win","loss","draw"].includes(receipt.status)){
   t.pnl=receipt.pnl;m.realNet=money((m.realNet||0)+t.pnl);
   m.realStep=receipt.status==="loss"&&m.realStep<m.settings.multipliers?m.realStep+1:0;
   const s=m.settings,b=m.realInitialBalance;
   if((s.takeProfit>0&&m.realNet>=b*s.takeProfit/100)||(s.stopLoss>0&&m.realNet<=-b*s.stopLoss/100))realHalt(m,"بلغت الجلسة الحد المالي المحدد — لا صفقات جديدة");
   else m.notice="تم التحقق من تسوية الصفقة بواسطة المنفّذ";
  }else if(receipt.status==="rejected")realHalt(m,"رفض المنفّذ الطلب — لا صفقات جديدة");
  else m.notice=receipt.status==="open"?"صفقة حقيقية مؤكدة — انتظار التسوية":"بانتظار تأكيد المنفّذ؛ ممنوع فتح صفقة أخرى";
  save();
 }
 async function tickReal(m){
  const t=realPending(m);
  if(t){
   if((t.retryAt||0)>clock())return;t.retryAt=clock()+10000;
   try{applyRealReceipt(m,t,await gateway.status(t.intent));}
   catch{realHalt(m,"تعذر التحقق من حالة الأمر — لا صفقات جديدة حتى التسوية.");}
   save();return;
  }
  const r=runtime.get(m.id);if(!m.running||m.status!=="approved"||!r||r.at>clock())return;
  r.at=clock()+60000;
  const s=m.settings;
  try{
   const a=await gateway.account(m.id,s.platform);
   if(!m.running||runtime.get(m.id)!==r||m.status!=="approved")return;
   m.realBalance=a.balance;
   const stake=money(s.stake*2**(m.realStep||0));
   if(a.openOrders!==0){m.notice="المنفّذ يرصد صفقة مفتوحة؛ انتظار انتهائها";save();return;}
   const lossRemaining=s.stopLoss>0?m.realInitialBalance*s.stopLoss/100+m.realNet:Infinity;
   if(stake>a.balance||stake>lossRemaining){realHalt(m,"المبلغ يتجاوز الرصيد الحقيقي أو حد الخسارة");return;}
   const n=Math.min(3,s.pairs.length),batch=Array.from({length:n},(_,i)=>s.pairs[(r.offset+i)%s.pairs.length]);r.offset=(r.offset+n)%s.pairs.length;
   const items=await scan(s.platform,batch);
   if(!m.running||runtime.get(m.id)!==r||m.status!=="approved")return;
   const b=r.engine.scan(items,{symbols:s.pairs,strategies:s.strategies,platform:s.platform,interval:"1min"});
   m.radar??={};for(const item of items){const x=b.results.find(a=>a.symbol===item.symbol);m.radar[item.symbol]={status:x?.status||item.error||"waiting",payout:x?.payout??null,observedAt:clock()};}
   if(!b.order){if(items.length&&items.every(x=>["otc-unavailable","otc-key-or-plan","limit","payout-unavailable"].includes(x.error)))r.at=clock()+300000;m.notice="بانتظار إشارة وعائد متحقق";save();return;}
   // No paper fill is treated as real. Persist the idempotency ID before the
   // one and only submission; any network uncertainty blocks new orders.
   const issuedAt=clock();
   const intent={issuedAt,validUntil:issuedAt+15000,clientOrderId:randomBytes(16).toString("hex"),memberId:m.id,platform:s.platform,symbol:b.order.symbol,direction:b.order.direction,stake,durationSeconds:60,minPayout:85};
   const t={id:intent.clientOrderId,symbol:intent.symbol,direction:intent.direction,platform:intent.platform,stake,result:"sending",pnl:null,createdAt:clock(),intent};
   m.realHistory??=[];m.realHistory.unshift(t);m.realHistory=m.realHistory.slice(0,200);m.notice="جارٍ طلب التنفيذ — لم يُؤكد فتح الصفقة بعد";save();
   try{applyRealReceipt(m,t,await gateway.submit(intent));}
   catch{realHalt(m,"طلب التنفيذ غير مؤكد؛ تم منع أي طلب جديد حتى التحقق من حالته.");}
  }catch{realHalt(m,"تعذر التحقق من اتصال الحساب الحقيقي أو بياناته");}
 }
 function stop(id){const m=approved(id);m.sessionVersion=(m.sessionVersion||0)+1;m.running=false;runtime.delete(id);m.notice="متوقف يدوياً — لا صفقات جديدة";save();return view(id);}
 function guard(m){
  const s=m.settings;
  if(s.takeProfit>0&&m.net>=s.balance*s.takeProfit/100)return "تم بلوغ حد جني الأرباح الافتراضي";
  if(s.stopLoss>0&&m.net<=-s.balance*s.stopLoss/100)return "تم بلوغ حد وقف الخسارة الافتراضي";
  return null;
 }
 async function tick(id){
  const m=get(id);if(busy.has(id))return;busy.add(id);
  try{
   if(realPending(m)||(m.running&&m.mode==="real")){await tickReal(m);return;}
   const t=pending(m);
   if(t){
    if(clock()<t.expiresAt||(t.retryAt||0)>clock())return;
    try{
     const rows=await loadCandles(t.platform,t.symbol);
     const c=rows.find(c=>stamp(c)===t.openedAt);
     if(!c)throw Error("No exact closed candle");
     const move=Math.sign(c.close-c.open);
     t.result=move===0?"draw":move===(t.direction==="CALL"?1:-1)?"win":"loss";
     t.entry=c.open;t.exit=c.close;t.pnl=money(t.result==="win"?t.stake*t.payoutPercent/100:t.result==="loss"?-t.stake:0);
     m.net=money(m.net+t.pnl);
     m.step=t.result==="loss"&&m.step<m.settings.multipliers?m.step+1:0;
     const g=guard(m);if(g){m.running=false;runtime.delete(id);m.notice=g+" — إعادة التشغيل يدوياً";}
     else m.notice=m.running?"تمت تسوية الصفقة الافتراضية":"متوقف؛ تمت تسوية الصفقة السابقة";
    }catch{
     if(clock()-t.expiresAt>=600000){t.result="unverified";t.pnl=null;m.notice="تعذر التحقق من النتيجة؛ لم يتم احتساب ربح أو خسارة.";m.step=0;}
     else {t.retryAt=clock()+60000;m.notice="بانتظار شمعة التسوية الموثقة";}
    }
    save();return;
   }
   const r=runtime.get(id);if(!m.running||m.status!=="approved"||!r||r.at>clock())return;
   r.at=clock()+PAPER_SCAN_INTERVAL_MS;
   const s=m.settings,stake=money(s.stake*2**m.step);
   // Even simulated stake cannot exceed available virtual funds or optional loss limit.
   const remaining=s.balance+m.net;
   const lossRemaining=s.stopLoss>0?s.balance*s.stopLoss/100+m.net:Infinity;
   if(stake>remaining||stake>lossRemaining){m.running=false;runtime.delete(id);m.notice="المبلغ يتجاوز الرصيد الافتراضي أو حد الخسارة";save();return;}
   const items=await scan(s.platform,s.pairs,{minPayout:PAPER_MIN_PAYOUT,maxCandidates:3});
   if(!m.running||runtime.get(id)!==r||m.status!=="approved")return;
   const b=r.engine.scan(items,{symbols:s.pairs,strategies:s.strategies,platform:s.platform,interval:"1min"});
   m.radar??={};
   for(const item of items){
    const record=b.results.find(x=>x.symbol===item.symbol);
    m.radar[item.symbol]={status:record?.status||item.error||"waiting",payout:record?.payout??null,observedAt:clock()};
   }
   if(!b.order){
    const blocked=items.length&&items.every(x=>["otc-unavailable","otc-key-or-plan","limit","payout-unavailable"].includes(x.error));
    m.notice=blocked?"مصدر OTC أو الحصة غير متاح؛ لا صفقات.":"بانتظار توافق المؤشرات وعائد 90% على الأقل";save();return;
   }
   const {symbol,direction,payoutPercent,platform}=b.order;
   // Forward-only paper test: entry and exit use the next full minute candle,
   // not a fabricated live fill. No broker is called and results are not broker payouts.
   const openedAt=Math.floor(clock()/60000)*60000+60000;
   m.history.unshift({id:randomBytes(10).toString("hex"),symbol,direction,payoutPercent,platform,stake,openedAt,expiresAt:openedAt+60000,result:"pending",pnl:null});
   m.history=m.history.slice(0,200);m.notice="فرصة افتراضية — تسوية بعد شمعة دقيقة واحدة";save();
  }catch{if(m.running){m.notice="تعذر جلب بيانات السوق؛ لا صفقات جديدة";save();}}
  finally{busy.delete(id);}
 }
 async function demoAccount(id){
  const member=approved(id);
  if(!gateway?.demoAccount)throw err("موصّل الحساب التجريبي غير مهيأ",503);
  return gateway.demoAccount(id,member.settings.platform);
 }
 async function refreshRealBalance(id){
  const member=approved(id);
  const platform=member.settings.platform;
  if(!gateway?.enabled(platform))throw err("قراءة الرصيد الحقيقي غير مهيأة لهذا الوسيط.",503);
  const account=await gateway.account(id,platform);
  if(member.settings.platform!==platform||member.status!=="approved")throw err("تغيرت إعدادات الوسيط.",409);
  return {platform,balance:account.balance};
 }
 async function alpacaPaperAccount(id){
  approved(id);
  if(!readAlpacaPaper)throw err("اتصال Alpaca Paper غير مهيأ.",503);
  return readAlpacaPaper(id);
 }
 function alpacaState(id){
  const member=approved(id);
  return member.alpacaPaper||{running:false,active:null,history:[],notice:"متوقف"};
 }
 function setAlpacaRunning(id,running){
  const member=approved(id);
  if(!alpacaOrders?.allowed(id))throw err("اتصال Alpaca Paper غير مهيأ لهذا الحساب.",503);
  member.alpacaPaper??={running:false,active:null,history:[],nextAt:0};
  const session=member.alpacaPaper;
  if(running&&!session.running&&!session.active){session.nextAt=clock();session.exposureChecked=false;}
  session.running=running;
  session.notice=running?"بانتظار فرصة Alpaca Paper":"توقفت الفرص الجديدة";
  save();
  return session;
 }
 function tickAll(){
  for(const [id,m] of Object.entries(members)){
   if((m.running&&m.status==="approved")||pending(m)||realPending(m))void tick(id);
   if(m.alpacaPaper?.active||m.alpacaPaper?.running)void alpacaSession.tick(m);
  }
 }
 return {register,login,adminLogin,authenticate,logout:token=>tokens.delete(hash(token||"")),list,activate,view,chart,demoAccount,refreshRealBalance,alpacaPaperAccount,alpacaState,setAlpacaRunning,settings,start,startReal,stop,tick,tickAll};
}

export function mountMemberCopy(app,{service,mobile}){
 const cookieName=role=>role==="admin"?"bt5ab_admin":"bt5ab_member";
 const cookie=(req,role="member")=>{const prefix=cookieName(role)+"=";return req.headers.cookie?.split(";").map(x=>x.trim()).find(x=>x.startsWith(prefix))?.slice(prefix.length);};
 const setCookie=(req,res,token,role="member")=>res.set("Set-Cookie",cookieName(role)+"="+token+"; Path=/api/members; HttpOnly; SameSite=Strict; Max-Age="+(token?86400:0)+(req.secure||req.get("x-forwarded-proto")==="https"?"; Secure":""));
 const rates=new Map();
 function rate(req){const key=req.ip||"unknown",now=Date.now();if(rates.size>10000)for(const [k,v] of rates)if(v.until<now)rates.delete(k);let r=rates.get(key);if(!r||r.until<now)rates.set(key,r={until:now+60000,count:0});if(++r.count>12)throw err("انتظر دقيقة قبل المحاولة مجدداً",429);}
 function route(method,path,role,fn,authRate=false){app[method]("/api/members"+path,async(req,res)=>{
  res.set("Cache-Control","no-store");
  try{
   if(method!=="get"&&(req.get("Sec-Fetch-Site")==="cross-site"||!req.is("application/json")))throw err("طلب غير مسموح",403);
   if(authRate)rate(req);
   const session=role?service.authenticate(cookie(req,role)):null;
   if(role&&session.role!==role)throw err("غير مسموح",403);
   res.json(await fn(req,res,session));
  }catch(e){res.status(e.status||500).json({error:e.status?e.message:"حدث خطأ في الخادم"});}
 });}
 route("post","/register",null,(req,res)=>{setCookie(req,res,service.register(req.body.id,req.body.password,req.body.displayName));return {ok:true};},true);
 route("post","/login",null,(req,res)=>{setCookie(req,res,service.login(req.body.id,req.body.password));return {ok:true};},true);
 route("post","/admin-login",null,(req,res)=>{setCookie(req,res,service.adminLogin(req.body.password??req.body.key),"admin");return {ok:true};},true);
 route("post","/logout",null,(req,res)=>{service.logout(cookie(req));setCookie(req,res,"");return {ok:true};});
 route("post","/admin-logout",null,(req,res)=>{service.logout(cookie(req,"admin"));setCookie(req,res,"","admin");return {ok:true};});
 if(mobile){
  route("get","/mobile-admin","admin",()=>mobile.status());
  route("post","/mobile-admin","admin",q=>mobile.configure(q.body),true);
  route("post","/mobile-markets","member",async(q,_r,s)=>{
   if(service.view(s.id).status!=="approved")throw err("العضوية غير مفعلة",403);
   let result;
   try{result=await mobile.request(q.body);}catch{throw err("تعذّر تحديث البيانات. راجع الإدارة.",503);}
   if(service.view(s.id).status!=="approved")throw err("العضوية غير مفعلة",403);
   return result;
  });
 }
 installSignalFeed(route,service);
 route("get","/me","member",(_q,_r,s)=>service.view(s.id));
 route("get","/alpaca-paper-session","member",(_q,_r,s)=>service.alpacaState(s.id));
 route("post","/alpaca-paper-start","member",(_q,_r,s)=>service.setAlpacaRunning(s.id,true));
 route("post","/alpaca-paper-stop","member",(_q,_r,s)=>service.setAlpacaRunning(s.id,false));
 route("get","/alpaca-paper-account","member",(_q,_r,s)=>service.alpacaPaperAccount(s.id),true);
 route("get","/real-balance","member",(_q,_r,s)=>service.refreshRealBalance(s.id),true);
 route("get","/demo-account","member",(_q,_r,s)=>service.demoAccount(s.id),true);
 route("get","/chart","member",(q,_r,s)=>service.chart(s.id,q.query.symbol));
 route("post","/chart/refresh","member",(q,_r,s)=>service.chart(s.id,q.body.symbol,true));
 route("post","/settings/restore","member",(q,_r,s)=>service.settings(s.id,q.body,true));
 route("post","/settings","member",(q,_r,s)=>service.settings(s.id,q.body));
 route("post","/start","member",(_q,_r,s)=>service.start(s.id));
 route("post","/start-real","member",(q,_r,s)=>service.startReal(s.id,q.body.confirmed));
 route("post","/stop","member",(_q,_r,s)=>service.stop(s.id));
 route("get","/admin","admin",()=>service.list());
 route("post","/admin/activate","admin",q=>{service.activate(String(q.body.id),q.body.status);return service.list();});
}
