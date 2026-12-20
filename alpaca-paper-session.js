import {randomUUID} from "node:crypto";
import {analyze,closedCandles} from "./analysis.js";
import {selectedDirection} from "./public/market-auto.js";

const minuteMs = 60_000;
const retryMs = 15_000;
const holdMs = minuteMs;
const terminal = new Set(["filled","canceled","expired","rejected"]);
const validQty = qty => typeof qty === "string" && /^\d+(\.\d+)?$/.test(qty) && Number(qty)>0;

export function createAlpacaPaperSession({orders,save,clock=Date.now}) {
  const busy = new Set();
  async function tick(member) {
    const session = member.alpacaPaper;
    const id = member.id;
    if (!session || busy.has(id) || !orders?.allowed(id)) return;
    const active = session.active;
    if (!active && (!session.running || member.status !== "approved" || session.nextAt > clock())) return;
    busy.add(id);
    try {
      if (active) {
        const entry = await orders.find(id, active.entryId);
        if (!entry || !terminal.has(entry.status)) return;
        active.entryStatus = entry.status;
        if (!validQty(entry.filled_qty)) {
          finish(session,active);
          save();
          return;
        }
        const filledAt = Date.parse(entry.filled_at || entry.updated_at);
        if (!Number.isFinite(filledAt) || clock() < filledAt + holdMs) return;
        const exit = await orders.find(id, active.exitId);
        if (!exit && !(active.exitRetryAt>clock())) {
          const symbol = active.symbol||"BTC/USD";
          const available = await orders.availableQty(id,symbol);
          if (!validQty(available)) {
            session.running = false;
            active.exitRetryAt = clock()+60_000;
            session.notice = "Alpaca لم يؤكد كمية متاحة للبيع";
            save();
            return;
          }
          const qty = Number(available)<Number(entry.filled_qty) ? available : entry.filled_qty;
          active.exitRetryAt = clock()+60_000;
          save();
          await orders.submit(id,active.exitId,"sell",symbol,qty);
          return;
        }
        if (!exit || !terminal.has(exit.status)) return;
        active.exitStatus = exit.status;
        if (exit.status !== "filled") session.running = false;
        finish(session,active);
        save();
        return;
      }
      session.nextAt = clock() + retryMs;
      if (!session.exposureChecked) {
        session.exposureChecked = true;
        const exposure = await orders.inspectExposure(id);
        if (!session.running || member.status !== "approved") return;
        if (exposure.recover) {
          session.active = exposure.recover;
          session.notice = "استُعيد أمر الشراء المؤكد من Alpaca Paper";
          save();
          return;
        }
        if (exposure.blocked) {
          session.running = false;
          session.notice = "يوجد مركز أو أمر مفتوح في Alpaca Paper يحتاج مراجعة";
          save();
          return;
        }
      }
      const series = await orders.candles(id);
      const checkedAt = clock();
      if (!session.running || member.status !== "approved") return;
      session.lastCheckedAt = checkedAt;
      session.checkedCandles ??= {};
      let fresh = 0;
      let analyzed = 0;
      let chosen = null;
      for (const [symbol,values] of Object.entries(series)) {
        const candles = closedCandles(values,"1min",checkedAt);
        if (candles.length < 60) continue;
        const lastClose = Date.parse(candles.at(-1).datetime.replace(" ","T")+"Z")+minuteMs;
        if (checkedAt-lastClose>minuteMs) continue;
        fresh++;
        if (session.checkedCandles[symbol] >= lastClose) continue;
        session.checkedCandles[symbol] = lastClose;
        analyzed++;
        if (!chosen && selectedDirection(analyze(candles).votes,member.settings.strategies)==="CALL") {
          chosen = {symbol,lastClose};
        }
      }
      if (fresh === Object.keys(series).length) {
        session.nextAt = Math.floor(checkedAt/minuteMs)*minuteMs+minuteMs+5_000;
      }
      if (!chosen) {
        if (!fresh) session.notice = "بانتظار شموع حديثة من Alpaca";
        else if (analyzed) session.notice = "تم فحص الأزواج المتاحة · ما ظهرت إشارة شراء";
        save();
        return;
      }
      if ((await orders.inspectExposure(id)).blocked) {
        session.running = false;
        session.notice = "يوجد أمر أو مركز على أحد الأزواج في Alpaca Paper. توقفت الفرص الجديدة.";
        save();
        return;
      }
      if (!session.running || member.status !== "approved" || clock()-chosen.lastClose>minuteMs) return;
      const token = randomUUID();
      const intent = {entryId:"bt5ab-in-"+token,exitId:"bt5ab-out-"+token,at:clock(),symbol:chosen.symbol};
      session.active = intent;
      session.notice = "بانتظار تأكيد أمر الشراء من Alpaca Paper";
      save();
      await orders.submit(id,intent.entryId,"buy",intent.symbol);
    } catch (error) {
      session.running = false;
      session.notice = session.active ? "تعذر تأكيد الأمر. توقفت الفرص الجديدة ويستمر فحصه لدى Alpaca." :
        (error.status===503 ? error.message : "تعذر الاتصال بـ Alpaca Paper.")+" توقفت الجلسة.";
      save();
    } finally {
      busy.delete(id);
    }
  }
  function finish(session,active) {
    session.history = [active,...session.history].slice(0,20);
    session.active = null;
    session.notice = active.exitStatus === "filled" ? "أكّد Alpaca إغلاق الصفقة التجريبية" :
      "راجع حالة الأمر في سجل Alpaca Paper";
  }
  return {tick};
}
