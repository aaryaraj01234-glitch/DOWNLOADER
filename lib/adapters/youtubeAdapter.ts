import type { PlatformCapability } from '../../src/shared/types.ts';
import {
  extractMetaContent,
  parseIsoDuration,
  proxyThumbnailUrl,
  REQUEST_HEADERS,
} from './shared.ts';
import type { AdapterPreviewResult, AdapterValidationResult, PlatformAdapter } from './types.ts';

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);

export class YouTubeAdapter implements PlatformAdapter {
  readonly platform = 'youtube' as const;
  readonly platformName = 'YouTube Shorts';

  matchesHost(host: string): boolean {
    return YOUTUBE_HOSTS.has(host.toLowerCase());
  }

  validatePath(parsed: URL): AdapterValidationResult {
    const host = parsed.hostname.toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
      if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)) {
        return {
          ok: true,
          canonicalUrl: `https://www.youtube.com/shorts/${id}`,
          mediaId: id,
        };
      }
      return {
        ok: false,
        code: 'UNSUPPORTED_URL_PATH',
        message: 'This YouTube link could not be matched to a valid Shorts video ID.',
      };
    }

    const shortsMatch = parsed.pathname.match(/^\/shorts\/([A-Za-z0-9_-]{6,20})(?:\/|$)/);
    if (shortsMatch) {
      const id = shortsMatch[1];
      return {
        ok: true,
        canonicalUrl: `https://www.youtube.com/shorts/${id}`,
        mediaId: id,
      };
    }

    return {
      ok: false,
      code: 'UNSUPPORTED_URL_PATH',
      message: 'Only YouTube Shorts links (youtube.com/shorts/...) are currently supported.',
    };
  }

  async fetchPreview(canonicalUrl: string, mediaId: string): Promise<AdapterPreviewResult> {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
    const oembedResp = await fetch(oembedUrl, {
      headers: REQUEST_HEADERS,
      signal: AbortSignal.timeout(7000),
    });

    if (oembedResp.status === 404 || oembedResp.status === 400) {
      return {
        ok: false,
        code: 'NOT_FOUND',
        platform: this.platform,
        platformName: this.platformName,
        message: 'This YouTube Short could not be found. Check that the link is public and valid.',
      };
    }

    if (oembedResp.status === 401 || oembedResp.status === 403) {
      return {
        ok: false,
        code: 'PLATFORM_RESTRICTED',
        platform: this.platform,
        platformName: this.platformName,
        message: 'This video is private or embedding is restricted by the owner.',
      };
    }

    if (!oembedResp.ok) {
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        platform: this.platform,
        platformName: this.platformName,
        message: 'Unable to retrieve video metadata from YouTube right now. Please try again.',
      };
    }

    const oembedData = (await oembedResp.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };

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
      // Duration is optional
    }

    const rawThumb =
      oembedData.thumbnail_url ?? `https://i.ytimg.com/vi/${mediaId}/hqdefault.jpg`;

    return {
      ok: true,
      data: {
        platform: this.platform,
        platformName: this.platformName,
        canonicalUrl,
        title: oembedData.title?.trim() || 'YouTube Short',
        creator: oembedData.author_name?.trim() || null,
        durationSeconds,
        thumbnailUrl: proxyThumbnailUrl(rawThumb),
        embedUrl: `https://www.youtube-nocookie.com/embed/${mediaId}?rel=0`,
        sourceNote: 'Metadata retrieved via YouTube oEmbed',
      },
    };
  }

  getCapability(): PlatformCapability {
    const hasMediaResolver = Boolean(process.env.MEDIA_RESOLVER_API_URL?.trim());
    return {
      id: this.platform,
      name: this.platformName,
      metadataSupported: true,
      downloadSupported: hasMediaResolver,
      statusLabel: hasMediaResolver ? 'Supported' : 'Metadata & preview',
      detail: hasMediaResolver
        ? 'Public Shorts metadata, embed preview, and authorized downloads are active.'
        : 'Public Shorts preview via YouTube oEmbed; direct download requires an authorized source.',
    };
  }
}
