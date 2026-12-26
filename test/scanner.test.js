import test from 'node:test';
import assert from 'node:assert/strict';
import {direction,radar} from '../scanner.js';
test('flat and short histories skipped',()=>{
 assert.equal(direction(Array(300).fill(1)),null);
 assert.equal(direction([1,2,3]),null);
});
test('suppress duplicate rounds and stale or excluded offers',async()=>{
 let now=Date.now(),best={eligible:true,netPct:92,observedAt:new Date(now).toISOString()};
 const r=radar(async()=>({best}),()=>now);
 await r.poll();now+=299999;best.observedAt=new Date(now).toISOString();await r.poll();
 assert.equal(r.status().history.length,1);
 now+=10001;await r.poll();assert.equal(r.status().history.length,1);
 for(const netPct of [84,93,85]){
  now+=60000;best={...best,netPct,observedAt:new Date(now).toISOString()};await r.poll();
 }
 assert.equal(r.status().history.length,2);
});
