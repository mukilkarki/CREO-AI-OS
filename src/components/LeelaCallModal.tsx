import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  PhoneOff,
  Hand,
  Loader2,
  Send,
  Sparkles,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { LaunchTargetCard } from './LaunchTargetCard.tsx';
import { tryOpenLaunchTarget, type LaunchTarget } from '../shared/appLauncher.ts';
import { containsTamilScript, detectLanguageFromText } from '../shared/tamilSpeech.ts';
import {
  LEELA_VOICE_PRESETS,
  cleanLeelaTextForSpeech,
  getLeelaSticker,
  type LeelaLanguage,
  type LeelaMessageDTO,
  type LeelaStickerKey,
  type LeelaVoicePresetId,
} from '../shared/leela.ts';
import type { ProfileDTO, WorkspaceDTO } from '../shared/types.ts';

interface LeelaCallModalProps {
  open: boolean;
  profile: ProfileDTO;
  activeWorkspace: WorkspaceDTO;
  language: LeelaLanguage;
  voicePreset: LeelaVoicePresetId;
  onLanguageChange: (lang: LeelaLanguage) => void;
  onVoicePresetChange: (preset: LeelaVoicePresetId) => void;
  onClose: () => void;
  onTurnMessages: (userMsg: LeelaMessageDTO, replyMsg: LeelaMessageDTO) => void;
}

type CallPhase = 'starting' | 'listening' | 'thinking' | 'speaking' | 'muted' | 'error';
type MicSensitivity = 'normal' | 'high' | 'max';

const SENSITIVITY_CONFIG: Record<
  MicSensitivity,
  { label: string; rmsThreshold: number; holdMs: number; echoOverlapMax: number }
> = {
  normal: { label: 'Normal', rmsThreshold: 0.08, holdMs: 200, echoOverlapMax: 0.48 },
  high: { label: 'High', rmsThreshold: 0.048, holdMs: 120, echoOverlapMax: 0.62 },
  max: { label: 'Max', rmsThreshold: 0.028, holdMs: 75, echoOverlapMax: 0.78 },
};

const SENSITIVITY_ORDER: MicSensitivity[] = ['normal', 'high', 'max'];
const SPEED_OPTIONS = [0.95, 1.0, 1.1] as const;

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

type SpeechCtor = new () => MinimalSpeechRecognition;

function getSpeechCtor(): SpeechCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function normalizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

