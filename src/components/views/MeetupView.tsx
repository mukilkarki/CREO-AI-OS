import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  PhoneCall,
  PhoneOff,
  Hand,
  Send,
  Sparkles,
  FilePlus2,
  Check,
  X,
  Loader2,
  MessageSquare,
  ArrowRight,
  Video,
  VideoOff,
  SwitchCamera,
  Zap,
  FastForward,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { AgentAvatar } from '../../lib/agentVisuals.tsx';
import type {
  AgentDTO,
  ApprovalDTO,
  ProfileDTO,
  WorkspaceDTO,
} from '../../shared/types.ts';
import { ChatApprovalModal } from '../ChatApprovalModal.tsx';
import { tryOpenLaunchTarget, type LaunchTarget } from '../../shared/appLauncher.ts';
import {
  base64ToAudioBlobUrl,
  containsTamilScript,
  detectLanguageFromText,
  pickBestBrowserVoice,
} from '../../shared/tamilSpeech.ts';

export interface MeetupCallStatus {
  inMeeting: boolean;
  topic: string;
  micMuted: boolean;
  speakerMuted: boolean;
  cameraOn: boolean;
  elapsedSec: number;
  speakingAgentName: string | null;
  thinkingAgentName: string | null;
  isAssembling: boolean;
  lineCount: number;
}

interface MeetupViewProps {
  profile: ProfileDTO;
  activeWorkspace: WorkspaceDTO;
  agents: AgentDTO[];
  onActivityCompleted: () => void;
  isActiveView?: boolean;
  onCallStatusChange?: (status: MeetupCallStatus) => void;
  endCallSignal?: number;
  toggleMicSignal?: number;
  toggleSpeakerSignal?: number;
}

interface MeetupLine {
  id: string;
  speakerKind: 'user' | 'agent' | 'system';
  speakerName: string;
  agent?: AgentDTO;
  text: string;
  badges?: string[];
  timestamp: string;
}

interface DelegationBanner {
  fromName: string;
  toName: string;
  reason: string;
  direct: boolean;
}

type MicSensitivity = 'normal' | 'high' | 'max';

const SENSITIVITY_CONFIG: Record<
  MicSensitivity,
  { label: string; rmsThreshold: number; holdMs: number; echoOverlapMax: number }
> = {
  normal: { label: 'Normal', rmsThreshold: 0.085, holdMs: 220, echoOverlapMax: 0.45 },
  high: { label: 'High', rmsThreshold: 0.052, holdMs: 130, echoOverlapMax: 0.6 },
  max: { label: 'Max', rmsThreshold: 0.03, holdMs: 80, echoOverlapMax: 0.78 },
};
const SENSITIVITY_ORDER: MicSensitivity[] = ['normal', 'high', 'max'];
const SPEED_OPTIONS = [1.0, 1.1, 1.25] as const;
const PITCH_OFFSETS = [0.95, 1.04, 1.12, 0.9, 1.08, 0.99, 1.15, 0.92];

interface MinimalSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [alt: number]: { transcript: string };
    };
  };
}

interface MinimalSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  lang: string;
  onresult: ((ev: MinimalSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => MinimalSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function isMobileUserAgent(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' Code snippet shown in transcript. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

function isLikelySpeakerEcho(
  heard: string,
  agentText: string,
  overlapLimit: number
): boolean {
  const heardWords = normalizeWords(heard);
  if (heardWords.length === 0) return true;
  if (!agentText.trim()) return false;
  const interruptCues = /^(stop|wait|hold|hey|no|cancel|pause|excuse|listen|actually|nope|enough|quiet|ok|okay|yo)\b/i;
  if (interruptCues.test(heard.trim())) return false;
  const agentNorm = ` ${normalizeWords(agentText).join(' ')} `;
  let matches = 0;
  for (const w of heardWords) {
    if (agentNorm.includes(` ${w} `)) matches += 1;
  }
  return matches / heardWords.length > overlapLimit;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Detects when the user calls a specific agent directly by name (e.g., "Hey Atlas...",
 * "Nova look up...", "ask Forge to...", "Chrono, check my calendar") so we bypass CREO Core.
 */
function findDirectlyAddressedAgent(prompt: string, pool: AgentDTO[]): AgentDTO | null {
  const clean = prompt.trim();
  const lower = clean.toLowerCase();

  // Sort longer names first so full names match before single words
  const sorted = [...pool].sort((a, b) => b.name.length - a.name.length);

  // 1) Check full name anywhere as an explicit address
  for (const agent of sorted) {
    const fullEsc = escapeRegex(agent.name.toLowerCase());
    const fullRe = new RegExp(
      `(?:^|\\b(?:hey|hi|hello|yo|ask|tell|call|@)\\s+)${fullEsc}\\b`,
      'i'
    );
    if (fullRe.test(lower)) return agent;
  }

  // 2) Check first word / callsign (e.g., "Atlas", "Nova", "Chrono", "Forge", "Pulse", "Kora", "Vex")
  for (const agent of sorted) {
    const tokens = agent.name
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !['the', 'agent', 'ai', 'assistant'].includes(t));
    const callsign = tokens[0];
    if (!callsign) continue;
    const csEsc = escapeRegex(callsign);
    const re = new RegExp(
      `^(?:hey\\s+|hi\\s+|hello\\s+|yo\\s+|ok\\s+|okay\\s+|ask\\s+|tell\\s+|call\\s+|@)?${csEsc}(?:\\b|[,:!?.])`,
      'i'
    );
    if (re.test(clean)) return agent;
  }

  return null;
}

const SIMPLE_MEETUP_TALK =
  /^(?:hi|hey|hello|yo|hiya|good\s+(?:morning|afternoon|evening|night)|how\s+are\s+you|what'?s\s+up|thanks?|thank\s+you|ok|okay|cool|nice|great|awesome|got\s+it|sounds\s+good|sure|yes|yeah|no|nope|bye|goodbye|who\s+are\s+you|can\s+you\s+hear\s+me|test|testing)(?:\s+(?:team|everyone|all|guys|agents|creo))?[\s!.?,]*$/i;

const ROLE_ORDER: string[] = [
  // Command
  'creo-core',
  // Strategy & Operations
  'atlas-strategy',
  'pulse-finance',
  'chrono-schedule',
  // Engineering & AI
  'forge-builder',
  'flow-architect',
  'hub-models',
  'shield-security',
  // Design & Growth
  'pixel-design',
  'kora-comms',
  'echo-growth',
  // Research & Knowledge
  'nova-research',
  'sage-scholar',
  'lex-knowledge',
  // Workspace Ops & Utility
  'meet-scribe',
  'vault-storage',
  'skye-weather',
];

function getRoleTierMeta(slug: string): { label: string; glow: string; ring: string; accent: string } {
  if (slug === 'creo-core') {
    return {
      label: 'COMMAND',
      glow: 'rgba(91,228,155,0.65)',
      ring: 'border-[#5BE49B]',
      accent: 'text-[#5BE49B]',
    };
  }
  if (['atlas-strategy', 'pulse-finance', 'chrono-schedule'].includes(slug)) {
    return {
      label: 'STRATEGY & OPS',
      glow: 'rgba(251,191,36,0.6)',
      ring: 'border-amber-400',
      accent: 'text-amber-300',
    };
  }
  if (['forge-builder', 'flow-architect', 'hub-models', 'shield-security'].includes(slug)) {
    return {
      label: 'ENGINEERING & AI',
      glow: 'rgba(34,211,238,0.65)',
      ring: 'border-cyan-400',
      accent: 'text-cyan-300',
    };
  }
  if (['pixel-design', 'kora-comms', 'echo-growth'].includes(slug)) {
    return {
      label: 'DESIGN & GROWTH',
      glow: 'rgba(244,114,182,0.62)',
      ring: 'border-pink-400',
      accent: 'text-pink-300',
    };
  }
  if (['nova-research', 'sage-scholar', 'lex-knowledge'].includes(slug)) {
    return {
      label: 'RESEARCH & KNOWLEDGE',
      glow: 'rgba(192,132,252,0.65)',
      ring: 'border-purple-400',
      accent: 'text-purple-300',
    };
  }
  if (['meet-scribe', 'vault-storage', 'skye-weather'].includes(slug)) {
    return {
      label: 'WORKSPACE OPS',
      glow: 'rgba(45,212,191,0.6)',
      ring: 'border-teal-400',
      accent: 'text-teal-300',
    };
  }
  return {
    label: 'SPECIALIST',
    glow: 'rgba(91,228,155,0.55)',
    ring: 'border-[#5BE49B]',
    accent: 'text-[#5BE49B]',
  };
}

function isAssembleCommand(text: string): boolean {
  const clean = text.trim().toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return /\b(?:agents?\s+assemble|assemble\s+(?:the\s+)?(?:agents?|team|all|everyone)|team\s+assemble|summon\s+(?:the\s+)?(?:agents?|team)|call\s+(?:all|in\s+the)\s+agents?|bring\s+(?:in\s+)?(?:the\s+|all\s+)?agents?|everyone\s+assemble|roll\s+call)\b/.test(
    clean
  ) || clean === 'assemble';
}

function isEndMeetCommand(text: string): boolean {
  const clean = text.trim().toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return /\b(?:let\s*s?\s+(?:end\s*up|end|wrap\s*up|close|stop|finish|leave)\s+(?:the\s+|this\s+|our\s+)?(?:meet(?:ing|up)?|call)|(?:end\s*up|endup|wrap\s*up|finish|close|stop)\s+(?:the\s+|this\s+|our\s+)?(?:meet(?:ing|up)?|call)|cut\s+(?:the\s+|this\s+)?call|hang\s*up(?:\s+the\s+call)?|leave\s+(?:the\s+|this\s+)?(?:meet(?:ing|up)?|call))\b/.test(
    clean
  );
}

/**
 * Detects an explicit spoken "wait" interrupt cue while an agent is speaking/thinking.
 * Bare "wait" stops speech and listens quietly; "wait, <follow-up>" interrupts and forwards the follow-up.
 */
function parseWaitInterrupt(
  text: string,
  agentText = ''
): { matched: boolean; remainder: string } {
  const clean = text.trim();
  if (!clean || !/\bwait\b/i.test(clean)) {
    return { matched: false, remainder: '' };
  }
  const wordCount = normalizeWords(clean).length;
  if (wordCount > 4 && agentText.trim() && isLikelySpeakerEcho(clean, agentText, 0.72)) {
    return { matched: false, remainder: '' };
  }
  const leadingRe =
    /^(?:(?:hey|oh|uh|um|ok|okay|please|hold\s+on|yo|stop|excuse\s+me)\s+)*wait(?:\s+wait)*(?:\s+(?:a\s+(?:sec(?:ond)?|min(?:ute)?|moment)|up|hold\s+on|please|bro|buddy|agent))?(?:[\s,.:;!?-]+(.*))?$/i;
  const m = clean.match(leadingRe);
  if (m) {
    return { matched: true, remainder: (m[1] ?? '').trim() };
  }
  const after =
    clean
      .split(/\bwait\b/i)
      .pop()
      ?.replace(/^[\s,.:;!?-]+/, '')
      .trim() ?? '';
  const trailingFillerRe =
    /^(?:a\s+(?:sec(?:ond)?|min(?:ute)?|moment)|up|hold\s+on|please|bro|buddy|agent)[\s,.:;!?-]*$/i;
  return { matched: true, remainder: trailingFillerRe.test(after) ? '' : after };
}

function playAssembleHorn(muted: boolean) {
  if (muted || typeof window === 'undefined') return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    // Deep cinematic sub boom + rising sci-fi fifth chord
    const notes = [65.41, 130.81, 196.0, 261.63];
    for (let i = 0; i < notes.length; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'sine' : 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(220, now);
      filter.frequency.exponentialRampToValueAtTime(1600, now + 0.55);
      filter.frequency.exponentialRampToValueAtTime(320, now + 1.35);

      osc.frequency.setValueAtTime(notes[i] * (i === 0 ? 1.15 : 0.96), now);
      osc.frequency.exponentialRampToValueAtTime(notes[i], now + 0.25);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.16 : 0.045, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.5);
    }
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1700);
  } catch {
    // AudioContext blocked or unavailable
  }
}

function playAgentEntranceSfx(index: number, muted: boolean) {
  if (muted || typeof window === 'undefined') return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const now = ctx.currentTime;

    // Punchy sub-thump
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.26);
    subGain.gain.setValueAtTime(0.16, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.36);

    // Bright futuristic chime rising slightly by rank
    const base = 360 + (index % 8) * 42;
    const chime = ctx.createOscillator();
    const chimeGain = ctx.createGain();
    chime.type = 'triangle';
    chime.frequency.setValueAtTime(base, now + 0.04);
    chime.frequency.exponentialRampToValueAtTime(base * 1.5, now + 0.22);
    chimeGain.gain.setValueAtTime(0.0001, now);
    chimeGain.gain.linearRampToValueAtTime(0.08, now + 0.06);
    chimeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    chime.connect(chimeGain);
    chimeGain.connect(ctx.destination);
    chime.start(now);
    chime.stop(now + 0.55);

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 700);
  } catch {
    // ignore
  }
}

