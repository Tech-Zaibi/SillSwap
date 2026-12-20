import { env } from './config/env.js';
import { getPool, closePool } from './db/pool.js';
import { runSchema, runSeed } from './db/init.js';
import { createApp } from './app.js';

const pool = getPool();
await runSchema(pool);
if (env.nodeEnv !== 'production') {
  await runSeed(pool);
}

const { app, services } = createApp({ pool });

// Periodic background jobs: 48h AI fallback, overdue contract expiry, 48h auto-release
const JOB_INTERVAL_MS = 60 * 1000;
const timer = setInterval(async () => {
  try {
    await services.projectService.promoteExpiredPeerReviews();
    await services.marketplaceService.expireOverdueContracts();
    await services.marketplaceService.autoReleaseSubmittedContracts();
    await services.gamificationService.updateWeeklyStreaks();
  } catch (err) {
    console.error('[Background Jobs]', err.message);
  }
}, JOB_INTERVAL_MS);
timer.unref?.();

const server = app.listen(env.port, () => {
  console.log(`SkillSwap API listening on http://localhost:${env.port} (PostgreSQL)`);
});

async function shutdown() {
  clearInterval(timer);
  server.close();
  await closePool();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
