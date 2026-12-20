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
export const paperSymbol = "BTC/USD";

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
      symbols:paperSymbol,timeframe:"1Min",limit:"150",sort:"desc",
      start:new Date(Date.now()-180*60_000).toISOString()
    });
    const data = await request(id, url);
    return (data.bars?.[paperSymbol] || []).map(bar => ({
      datetime:typeof bar.t === "string" ? bar.t.slice(0,19).replace("T"," ") : "",
      open:bar.o,high:bar.h,low:bar.l,close:bar.c
    }));
  }
  const find = (id, clientId) => request(id,
    paperURL+"/orders:by_client_order_id?"+new URLSearchParams({client_order_id:clientId}),null,true);
  async function submit(id, clientId, side, qty) {
    const size = side === "buy" ? {notional:"20"} : {qty};
    return request(id, paperURL+"/orders", {
      symbol:paperSymbol,side,type:"market",time_in_force:"gtc",client_order_id:clientId,...size
    });
  }
  async function hasExposure(id) {
    const [positions, openOrders] = await Promise.all([
      request(id,paperURL+"/positions"),
      request(id,paperURL+"/orders?status=open&symbols=BTCUSD")
    ]);
    const sameSymbol = item => ["BTCUSD",paperSymbol].includes(item.symbol);
    return positions.some(sameSymbol) || openOrders.some(sameSymbol);
  }
  return {allowed,candles,find,submit,hasExposure};
}
