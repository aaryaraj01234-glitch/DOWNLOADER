import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ALLOWED_THUMBNAIL_HOSTS } from './adapters/shared.ts';
import { enforceRateLimit } from './rateLimit.ts';
import {
  getPlatformCapabilities,
  previewMediaUrl,
  resolveMediaUrl,
} from './resolverService.ts';
import {
  assertSafePublicUrl,
  PayloadTooLargeError,
  readJsonBodyWithLimit,
  sanitizeFilename,
  sendJson,
  setSecurityHeaders,
  verifyDownloadToken,
} from './security.ts';
import {
  getUploadedFileForDownload,
  MAX_UPLOAD_BYTES,
  readBinaryUploadWithLimit,
  storeAuthorizedUserUpload,
} from './uploads.ts';

function statusForErrorCode(code: string): number {
  switch (code) {
    case 'EMPTY_URL':
    case 'INVALID_URL':
      return 400;
    case 'UNSUPPORTED_PLATFORM':
    case 'UNSUPPORTED_URL_PATH':
      return 422;
    case 'NOT_FOUND':
      return 404;
    case 'PLATFORM_RESTRICTED':
      return 403;
    case 'RATE_LIMITED':
      return 429;
    case 'PAYLOAD_TOO_LARGE':
      return 413;
    default:
      return 502;
  }
}

export function handleHealth(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'GET') {
    sendJson(res, 405, { ok: false, message: 'Method not allowed.' });
    return;
  }
  sendJson(res, 200, {
    status: 'ok',
    platforms: getPlatformCapabilities(),
  });
}

export async function handlePreview(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, message: 'Method not allowed.' });
    return;
  }
  if (!enforceRateLimit(req, res, { bucket: 'preview', limit: 30, windowMs: 60_000 })) {
    return;
  }

  try {
    const body = await readJsonBodyWithLimit<{ url?: unknown }>(req, 16 * 1024);
    const result = await previewMediaUrl(body?.url);
    if (!result.ok) {
      sendJson(res, statusForErrorCode(result.code), result);
      return;
    }
    sendJson(res, 200, result);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      sendJson(res, 413, { ok: false, code: 'PAYLOAD_TOO_LARGE', message: err.message });
      return;
    }
    if (err instanceof SyntaxError) {
      sendJson(res, 400, { ok: false, code: 'INVALID_URL', message: 'Invalid JSON request body.' });
      return;
    }
    sendJson(res, 500, {
      ok: false,
      code: 'SERVER_ERROR',
      message: 'An unexpected server error occurred while loading the preview.',
    });
  }
}

export async function handleResolve(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, message: 'Method not allowed.' });
    return;
  }
  if (!enforceRateLimit(req, res, { bucket: 'resolve', limit: 30, windowMs: 60_000 })) {
    return;
  }

  try {
    const body = await readJsonBodyWithLimit<{ url?: unknown }>(req, 16 * 1024);
    const result = await resolveMediaUrl(body?.url);
    if (!result.ok) {
      sendJson(res, statusForErrorCode(result.code), result);
      return;
    }
    sendJson(res, 200, result);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      sendJson(res, 413, { ok: false, code: 'PAYLOAD_TOO_LARGE', message: err.message });
      return;
    }
    if (err instanceof SyntaxError) {
      sendJson(res, 400, { ok: false, code: 'INVALID_URL', message: 'Invalid JSON request body.' });
      return;
    }
    sendJson(res, 500, {
      ok: false,
      code: 'SERVER_ERROR',
      message: 'An unexpected server error occurred while checking this link.',
    });
  }
}

