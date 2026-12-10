import { env } from './config/env.js';
import { createApp } from './app.js';

const { app, db, hub, services } = await createApp();
const { escrowService } = services;

const server = app.listen(env.port, () => {
  console.log(`SkillSwap API listening on http://localhost:${env.port} (${db.dialect})`);
});

let processingDeadlines = false;
async function processDeadlines() {
  if (processingDeadlines) return;
  processingDeadlines = true;
  try {
    await escrowService.processDeadlines();
  } catch (error) {
    console.error('Deadline processing failed:', error);
  } finally {
    processingDeadlines = false;
  }
}

const deadlineTimer = setInterval(() => {
  processDeadlines();
}, 60_000);
processDeadlines();

async function shutdown() {
  clearInterval(deadlineTimer);
  hub.closeAll();
  server.close();
  await db.close();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
