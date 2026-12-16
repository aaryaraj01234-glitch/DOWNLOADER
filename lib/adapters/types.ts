import type {
  PlatformCapability,
  PlatformId,
  PreviewMedia,
  ResolveErrorCode,
} from '../../src/shared/types.ts';

export type AdapterValidationResult =
  | {
      ok: true;
      canonicalUrl: string;
      mediaId: string;
    }
  | {
      ok: false;
      code: ResolveErrorCode;
      message: string;
    };

export type AdapterPreviewResult =
  | {
      ok: true;
      data: PreviewMedia;
    }
  | {
      ok: false;
      code: ResolveErrorCode;
      message: string;
      platform: Exclude<PlatformId, 'uploaded'>;
      platformName: string;
    };

export interface PlatformAdapter {
  readonly platform: Exclude<PlatformId, 'uploaded'>;
  readonly platformName: string;
  matchesHost(host: string): boolean;
  validatePath(parsed: URL): AdapterValidationResult;
  fetchPreview(canonicalUrl: string, mediaId: string): Promise<AdapterPreviewResult>;
  getCapability(): PlatformCapability;
}
