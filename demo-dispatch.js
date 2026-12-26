// Internal executor boundary. No HTTP route, credentials or real-mode fallback.
export function createDemoDispatch({gateway,reserve,clock=Date.now}){
  return async function dispatch({memberId,brokerAccountId,symbol,direction,durationSeconds,entryAt,stakeCents,selected,remainingLossCents,profitReached}){
    if(!Array.isArray(selected)||!selected.includes(symbol)||typeof symbol!=="string"||
      !/^[A-Z]{3}\/[A-Z]{3} OTC$/.test(symbol)||!["CALL","PUT"].includes(direction)||
      ![60,300].includes(durationSeconds)||!Number.isSafeInteger(entryAt)||entryAt%60000!==0||
      !Number.isSafeInteger(stakeCents)||stakeCents<1||!Number.isSafeInteger(remainingLossCents)||
      stakeCents>remainingLossCents||profitReached!==false)throw Error("invalid demo plan");
    const timed=()=>{const now=clock();if(now<entryAt||now>=entryAt+5000)throw Error("outside entry window");return now;};
    timed();
    const account=await gateway.demoAccount(memberId,"Quotex");
    if(account.brokerAccountId!==brokerAccountId||account.balance<stakeCents/100)throw Error("demo account mismatch or insufficient balance");
    const order=Object.freeze({memberId,brokerAccountId,symbol,direction,durationSeconds,stakeCents,
      clientOrderId:"qx-demo-"+brokerAccountId+"-"+entryAt,entryAt,validUntil:entryAt+5000,
      platform:"Quotex",mode:"demo",payoutMustExceed:85});
    const quote=await gateway.demoQuote(order);
    const now=timed();
    if(!quote||quote.mode!=="demo"||quote.platform!=="Quotex"||quote.symbol!==symbol||
      quote.brokerAccountId!==brokerAccountId||quote.memberId!==memberId||quote.durationSeconds!==durationSeconds||
      quote.open!==true||!Number.isFinite(quote.payoutPercent)||quote.payoutPercent<=85||quote.payoutPercent>100||
      !Number.isSafeInteger(quote.observedAt)||quote.observedAt>now||now-quote.observedAt>3000)
      throw Error("unverified demo quote");
    // Caller must persist a unique reservation before sending. Never release on timeout.
    if(await reserve(order)!==true)throw Error("duplicate demo order");
    if(timed()-quote.observedAt>3000)throw Error("stale demo quote");
    const receipt=await gateway.demoSubmit(order);
    if(!receipt||!Object.keys(order).every(k=>receipt[k]===order[k])||receipt.status!=="open"||
      typeof receipt.brokerOrderId!=="string"||!receipt.brokerOrderId.trim()||
      !Number.isSafeInteger(receipt.openedAt)||receipt.openedAt<entryAt||receipt.openedAt>=order.validUntil||
      receipt.openedAt>clock()||receipt.expiresAt!==receipt.openedAt+durationSeconds*1000||
      !Number.isFinite(receipt.payoutPercent)||receipt.payoutPercent<=85||receipt.payoutPercent>100)
      throw Error("unconfirmed demo order; reconcile before continuing");
    return {clientOrderId:order.clientOrderId,brokerOrderId:receipt.brokerOrderId,status:"open"};
  };
}
