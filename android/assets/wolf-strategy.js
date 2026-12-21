// Original Lone Wolf decision functions. Candles are supplied by bt5ab-auto.
function ema(values,period){var k=2/(period+1),out=[],v=values[0];out.push(v);for(var i=1;i<values.length;i++){v=values[i]*k+v*(1-k);out.push(v)}return out}

function barMin(m){return m<=2?1:m<=10?5:m}

function sma(v,p){var o=[],s=0;for(var i=0;i<v.length;i++){s+=v[i];if(i>=p)s-=v[i-p];o.push(i>=p-1?s/p:null)}return o}
function stdev(v,p,m){var o=[];for(var i=0;i<v.length;i++){if(m[i]==null){o.push(null);continue}var s=0;for(var j=i-p+1;j<=i;j++)s+=(v[j]-m[i])*(v[j]-m[i]);o.push(Math.sqrt(s/p))}return o}
function rsiSeries(v,p){var o=[null],g=0,l=0,ag=0,al=0;for(var i=1;i<v.length;i++){var d=v[i]-v[i-1],u=d>0?d:0,w=d<0?-d:0;if(i<=p){g+=u;l+=w;if(i===p){ag=g/p;al=l/p;o.push(al===0?100:100-100/(1+ag/al))}else o.push(null)}else{ag=(ag*(p-1)+u)/p;al=(al*(p-1)+w)/p;o.push(al===0?100:100-100/(1+ag/al))}}return o}
function stochSeries(bars,p){var o=[];for(var i=0;i<bars.length;i++){if(i<p-1){o.push(null);continue}var hi=-Infinity,lo=Infinity;for(var j=i-p+1;j<=i;j++){hi=Math.max(hi,bars[j].high);lo=Math.min(lo,bars[j].low)}o.push(hi===lo?50:100*(bars[i].close-lo)/(hi-lo))}return o}
function buildFeatures(bars){
 var c=bars.map(function(b){return b.close}),a=ema(c,12),b2=ema(c,26),line=c.map(function(_,i){return a[i]-b2[i]}),sg=ema(line,9),m20=sma(c,20);
 return {bars:bars,c:c,e5:ema(c,5),e9:ema(c,9),e21:ema(c,21),e50:ema(c,50),hist:line.map(function(x,i){return x-sg[i]}),m20:m20,sd:stdev(c,20,m20),rs:rsiSeries(c,14),st:stochSeries(bars,14)};
}
function clamp(x){return Math.max(-1,Math.min(1,x))}
var STRATS={
 trend:function(f,i){var s=0;s+=f.e9[i]>f.e21[i]?1:-1;s+=f.c[i]>f.e50[i]?1:-1;s+=f.hist[i]>0?1:-1;s+=f.hist[i]>f.hist[i-1]?1:-1;s+=f.rs[i]>50?1:-1;return s/5},
 revert:function(f,i){var z=f.sd[i]?(f.c[i]-f.m20[i])/f.sd[i]:0,s=-clamp(z/2)*2;s+=f.st[i]<20?1:f.st[i]>80?-1:0;s+=f.rs[i]<35?1:f.rs[i]>65?-1:0;return clamp(s/4)},
 pulse:function(f,i){var b=f.bars[i],r=Math.max(1e-12,b.high-b.low),s=((b.close-b.open)/r)*1.5;s+=f.c[i]>f.e5[i]?.5:-.5;s+=f.hist[i]>f.hist[i-1]?.5:-.5;return clamp(s/2.5)}
};
function backtest(f,fn,from,to,h){var w=0,t=0;for(var i=from;i<to;i++){var s=fn(f,i);if(!s)continue;var d=f.c[i+h]-f.c[i];if(d===0)continue;t++;if((s>0)===(d>0))w++}return {w:w,t:t,r:t?w/t:0}}
function decide(bars,minutes){
 var f=buildFeatures(bars),n=bars.length,h=Math.max(1,Math.round(minutes/barMin(minutes))),last=n-1,end=n-h,split=60+Math.floor((end-60)*.6),best=null,k;
 for(k in STRATS){var tr=backtest(f,STRATS[k],60,split,h);if(tr.t>=20&&(!best||tr.r>best.tr.r))best={k:k,tr:tr}}
 if(!best)best={k:'trend',tr:{r:0,t:0}};
 var te=backtest(f,STRATS[best.k],split,end,h),s=STRATS[best.k](f,last);
 if(!s)s=STRATS.trend(f,last)||STRATS.pulse(f,last)||(f.c[last]>=f.c[last-1]?1:-1);
 return {side:s>0?'BUY':'SELL',strength:Math.abs(s),strategy:best.k,rate:te.r,tested:te.t};
}

export {decide as decideWolf};
