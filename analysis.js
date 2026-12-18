import { legacyAnalysis } from "./legacy-strategy.js";
export class AnalysisError extends Error {}
const intervals = {"1min":60000,"5min":300000,"15min":900000};
export function closedCandles(values, interval, now = Date.now()) {
  const duration = intervals[interval];
  if (!duration) throw new AnalysisError("Invalid interval.");
  const unique = new Map();
  for (const c of values) {
    if (!c || typeof c.datetime !== "string" || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(c.datetime)) continue;
    const time = Date.parse(c.datetime.replace(" ", "T") + "Z");
    if (!Number.isFinite(time) || time + duration > now) continue;
    if (![c.open,c.high,c.low,c.close].every(v => Number.isFinite(v) && v > 0)) continue;
    if (c.high < Math.max(c.open,c.close,c.low) || c.low > Math.min(c.open,c.close)) continue;
    unique.set(time, c);
  }
  return [...unique.entries()].sort((a,b)=>a[0]-b[0]).map(([,c])=>c);
}

function ema(values, period) {
  const k = 2 / (period + 1);
  let result = values[0];
  const output = [result];

  for (let i = 1; i < values.length; i++) {
    result += k * (values[i] - result);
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


// BT5AB short-term candle analysis; diagnostics only, no execution.
function wolfIndicators(bars, close) {
 const n=14, i=close.length-1;
 const e5=ema(close,5)[i], e9=ema(close,9)[i], e21=ema(close,21)[i];
 let tr=0,p=0,m=0,adx=0,dxs=[];
 for(let j=1;j<bars.length;j++){
  const a=bars[j],b=bars[j-1],up=a.high-b.high,down=b.low-a.low;
  const t=Math.max(a.high-a.low,Math.abs(a.high-b.close),Math.abs(a.low-b.close));
  const plus=up>down&&up>0?up:0,minus=down>up&&down>0?down:0;
  if(j<=n){tr+=t;p+=plus;m+=minus;}else{tr=tr-tr/n+t;p=p-p/n+plus;m=m-m/n+minus;}
  if(j>=n){const dx=p+m?100*Math.abs(p-m)/(p+m):0;dxs.push(dx);if(dxs.length===n)adx=dxs.reduce((a,b)=>a+b,0)/n;else if(dxs.length>n)adx=(adx*(n-1)+dx)/n;}
 }
 const body=bars.slice(-3).reduce((s,b)=>s+(b.close-b.open)/Math.max(1e-12,b.high-b.low),0);
 return {EMA5:e5,EMA9:e9,EMA21:e21,ADX14:adx,DIPlus14:tr?100*p/tr:0,DIMinus14:tr?100*m/tr:0,body3:body,momentum3:close[i]-close[i-3]};
}

export function analyze(candles) {
  const close = candles.map(c => c.close);
  if (close.length < 60) throw new AnalysisError("Not enough closed candles.");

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
  } else if (e20[last] < e50[last]) {
    score -= 25;
    reasons.push("EMA trend bearish");
  }

  if (close[last] > e20[last]) score += 15;
  else if (close[last] < e20[last]) score -= 15;

  if (macd[last] > signal[last]) score += 20;
  else if (macd[last] < signal[last]) score -= 20;

  if (r > 50 && r < 70) score += 20;
  else if (r < 50 && r > 30) score -= 20;

  const direction =
    score >= 40 ? "CALL" :
    score <= -40 ? "PUT" : "WAIT";

  // Experimental per-indicator observations used by the paper-only selector.
  const window = close.slice(-20);
  const mean = window.reduce((a,b)=>a+b,0)/window.length;
  const std = Math.sqrt(window.reduce((a,b)=>a+(b-mean)**2,0)/window.length);
  const c = candles[last], prev = candles[last-1];
  const legacy = legacyAnalysis(candles);
  const votes = {
    "RSI": r > 50 && r < 70 ? 1 : r < 50 && r > 30 ? -1 : 0,
    "MACD": Math.sign(macd[last]-signal[last]),
    "EMA 20/50": e20[last]>e50[last] && c.close>e20[last] ? 1 : e20[last]<e50[last] && c.close<e20[last] ? -1 : 0,
    "Bollinger": std>0 && c.close>mean+2*std ? 1 : std>0 && c.close<mean-2*std ? -1 : 0,
    "Price Action": c.close>prev.high ? 1 : c.close<prev.low ? -1 : 0,
    "BT5AB القديم": legacy.vote
  };

  return {
    votes,
    legacy,
    direction,
    score,
    indicators: {
      ...wolfIndicators(candles, close),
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


