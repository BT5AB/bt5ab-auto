// Shared in-memory allowance for the automatic scanner only.
export function createScanBudget({clock=Date.now, perMinute=6, perDay=480}={}) {
  let minute=-1,day=-1,minuteCount=0,dayCount=0;
  const cache=new Map(), pending=new Map();
  return async function run(key, load) {
    const now=clock(), m=Math.floor(now/60000), d=Math.floor(now/86400000);
    if(m!==minute){minute=m;minuteCount=0;}
    if(d!==day){day=d;dayCount=0;}
    const old=cache.get(key);
    if(old && old.until>now) return old.result;
    if(pending.has(key)) return pending.get(key);
    if(minuteCount>=perMinute || dayCount>=perDay) {
      const err=new Error("Automatic scan request limit reached.");err.status=429;throw err;
    }
    minuteCount++; dayCount++;
    const task=Promise.resolve().then(load).then(result=>{
      cache.set(key,{result,until:clock()+15000});return result;
    }).finally(()=>pending.delete(key));
    pending.set(key,task);
    return task;
  };
}
