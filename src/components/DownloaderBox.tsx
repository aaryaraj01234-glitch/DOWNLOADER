import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Clipboard,
  Download,
  Loader2,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import type { ResolvedMedia, ResolveResponse } from '../shared/types.ts';
import { detectClientPlatform } from '../utils/urlClient.ts';
import { FacebookIcon, InstagramIcon, YouTubeIcon } from './PlatformIcons.tsx';
import { VideoPreview } from './VideoPreview.tsx';

type InterfaceState =
  | { status: 'idle' }
  | { status: 'loading'; label?: string }
  | { status: 'success'; data: ResolvedMedia }
  | {
      status: 'error';
      kind: 'empty' | 'invalid' | 'unsupported' | 'restricted' | 'not_found' | 'network';
      message: string;
    };

export function DownloaderBox() {
  const [url, setUrl] = useState('');
  const [state, setState] = useState<InterfaceState>({ status: 'idle' });
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const detectedPlatform = detectClientPlatform(url);
  const isLoading = state.status === 'loading';

  const resolveUrl = async (targetUrl: string) => {
    const trimmed = targetUrl.trim();
    if (!trimmed) {
      setState({
        status: 'error',
        kind: 'empty',
        message: 'Paste a public Instagram Reels, YouTube Shorts, or Facebook Reels link to continue.',
      });
      inputRef.current?.focus();
      return;
    }

    setState({ status: 'loading', label: 'Checking link...' });

    try {
      const response = await fetch('/api/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });

      const body = (await response.json().catch(() => null)) as ResolveResponse | null;
      if (!body) {
        setState({
          status: 'error',
          kind: 'network',
          message: 'Received an unexpected response from the server. Please try again.',
        });
        return;
      }

      if (body.ok) {
        setState({ status: 'success', data: body.data });
        return;
      }

      const kindMap: Record<
        string,
        'empty' | 'invalid' | 'unsupported' | 'restricted' | 'not_found' | 'network'
      > = {
        EMPTY_URL: 'empty',
        INVALID_URL: 'invalid',
        UNSUPPORTED_PLATFORM: 'unsupported',
        UNSUPPORTED_URL_PATH: 'unsupported',
        PLATFORM_RESTRICTED: 'restricted',
        NOT_FOUND: 'not_found',
        RATE_LIMITED: 'network',
        PAYLOAD_TOO_LARGE: 'invalid',
        NETWORK_ERROR: 'network',
        SERVER_ERROR: 'network',
      };

      setState({
        status: 'error',
        kind: kindMap[body.code] ?? 'network',
        message: body.message,
      });
    } catch {
      setState({
        status: 'error',
        kind: 'network',
        message: 'Unable to connect to the server. Check your connection and try again.',
      });
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void resolveUrl(url);
  };

  const handleOwnedFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPasteFeedback(null);
    setState({ status: 'loading', label: 'Preparing file...' });

    try {
      const response = await fetch('/api/upload', {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-Filename': encodeURIComponent(file.name),
        },
        body: file,
      });

      const body = (await response.json().catch(() => null)) as ResolveResponse | null;
      if (!body) {
        setState({
          status: 'error',
          kind: 'network',
          message: 'Unable to process the uploaded file right now.',
        });
        return;
      }

      if (body.ok) {
        setState({ status: 'success', data: body.data });
        return;
      }

      setState({
        status: 'error',
        kind: 'invalid',
        message: body.message,
      });
    } catch {
      setState({
        status: 'error',
        kind: 'network',
        message: 'Unable to upload this file. Check your connection and try again.',
      });
    }
  };

  const handlePaste = async () => {
    setPasteFeedback(null);
    if (!navigator.clipboard?.readText) {
      setPasteFeedback('Clipboard access is unavailable. Press Ctrl+V or Cmd+V to paste.');
      inputRef.current?.focus();
      return;
    }

    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setPasteFeedback('Clipboard is empty.');
        inputRef.current?.focus();
        return;
      }
      setUrl(text.trim());
      if (state.status !== 'idle') {
        setState({ status: 'idle' });
      }
      inputRef.current?.focus();
    } catch {
      setPasteFeedback('Clipboard permission was denied. Paste your link directly into the box.');
      inputRef.current?.focus();
    }
  };

  const handleClear = () => {
    setUrl('');
    setPasteFeedback(null);
    setState({ status: 'idle' });
    inputRef.current?.focus();
  };

  return (
    <div className="mx-auto w-full max-w-[680px]">
      <form onSubmit={handleSubmit} noValidate>
        {/* Main Glass Input Container */}
        <div className="rounded-2xl border border-black/[0.07] dark:border-white/[0.09] bg-white/80 dark:bg-[#141417]/80 backdrop-blur-xl p-2 sm:p-2.5 shadow-[0_12px_40px_-14px_rgba(0,0,0,0.08)] dark:shadow-[0_20px_50px_-16px_rgba(0,0,0,0.65)] transition-all duration-200 focus-within:border-[#2878F0]/60 dark:focus-within:border-[#3B89FF]/60 focus-within:ring-4 focus-within:ring-[#2878F0]/10 dark:focus-within:ring-[#3B89FF]/15">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <label htmlFor="video-url-input" className="sr-only">
              Video URL
            </label>
            <input
              ref={inputRef}
              id="video-url-input"
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setPasteFeedback(null);
                if (state.status === 'error') {
                  setState({ status: 'idle' });
                }
              }}
              placeholder="Paste your Instagram, YouTube Shorts or Facebook link here..."
              className="h-11 sm:h-12 flex-1 min-w-0 bg-transparent px-3 text-sm sm:text-[15px] text-[#171717] dark:text-[#F5F5F7] placeholder:text-[#77777D]/80 dark:placeholder:text-[#98989F]/70 focus:outline-none"
            />

            {url.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                aria-label="Clear link"
                title="Clear"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#77777D] dark:text-[#98989F] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-[#171717] dark:hover:text-[#F5F5F7] transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2878F0]"
              >
                <X className="h-4 w-4" strokeWidth={1.85} />
              </button>
            )}

            <button
              type="button"
              onClick={handlePaste}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-black/[0.07] dark:border-white/[0.09] bg-[#F8F8FA] dark:bg-[#1C1C21] px-3.5 text-xs sm:text-[13px] font-medium text-[#171717] dark:text-[#F5F5F7] hover:bg-[#EFEFF4] dark:hover:bg-[#25252C] transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2878F0]"
            >
              <Clipboard className="h-3.5 w-3.5 text-[#77777D] dark:text-[#98989F]" strokeWidth={1.85} />
              <span>Paste</span>
            </button>
          </div>
        </div>

        {pasteFeedback && (
          <p className="mt-2 text-xs text-[#77777D] dark:text-[#98989F]" role="status">
            {pasteFeedback}
          </p>
        )}

        {/* Prominent Download Button */}
        <div className="mt-4 flex justify-center">
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex h-12 w-full sm:w-auto sm:min-w-[200px] items-center justify-center gap-2 rounded-xl bg-[#2878F0] hover:bg-[#1E68DC] dark:hover:bg-[#3B89FF] disabled:opacity-70 px-8 text-[15px] font-medium text-white shadow-[0_6px_20px_-6px_rgba(40,120,240,0.45)] transition-all duration-150 active:scale-[0.99] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2878F0] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0B0B0D]"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                <span>{state.label || 'Checking link...'}</span>
              </>
            ) : (
              <>
                <Download className="h-4 w-4" strokeWidth={2} />
                <span>Download</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Clean unboxed Platform Indicators + optional user-owned file upload */}
      <div
        aria-label="Supported platforms"
        className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium text-[#77777D] dark:text-[#98989F]"
      >
        <span
          className={`inline-flex items-center gap-1.5 transition-colors duration-150 ${
            detectedPlatform === 'instagram' ? 'text-[#171717] dark:text-[#F5F5F7]' : ''
          }`}
        >
          <InstagramIcon className="h-3.5 w-3.5" />
          <span>Instagram</span>
        </span>

        <span aria-hidden="true" className="text-black/15 dark:text-white/15">
          ·
        </span>

        <span
          className={`inline-flex items-center gap-1.5 transition-colors duration-150 ${
            detectedPlatform === 'youtube' ? 'text-[#171717] dark:text-[#F5F5F7]' : ''
          }`}
        >
          <YouTubeIcon className="h-3.5 w-3.5" />
          <span>YouTube</span>
        </span>

        <span aria-hidden="true" className="text-black/15 dark:text-white/15">
          ·
        </span>

        <span
          className={`inline-flex items-center gap-1.5 transition-colors duration-150 ${
            detectedPlatform === 'facebook' ? 'text-[#171717] dark:text-[#F5F5F7]' : ''
          }`}
        >
          <FacebookIcon className="h-3.5 w-3.5" />
          <span>Facebook</span>
        </span>

        <span aria-hidden="true" className="text-black/15 dark:text-white/15">
          ·
        </span>

        <input
          ref={fileInputRef}
          type="file"
          accept=".mp4,.m4v,.mov,.webm,.m4a,.mp3,video/mp4,video/quicktime,video/webm,audio/mp4,audio/mpeg"
          onChange={handleOwnedFileSelect}
          className="hidden"
          aria-label="Upload owned media file"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 hover:text-[#171717] dark:hover:text-[#F5F5F7] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2878F0] rounded"
        >
          <Upload className="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Upload owned file</span>
        </button>
      </div>

      {/* Loading Skeleton State */}
      {state.status === 'loading' && (
        <div
          aria-live="polite"
          aria-label="Loading video preview"
          className="animate-soft-enter mt-6 rounded-2xl border border-black/[0.07] dark:border-white/[0.09] bg-white/80 dark:bg-[#141417]/80 backdrop-blur-xl p-4 sm:p-5"
        >
          <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 items-start">
            <div className="w-full sm:w-36 aspect-[16/10] sm:aspect-[3/4] rounded-xl bg-black/[0.05] dark:bg-white/[0.06] animate-pulse shrink-0" />
            <div className="flex-1 w-full space-y-3 pt-1">
              <div className="h-3.5 w-32 rounded bg-black/[0.05] dark:bg-white/[0.06] animate-pulse" />
              <div className="h-5 w-3/4 rounded bg-black/[0.06] dark:bg-white/[0.08] animate-pulse" />
              <div className="h-12 w-full rounded-xl bg-black/[0.04] dark:bg-white/[0.05] animate-pulse mt-4" />
            </div>
          </div>
        </div>
      )}

      {/* Error / Unsupported / Empty / Network Error States */}
      {state.status === 'error' && (
        <div
          role="alert"
          className="animate-soft-enter mt-6 rounded-2xl border border-black/[0.07] dark:border-white/[0.09] bg-white/90 dark:bg-[#141417]/90 backdrop-blur-xl p-4 sm:p-5 text-left"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="h-5 w-5 text-[#E5484D] dark:text-[#F0585D] shrink-0 mt-0.5"
              strokeWidth={1.85}
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#171717] dark:text-[#F5F5F7]">
                {state.kind === 'empty'
                  ? 'No link entered'
                  : state.kind === 'invalid'
                    ? 'Invalid link'
                    : state.kind === 'unsupported'
                      ? 'Unsupported link'
                      : state.kind === 'restricted'
                        ? 'Access restricted by platform'
                        : state.kind === 'not_found'
                          ? 'Video not found'
                          : 'Connection error'}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-[#77777D] dark:text-[#98989F]">
                {state.message}
              </p>
              {state.kind === 'network' && url.trim() && (
                <button
                  type="button"
                  onClick={() => void resolveUrl(url)}
                  className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg border border-black/[0.08] dark:border-white/[0.12] bg-[#F8F8FA] dark:bg-[#1C1C21] px-3 text-xs font-medium text-[#171717] dark:text-[#F5F5F7] hover:bg-[#EFEFF4] dark:hover:bg-[#26262E] transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Try again</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Successful Metadata Preview */}
      {state.status === 'success' && <VideoPreview media={state.data} />}
    </div>
  );
}
