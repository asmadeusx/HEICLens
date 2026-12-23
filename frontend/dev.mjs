// Dev-сервер vite с graceful shutdown: Ctrl+C закрывает сервер и выходит с кодом 0,
// чтобы Wails не печатал "Error from DevWatcher" на намеренном завершении.
import { createServer } from 'vite';

const server = await createServer();
await server.listen();
server.printUrls();

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  const hard = setTimeout(() => process.exit(0), 1500);
  hard.unref();
  try { await server.close(); } catch { /* ignore */ }
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('SIGHUP', shutdown);