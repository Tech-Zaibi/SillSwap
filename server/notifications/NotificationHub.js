export class NotificationHub {
  #clients = new Map();

  subscribe(userId, res) {
    if (!this.#clients.has(userId)) {
      this.#clients.set(userId, new Set());
    }
    this.#clients.get(userId).add(res);
    return () => {
      const set = this.#clients.get(userId);
      if (!set) return;
      set.delete(res);
      if (set.size === 0) this.#clients.delete(userId);
    };
  }

  push(userId, event, data) {
    const set = this.#clients.get(userId);
    if (!set || set.size === 0) return;
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of set) {
      try {
        res.write(payload);
      } catch {
        set.delete(res);
      }
    }
  }

  closeAll() {
    for (const set of this.#clients.values()) {
      for (const res of set) {
        try { res.end(); } catch { /* ignore */ }
      }
    }
    this.#clients.clear();
  }
}
