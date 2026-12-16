import { Download, Moon, Sun } from 'lucide-react';

interface NavbarProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export function Navbar({ theme, onToggleTheme }: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-black/[0.07] dark:border-white/[0.09] bg-[#F5F5F7]/80 dark:bg-[#0B0B0D]/80 backdrop-blur-xl transition-colors duration-200">
      <div className="mx-auto flex h-14 sm:h-16 max-w-[1000px] items-center justify-between gap-4 px-4 sm:px-6">
        <a
          href="#top"
          className="inline-flex items-center gap-2.5 text-[15px] sm:text-base font-semibold tracking-tight text-[#171717] dark:text-[#F5F5F7] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2878F0] rounded-lg"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white dark:bg-[#141417] border border-black/[0.07] dark:border-white/[0.09] shadow-xs">
            <Download className="h-3.5 w-3.5 text-[#171717] dark:text-[#F5F5F7]" strokeWidth={2} />
          </span>
          <span className="font-display">Downloader</span>
        </a>

        <div className="flex items-center gap-3 sm:gap-6 shrink-0">
          <nav aria-label="Primary" className="flex items-center gap-3.5 sm:gap-6 text-[13px] sm:text-sm font-medium text-[#77777D] dark:text-[#98989F]">
            <a
              href="#how-it-works"
              className="hover:text-[#171717] dark:hover:text-[#F5F5F7] transition-colors duration-150 whitespace-nowrap shrink-0 py-1.5"
            >
              How it works
            </a>
            <a
              href="#supported-platforms"
              className="hover:text-[#171717] dark:hover:text-[#F5F5F7] transition-colors duration-150 whitespace-nowrap shrink-0 py-1.5"
            >
              <span className="sm:hidden">Platforms</span>
              <span className="hidden sm:inline">Supported platforms</span>
            </a>
          </nav>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-black/[0.07] dark:border-white/[0.09] bg-white/75 dark:bg-[#141417]/75 text-[#171717] dark:text-[#F5F5F7] hover:bg-white dark:hover:bg-[#1C1C21] transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2878F0]"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" strokeWidth={1.85} />
            ) : (
              <Moon className="h-4 w-4" strokeWidth={1.85} />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
