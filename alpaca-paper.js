const accountURL = "https://paper-api.alpaca.markets/v2/account";
const unavailable = message => Object.assign(new Error(message), {status:503});

export function createAlpacaPaper({memberId, keyId, secret, fetchImpl = fetch} = {}) {
  return async function readAccount(id) {
    if (!memberId || id !== memberId || !keyId || !secret) {
      throw unavailable("اتصال Alpaca Paper غير مهيأ لهذا الحساب.");
    }
    let response;
    try {
      response = await fetchImpl(accountURL, {
        headers: {"APCA-API-KEY-ID":keyId, "APCA-API-SECRET-KEY":secret, Accept:"application/json"},
        signal: AbortSignal.timeout(8000),
        redirect: "error"
      });
    } catch {
      throw unavailable("تعذر الوصول إلى Alpaca Paper.");
    }
    if (!response.ok) throw unavailable("تعذر التحقق من صلاحية اتصال Alpaca Paper.");
    const account = await response.json();
    const balance = typeof account.cash === "string" && account.cash.trim() ? Number(account.cash) : NaN;
    if (account.status !== "ACTIVE" || account.currency !== "USD" || !Number.isFinite(balance)) {
      throw unavailable("تعذر تأكيد حالة حساب Alpaca Paper ورصيده.");
    }
    return {platform:"Alpaca", mode:"paper", balance};
  };
}

const paperURL = "https://paper-api.alpaca.markets/v2";
const barsURL = "https://data.alpaca.markets/v1beta3/crypto/us/bars";
export const paperSymbols = ["BTC/USD","ETH/USD","SOL/USD"];

export function createAlpacaPaperOrders({memberId, keyId, secret, fetchImpl = fetch} = {}) {
  const allowed = id => Boolean(memberId && id === memberId && keyId && secret);
  async function request(id, url, body, allowMissing = false) {
    if (!allowed(id)) throw unavailable("اتصال Alpaca Paper غير مهيأ لهذا الحساب.");
    const response = await fetchImpl(url, {
      method: body ? "POST" : "GET",
      headers: {"APCA-API-KEY-ID":keyId, "APCA-API-SECRET-KEY":secret,
        "Content-Type":"application/json", Accept:"application/json"},
      redirect:"error", signal:AbortSignal.timeout(8000),
      ...(body ? {body:JSON.stringify(body)} : {})
    });
    if (allowMissing && response.status === 404) return null;
    if (!response.ok) throw unavailable("لم يؤكّد Alpaca Paper الطلب (HTTP "+response.status+").");
    return response.json();
  }
  async function candles(id) {
    const url = new URL(barsURL);
    url.search = new URLSearchParams({
      symbols:paperSymbols.join(","),timeframe:"1Min",limit:"600",sort:"desc",
      start:new Date(Date.now()-180*60_000).toISOString()
    });
    const data = await request(id, url);
    return Object.fromEntries(paperSymbols.map(symbol=>[symbol,(data.bars?.[symbol] || []).map(bar => ({
      datetime:typeof bar.t === "string" ? bar.t.slice(0,19).replace("T"," ") : "",
      open:bar.o,high:bar.h,low:bar.l,close:bar.c
    }))]));
  }
  const find = (id, clientId) => request(id,
    paperURL+"/orders:by_client_order_id?"+new URLSearchParams({client_order_id:clientId}),null,true);
  async function submit(id, clientId, side, symbol, qty) {
    if (!paperSymbols.includes(symbol)) throw unavailable("زوج Alpaca Paper غير مدعوم.");
    const size = side === "buy" ? {notional:"20"} : {qty};
    return request(id, paperURL+"/orders", {
      symbol,side,type:"market",time_in_force:"gtc",client_order_id:clientId,...size
    });
  }
  const canonical = symbol => paperSymbols.find(pair=>symbol===pair||symbol===pair.replace("/",""));
  const positions = id => request(id,paperURL+"/positions");
  const relevantOrders = (id,status) => request(id,paperURL+"/orders?"+new URLSearchParams({
    status,limit:"50",symbols:paperSymbols.map(s=>s.replace("/","")).join(",")
  }));
  async function availableQty(id,symbol) {
    const position = (await positions(id)).find(item=>canonical(item.symbol)===symbol&&item.side==="long");
    return position ? position.qty_available ?? position.qty : null;
  }
  async function inspectExposure(id) {
    const [allPositions, openOrders] = await Promise.all([positions(id),relevantOrders(id,"open")]);
    const relevant = allPositions.filter(item=>canonical(item.symbol));
    if (openOrders.some(item=>canonical(item.symbol))) return {blocked:true};
    if (!relevant.length) return {blocked:false};
    if (relevant.length!==1||relevant[0].side!=="long") return {blocked:true};
    const position = relevant[0];
    const symbol = canonical(position.symbol);
    const recent = (await relevantOrders(id,"closed")).find(item=>
      canonical(item.symbol)===symbol&&Number(item.filled_qty)>0);
    if (recent?.side!=="buy"||recent.status!=="filled"||
        !/^bt5ab-in-[a-f0-9-]{36}$/.test(recent.client_order_id||""))return {blocked:true};
    const qty=Number(position.qty), bought=Number(recent.filled_qty);
    if (!(qty>=bought*0.99&&qty<=bought)) return {blocked:true};
    const entryId=recent.client_order_id;
    const exitId=entryId.replace("bt5ab-in-","bt5ab-out-");
    if (await find(id,exitId)) return {blocked:true};
    return {blocked:true,recover:{entryId,exitId,symbol,at:Date.parse(recent.filled_at)}};
  }
  return {allowed,candles,find,submit,availableQty,inspectExposure};
}
