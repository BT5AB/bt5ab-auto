import { createHash, timingSafeEqual } from "node:crypto";

// Only a trusted, authorized demo event producer may submit events.
// A source's confirmation is an assertion, not independent broker verification.
// The destinations are fictional records; this module has no broker transport.
export function createAutoDemoCopy({secret = "", clock = Date.now} = {}) {
  const configured = typeof secret === "string" && secret.length >= 32 && secret.length <= 200;
  const digest = value => createHash("sha256").update(value).digest();
  const expected = configured ? digest(secret) : null;
  const seen = new Map();
  const pending = new Map();
  const supportedPlatform = platform => ["pocket-option", "quotex"].includes(platform);
  const validId = id => typeof id === "string" && /^[a-zA-Z0-9_:-]{1,100}$/.test(id);
  let total = 0, lastReceivedAt = null;
  const status = () => ({
    sourceConfigured: configured, brokerConnection: false,
    executionMode: "paper-only", lastReceivedAt, simulatedCopies: total,
    scheduledSignals: pending.size,
    state: !configured ? "source-not-configured" : lastReceivedAt === null
      ? "waiting-for-source" : "source-event-received"
  });
  function authenticate(credential) {
    if (!configured) return {code:503, status:"source-not-configured"};
    if (typeof credential !== "string" || credential.length > 200 ||
        !timingSafeEqual(digest(credential), expected))
      return {code:401, status:"unauthorized"};
    return null;
  }
  function receive(event, credential) {
    const error = authenticate(credential);
    if (error) return error;
    const now = clock();
    if (!event || event.mode !== "demo" || event.kind !== "trade.opened" ||
        event.confirmed !== true ||
        !supportedPlatform(event.platform) ||
        !/^[A-Z]{3}\/[A-Z]{3}( OTC)?$/.test(event.symbol ?? "") ||
        !["CALL","PUT"].includes(event.direction) ||
        ![60,300].includes(event.durationSeconds) ||
        !validId(event.id) ||
        !Number.isSafeInteger(event.openedAt) ||
        now - event.openedAt > 5000 || event.openedAt > now)
      return {code:400, status:"rejected"};
    return copy(event, now);
  }
  function copy(event, now) {
    for (const [key, ts] of seen) if (now - ts > 60_000) seen.delete(key);
    const key = event.platform + ":" + event.id;
    if (pending.has(key) || seen.has(key)) return {code:200, status:"duplicate", orders:[]};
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
  function schedule(signal, credential) {
    const error = authenticate(credential);
    if (error) return error;
    const now = clock();
    if (!signal || signal.mode !== "demo" || !supportedPlatform(signal.platform) ||
        !validId(signal.id) || typeof signal.symbol !== "string" ||
        !/^[A-Z]{3}\/[A-Z]{3}( OTC)?$/.test(signal.symbol) ||
        !["CALL", "PUT"].includes(signal.direction) ||
        !Number.isSafeInteger(signal.entryAt) || signal.entryAt < now ||
        signal.entryAt - now > 900_000 || signal.expiresAt - signal.entryAt !== 60_000 ||
        !Number.isSafeInteger(signal.expiresAt)) {
      return {code:400, status:"rejected"};
    }
    const key = signal.platform + ":" + signal.id;
    for (const [id, ts] of seen) if (now - ts > 60_000) seen.delete(id);
    if (pending.has(key) || seen.has(key)) return {code:200, status:"duplicate"};
    if (pending.size >= 1000) return {code:429, status:"rate-limited"};
    const timer = setTimeout(() => {
      pending.delete(key);
      const startedAt = clock();
      if (startedAt >= signal.entryAt && startedAt - signal.entryAt <= 5000) {
        copy({...signal, openedAt:signal.entryAt, durationSeconds:60}, startedAt);
      }
    }, signal.entryAt - now);
    timer.unref();
    pending.set(key, timer);
    return {code:202, status:"scheduled-in-simulation"};
  }
  return {status, receive, schedule};
}
