import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import {
  ALLOWED_THUMBNAIL_HOSTS,
  getPlatformCapabilities,
  resolveMediaUrl,
} from './server/resolver.ts';
import {
  assertSafePublicUrl,
  sanitizeFilename,
  verifyDownloadToken,
} from './server/security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  // Health & platform integration capabilities
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      platforms: getPlatformCapabilities(),
    });
  });

  // Resolve URL metadata and permitted download options
  app.post('/api/resolve', async (req, res) => {
    try {
      const url = (req.body as { url?: unknown } | undefined)?.url;
      const result = await resolveMediaUrl(url);
      if (!result.ok) {
        const statusCode =
          result.code === 'EMPTY_URL' || result.code === 'INVALID_URL'
            ? 400
            : result.code === 'UNSUPPORTED_PLATFORM' || result.code === 'UNSUPPORTED_URL_PATH'
              ? 422
              : result.code === 'NOT_FOUND'
                ? 404
                : result.code === 'PLATFORM_RESTRICTED'
                  ? 403
                  : 502;
        res.status(statusCode).json(result);
        return;
      }
      res.json(result);
    } catch {
      res.status(500).json({
        ok: false,
        code: 'SERVER_ERROR',
        message: 'An unexpected server error occurred while checking this link.',
      });
    }
  });

  // Stream an authorized download via signed short-lived token
  app.post('/api/download', async (req, res) => {
    try {
      const token = (req.body as { token?: unknown } | undefined)?.token;
      if (typeof token !== 'string' || !token) {
        res.status(400).json({ ok: false, message: 'A valid download token is required.' });
        return;
      }

      const payload = verifyDownloadToken(token);
      if (!payload) {
        res.status(403).json({
          ok: false,
          message: 'This download link has expired or is invalid. Please check the URL again.',
        });
        return;
      }

      const safeTarget = await assertSafePublicUrl(payload.downloadUrl, { requireHttps: true });
      const upstream = await fetch(safeTarget.toString(), {
        headers: {
          'User-Agent': 'Downloader/1.0',
        },
        signal: AbortSignal.timeout(30000),
      });

      if (!upstream.ok || !upstream.body) {
        res.status(502).json({
          ok: false,
          message: 'The authorized media source could not deliver this file right now.',
        });
        return;
      }

      const contentType = upstream.headers.get('content-type') || payload.mimeType;
      const contentLength = upstream.headers.get('content-length');
      const safeName = sanitizeFilename(payload.filename);

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }

      const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
      await pipeline(nodeStream, res);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({
          ok: false,
          message: 'Download failed while connecting to the authorized media source.',
        });
      }
    }
  });

  // Safe thumbnail image proxy strictly allowlisted to official platform CDNs
  app.get('/api/thumbnail', async (req, res) => {
    try {
      const rawUrl = req.query.url;
      if (typeof rawUrl !== 'string' || !rawUrl) {
        res.status(400).end();
        return;
      }

      const safeUrl = await assertSafePublicUrl(rawUrl, {
        requireHttps: true,
        allowedHosts: ALLOWED_THUMBNAIL_HOSTS,
      });

      const upstream = await fetch(safeUrl.toString(), {
        headers: { Accept: 'image/*' },
        signal: AbortSignal.timeout(6000),
      });

      if (!upstream.ok) {
        res.status(404).end();
        return;
      }

      const contentType = upstream.headers.get('content-type') ?? '';
      if (!contentType.startsWith('image/')) {
        res.status(415).end();
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      if (arrayBuf.byteLength > 5 * 1024 * 1024) {
        res.status(413).end();
        return;
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(Buffer.from(arrayBuf));
    } catch {
      res.status(404).end();
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Downloader server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
