import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyAnalysis} from '../legacy-strategy.js';
import {selectedDirection,createMarketAuto} from '../public/market-auto.js';
import {analyze} from '../analysis.js';
function bars(slope){return Array.from({length:200},(_,i)=>{
 const open=2+slope*i,close=open+slope;
 return {open,close,high:Math.max(open,close)+.0001,low:Math.min(open,close)-.0001};
})}
test('legacy analyzes up and down test fixtures and is selectable',()=>{
 for(const slope of [.001,-.001]){
  const data=analyze(bars(slope));
  assert.equal(data.votes['BT5AB القديم'],Math.sign(slope));
  assert.equal(selectedDirection(data.votes,['BT5AB القديم']),slope>0?'CALL':'PUT');
 }
});
test('legacy returns no signal on flat, too short or invalid data',()=>{
 assert.equal(legacyAnalysis(bars(0)).vote,0);
 assert.equal(legacyAnalysis(bars(.001).slice(0,80)).vote,0);
 assert.equal(legacyAnalysis([{open:NaN}]).vote,0);
});
test('no OTC execution from reference data even with legacy selected',()=>{
 assert.equal(createMarketAuto().evaluate({analysis:{votes:{'BT5AB القديم':1}}},'EUR/USD OTC','1min',['BT5AB القديم']).status,'waiting');
});
