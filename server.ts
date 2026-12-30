import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import { WebSocket, WebSocketServer } from 'ws';
import { ConnectionSink, RoomManager } from './src/server/roomManager';
import {
  MAX_VOICE_SIGNAL_BYTES,
  parseClientMessage,
  PROTOCOL_VERSION,
  ServerMessage,
} from './src/shared/protocol';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const RATE_LIMIT_REFILL_PER_SEC = 40;
const RATE_LIMIT_BURST = 60;
const WS_HEARTBEAT_MS = 25_000;
/** Voz por el servidor: cuadros de 60 ms, unos 17 por segundo */
const VOZ_POR_SEG = 22;
const VOZ_RAFAGA = 40;
const VOZ_MAX_BYTES = 1200;

interface RateBucket {
  tokens: number;
  lastRefillMs: number;
}

function consumeRateToken(bucket: RateBucket, now: number, porSeg = RATE_LIMIT_REFILL_PER_SEC, tope = RATE_LIMIT_BURST): boolean {
  const elapsedSec = Math.max(0, (now - bucket.lastRefillMs) / 1000);
  bucket.tokens = Math.min(tope, bucket.tokens + elapsedSec * porSeg);
  bucket.lastRefillMs = now;
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}

const SAFE_HOST_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?(?::(\d{1,5}))?$/;

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, '&#39;');
}

function resolveSiteUrl(req: express.Request): string {
  const configured = process.env.SITE_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Ignore invalid SITE_URL and fall back to validated Host header
    }
  }
  const rawHost = String(req.headers.host ?? '').trim();
  const match = SAFE_HOST_RE.exec(rawHost);
  if (match && !rawHost.includes('..')) {
    const portStr = match[1];
    const validPort = !portStr || (Number(portStr) >= 1 && Number(portStr) <= 65535);
    if (validPort) {
      return `https://${rawHost}`;
    }
  }
  return 'https://localhost';
}

