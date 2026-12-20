import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../../server/app.js';

export async function startTestApiServer() {
  const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillswap-test-uploads-'));
  const { app, db, hub } = await createApp({ sqlitePath: ':memory:', uploadsDir });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (input, init) => {
    if (typeof input === 'string' && input.startsWith('/api')) {
      return originalFetch(`${baseUrl}${input}`, init);
    }
    return originalFetch(input, init);
  };

  return {
    baseUrl,
    async close() {
      globalThis.fetch = originalFetch;
      hub.closeAll();
      await new Promise((resolve) => server.close(resolve));
      await db.close();
      fs.rmSync(uploadsDir, { recursive: true, force: true });
    },
  };
}
