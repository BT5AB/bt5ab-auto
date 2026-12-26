import {createDemoDispatch} from "./demo-dispatch.js";
// BT5AB authorized execution boundary. The external executor must implement
// MEMBER_EXECUTOR_AR.md; this is NOT an undocumented broker API.
const moneyEq=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.round(a*100)===Math.round(b*100);
const fail=message=>Object.assign(Error(message),{status:503});
const identifier=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
export function createBrokerGateway({url="",token="",approvedBrokers=[],demoBrokers=[],fetchImpl=fetch,clock=Date.now}={}){
 let base=null;
 try{const u=new URL(url);if(u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash)base=u.href.replace(/\/$/,"");}catch{}
 const enabled=platform=>Boolean(base&&typeof token==="string"&&token.length>=32&&approvedBrokers.includes(platform));
 async function request(method,pathname,body){
  if(!base||token.length<32)throw fail("لا يوجد منفّذ معتمد مهيأ");
  const response=await fetchImpl(base+pathname,{method,headers:{Authorization:"Bearer "+token,Accept:"application/json",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw fail("المنفّذ لم يؤكد حالة الطلب");
  return response.json();
 }
 async function account(memberId,platform){
  if(!identifier(memberId)||!enabled(platform))throw fail("تنفيذ الحساب الحقيقي غير مهيأ لهذا الوسيط");
  const a=await request("GET","/accounts/"+encodeURIComponent(memberId)+"?platform="+encodeURIComponent(platform));
  if(a?.memberId!==memberId||a?.brokerAccountId!==memberId||a?.platform!==platform||a?.mode!=="real"||a?.authorized!==true||!Number.isFinite(a.balance)||a.balance<0||!Number.isSafeInteger(a.openOrders)||a.openOrders<0)throw fail("تعذر التحقق من الحساب الحقيقي وصلاحية التنفيذ");
  return {memberId,platform,balance:a.balance,openOrders:a.openOrders};
 }
 async function demoAccount(memberId,platform){
  if(!identifier(memberId)||!base||token.length<32||!demoBrokers.includes(platform))
   throw fail("قراءة الحساب التجريبي غير مهيأة لهذا الوسيط");
  const account=await request("GET","/accounts/"+encodeURIComponent(memberId)+"?"+new URLSearchParams({platform,mode:"demo"}));
  if(account?.memberId!==memberId||account?.platform!==platform||account?.mode!=="demo"||account?.authorized!==true||
   !identifier(account.brokerAccountId)||!Number.isFinite(account.balance)||account.balance<0)
   throw fail("تعذر التحقق من حساب الوسيط التجريبي");
  return {platform,brokerAccountId:account.brokerAccountId,balance:account.balance};
 }
 function validateOrder(o){
  if(!identifier(o?.clientOrderId)||!identifier(o?.memberId)||!enabled(o.platform)||!["CALL","PUT"].includes(o.direction)||o.durationSeconds!==60||typeof o.symbol!=="string"||!o.symbol.endsWith(" OTC")||!Number.isFinite(o.stake)||o.stake<=0||o.minPayout!==85||!Number.isFinite(o.issuedAt)||!Number.isFinite(o.validUntil)||o.validUntil-o.issuedAt!==15000)throw fail("أمر غير صالح");
 }
 function validateReceipt(r,o){
  if(r?.clientOrderId!==o.clientOrderId||r?.memberId!==o.memberId||r?.brokerAccountId!==o.memberId||r?.platform!==o.platform||r?.mode!=="real"||r?.symbol!==o.symbol||r?.direction!==o.direction||r?.durationSeconds!==60||!moneyEq(r?.stake,o.stake)||!["open","win","loss","draw","rejected","not_found","pending"].includes(r.status))throw fail("المنفّذ لم يؤكد هوية الصفقة");
  if(["open","win","loss","draw"].includes(r.status)&&(!identifier(r.brokerOrderId)||!Number.isFinite(r.openedAt)||!Number.isFinite(r.expiresAt)||r.expiresAt-r.openedAt!==60000||r.openedAt<o.issuedAt-1000||r.openedAt>o.validUntil+1000||!Number.isFinite(r.payoutPercent)||r.payoutPercent<85||r.payoutPercent>100))throw fail("المنفّذ لم يؤكد مدة الصفقة أو العائد");
  if(["win","loss","draw"].includes(r.status)&&(r.expiresAt>clock()||!Number.isFinite(r.pnl)||(r.status==="win"&&r.pnl<=0)||(r.status==="loss"&&r.pnl>=0)||(r.status==="draw"&&r.pnl!==0)||Math.abs(r.pnl)>o.stake+0.01))throw fail("لم يتم التحقق من نتيجة الصفقة");
  return {status:r.status,brokerOrderId:r.brokerOrderId??null,openedAt:r.openedAt??null,expiresAt:r.expiresAt??null,payoutPercent:r.payoutPercent??null,pnl:["win","loss","draw"].includes(r.status)?r.pnl:null};
 }
 async function submit(o){validateOrder(o);if(clock()<o.issuedAt||clock()>o.validUntil)throw fail("انتهت صلاحية الأمر");return validateReceipt(await request("POST","/orders",{...o,mode:"real"}),o);}
 async function status(o){validateOrder(o);return validateReceipt(await request("GET","/orders/"+encodeURIComponent(o.clientOrderId)+"?memberId="+encodeURIComponent(o.memberId)),o);}
 async function demoQuote(o){
  if(o?.mode!=="demo"||o.platform!=="Quotex"||!demoBrokers.includes("Quotex"))throw fail("اتصال التجريبي غير مهيأ");
  const {memberId,brokerAccountId,symbol,durationSeconds,platform,mode}=o;
  return request("GET","/demo/quote?"+new URLSearchParams({memberId,brokerAccountId,symbol,durationSeconds,platform,mode}));
 }
 async function demoSubmit(o){
  if(o?.mode!=="demo"||o.platform!=="Quotex"||!demoBrokers.includes("Quotex")||o.payoutMustExceed!==85||
     !Number.isSafeInteger(o.entryAt)||o.validUntil!==o.entryAt+5000||clock()<o.entryAt||clock()>=o.validUntil)
    throw fail("رفض طلب التجريبي");
  return request("POST","/demo/orders",o);
 }
 return {enabled,account,demoAccount,submit,status,demoDispatcher:reserve=>createDemoDispatch({gateway:{demoAccount,demoQuote,demoSubmit},clock,reserve})};
}
