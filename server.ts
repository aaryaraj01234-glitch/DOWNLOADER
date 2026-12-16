import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  handleDownload,
  handleHealth,
  handlePreview,
  handleResolve,
  handleThumbnail,
  handleUpload,
} from './lib/handlers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.get('/api/health', (req, res) => {
    handleHealth(req, res);
  });

  app.post('/api/preview', async (req, res) => {
    await handlePreview(req, res);
  });

  app.post('/api/resolve', async (req, res) => {
    await handleResolve(req, res);
  });

  app.all('/api/download', async (req, res) => {
    await handleDownload(req, res);
  });

  app.post('/api/upload', async (req, res) => {
    await handleUpload(req, res);
  });

  app.get('/api/thumbnail', async (req, res) => {
    await handleThumbnail(req, res);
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
