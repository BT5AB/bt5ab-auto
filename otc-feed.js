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
export function createOTCFeed({keys={},fetchImpl=fetch,clock=Date.now,perDay=5,diagnostic=info=>console.info("OTCharts diagnostic",JSON.stringify(info))}={}){
 const budget=createScanBudget({clock,perMinute:4,perDay});
 const usageChecked=new Set();
 const configured=platform=>Object.hasOwn(OTC_BOOKS,platform)&&typeof keys[platform]==="string"&&keys[platform].startsWith("otc_live_")&&keys[platform].length>20;
 const options=platform=>({headers:{Authorization:"Bearer "+keys[platform],Accept:"application/json"},signal:AbortSignal.timeout(9000),redirect:"error"});
 // Usage is quota-free; run once per configured platform on failure, log only safe fields.
 async function checkUsage(platform){
  if(usageChecked.has(platform))return;
  usageChecked.add(platform);
  try{
   const response=await fetchImpl(new URL("https://otcharts.com/v1/usage"),options(platform));
   if(!response.ok){diagnostic({platform,usageHttpStatus:response.status});return;}
   const usage=await response.json();
   const books=Array.isArray(usage.books)?usage.books.filter(x=>["otc","quotex","iq","binodex","forex","po_live","quotex_live"].includes(x)):[];
   diagnostic({platform,usageHttpStatus:response.status,bookAllowed:books.includes(OTC_BOOKS[platform].venue),remaining:Number.isFinite(usage.requests?.remaining)?usage.requests.remaining:null});
  }catch{diagnostic({platform,usageNetworkError:true});}
 }
 // A fresh catalogue is the documented payout source; it shares the candle quota.
 async function getPayouts(platform){
  if(!configured(platform))throw err(503,"OTC data key not configured.");
  const book=OTC_BOOKS[platform];
  return budget("payouts:"+platform,async()=>{
   const url=new URL("https://otcharts.com/v1/symbols");
   url.search=new URLSearchParams({venue:book.venue});
   const res=await fetchImpl(url,options(platform));
   if(!res.ok){await checkUsage(platform);throw err([401,402,403,429].includes(res.status)?res.status:502,"OTC payout catalogue unavailable.");}
   const data=await res.json();
   if(data?.venue!==book.venue||!Array.isArray(data.symbols))throw err(502,"Wrong OTC payout catalogue.");
   const observedAt=clock(), payouts={};
   for(const symbol of book.pairs){
    const code=symbol.replace("/","").replace(" OTC","_otc");
    const matches=data.symbols.filter(x=>x.symbol===code);
    if(matches.length!==1)continue;
    const row=matches[0];
    if(row.open!==true||row.isOtc!==true||!Number.isFinite(row.payout)||row.payout<0||row.payout>100)continue;
    payouts[symbol]={source:OTC_SOURCE,platform,symbol,percent:row.payout,open:true,observedAt};
   }
   return payouts;
  });
 }
 async function get(platform,symbol,interval,size=200){
  const {book,code}=otcInstrument(platform,symbol);
  if(!["1min","5min"].includes(interval)||!Number.isInteger(size)||size<10||size>500)throw err(400,"Invalid interval or size.");
  if(!configured(platform))throw err(503,"OTC data key not configured.");
  // All public routes share a small daily budget; never send a key to the browser.
  return budget([platform,symbol,interval,size].join(":"),async()=>{
   const url=new URL("https://otcharts.com/v1/candles");
   // The provided sample uses timeframe=1m, and the documented default is 60s.
   // For five minutes use the documented explicit tf=300.
   url.search=new URLSearchParams({venue:book.venue,symbol:code,...(interval==="1min"?{timeframe:"1m"}:{tf:"300"}),limit:String(Math.min(size+1,500))});
   let res;
   try{res=await fetchImpl(url,options(platform));}
   catch{diagnostic({platform,symbol,interval,networkError:true});await checkUsage(platform);throw err(502,"OTCharts network request failed.");}
   if(!res.ok){
    diagnostic({platform,symbol,interval,candleHttpStatus:res.status});
    await checkUsage(platform);
    throw err([401,403,404,429].includes(res.status)?res.status:502,"OTCharts candle HTTP "+res.status+".");
   }
   try{return parseOTCCandles(await res.json(),{platform,symbol,interval,now:clock(),size});}
   catch(error){diagnostic({platform,symbol,interval,candleHttpStatus:res.status,validationStatus:error instanceof MarketFeedError?error.status:502});throw error;}
  });
 }
 return {get,getPayouts,configured,perDay};
}

