import { CheckCircle2, Info } from 'lucide-react';
import type { PlatformCapability } from '../shared/types.ts';
import { PlatformIcon } from './PlatformIcons.tsx';

const HOW_IT_WORKS_STEPS = [
  {
    number: '01',
    title: 'Copy link',
    description: 'Copy the URL of a supported video.',
  },
  {
    number: '02',
    title: 'Paste link',
    description: 'Paste it into Downloader.',
  },
  {
    number: '03',
    title: 'Download',
    description: 'Choose an available format and download.',
  },
];

const FEATURES = [
  {
    title: 'Simple Interface',
    description: 'No complicated settings.',
  },
  {
    title: 'Fast Processing',
    description: 'Efficient URL validation and metadata retrieval.',
  },
  {
    title: 'Quality Options',
    description: 'Choose from genuinely available formats.',
  },
  {
    title: 'Privacy Focused',
    description: 'Do not unnecessarily store submitted URLs or personal information.',
  },
];

interface SectionsProps {
  platforms: PlatformCapability[];
}

export function Sections({ platforms }: SectionsProps) {
  return (
    <div className="space-y-20 sm:space-y-24 pb-20 sm:pb-24">
      {/* How It Works */}
      <section id="how-it-works" className="scroll-mt-24">
        <div className="mb-8">
          <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#171717] dark:text-[#F5F5F7]">
            How it works
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
          {HOW_IT_WORKS_STEPS.map((step) => (
            <div
              key={step.number}
              className="rounded-2xl border border-black/[0.07] dark:border-white/[0.09] bg-white dark:bg-[#141417] p-6"
            >
              <div className="font-display text-xs font-semibold tracking-wide text-[#77777D] dark:text-[#98989F] tabular-nums">
                {step.number} — {step.title}
              </div>
              <p className="mt-3 text-[15px] leading-relaxed text-[#171717] dark:text-[#F5F5F7]">
                {step.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Supported Platforms */}
      <section id="supported-platforms" className="scroll-mt-24">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
          <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#171717] dark:text-[#F5F5F7]">
            Supported platforms
          </h2>
          <p className="text-sm text-[#77777D] dark:text-[#98989F]">
            Public links only, subject to each platform’s availability.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
          {platforms.map((platform) => {
            const isFullyActive = platform.metadataSupported && platform.downloadSupported;
            const isMetadataOnly = platform.metadataSupported && !platform.downloadSupported;

            return (
              <div
                key={platform.id}
                className="rounded-2xl border border-black/[0.07] dark:border-white/[0.09] bg-white dark:bg-[#141417] p-6 flex flex-col justify-between gap-4"
              >
                <div className="flex items-center gap-3">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-black/[0.06] dark:border-white/[0.08] bg-[#F8F8FA] dark:bg-[#1C1C21] text-[#171717] dark:text-[#F5F5F7] shrink-0">
                    <PlatformIcon platform={platform.id} className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-semibold text-[#171717] dark:text-[#F5F5F7] truncate">
                      {platform.name}
                    </h3>
                    <div
                      className={`mt-0.5 inline-flex items-center gap-1.5 text-xs font-medium ${
                        isFullyActive
                          ? 'text-[#20A464] dark:text-[#30B876]'
                          : isMetadataOnly
                            ? 'text-[#2878F0] dark:text-[#3B89FF]'
                            : 'text-[#77777D] dark:text-[#98989F]'
                      }`}
                    >
                      {isFullyActive ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                      ) : (
                        <Info className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                      )}
                      <span>{platform.statusLabel}</span>
                    </div>
                  </div>
                </div>

                <p className="text-[13px] leading-relaxed text-[#77777D] dark:text-[#98989F]">
                  {platform.detail}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Features */}
      <section aria-label="Features" className="border-t border-black/[0.07] dark:border-white/[0.09] pt-16 sm:pt-20">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 sm:gap-10">
          {FEATURES.map((feature) => (
            <div key={feature.title}>
              <h3 className="font-display text-[15px] font-semibold text-[#171717] dark:text-[#F5F5F7]">
                {feature.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#77777D] dark:text-[#98989F]">
                {feature.description}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
