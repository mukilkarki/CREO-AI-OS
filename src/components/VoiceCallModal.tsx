import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  PhoneOff,
  Loader2,
  Send,
  Hand,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { AgentAvatar } from '../lib/agentVisuals.tsx';
import { LaunchTargetCard } from './LaunchTargetCard.tsx';
import { tryOpenLaunchTarget, type LaunchTarget } from '../shared/appLauncher.ts';
import {
  base64ToAudioBlobUrl,
  containsTamilScript,
  detectLanguageFromText,
  pickBestBrowserVoice,
  type SpeechLanguagePref,
} from '../shared/tamilSpeech.ts';
import type {
  AgentDTO,
  ApprovalDTO,
  OrchestrationMode,
  WorkspaceDTO,
} from '../shared/types.ts';

interface VoiceCallModalProps {
  open: boolean;
  agent: AgentDTO | null;
  activeWorkspace: WorkspaceDTO;
  conversationId: number | null;
  mode: OrchestrationMode;
  onClose: () => void;
  onConversationCreated: (convId: number) => void;
  onTurnCompleted: (convId: number) => void;
  onApprovalCreated?: (approval: ApprovalDTO) => void;
}

type CallPhase = 'idle' | 'listening' | 'thinking' | 'speaking' | 'muted' | 'error';
type MicSensitivity = 'normal' | 'high' | 'max';

const SENSITIVITY_CONFIG: Record<
  MicSensitivity,
  { label: string; rmsThreshold: number; holdMs: number; echoOverlapMax: number }
> = {
  normal: { label: 'Normal', rmsThreshold: 0.085, holdMs: 220, echoOverlapMax: 0.45 },
  high: { label: 'High', rmsThreshold: 0.052, holdMs: 130, echoOverlapMax: 0.6 },
  max: { label: 'Max', rmsThreshold: 0.03, holdMs: 80, echoOverlapMax: 0.78 },
};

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

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' Code snippet shown in chat. ')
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
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

/**
 * Checks whether heard words are likely speaker echo of what the agent is currently saying.
 * Returns true when most heard words match the agent's recent/active spoken text.
 */
function isLikelySpeakerEcho(
  heard: string,
  agentText: string,
  overlapLimit: number
): boolean {
  const heardWords = normalizeWords(heard);
  if (heardWords.length === 0) return true;
  if (!agentText.trim()) return false;

  // Common short barge-in cues (English & Tamil/Tanglish) always interrupt immediately
  const interruptCues = /^(stop|wait|hold|hey|no|cancel|pause|excuse|listen|actually|nope|enough|quiet|ok|okay|yo|iru|nillu|podhum|sollu|நில்லு|இரு|போதும்|சொல்லு)\b/i;
  if (interruptCues.test(heard.trim())) return false;

  const agentNormalized = ` ${normalizeWords(agentText).join(' ')} `;
  let matches = 0;
  for (const w of heardWords) {
    if (agentNormalized.includes(` ${w} `)) matches += 1;
  }
  return matches / heardWords.length > overlapLimit;
}

/**
 * Detects an explicit spoken "wait" / "நில்லு" / "இரு" interrupt cue while the agent is speaking/thinking.
 * Bare "wait" stops speech and listens quietly; "wait, <follow-up>" interrupts and forwards the follow-up.
 */
