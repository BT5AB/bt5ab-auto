import {eligible,openSocket,publicUrl} from '../assets/core.js';
const ws=await openSocket(publicUrl);
try{
 const pairs=['frxEURUSD','R_10','R_25','R_50','R_75','R_100'];
 console.log('Open 60s rise/fall markets in sample:',await eligible(ws.request,pairs,()=>true,()=>{}));
}finally{ws.close()}
