// Port of BT5AB's earlier trend/reversion/pulse selector, restricted to
// validated closed candles supplied by the current server. No network calls.
const sign=x=>x>0?1:x<0?-1:0;
const clamp=x=>Math.max(-1,Math.min(1,x));
function ema(v,p){
 let x=v[0];const k=2/(p+1);return v.map((n,i)=>i?(x+=k*(n-x)):x);
}
function features(bars){
 const c=bars.map(b=>b.close),a=ema(c,12),b=ema(c,26),line=c.map((x,i)=>a[i]-b[i]),sg=ema(line,9);
 const mean=[],sd=[],rsi=[null],stoch=[];let gain=0,loss=0;
 for(let i=0;i<c.length;i++){
  const w=c.slice(Math.max(0,i-19),i+1),m=w.reduce((s,x)=>s+x,0)/w.length;
  mean.push(i>=19?m:null);sd.push(i>=19?Math.sqrt(w.reduce((s,x)=>s+(x-m)**2,0)/w.length):null);
  if(i>0){const d=c[i]-c[i-1],g=Math.max(d,0),l=Math.max(-d,0);
   if(i<=14){gain+=g;loss+=l;if(i===14){gain/=14;loss/=14;}}
   else{gain=(gain*13+g)/14;loss=(loss*13+l)/14;}
   rsi.push(i<14?null:loss===0?(gain===0?50:100):100-100/(1+gain/loss));
  }
  const window=bars.slice(Math.max(0,i-13),i+1),hi=Math.max(...window.map(x=>x.high)),lo=Math.min(...window.map(x=>x.low));
  stoch.push(i<13?null:hi===lo?50:100*(c[i]-lo)/(hi-lo));
 }
 return {bars,c,e5:ema(c,5),e9:ema(c,9),e21:ema(c,21),e50:ema(c,50),hist:line.map((x,i)=>x-sg[i]),mean,sd,rsi,stoch};
}
const models={
 trend:(f,i)=>(sign(f.e9[i]-f.e21[i])+sign(f.c[i]-f.e50[i])+sign(f.hist[i])+sign(f.hist[i]-f.hist[i-1])+sign(f.rsi[i]-50))/5,
 revert:(f,i)=>clamp((-clamp(f.sd[i]?(f.c[i]-f.mean[i])/f.sd[i]/2:0)*2+(f.stoch[i]<20?1:f.stoch[i]>80?-1:0)+(f.rsi[i]<35?1:f.rsi[i]>65?-1:0))/4),
 pulse:(f,i)=>clamp((((f.bars[i].close-f.bars[i].open)/Math.max(1e-12,f.bars[i].high-f.bars[i].low))*1.5+sign(f.c[i]-f.e5[i])*.5+sign(f.hist[i]-f.hist[i-1])*.5)/2.5)
};
function score(f,fn,from,to){
 let tested=0,correct=0;
 for(let i=from;i<to;i++){
  const s=sign(fn(f,i)),actual=sign(f.c[i+1]-f.c[i]);
  if(!s||!actual)continue;tested++;if(s===actual)correct++;
 }
 return {tested,rate:tested?correct/tested:0};
}
export function legacyAnalysis(bars){
 const wait={vote:0,strategy:null,tested:0};
 if(!Array.isArray(bars)||bars.length<120||bars.some(b=>!b||![b.open,b.high,b.low,b.close].every(x=>Number.isFinite(x)&&x>0)||b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close)))return wait;
 const f=features(bars),end=bars.length-1,split=60+Math.floor((end-60)*.6);
 let best=null;
 for(const [name,fn] of Object.entries(models)){
  const train=score(f,fn,60,split);
  if(train.tested>=20&&(!best||train.rate>best.train.rate))best={name,fn,train};
 }
 if(!best)return wait;
 const validation=score(f,best.fn,split,end);
 // Do not force a signal without enough validation observations or on a tie.
 if(validation.tested<20||validation.rate<=.5)return {...wait,strategy:best.name,tested:validation.tested};
 return {vote:sign(best.fn(f,end)),strategy:best.name,tested:validation.tested};
}
