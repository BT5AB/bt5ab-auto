import { PO_OTC_PAIRS, QX_REFERENCE_OTC } from "./pairs.js";

const minute = 60_000;
const interval = 6 * minute;
const catalogs = [
  { platform: "Pocket Option", pairs: PO_OTC_PAIRS },
  { platform: "Quotex", pairs: QX_REFERENCE_OTC }
];

// Deterministic training prices. Reopening the page cannot change a result.
function price(pairIndex, minuteIndex) {
  const swing = Math.sin(minuteIndex / 4 + pairIndex) * 0.003;
  const variation = Math.sin(minuteIndex * 2.13 + pairIndex * 5.12) * 0.001;
  return 1 + swing + variation;
}

export function trainingOrder(slot, now) {
  const {platform, pairs} = catalogs[slot % catalogs.length];
  const pairIndex = Math.floor(slot / catalogs.length) % pairs.length;
  const entryAt = slot * interval;
  const expiresAt = entryAt + minute;
  const entryMinute = entryAt / minute;
  const signal = price(pairIndex, entryMinute - 1) - price(pairIndex, entryMinute - 4);
  const direction = signal >= 0 ? "CALL" : "PUT";
  let result = "open";
  if (now >= expiresAt) {
    const movement = price(pairIndex, entryMinute + 1) - price(pairIndex, entryMinute);
    result = movement === 0 ? "draw" : Math.sign(movement) === (direction === "CALL" ? 1 : -1) ? "win" : "loss";
  }
  const pnl = {open:null, win:0.90, loss:-1, draw:0}[result];
  return {pnl, platform, pair: pairs[pairIndex], entryAt, expiresAt, direction, result};
}

export function trainingSnapshot(now) {
  const latest = Math.floor(now / interval);
  return Array.from({length: 10}, (_, index) => trainingOrder(latest - index, now));
}
