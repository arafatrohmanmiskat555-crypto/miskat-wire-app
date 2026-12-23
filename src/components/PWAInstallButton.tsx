import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const isDevStudioPreview = hostname.startsWith('ais-dev-');
  const sharedUrl = isDevStudioPreview
    ? origin.replace('https://ais-dev-', 'https://ais-pre-')
    : origin;

  const buttonClasses = `inline-flex items-center justify-center gap-2 rounded-xl mw-neon-btn hover:brightness-110 active:scale-[0.98] text-white font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 border border-white/20 ${
    compact ? 'px-3 py-2 text-xs min-h-[38px]' : 'px-4 py-2 text-xs sm:text-sm min-h-[42px]'
  } ${className}`;

  async function handleAction() {
    if (isInstallable) {
      const ok = await install();
      if (!ok) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  }

  function handleCopyUrl() {
    if (!sharedUrl) return;
    navigator.clipboard?.writeText(sharedUrl).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={handleAction}
        title="Install Mishkat Wire Chat App"
        className={buttonClasses}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{compact ? 'Install App' : 'Install App'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Install Mishkat Wire Chat
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm text-slate-700 dark:text-slate-300">
              {isDevStudioPreview && (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-1.5 leading-relaxed">
                  <p className="font-semibold">
                    AI Studio Editor Preview (ais-dev) blocks direct app installation (403).
                  </p>
                  <p>
                    ফোনে সরাসরি ইনস্টল করতে প্রথমে AI Studio-এর উপরে <strong>Share / Deploy</strong> বাটনে ক্লিক করে অ্যাপটি শেয়ার করুন, তারপর <strong>Shared URL</strong>-টি Chrome-এ খুলুন।
                  </p>
                </div>
              )}

              {isIOS ? (
                <div className="space-y-2">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    iPhone / iPad (Safari):
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5 text-xs leading-relaxed">
                    <li>Open the Shared App URL in Safari.</li>
                    <li>
                      Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                    </li>
                    <li>
                      Tap <strong>Add to Home Screen</strong> -&gt; <strong>Add</strong>.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Android &amp; Desktop (Chrome / Edge):
                  </p>
                  <ol className="list-decimal list-inside space-y-1.5 text-xs leading-relaxed">
                    <li>Open your Shared App URL directly in Chrome (not inside AI Studio editor).</li>
                    <li>
                      Tap <strong>Install App</strong> (or Chrome menu <strong>⋮</strong> -&gt;{' '}
                      <strong>Add to Home screen / Install app</strong>).
                    </li>
                  </ol>
                </div>
              )}

              <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono-tabular text-slate-600 dark:text-slate-400 break-all">
                {sharedUrl}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                {!isDevStudioPreview && sharedUrl && (
                  <a
                    href={sharedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center justify-center gap-2"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Open in Browser</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Shared URL Copied' : 'Copy Shared App URL'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Reconnecting when network returns</span>
    </div>
  );
};
