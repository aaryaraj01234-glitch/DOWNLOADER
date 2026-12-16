import type {
  DownloadOption,
  PlatformCapability,
  PlatformId,
  ResolvedMedia,
  ResolveResponse,
} from '../src/shared/types.ts';
import { assertSafePublicUrl, sanitizeFilename, signDownloadToken } from './security.ts';
import { validateAndDetectUrl } from './urlValidator.ts';

const REQUEST_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (compatible; DownloaderMetadataBot/1.0; +https://localhost)',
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

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .trim();
}

function parseIsoDuration(iso: string): number | null {
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return null;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  const total = hours * 3600 + minutes * 60 + seconds;
  return total > 0 ? total : null;
}

function extractMetaContent(html: string, attrName: string, attrValue: string): string | null {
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

function proxyThumbnailUrl(rawUrl: string | null | undefined): string | null {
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
  status?: string;
  title?: string;
  creator?: string;
  author?: string;
  durationSeconds?: number;
  thumbnailUrl?: string;
  thumbnail?: string;
  url?: string;
  filename?: string;
  options?: UpstreamResolverOption[];
  picker?: Array<{ url?: string; thumb?: string; type?: string }>;
}

async function queryConfiguredResolver(
  canonicalUrl: string,
  platform: PlatformId,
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
          downloadUrl: data.url,
          filename: sanitizeFilename(data.filename ?? baseTitle, 'mp4'),
          mimeType: 'video/mp4',
        }),
      });
    } catch {
      // Ignore unsafe upstream download URL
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
    options,
    downloadAvailable: options.length > 0,
    downloadUnavailableReason:
      options.length > 0
        ? null
        : 'No downloadable formats were returned for this video by the configured media source.',
    sourceNote: 'Resolved via configured authorized media endpoint',
  };
}

async function resolveYouTubeShort(
  canonicalUrl: string,
  mediaId: string,
): Promise<ResolveResponse> {
  // 1. Check optional configured authorized resolver first
  try {
    const customResolved = await queryConfiguredResolver(canonicalUrl, 'youtube', 'YouTube Shorts');
    if (customResolved) {
      return { ok: true, data: customResolved };
    }
  } catch {
    // Fall back to official YouTube oEmbed if configured resolver fails or is absent
  }

  // 2. Official public YouTube oEmbed API
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
  const oembedResp = await fetch(oembedUrl, {
    headers: REQUEST_HEADERS,
    signal: AbortSignal.timeout(7000),
  });

  if (oembedResp.status === 404 || oembedResp.status === 400) {
    return {
      ok: false,
      code: 'NOT_FOUND',
      platform: 'youtube',
      platformName: 'YouTube Shorts',
      message: 'This YouTube Short could not be found. Check that the link is public and valid.',
    };
  }

  if (oembedResp.status === 401 || oembedResp.status === 403) {
    return {
      ok: false,
      code: 'PLATFORM_RESTRICTED',
      platform: 'youtube',
      platformName: 'YouTube Shorts',
      message: 'This video cannot be accessed because embedding or public metadata is restricted by the owner.',
    };
  }

  if (!oembedResp.ok) {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      platform: 'youtube',
      platformName: 'YouTube Shorts',
      message: 'Unable to retrieve video metadata from YouTube right now. Please try again.',
    };
  }

  const oembedData = (await oembedResp.json()) as {
    title?: string;
    author_name?: string;
    thumbnail_url?: string;
  };

  // Optional polite check for public duration metadata on the Shorts page
  let durationSeconds: number | null = null;
  try {
    const pageResp = await fetch(`https://www.youtube.com/shorts/${mediaId}`, {
      headers: {
        'User-Agent': REQUEST_HEADERS['User-Agent'],
        Accept: 'text/html',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (pageResp.ok) {
      const html = (await pageResp.text()).slice(0, 350_000);
      const isoDuration = extractMetaContent(html, 'itemprop', 'duration');
      if (isoDuration) {
        durationSeconds = parseIsoDuration(isoDuration);
      }
    }
  } catch {
    // Duration is optional; ignore if unavailable
  }

  const rawThumb =
    oembedData.thumbnail_url ?? `https://i.ytimg.com/vi/${mediaId}/hqdefault.jpg`;

  return {
    ok: true,
    data: {
      platform: 'youtube',
      platformName: 'YouTube Shorts',
      canonicalUrl,
      title: oembedData.title?.trim() || 'YouTube Short',
      creator: oembedData.author_name?.trim() || null,
      durationSeconds,
      thumbnailUrl: proxyThumbnailUrl(rawThumb),
      options: [],
      downloadAvailable: false,
      downloadUnavailableReason:
        'Public metadata was retrieved, but direct video file downloads from YouTube Shorts are restricted without a configured source-authorized media endpoint.',
      sourceNote: 'Metadata retrieved via YouTube oEmbed',
    },
  };
}

async function resolveMetaReel(
  canonicalUrl: string,
  platform: 'instagram' | 'facebook',
  platformName: string,
): Promise<ResolveResponse> {
  // 1. Check optional configured authorized resolver first
  try {
    const customResolved = await queryConfiguredResolver(canonicalUrl, platform, platformName);
    if (customResolved) {
      return { ok: true, data: customResolved };
    }
  } catch {
    // Continue to official Meta oEmbed or public check
  }

  // 2. Check optional official Meta Graph API oEmbed token
  const metaToken = process.env.META_OEMBED_TOKEN?.trim();
  if (metaToken) {
    const endpoint =
      platform === 'instagram'
        ? 'https://graph.facebook.com/v21.0/instagram_oembed'
        : 'https://graph.facebook.com/v21.0/oembed_video';
    const queryUrl = `${endpoint}?url=${encodeURIComponent(canonicalUrl)}&omitscript=true`;

    const metaResp = await fetch(queryUrl, {
      headers: {
        Authorization: `Bearer ${metaToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    });

    if (metaResp.ok) {
      const data = (await metaResp.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      return {
        ok: true,
        data: {
          platform,
          platformName,
          canonicalUrl,
          title: data.title?.trim() || `${platformName} Video`,
          creator: data.author_name?.trim() || null,
          durationSeconds: null,
          thumbnailUrl: proxyThumbnailUrl(data.thumbnail_url ?? null),
          options: [],
          downloadAvailable: false,
          downloadUnavailableReason:
            `Metadata was retrieved via Meta oEmbed, but direct file downloads require an authorized media source due to ${platformName} access controls.`,
          sourceNote: 'Metadata retrieved via Meta oEmbed',
        },
      };
    }
  }

  // 3. Polite unauthenticated public OpenGraph check (never bypasses login walls)
  try {
    const resp = await fetch(canonicalUrl, {
      headers: {
        'User-Agent': REQUEST_HEADERS['User-Agent'],
        Accept: 'text/html',
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(6000),
    });

    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location') ?? '';
      if (location.includes('login') || location.includes('accounts')) {
        return {
          ok: false,
          code: 'PLATFORM_RESTRICTED',
          platform,
          platformName,
          message: `${platformName} requires authentication or an authorized Meta Graph API token to access this Reel's metadata and media.`,
        };
      }
    }

    if (resp.status === 401 || resp.status === 403 || resp.status === 429) {
      return {
        ok: false,
        code: 'PLATFORM_RESTRICTED',
        platform,
        platformName,
        message: `${platformName} currently restricts automated requests for this link without an authorized Meta token or media endpoint.`,
      };
    }

    if (resp.status === 404) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        platform,
        platformName,
        message: `This ${platformName} link could not be found or is no longer public.`,
      };
    }

    if (resp.ok) {
      const html = (await resp.text()).slice(0, 300_000);
      const ogTitle = extractMetaContent(html, 'property', 'og:title');
      const ogImage = extractMetaContent(html, 'property', 'og:image');

      if (ogTitle || ogImage) {
        return {
          ok: true,
          data: {
            platform,
            platformName,
            canonicalUrl,
            title: ogTitle ?? `${platformName} Video`,
            creator: null,
            durationSeconds: null,
            thumbnailUrl: proxyThumbnailUrl(ogImage),
            options: [],
            downloadAvailable: false,
            downloadUnavailableReason:
              `Public preview information was found, but direct video downloads from ${platformName} require an authorized media endpoint due to platform restrictions.`,
            sourceNote: 'Metadata retrieved from public page tags',
          },
        };
      }
    }
  } catch {
    // Fall through to transparent platform restriction message
  }

  return {
    ok: false,
    code: 'PLATFORM_RESTRICTED',
    platform,
    platformName,
    message: `${platformName} restricts automated metadata and video retrieval unless a Meta oEmbed token or authorized media endpoint is configured.`,
  };
}

