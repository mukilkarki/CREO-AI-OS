import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Plus,
  Trash2,
  BookmarkPlus,
  Loader2,
  ShieldAlert,
  Search,
  ChevronDown,
  ChevronRight,
  BadgeCheck,
  SlidersHorizontal,
  History,
  X,
  Phone,
  Check,
  Square,
  Pencil,
  Mic,
  MicOff,
  Volume2,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { AgentAvatar } from '../../lib/agentVisuals.tsx';
import { LaunchTargetCard } from '../LaunchTargetCard.tsx';
import { tryOpenLaunchTarget, type LaunchTarget } from '../../shared/appLauncher.ts';
import {
  base64ToAudioBlobUrl,
  containsTamilScript,
  detectLanguageFromText,
  pickBestBrowserVoice,
  type SpeechLanguagePref,
} from '../../shared/tamilSpeech.ts';
import type {
  AgentDTO,
  ApprovalDTO,
  ConversationDTO,
  MessageDTO,
  OrchestrationMode,
  WorkspaceDTO,
} from '../../shared/types.ts';
import { MarkdownText } from '../MarkdownText.tsx';
import { ChatApprovalModal } from '../ChatApprovalModal.tsx';
import { VoiceCallModal } from '../VoiceCallModal.tsx';

interface MessengerViewProps {
  activeWorkspace: WorkspaceDTO;
  agents: AgentDTO[];
  initialPrompt: {
    prompt: string;
    mode?: OrchestrationMode;
    agentId?: number;
    agentIds?: number[];
  } | null;
  onConsumeInitialPrompt: () => void;
  autoStartVoice?: { agentId?: number } | null;
  onConsumeAutoStartVoice?: () => void;
  onActivityCompleted: () => void;
}

interface StreamingBubble {
  runId: number;
  agentId: number;
  agentName: string;
  roleTitle: string;
  mode: string;
  text: string;
  done: boolean;
  latencyMs?: number;
  totalTokens?: number;
  modelId?: string;
  error?: string;
}

const MODE_LABELS: Record<OrchestrationMode, string> = {
  auto: 'Auto',
  single: 'Single',
  sequential: 'Sequential',
  parallel: 'Parallel',
};

