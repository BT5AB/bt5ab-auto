// Paper-only: a fresh eligible closed candle can create one simulated opportunity.
import {FOREX_PAIRS,PO_OTC_PAIRS,QX_REFERENCE_OTC} from "./pairs.js";
import {previewAutobotSignal} from "./executor-preview.js";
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
  return {evaluate(data, symbol, interval, strategies, selectedPlatform) {
    const now=clock(), duration=interval==="1min"?60:interval==="5min"?300:0;
    const otc=symbol.endsWith(" OTC");
    const validSource=otc?data?.source==="OTCharts"&&data.platform===selectedPlatform&&((selectedPlatform==="Pocket Option"&&data.venue==="otc"&&PO_OTC_PAIRS.includes(symbol))||(selectedPlatform==="Quotex"&&data.venue==="quotex"&&QX_REFERENCE_OTC.includes(symbol))):PAIRS.includes(symbol)&&["Twelve Data","Yahoo Finance"].includes(data?.source);
    if (!duration || !validSource || data?.symbol!==symbol ||
        data.interval!==interval ||
        data.timezone!=="UTC" || data.stale!==false) return {status:"waiting"};
    const stamp=data.lastCandle?.datetime;
    if (typeof stamp!=="string" || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(stamp))
      return {status:"waiting"};
    const closed=Date.parse(stamp.replace(" ","T")+"Z")+duration*1000;
    // Allow the feed up to one interval of lag. Never execute expired/future data.
    if (!Number.isFinite(closed)||closed>now||now-closed>duration*1000) return {status:"waiting"};
    const key=(otc?selectedPlatform:"forex")+":"+symbol+":"+interval;
    if ((last.get(key)??0)>=closed) return {status:"duplicate"};
    last.set(key,closed);
    const direction=strategies===undefined?data.analysis?.direction:selectedDirection(data.analysis?.votes,strategies);
    if (!["CALL","PUT"].includes(direction)) return {status:"waiting"};
    const orders=(otc?[selectedPlatform]:["Pocket Option","Quotex"]).map(platform=>({
      platform, symbol, direction, durationSeconds:duration,
      openedAt:now, expiresAt:now+duration*1000, mode:"paper-only"}));
    for(const order of orders){
      const preview=previewAutobotSignal(order,data);
      if(preview)order.executionPreview=preview;
    }
    return {status:"paper-copy",orders};
  }};
}