const SPARK_ANGLES = Array.from({ length: 12 }, (_, i) => i * 30);

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const MeetupView: React.FC<MeetupViewProps> = ({
  profile,
  activeWorkspace,
  agents,
  onActivityCompleted,
  isActiveView = true,
  onCallStatusChange,
  endCallSignal = 0,
  toggleMicSignal = 0,
  toggleSpeakerSignal = 0,
}) => {
  // Sort ALL enabled agents strictly in role-based command hierarchy for "Agents Assemble"
  const roomAgents = [...agents]
    .filter((a) => a.isEnabled)
    .sort((a, b) => {
      const ia = ROLE_ORDER.indexOf(a.slug);
      const ib = ROLE_ORDER.indexOf(b.slug);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.name.localeCompare(b.name);
    });
  const coreAgent =
    roomAgents.find((a) => a.slug === 'creo-core') ?? roomAgents[0] ?? null;

  const [inMeeting, setInMeeting] = useState(false);
  const [topic, setTopic] = useState('All-Hands AI Meetup');
  const [mutedAgentIds, setMutedAgentIds] = useState<number[]>([]);
  const [showTranscriptMobile, setShowTranscriptMobile] = useState(false);

  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('user');
  const [micSensitivity, setMicSensitivity] = useState<MicSensitivity>('high');
  const [speechRate, setSpeechRate] = useState<number>(1.08);
  const [micLevel, setMicLevel] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  const [speakingAgentId, setSpeakingAgentId] = useState<number | null>(null);
  const [thinkingAgentId, setThinkingAgentId] = useState<number | null>(null);
  const [delegatingCore, setDelegatingCore] = useState(false);
  const [delegationBanner, setDelegationBanner] = useState<DelegationBanner | null>(null);
  const [isRoundActive, setIsRoundActive] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [typedInput, setTypedInput] = useState('');
  const [lines, setLines] = useState<MeetupLine[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micStatus, setMicStatus] = useState<
    'idle' | 'starting' | 'listening' | 'blocked' | 'unsupported' | 'error'
  >('idle');
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);
  const [activeApproval, setActiveApproval] = useState<ApprovalDTO | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  // "Agents Assemble" cinematic entrance state — NO agents shown before start + command
  const [assembledAgentIds, setAssembledAgentIds] = useState<number[]>([]);
  const [assemblePhase, setAssemblePhase] = useState<
    'standby' | 'banner' | 'assembling' | 'assembled'
  >('standby');
  const [enteringAgent, setEnteringAgent] = useState<{
    agent: AgentDTO;
    index: number;
    total: number;
  } | null>(null);
  const assembleGenRef = useRef(0);
  const isAssemblingRef = useRef(false);
  const skipAssembleRef = useRef(false);
  const activeUtterRef = useRef<SpeechSynthesisUtterance | null>(null);

  const convIdRef = useRef<number | null>(null);
  const inMeetingRef = useRef(inMeeting);
  const micMutedRef = useRef(micMuted);
  const speakerMutedRef = useRef(speakerMuted);
  const sensitivityRef = useRef(micSensitivity);
  const speechRateRef = useRef(speechRate);
  const voicesRef = useRef<SpeechSynthesisVoice[]>(voices);

  const recognitionRef = useRef<MinimalSpeechRecognition | null>(null);
  const recognitionActiveRef = useRef(false);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const levelRafRef = useRef<number | null>(null);
  const energyAboveSinceRef = useRef<number | null>(null);
  const suppressWaitUntilRef = useRef(0);
  const lastLevelPaintRef = useRef(0);

  const abortRef = useRef<AbortController | null>(null);
  const roundGenRef = useRef(0);
  const busyRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const ttsStartedAtRef = useRef(0);
  const agentSpokenTextRef = useRef('');
  const finalizedBufferRef = useRef('');
  const silenceTimerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const endTranscriptRef = useRef<HTMLDivElement>(null);
  const sttBlockedRef = useRef(false);
  const skipMicMonitorRef = useRef(false);

  const sttSupported = Boolean(getSpeechRecognitionCtor());
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    inMeetingRef.current = inMeeting;
  }, [inMeeting]);
  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);
  useEffect(() => {
    speakerMutedRef.current = speakerMuted;
    if (speakerMuted && ttsSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, [speakerMuted, ttsSupported]);
  useEffect(() => {
    sensitivityRef.current = micSensitivity;
  }, [micSensitivity]);
  useEffect(() => {
    speechRateRef.current = speechRate;
  }, [speechRate]);
  useEffect(() => {
    voicesRef.current = voices;
  }, [voices]);

  useEffect(() => {
    if (!isActiveView) return;
    endTranscriptRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines.length, isActiveView]);

  useEffect(() => {
    if (cameraOn && localVideoRef.current && cameraStreamRef.current) {
      localVideoRef.current.srcObject = cameraStreamRef.current;
      void localVideoRef.current.play().catch(() => {});
    }
  }, [cameraOn, cameraFacing]);

  useEffect(() => {
    if (!ttsSupported) return;
    const load = () => {
      const list = window.speechSynthesis.getVoices();
      if (list.length === 0) return;
      const sorted = [...list].sort((a, b) => {
        const aEn = /^en/i.test(a.lang) ? 1 : 0;
        const bEn = /^en/i.test(b.lang) ? 1 : 0;
        if (aEn !== bEn) return bEn - aEn;
        if (a.localService !== b.localService) return a.localService ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
      setVoices(sorted);
    };
    load();
    window.speechSynthesis.onvoiceschanged = load;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [ttsSupported]);

  useEffect(() => {
    if (!inMeeting) {
      setElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [inMeeting]);

  useEffect(() => {
    if (!inMeeting) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [inMeeting]);

  useEffect(() => {
    if (!onCallStatusChange) return;
    const speakingAgent =
      speakingAgentId !== null
        ? roomAgents.find((a) => a.id === speakingAgentId)?.name ?? null
        : null;
    const thinkingAgent =
      thinkingAgentId !== null
        ? roomAgents.find((a) => a.id === thinkingAgentId)?.name ?? null
        : null;
    onCallStatusChange({
      inMeeting,
      topic: topic.trim() || 'All-Hands AI Meetup',
      micMuted,
      speakerMuted,
      cameraOn,
      elapsedSec,
      speakingAgentName: speakingAgent,
      thinkingAgentName: thinkingAgent,
      isAssembling: assemblePhase === 'banner' || assemblePhase === 'assembling',
      lineCount: lines.length,
    });
  }, [
    inMeeting,
    topic,
    micMuted,
    speakerMuted,
    cameraOn,
    elapsedSec,
    speakingAgentId,
    thinkingAgentId,
    assemblePhase,
    lines.length,
    onCallStatusChange,
  ]);

  useEffect(() => {
    if (endCallSignal > 0 && inMeetingRef.current) {
      handleLeaveMeeting();
    }
  }, [endCallSignal]);

  useEffect(() => {
    if (toggleMicSignal > 0 && inMeetingRef.current) {
      handleToggleMic();
    }
  }, [toggleMicSignal]);

  useEffect(() => {
    if (toggleSpeakerSignal > 0 && inMeetingRef.current) {
      setSpeakerMuted((v) => !v);
    }
  }, [toggleSpeakerSignal]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && inMeetingRef.current && !micMutedRef.current) {
        ensureListening();
        void startMicMonitor();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    return () => {
      cleanupAll();
    };
  }, []);

  const getVoiceForIndex = (
    idx: number
  ): { voice?: SpeechSynthesisVoice; pitch: number; label: string } => {
    const enLocal = voicesRef.current.filter((v) => /^en/i.test(v.lang) && v.localService);
    const pool =
      enLocal.length > 0 ? enLocal : voicesRef.current.filter((v) => /^en/i.test(v.lang));
    const voice =
      pool.length > 0
        ? pool[idx % pool.length]
        : voicesRef.current[idx % Math.max(1, voicesRef.current.length)];
    const pitch = PITCH_OFFSETS[idx % PITCH_OFFSETS.length];
    const shortName = voice?.name?.split(/\s+/).slice(0, 2).join(' ') || `Voice ${idx + 1}`;
    return { voice, pitch, label: shortName };
  };

  const clearSilenceTimer = () => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  };

  const clearRestartTimer = () => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  };

  const stopMicMonitor = () => {
    if (levelRafRef.current !== null) {
      window.cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = null;
    }
    energyAboveSinceRef.current = null;
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    setMicLevel(0);
  };

  const stopRecognition = () => {
    clearSilenceTimer();
    clearRestartTimer();
    recognitionActiveRef.current = false;
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // ignore
      }
    }
  };

  const stopSpeech = () => {
    isSpeakingRef.current = false;
    agentSpokenTextRef.current = '';
    activeUtterRef.current = null;
    setSpeakingAgentId(null);
    if (ttsSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  };

  const abortCurrentRound = () => {
    roundGenRef.current += 1;
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    stopSpeech();
    setThinkingAgentId(null);
    setDelegatingCore(false);
    setIsRoundActive(false);
    busyRef.current = false;
  };

  const stopCamera = () => {
    if (cameraStreamRef.current) {
      for (const track of cameraStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      cameraStreamRef.current = null;
    }
    if (localVideoRef.current) {
      try {
        localVideoRef.current.srcObject = null;
      } catch {
        // ignore
      }
    }
    setCameraOn(false);
  };

  const startCamera = async (facing: 'user' | 'environment' = cameraFacing) => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Camera is not supported in this browser.');
      return;
    }
    setCameraBusy(true);
    setErrorMsg(null);
    try {
      stopCamera();
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
      } catch (constraintErr) {
        const cName = constraintErr instanceof Error ? constraintErr.name : '';
        if (cName === 'OverconstrainedError' || cName === 'ConstraintNotSatisfiedError') {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } else {
          throw constraintErr;
        }
      }
      cameraStreamRef.current = stream;
      setCameraFacing(facing);
      setCameraOn(true);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        void localVideoRef.current.play().catch(() => {});
      }
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErrorMsg(
          'Camera access is blocked. Allow camera permission in your browser site settings (lock icon in the address bar) and reload the page.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setErrorMsg('No camera device found on this device.');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setErrorMsg('Camera is busy in another app or tab. Close it and try again.');
      } else {
        setErrorMsg('Could not start camera. Check your browser camera settings and try again.');
      }
      setCameraOn(false);
    } finally {
      setCameraBusy(false);
    }
  };

  const handleToggleCamera = () => {
    if (cameraBusy) return;
    if (cameraOn) {
      stopCamera();
    } else {
      void startCamera(cameraFacing);
    }
  };

  const handleFlipCamera = () => {
    if (cameraBusy || !cameraOn) return;
    const nextFacing = cameraFacing === 'user' ? 'environment' : 'user';
    void startCamera(nextFacing);
  };

  const stopAssemble = () => {
    assembleGenRef.current += 1;
    isAssemblingRef.current = false;
    skipAssembleRef.current = false;
    setEnteringAgent(null);
  };

  const cleanupAll = () => {
    stopAssemble();
    abortCurrentRound();
    stopRecognition();
    stopMicMonitor();
    stopCamera();
    finalizedBufferRef.current = '';
  };

  const appendLine = (line: Omit<MeetupLine, 'id' | 'timestamp'>): string => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setLines((prev) => [...prev, { ...line, id, timestamp }]);
    return id;
  };

  const updateLine = (id: string, patch: Partial<MeetupLine>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const speakUtterance = async (
    text: string,
    agentIdx: number,
    agentId: number,
    gen: number
  ): Promise<void> => {
    const clean = stripMarkdownForSpeech(text);
    if (
      !clean ||
      speakerMutedRef.current ||
      !inMeetingRef.current ||
      roundGenRef.current !== gen
    ) {
      return;
    }

    const isTamil =
      containsTamilScript(clean) || detectLanguageFromText(clean) === 'tanglish';
    if (isTamil) {
      try {
        isSpeakingRef.current = true;
        agentSpokenTextRef.current = clean;
        ttsStartedAtRef.current = performance.now();
        setSpeakingAgentId(agentId);
        const res = await authFetch('/api/voice/tts', {
          method: 'POST',
          body: JSON.stringify({
            text: clean.slice(0, 900),
            language: 'ta-IN',
            voice: agentIdx % 2 === 0 ? 'Kore' : 'Puck',
            tone: 'clear, warm, natural group meeting voice',
          }),
        });
        if (roundGenRef.current !== gen || !inMeetingRef.current) return;
        if (res.ok) {
          const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
          if (data.audioBase64 && roundGenRef.current === gen && inMeetingRef.current) {
            const url = base64ToAudioBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
            const audio = new Audio(url);
            audio.preservesPitch = true;
            await new Promise<void>((resolve) => {
              audio.onended = () => resolve();
              audio.onerror = () => resolve();
              audio.play().catch(() => resolve());
            });
            try {
              URL.revokeObjectURL(url);
            } catch {
              // ignore
            }
            if (roundGenRef.current === gen) {
              isSpeakingRef.current = false;
              setSpeakingAgentId(null);
            }
            return;
          }
        }
      } catch {
        // Fall through to browser TTS
      } finally {
        if (roundGenRef.current === gen) {
          isSpeakingRef.current = false;
          setSpeakingAgentId(null);
        }
      }
    }

    if (!ttsSupported) return;
    await new Promise<void>((resolve) => {
      const { voice, pitch } = getVoiceForIndex(agentIdx);
      const utter = new SpeechSynthesisUtterance(clean);
      const chosenVoice = isTamil
        ? pickBestBrowserVoice(window.speechSynthesis.getVoices(), 'ta-IN')
        : voice;
      if (chosenVoice) utter.voice = chosenVoice;
      utter.lang = isTamil ? 'ta-IN' : 'en-IN';
      utter.rate = isTamil ? Math.min(1.0, speechRateRef.current) : speechRateRef.current;
      utter.pitch = pitch;

      // Hold a strong ref so Chromium GC never cuts off speech before onend fires
      activeUtterRef.current = utter;
      isSpeakingRef.current = true;
      agentSpokenTextRef.current = clean;
      ttsStartedAtRef.current = performance.now();
      setSpeakingAgentId(agentId);

      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        if (activeUtterRef.current === utter) {
          activeUtterRef.current = null;
        }
        if (roundGenRef.current === gen) {
          isSpeakingRef.current = false;
          setSpeakingAgentId(null);
        }
        resolve();
      };

      utter.onend = done;
      utter.onerror = done;

      try {
        window.speechSynthesis.speak(utter);
      } catch {
        done();
      }
    });
  };

  const streamAgentTurn = async (params: {
    agent: AgentDTO;
    prompt: string;
    gen: number;
    saveUserMessage: boolean;
    otherAgents?: string[];
    previousSpeaker?: string;
    previousPoint?: string;
  }): Promise<string> => {
    const { agent, prompt, gen, saveUserMessage, otherAgents, previousSpeaker, previousPoint } =
      params;
    const stageIndex = Math.max(0, roomAgents.findIndex((a) => a.id === agent.id));

    setThinkingAgentId(agent.id);
    const lineId = appendLine({
      speakerKind: 'agent',
      speakerName: agent.name,
      agent,
      text: '',
      badges: [],
    });

    const controller = new AbortController();
    abortRef.current = controller;

    const badges: string[] = [];
    let fullReply = '';

    try {
      const res = await authFetch('/api/chat/stream', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          conversationId: convIdRef.current ?? undefined,
          prompt,
          mode: 'single',
          selectedAgentId: agent.id,
          voiceMode: true,
          meetupContext: {
            topic: topic.slice(0, 240),
            otherAgents: otherAgents?.slice(0, 60),
            previousSpeaker: previousSpeaker?.slice(0, 120),
            previousPoint: previousPoint?.slice(0, 1800),
            saveUserMessage,
          },
        }),
      });

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Agent failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done || roundGenRef.current !== gen) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() ?? '';

        for (const chunk of parts) {
          for (const line of chunk.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const raw = trimmed.slice(5).trim();
            if (!raw) continue;
            try {
              const event = JSON.parse(raw);
              if (event.type === 'meta' && event.conversationId) {
                convIdRef.current = event.conversationId;
              } else if (event.type === 'agent_delta' && event.text) {
                fullReply += event.text;
                updateLine(lineId, { text: fullReply });
              } else if (event.type === 'agent_done' && event.content) {
                fullReply = event.content;
                updateLine(lineId, { text: fullReply });
              } else if (event.type === 'launch_target' && event.target) {
                const target = event.target as LaunchTarget;
                const badge = `Opening ${target.name}`;
                if (!badges.includes(badge)) {
                  badges.push(badge);
                  updateLine(lineId, { badges: [...badges] });
                }
                tryOpenLaunchTarget(target);
              } else if (event.type === 'integration_used' && event.label) {
                if (!badges.includes(event.label)) {
                  badges.push(event.label);
                  updateLine(lineId, { badges: [...badges] });
                }
              } else if (event.type === 'action_executed' && event.summary) {
                if (!badges.includes(event.summary)) {
                  badges.push(event.summary);
                  updateLine(lineId, { badges: [...badges] });
                }
              } else if (event.type === 'approval_created' && event.approval) {
                setActiveApproval(event.approval as ApprovalDTO);
              } else if (event.type === 'error') {
                throw new Error(event.message || 'Meetup agent error.');
              }
            } catch (e) {
              if (e instanceof Error && e.message.includes('Meetup agent error')) throw e;
            }
          }
        }
      }

      setThinkingAgentId(null);
      if (roundGenRef.current === gen && fullReply.trim()) {
        await speakUtterance(fullReply, stageIndex, agent.id, gen);
      }
      return fullReply;
    } catch (err) {
      setThinkingAgentId(null);
      if (!controller.signal.aborted && roundGenRef.current === gen) {
        updateLine(lineId, {
          text: err instanceof Error ? err.message : 'Unable to reach agent.',
        });
      }
      return '';
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const runAgentsAssemble = async () => {
    if (roomAgents.length === 0) return;
    if (!inMeetingRef.current) {
      setInMeeting(true);
      inMeetingRef.current = true;
      setMicMuted(false);
      micMutedRef.current = false;
      if (sttSupported) {
        ensureListening();
        if (!isMobileUserAgent() && !skipMicMonitorRef.current) {
          void startMicMonitor();
        }
      } else {
        setMicStatus('unsupported');
        setErrorMsg(
          'Voice recognition is not supported in this browser. Open in Chrome/Edge or use the text box below.'
        );
      }
    }

    abortCurrentRound();
    stopAssemble();
    const myAssembleGen = ++assembleGenRef.current;
    const myRoundGen = ++roundGenRef.current;
    isAssemblingRef.current = true;
    skipAssembleRef.current = false;
    busyRef.current = true;
    setIsRoundActive(true);
    setErrorMsg(null);
    setDelegationBanner(null);
    setAssembledAgentIds([]);
    setEnteringAgent(null);
    setAssemblePhase('banner');

    appendLine({
      speakerKind: 'system',
      speakerName: 'Meetup',
      text: 'AGENTS ASSEMBLE — Summoning the AI team in role order…',
    });

    playAssembleHorn(speakerMutedRef.current);

    await new Promise<void>((r) => window.setTimeout(r, 1380));
    if (assembleGenRef.current !== myAssembleGen || !inMeetingRef.current) {
      isAssemblingRef.current = false;
      busyRef.current = false;
      setIsRoundActive(false);
      return;
    }

    if (skipAssembleRef.current) {
      setAssembledAgentIds(roomAgents.map((a) => a.id));
      setEnteringAgent(null);
      setAssemblePhase('assembled');
      isAssemblingRef.current = false;
      busyRef.current = false;
      setIsRoundActive(false);
      return;
    }

    setAssemblePhase('assembling');
    const total = roomAgents.length;

    for (let i = 0; i < total; i++) {
      if (assembleGenRef.current !== myAssembleGen || !inMeetingRef.current) break;

      if (skipAssembleRef.current) {
        // Instantly cascade all remaining agents into the room grid
        const restIds = roomAgents.slice(i).map((a) => a.id);
        setAssembledAgentIds((prev) => Array.from(new Set([...prev, ...restIds])));
        appendLine({
          speakerKind: 'system',
          speakerName: 'Meetup',
          text: `${restIds.length} remaining agents deployed to the room.`,
        });
        break;
      }

      const agent = roomAgents[i];
      const introDisplay = `I'm ${agent.name} — The ${agent.roleTitle}.`;
      const introSpeech = `I'm ${agent.name}, the ${agent.roleTitle}.`;

      setEnteringAgent({ agent, index: i, total });
      playAgentEntranceSfx(i, speakerMutedRef.current);

      appendLine({
        speakerKind: 'agent',
        speakerName: agent.name,
        agent,
        text: introDisplay,
        badges: [getRoleTierMeta(agent.slug).label],
      });

      const minVisualMs = new Promise<void>((r) => window.setTimeout(r, 1100));
      const speechDone =
        !speakerMutedRef.current && ttsSupported
          ? speakUtterance(introSpeech, i, agent.id, myRoundGen)
          : new Promise<void>((r) => window.setTimeout(r, 1500));

      // Generous safety cap solely in case a browser silently drops SpeechSynthesis onend
      const safetyCapMs = Math.max(15000, introSpeech.length * 250);
      let capTimer: number | undefined;
      const safetyCap = new Promise<void>((r) => {
        capTimer = window.setTimeout(r, safetyCapMs);
      });

      await Promise.all([minVisualMs, Promise.race([speechDone, safetyCap])]);
      if (capTimer !== undefined) window.clearTimeout(capTimer);

      if (assembleGenRef.current !== myAssembleGen || !inMeetingRef.current) break;

      // Tiny settle pause after voice completely finishes before placing agent tile on screen
      if (!skipAssembleRef.current) {
        await new Promise<void>((r) => window.setTimeout(r, 220));
      }

      if (assembleGenRef.current !== myAssembleGen || !inMeetingRef.current) break;

      // Warp agent from spotlight directly into their fixed Google Meet tile
      setAssembledAgentIds((prev) => (prev.includes(agent.id) ? prev : [...prev, agent.id]));
      setEnteringAgent(null);
      await new Promise<void>((r) => window.setTimeout(r, 180));
    }

    if (assembleGenRef.current === myAssembleGen) {
      setEnteringAgent(null);
      setAssemblePhase('assembled');
      isAssemblingRef.current = false;
      busyRef.current = false;
      setIsRoundActive(false);
    }
  };

  const handleSkipAssemble = () => {
    skipAssembleRef.current = true;
    stopSpeech();
  };

  /**
   * Smart All-Hands Meetup Turn Handler:
   * 0) If host says "Agents Assemble", trigger the cinematic role-based entrance!
   * 1) If the user explicitly names an agent (e.g., "Atlas...", "Hey Nova..."), call that agent DIRECTLY (skip Core).
   * 2) Otherwise, CREO Core understands the request, announces a crisp handoff order, and delegates to the best specialist!
   */
  const handleUserUtterance = async (
    rawText: string,
    options?: { forceAgent?: AgentDTO }
  ) => {
    const clean = rawText.trim();
    if (!clean) return;

    if (!options?.forceAgent && isEndMeetCommand(clean)) {
      appendLine({
        speakerKind: 'user',
        speakerName: profile.displayName || 'You',
        text: clean,
      });
      abortCurrentRound();
      stopAssemble();
      appendLine({
        speakerKind: 'system',
        speakerName: 'Meetup',
        text: 'Meetup ended by host command.',
      });
      const byeGen = ++roundGenRef.current;
      if (inMeetingRef.current && !speakerMutedRef.current && ttsSupported && coreAgent) {
        const coreIdx = Math.max(0, roomAgents.findIndex((a) => a.id === coreAgent.id));
        const byeText = 'Got it. Ending the meetup now.';
        const safetyMs = 3200;
        let byeTimer: number | undefined;
        await Promise.race([
          speakUtterance(byeText, coreIdx, coreAgent.id, byeGen),
          new Promise<void>((r) => {
            byeTimer = window.setTimeout(r, safetyMs);
          }),
        ]);
        if (byeTimer !== undefined) window.clearTimeout(byeTimer);
        if (roundGenRef.current !== byeGen) return;
      }
      handleLeaveMeeting();
      return;
    }

    if (!options?.forceAgent && isAssembleCommand(clean)) {
      appendLine({
        speakerKind: 'user',
        speakerName: profile.displayName || 'You',
        text: clean,
      });
      void runAgentsAssemble();
      return;
    }

    const availablePool = roomAgents.filter((a) => !mutedAgentIds.includes(a.id));
    if (availablePool.length === 0) {
      setErrorMsg('Unmute at least one agent in the room.');
      return;
    }

    // If someone asks a question before assembling, quietly bring the agents into view so replies make sense
    if (assembledAgentIds.length === 0 && !isAssemblingRef.current) {
      setAssembledAgentIds(roomAgents.map((a) => a.id));
      setAssemblePhase('assembled');
    }

    abortCurrentRound();
    const gen = ++roundGenRef.current;
    busyRef.current = true;
    setIsRoundActive(true);
    setErrorMsg(null);
    setInterimTranscript('');
    setDelegationBanner(null);
    setNotesSaved(false);

    appendLine({
      speakerKind: 'user',
      speakerName: profile.displayName || 'You',
      text: clean,
    });

    if (inMeetingRef.current && !micMutedRef.current) {
      ensureListening();
    }

    // 1) Explicit agent button click OR direct name call OR simple greeting/small talk bypasses extra routing call for instant replies
    const directTarget =
      options?.forceAgent ??
      findDirectlyAddressedAgent(clean, availablePool) ??
      (SIMPLE_MEETUP_TALK.test(clean) ? coreAgent : null);

    if (directTarget) {
      if (!SIMPLE_MEETUP_TALK.test(clean) || options?.forceAgent) {
        setDelegationBanner({
          fromName: 'You',
          toName: directTarget.name,
          reason: 'Direct call (bypassed Core)',
          direct: true,
        });
      }

      await streamAgentTurn({
        agent: directTarget,
        prompt: clean,
        gen,
        saveUserMessage: true,
        otherAgents: availablePool.filter((a) => a.id !== directTarget.id).map((a) => a.name),
      });
    } else if (coreAgent) {
      // 2) No agent named: CREO Core understands intent and orders the best specialist agent!
      setDelegatingCore(true);
      setThinkingAgentId(coreAgent.id);

      let targetAgent: AgentDTO = coreAgent;
      let handoffLine = '';
      let reasoning = '';
      let taskOrder = clean;

      try {
        const res = await authFetch('/api/meetup/route', {
          method: 'POST',
          body: JSON.stringify({
            workspaceId: activeWorkspace.id,
            prompt: clean,
            topic,
            agentIds: availablePool.map((a) => a.id),
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            targetAgentId: number;
            coreHandoffLine?: string;
            reasoning?: string;
            taskOrder?: string;
          };
          targetAgent =
            availablePool.find((a) => a.id === data.targetAgentId) ?? coreAgent;
          handoffLine = (data.coreHandoffLine || '').trim();
          reasoning = (data.reasoning || '').trim();
          taskOrder = (data.taskOrder || clean).trim();
        }
      } catch {
        targetAgent = coreAgent;
      }

      setDelegatingCore(false);
      setThinkingAgentId(null);

      if (roundGenRef.current !== gen) return;

      if (targetAgent.id !== coreAgent.id) {
        const spokenOrder =
          handoffLine || `${targetAgent.name}, take care of this one.`;
        setDelegationBanner({
          fromName: coreAgent.name,
          toName: targetAgent.name,
          reason: reasoning || `Delegated to ${targetAgent.roleTitle}`,
          direct: false,
        });
        appendLine({
          speakerKind: 'agent',
          speakerName: coreAgent.name,
          agent: coreAgent,
          text: spokenOrder,
          badges: [`Ordered → ${targetAgent.name}`],
        });

        const coreIdx = Math.max(0, roomAgents.findIndex((a) => a.id === coreAgent.id));
        await speakUtterance(spokenOrder, coreIdx, coreAgent.id, gen);
        if (roundGenRef.current !== gen) return;

        await streamAgentTurn({
          agent: targetAgent,
          prompt: clean,
          gen,
          saveUserMessage: true,
          otherAgents: availablePool.filter((a) => a.id !== targetAgent.id).map((a) => a.name),
          previousSpeaker: coreAgent.name,
          previousPoint: taskOrder,
        });
      } else {
        await streamAgentTurn({
          agent: coreAgent,
          prompt: clean,
          gen,
          saveUserMessage: true,
          otherAgents: availablePool.filter((a) => a.id !== coreAgent.id).map((a) => a.name),
        });
      }
    }

    if (roundGenRef.current === gen) {
      busyRef.current = false;
      setIsRoundActive(false);
      setThinkingAgentId(null);
      setSpeakingAgentId(null);
      setDelegatingCore(false);
      onActivityCompleted();
    }
  };

  const handleLetThemDiscuss = async () => {
    const speakers = roomAgents
      .filter((a) => !mutedAgentIds.includes(a.id))
      .slice(0, 3);
    if (speakers.length === 0) return;

    abortCurrentRound();
    const gen = ++roundGenRef.current;
    busyRef.current = true;
    setIsRoundActive(true);
    setDelegationBanner(null);

    appendLine({
      speakerKind: 'system',
      speakerName: 'Meetup',
      text: `Roundtable discussion: ${speakers.map((s) => s.name).join(' → ')}`,
    });

    let prevSpeaker: string | undefined;
    let prevPoint: string | undefined;
    const seed =
      lines.length > 0
        ? `Continue discussing "${topic}" briefly, reacting to what we just covered and proposing one concrete next step.`
        : `Kick off our all-hands meetup on "${topic}". Briefly share your angle and one sharp next step.`;

    for (let i = 0; i < speakers.length; i++) {
      if (roundGenRef.current !== gen) break;
      const agent = speakers[i];
      const reply = await streamAgentTurn({
        agent,
        prompt: seed,
        gen,
        saveUserMessage: false,
        otherAgents: speakers.filter((s) => s.id !== agent.id).map((s) => s.name),
        previousSpeaker: prevSpeaker,
        previousPoint: prevPoint,
      });
      prevSpeaker = agent.name;
      prevPoint = reply;
    }

    if (roundGenRef.current === gen) {
      busyRef.current = false;
      setIsRoundActive(false);
      onActivityCompleted();
    }
  };

  const scheduleSendSilence = (combined: string, waitMs: number) => {
    clearSilenceTimer();
    if (!combined.trim()) return;
    silenceTimerRef.current = window.setTimeout(() => {
      if (!inMeetingRef.current || micMutedRef.current) return;
      const utterance = (finalizedBufferRef.current || combined).trim();
      finalizedBufferRef.current = '';
      setInterimTranscript('');
      if (utterance) {
        void handleUserUtterance(utterance);
      }
    }, waitMs);
  };

  const triggerBargeIn = (preservedText = '') => {
    if (busyRef.current || isSpeakingRef.current) {
      abortCurrentRound();
    }
    energyAboveSinceRef.current = null;
    if (preservedText.trim()) {
      setInterimTranscript(preservedText.trim());
    }
  };

  const startMicMonitor = async () => {
    // On mobile browsers (especially Android Chrome), holding a separate getUserMedia audio
    // stream concurrently with SpeechRecognition locks the mic and breaks live voice capture.
    if (
      isMobileUserAgent() ||
      skipMicMonitorRef.current ||
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      mediaStreamRef.current
    ) {
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!inMeetingRef.current) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.35;
      source.connect(analyser);

      mediaStreamRef.current = stream;
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;

      const data = new Uint8Array(analyser.fftSize);
      const tick = (now: number) => {
        if (!inMeetingRef.current || !analyserRef.current) return;
        if (!micMutedRef.current) {
          analyserRef.current.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const norm = (data[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / data.length);
          if (now - lastLevelPaintRef.current > 50) {
            lastLevelPaintRef.current = now;
            setMicLevel(Math.min(1, rms * 6.5));
          }
          // Raw audio loudness never interrupts agents — only saying "wait" (or manual Hand/Space) interrupts.
          energyAboveSinceRef.current = null;
        } else if (now - lastLevelPaintRef.current > 120) {
          lastLevelPaintRef.current = now;
          setMicLevel(0);
        }
        levelRafRef.current = window.requestAnimationFrame(tick);
      };
      levelRafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // SpeechRecognition barge-in still functions without getUserMedia energy detection
    }
  };

  const ensureListening = () => {
    if (!inMeetingRef.current || micMutedRef.current) return;
    if (sttBlockedRef.current) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicStatus('unsupported');
      setErrorMsg(
        'Voice recognition is not supported in this browser. Open in Chrome/Edge or type in the bar below.'
      );
      return;
    }
    if (recognitionRef.current && recognitionActiveRef.current) return;

    stopRecognition();
    finalizedBufferRef.current = '';
    setMicStatus('starting');

    try {
      const rec = new Ctor();
      // Mobile Android Chrome behaves much more reliably with continuous=false + clean fresh restarts
      rec.continuous = !isMobileUserAgent();
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.lang = navigator.language || 'en-US';

      rec.onresult = (event) => {
        if (!inMeetingRef.current || micMutedRef.current) return;
        setMicStatus('listening');
        let interim = '';
        let gotFinal = false;
        let freshSegment = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i][0]?.transcript ?? '';
          freshSegment += chunk + ' ';
          if (event.results[i].isFinal) {
            finalizedBufferRef.current += chunk + ' ';
            gotFinal = true;
          } else {
            interim += chunk;
          }
        }
        const freshClean = freshSegment.trim();
        const combined = (finalizedBufferRef.current + interim).trim();

        // Ignore mic pickup while agents are introducing themselves so they never get cut off mid-sentence
        // (except explicit host command to end the meetup)
        if (isAssemblingRef.current) {
          if (freshClean && isEndMeetCommand(freshClean)) {
            finalizedBufferRef.current = '';
            void handleUserUtterance(freshClean);
            return;
          }
          finalizedBufferRef.current = '';
          return;
        }

        if (busyRef.current || isSpeakingRef.current) {
          if (freshClean && isEndMeetCommand(freshClean)) {
            finalizedBufferRef.current = '';
            clearSilenceTimer();
            triggerBargeIn('');
            void handleUserUtterance(freshClean);
            return;
          }
          const waitMatch = parseWaitInterrupt(freshClean, agentSpokenTextRef.current);
          if (waitMatch.matched) {
            clearSilenceTimer();
            if (waitMatch.remainder) {
              finalizedBufferRef.current = gotFinal ? waitMatch.remainder + ' ' : '';
              triggerBargeIn(waitMatch.remainder);
              scheduleSendSilence(
                waitMatch.remainder,
                gotFinal && !interim.trim() ? 550 : 850
              );
            } else {
              // Bare "wait" — stop speaking immediately and listen quietly for the user's next words
              ttsStartedAtRef.current = Date.now();
              finalizedBufferRef.current = '';
              setInterimTranscript('');
              triggerBargeIn('');
              suppressWaitUntilRef.current = Date.now() + 1400;
            }
          } else {
            // Ignore non-"wait" speech/chatter/echo while an agent is talking
            finalizedBufferRef.current = '';
          }
          return;
        }

        // Ignore trailing finalized "wait" echo right after a bare "wait" interrupt
        if (Date.now() < suppressWaitUntilRef.current) {
          const trailingWait = parseWaitInterrupt(combined);
          if (trailingWait.matched) {
            if (!trailingWait.remainder) {
              finalizedBufferRef.current = '';
              setInterimTranscript('');
              clearSilenceTimer();
              return;
            }
            suppressWaitUntilRef.current = 0;
            finalizedBufferRef.current = gotFinal ? trailingWait.remainder + ' ' : '';
            setInterimTranscript(trailingWait.remainder);
            scheduleSendSilence(
              trailingWait.remainder,
              gotFinal && !interim.trim() ? 550 : 850
            );
            return;
          }
        }

        setInterimTranscript(combined);
        if (combined.length > 0) {
          scheduleSendSilence(combined, gotFinal && !interim.trim() ? 550 : 850);
        }
      };

      rec.onerror = (ev) => {
        if (ev.error === 'aborted' || ev.error === 'no-speech') return;
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          sttBlockedRef.current = true;
          recognitionActiveRef.current = false;
          setMicStatus('blocked');
          setErrorMsg(
            'Microphone access is blocked. Allow microphone permission in browser site settings (lock icon), then tap Retry Mic.'
          );
          stopRecognition();
        } else if (ev.error === 'audio-capture') {
          // Release getUserMedia monitor if it locked the mic device, then let onend retry fresh
          skipMicMonitorRef.current = true;
          stopMicMonitor();
          recognitionActiveRef.current = false;
          setMicStatus('error');
          setErrorMsg(
            'Microphone was busy. Releasing audio monitor and retrying—tap Retry Mic if needed.'
          );
        } else if (ev.error === 'network') {
          recognitionActiveRef.current = false;
          setMicStatus('error');
          setErrorMsg(
            'Speech recognition service needs an internet connection. Check data/Wi-Fi or type below.'
          );
        } else {
          recognitionActiveRef.current = false;
          setMicStatus('error');
        }
      };

      rec.onend = () => {
        const wasCurrent = recognitionRef.current === rec;
        recognitionActiveRef.current = false;
        if (wasCurrent) {
          recognitionRef.current = null;
        }
        // Flush any buffered speech that ended right as mobile Chrome closed the session
        const pending = finalizedBufferRef.current.trim();
        if (pending && !isAssemblingRef.current && inMeetingRef.current && !micMutedRef.current) {
          finalizedBufferRef.current = '';
          setInterimTranscript('');
          clearSilenceTimer();
          void handleUserUtterance(pending);
        }
        if (wasCurrent && inMeetingRef.current && !micMutedRef.current && !sttBlockedRef.current) {
          clearRestartTimer();
          restartTimerRef.current = window.setTimeout(() => {
            restartTimerRef.current = null;
            if (inMeetingRef.current && !micMutedRef.current && !sttBlockedRef.current) {
              ensureListening();
            }
          }, isMobileUserAgent() ? 220 : 180);
        }
      };

      recognitionRef.current = rec;
      rec.start();
      recognitionActiveRef.current = true;
      setMicStatus('listening');
    } catch {
      recognitionRef.current = null;
      recognitionActiveRef.current = false;
      setMicStatus('error');
      setErrorMsg('Could not start microphone dictation. Tap Retry Mic or use the text box below.');
    }
  };

  const handleRetryMic = () => {
    sttBlockedRef.current = false;
    skipMicMonitorRef.current = isMobileUserAgent();
    setErrorMsg(null);
    setMicMuted(false);
    micMutedRef.current = false;
    stopRecognition();
    stopMicMonitor();
    if (!inMeetingRef.current) {
      setInMeeting(true);
      inMeetingRef.current = true;
    }
    ensureListening();
    if (!isMobileUserAgent() && !skipMicMonitorRef.current) {
      void startMicMonitor();
    }
  };

  const handleSendInterimNow = () => {
    const txt = (finalizedBufferRef.current || interimTranscript).trim();
    if (!txt) return;
    clearSilenceTimer();
    finalizedBufferRef.current = '';
    setInterimTranscript('');
    void handleUserUtterance(txt);
  };

  const handleJoinMeeting = () => {
    sttBlockedRef.current = false;
    setInMeeting(true);
    inMeetingRef.current = true;
    setMicMuted(false);
    micMutedRef.current = false;
    setErrorMsg(null);
    if (sttSupported) {
      ensureListening();
      if (!isMobileUserAgent() && !skipMicMonitorRef.current) {
        void startMicMonitor();
      }
    } else {
      setMicStatus('unsupported');
      setErrorMsg(
        'Voice recognition is not supported in this browser. Open in Chrome/Edge or use the text box below.'
      );
    }
  };

  const handleLeaveMeeting = () => {
    cleanupAll();
    sttBlockedRef.current = false;
    setMicStatus('idle');
    setInMeeting(false);
    inMeetingRef.current = false;
    setAssembledAgentIds([]);
    setAssemblePhase('standby');
    setEnteringAgent(null);
    setInterimTranscript('');
    setDelegationBanner(null);
  };

  const handleToggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    micMutedRef.current = next;
    if (next) {
      stopRecognition();
      setMicStatus('idle');
    } else if (inMeetingRef.current) {
      sttBlockedRef.current = false;
      setErrorMsg(null);
      ensureListening();
      if (!isMobileUserAgent() && !skipMicMonitorRef.current) {
        void startMicMonitor();
      }
    }
  };

  const handleInterrupt = () => {
    finalizedBufferRef.current = '';
    setInterimTranscript('');
    triggerBargeIn();
    if (inMeetingRef.current && !micMutedRef.current) {
      sttBlockedRef.current = false;
      ensureListening();
      if (!isMobileUserAgent() && !skipMicMonitorRef.current) {
        void startMicMonitor();
      }
    }
  };

  const handleToggleMuteAgent = (id: number) => {
    setMutedAgentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleTypedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const txt = typedInput.trim();
    if (!txt) return;
    setTypedInput('');
    if (!inMeeting) {
      setInMeeting(true);
      inMeetingRef.current = true;
    }
    void handleUserUtterance(txt);
  };

  const handleSaveNotesToSpace = async () => {
    if (lines.length === 0 || savingNotes) return;
    setSavingNotes(true);
    try {
      const content = lines
        .map((l) => `**${l.speakerName}** (${l.timestamp}): ${l.text}`)
        .join('\n\n');
      const res = await authFetch('/api/documents', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          title: `Meetup: ${topic.trim() || 'All-Hands AI Meetup'}`,
          docType: 'transcript',
          content,
          summary: `All-agents voice meetup (${roomAgents.length} agents, ${lines.length} turns).`,
          tags: ['meetup', 'voice'],
        }),
      });
      if (res.ok) {
        setNotesSaved(true);
        onActivityCompleted();
      }
    } finally {
      setSavingNotes(false);
    }
  };

  useEffect(() => {
    if (!inMeeting || !isActiveView) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        (e.target as HTMLElement | null)?.tagName !== 'INPUT' &&
        (e.target as HTMLElement | null)?.tagName !== 'TEXTAREA'
      ) {
        if (isRoundActive || speakingAgentId !== null) {
          e.preventDefault();
          handleInterrupt();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inMeeting, isActiveView, isRoundActive, speakingAgentId]);

  const userInitial = (profile.displayName || profile.email || 'Y').charAt(0).toUpperCase();
  const userOrbScale = inMeeting && !micMuted ? 1 + micLevel * 0.24 : 1;

  return (
    <div className="flex flex-col xl:flex-row h-full min-h-[calc(100vh-1.5rem)] xl:h-[calc(100vh-1.5rem)] overflow-hidden">
      {/* Main Google Meet-Style All-Agents Stage */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#121815]">
        {/* Top Meetup Header */}
        <header className="px-4 sm:px-6 pt-3.5 pb-3 border-b border-[#202B25] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <span
              className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                inMeeting ? 'bg-[#4ADE80] animate-pulse' : 'bg-[#5B6C63]'
              }`}
            />
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              aria-label="Meeting topic"
              placeholder="Meeting topic..."
              className="w-full max-w-xs bg-transparent font-display text-base font-semibold text-[#EBF2EE] placeholder:text-[#708278] focus:outline-none border-b border-transparent focus:border-[#4ADE80]/40 pb-0.5"
            />
            <span className="hidden sm:inline text-xs text-[#7F9187] shrink-0">
              {assembledAgentIds.length + 1} in room
            </span>
            {inMeeting && (
              <span className="font-mono text-xs tabular-nums text-[#8FA097] shrink-0">
                {formatDuration(elapsedSec)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {lines.length > 0 && (
              <button
                type="button"
                onClick={() => void handleSaveNotesToSpace()}
                disabled={savingNotes || notesSaved}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#2B3931] bg-[#18201C] px-3 py-1.5 text-xs font-medium text-[#CFE0D6] hover:border-[#4ADE80]/40 disabled:opacity-70"
              >
                {notesSaved ? (
                  <Check className="w-3.5 h-3.5 text-[#5BE49B]" />
                ) : (
                  <FilePlus2 className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">{notesSaved ? 'Saved' : 'Save Notes'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowTranscriptMobile(true)}
              className="xl:hidden inline-flex items-center justify-center h-8 w-8 rounded-full border border-[#2B3931] bg-[#18201C] text-[#CFE0D6]"
              aria-label="Open transcript"
            >
              <MessageSquare className="w-3.5 h-3.5" />
            </button>

            {!inMeeting ? (
              <button
                type="button"
                onClick={handleJoinMeeting}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#D7F2DE] px-4 py-1.5 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] transition-colors"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                <span>Join Meet</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleLeaveMeeting}
                title="Cut call"
                aria-label="Cut call"
                className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/90 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 transition-colors"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span>Cut Call</span>
              </button>
            )}
          </div>
        </header>

        {/* Smart Delegation / Direct Call Strip */}
        <div className="px-4 sm:px-6 pt-3">
          {delegationBanner ? (
            <div
              className={`max-w-6xl mx-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border px-3.5 py-2 text-xs ${
                delegationBanner.direct
                  ? 'border-[#5BE49B]/35 bg-[#192820] text-[#D7F2DE]'
                  : 'border-[#4ADE80]/45 bg-[#1A2D22] text-[#EBF5EF]'
              }`}
            >
              <span className="font-semibold text-[#5BE49B]">{delegationBanner.fromName}</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#5BE49B]" />
              <span className="font-semibold">{delegationBanner.toName}</span>
              <span className="text-[#8FA097]">· {delegationBanner.reason}</span>
            </div>
          ) : (
            <p className="text-center text-[11px] text-[#7F9187]">
              {!inMeeting ? (
                <>
                  Click <strong className="text-[#CFE0D6]">Join Meet</strong> to start — then say{' '}
                  <strong className="text-[#5BE49B]">&ldquo;Agents Assemble&rdquo;</strong> to summon your AI team.
                </>
              ) : assembledAgentIds.length === 0 ? (
                <>
                  Ready for roll call — say{' '}
                  <strong className="text-[#5BE49B]">&ldquo;Agents Assemble&rdquo;</strong> aloud (or click the button below)!
                </>
              ) : (
                <>
                  Say a name like <strong className="text-[#CFE0D6]">&ldquo;Atlas&rdquo;</strong> directly, say{' '}
                  <strong className="text-[#5BE49B]">&ldquo;wait&rdquo;</strong> to interrupt, or say{' '}
                  <strong className="text-[#CFE0D6]">&ldquo;let&apos;s end up the meet&rdquo;</strong> to finish.
                </>
              )}
            </p>
          )}
        </div>

        {/* Fixed-Size Google Meet Grid — You + Assembled AI Agents Only */}
        <div className="relative flex-1 overflow-y-auto px-4 sm:px-6 py-4">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 max-w-6xl mx-auto">
            {/* You (Host) Fixed Tile */}
            <div
              className={`relative h-[172px] flex flex-col items-center justify-between rounded-2xl border bg-[#161E1A] overflow-hidden transition-all ${
                cameraOn ? 'p-0' : 'p-3.5'
              } ${
                inMeeting && !micMuted && micLevel > 0.14
                  ? 'border-[#4ADE80] shadow-[0_0_20px_rgba(74,222,128,0.22)]'
                  : 'border-[#25312B]'
              }`}
            >
              {cameraOn && (
                <>
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`absolute inset-0 h-full w-full object-cover ${
                      cameraFacing === 'user' ? '-scale-x-100' : ''
                    }`}
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-black/65 to-transparent"
                    aria-hidden="true"
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/75 via-black/35 to-transparent"
                    aria-hidden="true"
                  />
                </>
              )}

              <div
                className={`relative z-10 w-full flex items-center justify-between text-[10px] text-[#7F9187] ${
                  cameraOn ? 'p-2.5' : ''
                }`}
              >
                <span className="truncate font-medium text-[#EBF2EE] drop-shadow-xs">Host</span>
                <div className="flex items-center gap-1 shrink-0">
                  {cameraOn && (
                    <button
                      type="button"
                      onClick={handleFlipCamera}
                      title="Switch camera"
                      aria-label="Switch camera"
                      className="flex h-5 w-5 items-center justify-center rounded-full border border-white/20 bg-black/45 text-white/90 hover:bg-black/65"
                    >
                      <SwitchCamera className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleToggleCamera}
                    disabled={cameraBusy}
                    title={cameraOn ? 'Turn camera off' : 'Turn camera on'}
                    aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'}
                    className={`flex h-5 w-5 items-center justify-center rounded-full border transition-colors disabled:opacity-50 ${
                      cameraOn
                        ? 'border-[#4ADE80]/60 bg-[#1B3326]/80 text-[#5BE49B] hover:bg-[#234332]'
                        : 'border-[#2B3931] bg-[#101613] text-[#B8CABF] hover:border-[#4ADE80]/40'
                    }`}
                  >
                    {cameraBusy ? (
                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    ) : cameraOn ? (
                      <Video className="w-2.5 h-2.5" />
                    ) : (
                      <VideoOff className="w-2.5 h-2.5" />
                    )}
                  </button>
                  {inMeeting && !micMuted && (
                    <button
                      type="button"
                      onClick={() => {
                        const idx = SENSITIVITY_ORDER.indexOf(micSensitivity);
                        setMicSensitivity(SENSITIVITY_ORDER[(idx + 1) % SENSITIVITY_ORDER.length]);
                      }}
                      className={`rounded-full border px-1.5 py-0.5 text-[9px] hover:border-[#4ADE80]/40 ${
                        cameraOn
                          ? 'border-white/20 bg-black/45 text-white/90'
                          : 'border-[#2B3931] bg-[#101613] text-[#B8CABF]'
                      }`}
                    >
                      {SENSITIVITY_CONFIG[micSensitivity].label}
                    </button>
                  )}
                </div>
              </div>

              {!cameraOn && (
                <div className="relative flex items-center justify-center">
                  {inMeeting && !micMuted && (
                    <span
                      style={{ transform: `scale(${userOrbScale})` }}
                      className="absolute h-16 w-16 rounded-full border-2 border-[#5BE49B]/60 bg-[#4ADE80]/10 transition-transform duration-75"
                    />
                  )}
                  <div className="relative z-10 h-14 w-14 rounded-full overflow-hidden border-2 border-[#364D40] bg-[#21382B] flex items-center justify-center">
                    {profile.avatarUrl ? (
                      <img
                        src={profile.avatarUrl}
                        alt={profile.displayName || 'You'}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="font-display text-lg font-semibold text-[#D7F2DE]">
                        {userInitial}
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className={`relative z-10 w-full text-center min-w-0 ${cameraOn ? 'px-3 pb-2.5' : ''}`}>
                <div className="truncate font-display text-xs font-semibold text-[#EBF2EE] drop-shadow-xs">
                  {profile.displayName || 'You'}
                </div>
                <div
                  className={`truncate text-[10px] mt-0.5 ${
                    cameraOn ? 'text-[#DCE7E1]' : 'text-[#8FA097]'
                  }`}
                >
                  {!inMeeting
                    ? cameraOn
                      ? 'Camera preview'
                      : 'Ready'
                    : micMuted
                    ? 'Muted'
                    : interimTranscript
                    ? interimTranscript
                    : micStatus === 'unsupported'
                    ? 'Voice unavailable — type below'
                    : micStatus === 'blocked'
                    ? 'Mic blocked — allow access'
                    : micStatus === 'error'
                    ? 'Mic paused — tap Retry'
                    : micStatus === 'starting'
                    ? 'Starting mic...'
                    : 'Listening live'}
                </div>
              </div>
            </div>

            {/* Standby Chamber before "Agents Assemble" — NO AI Agents visible yet */}
            {assembledAgentIds.length === 0 && assemblePhase === 'standby' && (
              <div className="col-span-1 md:col-span-2 lg:col-span-3 min-h-[172px] rounded-2xl border border-dashed border-[#2C4236] bg-gradient-to-br from-[#141D18] via-[#101714] to-[#0D1411] p-6 flex flex-col items-center justify-center text-center gap-3">
                <div className="relative flex h-12 w-12 items-center justify-center">
                  <span
                    className={`absolute inset-0 rounded-full border ${
                      inMeeting ? 'border-[#5BE49B]/50 animate-ping' : 'border-[#2E4236]'
                    }`}
                  />
                  <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-[#1C2D23] text-[#5BE49B]">
                    <Zap className="w-5 h-5" />
                  </span>
                </div>
                <div>
                  <h3 className="font-display text-sm sm:text-base font-semibold text-[#EBF2EE]">
                    {inMeeting
                      ? 'Waiting for “Agents Assemble”'
                      : 'All-Hands Room Ready'}
                  </h3>
                  <p className="mt-1 text-xs text-[#8FA097] max-w-md">
                    {inMeeting
                      ? `Speak “Agents Assemble” into your mic or click below to summon all ${roomAgents.length} AI agents one by one in role order.`
                      : 'No AI agents enter until the host starts the meetup and calls “Agents Assemble.”'}
                  </p>
                </div>
                {inMeeting ? (
                  <button
                    type="button"
                    onClick={() => void runAgentsAssemble()}
                    className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#5BE49B] to-[#22D3EE] px-5 py-2 text-xs font-bold text-[#071610] shadow-[0_0_24px_rgba(91,228,155,0.4)] hover:opacity-95 transition-opacity"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Agents Assemble</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleJoinMeeting}
                    className="inline-flex items-center gap-2 rounded-full bg-[#D7F2DE] px-5 py-2 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] transition-colors"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>Start Meetup</span>
                  </button>
                )}
              </div>
            )}

            {/* Assembled Agent Fixed Tiles (appear one-by-one as each enters!) */}
            {roomAgents
              .filter((agent) => assembledAgentIds.includes(agent.id))
              .map((agent, idx) => {
              const isSpeaking = speakingAgentId === agent.id;
              const isThinking = thinkingAgentId === agent.id;
              const isCore = agent.slug === 'creo-core';
              const isDelegating = isCore && delegatingCore;
              const isMuted = mutedAgentIds.includes(agent.id);
              const voiceInfo = getVoiceForIndex(idx);

              return (
                <div
                  key={agent.id}
                  onClick={() => {
                    if (isSpeaking || isThinking) handleInterrupt();
                  }}
                  className={`animate-creo-tile-land relative h-[172px] flex flex-col items-center justify-between rounded-2xl border bg-[#161E1A] p-3.5 overflow-hidden transition-all ${
                    isSpeaking
                      ? 'border-[#4ADE80] shadow-[0_0_24px_rgba(74,222,128,0.22)] cursor-pointer'
                      : isThinking || isDelegating
                      ? 'border-[#5BE49B]/60'
                      : isMuted
                      ? 'border-[#212A25] opacity-55'
                      : isCore
                      ? 'border-[#2E4236]'
                      : 'border-[#25312B]'
                  }`}
                >
                  <div className="w-full flex items-center justify-between text-[10px]">
                    <span
                      className={`truncate font-medium ${
                        isCore ? 'text-[#5BE49B]' : 'text-[#7F9187]'
                      }`}
                    >
                      {isCore ? 'Coordinator' : voiceInfo.label}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!inMeeting) {
                            setInMeeting(true);
                            inMeetingRef.current = true;
                          }
                          void handleUserUtterance(
                            lines.length > 0
                              ? `Give your quick specialist take on "${topic}" based on what we just covered.`
                              : `Introduce your role briefly for "${topic}".`,
                            { forceAgent: agent }
                          );
                        }}
                        title={`Call ${agent.name} directly`}
                        className="rounded-full border border-[#2B3931] bg-[#1E2823] px-1.5 py-0.5 text-[9px] text-[#CFE0D6] hover:border-[#4ADE80]/50 hover:text-[#5BE49B]"
                      >
                        Ask
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleMuteAgent(agent.id);
                        }}
                        title={isMuted ? `Unmute ${agent.name}` : `Mute ${agent.name}`}
                        className="rounded-full border border-[#2B3931] bg-[#1E2823] px-1.5 py-0.5 text-[9px] text-[#9FB0A6] hover:text-white"
                      >
                        {isMuted ? 'Off' : 'On'}
                      </button>
                    </div>
                  </div>

                  <div className="relative flex items-center justify-center">
                    {isSpeaking && (
                      <span className="absolute h-20 w-20 rounded-full bg-[#22D3EE]/20 animate-ping" />
                    )}
                    <div className="relative z-10">
                      <AgentAvatar
                        agent={agent}
                        size="xl"
                        mood={isThinking || isDelegating ? 'thinking' : 'default'}
                        active={isSpeaking}
                        className={isSpeaking ? 'animate-bounce [animation-duration:1.4s]' : ''}
                      />
                    </div>
                  </div>

                  <div className="w-full text-center min-w-0">
                    <div className="truncate font-display text-xs font-semibold text-[#EBF2EE]">
                      {agent.name}
                    </div>
                    <div className="truncate text-[10px] mt-0.5">
                      {isSpeaking ? (
                        <span className="text-[#5BE49B] font-medium">Speaking…</span>
                      ) : isDelegating ? (
                        <span className="inline-flex items-center gap-1 text-[#A4EFC1]">
                          <Loader2 className="w-2.5 h-2.5 animate-spin" />
                          Routing…
                        </span>
                      ) : isThinking ? (
                        <span className="inline-flex items-center gap-1 text-[#A4EFC1]">
                          <Loader2 className="w-2.5 h-2.5 animate-spin" />
                          Thinking…
                        </span>
                      ) : isMuted ? (
                        <span className="text-[#72857B]">Muted</span>
                      ) : (
                        <span className="text-[#8FA097]">{agent.roleTitle}</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

        </div>

        {/* Bottom Meeting Dock */}
        <div className="px-4 sm:px-6 pb-4 pt-2.5 border-t border-[#202B25] bg-[#101613]">
          <div className="max-w-5xl mx-auto flex flex-col gap-2.5">
            {errorMsg && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
                <span>{errorMsg}</span>
                {sttSupported && (
                  <button
                    type="button"
                    onClick={handleRetryMic}
                    className="rounded-full border border-rose-400/40 bg-rose-500/20 px-3 py-1 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/30 shrink-0"
                  >
                    Retry Mic
                  </button>
                )}
              </div>
            )}

            {inMeeting && !micMuted && interimTranscript && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#4ADE80]/35 bg-[#15241B] px-3.5 py-1.5 text-xs text-[#EBF5EF]">
                <span className="truncate">Heard: &ldquo;{interimTranscript}&rdquo;</span>
                <button
                  type="button"
                  onClick={handleSendInterimNow}
                  className="rounded-full bg-[#4ADE80] px-2.5 py-0.5 text-[11px] font-semibold text-[#08150D] shrink-0 hover:bg-[#62EA94]"
                >
                  Send Now
                </button>
              </div>
            )}

            <form onSubmit={handleTypedSubmit} className="flex items-center gap-2">
              <input
                value={typedInput}
                onChange={(e) => setTypedInput(e.target.value)}
                placeholder="Speak or type — e.g. 'weather in Chennai', 'add a task to…', or 'Atlas, plan my week'..."
                className="flex-1 rounded-full border border-[#28352E] bg-[#171F1B] px-4 py-2 text-xs text-[#EBF2EE] placeholder:text-[#788A80] focus:border-[#4ADE80]/50 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!typedInput.trim()}
                aria-label="Send to meetup"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#D7F2DE] text-[#0C1A12] disabled:opacity-40 hover:bg-[#C3E9CE]"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={inMeeting ? handleToggleMic : handleJoinMeeting}
                title={micMuted ? 'Unmute mic' : 'Mute mic'}
                aria-label={micMuted ? 'Unmute mic' : 'Mute mic'}
                className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                  !inMeeting || micMuted
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                    : 'border-[#2C3A32] bg-[#1A241E] text-[#EBF2EE] hover:bg-[#233229]'
                }`}
              >
                {!inMeeting || micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={handleToggleCamera}
                disabled={cameraBusy}
                title={cameraOn ? 'Turn camera off' : 'Turn camera on'}
                aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'}
                className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors disabled:opacity-50 ${
                  cameraOn
                    ? 'border-[#4ADE80]/60 bg-[#21382B] text-[#5BE49B] hover:bg-[#294636]'
                    : 'border-[#2C3A32] bg-[#1A241E] text-[#9FB0A6] hover:bg-[#233229] hover:text-[#EBF2EE]'
                }`}
              >
                {cameraBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : cameraOn ? (
                  <Video className="w-4 h-4" />
                ) : (
                  <VideoOff className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={handleInterrupt}
                title='Say "wait" or press Space to interrupt'
                aria-label="Interrupt speaking"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#2C3A32] bg-[#1A241E] text-[#7EEBA9] hover:bg-[#233229]"
              >
                <Hand className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setSpeakerMuted((v) => !v)}
                title={speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
                aria-label={speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
                className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                  speakerMuted
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                    : 'border-[#2C3A32] bg-[#1A241E] text-[#EBF2EE] hover:bg-[#233229]'
                }`}
              >
                {speakerMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              {inMeeting && (
                <button
                  type="button"
                  onClick={() => void runAgentsAssemble()}
                  disabled={assemblePhase === 'banner' || assemblePhase === 'assembling'}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#5BE49B] to-[#22D3EE] px-4 text-xs font-bold text-[#071610] shadow-[0_0_20px_rgba(91,228,155,0.35)] hover:opacity-95 disabled:opacity-50"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{assembledAgentIds.length > 0 ? 'Re-Assemble' : 'Agents Assemble'}</span>
                </button>
              )}

              {assembledAgentIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (!inMeeting) {
                      setInMeeting(true);
                      inMeetingRef.current = true;
                    }
                    void handleLetThemDiscuss();
                  }}
                  disabled={isRoundActive}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#243B2E] px-3.5 text-xs font-semibold text-[#5BE49B] hover:bg-[#2F4C3C] disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Let Them Discuss</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  const idx = SPEED_OPTIONS.findIndex((r) => Math.abs(r - speechRate) < 0.05);
                  setSpeechRate(SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length]);
                }}
                className="h-10 rounded-full border border-[#2C3A32] bg-[#1A241E] px-3 font-mono text-[11px] text-[#CFE0D6] hover:border-[#4ADE80]/40"
                title="Voice speed"
              >
                {speechRate.toFixed(1)}x
              </button>

              {inMeeting && (
                <button
                  type="button"
                  onClick={handleLeaveMeeting}
                  title="Cut call"
                  aria-label="Cut call"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-500 text-white hover:bg-rose-400"
                >
                  <PhoneOff className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right Live Transcript Panel (Desktop) */}
      <aside className="hidden xl:flex xl:w-80 shrink-0 flex-col border-l border-[#202B25] bg-[#101613]">
        <div className="px-4 py-3.5 border-b border-[#202B25] flex items-center justify-between">
          <span className="font-display text-sm font-semibold text-[#EBF2EE]">
            Live Transcript
          </span>
          <span className="text-[11px] text-[#7F9187]">Saved to History</span>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {lines.length === 0 ? (
            <p className="text-xs leading-relaxed text-[#7F9187]">
              All your agents are in this room. Speak freely and <strong className="text-[#CFE0D6]">CREO Core</strong> understands what you need and orders the best specialist—or say an agent&apos;s name first (like <strong className="text-[#CFE0D6]">&ldquo;Nova&rdquo;</strong>, <strong className="text-[#CFE0D6]">&ldquo;Atlas&rdquo;</strong>, or <strong className="text-[#CFE0D6]">&ldquo;Forge&rdquo;</strong>) to call them directly.
            </p>
          ) : (
            lines.map((line) => (
              <div
                key={line.id}
                className={`rounded-2xl p-3 text-xs space-y-1.5 ${
                  line.speakerKind === 'user'
                    ? 'bg-[#21382B] text-[#EBF5EF]'
                    : line.speakerKind === 'system'
                    ? 'bg-[#151D19] text-[#8FA097] text-center'
                    : 'bg-[#171F1B] border border-[#24302A] text-[#DDE8E2]'
                }`}
              >
                {line.speakerKind !== 'system' && (
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-semibold ${
                        line.speakerKind === 'agent' ? 'text-[#5BE49B]' : 'text-[#D7F2DE]'
                      }`}
                    >
                      {line.speakerName}
                    </span>
                    <span className="font-mono text-[10px] text-[#6F8277]">{line.timestamp}</span>
                  </div>
                )}
                <p className="leading-relaxed">
                  {line.text || <span className="text-[#7F9187] italic">Thinking...</span>}
                </p>
                {line.badges && line.badges.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {line.badges.map((b) => (
                      <span
                        key={b}
                        className="rounded-full bg-[#4ADE80]/10 border border-[#4ADE80]/30 px-2 py-0.5 text-[10px] font-medium text-[#BFF5D2]"
                      >
                        {b}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={endTranscriptRef} />
        </div>
      </aside>

      {/* Mobile Transcript Drawer */}
      {showTranscriptMobile && (
        <div className="fixed inset-0 z-50 xl:hidden flex justify-end">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setShowTranscriptMobile(false)}
          />
          <aside className="relative z-10 w-80 max-w-[85vw] h-full bg-[#101613] border-l border-[#25312B] flex flex-col">
            <div className="px-4 py-3.5 border-b border-[#202B25] flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-[#EBF2EE]">
                Live Transcript
              </span>
              <button
                type="button"
                onClick={() => setShowTranscriptMobile(false)}
                className="p-1 text-[#8FA097] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {lines.length === 0 ? (
                <p className="text-xs text-[#7F9187]">No transcript yet.</p>
              ) : (
                lines.map((line) => (
                  <div
                    key={line.id}
                    className={`rounded-2xl p-3 text-xs space-y-1 ${
                      line.speakerKind === 'user'
                        ? 'bg-[#21382B] text-[#EBF5EF]'
                        : 'bg-[#171F1B] border border-[#24302A] text-[#DDE8E2]'
                    }`}
                  >
                    <div className="font-semibold text-[#5BE49B]">{line.speakerName}</div>
                    <p className="leading-relaxed">{line.text || '...'}</p>
                    {line.badges && line.badges.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {line.badges.map((b) => (
                          <span
                            key={b}
                            className="rounded-full bg-[#4ADE80]/10 border border-[#4ADE80]/30 px-2 py-0.5 text-[10px] text-[#BFF5D2]"
                          >
                            {b}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      <ChatApprovalModal
        approval={activeApproval}
        onClose={() => setActiveApproval(null)}
        onResolved={({ message }) => {
          setActiveApproval(null);
          appendLine({
            speakerKind: 'system',
            speakerName: 'Approval',
            text: message,
          });
          onActivityCompleted();
        }}
      />

      {/* ---- MASSIVE CINEMATIC "AGENTS ASSEMBLE" SPOTLIGHT OVERLAY ---- */}
      {isActiveView && assemblePhase === 'banner' && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#060B09]/85 backdrop-blur-md overflow-hidden pointer-events-auto">
          <div
            className="animate-creo-stage-flash pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(91,228,155,0.45)_0%,rgba(34,211,238,0.2)_40%,transparent_72%)]"
            aria-hidden="true"
          />
          <div
            className="animate-creo-shockwave pointer-events-none absolute h-72 w-72 rounded-full border-[#5BE49B]"
            aria-hidden="true"
          />
          <div
            className="animate-creo-shockwave pointer-events-none absolute h-72 w-72 rounded-full border-[#22D3EE]"
            style={{ animationDelay: '0.18s' }}
            aria-hidden="true"
          />
          <h2 className="animate-creo-assemble-slam relative z-10 font-display text-4xl sm:text-6xl font-black tracking-[0.22em] text-transparent bg-clip-text bg-gradient-to-r from-[#D7F2DE] via-[#5BE49B] to-[#22D3EE] drop-shadow-[0_0_40px_rgba(91,228,155,0.65)] text-center px-6">
            AGENTS ASSEMBLE
          </h2>
          <p className="relative z-10 mt-3 text-xs sm:text-sm uppercase tracking-[0.35em] text-[#A8EFC4]/80">
            Role-Ordered Deployment · {roomAgents.length} Specialists
          </p>
        </div>
      )}

      {isActiveView && assemblePhase === 'assembling' && enteringAgent && (() => {
        const tier = getRoleTierMeta(enteringAgent.agent.slug);
        return (
          <div
            key={enteringAgent.agent.id}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#050A08]/84 backdrop-blur-md overflow-hidden px-6"
          >
            {/* Full-screen energy burst flash */}
            <div
              className="animate-creo-stage-flash pointer-events-none absolute inset-0"
              style={{
                background: `radial-gradient(circle at center, ${tier.glow} 0%, transparent 62%)`,
              }}
              aria-hidden="true"
            />

            {/* Dual expanding shockwave rings */}
            <div
              className={`animate-creo-shockwave pointer-events-none absolute h-64 w-64 sm:h-80 sm:w-80 rounded-full ${tier.ring}`}
              aria-hidden="true"
            />
            <div
              className="animate-creo-shockwave pointer-events-none absolute h-64 w-64 sm:h-80 sm:w-80 rounded-full border-white/60"
              style={{ animationDelay: '0.16s' }}
              aria-hidden="true"
            />

            {/* Counter-rotating neon portal rings */}
            <div
              className={`animate-creo-portal-spin pointer-events-none absolute h-60 w-60 sm:h-72 sm:w-72 rounded-full border-2 border-dashed ${tier.ring} opacity-65`}
              aria-hidden="true"
            />
            <div
              className="animate-creo-portal-spin-reverse pointer-events-none absolute h-48 w-48 sm:h-60 sm:w-60 rounded-full border border-white/30"
              aria-hidden="true"
            />

            {/* 12 Radial neon energy sparks */}
            {SPARK_ANGLES.map((deg) => (
              <span
                key={deg}
                className="animate-creo-spark-burst pointer-events-none absolute h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_16px_rgba(91,228,155,0.95)]"
                style={{ '--spark-angle': `${deg}deg` } as React.CSSProperties}
                aria-hidden="true"
              />
            ))}

            {/* Tier & sequence counter */}
            <div
              className={`relative z-10 mb-5 rounded-full border ${tier.ring} bg-black/50 px-4 py-1 text-[11px] font-bold tracking-[0.26em] ${tier.accent}`}
            >
              {tier.label} · {enteringAgent.index + 1} / {enteringAgent.total}
            </div>

            {/* MASSIVE Slamming Agent Character */}
            <div className="relative z-10 animate-creo-hero-slam flex items-center justify-center">
              <div
                className="absolute h-48 w-48 sm:h-60 sm:w-60 rounded-full blur-3xl opacity-75"
                style={{ backgroundColor: tier.glow }}
                aria-hidden="true"
              />
              <AgentAvatar
                agent={enteringAgent.agent}
                size="xl"
                active
                className="!h-40 !w-40 sm:!h-52 sm:!w-52 relative z-10 drop-shadow-[0_0_36px_rgba(91,228,155,0.8)]"
              />
            </div>

            {/* Kinetic Nameplate with diagonal light sweep */}
            <div className="animate-creo-nameplate-rise relative z-10 mt-6 overflow-hidden rounded-2xl border border-white/15 bg-[#0C1411]/85 px-8 py-4 text-center shadow-[0_20px_60px_rgba(0,0,0,0.65)] max-w-lg w-full">
              <div
                className="animate-creo-shine-sweep pointer-events-none absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-white/30 to-transparent"
                aria-hidden="true"
              />
              <div className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                I&apos;m {enteringAgent.agent.name}
              </div>
              <div className={`mt-1 text-sm sm:text-base font-medium ${tier.accent}`}>
                The {enteringAgent.agent.roleTitle}
              </div>
            </div>

            {/* Progress bar + Skip to All control */}
            <div className="relative z-10 mt-6 flex flex-col items-center gap-3 w-full max-w-xs">
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#5BE49B] to-[#22D3EE] transition-all duration-300"
                  style={{
                    width: `${Math.round(((enteringAgent.index + 1) / enteringAgent.total) * 100)}%`,
                  }}
                />
              </div>
              <button
                type="button"
                onClick={handleSkipAssemble}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/50 px-4 py-1.5 text-xs font-medium text-white/90 hover:bg-white/15 transition-colors"
              >
                <FastForward className="w-3.5 h-3.5" />
                <span>Deploy All Now</span>
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
