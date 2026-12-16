import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  ExternalLink,
  Film,
  Loader2,
  Play,
  X,
} from 'lucide-react';
import type { DownloadOption, ResolvedMedia } from '../shared/types.ts';
import { formatBytes, formatDuration } from '../utils/urlClient.ts';
import { PlatformIcon } from './PlatformIcons.tsx';

interface VideoPreviewProps {
  media: ResolvedMedia;
}

function isIosBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

export function VideoPreview({ media }: VideoPreviewProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [showEmbed, setShowEmbed] = useState(false);
  const [activeOptionId, setActiveOptionId] = useState<string | null>(null);
  const [completedOptionId, setCompletedOptionId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const handleOptionDownload = async (option: DownloadOption) => {
    setDownloadError(null);
    setActiveOptionId(option.id);
    setCompletedOptionId(null);

    try {
      // On iOS Safari, trigger native attachment download directly so mobile download manager handles the stream reliably.
      if (isIosBrowser()) {
        const directUrl = `/api/download?token=${encodeURIComponent(option.downloadToken)}`;
        window.location.assign(directUrl);
        setCompletedOptionId(option.id);
        return;
      }

      const response = await fetch('/api/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: option.downloadToken }),
      });

      if (!response.ok) {
        const errBody = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(errBody?.message || 'Unable to download this file right now.');
      }

      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition') ?? '';
      const nameMatch = disposition.match(/filename="([^"]+)"/i);
      const fallbackName = `downloader-${media.platform}.${option.format.toLowerCase()}`;
      const filename = nameMatch?.[1] || fallbackName;

      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);

      setCompletedOptionId(option.id);
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Download failed. Please try again.',
      );
    } finally {
      setActiveOptionId(null);
    }
  };

  return (
    <section
      aria-label="Video preview and download options"
      className="animate-soft-enter mt-6 rounded-2xl border border-black/[0.07] dark:border-white/[0.09] bg-white/90 dark:bg-[#141417]/90 backdrop-blur-xl p-4 sm:p-5 shadow-[0_8px_30px_-12px_rgba(0,0,0,0.06)] dark:shadow-[0_14px_40px_-14px_rgba(0,0,0,0.5)] text-left"
    >
      <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 items-start">
        {/* Thumbnail */}
        <div className="relative w-full sm:w-36 aspect-[16/10] sm:aspect-[3/4] shrink-0 overflow-hidden rounded-xl bg-[#F8F8FA] dark:bg-[#1C1C21] border border-black/[0.06] dark:border-white/[0.08]">
          {media.thumbnailUrl && !imgFailed ? (
            <img
              src={media.thumbnailUrl}
              alt={media.title ? `${media.title} thumbnail` : `${media.platformName} video thumbnail`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[#77777D] dark:text-[#98989F] p-3 text-center">
              <Film className="h-6 w-6 opacity-70" strokeWidth={1.6} />
              <span className="text-xs">
                {media.platform === 'uploaded' ? 'Ready to download' : 'Preview unavailable'}
              </span>
            </div>
          )}
        </div>

        {/* Details & Actions */}
        <div className="flex-1 min-w-0 w-full">
          {/* Quiet unboxed metadata row */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#77777D] dark:text-[#98989F]">
            <span className="inline-flex items-center gap-1.5 text-[#171717] dark:text-[#F5F5F7]">
              <PlatformIcon platform={media.platform} className="h-3.5 w-3.5" />
              <span>{media.platformName}</span>
            </span>
            {media.creator && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[200px]">{media.creator}</span>
              </>
            )}
            {media.durationSeconds !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formatDuration(media.durationSeconds)}</span>
              </>
            )}
          </div>

          {media.title && (
            <h2 className="mt-1.5 font-display text-base sm:text-lg font-semibold leading-snug text-[#171717] dark:text-[#F5F5F7] line-clamp-2">
              {media.title}
            </h2>
          )}

          {/* Download options or transparent unavailable notice */}
          {media.downloadAvailable && media.options.length > 0 ? (
            <div className="mt-4 space-y-2">
              <p className="text-xs font-medium text-[#77777D] dark:text-[#98989F]">
                Available download options
              </p>
              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] rounded-xl border border-black/[0.07] dark:border-white/[0.09] bg-[#F8F8FA] dark:bg-[#1C1C21]">
                {media.options.map((option) => {
                  const isDownloading = activeOptionId === option.id;
                  const isDone = completedOptionId === option.id;
                  const sizeText = formatBytes(option.sizeBytes);

                  return (
                    <div
                      key={option.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#171717] dark:text-[#F5F5F7] truncate">
                          {option.quality}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-[#77777D] dark:text-[#98989F] tabular-nums">
                          <span>{option.format}</span>
                          {sizeText && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{sizeText}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleOptionDownload(option)}
                        disabled={isDownloading}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#2878F0] hover:bg-[#1E68DC] dark:hover:bg-[#3B89FF] disabled:opacity-60 px-4 text-xs font-medium text-white transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2878F0] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#1C1C21]"
                      >
                        {isDownloading ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Preparing</span>
                          </>
                        ) : isDone ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>Saved</span>
                          </>
                        ) : (
                          <>
                            <Download className="h-3.5 w-3.5" />
                            <span>Download</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
              {downloadError && (
                <p
                  role="alert"
                  className="mt-2 flex items-center gap-1.5 text-xs text-[#E5484D] dark:text-[#F0585D]"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{downloadError}</span>
                </p>
              )}
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-black/[0.07] dark:border-white/[0.09] bg-[#F8F8FA] dark:bg-[#1C1C21] p-3.5">
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className="h-4 w-4 text-[#77777D] dark:text-[#98989F] shrink-0 mt-0.5"
                  strokeWidth={1.8}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[#171717] dark:text-[#F5F5F7]">
                    Direct download unavailable
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#77777D] dark:text-[#98989F]">
                    {media.downloadUnavailableReason ||
                      "Direct downloading isn't available for this link. You can open the original content."}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {media.canonicalUrl && (
                      <a
                        href={media.canonicalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#141417] px-3 text-xs font-medium text-[#171717] dark:text-[#F5F5F7] hover:bg-[#F5F5F7] dark:hover:bg-[#232329] transition-colors whitespace-nowrap"
                      >
                        <span>Open original content</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {media.embedUrl && (
                      <button
                        type="button"
                        onClick={() => setShowEmbed((prev) => !prev)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-black/[0.08] dark:border-white/[0.12] bg-white dark:bg-[#141417] px-3 text-xs font-medium text-[#171717] dark:text-[#F5F5F7] hover:bg-[#F5F5F7] dark:hover:bg-[#232329] transition-colors whitespace-nowrap"
                      >
                        {showEmbed ? (
                          <>
                            <X className="h-3 w-3" />
                            <span>Hide preview</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3" />
                            <span>Watch preview</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Optional Permitted Embed Player */}
          {showEmbed && media.embedUrl && (
            <div className="mt-3 overflow-hidden rounded-xl border border-black/[0.07] dark:border-white/[0.09] bg-black aspect-[9/16] max-h-[380px] mx-auto sm:mx-0">
              <iframe
                src={media.embedUrl}
                title={media.title || `${media.platformName} embed`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
