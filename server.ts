import crypto from 'crypto';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { ConnectionSink, RoomManager } from './src/server/roomManager';
import {
  MAX_CLIENT_PAYLOAD_BYTES,
  parseClientMessage,
  PROTOCOL_VERSION,
  ServerMessage,
} from './src/shared/protocol';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const RATE_LIMIT_REFILL_PER_SEC = 40;
const RATE_LIMIT_BURST = 60;
const WS_HEARTBEAT_MS = 25_000;

interface RateBucket {
  tokens: number;
  lastRefillMs: number;
}

function consumeRateToken(bucket: RateBucket, now: number): boolean {
  const elapsedSec = Math.max(0, (now - bucket.lastRefillMs) / 1000);
  bucket.tokens = Math.min(RATE_LIMIT_BURST, bucket.tokens + elapsedSec * RATE_LIMIT_REFILL_PER_SEC);
  bucket.lastRefillMs = now;
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}

export async function startUmbralServer(): Promise<{
  server: http.Server;
  roomManager: RoomManager;
  port: number;
}> {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;

  const app = express();
  app.disable('x-powered-by');

  const roomManager = new RoomManager();
  roomManager.startLoop();

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      protocolVersion: PROTOCOL_VERSION,
      rooms: roomManager.getRoomCount(),
    });
  });

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: MAX_CLIENT_PAYLOAD_BYTES * 2,
  });

  const aliveMap = new WeakMap<WebSocket, boolean>();

  wss.on('connection', (ws: WebSocket) => {
    const connId = crypto.randomBytes(8).toString('hex');
    const bucket: RateBucket = { tokens: RATE_LIMIT_BURST, lastRefillMs: Date.now() };
    aliveMap.set(ws, true);

    const sink: ConnectionSink = {
      id: connId,
      send: (msg: ServerMessage) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(msg));
        }
      },
    };

    ws.on('pong', () => {
      aliveMap.set(ws, true);
    });

    ws.on('message', (data: Buffer | ArrayBuffer | Buffer[]) => {
      const now = Date.now();
      if (!consumeRateToken(bucket, now)) {
        sink.send({
          type: 'error',
          code: 'RATE_LIMITED',
          message: 'Demasiados mensajes seguidos. Espera un momento.',
        });
        return;
      }

      const raw =
        typeof data === 'string'
          ? data
          : Buffer.isBuffer(data)
            ? data.toString('utf8')
            : Array.isArray(data)
              ? Buffer.concat(data).toString('utf8')
              : Buffer.from(data).toString('utf8');

      const parsed = parseClientMessage(raw);
      if (!parsed.ok) {
        sink.send({ type: 'error', code: parsed.code, message: parsed.message });
        return;
      }

      roomManager.handleMessage(sink, parsed.msg);
    });

    ws.on('close', () => {
      roomManager.handleDisconnect(sink);
    });

    ws.on('error', () => {
      roomManager.handleDisconnect(sink);
    });
  });

  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach((client) => {
      if (aliveMap.get(client) === false) {
        client.terminate();
        return;
      }
      aliveMap.set(client, false);
      if (client.readyState === WebSocket.OPEN) {
        client.ping();
      }
    });
  }, WS_HEARTBEAT_MS);

  server.on('close', () => {
    clearInterval(heartbeatInterval);
    roomManager.stopLoop();
  });

  await new Promise<void>((resolve) => {
    server.listen(port, '0.0.0.0', () => {
      console.log(`Umbral 84 server listening on http://0.0.0.0:${port} (${isProd ? 'production' : 'dev'})`);
      resolve();
    });
  });

  return { server, roomManager, port };
}

// Only auto-start when invoked directly (not when imported by a test script)
const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === __filename) {
  startUmbralServer().catch((err) => {
    console.error('Failed to start Umbral 84 server:', err);
    process.exit(1);
  });
}
