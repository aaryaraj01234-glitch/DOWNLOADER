import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { ResolvedMedia } from '../src/shared/types.ts';
import { PayloadTooLargeError, sanitizeFilename, signDownloadToken } from './security.ts';

export const UPLOAD_DIR = path.resolve(os.tmpdir(), 'downloader-uploads');
export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024; // 12 MB cap
const UPLOAD_TTL_MS = 15 * 60 * 1000;

interface StoredUploadMeta {
  id: string;
  filePath: string;
  originalName: string;
  mimeType: string;
  format: string;
  sizeBytes: number;
  createdAt: number;
}

const uploadRegistry = new Map<string, StoredUploadMeta>();

const ALLOWED_EXTENSIONS = new Map<string, { format: string; mimeType: string }>([
  ['.mp4', { format: 'MP4', mimeType: 'video/mp4' }],
  ['.m4v', { format: 'MP4', mimeType: 'video/mp4' }],
  ['.mov', { format: 'MOV', mimeType: 'video/quicktime' }],
  ['.webm', { format: 'WEBM', mimeType: 'video/webm' }],
  ['.m4a', { format: 'M4A', mimeType: 'audio/mp4' }],
  ['.mp3', { format: 'MP3', mimeType: 'audio/mpeg' }],
]);

function matchesMediaSignature(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false;
  if (ext === '.mp4' || ext === '.m4v' || ext === '.mov' || ext === '.m4a') {
    // ISO Base Media File Format: "ftyp" at offset 4
    return buf.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  if (ext === '.webm') {
    // EBML header: 1A 45 DF A3
    return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
  if (ext === '.mp3') {
    // ID3 tag or MPEG frame sync
    const isId3 = buf.subarray(0, 3).toString('ascii') === 'ID3';
    const isSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
    return isId3 || isSync;
  }
  return false;
}

async function cleanupExpiredUploads(): Promise<void> {
  const now = Date.now();
  for (const [id, item] of uploadRegistry.entries()) {
    if (now - item.createdAt > UPLOAD_TTL_MS) {
      uploadRegistry.delete(id);
      await fs.unlink(item.filePath).catch(() => {});
    }
  }
}

export async function readBinaryUploadWithLimit(
  req: IncomingMessage,
  maxBytes = MAX_UPLOAD_BYTES,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new PayloadTooLargeError(
        `Uploaded file exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`,
      );
    }
    chunks.push(buf);
  }

  return Buffer.concat(chunks);
}

export async function storeAuthorizedUserUpload(params: {
  buffer: Buffer;
  rawFilename: string;
}): Promise<ResolvedMedia> {
  await cleanupExpiredUploads();

  if (params.buffer.length === 0) {
    throw new Error('Uploaded file is empty.');
  }

  const baseName = path.basename(params.rawFilename || 'media.mp4');
  const ext = path.extname(baseName).toLowerCase();
  const typeInfo = ALLOWED_EXTENSIONS.get(ext);
  if (!typeInfo) {
    throw new Error('Unsupported file type. Upload MP4, MOV, WEBM, M4A, or MP3 files.');
  }

  if (!matchesMediaSignature(params.buffer, ext)) {
    throw new Error('File contents do not match a valid supported video or audio container.');
  }

  await fs.mkdir(UPLOAD_DIR, { recursive: true });

  const uploadId = crypto.randomBytes(16).toString('hex');
  const safeStoredName = `${uploadId}${ext}`;
  const resolvedPath = path.resolve(UPLOAD_DIR, safeStoredName);

  if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep)) {
    throw new Error('Invalid upload storage path.');
  }

  await fs.writeFile(resolvedPath, params.buffer);

  const cleanTitle = sanitizeFilename(path.basename(baseName, ext), ext.slice(1)).replace(
    new RegExp(`\\.${ext.slice(1)}$`, 'i'),
    '',
  );
  const downloadFilename = sanitizeFilename(cleanTitle, ext.slice(1));

  uploadRegistry.set(uploadId, {
    id: uploadId,
    filePath: resolvedPath,
    originalName: downloadFilename,
    mimeType: typeInfo.mimeType,
    format: typeInfo.format,
    sizeBytes: params.buffer.length,
    createdAt: Date.now(),
  });

  const token = signDownloadToken({
    kind: 'upload',
    uploadId,
    filename: downloadFilename,
    mimeType: typeInfo.mimeType,
  });

  return {
    platform: 'uploaded',
    platformName: 'Owned Media File',
    canonicalUrl: '',
    title: cleanTitle || downloadFilename,
    creator: 'Uploaded by you',
    durationSeconds: null,
    thumbnailUrl: null,
    embedUrl: null,
    options: [
      {
        id: 'uploaded-original',
        label: `Original ${typeInfo.format}`,
        quality: 'Original',
        format: typeInfo.format,
        sizeBytes: params.buffer.length,
        downloadToken: token,
      },
    ],
    downloadAvailable: true,
    downloadUnavailableReason: null,
    sourceNote: 'Authorized user-owned media file',
  };
}

export async function getUploadedFileForDownload(
  uploadId: string,
): Promise<{ filePath: string; mimeType: string; filename: string } | null> {
  if (!/^[a-f0-9]{32}$/.test(uploadId)) {
    return null;
  }

  const meta = uploadRegistry.get(uploadId);
  if (!meta) return null;

  const resolvedPath = path.resolve(meta.filePath);
  if (!resolvedPath.startsWith(UPLOAD_DIR + path.sep)) {
    return null;
  }

  try {
    await fs.access(resolvedPath);
    return {
      filePath: resolvedPath,
      mimeType: meta.mimeType,
      filename: meta.originalName,
    };
  } catch {
    uploadRegistry.delete(uploadId);
    return null;
  }
}
