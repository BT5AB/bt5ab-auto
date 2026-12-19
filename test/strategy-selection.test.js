import test from 'node:test';
import assert from 'node:assert/strict';
import {selectedDirection,createMarketAuto} from '../public/market-auto.js';
import {analyze} from '../analysis.js';
test('changing selected indicators changes paper direction; empty or missing votes wait',()=>{
 const votes={RSI:1,MACD:-1,"EMA 20/50":1,Bollinger:0,"Price Action":-1};
 assert.equal(selectedDirection(votes,['RSI']),'CALL');
 assert.equal(selectedDirection(votes,['MACD']),'PUT');
 assert.equal(selectedDirection(votes,['RSI','MACD']),'WAIT');
 assert.equal(selectedDirection(votes,['RSI','MACD','EMA 20/50']),'CALL');
 assert.equal(selectedDirection(votes,[]),'WAIT');
 assert.equal(selectedDirection({},['RSI']),'WAIT');
});
test('analysis returns votes for all strategies including legacy',()=>{
 const candles=Array.from({length:100},(_,i)=>({open:1+i*.001,close:1+(i+1)*.001,high:1+(i+1)*.001,low:1+i*.001}));
 const votes=analyze(candles).votes;
 assert.deepEqual(Object.keys(votes),['RSI','MACD','EMA 20/50','Bollinger','Price Action','BT5AB القديم','الذئب المنفرد']);
 assert.ok(Object.values(votes).every(v=>[-1,0,1].includes(v)));
});
test('OTC does not generate synthetic entries',()=>{
 assert.equal(createMarketAuto().evaluate({},'EUR/USD OTC','1min',['RSI']).status,'waiting');
});
