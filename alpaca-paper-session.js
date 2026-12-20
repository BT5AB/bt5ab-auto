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
        if (!exit && !active.exitSent) {
          active.exitSent = true;
          save();
          await orders.submit(id,active.exitId,"sell",entry.filled_qty);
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
      const values = await orders.candles(id);
      const checkedAt = clock();
      const candles = closedCandles(values,"1min",checkedAt);
      if (!session.running || member.status !== "approved") return;
      const last = candles.at(-1);
      const lastClose = last ? Date.parse(last.datetime.replace(" ","T")+"Z")+minuteMs : 0;
      session.lastCheckedAt = checkedAt;
      if (candles.length < 60 || checkedAt-lastClose>minuteMs) {
        session.notice = "بانتظار شموع BTC/USD حديثة من Alpaca";
        save();
        return;
      }
      if (session.lastCandleAt === lastClose) return;
      session.lastCandleAt = lastClose;
      session.nextAt = Math.max(checkedAt+5_000,lastClose+minuteMs+5_000);
      if (selectedDirection(analyze(candles).votes,member.settings.strategies)!=="CALL") {
        session.notice = "تم تحليل آخر شمعة · المؤشرات لم تعطِ إشارة شراء";
        save();
        return;
      }
      if (await orders.hasExposure(id)) {
        session.running = false;
        session.notice = "يوجد أمر أو مركز BTC/USD في Alpaca Paper. توقفت الفرص الجديدة.";
        save();
        return;
      }
      if (!session.running || member.status !== "approved") return;
      const token = randomUUID();
      const intent = {entryId:"bt5ab-in-"+token,exitId:"bt5ab-out-"+token,at:clock()};
      session.active = intent;
      session.notice = "بانتظار تأكيد أمر الشراء من Alpaca Paper";
      save();
      await orders.submit(id,intent.entryId,"buy");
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
