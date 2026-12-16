import { FileVideo } from 'lucide-react';
import type { PlatformId } from '../shared/types.ts';

interface IconProps {
  className?: string;
}

export function InstagramIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
      <circle cx="12" cy="12" r="4.25" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function YouTubeIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2.5" y="4.5" width="19" height="15" rx="4.5" />
      <path d="M10.25 9.25 15.25 12l-5 2.75V9.25Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function FacebookIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="M14.75 8.5h-1.5a1.75 1.75 0 0 0-1.75 1.75V21" />
      <path d="M9.75 13.25h4.5" />
    </svg>
  );
}

export function PlatformIcon({
  platform,
  className = 'w-4 h-4',
}: {
  platform: PlatformId;
  className?: string;
}) {
  if (platform === 'instagram') return <InstagramIcon className={className} />;
  if (platform === 'youtube') return <YouTubeIcon className={className} />;
  if (platform === 'facebook') return <FacebookIcon className={className} />;
  return <FileVideo className={className} strokeWidth={1.75} aria-hidden="true" />;
}
