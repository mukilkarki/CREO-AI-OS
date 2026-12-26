import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, Share, PlusSquare, X, Check } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWA.ts';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { canPrompt, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  if (isInstalled || justInstalled) {
    if (compact) return null;
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#4ADE80]/30 bg-[#14241B] px-3 py-1.5 text-xs font-medium text-[#5BE49B]">
        <Check className="w-3.5 h-3.5" />
        Installed on device
      </span>
    );
  }

  const handleClick = async () => {
    if (canPrompt) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') setJustInstalled(true);
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 rounded-full border border-[#2C3A32] bg-[#141B17] px-2.5 py-1 text-[11px] font-medium text-[#D7F2DE] hover:border-[#4ADE80]/50'
            : 'inline-flex items-center gap-2 rounded-full bg-[#4ADE80] px-4 py-2 text-xs font-semibold text-[#08150D] hover:bg-[#62EA94] transition-colors'
        }
      >
        <Download className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
        <span>{compact ? 'Install' : 'Install Mobile App'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-[#25312B] bg-[#121815] p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#21382B] text-[#5BE49B]">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#EBF2EE]">
                    Install CREO AI OS
                  </h3>
                  <p className="text-[11px] text-[#8FA097]">
                    Add to Home Screen for full-screen offline access
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="p-1 text-[#8FA097] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-[#CFE0D6]">
                <li className="flex items-center gap-2.5">
                  <Share className="w-4 h-4 text-[#5BE49B] shrink-0" />
                  <span>Tap the Safari <strong>Share</strong> button at the bottom.</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <PlusSquare className="w-4 h-4 text-[#5BE49B] shrink-0" />
                  <span>Scroll down and select <strong>Add to Home Screen</strong>.</span>
                </li>
                <li className="text-[#8FA097] pl-6">
                  Tap <strong>Add</strong> — CREO launches full-screen like a native app.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2 text-xs text-[#CFE0D6] list-decimal list-inside">
                <li>Open Chrome / Brave / Edge menu (three dots, top-right).</li>
                <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li>Launch from your app drawer for full-screen offline use.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full rounded-full bg-[#D7F2DE] py-2 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC<{
  onOpenOfflineTools?: () => void;
}> = ({ onOpenOfflineTools }) => {
  return (
    <div
      role="status"
      className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/35 bg-[#1F1A10] px-3.5 py-2 text-xs text-amber-100"
    >
      <div className="flex items-center gap-2 min-w-0">
        <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
        <span className="truncate sm:whitespace-normal">
          Offline mode — no mobile data. Use your cached workspace & local Termux AI model.
        </span>
      </div>
      {onOpenOfflineTools && (
        <button
          type="button"
          onClick={onOpenOfflineTools}
          className="rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-semibold text-amber-100 hover:bg-amber-500/25 shrink-0"
        >
          Open Offline AI & Phone Control
        </button>
      )}
    </div>
  );
};
