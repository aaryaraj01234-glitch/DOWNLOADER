import type { PlatformId, ResolveErrorCode } from '../src/shared/types.ts';

export type UrlValidationResult =
  | {
      ok: true;
      platform: PlatformId;
      platformName: string;
      canonicalUrl: string;
      mediaId: string;
    }
  | {
      ok: false;
      code: ResolveErrorCode;
      message: string;
      platform?: PlatformId;
      platformName?: string;
    };

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);
const INSTAGRAM_HOSTS = new Set(['instagram.com', 'www.instagram.com', 'm.instagram.com']);
const FACEBOOK_HOSTS = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'web.facebook.com',
  'fb.watch',
]);

export function validateAndDetectUrl(rawInput: unknown): UrlValidationResult {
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

  if (parsed.username || parsed.password || (parsed.port && parsed.port !== '443' && parsed.port !== '80')) {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: 'This URL contains unsupported credentials or port parameters.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host.includes('.') || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: 'Enter a public web address from a supported platform.',
    };
  }

  // YouTube Shorts
  if (YOUTUBE_HOSTS.has(host)) {
    if (host === 'youtu.be') {
      const id = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
      if (id && /^[A-Za-z0-9_-]{6,20}$/.test(id)) {
        return {
          ok: true,
          platform: 'youtube',
          platformName: 'YouTube Shorts',
          canonicalUrl: `https://www.youtube.com/shorts/${id}`,
          mediaId: id,
        };
      }
      return {
        ok: false,
        code: 'UNSUPPORTED_URL_PATH',
        platform: 'youtube',
        platformName: 'YouTube Shorts',
        message: 'This YouTube link could not be matched to a valid Shorts video ID.',
      };
    }

    const shortsMatch = parsed.pathname.match(/^\/shorts\/([A-Za-z0-9_-]{6,20})(?:\/|$)/);
    if (shortsMatch) {
      const id = shortsMatch[1];
      return {
        ok: true,
        platform: 'youtube',
        platformName: 'YouTube Shorts',
        canonicalUrl: `https://www.youtube.com/shorts/${id}`,
        mediaId: id,
      };
    }

    return {
      ok: false,
      code: 'UNSUPPORTED_URL_PATH',
      platform: 'youtube',
      platformName: 'YouTube Shorts',
      message: 'Only YouTube Shorts links (youtube.com/shorts/...) are currently supported.',
    };
  }

  // Instagram Reels
  if (INSTAGRAM_HOSTS.has(host)) {
    const reelMatch = parsed.pathname.match(/^\/(?:reels?|share\/reel)\/([A-Za-z0-9_-]{4,40})(?:\/|$)/);
    if (reelMatch) {
      const code = reelMatch[1];
      return {
        ok: true,
        platform: 'instagram',
        platformName: 'Instagram Reels',
        canonicalUrl: `https://www.instagram.com/reel/${code}/`,
        mediaId: code,
      };
    }

    return {
      ok: false,
      code: 'UNSUPPORTED_URL_PATH',
      platform: 'instagram',
      platformName: 'Instagram Reels',
      message: 'Only public Instagram Reels links (instagram.com/reel/...) are currently supported.',
    };
  }

  // Facebook Reels
  if (FACEBOOK_HOSTS.has(host)) {
    if (host === 'fb.watch') {
      const id = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/')[0];
      if (id && /^[A-Za-z0-9_.-]{4,60}$/.test(id)) {
        return {
          ok: true,
          platform: 'facebook',
          platformName: 'Facebook Reels',
          canonicalUrl: `https://fb.watch/${id}/`,
          mediaId: id,
        };
      }
    }

    const reelMatch = parsed.pathname.match(/^\/(?:reel|share\/r)\/([A-Za-z0-9_.-]{4,60})(?:\/|$)/);
    if (reelMatch) {
      const id = reelMatch[1];
      return {
        ok: true,
        platform: 'facebook',
        platformName: 'Facebook Reels',
        canonicalUrl: `https://www.facebook.com/reel/${id}/`,
        mediaId: id,
      };
    }

    return {
      ok: false,
      code: 'UNSUPPORTED_URL_PATH',
      platform: 'facebook',
      platformName: 'Facebook Reels',
      message: 'Only public Facebook Reels links (facebook.com/reel/... or fb.watch/...) are currently supported.',
    };
  }

  return {
    ok: false,
    code: 'UNSUPPORTED_PLATFORM',
    message:
      'This platform is not supported. Downloader works with public links from Instagram Reels, YouTube Shorts, and Facebook Reels.',
  };
}
