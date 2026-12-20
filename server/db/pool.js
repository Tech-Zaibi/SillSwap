import pg from 'pg';
import { env } from '../config/env.js';

const { Pool } = pg;

let poolInstance = null;

export function getPool(connectionString = env.databaseUrl) {
  if (!connectionString) {
    throw new Error('DATABASE_URL is required. Copy .env.example to .env and configure PostgreSQL.');
  }
  if (!poolInstance || connectionString !== env.databaseUrl) {
    const p = new Pool({
      connectionString,
      max: env.pgPoolMax,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });
    if (connectionString === env.databaseUrl) poolInstance = p;
    return p;
  }
  return poolInstance;
}

export async function query(sql, params = [], pool = getPool()) {
  return pool.query(sql, params);
}

/**
 * Runs a callback inside a PostgreSQL ACID transaction.
 * Automatically commits on resolve and rolls back on any thrown error.
 */
export async function withTransaction(fn, pool = getPool()) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool() {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}
