import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Smile,
  Trash2,
  Sparkles,
  Heart,
  X,
  Loader2,
  PhoneCall,
  Square,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { LeelaCallModal } from '../LeelaCallModal.tsx';
import { LaunchTargetCard } from '../LaunchTargetCard.tsx';
import { tryOpenLaunchTarget, type LaunchTarget } from '../../shared/appLauncher.ts';
import { containsTamilScript, detectLanguageFromText } from '../../shared/tamilSpeech.ts';
import {
  LEELA_SHARING_PROMPTS,
  LEELA_STICKERS,
  LEELA_VOICE_PRESETS,
  cleanLeelaTextForSpeech,
  getLeelaSticker,
  type LeelaLanguage,
  type LeelaMessageDTO,
  type LeelaStickerKey,
  type LeelaVoicePresetId,
} from '../../shared/leela.ts';
import type { ProfileDTO, WorkspaceDTO } from '../../shared/types.ts';

interface LeelaViewProps {
  profile: ProfileDTO;
  activeWorkspace: WorkspaceDTO;
}

interface MinimalSpeechRecognitionEvent {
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
  lang: string;
  onresult: ((ev: MinimalSpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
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

function base64ToWavUrl(base64: string, mimeType: string): string {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

export const LeelaView: React.FC<LeelaViewProps> = ({ profile, activeWorkspace }) => {
  const [messages, setMessages] = useState<LeelaMessageDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState('');
  const [language, setLanguage] = useState<LeelaLanguage>('tanglish');
  const [voicePreset, setVoicePreset] = useState<LeelaVoicePresetId>('sweet');
  const [currentStickerKey, setCurrentStickerKey] = useState<LeelaStickerKey>('intro');
  const [currentEmotion, setCurrentEmotion] = useState<string>('friendly');
  const [showStickers, setShowStickers] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [callOpen, setCallOpen] = useState(false);
  const [voiceOutput, setVoiceOutput] = useState(false);
  const [playingMsgId, setPlayingMsgId] = useState<number | null>(null);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<MinimalSpeechRecognition | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const lastSentRef = useRef<{ text: string; optimisticId: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [stoppedNotice, setStoppedNotice] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const sttSupported = Boolean(getSpeechCtor());
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const res = await authFetch(`/api/leela/history?workspaceId=${activeWorkspace.id}`);
        if (!res.ok) throw new Error('Could not load chat history.');
        const data = (await res.json()) as { messages: LeelaMessageDTO[] };
        if (!active) return;
        const rows = data.messages ?? [];
        setMessages(rows);
        const lastLeela = [...rows].reverse().find((m) => m.role === 'assistant');
        if (lastLeela?.sticker) {
          setCurrentStickerKey(lastLeela.sticker);
        } else {
          setCurrentStickerKey('intro');
        }
        if (lastLeela?.emotion) {
          setCurrentEmotion(lastLeela.emotion);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to reach Leela.');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeWorkspace.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  useEffect(() => {
    return () => {
      chatAbortRef.current?.abort();
    };
  }, []);

  const stopCurrentVoice = () => {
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
    if (ttsSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setPlayingMsgId(null);
  };

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      stopCurrentVoice();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const speakWithBrowserFallback = (text: string) => {
    if (!ttsSupported) return;
    const clean = cleanLeelaTextForSpeech(text);
    if (!clean) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(clean);
      const voices = window.speechSynthesis.getVoices();
      const isTamil = language === 'tamil' || containsTamilScript(clean);
      const preferred =
        (isTamil
          ? voices.find((v) => /ta[-_]IN/i.test(v.lang))
          : voices.find(
              (v) =>
                /en[-_]IN/i.test(v.lang) &&
                /female|neerja|heera|veena|lekha|priya|aditi|google/i.test(v.name)
            )) ??
        voices.find((v) =>
          /female|samantha|zira|aria|karen|veena|lekha|google.*english/i.test(v.name)
        ) ??
        voices.find((v) => (isTamil ? /^ta/i : /^en/i).test(v.lang));
      if (preferred) utter.voice = preferred;
      utter.lang = isTamil ? 'ta-IN' : 'en-IN';
      utter.rate = 1.0;
      utter.pitch = 1.1;
      utter.onend = () => setPlayingMsgId(null);
      utter.onerror = () => setPlayingMsgId(null);
      window.speechSynthesis.speak(utter);
    } catch {
      setPlayingMsgId(null);
    }
  };

  const speakReply = async (
    text: string,
    options?: { emotion?: string; msgId?: number; force?: boolean }
  ) => {
    if (!options?.force && !voiceOutput) return;
    if (options?.msgId && playingMsgId === options.msgId) {
      stopCurrentVoice();
      return;
    }
    stopCurrentVoice();
    const clean = cleanLeelaTextForSpeech(text);
    if (!clean) return;

    if (options?.msgId) setPlayingMsgId(options.msgId);
    const ctrl = new AbortController();
    ttsAbortRef.current = ctrl;

    try {
      const res = await authFetch('/api/leela/tts', {
        method: 'POST',
        signal: ctrl.signal,
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          text: clean,
          emotion: options?.emotion ?? currentEmotion,
          language:
            containsTamilScript(clean) || detectLanguageFromText(clean) === 'tanglish'
              ? 'tamil'
              : language,
          voicePreset,
        }),
      });
      if (ctrl.signal.aborted) return;
      if (res.ok) {
        const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
        if (data.audioBase64 && !ctrl.signal.aborted) {
          const url = base64ToWavUrl(data.audioBase64, data.mimeType || 'audio/wav');
          activeAudioUrlRef.current = url;
          const audio = new Audio(url);
          audio.preservesPitch = true;
          activeAudioRef.current = audio;
          audio.onended = () => stopCurrentVoice();
          audio.onerror = () => stopCurrentVoice();
          await audio.play();
          return;
        }
      }
      speakWithBrowserFallback(clean);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      speakWithBrowserFallback(clean);
    } finally {
      if (ttsAbortRef.current === ctrl) ttsAbortRef.current = null;
    }
  };

  const handleSend = async (rawText: string, stickerKey?: LeelaStickerKey) => {
    const clean = rawText.trim();
    if (!clean || sending) return;

    setInput('');
    setShowStickers(false);
    setError(null);
    setStoppedNotice(null);
    setSending(true);
    setCurrentStickerKey('curious');
    setCurrentEmotion('listening');

    const optimisticId = -Date.now();
    const optimisticUser: LeelaMessageDTO = {
      id: optimisticId,
      role: 'user',
      content: clean,
      sticker: stickerKey,
      createdAt: new Date().toISOString(),
    };
    lastSentRef.current = { text: clean, optimisticId };
    setMessages((prev) => [...prev, optimisticUser]);

    const ctrl = new AbortController();
    chatAbortRef.current = ctrl;

    try {
      const res = await authFetch('/api/leela/chat', {
        method: 'POST',
        signal: ctrl.signal,
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          text: clean,
          language,
          userSticker: stickerKey,
        }),
      });
      if (ctrl.signal.aborted) return;
      const data = await res.json();
      if (ctrl.signal.aborted) return;
      if (!res.ok) throw new Error(data.error || 'Leela could not reply right now.');

      const userMsg = data.userMessage as LeelaMessageDTO;
      const replyMsg = data.replyMessage as LeelaMessageDTO;
      if (data.launchTarget && typeof data.launchTarget === 'object') {
        tryOpenLaunchTarget(data.launchTarget as LaunchTarget);
      }

      setMessages((prev) =>
        prev.map((m) => (m.id === optimisticId ? userMsg : m)).concat(replyMsg)
      );
      if (replyMsg.sticker) setCurrentStickerKey(replyMsg.sticker);
      if (replyMsg.emotion) setCurrentEmotion(replyMsg.emotion);
      void speakReply(replyMsg.content, { emotion: replyMsg.emotion, msgId: replyMsg.id });
    } catch (err) {
      if (ctrl.signal.aborted || (err as Error)?.name === 'AbortError') return;
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      setCurrentStickerKey('sorry');
      setCurrentEmotion('sorry');
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      if (chatAbortRef.current === ctrl) {
        chatAbortRef.current = null;
        lastSentRef.current = null;
        setSending(false);
      }
    }
  };

