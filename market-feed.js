// Public FX market data only. Never substitute Forex prices for broker OTC.
import { FOREX_PAIRS } from "./public/pairs.js";
import { closedCandles } from "./analysis.js";
export const SOURCES = ["Twelve Data", "Yahoo Finance"];
export class MarketFeedError extends Error {
  constructor(status,message){super(message);this.status=status;}
}
const fail=(status,message)=>new MarketFeedError(status,message);
const utc=(ms)=>new Date(ms).toISOString().slice(0,19).replace("T"," ");
function candle(datetime,open,high,low,close){
  const nums=[open,high,low,close];
  if(nums.some(x=>x===null||x===undefined||x===""))return null;
  const [o,h,l,c]=nums.map(Number);
  if(![o,h,l,c].every(x=>Number.isFinite(x)&&x>0)||h<Math.max(o,c,l)||l>Math.min(o,c))return null;
  return {datetime,open:o,high:h,low:l,close:c};
}
export function parseYahoo(payload,symbol){
  const result=payload?.chart?.result?.[0];
  const expected=symbol.replace("/","")+"=X";
  if(result?.meta?.symbol!==expected||!Array.isArray(result.timestamp))throw fail(502,"Yahoo Finance returned no verified candles for this pair.");
  const q=result.indicators?.quote?.[0];
  if(!q)throw fail(502,"Yahoo Finance returned no price history.");
  return result.timestamp.flatMap((t,i)=>{
    if(!Number.isFinite(t)||t<=0||t>8640000000000)return [];
    const row=candle(utc(t*1000),q.open?.[i],q.high?.[i],q.low?.[i],q.close?.[i]);
    return row?[row]:[];
  });
}
export function createMarketFeed({apiKey="",fetchImpl=fetch,clock=Date.now}={}){
  const configured=Boolean(apiKey&&apiKey!=="PASTE_NEW_KEY_HERE");
  async function request(url,headers){
    const res=await fetchImpl(url,{headers,signal:AbortSignal.timeout(9000)});
    if(!res.ok)throw fail(res.status===429?429:502,"Market provider rejected request.");
    return res.json();
  }
  async function twelve(symbol,interval,size){
    if(!configured)throw fail(503,"Twelve Data not configured.");
    const url=new URL("https://api.twelvedata.com/time_series");
    url.search=new URLSearchParams({symbol,interval,outputsize:String(size),format:"JSON",timezone:"UTC"});
    const d=await request(url,{Authorization:"apikey "+apiKey});
    if(d.status==="error"||d.code||!Array.isArray(d.values))throw fail(Number(d.code)===429?429:502,"Twelve Data unavailable.");
    return d.values.flatMap(c=>{
      const row=candle(c.datetime,c.open,c.high,c.low,c.close);return row?[row]:[];
    });
  }
  async function yahoo(symbol,interval,size){
    const code=symbol.replace("/","")+"=X";
    const url=new URL("https://query1.finance.yahoo.com/v8/finance/chart/"+encodeURIComponent(code));
    url.search=new URLSearchParams({interval:{"1min":"1m","5min":"5m","15min":"15m"}[interval],range:interval==="1min"?"5d":"1mo"});
    const data=await request(url,{Accept:"application/json"});
    return parseYahoo(data,symbol);
  }
  return async function marketFeed(symbol,interval,size=200){
    if(!FOREX_PAIRS.includes(symbol))throw fail(400,"Only supported public Forex pairs are available; broker OTC requires its own feed.");
    if(!["1min","5min","15min"].includes(interval)||!Number.isInteger(size)||size<10||size>500)throw fail(400,"Invalid interval or candle count.");
    const now=clock(), ms=parseInt(interval)*60000, minHistory=Math.min(size,120);
    let latest=null,limited=false;
    for(const [source,get] of [["Twelve Data",twelve],["Yahoo Finance",yahoo]]){
      try{
        const rows=closedCandles(await get(symbol,interval,Math.min(500,size+1)),interval,now).slice(-size);
        if(rows.length<minHistory)continue;
        const last=Date.parse(rows.at(-1).datetime.replace(" ","T")+"Z")+ms;
        const packet={source,values:rows.reverse(),stale:now-last>ms};
        if(!packet.stale)return packet;
        if(!latest||packet.values[0].datetime>latest.values[0].datetime)latest=packet;
      }catch(e){if(e.status===429)limited=true;}
    }
    if(latest)return latest;
    throw fail(limited?429:503,"No verified market data available. No signal generated.");
  };
}
