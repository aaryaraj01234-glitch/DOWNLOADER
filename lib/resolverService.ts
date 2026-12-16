import type {
  PlatformCapability,
  PreviewResponse,
  ResolveResponse,
} from '../src/shared/types.ts';
import { FacebookAdapter } from './adapters/facebookAdapter.ts';
import { InstagramAdapter } from './adapters/instagramAdapter.ts';
import {
  queryOptionalConfiguredResolver,
  UNSUPPORTED_DOWNLOAD_MESSAGE,
} from './adapters/shared.ts';
import type { PlatformAdapter } from './adapters/types.ts';
import { YouTubeAdapter } from './adapters/youtubeAdapter.ts';
import {
  assertSafePublicUrl,
  matchesHostAllowlist,
  sanitizeFilename,
  signDownloadToken,
} from './security.ts';

const ADAPTERS: PlatformAdapter[] = [
  new InstagramAdapter(),
  new YouTubeAdapter(),
  new FacebookAdapter(),
];

export type ParsedAdapterInput =
  | {
      ok: true;
      adapter: PlatformAdapter;
      canonicalUrl: string;
      mediaId: string;
    }
  | {
      ok: true;
      kind: 'authorized_direct';
      canonicalUrl: string;
    }
  | {
      ok: false;
      code:
        | 'EMPTY_URL'
        | 'INVALID_URL'
        | 'UNSUPPORTED_PLATFORM'
        | 'UNSUPPORTED_URL_PATH';
      message: string;
      platform?: 'instagram' | 'youtube' | 'facebook';
      platformName?: string;
    };

function getAuthorizedDirectHosts(): string[] {
  const raw = process.env.AUTHORIZED_MEDIA_HOSTS?.trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function validateAndMatchAdapter(rawInput: unknown): ParsedAdapterInput {
  if (typeof rawInput !== 'string') {
    return {
      ok: false,
      code: 'EMPTY_URL',
      message: 'Paste a public Instagram Reels, YouTube Shorts, or Facebook Reels link to continue.',
    };
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      code: 'EMPTY_URL',
      message: 'Paste a public Instagram Reels, YouTube Shorts, or Facebook Reels link to continue.',
    };
  }

  if (trimmed.length > 2048 || /\s/.test(trimmed)) {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: 'Enter a valid web address without spaces.',
    };
  }

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    if (candidate.includes('.') && !candidate.includes(':')) {
      candidate = `https://${candidate}`;
    } else {
      return {
        ok: false,
        code: 'INVALID_URL',
        message: 'Enter a valid web address starting with https://',
      };
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: 'Enter a valid web address starting with https://',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: 'Only standard http:// or https:// links are supported.',
    };
  }

  if (
    parsed.username ||
    parsed.password ||
    (parsed.port && parsed.port !== '443' && parsed.port !== '80')
  ) {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: 'This URL contains unsupported credentials or port parameters.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host.includes('.') ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: 'Enter a public web address from a supported platform.',
    };
  }

  for (const adapter of ADAPTERS) {
    if (adapter.matchesHost(host)) {
      const pathCheck = adapter.validatePath(parsed);
      if (!pathCheck.ok) {
        return {
          ok: false,
          code:
            pathCheck.code === 'UNSUPPORTED_URL_PATH'
              ? 'UNSUPPORTED_URL_PATH'
              : 'INVALID_URL',
          message: pathCheck.message,
          platform: adapter.platform,
          platformName: adapter.platformName,
        };
      }
      return {
        ok: true,
        adapter,
        canonicalUrl: pathCheck.canonicalUrl,
        mediaId: pathCheck.mediaId,
      };
    }
  }

  // Optional explicitly permitted direct-download media host allowlist
  const directHosts = getAuthorizedDirectHosts();
  if (directHosts.length > 0 && parsed.protocol === 'https:' && matchesHostAllowlist(host, directHosts)) {
    return {
      ok: true,
      kind: 'authorized_direct',
      canonicalUrl: parsed.toString(),
    };
  }

  return {
    ok: false,
    code: 'UNSUPPORTED_PLATFORM',
    message:
      'This platform is not supported. Downloader works with public links from Instagram Reels, YouTube Shorts, and Facebook Reels.',
  };
}

