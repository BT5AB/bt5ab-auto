import { PO_OTC_PAIRS } from "./pairs.js";

// This is a format adapter only. It sends no request, stores no key and has
// no ability to execute an order. The desktop receiver's exact account mode
// and webhook contract must be checked before enabling a transport.
export function previewAutobotSignal(order, packet) {
  if (
    order?.mode !== "paper-only" ||
    order.platform !== "Pocket Option" ||
    !PO_OTC_PAIRS.includes(order.symbol) ||
    packet?.source !== "OTCharts" ||
    packet.platform !== order.platform ||
    packet.venue !== "otc" ||
    packet.symbol !== order.symbol ||
    packet.stale !== false ||
    !["CALL", "PUT"].includes(order.direction) ||
    ![60, 300].includes(order.durationSeconds)
  ) return null;
  return {
    provider: "AutobotSignal",
    state: "preview-only",
    sent: false,
    payload: {
      symbol: order.symbol.replace("/", "").replace(" OTC", "_otc"),
      action: order.direction === "CALL" ? "buy" : "sell",
      expiry: order.durationSeconds === 60 ? "1m" : "5m"
    }
  };
}
