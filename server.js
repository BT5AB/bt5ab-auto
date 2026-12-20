import express from "express";
import { analyze, closedCandles, AnalysisError } from "./analysis.js";
import dotenv from "dotenv";
import { ALL_PAIRS } from "./public/pairs.js";
import { replayMarket } from "./market-replay.js";
import { createScanBudget } from "./scan-budget.js";
import { createAutoDemoCopy } from "./auto-demo-copy.js";
import { createMarketFeed, MarketFeedError } from "./market-feed.js";
import { createOTCFeed } from "./otc-feed.js";
import { createMemberCopy, mountMemberCopy } from "./member-copy.js";
import { createBrokerGateway } from "./broker-gateway.js";
import path from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

dotenv.config();

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const API_KEY = (process.env.TWELVE_DATA_API_KEY || "").trim();
const apiKeyConfigured = Boolean(API_KEY && API_KEY !== "PASTE_NEW_KEY_HERE");

app.use(express.json({limit:"16kb"}));
const autoDemo = createAutoDemoCopy({secret: process.env.BT5AB_DEMO_SOURCE_SECRET || ""});
app.get("/api/copy/status", (_req,res) => {
  res.set("Cache-Control", "no-store");
  res.json(autoDemo.status());
});
app.post("/api/copy/demo-events", (req,res) => {
  const result = autoDemo.receive(req.body, req.get("X-BT5AB-Demo-Source"));
  res.set("Cache-Control", "no-store");
  res.status(result.code).json({status:result.status, simulatedCopies:result.orders?.length ?? 0});
});
app.post("/api/copy/demo-signals", (req, res) => {
  const result = autoDemo.schedule(req.body, req.get("X-BT5AB-Demo-Source"));
  res.set("Cache-Control", "no-store");
  res.status(result.code).json({status: result.status});
});
// One member entry point; retain the old index file in source control, not as a second UI.
const memberIndex = path.join(__dirname,"public","members.html");
app.get("/", (_req,res) => {
  res.set("Cache-Control","no-store");
  res.type("html").send(readFileSync(memberIndex,"utf8"));
});
app.get(["/index.html","/members.html"], (req,res) => {
  res.set("Cache-Control","no-store");
  res.redirect(302,req.query.admin==="1"?"/?admin=1":"/");
});
app.use(express.static(path.join(__dirname, "public")));

const otcFeed=createOTCFeed({keys:{"Pocket Option":(process.env.OTCHARTS_POCKET_KEY||"").trim(),"Quotex":(process.env.OTCHARTS_QUOTEX_KEY||"").trim()}});
app.get("/api/health", (_req, res) =>
  res.json({
    app: "BT5AB AUTO COPY",
    server: "online",
    apiKeyConfigured,
    marketSources: ["Twelve Data", "Yahoo Finance", "OTCharts (external OTC feed)"],
    otcDataKeyConfigured: {"Pocket Option":otcFeed.configured("Pocket Option"),"Quotex":otcFeed.configured("Quotex")},
    otcDailyRequestCap:otcFeed.perDay,
    copyMode: "local-simulation-only",
    brokerConnection: false
  })
);

const getForex = createMarketFeed({apiKey: API_KEY});
const getCandles = (symbol,interval,size,platform)=>symbol.endsWith(" OTC")?otcFeed.get(platform,symbol,interval,size):getForex(symbol,interval,size);

app.get("/api/candles", async (req, res) => {
  try {
    const symbol = String(req.query.symbol || "EUR/USD").toUpperCase();
    const interval = String(req.query.interval || "1min");
    const outputsize = Number(req.query.outputsize ?? 250);
    const packet = await getCandles(symbol, interval, outputsize, String(req.query.platform||""));
    res.set("Cache-Control", "no-store");
    res.json({ ...packet, symbol, interval, timezone: "UTC" });
  } catch (error) {
    res.status(error instanceof AnalysisError ? 422 : error instanceof MarketFeedError ? error.status : error.status===429?429:502).json({
      error: error instanceof AnalysisError || error instanceof MarketFeedError ? error.message : "Could not retrieve market data."
    });
  }
});

// Shared public market-data snapshots, never member account data.
const chartSnapshots = new Map();
const chartKey = (platform,symbol,interval) => platform+":"+symbol+":"+interval;
function readChart(platform,symbol){
  const data=chartSnapshots.get(chartKey(platform,symbol,"1min"));
  if(!data)return null;
  const closeTime=Date.parse(data.lastCandle.datetime.replace(" ","T")+"Z")+60000;
  return {...data,stale:Boolean(data.stale||Date.now()-closeTime>60000)};
}
async function analyzeSymbol(symbol, interval, platform) {
  const packet = await getCandles(symbol, interval, 200, platform);
  const candles = closedCandles(packet.values, interval);
  const analysis = analyze(candles);
  const intervalMs = Number.parseInt(interval, 10) * 60000;
  const age = Date.now() - (Date.parse(candles.at(-1).datetime.replace(" ", "T") + "Z") + intervalMs);
  const stale = packet.stale || age > intervalMs;
  if (stale) { analysis.direction = "WAIT"; analysis.reasons.push("Market data is stale"); }
  const data={source:packet.source, ...(packet.platform?{platform:packet.platform,venue:packet.venue}:{}), symbol, interval, lastCandle:candles.at(-1), candles:candles.slice(-60), analysis, timezone:"UTC", stale};
  if(symbol.endsWith(" OTC")&&["Pocket Option","Quotex"].includes(platform)&&ALL_PAIRS.includes(symbol)&&interval==="1min")chartSnapshots.set(chartKey(platform,symbol,interval),data);
  return data;
}
app.get("/api/analyze", async (req, res) => {
  try {
    const symbol = String(req.query.symbol || "EUR/USD").toUpperCase();
    const interval = String(req.query.interval || "1min");
    res.set("Cache-Control", "no-store");
    res.json(await analyzeSymbol(symbol,interval,String(req.query.platform||"")));
  } catch (error) {
    res.status(error instanceof AnalysisError ? 422 : error instanceof MarketFeedError ? error.status : error.status===429?429:502).json({
      error: error instanceof AnalysisError || error instanceof MarketFeedError ? error.message : "Could not retrieve market data."
    });
  }
});