export async function previewMediaUrl(rawUrl: unknown): Promise<PreviewResponse> {
  const matched = validateAndMatchAdapter(rawUrl);
  if (!matched.ok) {
    return matched;
  }

  if ('kind' in matched) {
    return {
      ok: true,
      data: {
        platform: 'uploaded',
        platformName: 'Authorized Direct Link',
        canonicalUrl: matched.canonicalUrl,
        title: decodeURIComponent(new URL(matched.canonicalUrl).pathname.split('/').pop() || 'Media File'),
        creator: new URL(matched.canonicalUrl).hostname,
        durationSeconds: null,
        thumbnailUrl: null,
        embedUrl: null,
        sourceNote: 'Authorized direct media URL',
      },
    };
  }

  try {
    return await matched.adapter.fetchPreview(matched.canonicalUrl, matched.mediaId);
  } catch {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      platform: matched.adapter.platform,
      platformName: matched.adapter.platformName,
      message: `Unable to reach ${matched.adapter.platformName} right now. Please check the link and try again.`,
    };
  }
}

export async function resolveMediaUrl(rawUrl: unknown): Promise<ResolveResponse> {
  const matched = validateAndMatchAdapter(rawUrl);
  if (!matched.ok) {
    return matched;
  }

  // Handle explicitly allowlisted authorized direct-download URLs
  if ('kind' in matched) {
    try {
      const safeUrl = await assertSafePublicUrl(matched.canonicalUrl, {
        requireHttps: true,
        allowedHosts: getAuthorizedDirectHosts(),
      });
      const head = await fetch(safeUrl.toString(), {
        method: 'HEAD',
        signal: AbortSignal.timeout(6000),
      });
      const contentType = head.headers.get('content-type') || 'video/mp4';
      const contentLength = Number(head.headers.get('content-length') || '0');
      const isMedia = contentType.startsWith('video/') || contentType.startsWith('audio/');
      if (!head.ok || !isMedia) {
        return {
          ok: false,
          code: 'NOT_FOUND',
          message: 'No downloadable media file was found at this authorized URL.',
        };
      }
      const ext = contentType.includes('webm')
        ? 'webm'
        : contentType.includes('quicktime')
          ? 'mov'
          : contentType.includes('audio')
            ? 'm4a'
            : 'mp4';
      const rawName = decodeURIComponent(safeUrl.pathname.split('/').pop() || `media.${ext}`);
      const filename = sanitizeFilename(rawName, ext);

      return {
        ok: true,
        data: {
          platform: 'uploaded',
          platformName: 'Authorized Direct Link',
          canonicalUrl: safeUrl.toString(),
          title: filename,
          creator: safeUrl.hostname,
          durationSeconds: null,
          thumbnailUrl: null,
          embedUrl: null,
          options: [
            {
              id: 'direct-original',
              label: `Original ${ext.toUpperCase()}`,
              quality: 'Original',
              format: ext.toUpperCase(),
              sizeBytes: contentLength > 0 ? contentLength : null,
              downloadToken: signDownloadToken({
                kind: 'remote',
                downloadUrl: safeUrl.toString(),
                filename,
                mimeType: contentType,
              }),
            },
          ],
          downloadAvailable: true,
          downloadUnavailableReason: null,
          sourceNote: 'Authorized direct-download URL',
        },
      };
    } catch {
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        message: 'Unable to verify this authorized media URL right now.',
      };
    }
  }

  const { adapter, canonicalUrl, mediaId } = matched;

  // 1. Optional configured authorized resolver service
  try {
    const resolved = await queryOptionalConfiguredResolver(
      canonicalUrl,
      adapter.platform,
      adapter.platformName,
    );
    if (resolved) {
      if (adapter.platform === 'youtube') {
        resolved.embedUrl = `https://www.youtube-nocookie.com/embed/${mediaId}?rel=0`;
      }
      return { ok: true, data: resolved };
    }
  } catch {
    // Fall back to adapter metadata lookup
  }

  // 2. Permitted platform adapter metadata + preview lookup
  try {
    const preview = await adapter.fetchPreview(canonicalUrl, mediaId);
    if (!preview.ok) {
      return preview;
    }

    return {
      ok: true,
      data: {
        ...preview.data,
        options: [],
        downloadAvailable: false,
        downloadUnavailableReason: UNSUPPORTED_DOWNLOAD_MESSAGE,
      },
    };
  } catch {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      platform: adapter.platform,
      platformName: adapter.platformName,
      message: `Unable to reach ${adapter.platformName} right now. Please check the link and try again.`,
    };
  }
}

export function getPlatformCapabilities(): PlatformCapability[] {
  return ADAPTERS.map((adapter) => adapter.getCapability());
}
