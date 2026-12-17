import express from "express";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config();

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const API_KEY = (process.env.TWELVE_DATA_API_KEY || "").trim();
const apiKeyConfigured = Boolean(API_KEY && API_KEY !== "PASTE_NEW_KEY_HERE");

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (_req, res) =>
  res.sendFile(path.join(__dirname, "public", "index.html"))
);

app.get("/api/health", (_req, res) =>
  res.json({
    app: "BT5AB AUTO COPY",
    server: "online",
    apiKeyConfigured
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

  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

function analyze(candles) {
  const close = candles.map(c => c.close);
  if (close.length < 60) throw new RequestError(422, "Not enough candles.");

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
    const outputsize = Number(req.query.outputsize ?? 250);
    const values = await getCandles(symbol, interval, outputsize);
    res.set("Cache-Control", "no-store");
    res.json({ source: "Twelve Data", symbol, interval, values });
  } catch (error) {
    res.status(error instanceof RequestError ? error.status : 502).json({
      error: error instanceof RequestError ? error.message : "Could not retrieve market data."
    });
  }
});

app.get("/api/analyze", async (req, res) => {
  try {
    const symbol = String(req.query.symbol || "EUR/USD").toUpperCase();
    const interval = String(req.query.interval || "1min");
    const candles = (await getCandles(symbol, interval, 200)).reverse();
    res.set("Cache-Control", "no-store");
    res.json({
      source: "Twelve Data",
      symbol,
      interval,
      lastCandle: candles.at(-1),
      analysis: analyze(candles)
    });
  } catch (error) {
    res.status(error instanceof RequestError ? error.status : 502).json({
      error: error instanceof RequestError ? error.message : "Could not retrieve market data."
    });
  }
});

app.use((req, res) =>
  res.status(404).json({ error: "Route not found" })
);

app.listen(PORT, "0.0.0.0", () =>
  console.log(`BT5AB server listening on port ${PORT}`)
);
