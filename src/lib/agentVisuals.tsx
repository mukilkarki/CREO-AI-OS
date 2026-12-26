import React from 'react';
import {
  Bot,
  Compass,
  Search,
  PenTool,
  CalendarClock,
  Code2,
  BarChart3,
  Sparkles,
  Layers,
} from 'lucide-react';
import type { AgentDTO } from '../shared/types.ts';

interface VisualStyle {
  bg: string;
  fg: string;
  border: string;
  Icon: React.FC<{ className?: string }>;
}

const SLUG_VISUALS: Record<string, VisualStyle> = {
  'creo-core': {
    bg: 'bg-[#4ADE80]',
    fg: 'text-[#0A1710]',
    border: 'border-[#5BE49B]/50',
    Icon: Sparkles,
  },
  'atlas-strategy': {
    bg: 'bg-[#F5E1CE]',
    fg: 'text-[#3D2512]',
    border: 'border-[#F5E1CE]/40',
    Icon: Compass,
  },
  'nova-research': {
    bg: 'bg-[#D7EBFB]',
    fg: 'text-[#123047]',
    border: 'border-[#D7EBFB]/40',
    Icon: Search,
  },
  'kora-comms': {
    bg: 'bg-[#F8DADF]',
    fg: 'text-[#4A1722]',
    border: 'border-[#F8DADF]/40',
    Icon: PenTool,
  },
  'chrono-schedule': {
    bg: 'bg-[#EFE9C8]',
    fg: 'text-[#3B330D]',
    border: 'border-[#EFE9C8]/40',
    Icon: CalendarClock,
  },
  'chrono-calendar': {
    bg: 'bg-[#EFE9C8]',
    fg: 'text-[#3B330D]',
    border: 'border-[#EFE9C8]/40',
    Icon: CalendarClock,
  },
  'forge-builder': {
    bg: 'bg-[#D1F2DC]',
    fg: 'text-[#0D3820]',
    border: 'border-[#D1F2DC]/40',
    Icon: Code2,
  },
  'pulse-finance': {
    bg: 'bg-[#E3DCFA]',
    fg: 'text-[#281C4A]',
    border: 'border-[#E3DCFA]/40',
    Icon: BarChart3,
  },
};

const CATEGORY_VISUALS: Record<string, VisualStyle> = {
  orchestration: SLUG_VISUALS['creo-core'],
  strategy: SLUG_VISUALS['atlas-strategy'],
  research: SLUG_VISUALS['nova-research'],
  communications: SLUG_VISUALS['kora-comms'],
  writing: SLUG_VISUALS['kora-comms'],
  scheduling: SLUG_VISUALS['chrono-schedule'],
  productivity: SLUG_VISUALS['chrono-schedule'],
  engineering: SLUG_VISUALS['forge-builder'],
  analysis: SLUG_VISUALS['pulse-finance'],
  operations: {
    bg: 'bg-[#D9EFE4]',
    fg: 'text-[#103826]',
    border: 'border-[#D9EFE4]/40',
    Icon: Layers,
  },
};

const SLUG_SPRITES: Record<string, string> = {
  'creo-core': '/assets/agents/creo-core.png',
  'atlas-strategy': '/assets/agents/atlas-strategy.png',
  'nova-research': '/assets/agents/nova-research.png',
  'kora-comms': '/assets/agents/kora-comms.png',
  'chrono-schedule': '/assets/agents/chrono-schedule.png',
  'chrono-calendar': '/assets/agents/chrono-schedule.png',
  'forge-builder': '/assets/agents/forge-builder.png',
  'pulse-finance': '/assets/agents/pulse-finance.png',
  'sage-scholar': '/assets/agents/sage-scholar.png',
  'lex-knowledge': '/assets/agents/lex-knowledge.png',
  'hub-models': '/assets/agents/hub-models.png',
  'skye-weather': '/assets/agents/skye-weather.png',
  'flow-architect': '/assets/agents/flow-architect.png',
  'vault-storage': '/assets/agents/vault-storage.png',
  'meet-scribe': '/assets/agents/meet-scribe.png',
  'pixel-design': '/assets/agents/pixel-design.png',
  'echo-growth': '/assets/agents/echo-growth.png',
  'shield-security': '/assets/agents/shield-security.png',
};

