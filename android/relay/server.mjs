// Ephemeral team room. No passwords, brokerage IDs, order sizes, or account balances in signals.
import { createServer } from 'node:http';
import { createHash, timingSafeEqual, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
export const digest = x => createHash('sha256').update(x).digest('hex');
const devicePattern=/^[a-f0-9]{32}$/;
const symbolPattern=/^(frx[A-Z]{6}|R_(10|25|50|75|100))$/;
export function room(ownerDigest, now=Date.now) {
  if (!/^[0-9a-f]{64}$/.test(ownerDigest||'')) throw Error('Configure OWNER_SHA256');
  const members=new Map();
  let event=null;
  return (route,key,data={})=>{
    const t=now();
    for(const [code, m] of members) if(m.until<=t)members.delete(code);
    if(event && t>=event.until)event=null;
    const id=digest(key);
    const owner=key.length>=24 && timingSafeEqual(Buffer.from(id),Buffer.from(ownerDigest));
    const code=id.slice(0,12);
    const denied=[403,{error:'denied'}], invalid=[400,{error:'invalid'}];
    if(route==='/join'||route==='/next'){
      if(!devicePattern.test(key)||owner)return denied;
      const m=members.get(code);
      if(m && m.id!==id)return denied;
      if(route==='/join'){
        if(!m && members.size>=500)return [429,{error:'full'}];
        if(!m) members.set(code,{id,allowed:false,until:t+900000});
        return [200,{code,allowed:!!m?.allowed}];
      }
      if(!m?.allowed)return denied;
      return [200,{event}];
    }
    if(!owner)return denied;
    if(route==='/publish'){
      const {symbol,side,issued,mode}=data;
      if(!symbolPattern.test(symbol)||!['CALL','PUT'].includes(side)||!['demo','real'].includes(mode)||
          !Number.isSafeInteger(issued)||issued>t+1000||t-issued>6500)return invalid;
      if(event)return [409,{error:'busy'}];
      event={id:randomUUID(),symbol,side,mode,issued,until:issued+10000};
      return [200,{ok:true}];
    }
    if(route==='/stop'){event=null;members.clear();}
    else if(route==='/allow'){
      const m=members.get(data.code);
      if(!m || typeof data.allowed!=='boolean')return invalid;
      m.allowed=data.allowed;
      m.until=t+(m.allowed?12*3600000:900000);
    }else if(route!=='/members')return [404,{error:'unknown'}];
    return [200,{members:Array.from(members,([code,{allowed,until}])=>({code,allowed,until}))}];
  };
}
export function service(ownerDigest) {
 const route=room(ownerDigest), limits=new Map();
 return createServer(async(req,res)=>{
   res.setHeader('Content-Type','application/json');
   res.setHeader('Cache-Control','no-store');
   const end=(code,body)=>{res.statusCode=code;res.end(JSON.stringify(body))};
   if(req.method==='GET'&&req.url==='/health')return end(200,{app:'BT5AB Team',version:1,brokerAccess:false});
   if(req.method!=='POST'||req.headers['content-type']!=='application/json')return end(400,{error:'format'});
   const ip=req.headers['cf-connecting-ip']||req.headers['x-forwarded-for']?.split(',').at(-1)||req.socket.remoteAddress;
   const t=Date.now();
   if(limits.size>2048) for(const [k,v] of limits)if(v.end<=t)limits.delete(k);
   let entry=limits.get(ip);
   if(!entry||entry.end<=t)limits.set(ip,entry={end:t+60000,count:0,joins:0});
   if(++entry.count>600||(req.url==='/join'&&++entry.joins>40))return end(429,{error:'slow'});
   const key=/^Bearer ([a-zA-Z0-9_-]{24,80})$/.exec(req.headers.authorization||'')?.[1];
   if(!key)return end(401,{error:'auth'});
   try{
     let raw='';
     for await(const b of req){raw+=b;if(raw.length>1024)return end(413,{error:'size'});}
     const payload=JSON.parse(raw);
     if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error();
     end(...route(req.url,key,payload));
   }catch{end(400,{error:'data'});}
 });
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 service(process.env.OWNER_SHA256).listen(Number(process.env.PORT||3000),'0.0.0.0');
