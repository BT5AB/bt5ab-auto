// Paper-only: a fresh eligible closed candle can create one simulated opportunity.
import {FOREX_PAIRS} from "./pairs.js";
export const PAIRS = FOREX_PAIRS;
export function selectedDirection(votes, names) {
  if (!Array.isArray(names) || !names.length || new Set(names).size!==names.length ||
      !names.every(n=>[-1,0,1].includes(votes?.[n]))) return "WAIT";
  const required=Math.ceil(names.length*2/3);
  return names.filter(n=>votes[n]===1).length>=required?"CALL":
    names.filter(n=>votes[n]===-1).length>=required?"PUT":"WAIT";
}
export function createMarketAuto({clock=Date.now}={}) {
  const last = new Map();
  return {evaluate(data, symbol, interval, strategies) {
    const now=clock(), duration=interval==="1min"?60:interval==="5min"?300:0;
    if (!duration || !PAIRS.includes(symbol) || data?.symbol!==symbol ||
        data.interval!==interval || !["Twelve Data","Yahoo Finance"].includes(data.source) ||
        data.timezone!=="UTC" || data.stale!==false) return {status:"waiting"};
    const stamp=data.lastCandle?.datetime;
    if (typeof stamp!=="string" || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(stamp))
      return {status:"waiting"};
    const closed=Date.parse(stamp.replace(" ","T")+"Z")+duration*1000;
    // Allow the feed up to one interval of lag. Never execute expired/future data.
    if (!Number.isFinite(closed)||closed>now||now-closed>duration*1000) return {status:"waiting"};
    const key=symbol+":"+interval;
    if ((last.get(key)??0)>=closed) return {status:"duplicate"};
    last.set(key,closed);
    const direction=strategies===undefined?data.analysis?.direction:selectedDirection(data.analysis?.votes,strategies);
    if (!["CALL","PUT"].includes(direction)) return {status:"waiting"};
    const orders=["Pocket Option","Quotex"].map(platform=>({
      platform, symbol, direction, durationSeconds:duration,
      openedAt:now, expiresAt:now+duration*1000, mode:"paper-only"}));
    return {status:"paper-copy",orders};
  }};
}

