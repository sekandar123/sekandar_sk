import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSModal, setShowIOSModal] = useState(false);

  if (isInstalled || (!canInstall && !isIOS)) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (isIOS && !canInstall) {
            setShowIOSModal(true);
          } else {
            void promptInstall();
          }
        }}
        aria-label="Install MYRA app"
        title="Install MYRA on desktop or mobile"
        className={
          variant === 'sidebar'
            ? 'group flex min-h-[42px] w-full shrink-0 items-center gap-2.5 rounded-xl border border-purple-400/35 bg-purple-500/15 px-3 text-left text-xs font-medium text-purple-100 transition-all duration-150 hover:border-purple-400/55 hover:bg-purple-500/25 active:scale-[0.98] whitespace-nowrap'
            : 'flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-purple-400/45 bg-purple-500/20 px-2.5 text-[11px] font-semibold text-purple-100 transition-colors hover:bg-purple-500/30 whitespace-nowrap'
        }
      >
        <Download className="h-4 w-4 shrink-0 text-purple-300" />
        <span className={variant === 'sidebar' ? 'truncate' : 'hidden sm:inline'}>
          Install App
        </span>
      </button>

      {showIOSModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setShowIOSModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install MYRA on iOS"
            className="w-full max-w-sm rounded-2xl border border-purple-400/35 bg-[#090818] p-5 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                Install MYRA on iPhone / iPad
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                aria-label="Close install instructions"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              Add MYRA to your Home Screen for fullscreen voice, camera, and
              touch access:
            </p>
            <ol className="mt-3 space-y-2 rounded-xl border border-white/10 bg-[#050711] p-3 text-xs text-slate-200">
              <li className="flex items-center gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-purple-500/25 text-[11px] font-bold text-purple-200">
                  1
                </span>
                <span className="inline-flex items-center gap-1">
                  Tap the <Share className="h-3.5 w-3.5 text-cyan-300" />{' '}
                  <strong>Share</strong> button in Safari
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-purple-500/25 text-[11px] font-bold text-purple-200">
                  2
                </span>
                <span>
                  Scroll and tap <strong>Add to Home Screen</strong>
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-purple-500/25 text-[11px] font-bold text-purple-200">
                  3
                </span>
                <span>
                  Tap <strong>Add</strong> to launch MYRA as an app
                </span>
              </li>
            </ol>
          </div>
        </div>
      )}
    </>
  );
}
