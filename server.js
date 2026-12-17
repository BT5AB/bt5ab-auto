import express from "express";
import { analyze, closedCandles, AnalysisError } from "./analysis.js";
import dotenv from "dotenv";
import { ALL_PAIRS } from "./public/pairs.js";
import { createScanBudget } from "./scan-budget.js";
import { createAutoDemoCopy } from "./auto-demo-copy.js";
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
  res.type("html").send(html.replace("</body>","<script type=\"module\" src=\"/market-main.js?v=4\"></script></body>"));
});
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_req, res) =>
  res.json({
    app: "BT5AB AUTO COPY",
    server: "online",
    apiKeyConfigured,
    copyMode: "local-simulation-only",
    brokerConnection: false
  })
);

const intervals = new Set(["1min", "5min", "15min"]);

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function getCandles(symbol = "EUR/USD", interval = "1min", outputsize = 250) {
  if (!/^[A-Z]{3}\/[A-Z]{3}$/.test(symbol))
    throw new RequestError(400, "Invalid forex pair. Example: EUR/USD. OTC is not supported.");
  if (!intervals.has(interval))
    throw new RequestError(400, "Interval must be 1min, 5min, or 15min.");
  if (!Number.isInteger(outputsize) || outputsize < 10 || outputsize > 500)
    throw new RequestError(400, "Outputsize must be an integer from 10 to 500.");
  if (!apiKeyConfigured)
    throw new RequestError(503, "Set TWELVE_DATA_API_KEY in the server environment variables.");

  const url = new URL("https://api.twelvedata.com/time_series");
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("interval", interval);
  url.searchParams.set("outputsize", String(outputsize));
  url.searchParams.set("format", "JSON");
  url.searchParams.set("timezone", "UTC");

  const response = await fetch(url, {
    headers: { Authorization: `apikey ${API_KEY}` },
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json();

  if (!response.ok || data.status === "error" || data.code) {
    const code = Number(data.code || response.status);
    const status = [400, 401, 403, 404, 429].includes(code) ? code : 502;
    const message = status === 429
      ? "Twelve Data rate limit reached. Try again later."
      : status === 401 || status === 403
        ? "Twelve Data rejected the request. Check the API key and subscription."
        : status === 400 || status === 404
          ? "Twelve Data does not support this request or currency pair."
          : "Market data provider unavailable.";
    throw new RequestError(status, message);
  }
  if (!Array.isArray(data.values))
    throw new RequestError(502, "Market data provider returned no candles.");

  const values = (data.values || []).map(c => ({
    datetime: c.datetime,
    open: Number(c.open),
    high: Number(c.high),
    low: Number(c.low),
    close: Number(c.close)
  })).filter(c => typeof c.datetime === "string" &&
    [c.open, c.high, c.low, c.close].every(Number.isFinite))
    .sort((a, b) => b.datetime.localeCompare(a.datetime));

  return values;
}

app.get("/api/candles", async (req, res) => {
  try {
    const symbol = String(req.query.symbol || "EUR/USD").toUpperCase();
    const interval = String(req.query.interval || "1min");
    const outputsize = Number(req.query.outputsize ?? 250);
    const values = await getCandles(symbol, interval, outputsize);
    res.set("Cache-Control", "no-store");
    res.json({ source: "Twelve Data", symbol, interval, timezone: "UTC", values });
  } catch (error) {
    res.status(error instanceof AnalysisError ? 422 : error instanceof RequestError ? error.status : 502).json({
      error: error instanceof AnalysisError || error instanceof RequestError ? error.message : "Could not retrieve market data."
    });
  }
});

async function analyzeSymbol(symbol, interval) {
  const candles = closedCandles(await getCandles(symbol, interval, 200), interval);
  const analysis = analyze(candles);
  const intervalMs = Number.parseInt(interval, 10) * 60000;
  const age = Date.now() - (Date.parse(candles.at(-1).datetime.replace(" ", "T") + "Z") + intervalMs);
  const stale = age > 2 * intervalMs;
  if (stale) { analysis.direction = "WAIT"; analysis.reasons.push("Market data is stale"); }
  return {source:"Twelve Data", symbol, interval, lastCandle:candles.at(-1), analysis, timezone:"UTC", stale};
}
app.get("/api/analyze", async (req, res) => {
  try {
    const symbol = String(req.query.symbol || "EUR/USD").toUpperCase();
    const interval = String(req.query.interval || "1min");
    res.set("Cache-Control", "no-store");
    res.json(await analyzeSymbol(symbol,interval));
  } catch (error) {
    res.status(error instanceof AnalysisError ? 422 : error instanceof RequestError ? error.status : 502).json({
      error: error instanceof AnalysisError || error instanceof RequestError ? error.message : "Could not retrieve market data."
    });
  }
});

const scanBudget = createScanBudget();
app.get("/api/auto-scan", async (req,res) => {
  const symbols = [...new Set(String(req.query.symbols||"").split(","))];
  const interval = String(req.query.interval||"5min");
  if(symbols.length!==3 || symbols.some(s=>!ALL_PAIRS.includes(s)) || !["1min","5min"].includes(interval)) {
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


