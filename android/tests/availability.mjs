import {openSocket,publicUrl,catalog,quote} from '../assets/core.js';
const ws=await openSocket(publicUrl);
try{
 const {request}=ws;
 const time=(await request({time:1})).time*1000,delta=time-Date.now(),now=()=>Date.now()+delta;
 const book=await catalog(request);
 for(const code of ['frxEURUSD','R_100']){
  try{
    const {contracts_for}=await request({contracts_for:code});
    console.log(code,contracts_for.available.filter(a=>a.contract_type==='CALL').map(a=>[a.min_contract_duration,a.max_contract_duration,a.expiry_type]).slice(0,7));
    const out=await request({proposal:1,amount:1,basis:'stake',contract_type:'CALL',currency:'USD',duration:1,duration_unit:'m',underlying_symbol:code});
    console.log('minute',code,out.proposal.date_expiry-out.proposal.date_start)
  }catch(e){console.log(code,e.message)}
 }
 for (const {code,open} of book.filter(s=>s.code.startsWith('frx')).slice(15)){
  if(!open)continue;
  try{console.log(code,(await quote(request,code,'CALL',1,now)).percent)}
  catch(e){console.log(code,e.message);if(!e.brokerCode||e.brokerCode==='RateLimit')break}
  await new Promise(r=>setTimeout(r,350))
 }
}finally{ws.close()}
