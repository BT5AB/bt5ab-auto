
import express from "express";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config();

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.TWELVE_DATA_API_KEY;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (_req, res) =>
  res.sendFile(path.join(__dirname, "public", "index.html"))
);

app.get("/api/health", (_req, res) =>
  res.json({
    app: "BT5AB AUTO COPY",
    server: "online",
    apiKeyConfigured: Boolean(API_KEY)
  })
);

const intervals = new Set(["1min", "5min", "15min"]);

async function getCandles(symbol = "EUR/USD", interval = "1min") {
  if (!API_KEY) throw new Error("API key is not configured.");
  if (!/^[A-Z]{3}\/[A-Z]{3}$/.test(symbol))
    throw new Error("Invalid currency pair.");
  if (!intervals.has(interval))
    throw new Error("Invalid interval.");

  const url = new URL("https://api.twelvedata.com/time_series");
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("interval", interval);
  url.searchParams.set("outputsize", "200");
  url.searchParams.set("format", "JSON");

  const response = await fetch(url, {
    headers: { Authorization: `apikey ${API_KEY}` }
  });
  const data = await response.json();

  if (!response.ok || data.status === "error" || data.code)
    throw new Error(data.message || "Price provider error.");

  const values = (data.values || []).map(c => ({
    datetime: c.datetime,
    open: Number(c.open),
    high: Number(c.high),
    low: Number(c.low),
    close: Number(c.close)
  })).reverse();

  return values;
}

function ema(values, period) {
  const k = 2 / (period + 1);
  let result = values[0];
  const output = [result];

  for (let i = 1; i < values.length; i++) {
    result = values[i] * k + result * (1 - k);
    output.push(result);
  }
  return output;
}

function rsi(values, period = 14) {
  if (values.length <= period) return null;
  let gains = 0, losses = 0;

  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    if (change > 0) gains += change;
    else losses -= change;
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(change, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-change, 0)) / period;
  }

  if (avgLoss === 0) return 100;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

function analyze(candles) {
  const close = candles.map(c => c.close);
  if (close.length < 60) throw new Error("Not enough candles.");

  const e20 = ema(close, 20);
  const e50 = ema(close, 50);
  const e12 = ema(close, 12);
  const e26 = ema(close, 26);
  const macd = e12.map((v, i) => v - e26[i]);
  const signal = ema(macd, 9);
  const last = close.length - 1;
  const r = rsi(close);

  let score = 0;
  const reasons = [];

  if (e20[last] > e50[last]) {
    score += 25;
    reasons.push("EMA trend bullish");
  } else {
    score -= 25;
    reasons.push("EMA trend bearish");
  }

  if (close[last] > e20[last]) score += 15;
  else score -= 15;

  if (macd[last] > signal[last]) score += 20;
  else score -= 20;

  if (r >= 50 && r < 70) score += 20;
  else if (r < 50 && r > 30) score -= 20;

  const direction =
    score >= 40 ? "CALL" :
    score <= -40 ? "PUT" : "WAIT";

  return {
    direction,
    score,
    indicators: {
      EMA20: e20[last],
      EMA50: e50[last],
      RSI14: r,
      MACD: macd[last],
      MACDSignal: signal[last]
    },
    reasons,
    candleCount: candles.length,
    note: "Experimental analysis only. No trades are executed."
  };
}

app.get("/api/candles", async (req, res) => {
  try {
    const symbol = String(req.query.symbol || "EUR/USD").toUpperCase();
    const interval = String(req.query.interval || "1min");
    const values = await getCandles(symbol, interval);
    res.json({ source: "Twelve Data", symbol, interval, values });
  } catch (error) {
    res.status(502).json({ error: error.message });
  }
});

app.get("/api/analyze", async (req, res) => {
  try {
    const symbol = String(req.query.symbol || "EUR/USD").toUpperCase();
    const interval = String(req.query.interval || "1min");
    const candles = await getCandles(symbol, interval);
    res.json({
      source: "Twelve Data",
      symbol,
      interval,
      lastCandle: candles.at(-1),
      analysis: analyze(candles)
    });
  } catch (error) {
    res.status(502).json({ error: error.message });
  }
});

app.use((req, res) =>
  res.status(404).json({ error: "Route not found" })
);

app.listen(PORT, "0.0.0.0", () =>
  console.log(`BT5AB server listening on port ${PORT}`)
);
