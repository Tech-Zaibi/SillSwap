import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { getPool, closePool } from './pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');

export async function runSchema(pool = getPool()) {
  const schemaSql = fs.readFileSync(path.join(ROOT_DIR, 'db/schema.sql'), 'utf8');
  await pool.query(schemaSql);
}

export async function runSeed(pool = getPool()) {
  const seedSql = fs.readFileSync(path.join(ROOT_DIR, 'db/seed.sql'), 'utf8');
  await pool.query(seedSql);

  // Sync valid bcrypt hashes for demo accounts (never hardcode secrets in production).
  if (env.nodeEnv !== 'production') {
    const studentHash = await bcrypt.hash('password123', env.bcryptRounds);
    const adminHash = await bcrypt.hash('admin123', env.bcryptRounds);
    await pool.query("UPDATE users SET password_hash = $1 WHERE role = 'USER' AND email LIKE '02-131232-%@student.bahria.edu.pk'", [studentHash]);
    await pool.query("UPDATE users SET password_hash = $1 WHERE email = 'admin@student.bahria.edu.pk'", [adminHash]);
  }
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const mode = process.argv[2] || 'all';
  const pool = getPool();
  try {
    if (mode === 'schema' || mode === 'all') {
      await runSchema(pool);
      console.log('PostgreSQL schema applied successfully.');
    }
    if (mode === 'seed' || mode === 'all') {
      await runSeed(pool);
      console.log('PostgreSQL seed data applied successfully.');
    }
  } finally {
    await closePool();
  }
}
