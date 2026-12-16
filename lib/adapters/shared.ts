import type { DownloadOption, PlatformId, ResolvedMedia } from '../../src/shared/types.ts';
import { assertSafePublicUrl, sanitizeFilename, signDownloadToken } from '../security.ts';

export const REQUEST_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (compatible; DownloaderMetadataBot/1.0; +https://vercel.com)',
  Accept: 'application/json, text/html;q=0.9',
};

export const ALLOWED_THUMBNAIL_HOSTS = [
  'i.ytimg.com',
  'i9.ytimg.com',
  'img.youtube.com',
  'yt3.ggpht.com',
  '*.cdninstagram.com',
  '*.fbcdn.net',
];

export const UNSUPPORTED_DOWNLOAD_MESSAGE =
  "Direct downloading isn't available for this link. You can open the original content.";

export function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .trim();
}

export function parseIsoDuration(iso: string): number | null {
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return null;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  const total = hours * 3600 + minutes * 60 + seconds;
  return total > 0 ? total : null;
}

export function extractMetaContent(html: string, attrName: string, attrValue: string): string | null {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern1 = new RegExp(
    `<meta[^>]*\\b${attrName}=["']${escaped}["'][^>]*\\bcontent=["']([^"']*)["'][^>]*>`,
    'i',
  );
  const pattern2 = new RegExp(
    `<meta[^>]*\\bcontent=["']([^"']*)["'][^>]*\\b${attrName}=["']${escaped}["'][^>]*>`,
    'i',
  );
  const match = html.match(pattern1) ?? html.match(pattern2);
  if (!match || !match[1]) return null;
  return decodeHtmlEntities(match[1]);
}

export function proxyThumbnailUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    const isAllowed = ALLOWED_THUMBNAIL_HOSTS.some((pattern) => {
      if (pattern.startsWith('*.')) {
        const suffix = pattern.slice(1);
        return host.endsWith(suffix) && host.length > suffix.length;
      }
      return host === pattern;
    });
    if (isAllowed) {
      return `/api/thumbnail?url=${encodeURIComponent(parsed.toString())}`;
    }
    return null;
  } catch {
    return null;
  }
}

interface UpstreamResolverOption {
  id?: string;
  label?: string;
  quality?: string;
  format?: string;
  mimeType?: string;
  sizeBytes?: number;
  url?: string;
}

interface UpstreamResolverResponse {
  title?: string;
  creator?: string;
  author?: string;
  durationSeconds?: number;
  thumbnailUrl?: string;
  thumbnail?: string;
  url?: string;
  filename?: string;
  options?: UpstreamResolverOption[];
}

export async function queryOptionalConfiguredResolver(
  canonicalUrl: string,
  platform: Exclude<PlatformId, 'uploaded'>,
  platformName: string,
): Promise<ResolvedMedia | null> {
  const resolverUrl = process.env.MEDIA_RESOLVER_API_URL?.trim();
  if (!resolverUrl) return null;

  await assertSafePublicUrl(resolverUrl, { requireHttps: true });

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const apiKey = process.env.MEDIA_RESOLVER_API_KEY?.trim();
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const response = await fetch(resolverUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({ url: canonicalUrl, platform }),
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as UpstreamResolverResponse;
  const options: DownloadOption[] = [];
  const baseTitle = data.title ?? `${platformName} Video`;

  if (Array.isArray(data.options)) {
    for (let i = 0; i < data.options.length; i += 1) {
      const item = data.options[i];
      if (!item?.url) continue;
      try {
        await assertSafePublicUrl(item.url, { requireHttps: true });
      } catch {
        continue;
      }
      const format = (item.format ?? 'MP4').toUpperCase();
      const quality = item.quality ?? 'Original';
      const ext = format.toLowerCase();
      options.push({
        id: item.id ?? `opt-${i + 1}`,
        label: item.label ?? `${quality} · ${format}`,
        quality,
        format,
        sizeBytes: typeof item.sizeBytes === 'number' ? item.sizeBytes : null,
        downloadToken: signDownloadToken({
          kind: 'remote',
          downloadUrl: item.url,
          filename: sanitizeFilename(`${baseTitle} ${quality}`, ext),
          mimeType: item.mimeType ?? (ext === 'm4a' || ext === 'mp3' ? 'audio/mpeg' : 'video/mp4'),
        }),
      });
    }
  } else if (typeof data.url === 'string') {
    try {
      await assertSafePublicUrl(data.url, { requireHttps: true });
      options.push({
        id: 'primary',
        label: 'Original Quality',
        quality: 'Original',
        format: 'MP4',
        sizeBytes: null,
        downloadToken: signDownloadToken({
          kind: 'remote',
          downloadUrl: data.url,
          filename: sanitizeFilename(data.filename ?? baseTitle, 'mp4'),
          mimeType: 'video/mp4',
        }),
      });
    } catch {
      // Ignore unsafe URL
    }
  }

  return {
    platform,
    platformName,
    canonicalUrl,
    title: data.title ?? null,
    creator: data.creator ?? data.author ?? null,
    durationSeconds: typeof data.durationSeconds === 'number' ? data.durationSeconds : null,
    thumbnailUrl: proxyThumbnailUrl(data.thumbnailUrl ?? data.thumbnail ?? null),
    embedUrl: null,
    options,
    downloadAvailable: options.length > 0,
    downloadUnavailableReason: options.length > 0 ? null : UNSUPPORTED_DOWNLOAD_MESSAGE,
    sourceNote: 'Resolved via configured authorized media endpoint',
  };
}