const CATEGORY_SPRITES: Record<string, string> = {
  orchestration: '/assets/agents/creo-core.png',
  strategy: '/assets/agents/atlas-strategy.png',
  research: '/assets/agents/nova-research.png',
  communications: '/assets/agents/comms-agent.png',
  writing: '/assets/agents/docs-agent.png',
  scheduling: '/assets/agents/chrono-schedule.png',
  productivity: '/assets/agents/meet-scribe.png',
  engineering: '/assets/agents/forge-builder.png',
  analysis: '/assets/agents/pulse-finance.png',
  design: '/assets/agents/pixel-design.png',
  operations: '/assets/agents/system-agent.png',
};

export function getAgentSpriteUrl(
  agent?: Pick<AgentDTO, 'slug' | 'category' | 'name'> | null,
  mood: 'default' | 'thinking' | 'coding' | 'alert' = 'default'
): string {
  if (mood === 'thinking') return '/assets/agents/mood-thinking.png';
  if (mood === 'coding') return '/assets/agents/mood-coding.png';
  if (mood === 'alert') return '/assets/agents/mood-alert.png';

  if (!agent) return '/assets/agents/creo-core.png';
  if (SLUG_SPRITES[agent.slug]) return SLUG_SPRITES[agent.slug];

  const hay = `${agent.slug} ${agent.name ?? ''}`.toLowerCase();
  if (/github|repo|git/.test(hay)) return '/assets/agents/github-agent.png';
  if (/doc|writer|note/.test(hay)) return '/assets/agents/docs-agent.png';
  if (/file|folder|drive|dropbox/.test(hay)) return '/assets/agents/file-agent.png';
  if (/mail|email|gmail/.test(hay)) return '/assets/agents/kora-comms.png';
  if (/sheet|excel|data|sql/.test(hay)) return '/assets/agents/pulse-finance.png';
  if (/notion|wiki|knowledge/.test(hay)) return '/assets/agents/lex-knowledge.png';
  if (/security|shield|audit|privacy/.test(hay)) return '/assets/agents/shield-security.png';
  if (/auto|flow|n8n|crew|langchain|dify/.test(hay)) return '/assets/agents/flow-architect.png';
  if (/video|media|youtube|design/.test(hay)) return '/assets/agents/pixel-design.png';
  if (/social|growth|marketing|brand/.test(hay)) return '/assets/agents/echo-growth.png';
  if (/telegram|discord|chat|comm/.test(hay)) return '/assets/agents/comms-agent.png';
  if (/system|infra|monitor|sentry|vercel/.test(hay)) return '/assets/agents/system-agent.png';
  if (/code|dev|build|engineer/.test(hay)) return '/assets/agents/mood-coding.png';

  return CATEGORY_SPRITES[(agent.category || '').toLowerCase()] ?? '/assets/agents/creo-core.png';
}

export function getAgentVisual(agent?: Pick<AgentDTO, 'slug' | 'category'> | null): VisualStyle {
  if (!agent) {
    return SLUG_VISUALS['creo-core'];
  }
  return (
    SLUG_VISUALS[agent.slug] ??
    CATEGORY_VISUALS[agent.category.toLowerCase()] ?? {
      bg: 'bg-[#D9EFE4]',
      fg: 'text-[#103826]',
      border: 'border-[#D9EFE4]/40',
      Icon: Bot,
    }
  );
}

export const AgentAvatar: React.FC<{
  agent?: Pick<AgentDTO, 'slug' | 'category' | 'name'> | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  mood?: 'default' | 'thinking' | 'coding' | 'alert';
  active?: boolean;
  className?: string;
}> = ({ agent, size = 'md', mood = 'default', active = false, className = '' }) => {
  const src = getAgentSpriteUrl(agent, mood);
  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9'
      : size === 'lg'
      ? 'w-14 h-14'
      : size === 'xl'
      ? 'w-20 h-20'
      : 'w-10 h-10';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center select-none ${sizeClass} ${className}`}
      aria-hidden="true"
    >
      <img
        src={src}
        alt={agent?.name || 'AI Agent'}
        draggable={false}
        className={`h-full w-full object-contain transition-transform duration-200 ${
          active
            ? 'scale-110 drop-shadow-[0_0_12px_rgba(34,211,238,0.65)]'
            : 'drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]'
        }`}
      />
    </span>
  );
};