function isLikelySpeakerEcho(heard: string, leelaText: string, overlapLimit: number): boolean {
  const heardWords = normalizeWords(heard);
  if (heardWords.length === 0) return true;
  if (!leelaText.trim()) return false;

  // Immediate English & Tamil/Tanglish barge-in cues always interrupt Leela
  const interruptCues =
    /^(stop|wait|hold|hey|leela|no|listen|pause|actually|ok|okay|yo|illa|nillu|podhum|sollu|seri|one\s*sec|iru|நில்லு|இரு|போதும்|சொல்லு)\b/i;
  if (interruptCues.test(heard.trim())) return false;

  const spokenNorm = ` ${normalizeWords(leelaText).join(' ')} `;
  let matches = 0;
  for (const w of heardWords) {
    if (spokenNorm.includes(` ${w} `)) matches += 1;
  }
  return matches / heardWords.length > overlapLimit;
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

function greetingForLanguage(lang: LeelaLanguage, name?: string | null): {
  text: string;
  emotion: string;
  sticker: LeelaStickerKey;
} {
  const first = name?.trim().split(/\s+/)[0];
  if (lang === 'tamil') {
    return {
      text: first
        ? `ஹேய் ${first}! நான் தான் லீலா. இன்னைக்கு நாள் எப்படி போச்சு?`
        : 'ஹேய்! நான் தான் லீலா. இன்னைக்கு நாள் எப்படி போச்சு?',
      emotion: 'happy',
      sticker: 'intro',
    };
  }
  if (lang === 'english') {
    return {
      text: first
        ? `Hey ${first}! It's Leela. How's your day going?`
        : "Hey! It's Leela. How's your day going?",
      emotion: 'happy',
      sticker: 'intro',
    };
  }
  return {
    text: first
      ? `Heyyy ${first}! Naan dhaan Leela. Today day epdi pochu?`
      : 'Heyyy! Naan dhaan Leela. Today day epdi pochu?',
    emotion: 'happy',
    sticker: 'intro',
  };
}

export const LeelaCallModal: React.FC<LeelaCallModalProps> = ({
  open,
  profile,
  activeWorkspace,
  language,
  voicePreset,
  onLanguageChange,
  onVoicePresetChange,
  onClose,
  onTurnMessages,
}) => {
  const [phase, setPhase] = useState<CallPhase>('starting');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [sensitivity, setSensitivity] = useState<MicSensitivity>('high');
  const [speechRate, setSpeechRate] = useState<number>(1.0);
  const [micLevel, setMicLevel] = useState(0);

  const [stickerKey, setStickerKey] = useState<LeelaStickerKey>('intro');
  const [emotion, setEmotion] = useState<string>('happy');
  const [interimText, setInterimText] = useState('');
  const [lastUserLine, setLastUserLine] = useState('');
  const [lastLeelaLine, setLastLeelaLine] = useState('');
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [activeLaunchTarget, setActiveLaunchTarget] = useState<LaunchTarget | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [typedText, setTypedText] = useState('');
  const [interruptedFlash, setInterruptedFlash] = useState(false);

  // Latest-state refs for real-time audio/speech callbacks
  const openRef = useRef(open);
  const micMutedRef = useRef(micMuted);
  const speakerMutedRef = useRef(speakerMuted);
  const sensitivityRef = useRef<MicSensitivity>(sensitivity);
  const speechRateRef = useRef<number>(speechRate);
  const languageRef = useRef<LeelaLanguage>(language);
  const voicePresetRef = useRef<LeelaVoicePresetId>(voicePreset);
  const phaseRef = useRef<CallPhase>(phase);

  const recognitionRef = useRef<MinimalSpeechRecognition | null>(null);
  const recognitionActiveRef = useRef(false);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const energyAboveSinceRef = useRef<number | null>(null);
  const lastLevelPaintRef = useRef<number>(0);

  const chatAbortRef = useRef<AbortController | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioUrlRef = useRef<string | null>(null);

  const turnGenRef = useRef(0);
  const busyRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const ttsStartedAtRef = useRef(0);
  const leelaSpokenTextRef = useRef('');
  const finalizedBufferRef = useRef('');
  const silenceTimerRef = useRef<number | null>(null);
  const resumeTimerRef = useRef<number | null>(null);
  const interruptFlashTimerRef = useRef<number | null>(null);

  const sttSupported = Boolean(getSpeechCtor());
  const browserTtsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  useEffect(() => {
    speakerMutedRef.current = speakerMuted;
  }, [speakerMuted]);

  useEffect(() => {
    sensitivityRef.current = sensitivity;
  }, [sensitivity]);

  useEffect(() => {
    speechRateRef.current = speechRate;
    if (activeAudioRef.current) {
      activeAudioRef.current.playbackRate = speechRate;
    }
  }, [speechRate]);

  useEffect(() => {
    languageRef.current = language;
    if (recognitionActiveRef.current && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // restart loop picks up new lang
      }
    }
  }, [language]);

  useEffect(() => {
    voicePresetRef.current = voicePreset;
  }, [voicePreset]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // Call duration timer
  useEffect(() => {
    if (!open) {
      setElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  const stopAllAudio = () => {
    try {
      ttsAbortRef.current?.abort();
    } catch {
      // ignore
    }
    ttsAbortRef.current = null;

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
    if (browserTtsSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    isSpeakingRef.current = false;
  };

  const clearTimers = () => {
    if (silenceTimerRef.current) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (resumeTimerRef.current) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    if (interruptFlashTimerRef.current) {
      window.clearTimeout(interruptFlashTimerRef.current);
      interruptFlashTimerRef.current = null;
    }
  };

  const stopEnergyMonitor = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    energyAboveSinceRef.current = null;
    analyserRef.current = null;
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  };

  const stopRecognition = () => {
    recognitionActiveRef.current = false;
    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  };

  const interruptLeela = (showReaction = true) => {
    const wasBusy = busyRef.current || isSpeakingRef.current;
    turnGenRef.current += 1;
    busyRef.current = false;

    try {
      chatAbortRef.current?.abort();
    } catch {
      // ignore
    }
    chatAbortRef.current = null;

    stopAllAudio();
    finalizedBufferRef.current = '';
    setErrorMsg(null);

    if (openRef.current) {
      if (micMutedRef.current) {
        setPhase('muted');
      } else {
        setPhase('listening');
      }
      if (wasBusy && showReaction) {
        setStickerKey('surprised');
        setEmotion('listening');
        setInterruptedFlash(true);
        if (interruptFlashTimerRef.current) window.clearTimeout(interruptFlashTimerRef.current);
        interruptFlashTimerRef.current = window.setTimeout(() => {
          setInterruptedFlash(false);
          if (openRef.current && !isSpeakingRef.current && !busyRef.current) {
            setStickerKey('curious');
          }
        }, 650);
      } else if (wasBusy) {
        setStickerKey('curious');
        setEmotion('listening');
      }
    }
  };

  const speakWithBrowserFallback = (text: string, gen: number): Promise<void> =>
    new Promise((resolve) => {
      if (!browserTtsSupported || speakerMutedRef.current || gen !== turnGenRef.current) {
        resolve();
        return;
      }
      const clean = cleanLeelaTextForSpeech(text);
      if (!clean) {
        resolve();
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(clean);
        const voices = window.speechSynthesis.getVoices();
        const lang = languageRef.current;
        const isTamil = lang === 'tamil' || containsTamilScript(clean);
        const preferred =
          (isTamil
            ? voices.find((v) => /ta[-_]IN/i.test(v.lang))
            : voices.find(
                (v) =>
                  /en[-_]IN/i.test(v.lang) &&
                  /female|neerja|heera|veena|lekha|priya|aditi|google/i.test(v.name)
              )) ??
          voices.find((v) =>
            /female|samantha|zira|aria|karen|veena|lekha|neerja|heera|google.*english/i.test(
              v.name
            )
          ) ??
          voices.find((v) => (isTamil ? /^ta/i : /^en/i).test(v.lang));
        if (preferred) utter.voice = preferred;
        utter.lang = isTamil ? 'ta-IN' : 'en-IN';
        utter.rate = speechRateRef.current;
        utter.pitch = 1.1;
        utter.onend = () => resolve();
        utter.onerror = () => resolve();
        isSpeakingRef.current = true;
        ttsStartedAtRef.current = Date.now();
        window.speechSynthesis.speak(utter);
      } catch {
        resolve();
      }
    });

  const speakLeela = async (params: {
    text: string;
    emotion: string;
    sticker: LeelaStickerKey;
    gen: number;
  }) => {
    const { text, emotion: replyEmotion, sticker: replySticker, gen } = params;
    if (gen !== turnGenRef.current || !openRef.current) return;

    leelaSpokenTextRef.current = text;
    setLastLeelaLine(text);
    setStickerKey(replySticker);
    setEmotion(replyEmotion);
    setVoiceNote(null);

    if (speakerMutedRef.current) {
      // Hold reaction briefly without audio
      setPhase(micMutedRef.current ? 'muted' : 'listening');
      busyRef.current = false;
      return;
    }

    setPhase('speaking');
    isSpeakingRef.current = true;
    ttsStartedAtRef.current = Date.now();

    const ttsCtrl = new AbortController();
    ttsAbortRef.current = ttsCtrl;

    let playedGemini = false;
    try {
      const res = await authFetch('/api/leela/tts', {
        method: 'POST',
        signal: ttsCtrl.signal,
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          text,
          emotion: replyEmotion,
          language:
            containsTamilScript(text) || detectLanguageFromText(text) === 'tanglish'
              ? 'tamil'
              : languageRef.current,
          voicePreset: voicePresetRef.current,
        }),
      });
      if (gen !== turnGenRef.current || !openRef.current) return;

      if (res.ok) {
        const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
        if (data.audioBase64 && gen === turnGenRef.current && openRef.current) {
          const url = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
          activeAudioUrlRef.current = url;
          const audio = new Audio(url);
          audio.preservesPitch = true;
          audio.playbackRate = speechRateRef.current;
          activeAudioRef.current = audio;

          await new Promise<void>((resolve) => {
            audio.onended = () => resolve();
            audio.onerror = () => resolve();
            ttsStartedAtRef.current = Date.now();
            audio.play().catch(() => resolve());
          });
          playedGemini = true;
        }
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || gen !== turnGenRef.current) {
        return;
      }
    } finally {
      if (activeAudioRef.current) {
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
      if (ttsAbortRef.current === ttsCtrl) {
        ttsAbortRef.current = null;
      }
    }

    if (gen !== turnGenRef.current || !openRef.current) return;

    if (!playedGemini) {
      setVoiceNote('Using device voice right now');
      await speakWithBrowserFallback(text, gen);
    }

    if (gen === turnGenRef.current && openRef.current) {
      isSpeakingRef.current = false;
      busyRef.current = false;
      setPhase(micMutedRef.current ? 'muted' : 'listening');
    }
  };

  const sendVoiceTurn = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || !openRef.current) return;

    // Interrupt anything currently playing
    interruptLeela(false);

    const gen = turnGenRef.current;
    busyRef.current = true;
    setInterimText('');
    setLastUserLine(clean);
    setActiveLaunchTarget(null);
    setErrorMsg(null);
    setStickerKey('curious');
    setEmotion('thinking');
    setPhase('thinking');

    const ctrl = new AbortController();
    chatAbortRef.current = ctrl;

    try {
      const res = await authFetch('/api/leela/chat', {
        method: 'POST',
        signal: ctrl.signal,
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          text: clean,
          language: languageRef.current,
          voiceMode: true,
        }),
      });
      if (gen !== turnGenRef.current || !openRef.current) return;

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Leela could not reply right now.');
      }

      const userMsg = data.userMessage as LeelaMessageDTO;
      const replyMsg = data.replyMessage as LeelaMessageDTO;
      if (data.launchTarget && typeof data.launchTarget === 'object') {
        const target = data.launchTarget as LaunchTarget;
        setActiveLaunchTarget(target);
        tryOpenLaunchTarget(target);
      }
      onTurnMessages(userMsg, replyMsg);

      await speakLeela({
        text: replyMsg.content,
        emotion: replyMsg.emotion || 'caring',
        sticker: replyMsg.sticker || 'caring',
        gen,
      });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || gen !== turnGenRef.current) return;
      busyRef.current = false;
      isSpeakingRef.current = false;
      setStickerKey('sorry');
      setEmotion('sorry');
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong.');
      setPhase('error');
    } finally {
      if (chatAbortRef.current === ctrl) {
        chatAbortRef.current = null;
      }
    }
  };

  const sendVoiceTurnRef = useRef(sendVoiceTurn);
  sendVoiceTurnRef.current = sendVoiceTurn;

  const startEnergyMonitor = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!openRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.55;
      source.connect(analyser);
      analyserRef.current = analyser;

      const buffer = new Uint8Array(analyser.fftSize);
      const tick = () => {
        if (!openRef.current || !analyserRef.current) return;
        analyserRef.current.getByteTimeDomainData(buffer);
        let sum = 0;
        for (let i = 0; i < buffer.length; i += 1) {
          const v = (buffer[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / buffer.length);
        const now = performance.now();

        if (now - lastLevelPaintRef.current > 60) {
          lastLevelPaintRef.current = now;
          setMicLevel(micMutedRef.current ? 0 : Math.min(1, rms * 5.2));
        }

        // Instant hands-free energy barge-in when Leela is speaking
        if (isSpeakingRef.current && !micMutedRef.current) {
          const cfg = SENSITIVITY_CONFIG[sensitivityRef.current];
          const sinceStart = Date.now() - ttsStartedAtRef.current;
          if (sinceStart > 260 && rms >= cfg.rmsThreshold) {
            if (!energyAboveSinceRef.current) {
              energyAboveSinceRef.current = now;
            } else if (now - energyAboveSinceRef.current >= cfg.holdMs) {
              energyAboveSinceRef.current = null;
              interruptLeela(true);
            }
          } else {
            energyAboveSinceRef.current = null;
          }
        } else {
          energyAboveSinceRef.current = null;
        }

        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // Microphone permission denied or unavailable; typed bar still works
    }
  };

  const startRecognitionLoop = () => {
    const Ctor = getSpeechCtor();
    if (!Ctor || !openRef.current || micMutedRef.current) return;

    stopRecognition();
    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.lang = languageRef.current === 'tamil' ? 'ta-IN' : 'en-IN';

      rec.onresult = (ev) => {
        if (!openRef.current || micMutedRef.current) return;
        let interim = '';
        let newlyFinal = '';

        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const result = ev.results[i];
          const text = result?.[0]?.transcript?.trim() ?? '';
          if (!text) continue;
          if (result.isFinal) {
            newlyFinal += (newlyFinal ? ' ' : '') + text;
          } else {
            interim += (interim ? ' ' : '') + text;
          }
        }

        const heard = (newlyFinal || interim).trim();
        if (!heard) return;

        // If Leela is speaking, ignore speaker echo — interrupt immediately on real user speech
        if (isSpeakingRef.current) {
          const cfg = SENSITIVITY_CONFIG[sensitivityRef.current];
          if (isLikelySpeakerEcho(heard, leelaSpokenTextRef.current, cfg.echoOverlapMax)) {
            return;
          }
          interruptLeela(true);
        } else if (busyRef.current && phaseRef.current === 'thinking') {
          // Allow user to correct / rephrase mid-think
          interruptLeela(true);
        }

        if (newlyFinal) {
          finalizedBufferRef.current = `${finalizedBufferRef.current} ${newlyFinal}`.trim();
        }
        setInterimText(`${finalizedBufferRef.current} ${interim}`.trim());

        if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
        const debounceMs = newlyFinal ? 680 : 1200;
        silenceTimerRef.current = window.setTimeout(() => {
          const toSend = `${finalizedBufferRef.current} ${newlyFinal ? '' : interim}`.trim();
          finalizedBufferRef.current = '';
          if (toSend.length >= 2 && openRef.current && !micMutedRef.current) {
            void sendVoiceTurnRef.current(toSend);
          }
        }, debounceMs);
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setErrorMsg('Microphone permission was blocked. Allow mic access or type below.');
          return;
        }
      };

      rec.onend = () => {
        recognitionActiveRef.current = false;
        if (!openRef.current || micMutedRef.current) return;
        if (resumeTimerRef.current) window.clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = window.setTimeout(() => {
          if (openRef.current && !micMutedRef.current) {
            startRecognitionLoop();
          }
        }, 180);
      };

      recognitionRef.current = rec;
      recognitionActiveRef.current = true;
      rec.start();
    } catch {
      recognitionActiveRef.current = false;
    }
  };

  // Lifecycle when call opens/closes
  useEffect(() => {
    if (!open) {
      turnGenRef.current += 1;
      clearTimers();
      stopRecognition();
      stopEnergyMonitor();
      stopAllAudio();
      try {
        chatAbortRef.current?.abort();
      } catch {
        // ignore
      }
      busyRef.current = false;
      return;
    }

    setMicMuted(false);
    setSpeakerMuted(false);
    setErrorMsg(null);
    setVoiceNote(null);
    setInterimText('');
    setLastUserLine('');
    setActiveLaunchTarget(null);
    setTypedText('');
    setPhase('starting');

    const greet = greetingForLanguage(languageRef.current, profile.displayName);
    setStickerKey(greet.sticker);
    setEmotion(greet.emotion);
    setLastLeelaLine(greet.text);

    const gen = ++turnGenRef.current;
    void startEnergyMonitor();
    startRecognitionLoop();
    void speakLeela({
      text: greet.text,
      emotion: greet.emotion,
      sticker: greet.sticker,
      gen,
    });

    return () => {
      turnGenRef.current += 1;
      clearTimers();
      stopRecognition();
      stopEnergyMonitor();
      stopAllAudio();
      try {
        chatAbortRef.current?.abort();
      } catch {
        // ignore
      }
      busyRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Spacebar interrupts Leela immediately during a call
  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      if (ev.code === 'Space' && !inInput) {
        if (isSpeakingRef.current || busyRef.current) {
          ev.preventDefault();
          interruptLeela(true);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const sticker = getLeelaSticker(stickerKey);

  const toggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    micMutedRef.current = next;
    if (next) {
      stopRecognition();
      setInterimText('');
      if (!isSpeakingRef.current && !busyRef.current) setPhase('muted');
    } else {
      startRecognitionLoop();
      if (!isSpeakingRef.current && !busyRef.current) setPhase('listening');
    }
  };

  const toggleSpeaker = () => {
    const next = !speakerMuted;
    setSpeakerMuted(next);
    speakerMutedRef.current = next;
    if (next && isSpeakingRef.current) {
      stopAllAudio();
      busyRef.current = false;
      setPhase(micMutedRef.current ? 'muted' : 'listening');
    }
  };

  const handleCycleSensitivity = () => {
    const idx = SENSITIVITY_ORDER.indexOf(sensitivity);
    setSensitivity(SENSITIVITY_ORDER[(idx + 1) % SENSITIVITY_ORDER.length]);
  };

  const handleCycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(speechRate as (typeof SPEED_OPTIONS)[number]);
    setSpeechRate(SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length]);
  };

  const phaseLabel =
    phase === 'starting'
      ? 'Connecting…'
      : phase === 'speaking'
      ? `Speaking · ${emotion}`
      : phase === 'thinking'
      ? 'Thinking…'
      : phase === 'muted'
      ? 'Mic muted'
      : phase === 'error'
      ? 'Oops, try again'
      : interruptedFlash
      ? 'Listening to you!'
      : 'Listening…';

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-gradient-to-b from-[#211333] via-[#130D1E] to-[#0B0810] text-[#F6EFFD]">
      {/* Top call bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-purple-400/15 bg-[#160F24]/70 backdrop-blur-md">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-2.5 w-2.5 rounded-full bg-pink-400 animate-pulse shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-white truncate">
              Leela ♡ · Voice Call
            </h2>
            <p className="text-[11px] text-purple-200/70">
              {formatDuration(elapsedSec)} · {phaseLabel}
              {voiceNote ? ` · ${voiceNote}` : ''}
            </p>
          </div>
        </div>

        {/* Language & Voice Presets */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-full border border-purple-400/25 bg-[#1D142E] p-0.5">
            {(
              [
                { id: 'tanglish', label: 'Tanglish' },
                { id: 'tamil', label: 'தமிழ்' },
                { id: 'english', label: 'EN' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onLanguageChange(opt.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  language === opt.id
                    ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white'
                    : 'text-purple-200/70 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center rounded-full border border-purple-400/25 bg-[#1D142E] p-0.5">
            {LEELA_VOICE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                title={p.description}
                onClick={() => onVoicePresetChange(p.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  voicePreset === p.id
                    ? 'bg-pink-500/30 text-pink-100'
                    : 'text-purple-200/65 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Center Stage: Live Reactive Leela Portrait */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-6 gap-5 overflow-y-auto">
        <button
          type="button"
          onClick={() => {
            if (phase === 'speaking' || phase === 'thinking') {
              interruptLeela(true);
            }
          }}
          title={
            phase === 'speaking'
              ? 'Tap or speak to interrupt Leela'
              : 'Leela live expression'
          }
          className="group relative flex items-center justify-center focus:outline-none"
        >
          {/* Ambient glow rings */}
          <div
            className={`absolute rounded-full transition-all duration-300 ${
              phase === 'speaking'
                ? 'h-64 w-64 sm:h-72 sm:w-72 bg-pink-500/25 blur-3xl scale-110'
                : phase === 'listening' && micLevel > 0.14
                ? 'h-60 w-60 sm:h-68 sm:w-68 bg-purple-400/30 blur-3xl scale-105'
                : 'h-56 w-56 sm:h-64 sm:w-64 bg-purple-600/20 blur-3xl'
            }`}
          />
          <div
            className={`relative z-10 flex h-52 w-52 sm:h-64 sm:w-64 items-center justify-center rounded-full border-2 transition-all duration-300 bg-gradient-to-b from-[#2A1B3E]/85 to-[#160F24]/90 ${
              phase === 'speaking'
                ? 'border-pink-400/80 shadow-[0_0_48px_rgba(244,114,182,0.45)] scale-[1.03]'
                : phase === 'thinking'
                ? 'border-purple-400/70 shadow-[0_0_32px_rgba(192,132,252,0.35)]'
                : interruptedFlash
                ? 'border-amber-300/80 shadow-[0_0_36px_rgba(252,211,77,0.35)]'
                : 'border-purple-400/35 shadow-[0_0_24px_rgba(168,85,247,0.2)]'
            }`}
          >
            <img
              key={sticker.key}
              src={sticker.src}
              alt={sticker.label}
              draggable={false}
              className={`h-44 w-44 sm:h-52 sm:w-52 object-contain drop-shadow-[0_0_20px_rgba(232,121,249,0.45)] transition-transform duration-300 ${
                phase === 'speaking'
                  ? 'animate-bounce'
                  : phase === 'thinking'
                  ? 'animate-pulse'
                  : 'group-hover:scale-105'
              }`}
              style={
                phase === 'speaking'
                  ? { animationDuration: '1.6s' }
                  : undefined
              }
            />
          </div>
        </button>

        {/* Expression badge & subtle interrupt hint */}
        <div className="flex flex-col items-center gap-1.5 text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-pink-400/25 bg-pink-500/10 px-3.5 py-1 text-xs font-medium text-pink-100 capitalize">
            {phase === 'thinking' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-pink-300" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-pink-300" />
            )}
            <span>
              {sticker.label} · {phaseLabel}
            </span>
          </div>

          {phase === 'speaking' && (
            <p className="text-[11px] text-purple-200/65">
              Speak anytime, tap Leela, or press Space to interrupt
            </p>
          )}
        </div>

        {/* Live Mic Meter */}
        {!micMuted && (
          <div className="flex items-center gap-1.5 h-5" aria-label="Microphone level">
            {[0.12, 0.24, 0.38, 0.52, 0.68, 0.52, 0.38, 0.24, 0.12].map((weight, i) => {
              const height = Math.max(4, Math.min(20, Math.round(micLevel * 28 * (0.45 + weight))));
              return (
                <span
                  key={i}
                  className="w-1 rounded-full bg-gradient-to-t from-purple-400 to-pink-300 transition-all duration-75"
                  style={{ height: `${height}px`, opacity: micLevel > 0.05 ? 0.95 : 0.35 }}
                />
              );
            })}
          </div>
        )}

        {/* Live Captions */}
        <div className="w-full max-w-xl space-y-2.5 text-center">
          {(interimText || lastUserLine) && (
            <p className="text-sm text-purple-200/80 px-4 py-1.5">
              <span className="text-[11px] uppercase tracking-wider text-purple-300/60 mr-2">
                You
              </span>
              {interimText ? (
                <span className="italic text-white">{interimText}</span>
              ) : (
                <span>{lastUserLine}</span>
              )}
            </p>
          )}

          {activeLaunchTarget && (
            <div className="max-w-md mx-auto">
              <LaunchTargetCard target={activeLaunchTarget} compact tone="purple" />
            </div>
          )}

          {lastLeelaLine && (
            <div className="rounded-2xl border border-purple-400/20 bg-[#1B1329]/85 px-5 py-3 text-sm sm:text-base leading-relaxed text-[#F8F1FF] shadow-lg">
              {lastLeelaLine}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-4 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {!sttSupported && (
            <p className="text-xs text-amber-200/80">
              Live speech recognition isn&apos;t supported in this browser — type below to talk with Leela&apos;s voice.
            </p>
          )}
        </div>
      </main>

      {/* Bottom Controls & Optional Quick Type */}
      <footer className="px-5 pb-5 pt-3 border-t border-purple-400/15 bg-[#150E22]/85 backdrop-blur-md space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!typedText.trim()) return;
            const msg = typedText.trim();
            setTypedText('');
            void sendVoiceTurn(msg);
          }}
          className="max-w-lg mx-auto flex items-center gap-2 rounded-full border border-purple-400/25 bg-[#1E1530] px-3 py-1.5"
        >
          <input
            type="text"
            value={typedText}
            onChange={(e) => setTypedText(e.target.value)}
            placeholder={
              language === 'tamil'
                ? 'பேசாவிட்டால் இங்கே தட்டச்சு செய்யுங்கள்…'
                : 'Or type to Leela during the call…'
            }
            className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder:text-purple-200/45 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!typedText.trim()}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-r from-purple-500 to-pink-500 text-white disabled:opacity-35"
            aria-label="Send message"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
          {/* Mic Sensitivity Toggle */}
          <button
            type="button"
            onClick={handleCycleSensitivity}
            title="How easily speaking interrupts Leela"
            className="rounded-full border border-purple-400/25 bg-[#201633] px-3 py-2 text-xs font-medium text-purple-100 hover:border-pink-400/45 transition-colors"
          >
            Mic: {SENSITIVITY_CONFIG[sensitivity].label}
          </button>

          {/* Voice Speed Toggle */}
          <button
            type="button"
            onClick={handleCycleSpeed}
            title="Leela speaking speed"
            className="rounded-full border border-purple-400/25 bg-[#201633] px-3 py-2 text-xs font-medium text-purple-100 hover:border-pink-400/45 transition-colors"
          >
            {speechRate.toFixed(2).replace(/\.00$/, '.0')}x
          </button>

          {/* Mic Mute */}
          <button
            type="button"
            onClick={toggleMic}
            title={micMuted ? 'Unmute mic' : 'Mute mic'}
            className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
              micMuted
                ? 'border-rose-400/50 bg-rose-500/25 text-rose-100'
                : 'border-purple-400/30 bg-[#241939] text-white hover:bg-[#31224D]'
            }`}
          >
            {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          {/* Instant Interrupt Button */}
          {(phase === 'speaking' || phase === 'thinking') && (
            <button
              type="button"
              onClick={() => interruptLeela(true)}
              title="Interrupt Leela now"
              className="inline-flex h-12 items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-500/20 px-4 text-xs font-semibold text-amber-100 hover:bg-amber-500/30 transition-colors"
            >
              <Hand className="w-4 h-4" />
              <span>Interrupt</span>
            </button>
          )}

          {/* Speaker Mute */}
          <button
            type="button"
            onClick={toggleSpeaker}
            title={speakerMuted ? 'Unmute Leela voice' : 'Mute Leela voice'}
            className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
              speakerMuted
                ? 'border-rose-400/50 bg-rose-500/25 text-rose-100'
                : 'border-purple-400/30 bg-[#241939] text-white hover:bg-[#31224D]'
            }`}
          >
            {speakerMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>

          {/* End Call */}
          <button
            type="button"
            onClick={onClose}
            title="End call"
            className="flex h-12 w-14 items-center justify-center rounded-full bg-rose-500 text-white hover:bg-rose-400 shadow-[0_0_24px_rgba(244,63,94,0.4)] transition-colors"
          >
            <PhoneOff className="w-5 h-5" />
          </button>
        </div>
      </footer>
    </div>
  );
};
