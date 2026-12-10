export function toIso(val) {
  if (!val) return null;
  return val instanceof Date ? val.toISOString() : String(val);
}

export class BaseRepository {
  constructor(db) {
    this.db = db;
  }

  client(tx) {
    return tx || this.db;
  }
}
