import type { InfoModalType } from './InfoModal.tsx';

interface FooterProps {
  onOpenModal: (type: Exclude<InfoModalType, null>) => void;
}

export function Footer({ onOpenModal }: FooterProps) {
  return (
    <footer className="border-t border-black/[0.07] dark:border-white/[0.09] py-10 sm:py-12">
      <div className="mx-auto max-w-[1000px] px-4 sm:px-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
          <div className="font-display text-sm font-semibold text-[#171717] dark:text-[#F5F5F7]">
            Downloader
          </div>

          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-[#77777D] dark:text-[#98989F]">
            <a
              href="#top"
              className="hover:text-[#171717] dark:hover:text-[#F5F5F7] transition-colors whitespace-nowrap"
            >
              Home
            </a>
            <a
              href="#how-it-works"
              className="hover:text-[#171717] dark:hover:text-[#F5F5F7] transition-colors whitespace-nowrap"
            >
              How it works
            </a>
            <button
              type="button"
              onClick={() => onOpenModal('privacy')}
              className="hover:text-[#171717] dark:hover:text-[#F5F5F7] transition-colors whitespace-nowrap"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => onOpenModal('terms')}
              className="hover:text-[#171717] dark:hover:text-[#F5F5F7] transition-colors whitespace-nowrap"
            >
              Terms of Use
            </button>
            <button
              type="button"
              onClick={() => onOpenModal('contact')}
              className="hover:text-[#171717] dark:hover:text-[#F5F5F7] transition-colors whitespace-nowrap"
            >
              Contact
            </button>
          </nav>
        </div>

        <div className="mt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#77777D] dark:text-[#98989F]">
          <p>© {new Date().getFullYear()} Downloader. All rights reserved.</p>
          <p>Only download content you own or have permission to download.</p>
        </div>
      </div>
    </footer>
  );
}