  const handleStopSending = () => {
    const ctrl = chatAbortRef.current;
    const last = lastSentRef.current;
    chatAbortRef.current = null;
    lastSentRef.current = null;
    setSending(false);
    setCurrentStickerKey('caring');
    setCurrentEmotion('listening');
    setError(null);

    if (last) {
      setMessages((prev) => prev.filter((m) => m.id !== last.optimisticId));
      setInput(last.text);
      setStoppedNotice('Stopped — edit your message and send again.');
      window.requestAnimationFrame(() => {
        const el = inputRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(last.text.length, last.text.length);
      });
    }

    ctrl?.abort();
  };

  const handleToggleMic = () => {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      return;
    }
    const Ctor = getSpeechCtor();
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = language === 'tamil' ? 'ta-IN' : 'en-IN';
      rec.onresult = (ev) => {
        const transcript = ev.results[ev.results.length - 1]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  const handleClearChat = async () => {
    setClearing(true);
    try {
      const res = await authFetch(`/api/leela/history?workspaceId=${activeWorkspace.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setMessages([]);
        setCurrentStickerKey('intro');
        setCurrentEmotion('fresh');
        setShowClearConfirm(false);
      }
    } finally {
      setClearing(false);
    }
  };

  const stageSticker = getLeelaSticker(currentStickerKey);
  const userInitial = (profile.displayName || profile.email || 'Y').charAt(0).toUpperCase();

  return (
    <div className="flex flex-col lg:flex-row h-full min-h-[calc(100vh-1.5rem)] lg:h-[calc(100vh-1.5rem)] overflow-hidden bg-[#121118]">
      {/* Left Cozy Companion Stage */}
      <aside className="lg:w-[310px] lg:shrink-0 border-b lg:border-b-0 lg:border-r border-[#2C223A] bg-gradient-to-b from-[#1C1428] via-[#15111E] to-[#121118] p-5 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Heart className="w-4 h-4 text-pink-400 fill-pink-400/80 shrink-0" />
              <h1 className="font-display text-lg font-semibold text-[#F5EFFC] truncate">Leela</h1>
            </div>
            <span className="text-[11px] font-medium text-purple-200/85 bg-purple-500/15 border border-purple-400/25 rounded-full px-2.5 py-0.5 whitespace-nowrap">
              AI Companion ♡
            </span>
          </div>

          {/* Live Reactive Character Portrait */}
          <div className="relative flex flex-col items-center justify-center rounded-2xl border border-purple-400/20 bg-gradient-to-b from-[#231734]/80 to-[#14101D]/90 py-5 px-4 overflow-hidden">
            <div
              className="pointer-events-none absolute h-36 w-36 rounded-full bg-purple-500/20 blur-2xl"
              aria-hidden="true"
            />
            <img
              key={stageSticker.key}
              src={stageSticker.src}
              alt={stageSticker.label}
              draggable={false}
              className={`relative z-10 h-36 w-36 sm:h-40 sm:w-40 object-contain drop-shadow-[0_0_22px_rgba(192,132,252,0.45)] transition-transform duration-300 ${
                sending ? 'animate-pulse scale-105' : 'hover:scale-105'
              }`}
            />
            <div className="relative z-10 mt-2 text-xs font-medium text-pink-200/90 capitalize">
              {sending ? 'Thinking…' : `${currentEmotion} · ${stageSticker.label}`}
            </div>
            <p className="relative z-10 mt-1 text-center text-[11px] text-purple-200/65 italic">
              &ldquo;Always here for a lovely conversation ♡&rdquo;
            </p>
            <button
              type="button"
              onClick={() => {
                stopCurrentVoice();
                setCallOpen(true);
              }}
              className="relative z-10 mt-3 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 px-5 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(236,72,153,0.4)] hover:opacity-95 transition-opacity"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>Voice Call Leela</span>
            </button>
          </div>

          {/* Voice Style Selector */}
          <div className="space-y-1.5 hidden lg:block">
            <div className="text-[11px] text-purple-200/65 font-medium">Voice Style</div>
            <div className="grid grid-cols-3 gap-1.5 rounded-full border border-[#2F243F] bg-[#14101C] p-1">
              {LEELA_VOICE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.description}
                  onClick={() => setVoicePreset(preset.id)}
                  className={`rounded-full py-1 text-[11px] font-medium transition-colors ${
                    voicePreset === preset.id
                      ? 'bg-pink-500/30 text-pink-100'
                      : 'text-purple-200/65 hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Language Mode Switcher */}
          <div className="space-y-1.5">
            <div className="text-[11px] text-purple-200/65 font-medium">Language</div>
            <div className="grid grid-cols-3 gap-1.5 rounded-full border border-[#2F243F] bg-[#14101C] p-1">
              {(
                [
                  { id: 'tanglish', label: 'Tanglish' },
                  { id: 'tamil', label: 'தமிழ்' },
                  { id: 'english', label: 'English' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLanguage(opt.id)}
                  className={`rounded-full py-1.5 text-xs font-medium transition-colors ${
                    language === opt.id
                      ? 'bg-gradient-to-r from-purple-500/80 to-pink-500/80 text-white shadow-sm'
                      : 'text-purple-200/70 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Daily Sharing Mode Starters */}
          <div className="space-y-1.5 hidden lg:block">
            <div className="flex items-center gap-1.5 text-[11px] text-purple-200/65 font-medium">
              <Sparkles className="w-3 h-3 text-pink-300" />
              <span>Daily Sharing Mode</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {LEELA_SHARING_PROMPTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={sending}
                  onClick={() => void handleSend(item.prompt, item.sticker)}
                  className="rounded-xl border border-[#2F243F] bg-[#191325]/90 px-2.5 py-2 text-left text-[11px] text-purple-100/90 hover:border-pink-400/45 hover:bg-[#241A35] transition-colors disabled:opacity-50"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Transparency & Clear Control */}
        <div className="space-y-2.5 pt-2 border-t border-[#261D34]">
          <p className="text-[11px] leading-relaxed text-purple-200/55">
            AI companion for everyday chats & stories. For coding or work tasks, visit{' '}
            <strong className="text-purple-200/85">Agents</strong>.
          </p>
          {showClearConfirm ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={clearing}
                onClick={() => void handleClearChat()}
                className="flex-1 rounded-full bg-rose-500/85 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-rose-500"
              >
                {clearing ? 'Clearing...' : 'Confirm Forget'}
              </button>
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="rounded-full border border-[#352946] px-3 py-1.5 text-[11px] text-purple-200/80"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={messages.length === 0}
              onClick={() => setShowClearConfirm(true)}
              className="inline-flex items-center gap-1.5 text-[11px] text-purple-200/60 hover:text-rose-300 disabled:opacity-40"
            >
              <Trash2 className="w-3 h-3" />
              <span>Forget & start fresh</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Conversation Stream */}
      <section className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Top subtle chat header */}
        <header className="px-5 py-3 border-b border-[#261D34] bg-[#15111E]/85 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={stageSticker.src}
              alt="Leela"
              className="h-9 w-9 object-contain shrink-0 drop-shadow-[0_0_8px_rgba(192,132,252,0.5)]"
            />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#F5EFFC] truncate">
                Chat with Leela ♡
              </div>
              <div className="text-[11px] text-purple-200/65 truncate">
                Warm, playful Tanglish companion · {language}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                stopCurrentVoice();
                setCallOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-[0_0_16px_rgba(236,72,153,0.35)] hover:opacity-95 transition-opacity"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>Call</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !voiceOutput;
                setVoiceOutput(next);
                if (!next) stopCurrentVoice();
              }}
              title={voiceOutput ? 'Mute Leela voice' : 'Read replies aloud in Leela voice'}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                voiceOutput
                  ? 'border-pink-400/50 bg-pink-500/20 text-pink-200'
                  : 'border-[#2F243F] bg-[#1A1426] text-purple-200/75 hover:text-white'
              }`}
            >
              {voiceOutput ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{voiceOutput ? 'Voice On' : 'Voice Off'}</span>
            </button>
          </div>
        </header>

        {/* Scrollable Chat History */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-20 text-sm text-purple-200/60 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-purple-300" />
              <span>Waking Leela up…</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="max-w-lg mx-auto text-center py-8 sm:py-12 space-y-5">
              <img
                src="/assets/leela/intro.png"
                alt="I'm Leela"
                className="h-36 w-36 mx-auto object-contain drop-shadow-[0_0_24px_rgba(232,121,249,0.35)]"
              />
              <div>
                <h2 className="font-display text-xl font-semibold text-[#F5EFFC]">
                  Heyyy! I&apos;m Leela ♡
                </h2>
                <p className="mt-1.5 text-sm text-purple-200/70">
                  Today day epdi pochu? Konjam story sollatuma, joke sollalama, illa just chill ah pesalama?
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {LEELA_SHARING_PROMPTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleSend(item.prompt, item.sticker)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-purple-400/25 bg-[#1D152B] px-3.5 py-2 text-xs text-purple-100 hover:border-pink-400/50 hover:bg-[#271C3A] transition-colors"
                  >
                    <img
                      src={getLeelaSticker(item.sticker).src}
                      alt=""
                      className="h-5 w-5 object-contain"
                    />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              const stickerDef = msg.sticker ? getLeelaSticker(msg.sticker) : null;

              if (isUser) {
                return (
                  <div key={msg.id} className="flex items-end justify-end gap-2.5">
                    <div className="max-w-[78%] sm:max-w-[68%] flex flex-col items-end gap-1.5">
                      {stickerDef && (
                        <img
                          src={stickerDef.src}
                          alt={stickerDef.label}
                          className="h-20 w-20 object-contain drop-shadow-[0_2px_10px_rgba(192,132,252,0.3)]"
                        />
                      )}
                      <div className="rounded-2xl rounded-br-sm bg-gradient-to-br from-purple-600/80 to-pink-600/75 px-4 py-2.5 text-sm leading-relaxed text-white shadow-sm">
                        {msg.content}
                      </div>
                    </div>
                    <div className="h-8 w-8 rounded-full overflow-hidden border border-purple-400/35 bg-[#2A1F3C] shrink-0 flex items-center justify-center">
                      {profile.avatarUrl ? (
                        <img
                          src={profile.avatarUrl}
                          alt={profile.displayName || 'You'}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="text-xs font-semibold text-purple-100">{userInitial}</span>
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex items-end gap-2.5">
                  <img
                    src={stickerDef?.src || '/assets/leela/caring.png'}
                    alt="Leela"
                    className="h-11 w-11 object-contain shrink-0 drop-shadow-[0_0_10px_rgba(192,132,252,0.35)]"
                  />
                  <div className="max-w-[80%] sm:max-w-[70%] space-y-1">
                    <div className="flex items-center gap-2 text-[11px] text-purple-200/65 px-1">
                      <span className="font-medium text-pink-200">Leela</span>
                      {msg.emotion && <span className="capitalize">· {msg.emotion}</span>}
                      <button
                        type="button"
                        onClick={() =>
                          void speakReply(msg.content, {
                            emotion: msg.emotion,
                            msgId: msg.id,
                            force: true,
                          })
                        }
                        title={playingMsgId === msg.id ? 'Stop voice' : 'Listen to Leela'}
                        className={`ml-1 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 transition-colors ${
                          playingMsgId === msg.id
                            ? 'bg-pink-500/25 text-pink-200'
                            : 'text-purple-300/60 hover:text-pink-200'
                        }`}
                      >
                        <Volume2 className="w-3 h-3" />
                      </button>
                    </div>
                    {msg.launchTarget && (
                      <div className="mb-1.5">
                        <LaunchTargetCard target={msg.launchTarget} compact tone="purple" />
                      </div>
                    )}
                    <div className="rounded-2xl rounded-bl-sm border border-[#322546] bg-[#1C1528] px-4 py-3 text-sm leading-relaxed text-[#F3ECFB] whitespace-pre-wrap">
                      {msg.content}
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex items-end gap-2.5">
              <img
                src="/assets/leela/curious.png"
                alt="Leela thinking"
                className="h-11 w-11 object-contain shrink-0 animate-pulse"
              />
              <div className="rounded-2xl rounded-bl-sm border border-[#322546] bg-[#1C1528] px-4 py-2.5 text-xs text-purple-200/75 inline-flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-pink-300" />
                <span>Leela is typing…</span>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Sticker Picker Popover */}
        {showStickers && (
          <div className="mx-4 sm:mx-6 mb-2 rounded-2xl border border-[#37284E] bg-[#191225] p-3 shadow-2xl">
            <div className="flex items-center justify-between mb-2 px-1">
              <span className="text-xs font-medium text-purple-100">
                Leela Stickers ({LEELA_STICKERS.length})
              </span>
              <button
                type="button"
                onClick={() => setShowStickers(false)}
                className="text-purple-200/60 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2 max-h-52 overflow-y-auto pr-1">
              {LEELA_STICKERS.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  title={s.hint}
                  onClick={() => void handleSend(s.hint, s.key)}
                  className="flex flex-col items-center gap-1 rounded-xl border border-transparent bg-[#211830]/70 p-1.5 hover:border-pink-400/50 hover:bg-[#2C2040] transition-colors"
                >
                  <img src={s.src} alt={s.label} className="h-12 w-12 object-contain" />
                  <span className="text-[10px] text-purple-200/80 truncate w-full text-center">
                    {s.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (sending) {
              handleStopSending();
              return;
            }
            void handleSend(input);
          }}
          className="px-4 sm:px-6 py-3.5 border-t border-[#261D34] bg-[#15111E]/95 space-y-2"
        >
          {stoppedNotice && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-pink-400/25 bg-pink-500/10 px-3.5 py-1.5 text-xs text-pink-200">
              <span>{stoppedNotice}</span>
              <button
                type="button"
                onClick={() => setStoppedNotice(null)}
                aria-label="Dismiss notice"
                className="text-pink-200/70 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <div className="flex items-center gap-2 rounded-full border border-[#34264A] bg-[#1D152B] px-2 py-1.5 focus-within:border-pink-400/60 transition-colors">
            <button
              type="button"
              onClick={() => setShowStickers((v) => !v)}
              title="Send a Leela sticker"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                showStickers
                  ? 'bg-pink-500/25 text-pink-200'
                  : 'text-purple-200/75 hover:bg-[#2B2040] hover:text-white'
              }`}
            >
              <Smile className="w-4 h-4" />
            </button>

            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (stoppedNotice) setStoppedNotice(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && sending) {
                  e.preventDefault();
                  handleStopSending();
                }
              }}
              placeholder={
                sending
                  ? 'Thinking… click Stop to edit message'
                  : language === 'tamil'
                  ? 'லீலாவிடம் பேசுங்கள்…'
                  : language === 'english'
                  ? 'Chat with Leela…'
                  : 'Hey Leela, enna sollanum?…'
              }
              className="min-w-0 flex-1 bg-transparent px-1 text-sm text-[#F5EFFC] placeholder:text-purple-200/45 focus:outline-none"
            />

            {sttSupported && (
              <button
                type="button"
                onClick={handleToggleMic}
                title={listening ? 'Stop listening' : 'Speak to Leela'}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                  listening
                    ? 'bg-pink-500 text-white animate-pulse'
                    : 'text-purple-200/75 hover:bg-[#2B2040] hover:text-white'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}

            {sending ? (
              <button
                type="button"
                onClick={handleStopSending}
                aria-label="Stop reply and edit message"
                title="Stop & edit message (Esc)"
                className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-rose-400/50 bg-rose-500/20 px-3 text-xs font-semibold text-rose-100 hover:bg-rose-500/30 transition-colors"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                aria-label="Send message to Leela"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-purple-500 to-pink-500 text-white hover:opacity-95 disabled:opacity-40 transition-opacity"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
        </form>
      </section>

      <LeelaCallModal
        open={callOpen}
        profile={profile}
        activeWorkspace={activeWorkspace}
        language={language}
        voicePreset={voicePreset}
        onLanguageChange={setLanguage}
        onVoicePresetChange={setVoicePreset}
        onClose={() => setCallOpen(false)}
        onTurnMessages={(userMsg, replyMsg) => {
          setMessages((prev) => [...prev, userMsg, replyMsg]);
          if (replyMsg.sticker) setCurrentStickerKey(replyMsg.sticker);
          if (replyMsg.emotion) setCurrentEmotion(replyMsg.emotion);
        }}
      />
    </div>
  );
};
