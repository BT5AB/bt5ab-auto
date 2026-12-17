// Paper-only: a fresh eligible closed candle can create one simulated opportunity.
export const PAIRS = ["EUR/USD","GBP/USD","USD/JPY","AUD/USD","EUR/GBP","USD/CAD"];
export function createMarketAuto({clock=Date.now}={}) {
  const last = new Map();
  return {evaluate(data, symbol, interval) {
    const now=clock(), duration=interval==="1min"?60:interval==="5min"?300:0;
    if (!duration || !PAIRS.includes(symbol) || data?.symbol!==symbol ||
        data.interval!==interval || data.source!=="Twelve Data" ||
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
    if (!["CALL","PUT"].includes(data.analysis?.direction)) return {status:"waiting"};
    const orders=["Pocket Option","Quotex"].map(platform=>({
      platform, symbol, direction:data.analysis.direction, durationSeconds:duration,
      openedAt:now, expiresAt:now+duration*1000, mode:"paper-only"}));
    return {status:"paper-copy",orders};
  }};
}