export async function handleUpload(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, message: 'Method not allowed.' });
    return;
  }
  if (!enforceRateLimit(req, res, { bucket: 'upload', limit: 12, windowMs: 60_000 })) {
    return;
  }

  try {
    const contentLengthHeader = req.headers['content-length'];
    if (contentLengthHeader && Number(contentLengthHeader) > MAX_UPLOAD_BYTES) {
      sendJson(res, 413, {
        ok: false,
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Uploaded file exceeds the 12 MB limit.',
      });
      return;
    }

    const rawFilenameHeader = req.headers['x-filename'];
    const rawFilename =
      typeof rawFilenameHeader === 'string' && rawFilenameHeader.trim()
        ? decodeURIComponent(rawFilenameHeader.trim())
        : 'owned-media.mp4';

    const buffer = await readBinaryUploadWithLimit(req, MAX_UPLOAD_BYTES);
    const resolved = await storeAuthorizedUserUpload({ buffer, rawFilename });
    sendJson(res, 200, { ok: true, data: resolved });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      sendJson(res, 413, { ok: false, code: 'PAYLOAD_TOO_LARGE', message: err.message });
      return;
    }
    sendJson(res, 400, {
      ok: false,
      code: 'INVALID_URL',
      message: err instanceof Error ? err.message : 'Unable to process uploaded file.',
    });
  }
}

export async function handleDownload(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'POST' && req.method !== 'GET') {
    sendJson(res, 405, { ok: false, message: 'Method not allowed.' });
    return;
  }
  if (!enforceRateLimit(req, res, { bucket: 'download', limit: 20, windowMs: 60_000 })) {
    return;
  }

  try {
    let token: unknown;
    if (req.method === 'GET') {
      const urlObj = new URL(req.url || '/', 'https://localhost');
      token = urlObj.searchParams.get('token');
    } else {
      const body = await readJsonBodyWithLimit<{ token?: unknown }>(req, 8 * 1024);
      token = body?.token;
    }

    if (typeof token !== 'string' || !token) {
      sendJson(res, 400, { ok: false, message: 'A valid download token is required.' });
      return;
    }

    const payload = verifyDownloadToken(token);
    if (!payload) {
      sendJson(res, 403, {
        ok: false,
        message: 'This download link has expired or is invalid. Please check the URL again.',
      });
      return;
    }

    setSecurityHeaders(res);

    if (payload.kind === 'upload' && payload.uploadId) {
      const file = await getUploadedFileForDownload(payload.uploadId);
      if (!file) {
        sendJson(res, 404, {
          ok: false,
          message: 'This uploaded file is no longer available. Please upload it again.',
        });
        return;
      }

      const stat = await fs.promises.stat(file.filePath);
      const safeName = sanitizeFilename(file.filename);
      res.statusCode = 200;
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Cache-Control', 'no-store');
      await pipeline(fs.createReadStream(file.filePath), res);
      return;
    }

    if (!payload.downloadUrl) {
      sendJson(res, 403, { ok: false, message: 'Invalid download payload.' });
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
      sendJson(res, 502, {
        ok: false,
        message: 'The authorized media source could not deliver this file right now.',
      });
      return;
    }

    const contentType = upstream.headers.get('content-type') || payload.mimeType;
    const contentLength = upstream.headers.get('content-length');
    const safeName = sanitizeFilename(payload.filename);

    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'no-store');
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }

    const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
    await pipeline(nodeStream, res);
  } catch (err) {
    if (!res.headersSent) {
      if (err instanceof PayloadTooLargeError) {
        sendJson(res, 413, { ok: false, message: err.message });
        return;
      }
      sendJson(res, 502, {
        ok: false,
        message: 'Download failed while connecting to the authorized media source.',
      });
    }
  }
}

export async function handleThumbnail(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end();
    return;
  }

  try {
    const urlObj = new URL(req.url || '/', 'https://localhost');
    const rawUrl = urlObj.searchParams.get('url');
    if (!rawUrl) {
      res.statusCode = 400;
      res.end();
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
      res.statusCode = 404;
      res.end();
      return;
    }

    const contentType = upstream.headers.get('content-type') ?? '';
    if (!contentType.startsWith('image/')) {
      res.statusCode = 415;
      res.end();
      return;
    }

    const arrayBuf = await upstream.arrayBuffer();
    if (arrayBuf.byteLength > 5 * 1024 * 1024) {
      res.statusCode = 413;
      res.end();
      return;
    }

    setSecurityHeaders(res);
    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.end(Buffer.from(arrayBuf));
  } catch {
    res.statusCode = 404;
    res.end();
  }
}
