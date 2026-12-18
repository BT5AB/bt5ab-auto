import {PO_OTC_PAIRS,QX_REFERENCE_OTC} from "./public/pairs.js";
import {closedCandles} from "./analysis.js";
import {MarketFeedError} from "./market-feed.js";
import {createScanBudget} from "./scan-budget.js";
export const OTC_BOOKS={"Pocket Option":{venue:"otc",offset:7200,pairs:PO_OTC_PAIRS},"Quotex":{venue:"quotex",offset:0,pairs:QX_REFERENCE_OTC}};
export const OTC_SOURCE="OTCharts";
const err=(status,message)=>new MarketFeedError(status,message);
const utc=t=>new Date(t*1000).toISOString().slice(0,19).replace("T"," ");
export function otcInstrument(platform,symbol){
 const book=OTC_BOOKS[platform];
 if(!Object.hasOwn(OTC_BOOKS,platform)||!book.pairs.includes(symbol))throw err(400,"Unsupported broker OTC pair.");
 return {book,code:symbol.replace("/","").replace(" OTC","_otc")};
}
export function parseOTCCandles(payload,{platform,symbol,interval,now=Date.now(),size=200}){
 const {book,code}=otcInstrument(platform,symbol);
 const seconds=parseInt(interval,10)*60;
 if(!["1min","5min"].includes(interval)||payload?.symbol!==code||payload.interval!==seconds+"s"||!Array.isArray(payload.candles))throw err(502,"OTC provider returned mismatched data.");
 // Venue is specified in the request and checked if the response includes it.
 if(payload.venue!==undefined&&payload.venue!==book.venue)throw err(502,"Wrong OTC book.");
 if(payload.open===false)throw err(409,"This OTC instrument is closed.");
 const rows=payload.candles.flatMap(c=>{
  if(!Number.isSafeInteger(c.time)||c.time<=book.offset||c.time-book.offset>Math.floor(now/1000)||c.closed===false)return [];
  const nums=[c.open,c.high,c.low,c.close];if(!nums.every(v=>typeof v==="number"&&Number.isFinite(v)&&v>0))return [];
  return [{datetime:utc(c.time-book.offset),open:c.open,high:c.high,low:c.low,close:c.close}];
 });
 const verified=closedCandles(rows,interval,now).slice(-size);
 if(verified.length<Math.min(size,120))throw err(422,"Not enough verified OTC candles.");
 // Indicators require consecutive bars; do not bridge a missing interval.
 for(let i=1;i<verified.length;i++)if(Date.parse(verified[i].datetime.replace(" ","T")+"Z")-Date.parse(verified[i-1].datetime.replace(" ","T")+"Z")!==seconds*1000)throw err(422,"OTC candle series contains gaps.");
 const newest=Date.parse(verified.at(-1).datetime.replace(" ","T")+"Z")+seconds*1000;
 return {source:OTC_SOURCE,platform,venue:book.venue,values:verified.reverse(),stale:now-newest>seconds*1000};
}
export function createOTCFeed({keys={},fetchImpl=fetch,clock=Date.now,perDay=5}={}){
 const budget=createScanBudget({clock,perMinute:3,perDay});
 const configured=platform=>Object.hasOwn(OTC_BOOKS,platform)&&typeof keys[platform]==="string"&&keys[platform].startsWith("otc_live_")&&keys[platform].length>20;
 async function get(platform,symbol,interval,size=200){
  const {book,code}=otcInstrument(platform,symbol);
  if(!["1min","5min"].includes(interval)||!Number.isInteger(size)||size<10||size>500)throw err(400,"Invalid interval or size.");
  if(!configured(platform))throw err(503,"OTC data key not configured.");
  // All public routes share a small daily budget; never send a key to the browser.
  return budget([platform,symbol,interval,size].join(":"),async()=>{
   const url=new URL("https://otcharts.com/v1/candles");
   url.search=new URLSearchParams({venue:book.venue,symbol:code,tf:String(parseInt(interval)*60),limit:String(Math.min(size+1,500))});
   const res=await fetchImpl(url,{headers:{Authorization:"Bearer "+keys[platform],Accept:"application/json"},signal:AbortSignal.timeout(9000),redirect:"error"});
   if(!res.ok)throw err([401,403,404,429].includes(res.status)?res.status:502,"OTCharts feed not available for this key or instrument.");
   return parseOTCCandles(await res.json(),{platform,symbol,interval,now:clock(),size});
  });
 }
 return {get,configured,perDay};
}