export async function resolveMediaUrl(rawUrl: unknown): Promise<ResolveResponse> {
  const validation = validateAndDetectUrl(rawUrl);
  if (!validation.ok) {
    return validation;
  }

  const { platform, platformName, canonicalUrl, mediaId } = validation;

  try {
    if (platform === 'youtube') {
      return await resolveYouTubeShort(canonicalUrl, mediaId);
    }
    return await resolveMetaReel(canonicalUrl, platform, platformName);
  } catch {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      platform,
      platformName,
      message: `Unable to reach ${platformName} right now. Please check the link and try again.`,
    };
  }
}

export function getPlatformCapabilities(): PlatformCapability[] {
  const hasMediaResolver = Boolean(process.env.MEDIA_RESOLVER_API_URL?.trim());
  const hasMetaOembed = Boolean(process.env.META_OEMBED_TOKEN?.trim());

  return [
    {
      id: 'instagram',
      name: 'Instagram Reels',
      metadataSupported: hasMediaResolver || hasMetaOembed,
      downloadSupported: hasMediaResolver,
      statusLabel: hasMediaResolver
        ? 'Supported'
        : hasMetaOembed
          ? 'Metadata available'
          : 'Restricted by platform',
      detail: hasMediaResolver
        ? 'Public Reels metadata and authorized downloads are active.'
        : hasMetaOembed
          ? 'Public Reels metadata via Meta oEmbed; direct download requires an authorized source.'
          : 'Requires Meta Graph API token or authorized media endpoint.',
    },
    {
      id: 'youtube',
      name: 'YouTube Shorts',
      metadataSupported: true,
      downloadSupported: hasMediaResolver,
      statusLabel: hasMediaResolver ? 'Supported' : 'Metadata available',
      detail: hasMediaResolver
        ? 'Public Shorts metadata and authorized downloads are active.'
        : 'Public Shorts preview via YouTube oEmbed; direct download requires an authorized source.',
    },
    {
      id: 'facebook',
      name: 'Facebook Reels',
      metadataSupported: hasMediaResolver || hasMetaOembed,
      downloadSupported: hasMediaResolver,
      statusLabel: hasMediaResolver
        ? 'Supported'
        : hasMetaOembed
          ? 'Metadata available'
          : 'Restricted by platform',
      detail: hasMediaResolver
        ? 'Public Reels metadata and authorized downloads are active.'
        : hasMetaOembed
          ? 'Public Reels metadata via Meta oEmbed; direct download requires an authorized source.'
          : 'Requires Meta Graph API token or authorized media endpoint.',
    },
  ];
}
