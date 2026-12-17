// Local-only event copier. No login, broker credentials, network, or live orders.
export class DemoCopier {
  constructor({clock = Date.now, followers = ["DEMO-1", "DEMO-2"]} = {}) {
    this.clock = clock;
    this.followers = [...new Set(followers)];
    this.enabled = false;
    this.seen = new Set();
    this.orders = [];
  }
  start() { this.enabled = true; }
  stop() { this.enabled = false; }
  receive(event) {
    const now = this.clock();
    if (!event || event.mode !== "simulation" ||
        !["pocket-option", "quotex"].includes(event.platform) ||
        !/^[A-Z]{3}\/[A-Z]{3}( OTC)?$/.test(event.symbol) ||
        !["CALL", "PUT"].includes(event.direction) ||
        ![60, 300].includes(event.durationSeconds) ||
        typeof event.id !== "string" || !event.id || event.id.length > 100 ||
        !Number.isFinite(event.openedAt) || event.openedAt > now ||
        now - event.openedAt > 5000) {
      return {status:"rejected", orders:[]};
    }
    const key = event.platform + ":" + event.id;
    if (this.seen.has(key)) return {status:"duplicate", orders:[]};
    this.seen.add(key);
    if (!this.enabled) return {status:"stopped", orders:[]};
    const orders = this.followers.map(follower => ({
      follower, platform:event.platform, symbol:event.symbol,
      direction:event.direction, sourceId:event.id, mode:"simulation",
      openedAt:event.openedAt, expiresAt:event.openedAt + event.durationSeconds*1000
    }));
    this.orders.push(...orders);
    return {status:"copied", orders};
  }
}