function parseWaitInterrupt(
  text: string,
  agentText = ''
): { matched: boolean; remainder: string } {
  const clean = text.trim();
  const hasTamilCue = /(நில்லு|நில்|இரு|போதும்|நிறுத்து|\b(?:iru|nillu|podhum)\b)/i.test(clean);
  if (!clean || (!/\bwait\b/i.test(clean) && !hasTamilCue)) {
    return { matched: false, remainder: '' };
  }
  if (hasTamilCue && !/\bwait\b/i.test(clean)) {
    const rest = clean
      .replace(/(நில்லு|நில்|இரு|போதும்|நிறுத்து|\b(?:iru|nillu|podhum)\b)/i, '')
      .replace(/^[\s,.:;!?-]+/, '')
      .trim();
    return { matched: true, remainder: rest };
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

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Pull speakable sentence chunks out of a growing stream buffer.
 * On the very first chunk of a turn, allow flushing at a natural comma/clause
 * boundary once >= 36 chars so speech starts almost immediately.
 */
function extractSpeakableChunks(
  buffer: string,
  hasSpokenAny: boolean
): { chunks: string[]; remainder: string } {
  const chunks: string[] = [];
  let rest = buffer;
  let spokenFlag = hasSpokenAny;

  while (rest.length > 0) {
    const sentenceMatch = rest.match(/^([\s\S]*?[.!?\n]+)(?=\s|$)/);
    if (sentenceMatch && sentenceMatch[1].trim().length >= 2) {
      chunks.push(sentenceMatch[1].trim());
      rest = rest.slice(sentenceMatch[1].length).trimStart();
      spokenFlag = true;
      continue;
    }

    if (!spokenFlag && rest.length >= 36) {
      const clauseMatch = rest.match(/^([\s\S]{28,}?[,;:])\s+/);
      if (clauseMatch) {
        chunks.push(clauseMatch[1].trim());
        rest = rest.slice(clauseMatch[0].length).trimStart();
        spokenFlag = true;
        continue;
      }
    }

    break;
  }

  return { chunks, remainder: rest };
}

const SPEED_OPTIONS = [1.0, 1.1, 1.25] as const;
const SENSITIVITY_ORDER: MicSensitivity[] = ['normal', 'high', 'max'];

export const VoiceCallModal: React.FC<VoiceCallModalProps> = ({
  open,
  agent,
  activeWorkspace,
  conversationId,
  mode,
  onClose,
  onConversationCreated,
  onTurnCompleted,
  onApprovalCreated,
}) => {
  const [phase, setPhase] = useState<CallPhase>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [micSensitivity, setMicSensitivity] = useState<MicSensitivity>('high');
  const [micLevel, setMicLevel] = useState(0);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [lastUserLine, setLastUserLine] = useState('');
  const [lastAgentLine, setLastAgentLine] = useState('');
  const [liveActionNotice, setLiveActionNotice] = useState<string | null>(null);
  const [activeLaunchTarget, setActiveLaunchTarget] = useState<LaunchTarget | null>(null);
  const [callLanguage, setCallLanguage] = useState<SpeechLanguagePref>('auto');
  const [hdVoice, setHdVoice] = useState(false);
  const [typedFallback, setTypedFallback] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState('');
  const [speechRate, setSpeechRate] = useState<number>(1.04);

  const activeConvIdRef = useRef<number | null>(conversationId);
  const recognitionRef = useRef<MinimalSpeechRecognition | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const callOpenRef = useRef(open);
  const micMutedRef = useRef(micMuted);
  const speakerMutedRef = useRef(speakerMuted);
  const sensitivityRef = useRef<MicSensitivity>(micSensitivity);
  const selectedVoiceRef = useRef(selectedVoiceURI);
  const speechRateRef = useRef(speechRate);
  const voicesRef = useRef<SpeechSynthesisVoice[]>(voices);

  // Real-time audio energy monitor refs for instant hands-free barge-in
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const levelRafRef = useRef<number | null>(null);
  const energyAboveSinceRef = useRef<number | null>(null);
  const suppressWaitUntilRef = useRef(0);
  const lastLevelPaintRef = useRef<number>(0);

  const busyRef = useRef(false);
  const turnGenRef = useRef(0);
  const finalizedBufferRef = useRef('');
  const silenceTimerRef = useRef<number | null>(null);
  const resumeTimerRef = useRef<number | null>(null);

  // Track exact text currently spoken / recently spoken for echo suppression
  const agentSpokenTextRef = useRef('');
  const ttsStartedAtRef = useRef(0);
  const recognitionActiveRef = useRef(false);

  // Streaming TTS FIFO queue refs
  const speechQueueRef = useRef<string[]>([]);
  const isSpeakingRef = useRef(false);
  const streamFinishedRef = useRef(true);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const speakBufferRef = useRef('');
  const hasQueuedAnyRef = useRef(false);

  const callLanguageRef = useRef<SpeechLanguagePref>(callLanguage);
  const hdVoiceRef = useRef(hdVoice);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioUrlRef = useRef<string | null>(null);

  const sttSupported = Boolean(getSpeechRecognitionCtor());
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    activeConvIdRef.current = conversationId;
  }, [conversationId]);

  useEffect(() => {
    callOpenRef.current = open;
  }, [open]);

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  useEffect(() => {
    sensitivityRef.current = micSensitivity;
  }, [micSensitivity]);

  useEffect(() => {
    selectedVoiceRef.current = selectedVoiceURI;
  }, [selectedVoiceURI]);

  useEffect(() => {
    speechRateRef.current = speechRate;
  }, [speechRate]);

  useEffect(() => {
    voicesRef.current = voices;
  }, [voices]);

  useEffect(() => {
    speakerMutedRef.current = speakerMuted;
    if (speakerMuted) {
      stopSpeechQueue();
    }
  }, [speakerMuted]);

  useEffect(() => {
    callLanguageRef.current = callLanguage;
    if (callOpenRef.current && recognitionRef.current && !micMutedRef.current) {
      stopRecognition();
      window.setTimeout(() => ensureListening(), 80);
    }
  }, [callLanguage]);

  useEffect(() => {
    hdVoiceRef.current = hdVoice;
  }, [hdVoice]);

  // Prefer crisp low-latency local OS English voices first
  useEffect(() => {
    if (!ttsSupported) return;
    const loadVoices = () => {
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
      setSelectedVoiceURI((cur) => {
        if (cur && sorted.some((v) => v.voiceURI === cur)) return cur;
        const preferred =
          sorted.find(
            (v) =>
              /^en/i.test(v.lang) &&
              v.localService &&
              /samantha|ava|allison|aria|jenny|daniel|karen|moira|natural|neural|zira|mark|david/i.test(
                v.name
              )
          ) ??
          sorted.find((v) => /^en/i.test(v.lang) && v.localService) ??
          sorted.find((v) => /^en/i.test(v.lang)) ??
          sorted[0];
        return preferred?.voiceURI ?? '';
      });
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [ttsSupported]);

  // Call timer
  useEffect(() => {
    if (!open) {
      setElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  const clearSilenceTimer = () => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  };

  const clearResumeTimer = () => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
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
      audioCtxRef.current.close().catch(() => {
        // ignore
      });
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    setMicLevel(0);
  };

  const stopRecognition = () => {
    clearSilenceTimer();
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

  const stopSpeechQueue = () => {
    speechQueueRef.current = [];
    speakBufferRef.current = '';
    hasQueuedAnyRef.current = false;
    isSpeakingRef.current = false;
    activeUtteranceRef.current = null;
    agentSpokenTextRef.current = '';
    if (ttsAbortRef.current) {
      try {
        ttsAbortRef.current.abort();
      } catch {
        // ignore
      }
      ttsAbortRef.current = null;
    }
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.pause();
        activeAudioRef.current.src = '';
      } catch {
        // ignore
      }
      activeAudioRef.current = null;
    }
    if (activeAudioUrlRef.current) {
      try {
        URL.revokeObjectURL(activeAudioUrlRef.current);
      } catch {
        // ignore
      }
      activeAudioUrlRef.current = null;
    }
    if (ttsSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  };

  const abortActiveTurn = () => {
    turnGenRef.current += 1;
    clearResumeTimer();
    stopSpeechQueue();
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    streamFinishedRef.current = true;
    busyRef.current = false;
  };

  const cleanupAll = () => {
    abortActiveTurn();
    stopRecognition();
    stopMicMonitor();
    finalizedBufferRef.current = '';
  };

  const scheduleSendSilence = (combined: string, waitMs: number) => {
    clearSilenceTimer();
    if (!combined.trim()) return;
    silenceTimerRef.current = window.setTimeout(() => {
      if (!callOpenRef.current || busyRef.current || micMutedRef.current) return;
      const utterance = (finalizedBufferRef.current || combined).trim();
      finalizedBufferRef.current = '';
      setInterimTranscript('');
      if (utterance) {
        void sendVoiceTurn(utterance);
      }
    }, waitMs);
  };

  /**
   * Instant hands-free barge-in: cuts off the agent's voice & in-flight AI stream
   * while optionally preserving the words the user just started saying.
   */
  const triggerBargeIn = (preservedText = '') => {
    const wasActive =
      busyRef.current || isSpeakingRef.current || speechQueueRef.current.length > 0;
    if (wasActive) {
      abortActiveTurn();
    }
    energyAboveSinceRef.current = null;
    setPhase('listening');
    if (preservedText.trim()) {
      setInterimTranscript(preservedText.trim());
    }
  };

  const startMicMonitor = async () => {
    if (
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
      if (!callOpenRef.current) {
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
        if (!callOpenRef.current || !analyserRef.current) return;

        if (!micMutedRef.current) {
          analyserRef.current.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const norm = (data[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / data.length);

          // Throttle React UI pulse paint to ~20fps so audio detection runs full-speed
          if (now - lastLevelPaintRef.current > 50) {
            lastLevelPaintRef.current = now;
            setMicLevel(Math.min(1, rms * 6.5));
          }

          // Raw audio loudness never interrupts the agent — only saying "wait" (or tapping/Space) interrupts.
          energyAboveSinceRef.current = null;
        } else if (now - lastLevelPaintRef.current > 120) {
          lastLevelPaintRef.current = now;
          setMicLevel(0);
        }

        levelRafRef.current = window.requestAnimationFrame(tick);
      };

      levelRafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // If getUserMedia isn't available or denied, SpeechRecognition still provides barge-in
    }
  };

  const ensureListening = () => {
    if (!callOpenRef.current || micMutedRef.current) {
      if (micMutedRef.current) setPhase('muted');
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setPhase('idle');
      return;
    }
    if (recognitionRef.current && recognitionActiveRef.current) {
      if (!busyRef.current && !isSpeakingRef.current) {
        setPhase('listening');
      }
      return;
    }

    stopRecognition();
    setErrorMsg(null);
    finalizedBufferRef.current = '';

    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.lang =
        callLanguageRef.current === 'tamil'
          ? 'ta-IN'
          : callLanguageRef.current === 'english'
          ? 'en-IN'
          : navigator.language?.startsWith('ta')
          ? 'ta-IN'
          : 'en-IN';

      rec.onresult = (event) => {
        if (micMutedRef.current || !callOpenRef.current) return;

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

        // While the agent is speaking or thinking, only interrupt when the user says "wait"
        if (busyRef.current || isSpeakingRef.current) {
          const waitMatch = parseWaitInterrupt(freshClean, agentSpokenTextRef.current);
          if (waitMatch.matched) {
            clearSilenceTimer();
            if (waitMatch.remainder) {
              finalizedBufferRef.current = gotFinal ? waitMatch.remainder + ' ' : '';
              triggerBargeIn(waitMatch.remainder);
              scheduleSendSilence(
                waitMatch.remainder,
                gotFinal && !interim.trim() ? 550 : 760
              );
            } else {
              // Bare "wait" — stop speaking immediately and listen quietly for the user's next words
              finalizedBufferRef.current = '';
              setInterimTranscript('');
              triggerBargeIn('');
              suppressWaitUntilRef.current = Date.now() + 1400;
            }
          } else {
            // Ignore non-"wait" chatter or speaker echo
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
              gotFinal && !interim.trim() ? 520 : 760
            );
            return;
          }
        }

        setInterimTranscript(combined);
        if (combined.length > 0) {
          const waitMs = gotFinal && !interim.trim() ? 520 : 760;
          scheduleSendSilence(combined, waitMs);
        }
      };

      rec.onerror = (ev) => {
        if (ev.error === 'aborted' || ev.error === 'no-speech') return;
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setErrorMsg(
            'Microphone permission denied. Allow microphone access in your browser bar or type below.'
          );
          setPhase('error');
        } else {
          // Transient errors shouldn't kill always-on listening
          recognitionActiveRef.current = false;
        }
      };

      rec.onend = () => {
        recognitionActiveRef.current = false;
        if (callOpenRef.current && !micMutedRef.current && recognitionRef.current === rec) {
          try {
            rec.start();
            recognitionActiveRef.current = true;
          } catch {
            // ignore restart race; next turn check will restart
          }
        }
      };

      recognitionRef.current = rec;
      rec.start();
      recognitionActiveRef.current = true;
      if (!busyRef.current && !isSpeakingRef.current) {
        setPhase('listening');
      }
    } catch {
      setErrorMsg('Could not start microphone listening. Use the text input below.');
      setPhase('idle');
    }
  };

  const finishTurnIfReady = (gen: number) => {
    if (turnGenRef.current !== gen) return;
    if (!streamFinishedRef.current) return;
    if (isSpeakingRef.current || speechQueueRef.current.length > 0) return;
    busyRef.current = false;
    agentSpokenTextRef.current = '';
    clearResumeTimer();
    resumeTimerRef.current = window.setTimeout(() => {
      if (!callOpenRef.current || busyRef.current) return;
      if (micMutedRef.current) {
        setPhase('muted');
      } else {
        setPhase('listening');
        ensureListening();
      }
    }, 60);
  };

  const pumpSpeechQueue = (gen: number) => {
    if (turnGenRef.current !== gen || !callOpenRef.current) return;
    if (isSpeakingRef.current) return;

    if (speakerMutedRef.current || !ttsSupported) {
      speechQueueRef.current = [];
      finishTurnIfReady(gen);
      return;
    }

    const next = speechQueueRef.current.shift();
    if (!next) {
      finishTurnIfReady(gen);
      return;
    }

    const clean = stripMarkdownForSpeech(next);
    if (!clean) {
      pumpSpeechQueue(gen);
      return;
    }

    isSpeakingRef.current = true;
    ttsStartedAtRef.current = performance.now();
    setPhase('speaking');

    const utter = new SpeechSynthesisUtterance(clean);
    const isTamilChunk =
      callLanguageRef.current === 'tamil' || containsTamilScript(clean);
    const chosen = isTamilChunk
      ? pickBestBrowserVoice(voicesRef.current, 'ta-IN')
      : voicesRef.current.find((v) => v.voiceURI === selectedVoiceRef.current) ??
        pickBestBrowserVoice(voicesRef.current, 'en-IN');
    if (chosen) utter.voice = chosen;
    utter.lang = isTamilChunk ? 'ta-IN' : 'en-IN';
    utter.rate = isTamilChunk ? Math.min(1.0, speechRateRef.current) : speechRateRef.current;
    utter.pitch = 1.0;
    activeUtteranceRef.current = utter;

    utter.onend = () => {
      if (turnGenRef.current !== gen) return;
      activeUtteranceRef.current = null;
      isSpeakingRef.current = false;
      pumpSpeechQueue(gen);
    };

    utter.onerror = () => {
      if (turnGenRef.current !== gen) return;
      activeUtteranceRef.current = null;
      isSpeakingRef.current = false;
      pumpSpeechQueue(gen);
    };

    try {
      window.speechSynthesis.speak(utter);
    } catch {
      activeUtteranceRef.current = null;
      isSpeakingRef.current = false;
      finishTurnIfReady(gen);
    }
  };

  const enqueueSpeechChunk = (rawChunk: string, gen: number) => {
    if (turnGenRef.current !== gen || speakerMutedRef.current || !ttsSupported) return;
    const clean = stripMarkdownForSpeech(rawChunk);
    if (!clean) return;
    agentSpokenTextRef.current += ' ' + clean;
    speechQueueRef.current.push(clean);
    hasQueuedAnyRef.current = true;
    pumpSpeechQueue(gen);
  };

  const speakWithNaturalGeminiTts = async (text: string, gen: number): Promise<boolean> => {
    if (turnGenRef.current !== gen || speakerMutedRef.current || !callOpenRef.current) {
      return true;
    }
    const clean = stripMarkdownForSpeech(text).slice(0, 900);
    if (!clean) return true;

    const isTamil =
      callLanguageRef.current === 'tamil' ||
      containsTamilScript(clean) ||
      detectLanguageFromText(clean) === 'tanglish';
    const langCode: 'ta-IN' | 'en-IN' = isTamil ? 'ta-IN' : 'en-IN';

    const ctrl = new AbortController();
    ttsAbortRef.current = ctrl;
    isSpeakingRef.current = true;
    agentSpokenTextRef.current = clean;
    ttsStartedAtRef.current = performance.now();
    setPhase('speaking');

    try {
      const res = await authFetch('/api/voice/tts', {
        method: 'POST',
        signal: ctrl.signal,
        body: JSON.stringify({
          text: clean,
          language: langCode,
          voice: isTamil ? 'Kore' : 'Zephyr',
          tone: 'warm, clear, and natural on a live phone call',
        }),
      });
      if (turnGenRef.current !== gen || !callOpenRef.current || ctrl.signal.aborted) {
        return true;
      }
      if (!res.ok) return false;
      const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
      if (!data.audioBase64 || turnGenRef.current !== gen || !callOpenRef.current) {
        return false;
      }
      const url = base64ToAudioBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
      activeAudioUrlRef.current = url;
      const audio = new Audio(url);
      audio.preservesPitch = true;
      audio.playbackRate = isTamil ? Math.min(1.05, speechRateRef.current) : speechRateRef.current;
      activeAudioRef.current = audio;

      await new Promise<void>((resolve) => {
        audio.onended = () => resolve();
        audio.onerror = () => resolve();
        audio.play().catch(() => resolve());
      });
      return true;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || turnGenRef.current !== gen) {
        return true;
      }
      return false;
    } finally {
      if (activeAudioRef.current) activeAudioRef.current = null;
      if (activeAudioUrlRef.current) {
        try {
          URL.revokeObjectURL(activeAudioUrlRef.current);
        } catch {
          // ignore
        }
        activeAudioUrlRef.current = null;
      }
      if (ttsAbortRef.current === ctrl) ttsAbortRef.current = null;
      if (turnGenRef.current === gen) {
        isSpeakingRef.current = false;
      }
    }
  };

  const sendVoiceTurn = async (text: string) => {
    const cleaned = text.trim();
    if (!cleaned || !callOpenRef.current) return;

    // Allow new voice turn to seamlessly preempt any lingering speech/stream
    if (busyRef.current || isSpeakingRef.current) {
      abortActiveTurn();
    }

    const gen = ++turnGenRef.current;
    clearSilenceTimer();
    clearResumeTimer();
    busyRef.current = true;
    streamFinishedRef.current = false;
    stopSpeechQueue();
    finalizedBufferRef.current = '';
    setLastUserLine(cleaned);
    setLastAgentLine('');
    setLiveActionNotice(null);
    setActiveLaunchTarget(null);
    setInterimTranscript('');
    setErrorMsg(null);
    setPhase('thinking');

    // Keep recognition & mic monitor alive during thinking/speaking for instant barge-in!
    if (!micMutedRef.current) {
      ensureListening();
    }

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await authFetch('/api/chat/stream', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          conversationId: activeConvIdRef.current ?? undefined,
          prompt: cleaned,
          mode: 'single' as OrchestrationMode,
          selectedAgentId: agent?.id ?? null,
          voiceMode: true,
          preferredLanguage: callLanguageRef.current,
        }),
      });

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Voice call request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';
      let fullReply = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done || turnGenRef.current !== gen) break;
        sseBuffer += decoder.decode(value, { stream: true });

        const parts = sseBuffer.split(/\r?\n\r?\n/);
        sseBuffer = parts.pop() ?? '';

        for (const chunk of parts) {
          for (const line of chunk.split(/\r?\n/)) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const raw = trimmed.slice(5).trim();
            if (!raw) continue;
            try {
              const event = JSON.parse(raw);
              if (event.type === 'meta' && event.conversationId) {
                activeConvIdRef.current = event.conversationId;
                onConversationCreated(event.conversationId);
              } else if (event.type === 'agent_delta' && event.text) {
                fullReply += event.text;
                setLastAgentLine(fullReply);
                const useNaturalTts =
                  hdVoiceRef.current ||
                  callLanguageRef.current === 'tamil' ||
                  containsTamilScript(fullReply) ||
                  containsTamilScript(cleaned) ||
                  detectLanguageFromText(cleaned) === 'tanglish';
                if (!useNaturalTts) {
                  speakBufferRef.current += event.text;
                  const { chunks, remainder } = extractSpeakableChunks(
                    speakBufferRef.current,
                    hasQueuedAnyRef.current
                  );
                  speakBufferRef.current = remainder;
                  for (const c of chunks) {
                    enqueueSpeechChunk(c, gen);
                  }
                }
              } else if (event.type === 'agent_done') {
                if (event.content && !fullReply) {
                  fullReply = event.content;
                }
                setLastAgentLine(fullReply || event.content || '');
              } else if (event.type === 'launch_target' && event.target) {
                const target = event.target as LaunchTarget;
                setActiveLaunchTarget(target);
                setLiveActionNotice(`Opening ${target.name}`);
                tryOpenLaunchTarget(target);
              } else if (event.type === 'integration_used' && event.label) {
                setLiveActionNotice(`Live data: ${event.label}`);
              } else if (event.type === 'action_executed' && event.summary) {
                setLiveActionNotice(event.summary);
              } else if (event.type === 'approval_created' && event.approval) {
                onApprovalCreated?.(event.approval as ApprovalDTO);
              } else if (event.type === 'error') {
                throw new Error(event.message || 'Agent error during voice call.');
              }
            } catch (e) {
              if (e instanceof Error && e.message.includes('Agent error')) throw e;
            }
          }
        }
      }

      if (turnGenRef.current !== gen) return;

      const finalSpokenText = fullReply.trim();
      const shouldUseGeminiTts =
        !speakerMutedRef.current &&
        finalSpokenText.length > 0 &&
        !hasQueuedAnyRef.current &&
        (hdVoiceRef.current ||
          callLanguageRef.current === 'tamil' ||
          containsTamilScript(finalSpokenText) ||
          containsTamilScript(cleaned) ||
          detectLanguageFromText(cleaned) === 'tanglish');

      if (shouldUseGeminiTts) {
        const played = await speakWithNaturalGeminiTts(finalSpokenText, gen);
        if (!played && turnGenRef.current === gen) {
          enqueueSpeechChunk(finalSpokenText, gen);
        }
      } else {
        const tail = speakBufferRef.current.trim();
        speakBufferRef.current = '';
        if (tail) {
          enqueueSpeechChunk(tail, gen);
        } else if (!hasQueuedAnyRef.current && finalSpokenText) {
          enqueueSpeechChunk(finalSpokenText, gen);
        }
      }

      streamFinishedRef.current = true;
      if (activeConvIdRef.current) {
        onTurnCompleted(activeConvIdRef.current);
      }
      finishTurnIfReady(gen);
    } catch (err) {
      if (turnGenRef.current !== gen || controller.signal.aborted) return;
      streamFinishedRef.current = true;
      busyRef.current = false;
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach agent.');
      setPhase('error');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  };

  // Start call on open, cleanup on close
  useEffect(() => {
    if (!open) {
      cleanupAll();
      return;
    }
    setMicMuted(false);
    micMutedRef.current = false;
    setSpeakerMuted(false);
    setLastUserLine('');
    setLastAgentLine('');
    setActiveLaunchTarget(null);
    setLiveActionNotice(null);
    setInterimTranscript('');
    setErrorMsg(null);
    if (sttSupported) {
      const timer = window.setTimeout(() => {
        ensureListening();
        void startMicMonitor();
      }, 120);
      return () => {
        window.clearTimeout(timer);
        cleanupAll();
      };
    }
    setPhase('idle');
    return () => cleanupAll();
  }, [open, agent?.id]);

  // Spacebar barge-in shortcut
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        (e.target as HTMLElement | null)?.tagName !== 'INPUT' &&
        (e.target as HTMLElement | null)?.tagName !== 'SELECT' &&
        (e.target as HTMLElement | null)?.tagName !== 'TEXTAREA'
      ) {
        if (phase === 'speaking' || phase === 'thinking') {
          e.preventDefault();
          handleInterrupt();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, phase]);

  const handleToggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    micMutedRef.current = next;
    if (next) {
      stopRecognition();
      if (!busyRef.current) setPhase('muted');
    } else {
      ensureListening();
      void startMicMonitor();
    }
  };

  const handleInterrupt = () => {
    finalizedBufferRef.current = '';
    setInterimTranscript('');
    setMicMuted(false);
    micMutedRef.current = false;
    triggerBargeIn();
    ensureListening();
    void startMicMonitor();
  };

  const handleEndCall = () => {
    cleanupAll();
    onClose();
  };

  const handleTypedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const txt = typedFallback.trim();
    if (!txt) return;
    setTypedFallback('');
    void sendVoiceTurn(txt);
  };

  const cycleSensitivity = () => {
    const idx = SENSITIVITY_ORDER.indexOf(micSensitivity);
    setMicSensitivity(SENSITIVITY_ORDER[(idx + 1) % SENSITIVITY_ORDER.length]);
  };

  if (!open) return null;

  const statusText =
    phase === 'listening'
      ? 'Listening live — speak anytime'
      : phase === 'thinking'
      ? 'Replying — say "wait" to interrupt'
      : phase === 'speaking'
      ? 'Speaking — say "wait" to interrupt'
      : phase === 'muted'
      ? 'Microphone muted'
      : phase === 'error'
      ? 'Call issue'
      : sttSupported
      ? 'Ready'
      : 'Browser voice input unavailable — type to speak';

  void mode;

  const orbScale = micMuted ? 1 : 1 + micLevel * 0.28;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Voice call with ${agent?.name || 'CREO Agent'}`}
    >
      <div className="w-full max-w-md rounded-3xl border border-[#2D3E34] bg-[#111714] p-7 shadow-2xl flex flex-col items-center text-center gap-5">
        {/* Call Metadata */}
        <div className="w-full flex items-center justify-between gap-2 text-xs text-[#8FA097]">
          <span>Voice Call · Auto Tamil &amp; App Open</span>
          <span className="font-mono tabular-nums">{formatDuration(elapsedSec)}</span>
        </div>

        {/* Language & HD Natural Voice Switcher */}
        <div className="w-full flex flex-wrap items-center justify-center gap-2">
          <div className="inline-flex items-center rounded-full border border-[#28352E] bg-[#18201C] p-0.5">
            {(
              [
                { id: 'auto', label: 'Auto' },
                { id: 'tamil', label: 'தமிழ்' },
                { id: 'english', label: 'EN' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCallLanguage(opt.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  callLanguage === opt.id
                    ? 'bg-[#21382B] text-[#5BE49B]'
                    : 'text-[#8FA097] hover:text-[#EBF2EE]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setHdVoice((v) => !v)}
            title="Use natural studio voice for English too (Tamil always uses natural voice)"
            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
              hdVoice
                ? 'border-[#4ADE80]/50 bg-[#21382B] text-[#5BE49B]'
                : 'border-[#28352E] bg-[#18201C] text-[#8FA097] hover:text-[#EBF2EE]'
            }`}
          >
            HD Voice {hdVoice ? 'On' : 'Auto'}
          </button>
        </div>

        {/* Interactive Avatar Orb with live mic energy ring */}
        <button
          type="button"
          onClick={handleInterrupt}
          title="Tap to interrupt and speak"
          className="relative flex items-center justify-center my-3 focus:outline-none"
        >
          {!micMuted && (
            <span
              style={{ transform: `scale(${orbScale})` }}
              className={`absolute h-28 w-28 rounded-full border-2 transition-transform duration-75 ${
                phase === 'speaking'
                  ? 'border-[#4ADE80]/70 bg-[#4ADE80]/10'
                  : 'border-[#7EEBA9]/55 bg-[#7EEBA9]/10'
              }`}
            />
          )}
          {(phase === 'listening' || phase === 'speaking') && (
            <span
              className={`absolute h-32 w-32 rounded-full opacity-20 animate-ping ${
                phase === 'speaking' ? 'bg-[#4ADE80]' : 'bg-[#7EEBA9]'
              }`}
            />
          )}
          <div className="relative z-10 flex h-28 w-28 items-center justify-center rounded-full border-2 border-[#22D3EE]/40 bg-[#0F171A]/90">
            <AgentAvatar
              agent={agent}
              size="xl"
              mood={phase === 'thinking' ? 'thinking' : 'default'}
              active={phase === 'speaking'}
              className="!w-24 !h-24"
            />
          </div>
        </button>

        {/* Agent Title & Live Phase */}
        <div className="w-full">
          <h2 className="font-display text-xl font-semibold text-[#EBF2EE]">
            {agent?.name || 'CREO Agent'}
          </h2>
          <p className="text-xs text-[#8FA097] mt-0.5">
            {agent?.roleTitle || 'Orchestrator & Chief of Staff'}
          </p>
          <div className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#5BE49B]">
            {phase === 'thinking' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{statusText}</span>
          </div>

          {/* Live Mic Sensitivity Bar */}
          {!micMuted && (
            <div className="mt-3 flex items-center justify-center gap-2">
              <div className="h-1.5 w-32 rounded-full bg-[#1E2823] overflow-hidden">
                <div
                  style={{ width: `${Math.max(4, Math.round(micLevel * 100))}%` }}
                  className="h-full rounded-full bg-[#5BE49B] transition-[width] duration-75"
                />
              </div>
              <button
                type="button"
                onClick={cycleSensitivity}
                title="Adjust microphone interrupt sensitivity"
                className="rounded-full border border-[#28352E] bg-[#18201C] px-2.5 py-0.5 text-[11px] font-medium text-[#CFE0D6] hover:border-[#4ADE80]/50"
              >
                Mic: {SENSITIVITY_CONFIG[micSensitivity].label}
              </button>
            </div>
          )}
        </div>

        {/* Live Transcript Preview */}
        <div className="w-full min-h-[88px] max-h-[145px] overflow-y-auto rounded-2xl border border-[#24302A] bg-[#0C110F] px-4 py-3 text-left text-xs space-y-2">
          {interimTranscript ? (
            <p className="text-[#D7F2DE]">
              <span className="text-[#7F9187]">You: </span>
              {interimTranscript}
            </p>
          ) : lastUserLine ? (
            <p className="text-[#CBDAD1]">
              <span className="text-[#7F9187]">You: </span>
              {lastUserLine}
            </p>
          ) : (
            <p className="text-[#6F8277]">
              {sttSupported
                ? 'Speak anytime. While I am talking, say "wait" to interrupt and I will stop immediately and listen.'
                : 'Type a message below to hear the agent reply out loud.'}
            </p>
          )}
          {liveActionNotice && (
            <div className="inline-flex items-center rounded-full border border-[#4ADE80]/35 bg-[#4ADE80]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#BFF5D2]">
              {liveActionNotice}
            </div>
          )}
          {activeLaunchTarget && (
            <div className="pt-1">
              <LaunchTargetCard target={activeLaunchTarget} compact />
            </div>
          )}
          {lastAgentLine && (
            <p className="text-[#EBF2EE] leading-relaxed">
              <span className="text-[#5BE49B] font-medium">{agent?.name || 'CREO'}: </span>
              {stripMarkdownForSpeech(lastAgentLine)}
            </p>
          )}
        </div>

        {errorMsg && (
          <div className="w-full rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Voice Selector & Speed */}
        {voices.length > 0 && (
          <div className="w-full flex items-center gap-2 text-xs text-[#8FA097]">
            <label htmlFor="voice-select" className="shrink-0">
              Voice
            </label>
            <select
              id="voice-select"
              value={selectedVoiceURI}
              onChange={(e) => setSelectedVoiceURI(e.target.value)}
              className="flex-1 min-w-0 rounded-full border border-[#28352E] bg-[#18201C] px-3 py-1.5 text-xs text-[#EBF2EE]"
            >
              {voices.slice(0, 24).map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} {v.localService ? '· Fast' : ''} ({v.lang})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                const idx = SPEED_OPTIONS.findIndex((r) => Math.abs(r - speechRate) < 0.05);
                const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
                setSpeechRate(next);
              }}
              title="Change speaking speed"
              className="shrink-0 rounded-full border border-[#28352E] bg-[#18201C] px-2.5 py-1.5 font-mono text-[11px] text-[#CFE0D6] hover:border-[#4ADE80]/40"
            >
              {speechRate.toFixed(1)}x
            </button>
          </div>
        )}

        {/* Type-to-speak fallback / quick input */}
        <form onSubmit={handleTypedSubmit} className="w-full flex items-center gap-2">
          <input
            value={typedFallback}
            onChange={(e) => setTypedFallback(e.target.value)}
            placeholder="Or type to speak..."
            className="flex-1 rounded-full border border-[#28352E] bg-[#18201C] px-3.5 py-2 text-xs text-[#EBF2EE] placeholder:text-[#788A80]"
          />
          <button
            type="submit"
            disabled={!typedFallback.trim() || phase === 'thinking'}
            aria-label="Send spoken turn"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#D7F2DE] text-[#0C1A12] disabled:opacity-40"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>

        {/* Call Controls */}
        <div className="w-full flex items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleToggleMic}
            title={micMuted ? 'Unmute microphone' : 'Mute microphone'}
            aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
            className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
              micMuted
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                : 'border-[#2C3A32] bg-[#1A241E] text-[#EBF2EE] hover:bg-[#233229]'
            }`}
          >
            {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={handleInterrupt}
            title="Interrupt & speak now (Space)"
            aria-label="Interrupt and speak now"
            className="flex h-12 w-12 items-center justify-center rounded-full border border-[#2C3A32] bg-[#1A241E] text-[#7EEBA9] hover:bg-[#233229] transition-colors"
          >
            <Hand className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setSpeakerMuted((v) => !v)}
            title={speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
            aria-label={speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
            className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
              speakerMuted
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                : 'border-[#2C3A32] bg-[#1A241E] text-[#EBF2EE] hover:bg-[#233229]'
            }`}
          >
            {speakerMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={handleEndCall}
            title="End voice call"
            aria-label="End voice call"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-500 text-white hover:bg-rose-400 transition-colors"
          >
            <PhoneOff className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
