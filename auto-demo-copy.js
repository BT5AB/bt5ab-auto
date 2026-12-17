import { createHash, timingSafeEqual } from "node:crypto";

// Only a trusted, authorized demo event producer may submit events.
// A source's confirmation is an assertion, not independent broker verification.
// The destinations are fictional records; this module has no broker transport.
export function createAutoDemoCopy({secret = "", clock = Date.now} = {}) {
  const configured = typeof secret === "string" && secret.length >= 32;
  const digest = value => createHash("sha256").update(value).digest();
  const expected = configured ? digest(secret) : null;
  const seen = new Map();
  let total = 0, lastReceivedAt = null;
  const status = () => ({
    sourceConfigured: configured, brokerConnection: false,
    executionMode: "paper-only", lastReceivedAt, simulatedCopies: total,
    state: !configured ? "source-not-configured" : lastReceivedAt === null
      ? "waiting-for-source" : "source-event-received"
  });
  function receive(event, credential) {
    if (!configured) return {code:503, status:"source-not-configured"};
    if (typeof credential !== "string" || credential.length > 200 ||
        !timingSafeEqual(digest(credential), expected))
      return {code:401, status:"unauthorized"};
    const now = clock();
    if (!event || event.mode !== "demo" || event.kind !== "trade.opened" ||
        event.confirmed !== true ||
        !["pocket-option", "quotex"].includes(event.platform) ||
        !/^[A-Z]{3}\/[A-Z]{3}( OTC)?$/.test(event.symbol ?? "") ||
        !["CALL","PUT"].includes(event.direction) ||
        ![60,300].includes(event.durationSeconds) ||
        typeof event.id !== "string" || !/^[a-zA-Z0-9_:-]{1,100}$/.test(event.id) ||
        !Number.isSafeInteger(event.openedAt) ||
        now - event.openedAt > 5000 || event.openedAt > now)
      return {code:400, status:"rejected"};
    for (const [key, ts] of seen) if (now - ts > 60_000) seen.delete(key);
    const key = event.platform + ":" + event.id;
    if (seen.has(key)) return {code:200, status:"duplicate", orders:[]};
    if (seen.size >= 1000) return {code:429, status:"rate-limited"};
    seen.set(key, now);
    const orders = ["DEMO-1", "DEMO-2"].map(follower => ({
      follower, executionMode:"paper-only", platform:event.platform,
      symbol:event.symbol, direction:event.direction, sourceId:event.id,
      openedAt:event.openedAt, expiresAt:event.openedAt + 1000*event.durationSeconds
    }));
    lastReceivedAt = now;
    total += orders.length;
    return {code:200, status:"copied-in-simulation", orders};
  }
  return {status, receive};
}