export const MessengerView: React.FC<MessengerViewProps> = ({
  activeWorkspace,
  agents,
  initialPrompt,
  onConsumeInitialPrompt,
  autoStartVoice,
  onConsumeAutoStartVoice,
  onActivityCompleted,
}) => {
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [pinnedOpen, setPinnedOpen] = useState(true);
  const [chatsOpen, setChatsOpen] = useState(true);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<OrchestrationMode>('auto');
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [showPickerBar, setShowPickerBar] = useState(false);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState<number | null>(null);
  const [selectedTeamIds, setSelectedTeamIds] = useState<number[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);
  const isStreamingRef = useRef(false);
  const streamAbortRef = useRef<AbortController | null>(null);
  const streamReaderRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const lastSentCommandRef = useRef<{ prompt: string; tempMsgId: number } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [stoppedNotice, setStoppedNotice] = useState<string | null>(null);
  const [planNotice, setPlanNotice] = useState<string | null>(null);
  const [streamBubbles, setStreamBubbles] = useState<StreamingBubble[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<ApprovalDTO[]>([]);
  const [activeApproval, setActiveApproval] = useState<ApprovalDTO | null>(null);
  const [approvalStatusBanner, setApprovalStatusBanner] = useState<string | null>(null);
  const [extractingMemory, setExtractingMemory] = useState(false);
  const [memoryNotice, setMemoryNotice] = useState<string | null>(null);
  const [liveNotices, setLiveNotices] = useState<string[]>([]);
  const [streamLaunchTargets, setStreamLaunchTargets] = useState<LaunchTarget[]>([]);
  const [chatLang, setChatLang] = useState<SpeechLanguagePref>('auto');
  const [micListening, setMicListening] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<number | null>(null);
  const micRecRef = useRef<{ stop: () => void; abort: () => void } | null>(null);
  const chatAudioRef = useRef<HTMLAudioElement | null>(null);
  const chatAudioUrlRef = useRef<string | null>(null);
  const chatTtsAbortRef = useRef<AbortController | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [voiceCallOpen, setVoiceCallOpen] = useState(false);
  const [voiceAgentOverride, setVoiceAgentOverride] = useState<AgentDTO | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingHistory, setClearingHistory] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const enabledAgents = agents.filter((a) => a.isEnabled);
  const coreAgent = enabledAgents.find((a) => a.slug === 'creo-core') ?? enabledAgents[0] ?? null;

  useEffect(() => {
    if (!selectedAgentId && enabledAgents.length > 0) {
      setSelectedAgentId(coreAgent?.id ?? enabledAgents[0].id);
    }
    if (selectedTeamIds.length === 0 && enabledAgents.length >= 2) {
      const nonCore = enabledAgents.filter((a) => a.slug !== 'creo-core').slice(0, 2);
      setSelectedTeamIds(nonCore.map((a) => a.id));
    }
  }, [agents]);

  const loadConversations = async (preserveActive = true) => {
    setLoadingList(true);
    try {
      const res = await authFetch(`/api/conversations?workspaceId=${activeWorkspace.id}`);
      if (!res.ok) throw new Error('Failed to load conversations.');
      const data = await res.json();
      const rows = (data.conversations ?? []) as ConversationDTO[];
      setConversations(rows);
      // Always land on a brand-new empty chat on page load/refresh instead of auto-opening an old thread.
      if (!preserveActive) {
        setActiveConvId(null);
      } else if (activeConvId && !rows.some((c) => c.id === activeConvId)) {
        setActiveConvId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversations.');
    } finally {
      setLoadingList(false);
    }
  };

  const loadMessages = async (convId: number) => {
    try {
      const res = await authFetch(`/api/conversations/${convId}/messages`);
      if (!res.ok) throw new Error('Failed to load messages.');
      const data = await res.json();
      setMessages(data.messages ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load thread.');
    }
  };

  useEffect(() => {
    setMessages([]);
    setActiveConvId(null);
    setPendingApprovals([]);
    setActiveApproval(null);
    void loadConversations(false);
  }, [activeWorkspace.id]);

  // Never overwrite in-flight streamed state when activeConvId is set mid-stream
  useEffect(() => {
    if (isStreamingRef.current) return;
    if (activeConvId) {
      void loadMessages(activeConvId);
    } else {
      setMessages([]);
    }
  }, [activeConvId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamBubbles]);

  const handleSend = async (
    promptOverride?: string,
    modeOverride?: OrchestrationMode,
    agentIdOverride?: number,
    agentIdsOverride?: number[]
  ) => {
    const promptText = (promptOverride ?? input).trim();
    const runMode = modeOverride ?? mode;
    const effectiveAgentId = agentIdOverride ?? selectedAgentId;
    const effectiveTeamIds = agentIdsOverride ?? selectedTeamIds;
    if (!promptText || isStreamingRef.current) return;

    setInput('');
    setShowModeMenu(false);
    setError(null);
    setStoppedNotice(null);
    setPlanNotice(null);
    setApprovalStatusBanner(null);
    setMemoryNotice(null);
    setLiveNotices([]);
    setStreamLaunchTargets([]);
    setStreamBubbles([]);
    isStreamingRef.current = true;
    setIsStreaming(true);

    const tempMsgId = -Date.now();
    const tempUserMsg: MessageDTO = {
      id: tempMsgId,
      conversationId: activeConvId ?? -1,
      agentId: null,
      role: 'user',
      content: promptText,
      modelUsed: null,
      metadata: {},
      createdAt: new Date().toISOString(),
    };
    lastSentCommandRef.current = { prompt: promptText, tempMsgId };
    setMessages((prev) => [...prev, tempUserMsg]);

    const controller = new AbortController();
    streamAbortRef.current = controller;

    let targetConvId = activeConvId;

    try {
      const res = await authFetch('/api/chat/stream', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          conversationId: activeConvId ?? undefined,
          prompt: promptText,
          mode: runMode,
          selectedAgentId: runMode === 'single' ? effectiveAgentId : null,
          selectedAgentIds:
            runMode === 'sequential' || runMode === 'parallel' ? effectiveTeamIds : undefined,
          preferredLanguage: chatLang,
        }),
      });

      if (controller.signal.aborted) return;

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      streamReaderRef.current = reader;
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        if (controller.signal.aborted) break;
        const { done, value } = await reader.read();
        if (done || controller.signal.aborted) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() ?? '';

        for (const chunk of parts) {
          const lines = chunk.split(/\r?\n/);
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const raw = trimmed.slice(5).trim();
            if (!raw) continue;

            try {
              const event = JSON.parse(raw);
              if (event.type === 'meta' && event.conversationId) {
                targetConvId = event.conversationId;
                setActiveConvId(event.conversationId);
              } else if (event.type === 'plan') {
                setPlanNotice(
                  `${String(event.strategy).toUpperCase()} · ${event.reasoning} (${(event.agentSlugs ?? []).join(', ')})`
                );
              } else if (event.type === 'agent_start') {
                setStreamBubbles((prev) => {
                  if (prev.some((b) => b.runId === event.runId)) return prev;
                  return [
                    ...prev,
                    {
                      runId: event.runId,
                      agentId: event.agentId,
                      agentName: event.agentName,
                      roleTitle: event.roleTitle,
                      mode: event.mode,
                      text: '',
                      done: false,
                    },
                  ];
                });
              } else if (event.type === 'agent_delta') {
                setStreamBubbles((prev) =>
                  prev.map((b) =>
                    b.runId === event.runId ? { ...b, text: b.text + event.text } : b
                  )
                );
              } else if (event.type === 'agent_done') {
                setStreamBubbles((prev) =>
                  prev.map((b) =>
                    b.runId === event.runId
                      ? {
                          ...b,
                          text: event.content || b.text,
                          done: true,
                          latencyMs: event.latencyMs,
                          totalTokens: event.totalTokens,
                          modelId: event.modelId,
                        }
                      : b
                  )
                );
              } else if (event.type === 'agent_error') {
                setStreamBubbles((prev) =>
                  prev.map((b) =>
                    b.runId === event.runId ? { ...b, done: true, error: event.error } : b
                  )
                );
              } else if (event.type === 'launch_target' && event.target) {
                const target = event.target as LaunchTarget;
                setStreamLaunchTargets((prev) =>
                  prev.some((t) => t.url === target.url) ? prev : [...prev, target]
                );
                setLiveNotices((prev) =>
                  prev.includes(`Opening ${target.name}`) ? prev : [...prev, `Opening ${target.name}`]
                );
                tryOpenLaunchTarget(target);
              } else if (event.type === 'integration_used' && event.label) {
                setLiveNotices((prev) =>
                  prev.includes(`Live: ${event.label}`) ? prev : [...prev, `Live: ${event.label}`]
                );
              } else if (event.type === 'action_executed' && event.summary) {
                setLiveNotices((prev) =>
                  prev.includes(event.summary) ? prev : [...prev, event.summary]
                );
              } else if (event.type === 'approval_created' && event.approval) {
                const appObj = event.approval as ApprovalDTO;
                setPendingApprovals((prev) =>
                  prev.some((a) => a.id === appObj.id) ? prev : [...prev, appObj]
                );
                setActiveApproval(appObj);
              } else if (event.type === 'error') {
                setError(event.message || 'Orchestration error.');
              }
            } catch (parseErr) {
              console.error('SSE parse error:', parseErr);
            }
          }
        }
      }

      if (controller.signal.aborted) return;

      if (targetConvId) {
        await loadConversations(true);
        await loadMessages(targetConvId);
      }
      setStreamBubbles([]);
      setStreamLaunchTargets([]);
      onActivityCompleted();
    } catch (err) {
      if (controller.signal.aborted || (err as Error)?.name === 'AbortError') {
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to send message.');
      setStreamBubbles([]);
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
        streamReaderRef.current = null;
        isStreamingRef.current = false;
        setIsStreaming(false);
        lastSentCommandRef.current = null;
      }
    }
  };

  const focusComposerWithText = (text: string) => {
    setInput(text);
    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      const len = text.length;
      el.setSelectionRange(len, len);
    });
  };

  const handleStopGeneration = () => {
    const controller = streamAbortRef.current;
    const reader = streamReaderRef.current;
    const stopped = lastSentCommandRef.current;

    streamAbortRef.current = null;
    streamReaderRef.current = null;
    lastSentCommandRef.current = null;
    isStreamingRef.current = false;
    setIsStreaming(false);
    setStreamBubbles([]);
    setPlanNotice(null);
    setError(null);

    if (stopped) {
      setMessages((prev) => prev.filter((m) => m.id !== stopped.tempMsgId));
      focusComposerWithText(stopped.prompt);
      setStoppedNotice('Stopped — edit your command below and press Send.');
    }

    reader?.cancel().catch(() => {});
    controller?.abort();
  };

  const stopChatSpeech = () => {
    chatTtsAbortRef.current?.abort();
    chatTtsAbortRef.current = null;
    if (chatAudioRef.current) {
      try {
        chatAudioRef.current.pause();
        chatAudioRef.current.src = '';
      } catch {
        // ignore
      }
      chatAudioRef.current = null;
    }
    if (chatAudioUrlRef.current) {
      try {
        URL.revokeObjectURL(chatAudioUrlRef.current);
      } catch {
        // ignore
      }
      chatAudioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setSpeakingMsgId(null);
  };

  const handleSpeakMessage = async (msgId: number, text: string) => {
    if (speakingMsgId === msgId) {
      stopChatSpeech();
      return;
    }
    stopChatSpeech();
    const clean = text
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[*_`#]+/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .trim()
      .slice(0, 1100);
    if (!clean) return;

    const isTamil =
      chatLang === 'tamil' ||
      containsTamilScript(clean) ||
      detectLanguageFromText(clean) === 'tanglish';
    const langCode: 'ta-IN' | 'en-IN' = isTamil ? 'ta-IN' : 'en-IN';
    setSpeakingMsgId(msgId);
    const ctrl = new AbortController();
    chatTtsAbortRef.current = ctrl;

    try {
      const res = await authFetch('/api/voice/tts', {
        method: 'POST',
        signal: ctrl.signal,
        body: JSON.stringify({
          text: clean,
          language: langCode,
          voice: isTamil ? 'Kore' : 'Zephyr',
        }),
      });
      if (ctrl.signal.aborted) return;
      if (res.ok) {
        const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
        if (data.audioBase64 && !ctrl.signal.aborted) {
          const url = base64ToAudioBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
          chatAudioUrlRef.current = url;
          const audio = new Audio(url);
          audio.preservesPitch = true;
          chatAudioRef.current = audio;
          audio.onended = () => stopChatSpeech();
          audio.onerror = () => stopChatSpeech();
          await audio.play();
          return;
        }
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(clean);
        const voice = pickBestBrowserVoice(window.speechSynthesis.getVoices(), langCode);
        if (voice) utter.voice = voice;
        utter.lang = langCode;
        utter.onend = () => setSpeakingMsgId(null);
        utter.onerror = () => setSpeakingMsgId(null);
        window.speechSynthesis.speak(utter);
      } else {
        setSpeakingMsgId(null);
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setSpeakingMsgId(null);
    } finally {
      if (chatTtsAbortRef.current === ctrl) chatTtsAbortRef.current = null;
    }
  };

  const handleToggleChatMic = () => {
    if (micListening) {
      try {
        micRecRef.current?.stop();
      } catch {
        // ignore
      }
      setMicListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((ev: { results: { length: number; [i: number]: { [a: number]: { transcript: string } } } }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
      webkitSpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: ((ev: { results: { length: number; [i: number]: { [a: number]: { transcript: string } } } }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
        abort: () => void;
      };
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setError('Voice input is not supported in this browser.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang =
        chatLang === 'tamil'
          ? 'ta-IN'
          : chatLang === 'english'
          ? 'en-IN'
          : navigator.language?.startsWith('ta')
          ? 'ta-IN'
          : 'en-IN';
      rec.onresult = (ev) => {
        const transcript = ev.results[ev.results.length - 1]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => setMicListening(false);
      rec.onend = () => setMicListening(false);
      micRecRef.current = rec;
      rec.start();
      setMicListening(true);
    } catch {
      setMicListening(false);
    }
  };

  useEffect(() => {
    return () => {
      streamReaderRef.current?.cancel().catch(() => {});
      streamAbortRef.current?.abort();
      micRecRef.current?.abort();
      stopChatSpeech();
    };
  }, []);

  useEffect(() => {
    if (initialPrompt && !isStreamingRef.current) {
      const p = initialPrompt.prompt;
      const m = initialPrompt.mode ?? 'auto';
      const aId = initialPrompt.agentId;
      const aIds = initialPrompt.agentIds;
      setMode(m);
      if (aId) setSelectedAgentId(aId);
      if (aIds && aIds.length > 0) setSelectedTeamIds(aIds);
      setActiveConvId(null);
      setMessages([]);
      onConsumeInitialPrompt();
      void handleSend(p, m, aId, aIds);
    }
  }, [initialPrompt]);

  useEffect(() => {
    if (!autoStartVoice) return;
    const matched = autoStartVoice.agentId
      ? agents.find((a) => a.id === autoStartVoice.agentId) ?? null
      : null;
    if (matched) {
      setMode('single');
      setSelectedAgentId(matched.id);
      setVoiceAgentOverride(matched);
    } else {
      setVoiceAgentOverride(null);
    }
    setVoiceCallOpen(true);
    onConsumeAutoStartVoice?.();
  }, [autoStartVoice, agents]);

  const handleNewChat = () => {
    if (isStreamingRef.current) return;
    setActiveConvId(null);
    setMessages([]);
    setPlanNotice(null);
    setPendingApprovals([]);
    setActiveApproval(null);
    setApprovalStatusBanner(null);
    setMemoryNotice(null);
    setError(null);
  };

  const handleDeleteConv = async (id: number) => {
    setDeletingId(id);
    setError(null);
    try {
      const res = await authFetch(`/api/conversations/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete conversation.');
      }
      setConversations((prev) => prev.filter((c) => c.id !== id));
      setConfirmDeleteId((cur) => (cur === id ? null : cur));
      if (activeConvId === id) {
        setActiveConvId(null);
        setMessages([]);
        setPlanNotice(null);
        setPendingApprovals([]);
        setActiveApproval(null);
        setApprovalStatusBanner(null);
        setMemoryNotice(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete conversation.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearAllHistory = async () => {
    setClearingHistory(true);
    setError(null);
    try {
      const res = await authFetch(`/api/conversations?workspaceId=${activeWorkspace.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to clear chat history.');
      }
      setConversations([]);
      setActiveConvId(null);
      setMessages([]);
      setPlanNotice(null);
      setPendingApprovals([]);
      setActiveApproval(null);
      setApprovalStatusBanner(null);
      setMemoryNotice(null);
      setConfirmClearAll(false);
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear chat history.');
    } finally {
      setClearingHistory(false);
    }
  };

  const handleExtractMemory = async () => {
    if (!activeConvId || extractingMemory) return;
    setExtractingMemory(true);
    setMemoryNotice(null);
    setError(null);
    try {
      const res = await authFetch(`/api/conversations/${activeConvId}/extract-memory`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Memory extraction failed.');
      const count = (data.memories ?? []).length;
      setMemoryNotice(
        count > 0
          ? `Saved ${count} durable ${count === 1 ? 'memory' : 'memories'} to your Space Memory.`
          : 'No durable facts or decisions found to save from this thread.'
      );
      onActivityCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Memory extraction failed.');
    } finally {
      setExtractingMemory(false);
    }
  };

  const toggleTeamAgent = (agentId: number) => {
    setSelectedTeamIds((prev) => {
      if (prev.includes(agentId)) {
        return prev.length > 1 ? prev.filter((id) => id !== agentId) : prev;
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), agentId];
      }
      return [...prev, agentId];
    });
  };

  const getAgent = (agentId: number | null) => agents.find((a) => a.id === agentId) ?? coreAgent;
  const activeAgentHeader =
    mode === 'single' ? agents.find((a) => a.id === selectedAgentId) ?? coreAgent : coreAgent;

  const filteredConversations = conversations.filter((c) =>
    c.title.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  const formatTime = (iso: string) => {
    try {
      const d = new Date(iso);
      const now = new Date();
      if (d.toDateString() === now.toDateString()) {
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      if (d.toDateString() === yesterday.toDateString()) {
        return 'Yesterday';
      }
      return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    } catch {
      return '';
    }
  };

  return (
    <div className="grid h-full min-h-[calc(100vh-1.5rem)] lg:h-[calc(100vh-1.5rem)] lg:grid-cols-12">
      {/* Left Chats Sidebar (Screenshot 2 style, no promo banners) */}
      <aside className="hidden lg:flex lg:col-span-4 xl:col-span-3 flex-col border-r border-[#222D27] bg-[#111714]">
        <div className="p-4 flex items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#7F9187] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chats"
              className="w-full rounded-full border border-[#26332C] bg-[#171F1B] pl-9 pr-3 py-2 text-xs text-[#EBF2EE] placeholder:text-[#788A80] focus:border-[#4ADE80]/50 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={handleNewChat}
            title="New conversation"
            aria-label="New conversation"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#243B2E] text-[#5BE49B] hover:bg-[#2F4C3C] transition-colors"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-4">
          {/* Pinned Section */}
          <div>
            <button
              type="button"
              onClick={() => setPinnedOpen((v) => !v)}
              className="w-full flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-[#7F9187] hover:text-[#CFE0D6]"
            >
              <span>Pinned</span>
              {pinnedOpen ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
            </button>
            {pinnedOpen && (
              <button
                type="button"
                onClick={() => {
                  setMode('auto');
                  handleNewChat();
                }}
                className={`mt-1 w-full flex items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors ${
                  activeConvId === null
                    ? 'bg-[#21382B]'
                    : 'hover:bg-[#19231E]'
                }`}
              >
                <AgentAvatar agent={coreAgent} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <span className="truncate text-sm font-semibold text-[#EBF2EE]">
                      CREO Agent
                    </span>
                    <BadgeCheck className="w-3.5 h-3.5 text-[#5BE49B] shrink-0" />
                  </div>
                  <div className="truncate text-xs text-[#90A69A] mt-0.5">
                    {activeWorkspace.name} · Auto router
                  </div>
                </div>
              </button>
            )}
          </div>

          {/* Chats Section */}
          <div>
            <div className="flex items-center justify-between gap-2 px-2 py-1">
              <button
                type="button"
                onClick={() => setChatsOpen((v) => !v)}
                className="flex items-center gap-1.5 text-[11px] font-medium text-[#7F9187] hover:text-[#CFE0D6]"
              >
                <span>History · {filteredConversations.length}</span>
                {chatsOpen ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )}
              </button>
              {conversations.length > 0 && !confirmClearAll && (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="text-[11px] text-[#7F9187] hover:text-rose-400 transition-colors"
                >
                  Clear all
                </button>
              )}
            </div>

            {confirmClearAll && (
              <div className="mx-1 mt-1 mb-2 flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-200">
                <span>Clear {conversations.length} chats?</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={clearingHistory}
                    onClick={() => void handleClearAllHistory()}
                    className="rounded-full bg-rose-500 px-2.5 py-0.5 font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
                  >
                    {clearingHistory ? '...' : 'Clear'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="rounded-full border border-rose-400/30 px-2 py-0.5 text-rose-100 hover:bg-rose-500/20"
                  >
                    No
                  </button>
                </div>
              </div>
            )}

            {chatsOpen && (
              <div className="mt-1 space-y-1">
                {loadingList ? (
                  <div className="p-2 space-y-2">
                    <div className="h-12 rounded-xl bg-[#18201C] animate-pulse" />
                    <div className="h-12 rounded-xl bg-[#18201C] animate-pulse" />
                  </div>
                ) : filteredConversations.length === 0 ? (
                  <p className="px-3 py-4 text-xs text-[#7F9187]">
                    {searchQuery
                      ? 'No matching conversations.'
                      : 'Start typing on the right to begin your first conversation.'}
                  </p>
                ) : (
                  filteredConversations.map((conv) => {
                    const confirming = confirmDeleteId === conv.id;
                    const busy = deletingId === conv.id;
                    return (
                      <div
                        key={conv.id}
                        className={`group flex items-center gap-2 rounded-xl px-3 py-2.5 transition-colors ${
                          activeConvId === conv.id
                            ? 'bg-[#21382B] text-[#EBF2EE]'
                            : 'text-[#A6B7AD] hover:bg-[#19231E] hover:text-[#EBF2EE]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveConvId(conv.id);
                            setConfirmDeleteId(null);
                          }}
                          className="flex-1 min-w-0 text-left"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[13px] font-medium">
                              {conv.title}
                            </span>
                            <span className="text-[10px] font-mono text-[#73867C] shrink-0">
                              {formatTime(conv.lastMessageAt)}
                            </span>
                          </div>
                          <div className="truncate text-[11px] text-[#7F9187] mt-0.5 capitalize">
                            {activeWorkspace.mode} thread
                          </div>
                        </button>
                        {confirming ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteConv(conv.id)}
                              title="Confirm delete"
                              aria-label="Confirm delete conversation"
                              className="flex h-6 w-6 items-center justify-center rounded-full bg-rose-500 text-white hover:bg-rose-400 disabled:opacity-50"
                            >
                              {busy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Check className="w-3 h-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              title="Cancel delete"
                              aria-label="Cancel delete"
                              className="flex h-6 w-6 items-center justify-center rounded-full bg-[#24322B] text-[#CFE0D6] hover:bg-[#2F4037]"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(conv.id);
                            }}
                            title="Delete chat"
                            aria-label="Delete conversation"
                            className="p-1.5 rounded-lg text-[#788D82] hover:bg-rose-500/15 hover:text-rose-400 transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Right Main Chat Panel */}
      <section className="lg:col-span-8 xl:col-span-9 flex flex-col bg-[#121815] min-w-0 h-full overflow-hidden">
        {/* Floating Rounded Chat Header */}
        <div className="px-4 pt-3 pb-2 sm:px-6">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#25312B] bg-[#171F1B] px-4 py-2.5 shadow-xs">
            <div className="flex items-center gap-3 min-w-0">
              <AgentAvatar agent={activeAgentHeader} size="sm" />
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-display text-sm font-semibold text-[#EBF2EE] truncate">
                  {mode === 'single' && activeAgentHeader
                    ? activeAgentHeader.name
                    : mode === 'sequential' || mode === 'parallel'
                    ? `Agent Team (${selectedTeamIds.length})`
                    : 'CREO Agent'}
                </span>
                <BadgeCheck className="w-4 h-4 text-[#5BE49B] shrink-0" />
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeConvId && messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleExtractMemory()}
                  disabled={extractingMemory}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#2B3931] bg-[#1E2823] px-3 py-1.5 text-xs font-medium text-[#CFE0D6] hover:border-[#4ADE80]/40 hover:text-white disabled:opacity-50 whitespace-nowrap"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {extractingMemory ? 'Saving...' : 'Save to Memory'}
                  </span>
                </button>
              )}
              {activeConvId && (
                confirmDeleteId === activeConvId ? (
                  <div className="flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[11px] text-rose-100">
                    <span>Delete?</span>
                    <button
                      type="button"
                      disabled={deletingId === activeConvId}
                      onClick={() => void handleDeleteConv(activeConvId)}
                      className="rounded-full bg-rose-500 px-2 py-0.5 font-semibold text-white hover:bg-rose-400"
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-full px-1.5 py-0.5 text-rose-200 hover:text-white"
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(activeConvId)}
                    aria-label="Delete current chat"
                    title="Delete this chat"
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-[#2B3931] bg-[#1E2823] text-[#9FB0A6] hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => {
                  setVoiceAgentOverride(null);
                  setVoiceCallOpen(true);
                }}
                aria-label="Start voice call"
                title="Start free voice call"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#2B3931] bg-[#1E2823] text-[#5BE49B] hover:border-[#4ADE80]/50 hover:bg-[#21382B] transition-colors"
              >
                <Phone className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowPickerBar((v) => !v)}
                title="Choose agent or team"
                className={`flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                  showPickerBar
                    ? 'border-[#4ADE80]/50 bg-[#21382B] text-[#5BE49B]'
                    : 'border-[#2B3931] bg-[#1E2823] text-[#9FB0A6] hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setMobileHistoryOpen(true)}
                className="lg:hidden inline-flex items-center justify-center h-8 w-8 rounded-full border border-[#2B3931] bg-[#1E2823] text-[#9FB0A6]"
                aria-label="Open chat history"
                title="Chat history"
              >
                <History className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleNewChat}
                className="lg:hidden inline-flex items-center justify-center h-8 w-8 rounded-full bg-[#243B2E] text-[#5BE49B]"
                aria-label="New chat"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Optional Agent / Team Picker Drawer */}
          {(showPickerBar || mode === 'single' || mode === 'sequential' || mode === 'parallel') && (
            <div className="mt-2 flex items-center gap-2 overflow-x-auto px-1 pb-1">
              <span className="text-[11px] text-[#7F9187] shrink-0">
                {mode === 'single'
                  ? 'Talk to:'
                  : mode === 'sequential' || mode === 'parallel'
                  ? 'Team (max 3):'
                  : 'Mode: Auto · Click an agent to chat 1-on-1'}
              </span>
              {enabledAgents.map((a) => {
                const picked =
                  mode === 'single'
                    ? selectedAgentId === a.id
                    : mode === 'sequential' || mode === 'parallel'
                    ? selectedTeamIds.includes(a.id)
                    : false;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      if (mode === 'sequential' || mode === 'parallel') {
                        toggleTeamAgent(a.id);
                      } else {
                        setMode('single');
                        setSelectedAgentId(a.id);
                      }
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      picked
                        ? 'bg-[#21382B] text-[#5BE49B] border border-[#4ADE80]/40'
                        : 'bg-[#171F1B] text-[#9FB0A6] border border-[#25312B] hover:text-[#EBF2EE]'
                    }`}
                  >
                    {a.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Messages Canvas */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 space-y-5">
          {messages.length === 0 && streamBubbles.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center text-center px-4">
              <div className="mb-3 rounded-full bg-[#1B241F] px-3 py-1 text-xs text-[#8FA097]">
                {activeWorkspace.name}
              </div>
              <p className="text-xs text-[#7F9187]">
                Ready to collaborate — ask anything or request an action for approval.
              </p>
              <p className="mt-1.5 font-display text-lg font-medium text-[#EBF2EE]">
                One Human. Multiple AI Agents.
              </p>
            </div>
          )}

          {messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="group flex items-end justify-end gap-2">
                  {!isStreaming && (
                    <button
                      type="button"
                      onClick={() => {
                        focusComposerWithText(msg.content);
                        setStoppedNotice('Editing command — update and press Send.');
                      }}
                      title="Edit command"
                      aria-label="Edit command"
                      className="mb-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#7F9187] opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:bg-[#1E2A23] hover:text-[#EBF2EE] transition-all"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <div className="max-w-[80%] rounded-2xl bg-[#21382B] px-4 py-3 text-[14px] text-[#EBF5EF] whitespace-pre-wrap">
                    {msg.content}
                  </div>
                </div>
              );
            }
            const meta = (msg.metadata ?? {}) as {
              agentName?: string;
              roleTitle?: string;
              launchTarget?: LaunchTarget;
            };
            const ag = getAgent(msg.agentId);
            const isSpeakingThis = speakingMsgId === msg.id;
            return (
              <div key={msg.id} className="flex items-start gap-3 max-w-[90%]">
                <AgentAvatar agent={ag} size="sm" className="mt-1" />
                <div className="flex-1 min-w-0 rounded-2xl border border-[#25312B] bg-[#171F1B] px-5 py-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8FA097]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display font-semibold text-[#5BE49B]">
                        {meta.agentName || ag?.name || 'CREO Core'}
                      </span>
                      {meta.roleTitle && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{meta.roleTitle}</span>
                        </>
                      )}
                      {msg.modelUsed && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[11px] text-[#6F8277]">{msg.modelUsed}</span>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSpeakMessage(msg.id, msg.content)}
                      title={isSpeakingThis ? 'Stop speaking' : 'Listen aloud (natural Tamil / English)'}
                      aria-label={isSpeakingThis ? 'Stop speaking' : 'Listen aloud'}
                      className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
                        isSpeakingThis
                          ? 'border-[#4ADE80]/50 bg-[#21382B] text-[#5BE49B]'
                          : 'border-[#28352E] bg-[#121916] text-[#8FA097] hover:text-[#EBF2EE]'
                      }`}
                    >
                      {isSpeakingThis ? (
                        <Square className="w-3 h-3 fill-current" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  {meta.launchTarget && <LaunchTargetCard target={meta.launchTarget} compact />}
                  <MarkdownText content={msg.content} />
                </div>
              </div>
            );
          })}

          {planNotice && (
            <div className="rounded-xl border border-[#2B4335] bg-[#18261E] px-4 py-2 text-xs text-[#B9DFC7]">
              {planNotice}
            </div>
          )}

          {streamBubbles.map((bubble) => {
            const ag = getAgent(bubble.agentId);
            return (
              <div key={bubble.runId} className="flex items-start gap-3 max-w-[90%]">
                <AgentAvatar agent={ag} size="sm" className="mt-1" />
                <div className="flex-1 min-w-0 rounded-2xl border border-[#2C3F34] bg-[#171F1B] px-5 py-4">
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-[#8FA097]">
                    <span className="font-display font-semibold text-[#5BE49B]">
                      {bubble.agentName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{bubble.roleTitle}</span>
                    {!bubble.done && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#5BE49B] ml-1" />
                    )}
                    {bubble.done && bubble.latencyMs !== undefined && (
                      <span className="font-mono text-[11px] tabular-nums text-[#6F8277]">
                        {bubble.latencyMs}ms · {bubble.totalTokens?.toLocaleString() ?? 0} tok
                      </span>
                    )}
                  </div>
                  {bubble.error ? (
                    <p className="text-sm text-rose-300">{bubble.error}</p>
                  ) : bubble.text ? (
                    <MarkdownText content={bubble.text} />
                  ) : (
                    <p className="text-sm text-[#7F9187]">Thinking...</p>
                  )}
                </div>
              </div>
            );
          })}

          {pendingApprovals.map((app) => (
            <div
              key={app.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <div className="font-semibold text-amber-100">{app.title}</div>
                  <div className="text-amber-200/80 mt-0.5">Waiting for your approval</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveApproval(app)}
                className="rounded-full bg-amber-300 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-200 whitespace-nowrap"
              >
                Review & Approve
              </button>
            </div>
          ))}

          {streamLaunchTargets.length > 0 && (
            <div className="space-y-2 max-w-md">
              {streamLaunchTargets.map((target) => (
                <LaunchTargetCard key={target.url} target={target} compact />
              ))}
            </div>
          )}

          {liveNotices.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {liveNotices.map((note) => (
                <span
                  key={note}
                  className="rounded-full border border-[#4ADE80]/35 bg-[#4ADE80]/10 px-3 py-1 text-xs font-medium text-[#BFF5D2]"
                >
                  {note}
                </span>
              ))}
            </div>
          )}

          {approvalStatusBanner && (
            <div className="rounded-xl border border-[#4ADE80]/30 bg-[#4ADE80]/10 px-4 py-2.5 text-xs text-[#C7F5D8]">
              {approvalStatusBanner}
            </div>
          )}

          {memoryNotice && (
            <div className="rounded-xl border border-[#4ADE80]/30 bg-[#4ADE80]/10 px-4 py-2.5 text-xs text-[#C7F5D8]">
              {memoryNotice}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
              {error}
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Floating Rounded Composer (Screenshot 2 style, no Upgrade button) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (isStreaming) {
              handleStopGeneration();
              return;
            }
            void handleSend();
          }}
          className="px-4 pb-4 pt-2 sm:px-6 space-y-2"
        >
          {stoppedNotice && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-1.5 text-xs text-amber-200">
              <span>{stoppedNotice}</span>
              <button
                type="button"
                onClick={() => setStoppedNotice(null)}
                aria-label="Dismiss notice"
                className="text-amber-200/70 hover:text-amber-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="relative flex items-end gap-2 rounded-2xl border border-[#2A3830] bg-[#18201C] px-3 py-2.5 shadow-sm focus-within:border-[#4ADE80]/50">
            <button
              type="button"
              onClick={() => setShowPickerBar((v) => !v)}
              title="Toggle agent selector"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#9FB0A6] hover:bg-[#233029] hover:text-white transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>

            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (stoppedNotice) setStoppedNotice(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && isStreaming) {
                  e.preventDefault();
                  handleStopGeneration();
                  return;
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (!isStreaming) void handleSend();
                }
              }}
              rows={stoppedNotice && input.includes('\n') ? Math.min(5, input.split('\n').length) : 1}
              placeholder={isStreaming ? 'Processing... click Stop to edit command' : 'Message CREO Agent...'}
              className="flex-1 resize-none bg-transparent py-2 text-sm text-[#EBF2EE] placeholder:text-[#788A80] focus:outline-none max-h-36 overflow-y-auto"
            />

            {/* Language Cycle (Auto / தமிழ் / EN) + Voice Input Mic */}
            <button
              type="button"
              onClick={() =>
                setChatLang((cur) => (cur === 'auto' ? 'tamil' : cur === 'tamil' ? 'english' : 'auto'))
              }
              title="Switch voice & reply language (Auto / Tamil / English)"
              className={`hidden sm:inline-flex h-8 shrink-0 items-center rounded-full border px-2.5 text-[11px] font-medium transition-colors ${
                chatLang === 'tamil'
                  ? 'border-[#4ADE80]/45 bg-[#21382B] text-[#5BE49B]'
                  : 'border-[#2B3931] bg-[#141C18] text-[#9FB0A6] hover:text-white'
              }`}
            >
              {chatLang === 'tamil' ? 'தமிழ்' : chatLang === 'english' ? 'EN' : 'Auto'}
            </button>

            <button
              type="button"
              onClick={handleToggleChatMic}
              aria-label={micListening ? 'Stop voice input' : 'Speak command'}
              title={
                micListening
                  ? 'Listening... tap to stop'
                  : chatLang === 'tamil'
                  ? 'Speak in Tamil'
                  : 'Speak command (English / Tamil)'
              }
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                micListening
                  ? 'bg-rose-500/25 text-rose-200 ring-1 ring-rose-400/60 animate-pulse'
                  : 'text-[#9FB0A6] hover:bg-[#233029] hover:text-[#5BE49B]'
              }`}
            >
              {micListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            {/* Mode Dropdown */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShowModeMenu((v) => !v)}
                className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-xs font-medium text-[#CBDAD1] hover:bg-[#233029] transition-colors whitespace-nowrap"
              >
                <span>{MODE_LABELS[mode]}</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#8FA097]" />
              </button>
              {showModeMenu && (
                <div className="absolute bottom-11 right-0 z-30 w-40 rounded-xl border border-[#2B3931] bg-[#18201C] p-1.5 shadow-xl">
                  {(['auto', 'single', 'sequential', 'parallel'] as OrchestrationMode[]).map(
                    (m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setMode(m);
                          setShowModeMenu(false);
                        }}
                        className={`w-full rounded-lg px-3 py-1.5 text-left text-xs transition-colors ${
                          mode === m
                            ? 'bg-[#21382B] text-[#5BE49B] font-medium'
                            : 'text-[#B5C6BC] hover:bg-[#233029]'
                        }`}
                      >
                        {MODE_LABELS[m]}
                      </button>
                    )
                  )}
                </div>
              )}
            </div>

            {isStreaming ? (
              <button
                type="button"
                onClick={handleStopGeneration}
                aria-label="Stop processing and edit command"
                title="Stop & edit command (Esc)"
                className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-rose-400/50 bg-rose-500/20 px-3 text-xs font-semibold text-rose-100 hover:bg-rose-500/30 transition-colors"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                aria-label="Send message"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#D7F2DE] text-[#0C1A12] hover:bg-[#C3E9CE] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
        </form>
      </section>

      <ChatApprovalModal
        approval={activeApproval}
        onClose={() => setActiveApproval(null)}
        onResolved={({ approval, message }) => {
          setPendingApprovals((prev) => prev.filter((a) => a.id !== approval.id));
          setActiveApproval(null);
          setApprovalStatusBanner(message);
          onActivityCompleted();
        }}
      />

      <VoiceCallModal
        open={voiceCallOpen}
        agent={voiceAgentOverride ?? activeAgentHeader}
        activeWorkspace={activeWorkspace}
        conversationId={activeConvId}
        mode={voiceAgentOverride ? 'single' : mode}
        onClose={() => {
          setVoiceCallOpen(false);
          setVoiceAgentOverride(null);
        }}
        onConversationCreated={(convId) => setActiveConvId(convId)}
        onTurnCompleted={(convId) => {
          void loadConversations(true);
          void loadMessages(convId);
          onActivityCompleted();
        }}
        onApprovalCreated={(appObj) => {
          setPendingApprovals((prev) =>
            prev.some((a) => a.id === appObj.id) ? prev : [...prev, appObj]
          );
          setActiveApproval(appObj);
          setVoiceCallOpen(false);
          setVoiceAgentOverride(null);
        }}
      />

      {/* Mobile Chat History Drawer */}
      {mobileHistoryOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileHistoryOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-80 max-w-[85vw] h-full bg-[#111714] border-r border-[#25312B] flex flex-col p-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#25312B]">
              <span className="font-display text-sm font-semibold text-[#EBF2EE]">
                Chat History ({conversations.length})
              </span>
              <button
                type="button"
                onClick={() => setMobileHistoryOpen(false)}
                className="p-1 text-[#8FA097] hover:text-white"
                aria-label="Close history"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="py-3">
              <button
                type="button"
                onClick={() => {
                  handleNewChat();
                  setMobileHistoryOpen(false);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-[#D7F2DE] py-2 text-xs font-semibold text-[#0C1A12]"
              >
                <Plus className="w-3.5 h-3.5" />
                New Chat
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-1">
              {filteredConversations.length === 0 ? (
                <p className="p-3 text-xs text-[#7F9187]">No past conversations yet.</p>
              ) : (
                filteredConversations.map((conv) => {
                  const confirming = confirmDeleteId === conv.id;
                  const busy = deletingId === conv.id;
                  return (
                    <div
                      key={conv.id}
                      className={`flex items-center gap-2 rounded-xl px-3 py-2.5 transition-colors ${
                        activeConvId === conv.id
                          ? 'bg-[#21382B] text-[#EBF2EE]'
                          : 'text-[#A6B7AD] hover:bg-[#19231E]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveConvId(conv.id);
                          setMobileHistoryOpen(false);
                        }}
                        className="flex-1 min-w-0 text-left"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[13px] font-medium">{conv.title}</span>
                          <span className="text-[10px] font-mono text-[#73867C] shrink-0">
                            {formatTime(conv.lastMessageAt)}
                          </span>
                        </div>
                      </button>
                      {confirming ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteConv(conv.id)}
                            aria-label="Confirm delete conversation"
                            className="flex h-6 w-6 items-center justify-center rounded-full bg-rose-500 text-white"
                          >
                            {busy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Check className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            aria-label="Cancel delete"
                            className="flex h-6 w-6 items-center justify-center rounded-full bg-[#24322B] text-[#CFE0D6]"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(conv.id)}
                          aria-label="Delete conversation"
                          className="p-1.5 rounded-lg text-[#7D9186] hover:bg-rose-500/15 hover:text-rose-400 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
            {conversations.length > 0 && (
              <div className="pt-3 mt-2 border-t border-[#25312B]">
                {confirmClearAll ? (
                  <div className="flex items-center justify-between gap-2 text-xs text-rose-200">
                    <span>Clear all {conversations.length} chats?</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={clearingHistory}
                        onClick={() => void handleClearAllHistory()}
                        className="rounded-full bg-rose-500 px-3 py-1 font-semibold text-white"
                      >
                        {clearingHistory ? '...' : 'Clear'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearAll(false)}
                        className="rounded-full border border-[#32423A] px-2.5 py-1 text-[#CFE0D6]"
                      >
                        No
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear all chat history
                  </button>
                )}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
};
