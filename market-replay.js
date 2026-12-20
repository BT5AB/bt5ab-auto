import { analyze, closedCandles } from "./analysis.js";
import { selectedDirection } from "./public/market-auto.js";

const minute = 60_000;
const timeOf = candle => Date.parse(candle.datetime.replace(" ", "T") + "Z");
const strategies = ["BT5AB القديم", "RSI"];

export function replayMarket(values, now = Date.now()) {
  const candles = closedCandles(values, "1min", now);
  const rounds = [];
  let nextEntry = 0;
  for (let i = 60; i < candles.length; i++) {
    const entry = candles[i];
    const entryAt = timeOf(entry);
    if (entryAt < nextEntry || entryAt - timeOf(candles[i - 1]) !== minute) continue;
    nextEntry = entryAt + 6 * minute;
    const direction = selectedDirection(analyze(candles.slice(0, i)).votes, strategies);
    const move = Math.sign(entry.close - entry.open);
    const result = direction === "WAIT" ? "skipped" :
      move === 0 ? "draw" : move === (direction === "CALL" ? 1 : -1) ? "win" : "loss";
    rounds.push({entryAt, direction, result});
  }
  return rounds;
}
