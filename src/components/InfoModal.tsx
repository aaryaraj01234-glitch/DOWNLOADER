import { useEffect } from 'react';
import { X } from 'lucide-react';

export type InfoModalType = 'privacy' | 'terms' | 'contact' | null;

interface InfoModalProps {
  openModal: InfoModalType;
  onClose: () => void;
}

const MODAL_CONTENT: Record<
  Exclude<InfoModalType, null>,
  { title: string; paragraphs: string[] }
> = {
  privacy: {
    title: 'Privacy Policy',
    paragraphs: [
      'Downloader processes the public video link you submit solely for the duration of your request to validate the URL, identify the platform, and retrieve permitted metadata or download options.',
      'Submitted URLs are not written to a user history database, and no accounts, tracking profiles, or behavioral cookies are used. Theme preference is stored locally in your browser.',
    ],
  },
  terms: {
    title: 'Terms of Use',
    paragraphs: [
      'Downloader is a utility intended strictly for publicly accessible links from supported platforms where permitted by the source.',
      'You are solely responsible for ensuring you own the content or have explicit permission from the copyright holder before downloading or redistributing any media.',
      'Downloader does not bypass digital rights management (DRM), authentication walls, private account restrictions, or platform access controls.',
    ],
  },
  contact: {
    title: 'Contact',
    paragraphs: [
      'For questions regarding permitted integrations, copyright inquiries, or technical feedback, contact the site administrator responsible for this deployment.',
      'Platform operators and rights holders requesting changes to supported endpoints can reach out directly through your organization’s standard administrative channel.',
    ],
  },
};

export function InfoModal({ openModal, onClose }: InfoModalProps) {
  useEffect(() => {
    if (!openModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [openModal, onClose]);

  if (!openModal) return null;

  const content = MODAL_CONTENT[openModal];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="info-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 dark:bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-soft-enter w-full max-w-md rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#141417] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4">
          <h2
            id="info-modal-title"
            className="font-display text-lg font-semibold text-[#171717] dark:text-[#F5F5F7]"
          >
            {content.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#77777D] dark:text-[#98989F] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] hover:text-[#171717] dark:hover:text-[#F5F5F7] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#77777D] dark:text-[#98989F]">
          {content.paragraphs.map((text, idx) => (
            <p key={idx}>{text}</p>
          ))}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center justify-center rounded-xl bg-[#F8F8FA] dark:bg-[#1C1C21] border border-black/[0.07] dark:border-white/[0.09] px-4 text-sm font-medium text-[#171717] dark:text-[#F5F5F7] hover:bg-[#EFEFF4] dark:hover:bg-[#25252D] transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
