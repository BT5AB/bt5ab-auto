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
