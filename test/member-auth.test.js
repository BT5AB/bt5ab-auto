import test from 'node:test';
import assert from 'node:assert/strict';
import {members} from '../member-auth.js';
const origin='https://bt5ab-signal-worker.onrender.com';
test('OAuth state, demo only, single execution and stop',async()=>{
 let type='real',cookie,buys=0,q;
 const route=members({status:()=>({history:[q]})},'app',async url=>Response.json(url.endsWith('token')?{access_token:'fake',expires_in:900}:{data:[{account_id:'abc',account_type:type,currency:'USD',status:'active'}]}),async p=>{
 assert.equal(p.confirm,true);assert.ok(p.reserve());buys++;return {contractId:123};
 });
 async function call(path,method='POST',src=origin){
 let out;
 await route({method,url:'/member/'+path,headers:{origin:src,cookie,'x-bt5':'1'}},{setHeader(k,v){if(k==='Set-Cookie')cookie=v.split(';')[0]},writeHead(n,h){out=h?.Location||n;return this},end(x){if(x)out=JSON.parse(x)}});
 return out;
 }
 const login=async()=>new URL(await call('login','GET')).searchParams.get('state');
 let state=await login();
 assert.equal(await call('callback?code=x&state=no','GET'),'/member.html?failed');
 assert.equal(await call('callback?code=x&state='+state,'GET'),'/member.html?failed');
 assert.equal((await call('start')).error,'login');
 type='demo';state=await login();
 assert.equal(await call('callback?code=x&state='+state,'GET'),'/member.html');
 assert.equal(await call('start','POST','https://invalid.example'),403);
 assert.ok((await call('start')).active);
 await new Promise(r=>setTimeout(r,10));
 q={observedAt:new Date().toISOString()};
 await Promise.all([call('poll'),call('poll')]);
 assert.equal(buys,1);
 assert.equal((await call('stop')).active,false);
 assert.equal((await call('logout')).error,'login');
});
