import {openSocket,publicUrl,catalog,history,quote,signal} from '../assets/core.js';
const ws=await openSocket(publicUrl);
try{
 const {request}=ws;
 const time=(await request({time:1})).time*1000,delta=time-Date.now(),now=()=>Date.now()+delta;
 const fx=(await catalog(request)).filter(s=>s.code.startsWith('frx'));
 console.log('Listed FX',fx.length,'open',fx.filter(s=>s.open).length);
 for(const symbol of ['frxEURUSD','R_100']){
   const bars=await history(request,symbol);
   console.log(symbol,'bars',bars.length,'closed-bar strategy',signal(bars,now(),['MACD','EMA 20/50']));
   try{console.log('60s public price received, percent',(await quote(request,symbol,'CALL',1,now)).percent)}
   catch(e){console.log('price',e.message)}
 }
}finally{ws.close()}
