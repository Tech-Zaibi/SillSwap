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
          ALTER TABLE tasks ADD COLUMN IF NOT EXISTS acceptance_criteria TEXT NOT NULL DEFAULT '';
          ALTER TABLE tasks ADD COLUMN IF NOT EXISTS estimated_hours INTEGER NOT NULL DEFAULT 1;
          ALTER TABLE tasks ADD COLUMN IF NOT EXISTS escrow_reserved BOOLEAN NOT NULL DEFAULT FALSE;
          UPDATE tasks SET escrow_reserved = TRUE WHERE status <> 'Open' AND escrow_reserved = FALSE;
          ALTER TABLE tasks ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ;
          ALTER TABLE tasks ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;
          ALTER TABLE tasks ADD COLUMN IF NOT EXISTS review_deadline_at TIMESTAMPTZ;
          ALTER TABLE tasks ADD COLUMN IF NOT EXISTS review_reminded_at TIMESTAMPTZ;
          ALTER TABLE tasks ADD COLUMN IF NOT EXISTS review_escalated_at TIMESTAMPTZ;
          ALTER TABLE disputes ADD COLUMN IF NOT EXISTS evidence_link TEXT;
          ALTER TABLE disputes ADD COLUMN IF NOT EXISTS rebuttal_evidence_link TEXT;
          ALTER TABLE disputes ADD COLUMN IF NOT EXISTS rebuttal_deadline_at TIMESTAMPTZ;
          CREATE TABLE IF NOT EXISTS task_reviews (
            id TEXT PRIMARY KEY,
            task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
            reviewer_id TEXT NOT NULL REFERENCES users(id),
            reviewee_id TEXT NOT NULL REFERENCES users(id),
            rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
            comment TEXT NOT NULL DEFAULT '',
            created_at TIMESTAMPTZ NOT NULL,
            UNIQUE (task_id, reviewer_id)
          );
          CREATE INDEX IF NOT EXISTS idx_task_reviews_reviewee ON task_reviews(reviewee_id, created_at);
          INSERT INTO task_reviews (id, task_id, reviewer_id, reviewee_id, rating, comment, created_at)
          SELECT id, task_id, reviewer_id, provider_id, rating, comment, created_at FROM reviews
          ON CONFLICT (task_id, reviewer_id) DO NOTHING;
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
      const taskCols = new Set(nativeDb.prepare('PRAGMA table_info(tasks)').all().map((c) => c.name));
      if (!taskCols.has('acceptance_criteria')) nativeDb.exec("ALTER TABLE tasks ADD COLUMN acceptance_criteria TEXT NOT NULL DEFAULT ''");
      if (!taskCols.has('estimated_hours')) nativeDb.exec('ALTER TABLE tasks ADD COLUMN estimated_hours INTEGER NOT NULL DEFAULT 1');
      if (!taskCols.has('escrow_reserved')) {
        nativeDb.exec('ALTER TABLE tasks ADD COLUMN escrow_reserved INTEGER NOT NULL DEFAULT 0');
        nativeDb.exec("UPDATE tasks SET escrow_reserved = CASE WHEN status = 'Open' THEN 0 ELSE 1 END");
      }
      if (!taskCols.has('accepted_at')) nativeDb.exec('ALTER TABLE tasks ADD COLUMN accepted_at TEXT');
      if (!taskCols.has('started_at')) nativeDb.exec('ALTER TABLE tasks ADD COLUMN started_at TEXT');
      if (!taskCols.has('review_deadline_at')) nativeDb.exec('ALTER TABLE tasks ADD COLUMN review_deadline_at TEXT');
      if (!taskCols.has('review_reminded_at')) nativeDb.exec('ALTER TABLE tasks ADD COLUMN review_reminded_at TEXT');
      if (!taskCols.has('review_escalated_at')) nativeDb.exec('ALTER TABLE tasks ADD COLUMN review_escalated_at TEXT');
      if (!dispCols.has('evidence_link')) nativeDb.exec('ALTER TABLE disputes ADD COLUMN evidence_link TEXT');
      if (!dispCols.has('rebuttal_evidence_link')) nativeDb.exec('ALTER TABLE disputes ADD COLUMN rebuttal_evidence_link TEXT');
      if (!dispCols.has('rebuttal_deadline_at')) nativeDb.exec('ALTER TABLE disputes ADD COLUMN rebuttal_deadline_at TEXT');
      nativeDb.exec(`
        CREATE TABLE IF NOT EXISTS task_reviews (
          id TEXT PRIMARY KEY,
          task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
          reviewer_id TEXT NOT NULL REFERENCES users(id),
          reviewee_id TEXT NOT NULL REFERENCES users(id),
          rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
          comment TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          UNIQUE (task_id, reviewer_id)
        );
        CREATE INDEX IF NOT EXISTS idx_task_reviews_reviewee ON task_reviews(reviewee_id, created_at);
        INSERT OR IGNORE INTO task_reviews (id, task_id, reviewer_id, reviewee_id, rating, comment, created_at)
        SELECT id, task_id, reviewer_id, provider_id, rating, comment, created_at FROM reviews;
      `);
    },
    async close() {
      nativeDb.close();
    },
  };
  return db;
}
