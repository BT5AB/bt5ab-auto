import {randomBytes,createHash} from 'node:crypto';
import {practice} from './deriv.js';
const origin='https://bt5ab-signal-worker.onrender.com', redirect_uri=origin+'/member/callback';
const random=()=>randomBytes(32).toString('base64url');
const accounts='https://api.derivws.com/trading/v1/options/accounts';
export function members(scanner,client_id=process.env.DERIV_OAUTH_APP_ID,api=fetch,submit=practice){
 const sessions=new Map(),locks=new Map();
 return async function route(req,res){
 const now=Date.now();
 for(const [id,s] of sessions)if(s.until<=now)sessions.delete(id);
 for(const [id,t] of locks)if(t<=now)locks.delete(id);
 const url=new URL(req.url,origin),path=url.pathname;
 const id=req.headers.cookie?.match(/(?:^|; *)__Host-bt5=([\w-]+)/)?.[1],s=sessions.get(id);
 const cookie=value=>res.setHeader('Set-Cookie','__Host-bt5='+value+'; Secure; HttpOnly; SameSite=Lax; Path=/');
 const go=location=>res.writeHead(303,{Location:location}).end();
 const json=data=>res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(data));
 res.setHeader('Referrer-Policy','no-referrer');
 if(!client_id)return json({error:'config'});
 try{
 if(path==='/member/login'&&req.method==='GET'){
 if(sessions.size>=1000)return res.writeHead(429).end();
 const state=random(),verifier=random(),key=random();
 sessions.delete(id);
 sessions.set(key,{state,verifier,until:now+600000});cookie(key);
 return go('https://auth.deriv.com/oauth2/auth?'+new URLSearchParams({client_id,redirect_uri,response_type:'code',scope:'trade',state,code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')}));
 }
 if(path==='/member/callback'&&req.method==='GET'){
 const code=url.searchParams.get('code');
 if(!s?.state||!code||url.searchParams.get('state')!==s.state)return go('/member.html?failed');
 sessions.delete(id);
 const r=await api('https://auth.deriv.com/oauth2/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),body:new URLSearchParams({client_id,redirect_uri,code,code_verifier:s.verifier,grant_type:'authorization_code'})});
 if(!r.ok)throw Error();
 const {access_token:token,expires_in}=await r.json();
 if(!token||!(Number(expires_in)>0))throw Error();
 const a=await api(accounts,{headers:{Authorization:'Bearer '+token,'Deriv-App-ID':client_id},redirect:'error',signal:AbortSignal.timeout(9000)});
 if(!a.ok)throw Error();
 const demo=(await a.json()).data.find(x=>x.account_type==='demo'&&x.currency==='USD'&&x.status==='active');
 if(!demo?.account_id)throw Error();
 const key=random();
 sessions.set(key,{until:now+Math.min(3600,Number(expires_in))*1000,token,accountId:demo.account_id});
 cookie(key);return go('/member.html');
 }
 if(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-bt5']!=='1')return res.writeHead(403).end();
 if(!s?.token)return json({error:'login'});
 const current=()=>sessions.get(id)===s&&s.until>Date.now();
 const state=()=>json({account:s.accountId,count:s.count||0,active:!!s.start,message:s.message});
 if(path==='/member/logout'){sessions.delete(id);cookie('');return json({error:'login'})}
 if(path==='/member/stop'){s.start=0;s.message=s.busy?'جارٍ التوقف، راجع سجل العقود':'توقف النسخ';return state()}
 if(path==='/member/start'&&!s.start&&!s.busy&&current()){
 s.start=now;s.count=0;s.message='بانتظار إشارة جديدة';
 }
 if(s.start&&now-s.start>=1800000){s.start=0;s.message='انتهت الجلسة'}
 if(path!=='/member/poll'||!s.start||s.busy)return state();
 const q=scanner.status().history[0],at=Date.parse(q?.observedAt),start=s.start;
 if(!(at>start&&at> (s.last||0)&&now>=at&&now-at<10000)||locks.get(s.accountId)>now)return state();
 s.busy=true;s.last=at;
 let reserved=false;
 try{
 const result=await submit({token:s.token,appId:client_id,accountId:s.accountId,request:q,signalAfter:start,confirm:true,reserve:()=>{
 if(!current()||s.start!==start||Date.now()-start>=1800000||locks.get(s.accountId)>Date.now())return false;
 locks.set(s.accountId,Date.now()+300000);return reserved=true;
 }});
 s.count++;s.message='تأكد العقد التجريبي '+result.contractId+' · '+q.symbol;
 if(s.count>=5)s.start=0;
 }catch(e){
 if(reserved){s.start=0;s.message='تعذّر تأكيد التنفيذ. راجع سجل Deriv قبل إعادة التشغيل'}
 else if(e.message==='account authorization failed'){sessions.delete(id);return json({error:'login'})}
 else if(s.start)s.message='تخطّينا الإشارة لتعذّر التحقق أو عدم مطابقة الشروط';
 }finally{s.busy=false}
 return state();
 }catch{return go('/member.html?failed')}
 };
}