const scanBudget = createScanBudget();
app.get("/api/market-replay", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  const symbol = "EUR/USD";
  try {
    const packet = await scanBudget("replay:"+symbol,()=>getForex(symbol,"1min",200));
    const rounds = replayMarket(packet.values);
    if (!rounds.length) return res.status(503).json({error:"شموع الفاصل الزمني غير كافية للاختبار."});
    res.json({symbol, source:packet.source, rounds});
  } catch {
    res.status(503).json({error:"بيانات الفوركس غير متاحة حالياً. حاول تحديث الصفحة لاحقاً."});
  }
});
app.get("/api/auto-scan", async (req,res) => {
  const symbols = [...new Set(String(req.query.symbols||"").split(","))];
  const interval = String(req.query.interval||"5min");
  const platform=String(req.query.platform||"");
  if(symbols.some(s=>s.endsWith(" OTC"))&&!["Pocket Option","Quotex"].includes(platform))return res.status(400).json({error:"Select the OTC platform."});
  if(symbols.length<1 || symbols.length>3 || symbols.some(s=>!ALL_PAIRS.includes(s)) || !["1min","5min"].includes(interval)) {
    return res.status(400).json({error:"Unsupported pairs or interval."});
  }
  res.set("Cache-Control","no-store");
  res.json({mode:"paper-only",results:await scanSymbols(symbols,interval,platform,req.query.sequential==="1")});
});
async function scanSymbols(symbols,interval,platform,sequential,{minPayout=85,maxCandidates=Infinity}={}){
  let payouts={};
  if(sequential&&symbols.some(s=>s.endsWith(" OTC"))){
    try{payouts=await otcFeed.getPayouts(platform);}catch(error){
      const label=error.status===429?"limit":error.status===503?"otc-unavailable":[401,402,403].includes(error.status)?"otc-key-or-plan":"payout-unavailable";
      return symbols.map(symbol=>({symbol,error:label}));
    }
  }
  const candidates = new Set(symbols.filter(symbol=>payouts[symbol]?.open===true&&payouts[symbol].percent>=minPayout)
    .sort((a,b)=>payouts[b].percent-payouts[a].percent).slice(0,maxCandidates));
  const results = await Promise.all(symbols.map(async symbol=>{
    try {
      if(sequential){
        if(!payouts[symbol]?.open)return {symbol,error:"payout-unavailable"};
        if(payouts[symbol].percent<minPayout)return {symbol,error:"payout-low",payout:payouts[symbol]};
        if(!candidates.has(symbol))return {symbol,error:"waiting",payout:payouts[symbol]};
      }
      const data = await scanBudget((symbol.endsWith(" OTC")?platform:"forex")+":"+symbol+":"+interval,()=>analyzeSymbol(symbol,interval,platform));
      return {symbol,data,...(payouts[symbol]?{payout:payouts[symbol]}:{})};
    } catch(error) {
      return {symbol,error: error.status===429?"limit":symbol.endsWith(" OTC")?(error.status===503?"otc-unavailable":[401,403].includes(error.status)?"otc-key-or-plan":error.status===409?"otc-closed":"otc-data-unavailable"):"market-data-unavailable"};
    }
  }));
  return results;
}

const gateway=createBrokerGateway({
 url:process.env.BT5AB_EXECUTOR_URL||"",token:process.env.BT5AB_EXECUTOR_TOKEN||"",
 demoBrokers:(process.env.BT5AB_EXECUTOR_DEMO_BROKERS||"").split(",").map(x=>x.trim()).filter(Boolean),
 approvedBrokers:process.env.BT5AB_EXECUTOR_PERSISTENCE_CONFIRMED==="yes"&&process.env.BT5AB_MEMBERS_FILE?(process.env.BT5AB_EXECUTOR_APPROVED_BROKERS||"").split(",").map(x=>x.trim()).filter(Boolean):[]
});
const memberService=createMemberCopy({
  gateway,readChart,
  loadChart:(platform,symbol)=>scanBudget(chartKey(platform,symbol,"1min"),()=>analyzeSymbol(symbol,"1min",platform)),
  file:process.env.BT5AB_MEMBERS_FILE||path.join(__dirname,".data","members.json"),
  adminKey:process.env.BT5AB_ADMIN_KEY||"",
  adminPassword:process.env.BT5AB_ADMIN_PASSWORD||"",
  scan:(platform,symbols,options)=>scanSymbols(symbols,"1min",platform,true,options),
  loadCandles:async(platform,symbol)=>closedCandles((await getCandles(symbol,"1min",200,platform)).values,"1min")
});
mountMemberCopy(app,{service:memberService});
setInterval(()=>memberService.tickAll(),5000).unref();

app.use((req, res) =>
  res.status(404).json({ error: "Route not found" })
);

app.listen(PORT, "0.0.0.0", () =>
  console.log(`BT5AB server listening on port ${PORT}`)
);



