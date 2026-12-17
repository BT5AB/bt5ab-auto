import express from "express";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config();

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.TWELVE_DATA_API_KEY;

app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));

// Friendly root check so opening the service URL never shows "Cannot GET /".
app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const allowedIntervals = new Set(["1min", "5min", "15min"]);
const symbolPattern = /^[A-Z0-9]{3,8}\/[A-Z0-9]{3,8}$/;

app.get(["/api/health", "/api/health/"], (_req, res) => {
  res.json({
    app: "BT5AB AUTO COPY",
    server: "online",
    apiKeyConfigured: Boolean(API_KEY)
  });
});

app.get("/api/candles", async (req, res) => {
  try {
    if (!API_KEY || API_KEY === "PASTE_NEW_KEY_HERE") {
      return res.status(503).json({
        error: "API key is not configured on the server.",
        hint: "Set TWELVE_DATA_API_KEY in the host Secrets / environment variables."
      });
    }

    const symbol = String(req.query.symbol || "EUR/USD").toUpperCase();
    const interval = String(req.query.interval || "1min");
    const outputsize = Math.min(Math.max(Number(req.query.outputsize || 100), 10), 500);

    if (!symbolPattern.test(symbol)) {
      return res.status(400).json({ error: "Invalid forex symbol. Example: EUR/USD" });
    }
    if (!allowedIntervals.has(interval)) {
      return res.status(400).json({ error: "Interval must be 1min, 5min, or 15min." });
    }

    const url = new URL("https://api.twelvedata.com/time_series");
    url.searchParams.set("symbol", symbol);
    url.searchParams.set("interval", interval);
    url.searchParams.set("outputsize", String(outputsize));
    url.searchParams.set("format", "JSON");

    const upstream = await fetch(url, {
      headers: { Authorization: `apikey ${API_KEY}` },
      signal: AbortSignal.timeout(15000)
    });

    const payload = await upstream.json();

    if (!upstream.ok || payload.status === "error" || payload.code) {
      return res.status(upstream.status || 502).json({
        error: payload.message || "Twelve Data request failed.",
        providerCode: payload.code || null
      });
    }

    res.set("Cache-Control", "no-store");
    res.json({
      source: "Twelve Data",
      symbol: payload.meta?.symbol || symbol,
      interval: payload.meta?.interval || interval,
      timezone: payload.meta?.exchange_timezone || null,
      values: payload.values || []
    });
  } catch (error) {
    res.status(502).json({
      error: "Could not retrieve market data.",
      detail: error.name === "TimeoutError" ? "Provider request timed out." : "Check server logs and provider status."
    });
  }
});

app.use((req, res) => {
  res.status(404).json({ error: "Route not found", path: req.path });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`BT5AB server listening on port ${PORT}`);
});