function injectSiteUrl(html: string, req: express.Request): string {
  return html.replace(/__SITE_URL__/g, escapeHtmlAttr(resolveSiteUrl(req)));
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
    const assetsDir = path.join(distDir, 'assets');
    const hashedAssetRe = /-[A-Za-z0-9_-]{6,}\./;
    const compressedCache = new Map<string, { mtimeMs: number; br?: Buffer; gzip?: Buffer }>();
    const COMPRESS_MAX_CACHE_ENTRIES = 64;

    const getCacheControl = (filePath: string): string | null => {
      if (path.basename(filePath) === 'index.html') {
        return 'no-cache';
      }
      if (
        filePath.startsWith(assetsDir + path.sep) &&
        hashedAssetRe.test(path.basename(filePath))
      ) {
        return 'public, max-age=31536000, immutable';
      }
      return null;
    };

    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      const reqPath = req.path;
      if (reqPath.startsWith('/api/') || reqPath === '/ws') {
        next();
        return;
      }
      const ext = path.extname(reqPath).toLowerCase();
      if (ext !== '.js' && ext !== '.css') {
        next();
        return;
      }
      const decodedPath = (() => {
        try {
          return decodeURIComponent(reqPath);
        } catch {
          return null;
        }
      })();
      if (!decodedPath) {
        next();
        return;
      }
      const filePath = path.resolve(distDir, `.${decodedPath}`);
      if (!filePath.startsWith(distDir + path.sep)) {
        next();
        return;
      }
      const acceptEnc = String(req.headers['accept-encoding'] ?? '');
      const encoding: 'br' | 'gzip' | null = /\bbr\b/i.test(acceptEnc)
        ? 'br'
        : /\bgzip\b/i.test(acceptEnc)
          ? 'gzip'
          : null;
      if (!encoding) {
        next();
        return;
      }

      fs.stat(filePath, (statErr, stats) => {
        if (statErr || !stats.isFile()) {
          next();
          return;
        }
        const sendBuffer = (buf: Buffer) => {
          const cc = getCacheControl(filePath);
          if (cc) res.setHeader('Cache-Control', cc);
          res.setHeader(
            'Content-Type',
            ext === '.css' ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8',
          );
          res.setHeader('Content-Encoding', encoding);
          res.setHeader('Vary', 'Accept-Encoding');
          res.setHeader('Content-Length', String(buf.length));
          res.status(200);
          if (req.method === 'HEAD') {
            res.end();
          } else {
            res.end(buf);
          }
        };

        let entry = compressedCache.get(filePath);
        if (entry && entry.mtimeMs === stats.mtimeMs) {
          const cached = encoding === 'br' ? entry.br : entry.gzip;
          if (cached) {
            sendBuffer(cached);
            return;
          }
        } else {
          entry = { mtimeMs: stats.mtimeMs };
          if (compressedCache.size >= COMPRESS_MAX_CACHE_ENTRIES) {
            const oldestKey = compressedCache.keys().next().value;
            if (oldestKey !== undefined) compressedCache.delete(oldestKey);
          }
          compressedCache.set(filePath, entry);
        }

        const targetEntry = entry;
        fs.readFile(filePath, (readErr, raw) => {
          if (readErr) {
            next();
            return;
          }
          const onCompressed = (compErr: Error | null, compressed: Buffer) => {
            if (compErr) {
              next();
              return;
            }
            if (encoding === 'br') targetEntry.br = compressed;
            else targetEntry.gzip = compressed;
            sendBuffer(compressed);
          };
          if (encoding === 'br') {
            zlib.brotliCompress(
              raw,
              { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } },
              onCompressed,
            );
          } else {
            zlib.gzip(raw, { level: 6 }, onCompressed);
          }
        });
      });
    });

    const indexHtmlPath = path.join(distDir, 'index.html');
    let cachedProdHtml: { mtimeMs: number; content: string } | null = null;
    const sendProdIndexHtml = (req: express.Request, res: express.Response) => {
      fs.stat(indexHtmlPath, (statErr, stats) => {
        if (statErr || !stats.isFile()) {
          res.status(404).end();
          return;
        }
        const finalize = (rawHtml: string) => {
          const rendered = injectSiteUrl(rawHtml, req);
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.status(200);
          if (req.method === 'HEAD') {
            res.end();
          } else {
            res.end(rendered);
          }
        };
        if (cachedProdHtml && cachedProdHtml.mtimeMs === stats.mtimeMs) {
          finalize(cachedProdHtml.content);
          return;
        }
        fs.readFile(indexHtmlPath, 'utf8', (readErr, rawHtml) => {
          if (readErr) {
            res.status(500).end();
            return;
          }
          cachedProdHtml = { mtimeMs: stats.mtimeMs, content: rawHtml };
          finalize(rawHtml);
        });
      });
    };

    app.use((req, res, next) => {
      if (
        (req.method === 'GET' || req.method === 'HEAD') &&
        (req.path === '/' || req.path === '/index.html')
      ) {
        sendProdIndexHtml(req, res);
        return;
      }
      next();
    });

    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          const cc = getCacheControl(filePath);
          if (cc) res.setHeader('Cache-Control', cc);
        },
      }),
    );
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/') || req.path === '/ws') {
        res.status(404).end();
        return;
      }
      sendProdIndexHtml(req, res);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    const devIndexHtmlPath = path.resolve(__dirname, 'index.html');
    app.use(async (req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      if (req.path.startsWith('/api/') || req.path === '/ws') {
        next();
        return;
      }
      try {
        const template = await fs.promises.readFile(devIndexHtmlPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const rendered = injectSiteUrl(transformed, req);
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.status(200);
        if (req.method === 'HEAD') {
          res.end();
        } else {
          res.end(rendered);
        }
      } catch (err) {
        if (err instanceof Error) {
          vite.ssrFixStacktrace(err);
        }
        next(err);
      }
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: MAX_VOICE_SIGNAL_BYTES,
  });

  const aliveMap = new WeakMap<WebSocket, boolean>();

  wss.on('connection', (ws: WebSocket) => {
    const connId = crypto.randomBytes(8).toString('hex');
    const bucket: RateBucket = { tokens: RATE_LIMIT_BURST, lastRefillMs: Date.now() };
    const voz: RateBucket = { tokens: VOZ_RAFAGA, lastRefillMs: Date.now() };
    aliveMap.set(ws, true);

    const sink: ConnectionSink = {
      id: connId,
      send: (msg: ServerMessage) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(msg));
        }
      },
      sendAudio: (datos) => {
        // Si la red de ese jugador va atrasada, la voz se bota: el juego va primero
        if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 48_000) ws.send(datos, { binary: true });
      },
    };

    ws.on('pong', () => {
      aliveMap.set(ws, true);
    });

    ws.on('message', (data: Buffer | ArrayBuffer | Buffer[], isBinary: boolean) => {
      const now = Date.now();
      if (isBinary) {
        if (Buffer.isBuffer(data) && data.length <= VOZ_MAX_BYTES && consumeRateToken(voz, now, VOZ_POR_SEG, VOZ_RAFAGA)) roomManager.relevarVoz(sink, data);
        return;
      }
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
      console.log(`No Maúlles server listening on http://0.0.0.0:${port} (${isProd ? 'production' : 'dev'})`);
      resolve();
    });
  });

  return { server, roomManager, port };
}

// Only auto-start when invoked directly (not when imported by a test script)
const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === __filename) {
  startUmbralServer().catch((err) => {
    console.error('Failed to start No Maúlles server:', err);
    process.exit(1);
  });
}
