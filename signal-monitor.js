import {members} from "./member-auth.js";
import {readFileSync} from "node:fs";
const assets=new Map(["member.html","member.js","radar.html","radar.js","connect.html","connect.js","deriv.js"].map(name=>[
  "/"+name,readFileSync(new URL(name,import.meta.url),"utf8")
]));
import {radar} from "./scanner.js";
import {publicMarket} from "./deriv.js";
import {createServer} from "node:http";
import {readSource,upcoming} from "./demo-worker.js";

export function monitor(read=readSource,clock=Date.now){
  const state=new Map();
  const running=new Set();
  async function poll(seconds){
    if(running.has(seconds))return;
    running.add(seconds);
    try{
      const rows=await read(seconds);
      state.set(seconds,{rows,at:clock(),ok:rows.length>0});
    }catch{
      state.set(seconds,{rows:[],at:clock(),ok:false});
    }finally{running.delete(seconds);}
  }
  function report(){
    const now=clock();
    return {mode:"read-only",brokerConnected:false,executionEnabled:false,
      sources:[60,300].map(seconds=>{
        const item=state.get(seconds);
        if(!item)return {seconds,status:"starting"};
        const fresh=now-item.at<=45000&&now>=item.at;
        return {seconds,status:!fresh?"stale":item.ok?"parsed":"unavailable",
          checkedAt:new Date(item.at).toISOString(),parsed:item.rows.length,
          upcoming:fresh&&item.ok&&!!upcoming(item.rows,now)};
      })};
  }
  return {poll,report};
}
function page(report){
  const labels={starting:"بدء الفحص",stale:"فحص قديم",parsed:"تمت القراءة",unavailable:"تعذرت القراءة"};
  return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">
  <meta name="deriv-site-verification" content="ed4190a916a6856a333e3c5ab960ca9a2417ace010bff62db6b32c3c36abb55b">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>BT5AB | حالة الإشارات</title>
  <style>body{background:#080d20;color:#edf3ff;font:18px/1.7 system-ui;margin:8vh auto;padding:18px;max-width:560px}
  article{margin:14px 0;background:#161e37;border:1px solid #36496b;padding:20px;border-radius:18px}
  b,a{color:#61f5e3}small{color:#bfcae4}h1{font-size:26px}</style>
  <b>BT5AB</b><h1>حالة استقبال الإشارات</h1><a href="/radar.html">ماسح المؤشرات · استراتيجيات BT5AB</a><br><a href="/member.html">النسخ التجريبي عبر Deriv ←</a>
  ${report.deriv?`<article><b>Deriv • عروض السوق</b><br>أزواج فوركس مفتوحة: ${report.deriv.openForex}
  ${report.deriv.quotes.map(q=>`<p>${q.symbol==="R_100"?"مؤشر Volatility 100 الاصطناعي":"EUR/USD"} · ${q.direction} · ${q.minutes} د<br>عرض بدولار واحد • صافي العائد عند الربح ${q.netPct}%<br><small>وقت العرض UTC <bdi>${q.observedAt.slice(11,19)}</bdi></small></p>`).join("")}
  <small>عروض لحظة الفحص فقط، لا تمثّل إشارات أو صفقات. قد تخسر مبلغ العقد بالكامل.</small></article>`:"<article>بانتظار بيانات Deriv الحديثة</article>"}
  للقراءة فقط • لا يوجد حساب وسيط مرتبط ولا تُرسل أوامر.
  ${report.sources.map(s=>`<article><b>${s.seconds===60?"دقيقة واحدة":"خمس دقائق"}</b> · ${labels[s.status]}
  ${s.status==="parsed"?`<br>إشارات مطابقة في العينة الأخيرة: ${s.parsed}<br>${s.upcoming?"يوجد موعد قادم":"لا يوجد موعد قادم متحقق"}`:""}
  ${s.checkedAt?`<br><small>آخر فحص UTC <bdi>${s.checkedAt.slice(0,19).replace("T"," ")}</bdi></small>`:""}</article>`).join("")}
  <a href="/">تحديث الحالة</a><p><small>قد تتوقف الخدمة المجانية أثناء الخمول. أعد التحديث بعد بضع ثوانٍ عند بدء الفحص.</small></p></html>`;
}
if(import.meta.main){
  const {poll,report:signals}=monitor();
  const scanner=radar();
  const member=members(scanner);
  void scanner.poll();
  setInterval(scanner.poll,1000);
  let market=null;
  const refresh=async()=>{
    try{market=await publicMarket();}catch{market=null;}
    setTimeout(refresh,20000);
  };
  void refresh();
  const report=()=>({...signals(),deriv:market&&Date.now()-market.at<35000?market:null});
  createServer((req,res)=>{
    res.setHeader("Cache-Control","no-store");
    res.setHeader("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
    if(req.url.startsWith("/member/"))return member(req,res).catch(()=>res.end());
    if(!["GET","HEAD"].includes(req.method))return res.writeHead(405).end();
    if(req.url==="/radar")return res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify(scanner.status()));
    if(assets.has(req.url)){
      res.setHeader("Content-Security-Policy",`default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src ${req.url==='/radar.html'?"'self'":"'self' https://api.derivws.com wss://api.derivws.com"}; frame-ancestors 'none'; form-action 'none'; base-uri 'none'`);
      res.setHeader("Referrer-Policy","no-referrer");
      res.setHeader("X-Content-Type-Options","nosniff");
      return res.writeHead(200,{"Content-Type":req.url.endsWith(".js")?"text/javascript":"text/html; charset=utf-8"}).end(assets.get(req.url));
    }
    if(req.url==="/healthz")return res.writeHead(200).end("ok");
    if(req.url==="/status")return res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify(report()));
    if(req.url!=="/")return res.writeHead(404).end();
    res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"}).end(page(report()));
  }).listen(Number(process.env.PORT||10000),"0.0.0.0");
  for(const seconds of [60,300]){
    void poll(seconds);
    setInterval(()=>void poll(seconds),seconds===60?15000:30000);
  }
}
