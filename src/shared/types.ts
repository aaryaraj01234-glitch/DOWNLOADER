export type PlatformId = 'instagram' | 'youtube' | 'facebook' | 'uploaded';

export interface DownloadOption {
  id: string;
  label: string;
  quality: string;
  format: string;
  sizeBytes: number | null;
  downloadToken: string;
}

export interface ResolvedMedia {
  platform: PlatformId;
  platformName: string;
  canonicalUrl: string;
  title: string | null;
  creator: string | null;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  embedUrl: string | null;
  options: DownloadOption[];
  downloadAvailable: boolean;
  downloadUnavailableReason: string | null;
  sourceNote: string | null;
}

export interface PreviewMedia {
  platform: PlatformId;
  platformName: string;
  canonicalUrl: string;
  title: string | null;
  creator: string | null;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  embedUrl: string | null;
  sourceNote: string | null;
}

export type ResolveErrorCode =
  | 'EMPTY_URL'
  | 'INVALID_URL'
  | 'UNSUPPORTED_PLATFORM'
  | 'UNSUPPORTED_URL_PATH'
  | 'PLATFORM_RESTRICTED'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'PAYLOAD_TOO_LARGE'
  | 'NETWORK_ERROR'
  | 'SERVER_ERROR';

export type ResolveResponse =
  | {
      ok: true;
      data: ResolvedMedia;
    }
  | {
      ok: false;
      code: ResolveErrorCode;
      message: string;
      platform?: PlatformId;
      platformName?: string;
    };

export type PreviewResponse =
  | {
      ok: true;
      data: PreviewMedia;
    }
  | {
      ok: false;
      code: ResolveErrorCode;
      message: string;
      platform?: PlatformId;
      platformName?: string;
    };

export interface PlatformCapability {
  id: Exclude<PlatformId, 'uploaded'>;
  name: string;
  metadataSupported: boolean;
  downloadSupported: boolean;
  statusLabel: string;
  detail: string;
}

export interface HealthResponse {
  status: 'ok';
  platforms: PlatformCapability[];
}
