import { useEffect, useState } from 'react';
import { DownloaderBox } from './components/DownloaderBox.tsx';
import { Footer } from './components/Footer.tsx';
import { InfoModal, type InfoModalType } from './components/InfoModal.tsx';
import { Navbar } from './components/Navbar.tsx';
import { Sections } from './components/Sections.tsx';
import type { HealthResponse, PlatformCapability } from './shared/types.ts';

const DEFAULT_PLATFORMS: PlatformCapability[] = [
  {
    id: 'instagram',
    name: 'Instagram Reels',
    metadataSupported: false,
    downloadSupported: false,
    statusLabel: 'Checking availability',
    detail: 'Public Reels metadata and download availability depend on server integration.',
  },
  {
    id: 'youtube',
    name: 'YouTube Shorts',
    metadataSupported: true,
    downloadSupported: false,
    statusLabel: 'Metadata available',
    detail: 'Public Shorts preview via YouTube oEmbed; direct download requires an authorized source.',
  },
  {
    id: 'facebook',
    name: 'Facebook Reels',
    metadataSupported: false,
    downloadSupported: false,
    statusLabel: 'Checking availability',
    detail: 'Public Reels metadata and download availability depend on server integration.',
  },
];

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    }
    return 'light';
  });

  const [platforms, setPlatforms] = useState<PlatformCapability[]>(DEFAULT_PLATFORMS);
  const [openModal, setOpenModal] = useState<InfoModalType>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('downloader-theme', theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? (res.json() as Promise<HealthResponse>) : null))
      .then((data) => {
        if (active && data?.platforms?.length) {
          setPlatforms(data.platforms);
        }
      })
      .catch(() => {
        // Keep safe defaults if health endpoint is temporarily unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  return (
    <div
      id="top"
      className="min-h-screen flex flex-col bg-[#F5F5F7] text-[#171717] dark:bg-[#0B0B0D] dark:text-[#F5F5F7] transition-colors duration-200"
    >
      <Navbar theme={theme} onToggleTheme={toggleTheme} />

      <main className="flex-1 mx-auto w-full max-w-[1000px] px-4 sm:px-6">
        {/* Hero Section */}
        <section className="pt-16 pb-20 sm:pt-24 sm:pb-28 text-center">
          <p className="text-xs font-medium tracking-[0.14em] uppercase text-[#77777D] dark:text-[#98989F]">
            Video Downloader
          </p>

          <h1
            className="mx-auto mt-3 max-w-2xl font-display font-semibold tracking-tight text-[#171717] dark:text-[#F5F5F7]"
            style={{
              fontSize: 'clamp(2.25rem, 4.8vw, 3.5rem)',
              lineHeight: 1.08,
              textWrap: 'balance',
            }}
          >
            Download videos. Simply.
          </h1>

          <p className="mx-auto mt-4 max-w-lg text-[15px] sm:text-base leading-relaxed text-[#77777D] dark:text-[#98989F]">
            Paste a supported video link and get the available download options in seconds.
          </p>

          <div className="mt-9 sm:mt-10">
            <DownloaderBox />
          </div>
        </section>

        <Sections platforms={platforms} />
      </main>

      <Footer onOpenModal={setOpenModal} />

      <InfoModal openModal={openModal} onClose={() => setOpenModal(null)} />
    </div>
  );
}
