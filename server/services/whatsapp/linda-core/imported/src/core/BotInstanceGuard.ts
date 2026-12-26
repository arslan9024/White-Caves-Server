import net from 'node:net';
import { createHash } from 'node:crypto';
import path from 'node:path';
import {
  BOT_EPHEMERAL_PORT_BASE,
  BOT_EPHEMERAL_PORT_RANGE,
  BOT_LOOPBACK_HOST,
} from './BotInstanceGuard.constants.js';

// The OS releases this loopback reservation even after a crash; no stale lock deletion is needed.
export async function acquireBotInstance(projectRoot: any) {
  const identity = path.resolve(projectRoot);
  const normalized = process.platform === 'win32' ? identity.toLowerCase() : identity;
  const digest = createHash('sha256').update(normalized).digest();
  const port = BOT_EPHEMERAL_PORT_BASE + (digest.readUInt16BE(0) % BOT_EPHEMERAL_PORT_RANGE);
  const server = net.createServer((socket: any) => socket.destroy());
  await new Promise((resolve: any, reject: any) => {
    const onError = (error: any) => reject(new Error(
      `Cannot reserve bot ownership on ${BOT_LOOPBACK_HOST}:${port}. Another bot instance or local application owns it; no browsers were changed. ${error.message}`,
      { cause: error }
    ));
    server.once('error', onError);
    server.listen({ host: BOT_LOOPBACK_HOST, port, exclusive: true }, () => {
      server.removeListener('error', onError);
      resolve();
    });
  });
  server.unref();
  return {
    port,
    release: () => new Promise((resolve: any, reject: any) => server.close((error: any) => error ? reject(error) : resolve())),
  };
}
