import test from 'node:test';
import assert from 'node:assert/strict';
import {accountList,checkUrl,runSession,signal,positions,quote,settle} from '../assets/core.js';
const pairs=['frxEURUSD'],strategies=['MACD','EMA 20/50'];
const config={role:'follow',stake:1,payout:85,loss:2,target:0,max:2,pairs,strategies};
function setup(options={}){
 let n=1800000000000,pending=null,marked=null,event=null,side='CALL',status={},orders=0,requests=[],done=[],out=[],membership=true;
 const account={account_type:'demo',account_id:'VRTC10001',currency:'USD',status:'active',balance:100};
 const now=()=>n;
 function bars(){return Array.from({length:120},(_,i)=>({epoch:Math.floor(n/60000)*60-60*(120-i),open:200+i,high:201+i,low:199+i,close:200.5+i}))}
 const request=async a=>{
  requests.push(a);
  if(a.balance)return {balance:{loginid:options.wrong?'CR999':account.account_id,balance:100,currency:'USD'}};
  if(a.portfolio)return {portfolio:{contracts:options.open?[{}]:[]}};
  if(a.active_symbols)return {active_symbols:[{underlying_symbol:pairs[0],market:'forex',exchange_is_open:1,is_trading_suspended:0}]};
  if(a.ticks_history)return {candles:bars(),echo_req:a};
  if(a.proposal){
    side=a.contract_type;
    if(options.expire)n+=11000;
    if(options.revoke)membership=false;
    if(options.stop)session.stop();
    return {echo_req:a,proposal:{id:'proposal',ask_price:1,payout:options.low?1.15:1.92,spot_time:n/1000,date_start:n/1000,date_expiry:n/1000+(options.duration||60)}};
  }
  if(a.buy){
    assert.equal(pending.symbol,'frxEURUSD');orders++;
    if(options.lost)throw Error('lost');
    return {buy:{contract_id:72,transaction_id:10,buy_price:1,balance_after:99,start_time:n/1000}};
  }
  if(a.proposal_open_contract){
    return {proposal_open_contract:{contract_id:options.mismatch?666:72,underlying_symbol:pairs[0],contract_type:side,currency:'USD',buy_price:'1.00',date_start:pending.issued/1000,date_expiry:pending.issued/1000+60,is_sold:1,status:'won',profit:'0.92'}};
  }
  throw Error('unexpected request');
 };
 const store={write:t=>pending={...t},pending:()=>pending,mark:id=>marked=id,last:()=>marked,finish:r=>{done.push(r);pending=null}};
 const team=async(path,body)=>{if(path==='/publish')out.push(body);else if(!membership)throw Error('denied');return{event}};
 const session=runSession({request,account,store,now,team,notify:s=>status=s});
 const start=(c={})=>session.start({...config,...c},account.account_id);
 const send=(extra={})=>{n+=1000;event={symbol:pairs[0],id:'abc',side:'CALL',issued:n,until:n+10000,mode:'demo',...extra}};
 return {bars,now,session,start,send,store,account,requests,done,out,status:()=>status,orders:()=>orders,tick:session.tick,advance:x=>n+=x};
}
test('official URL, intended mode and USD active accounts only',()=>{
 const a=setup().account;assert.deepEqual(accountList([a,{...a,currency:'EUR'},{...a,status:'inactive'}]),[a]);
 const url='wss://api.derivws.com/trading/v1/options/ws/demo?otp=abc';
 assert.equal(checkUrl(url,'demo'),url);
 assert.throws(()=>checkUrl(url,'real'));assert.throws(()=>checkUrl(url.replace('.com/','.com.example/'),'demo'));
});
test('strategy uses closed candles, rejects gaps or stale prices',()=>{
 const f=setup(),bars=f.bars();assert.equal(signal(bars,f.now(),strategies).side,'CALL');
 assert.equal(signal(bars,f.now()+16000,strategies),null);
 bars.splice(10,1);assert.equal(signal(bars,f.now(),strategies),null);
});
test('no automatic start, selected account required',async()=>{
 const f=setup();await f.tick();assert.equal(f.requests.length,0);assert.throws(()=>f.session.start(config,'wrong'));
});
test('leader sends only a confirmed signal, followers check account, duration and result once',async()=>{
 const f=setup();f.start({role:'lead'});await f.tick();
 assert.equal(f.orders(),1);assert.equal(f.out.length,1);assert.equal(f.out[0].side,'CALL');assert.equal(f.out[0].stake,undefined);
 const g=setup();g.start();g.send();await Promise.all([g.tick(),g.tick(),g.tick()]);
 assert.equal(g.orders(),1);assert.equal(g.store.pending().contract,72);
 g.session.stop();g.advance(61000);await g.tick();await g.tick();
 assert.equal(g.done.length,1);assert.equal(g.status().net,0.92);assert.equal(g.orders(),1);
});
test('interrupted purchase is never retried; pending blocks new session',async()=>{
 const f=setup({lost:true});f.start({role:'lead'});await f.tick();assert.equal(f.out.length,0);
 assert.equal(f.orders(),1);assert.equal(f.session.running,false);assert.throws(()=>f.start());await f.tick();assert.equal(f.orders(),1);
});
test('wrong contract cannot settle',async()=>{
 const f=setup({mismatch:true});f.start();f.send();await f.tick();f.advance(65000);await f.tick();assert.equal(f.done.length,0);assert.equal(f.store.pending().contract,72);
});
for(const option of ['open','wrong','low','stop','revoke','expire','duration'])test('no buy on '+option,async()=>{
 const f=setup({[option]:option==='duration'?90:true});f.start();f.send();await f.tick();assert.equal(f.orders(),0);
});
test('mode crossing, symbol substitution, replay and old copy ignored',async()=>{
 for(const opts of [{mode:'real'},{symbol:'R_100'},{side:'OTHER'},{issued:1,until:10001}]){
  const f=setup();f.start();f.send(opts);await f.tick();assert.equal(f.orders(),0);
 }
 const f=setup();f.start();f.send();await f.tick();f.advance(61000);await f.tick();f.send();await f.tick();assert.equal(f.orders(),1);
});
test('enforce trade ceiling after settlement',async()=>{
 const f=setup();f.start({max:1});f.send();await f.tick();f.advance(61000);await f.tick();assert.equal(f.session.running,false);
});
import {supportsMinute,eligible} from '../assets/core.js';
test('both contract directions must support a full minute without substituting instruments',async()=>{
 const items=d=>['CALL','PUT'].map(contract_type=>({contract_type,expiry_type:'intraday',min_contract_duration:d,max_contract_duration:'1d'}));
 assert.equal(supportsMinute(items('15m')),false);
 assert.equal(supportsMinute(items('1t')),false);
 assert.equal(supportsMinute(items('15s')),true);
 assert.equal(supportsMinute(items('1m').slice(0,1)),false);
 const request=async q=>q.active_symbols?{active_symbols:['frxEURUSD','R_100'].map(underlying_symbol=>({underlying_symbol,market:'forex',exchange_is_open:1,is_trading_suspended:0}))}:{contracts_for:{available:items(q.contracts_for==='R_100'?'15s':'15m')},echo_req:q};
 assert.deepEqual(await eligible(request,['frxEURUSD'],()=>true,()=>{}),[]);
 assert.deepEqual(await eligible(request,['frxEURUSD','R_100'],()=>true,()=>{}),['R_100']);
});
