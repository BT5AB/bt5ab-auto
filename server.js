import express from "express";
import { analyze, closedCandles, AnalysisError } from "./analysis.js";
import dotenv from "dotenv";
import { ALL_PAIRS } from "./public/pairs.js";
import { createScanBudget } from "./scan-budget.js";
import { createAutoDemoCopy } from "./auto-demo-copy.js";
import { createMarketFeed, MarketFeedError } from "./market-feed.js";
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
// Keep the original large HTML untouched and attach the new controls on serve.
const originalIndex = path.join(__dirname,"public","index.html");
app.get(["/","/index.html"], (_req,res) => {
  const html = readFileSync(originalIndex,"utf8");
  res.set("Cache-Control","no-store");
  res.type("html").send(html.replace("</body>","<script type=\"module\" src=\"/market-main.js?v=7\"></script></body>"));
});
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_req, res) =>
  res.json({
    app: "BT5AB AUTO COPY",
    server: "online",
    apiKeyConfigured,
    marketSources: ["Twelve Data", "Yahoo Finance"],
    copyMode: "local-simulation-only",
    brokerConnection: false
  })
);

const getCandles = createMarketFeed({apiKey: API_KEY});

app.get("/api/candles", async (req, res) => {
  try {
    const symbol = String(req.query.symbol || "EUR/USD").toUpperCase();
    const interval = String(req.query.interval || "1min");
    const outputsize = Number(req.query.outputsize ?? 250);
    const packet = await getCandles(symbol, interval, outputsize);
    res.set("Cache-Control", "no-store");
    res.json({ ...packet, symbol, interval, timezone: "UTC" });
  } catch (error) {
    res.status(error instanceof AnalysisError ? 422 : error instanceof MarketFeedError ? error.status : 502).json({
      error: error instanceof AnalysisError || error instanceof MarketFeedError ? error.message : "Could not retrieve market data."
    });
  }
});

async function analyzeSymbol(symbol, interval) {
  const packet = await getCandles(symbol, interval, 200);
  const candles = closedCandles(packet.values, interval);
  const analysis = analyze(candles);
  const intervalMs = Number.parseInt(interval, 10) * 60000;
  const age = Date.now() - (Date.parse(candles.at(-1).datetime.replace(" ", "T") + "Z") + intervalMs);
  const stale = packet.stale || age > intervalMs;
  if (stale) { analysis.direction = "WAIT"; analysis.reasons.push("Market data is stale"); }
  return {source:packet.source, symbol, interval, lastCandle:candles.at(-1), candles:candles.slice(-60), analysis, timezone:"UTC", stale};
}
app.get("/api/analyze", async (req, res) => {
  try {
    const symbol = String(req.query.symbol || "EUR/USD").toUpperCase();
    const interval = String(req.query.interval || "1min");
    res.set("Cache-Control", "no-store");
    res.json(await analyzeSymbol(symbol,interval));
  } catch (error) {
    res.status(error instanceof AnalysisError ? 422 : error instanceof MarketFeedError ? error.status : 502).json({
      error: error instanceof AnalysisError || error instanceof MarketFeedError ? error.message : "Could not retrieve market data."
    });
  }
});

const scanBudget = createScanBudget();
app.get("/api/auto-scan", async (req,res) => {
  const symbols = [...new Set(String(req.query.symbols||"").split(","))];
  const interval = String(req.query.interval||"5min");
  if(symbols.length<1 || symbols.length>3 || symbols.some(s=>!ALL_PAIRS.includes(s)) || !["1min","5min"].includes(interval)) {
    return res.status(400).json({error:"Unsupported pairs or interval."});
  }
  res.set("Cache-Control","no-store");
  const results = await Promise.all(symbols.map(async symbol=>{
    if(symbol.endsWith(" OTC")) return {symbol,error:"otc-unavailable"};
    try {
      const data = await scanBudget(symbol+":"+interval,()=>analyzeSymbol(symbol,interval));
      return {symbol,data};
    } catch(error) {
      return {symbol,error: error.status===429?"limit": "market-data-unavailable"};
    }
  }));
  res.json({mode:"paper-only",results});
});

app.use((req, res) =>
  res.status(404).json({ error: "Route not found" })
);

app.listen(PORT, "0.0.0.0", () =>
  console.log(`BT5AB server listening on port ${PORT}`)
);


