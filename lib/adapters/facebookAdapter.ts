import type { PlatformCapability } from '../../src/shared/types.ts';
import { extractMetaContent, proxyThumbnailUrl, REQUEST_HEADERS } from './shared.ts';
import type { AdapterPreviewResult, AdapterValidationResult, PlatformAdapter } from './types.ts';

const FACEBOOK_HOSTS = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'web.facebook.com',
  'fb.watch',
]);

export class FacebookAdapter implements PlatformAdapter {
  readonly platform = 'facebook' as const;
  readonly platformName = 'Facebook Reels';

  matchesHost(host: string): boolean {
    return FACEBOOK_HOSTS.has(host.toLowerCase());
  }

  validatePath(parsed: URL): AdapterValidationResult {
    const host = parsed.hostname.toLowerCase();

    if (host === 'fb.watch') {
      const id = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
      if (id && /^[A-Za-z0-9_.-]{4,60}$/.test(id)) {
        return {
          ok: true,
          canonicalUrl: `https://fb.watch/${id}/`,
          mediaId: id,
        };
      }
      return {
        ok: false,
        code: 'UNSUPPORTED_URL_PATH',
        message: 'This fb.watch link could not be matched to a valid Reel.',
      };
    }

    const reelMatch = parsed.pathname.match(/^\/(?:reel|share\/r)\/([A-Za-z0-9_.-]{4,60})(?:\/|$)/);
    if (reelMatch) {
      const id = reelMatch[1];
      return {
        ok: true,
        canonicalUrl: `https://www.facebook.com/reel/${id}/`,
        mediaId: id,
      };
    }

    return {
      ok: false,
      code: 'UNSUPPORTED_URL_PATH',
      message: 'Only public Facebook Reels links (facebook.com/reel/... or fb.watch/...) are currently supported.',
    };
  }

  async fetchPreview(canonicalUrl: string): Promise<AdapterPreviewResult> {
    // 1. Official Meta Graph API oEmbed when META_OEMBED_TOKEN is provided
    const metaToken = process.env.META_OEMBED_TOKEN?.trim();
    if (metaToken) {
      const queryUrl = `https://graph.facebook.com/v21.0/oembed_video?url=${encodeURIComponent(canonicalUrl)}&omitscript=true`;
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
            platform: this.platform,
            platformName: this.platformName,
            canonicalUrl,
            title: data.title?.trim() || 'Facebook Reel',
            creator: data.author_name?.trim() || null,
            durationSeconds: null,
            thumbnailUrl: proxyThumbnailUrl(data.thumbnail_url ?? null),
            embedUrl: null,
            sourceNote: 'Metadata retrieved via Meta oEmbed',
          },
        };
      }

      if (metaResp.status === 404) {
        return {
          ok: false,
          code: 'NOT_FOUND',
          platform: this.platform,
          platformName: this.platformName,
          message: 'This Facebook Reel could not be found or is private.',
        };
      }
    }

    // 2. Tokenless Facebook video oEmbed where supported
    try {
      const oembedUrl = `https://www.facebook.com/plugins/video/oembed.json/?url=${encodeURIComponent(canonicalUrl)}`;
      const resp = await fetch(oembedUrl, {
        headers: REQUEST_HEADERS,
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
      });
      if (resp.ok) {
        const contentType = resp.headers.get('content-type') ?? '';
        if (contentType.includes('application/json')) {
          const data = (await resp.json()) as {
            title?: string;
            author_name?: string;
            thumbnail_url?: string;
          };
          if (data.title || data.author_name || data.thumbnail_url) {
            return {
              ok: true,
              data: {
                platform: this.platform,
                platformName: this.platformName,
                canonicalUrl,
                title: data.title?.trim() || 'Facebook Reel',
                creator: data.author_name?.trim() || null,
                durationSeconds: null,
                thumbnailUrl: proxyThumbnailUrl(data.thumbnail_url ?? null),
                embedUrl: null,
                sourceNote: 'Metadata retrieved via Facebook oEmbed',
              },
            };
          }
        }
      }
    } catch {
      // Fall back to public OpenGraph check
    }

    // 3. Polite unauthenticated public OpenGraph tag check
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
        if (location.includes('login')) {
          return {
            ok: false,
            code: 'PLATFORM_RESTRICTED',
            platform: this.platform,
            platformName: this.platformName,
            message:
              'This Facebook Reel is private or requires authentication to view metadata.',
          };
        }
      }

      if (resp.status === 404) {
        return {
          ok: false,
          code: 'NOT_FOUND',
          platform: this.platform,
          platformName: this.platformName,
          message: 'This Facebook Reel could not be found or is no longer public.',
        };
      }

      if (resp.status === 401 || resp.status === 403 || resp.status === 429) {
        return {
          ok: false,
          code: 'PLATFORM_RESTRICTED',
          platform: this.platform,
          platformName: this.platformName,
          message:
            'Facebook currently restricts unauthenticated metadata requests for this link. You can open the original link directly.',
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
              platform: this.platform,
              platformName: this.platformName,
              canonicalUrl,
              title: ogTitle ?? 'Facebook Reel',
              creator: null,
              durationSeconds: null,
              thumbnailUrl: proxyThumbnailUrl(ogImage),
              embedUrl: null,
              sourceNote: 'Metadata retrieved from public page tags',
            },
          };
        }
      }
    } catch {
      // Fall through
    }

    return {
      ok: false,
      code: 'PLATFORM_RESTRICTED',
      platform: this.platform,
      platformName: this.platformName,
      message:
        'Facebook restricts unauthenticated access to this Reel. Configure META_OEMBED_TOKEN or open the original content directly.',
    };
  }

  getCapability(): PlatformCapability {
    const hasMediaResolver = Boolean(process.env.MEDIA_RESOLVER_API_URL?.trim());
    const hasMetaOembed = Boolean(process.env.META_OEMBED_TOKEN?.trim());
    return {
      id: this.platform,
      name: this.platformName,
      metadataSupported: hasMediaResolver || hasMetaOembed,
      downloadSupported: hasMediaResolver,
      statusLabel: hasMediaResolver
        ? 'Supported'
        : hasMetaOembed
          ? 'Metadata available'
          : 'Public oEmbed',
      detail: hasMediaResolver
        ? 'Public Reels metadata and authorized downloads are active.'
        : hasMetaOembed
          ? 'Public Reels metadata via Meta oEmbed; direct download requires an authorized source.'
          : 'Attempts tokenless public oEmbed; private or restricted Reels require Meta authorization.',
    };
  }
}
