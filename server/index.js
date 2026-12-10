import { env } from './config/env.js';
import { createApp } from './app.js';

const { app, db, hub } = await createApp();

const server = app.listen(env.port, () => {
  console.log(`SkillSwap API listening on http://localhost:${env.port} (${db.dialect})`);
});

async function shutdown() {
  hub.closeAll();
  server.close();
  await db.close();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
