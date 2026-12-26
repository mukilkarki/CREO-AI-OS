import React from 'react';
import { ExternalLink, Globe, Smartphone } from 'lucide-react';
import { isSafeLaunchUrl, type LaunchTarget } from '../shared/appLauncher.ts';

interface LaunchTargetCardProps {
  target: LaunchTarget;
  compact?: boolean;
  tone?: 'emerald' | 'purple';
}

export const LaunchTargetCard: React.FC<LaunchTargetCardProps> = ({
  target,
  compact = false,
  tone = 'emerald',
}) => {
  if (!isSafeLaunchUrl(target.url)) return null;

  const isPurple = tone === 'purple';
  const Icon = target.kind === 'app' ? Smartphone : Globe;

  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-2xl border ${
        compact ? 'px-3 py-2 text-xs' : 'px-4 py-3 text-sm'
      } ${
        isPurple
          ? 'border-pink-400/35 bg-purple-950/50 text-purple-50'
          : 'border-[#4ADE80]/35 bg-[#15241C] text-[#EBF5EF]'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`flex shrink-0 items-center justify-center rounded-xl ${
            compact ? 'h-7 w-7' : 'h-9 w-9'
          } ${
            isPurple
              ? 'bg-pink-500/20 text-pink-200'
              : 'bg-[#4ADE80]/15 text-[#5BE49B]'
          }`}
        >
          <Icon className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        </span>
        <div className="min-w-0 text-left">
          <div className="font-semibold truncate">{target.name}</div>
          <div
            className={`text-[11px] truncate ${
              isPurple ? 'text-purple-200/70' : 'text-[#8FA097]'
            }`}
          >
            {target.hostname}
          </div>
        </div>
      </div>

      <a
        href={target.url}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-semibold whitespace-nowrap transition-colors ${
          compact ? 'px-3 py-1.5 text-[11px]' : 'px-3.5 py-1.5 text-xs'
        } ${
          isPurple
            ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white hover:opacity-90'
            : 'bg-[#D7F2DE] text-[#0C1A12] hover:bg-[#C3E9CE]'
        }`}
      >
        <span>Open</span>
        <ExternalLink className="w-3 h-3" />
      </a>
    </div>
  );
};
