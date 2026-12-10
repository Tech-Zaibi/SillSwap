import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { env } from '../config/env.js';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const newId = (prefix) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
export const nowIso = () => new Date().toISOString();

function toSqliteQuery(sql, params = []) {
  const mappedParams = [];
  const cleanedSql = sql
    .replace(/\s+FOR\s+UPDATE(?:\s+OF\s+[a-zA-Z0-9_]+(?:\s*,\s*[a-zA-Z0-9_]+)*)?\s*$/i, '')
    .replace(/\$(\d+)/g, (_, num) => {
      mappedParams.push(params[Number(num) - 1]);
      return '?';
    });
  return { sql: cleanedSql, params: mappedParams };
}

class SqliteClient {
  constructor(nativeDb) {
    this.nativeDb = nativeDb;
    this.dialect = 'sqlite';
  }

  bool(val) {
    return val ? 1 : 0;
  }

  async query(sql, params = []) {
    const q = toSqliteQuery(sql, params);
    const stmt = this.nativeDb.prepare(q.sql);
    if (/^\s*(SELECT|WITH|PRAGMA)\b/i.test(q.sql) || /\bRETURNING\b/i.test(q.sql)) {
      return stmt.all(...q.params);
    }
    stmt.run(...q.params);
    return [];
  }

  async one(sql, params = []) {
    const rows = await this.query(sql, params);
    return rows[0] || null;
  }

  async exec(sql) {
    this.nativeDb.exec(sql);
  }
}

class PostgresClient {
  constructor(client) {
    this.client = client;
    this.dialect = 'postgres';
  }

  bool(val) {
    return Boolean(val);
  }

  async query(sql, params = []) {
    const res = await this.client.query(sql, params);
    return res.rows;
  }

  async one(sql, params = []) {
    const rows = await this.query(sql, params);
    return rows[0] || null;
  }

  async exec(sql) {
    await this.client.query(sql);
  }
}

export async function createDatabase(options = {}) {
  const databaseUrl = options.databaseUrl ?? env.databaseUrl;
  const sqlitePath = options.sqlitePath ?? env.sqlitePath;

  if (databaseUrl) {
    const pool = new pg.Pool({ connectionString: databaseUrl });
    const rootClient = new PostgresClient(pool);
    const db = {
      dialect: 'postgres',
      bool: (v) => Boolean(v),
      query: (sql, params) => rootClient.query(sql, params),
      one: (sql, params) => rootClient.one(sql, params),
      exec: (sql) => rootClient.exec(sql),
      async transaction(fn) {
        const client = await pool.connect();
        const txClient = new PostgresClient(client);
        try {
          await client.query('BEGIN');
          const result = await fn(txClient);
          await client.query('COMMIT');
          return result;
        } catch (err) {
          await client.query('ROLLBACK').catch(() => {});
          throw err;
        } finally {
          client.release();
        }
      },
      async migrate() {
        const sql = fs.readFileSync(path.join(__dirname, 'migrations/001_init.postgres.sql'), 'utf8');
        await pool.query(sql);
        await pool.query(`
          ALTER TABLE users ADD COLUMN IF NOT EXISTS university TEXT NOT NULL DEFAULT '';
          ALTER TABLE users ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT '';
          ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT TRUE;
          ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_code TEXT;
          ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_expires_at TIMESTAMPTZ;
          ALTER TABLE disputes ADD COLUMN IF NOT EXISTS rebuttal TEXT;
          ALTER TABLE disputes ADD COLUMN IF NOT EXISTS rebuttal_by TEXT REFERENCES users(id);
          ALTER TABLE disputes ADD COLUMN IF NOT EXISTS rebuttal_at TIMESTAMPTZ;
          ALTER TABLE disputes ADD COLUMN IF NOT EXISTS provider_share INTEGER;
          ALTER TABLE disputes ADD COLUMN IF NOT EXISTS resolution_note TEXT;
        `);
      },
      async close() {
        await pool.end();
      },
    };
    return db;
  }

  if (sqlitePath !== ':memory:') {
    fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
  }
  const { DatabaseSync } = require('node:sqlite');
  const nativeDb = new DatabaseSync(sqlitePath);
  nativeDb.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  const rootClient = new SqliteClient(nativeDb);

  const db = {
    dialect: 'sqlite',
    bool: (v) => (v ? 1 : 0),
    query: (sql, params) => rootClient.query(sql, params),
    one: (sql, params) => rootClient.one(sql, params),
    exec: (sql) => rootClient.exec(sql),
    async transaction(fn) {
      nativeDb.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(rootClient);
        nativeDb.exec('COMMIT');
        return result;
      } catch (err) {
        try { nativeDb.exec('ROLLBACK'); } catch { /* already rolled back */ }
        throw err;
      }
    },
    async migrate() {
      const sql = fs.readFileSync(path.join(__dirname, 'migrations/001_init.sqlite.sql'), 'utf8');
      nativeDb.exec(sql);
      const userCols = new Set(nativeDb.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
      if (!userCols.has('university')) nativeDb.exec("ALTER TABLE users ADD COLUMN university TEXT NOT NULL DEFAULT ''");
      if (!userCols.has('department')) nativeDb.exec("ALTER TABLE users ADD COLUMN department TEXT NOT NULL DEFAULT ''");
      if (!userCols.has('email_verified')) nativeDb.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1');
      if (!userCols.has('verification_code')) nativeDb.exec('ALTER TABLE users ADD COLUMN verification_code TEXT');
      if (!userCols.has('verification_expires_at')) nativeDb.exec('ALTER TABLE users ADD COLUMN verification_expires_at TEXT');
      const dispCols = new Set(nativeDb.prepare('PRAGMA table_info(disputes)').all().map((c) => c.name));
      if (!dispCols.has('rebuttal')) nativeDb.exec('ALTER TABLE disputes ADD COLUMN rebuttal TEXT');
      if (!dispCols.has('rebuttal_by')) nativeDb.exec('ALTER TABLE disputes ADD COLUMN rebuttal_by TEXT');
      if (!dispCols.has('rebuttal_at')) nativeDb.exec('ALTER TABLE disputes ADD COLUMN rebuttal_at TEXT');
      if (!dispCols.has('provider_share')) nativeDb.exec('ALTER TABLE disputes ADD COLUMN provider_share INTEGER');
      if (!dispCols.has('resolution_note')) nativeDb.exec('ALTER TABLE disputes ADD COLUMN resolution_note TEXT');
    },
    async close() {
      nativeDb.close();
    },
  };
  return db;
}
