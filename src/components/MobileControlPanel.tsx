import React, { useEffect, useState } from 'react';
import {
  Battery,
  Bluetooth,
  BookOpen,
  Check,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Flashlight,
  FlashlightOff,
  Loader2,
  Phone,
  Plane,
  RefreshCw,
  Send,
  ShieldCheck,
  Signal,
  Smartphone,
  Sun,
  Trash2,
  Vibrate,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  chatWithLocalModel,
  fetchTermuxStatus,
  loadLocalModelConfig,
  loadOfflineSnapshot,
  loadSavedBridgeUrl,
  OLLAMA_SETUP_COMMANDS,
  RECOMMENDED_LOCAL_MODELS,
  saveBridgeUrl,
  saveLocalModelConfig,
  buildTermuxSetupCommands,
  sendTermuxAction,
  testLocalModelEndpoint,
  type LocalChatMessage,
  type LocalModelConfig,
  type TermuxStatusResponse,
} from '../lib/localOfflineAi.ts';
import { useOnlineStatus } from '../hooks/usePWA.ts';
import { PWAInstallButton } from './PWAWidgets.tsx';

type PanelTab = 'phone' | 'local-ai' | 'guide';

const QUICK_APPS: Array<{ label: string; pkg: string }> = [
  { label: 'WhatsApp', pkg: 'com.whatsapp' },
  { label: 'Chrome', pkg: 'com.android.chrome' },
  { label: 'YouTube', pkg: 'com.google.android.youtube' },
  { label: 'Camera', pkg: 'com.android.camera2' },
  { label: 'Settings', pkg: 'com.android.settings' },
  { label: 'Termux', pkg: 'com.termux' },
  { label: 'Gmail', pkg: 'com.google.android.gm' },
  { label: 'Maps', pkg: 'com.google.android.apps.maps' },
];

export const MobileControlPanel: React.FC<{ defaultTab?: PanelTab }> = ({
  defaultTab = 'phone',
}) => {
  const isOnline = useOnlineStatus();
  const [tab, setTab] = useState<PanelTab>(defaultTab);

  // Termux bridge state (token stays strictly in React memory, never persisted)
  const [bridgeUrl, setBridgeUrl] = useState(() => loadSavedBridgeUrl());
  const [bridgeToken, setBridgeToken] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [status, setStatus] = useState<TermuxStatusResponse | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Device controls
  const [customPkg, setCustomPkg] = useState('');
  const [volume, setVolume] = useState(8);
  const [brightness, setBrightness] = useState(140);
  const [ttsText, setTtsText] = useState('');
  const [notifyText, setNotifyText] = useState('');
  const [callNumber, setCallNumber] = useState('');
  const [confirmCallNumber, setConfirmCallNumber] = useState<string | null>(null);
  const [openUrlInput, setOpenUrlInput] = useState('');

  // Local Offline AI state
  const [localCfg, setLocalCfg] = useState<LocalModelConfig>(() => loadLocalModelConfig());
  const [testingModel, setTestingModel] = useState(false);
  const [modelTestResult, setModelTestResult] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [chatInput, setChatInput] = useState('');
  const [chatHistory, setChatHistory] = useState<LocalChatMessage[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const snapshot = loadOfflineSnapshot();
  const termuxSetupCommands = buildTermuxSetupCommands(
    typeof window !== 'undefined' ? window.location.origin : undefined
  );

  useEffect(() => {
    setTab(defaultTab);
  }, [defaultTab]);

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      setFeedback({ ok: false, text: 'Could not copy to clipboard.' });
    }
  };

  const handleConnect = async () => {
    setConnecting(true);
    setFeedback(null);
    saveBridgeUrl(bridgeUrl);
    const res = await fetchTermuxStatus({ bridgeUrl, token: bridgeToken });
    setStatus(res);
    setFeedback({
      ok: res.ok,
      text: res.ok
        ? 'Connected to Termux localhost bridge.'
        : res.error || 'Could not connect to Termux bridge.',
    });
    setConnecting(false);
  };

  const runAction = async (
    key: string,
    action: string,
    payload: Record<string, unknown> = {}
  ) => {
    setActionBusy(key);
    setFeedback(null);
    const res = await sendTermuxAction({ bridgeUrl, token: bridgeToken }, action, payload);
    setFeedback({
      ok: res.ok,
      text: res.ok ? res.message || 'Done.' : res.error || 'Action failed.',
    });
    setActionBusy(null);
  };

  const handleSaveLocalConfig = (next: LocalModelConfig) => {
    setLocalCfg(next);
    saveLocalModelConfig(next);
  };

  const handleTestLocalModel = async () => {
    setTestingModel(true);
    setModelTestResult(null);
    const res = await testLocalModelEndpoint(localCfg);
    setModelTestResult({ ok: res.ok, text: res.message });
    setTestingModel(false);
  };

  const handleSendLocalChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = chatInput.trim();
    if (!prompt || chatBusy) return;
    setChatError(null);
    setChatBusy(true);
    const nextHistory: LocalChatMessage[] = [...chatHistory, { role: 'user', content: prompt }];
    setChatHistory(nextHistory);
    setChatInput('');
    try {
      const reply = await chatWithLocalModel(localCfg, chatHistory, prompt);
      setChatHistory([...nextHistory, { role: 'assistant', content: reply }]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Local model request failed.');
    } finally {
      setChatBusy(false);
    }
  };

  return (
    <section
      id="mobile-offline-panel"
      className="rounded-2xl border border-[#25312B] bg-[#141B17] p-4 sm:p-6 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-semibold text-[#EBF2EE]">
              Mobile Control, Offline AI & Self-Host
            </h2>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                isOnline
                  ? 'bg-[#4ADE80]/15 text-[#5BE49B]'
                  : 'bg-amber-500/20 text-amber-200'
              }`}
            >
              {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
              {isOnline ? 'Online' : 'Offline Mode'}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#8FA097]">
            Control Android locally via Termux, run a free offline LLM with zero data, or self-host
            with your own Firebase, APIs, and GitHub.
          </p>
        </div>
        <PWAInstallButton compact />
      </div>

      {/* Sub-tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: 'phone', label: 'Phone Control (Termux)', icon: Smartphone },
            { id: 'local-ai', label: 'Offline Local AI', icon: Cpu },
            { id: 'guide', label: 'Setup Guide', icon: BookOpen },
          ] as Array<{ id: PanelTab; label: string; icon: React.FC<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#4ADE80] text-[#08150D]'
                  : 'border border-[#25312B] bg-[#18201C] text-[#B8C9BF] hover:border-[#3A4D43]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PHONE CONTROL (TERMUX) */}
      {tab === 'phone' && (
        <div className="space-y-4">
          {/* Security notice */}
          <div className="flex items-start gap-2.5 rounded-xl border border-[#2C4236] bg-[#101914] p-3 text-xs text-[#CFE0D6]">
            <ShieldCheck className="w-4 h-4 text-[#5BE49B] shrink-0 mt-0.5" />
            <span>
              Connects strictly to <code className="font-mono text-[#5BE49B]">127.0.0.1</code> with
              a bearer token and allowlisted commands (no shell injection). Standard unrooted
              Android blocks silent Wi-Fi/Data switches, so those fall back to opening the native
              Android Settings panel.
            </span>
          </div>

          {/* Connection form */}
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] items-end rounded-xl border border-[#25312B] bg-[#18201C] p-4">
            <div>
              <label className="block text-[11px] text-[#8FA097] mb-1">Bridge URL (localhost)</label>
              <input
                value={bridgeUrl}
                onChange={(e) => setBridgeUrl(e.target.value)}
                placeholder="http://127.0.0.1:8787"
                className="w-full rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-xs font-mono text-[#EBF2EE]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8FA097] mb-1">
                CREO_BRIDGE_TOKEN (kept in memory)
              </label>
              <input
                type="password"
                value={bridgeToken}
                onChange={(e) => setBridgeToken(e.target.value)}
                placeholder="Paste token from Termux"
                className="w-full rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-xs font-mono text-[#EBF2EE]"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={connecting}
              className="inline-flex h-[34px] items-center justify-center gap-1.5 rounded-lg bg-[#D7F2DE] px-4 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] disabled:opacity-50"
            >
              {connecting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{status?.ok ? 'Refresh' : 'Connect'}</span>
            </button>
          </div>

          {feedback && (
            <div
              className={`rounded-xl border px-3.5 py-2 text-xs ${
                feedback.ok
                  ? 'border-[#4ADE80]/35 bg-[#132219] text-[#B9F3CC]'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Device status readout */}
          {status?.ok && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-[#25312B] bg-[#18201C] p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-[#8FA097]">
                  <Battery className="w-3.5 h-3.5 text-[#5BE49B]" />
                  <span>Battery</span>
                </div>
                <div className="mt-1 font-mono text-sm font-semibold text-[#EBF2EE]">
                  {status.battery?.percentage != null ? `${status.battery.percentage}%` : '—'}
                  <span className="ml-1.5 text-[10px] font-normal text-[#8FA097]">
                    {status.battery?.status || ''}
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-[#25312B] bg-[#18201C] p-3">
                <div className="flex items-center gap-1.5 text-[11px] text-[#8FA097]">
                  <Wifi className="w-3.5 h-3.5 text-[#5BE49B]" />
                  <span>Wi-Fi</span>
                </div>
                <div className="mt-1 truncate text-xs font-semibold text-[#EBF2EE]">
                  {status.wifi?.ssid || 'Unknown'}
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1 rounded-xl border border-[#25312B] bg-[#18201C] p-3">
                <div className="text-[11px] text-[#8FA097]">Local IP</div>
                <div className="mt-1 font-mono text-xs text-[#EBF2EE]">
                  {status.wifi?.ip || '—'}
                </div>
              </div>
            </div>
          )}

          {/* Connectivity & Hardware Quick Controls */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#8FA097]">
              Connectivity & Hardware
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                disabled={Boolean(actionBusy)}
                onClick={() => void runAction('wifi-on', 'wifi', { state: 'on' })}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#25312B] bg-[#18201C] px-3 py-2.5 text-xs font-medium text-[#EBF2EE] hover:border-[#4ADE80]/40 disabled:opacity-50"
              >
                <Wifi className="w-3.5 h-3.5 text-[#5BE49B]" />
                <span>Wi-Fi On</span>
              </button>
              <button
                type="button"
                disabled={Boolean(actionBusy)}
                onClick={() => void runAction('wifi-off', 'wifi', { state: 'off' })}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#25312B] bg-[#18201C] px-3 py-2.5 text-xs font-medium text-[#EBF2EE] hover:border-[#4ADE80]/40 disabled:opacity-50"
              >
                <WifiOff className="w-3.5 h-3.5 text-[#8FA097]" />
                <span>Wi-Fi Off</span>
              </button>
              <button
                type="button"
                disabled={Boolean(actionBusy)}
                onClick={() => void runAction('data-on', 'mobile_data', { state: 'on' })}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#25312B] bg-[#18201C] px-3 py-2.5 text-xs font-medium text-[#EBF2EE] hover:border-[#4ADE80]/40 disabled:opacity-50"
              >
                <Signal className="w-3.5 h-3.5 text-[#5BE49B]" />
                <span>Data On</span>
              </button>
              <button
                type="button"
                disabled={Boolean(actionBusy)}
                onClick={() => void runAction('data-off', 'mobile_data', { state: 'off' })}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#25312B] bg-[#18201C] px-3 py-2.5 text-xs font-medium text-[#EBF2EE] hover:border-[#4ADE80]/40 disabled:opacity-50"
              >
                <Signal className="w-3.5 h-3.5 text-[#8FA097]" />
                <span>Data Off</span>
              </button>
              <button
                type="button"
                disabled={Boolean(actionBusy)}
                onClick={() => void runAction('torch-on', 'torch', { state: 'on' })}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#25312B] bg-[#18201C] px-3 py-2.5 text-xs font-medium text-[#EBF2EE] hover:border-[#4ADE80]/40 disabled:opacity-50"
              >
                <Flashlight className="w-3.5 h-3.5 text-amber-300" />
                <span>Torch On</span>
              </button>
              <button
                type="button"
                disabled={Boolean(actionBusy)}
                onClick={() => void runAction('torch-off', 'torch', { state: 'off' })}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#25312B] bg-[#18201C] px-3 py-2.5 text-xs font-medium text-[#EBF2EE] hover:border-[#4ADE80]/40 disabled:opacity-50"
              >
                <FlashlightOff className="w-3.5 h-3.5 text-[#8FA097]" />
                <span>Torch Off</span>
              </button>
              <button
                type="button"
                disabled={Boolean(actionBusy)}
                onClick={() => void runAction('bt', 'settings', { panel: 'bluetooth' })}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#25312B] bg-[#18201C] px-3 py-2.5 text-xs font-medium text-[#EBF2EE] hover:border-[#4ADE80]/40 disabled:opacity-50"
              >
                <Bluetooth className="w-3.5 h-3.5 text-sky-300" />
                <span>Bluetooth</span>
              </button>
              <button
                type="button"
                disabled={Boolean(actionBusy)}
                onClick={() => void runAction('airplane', 'settings', { panel: 'airplane' })}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#25312B] bg-[#18201C] px-3 py-2.5 text-xs font-medium text-[#EBF2EE] hover:border-[#4ADE80]/40 disabled:opacity-50"
              >
                <Plane className="w-3.5 h-3.5 text-[#CFE0D6]" />
                <span>Airplane Panel</span>
              </button>
            </div>
          </div>

          {/* Sliders */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[#25312B] bg-[#18201C] p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-[#CFE0D6]">
                  <Volume2 className="w-3.5 h-3.5 text-[#5BE49B]" />
                  Media Volume
                </span>
                <span className="font-mono text-[#8FA097]">{volume}/15</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={15}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  className="flex-1 accent-[#4ADE80]"
                />
                <button
                  type="button"
                  onClick={() => void runAction('vol', 'volume', { stream: 'music', level: volume })}
                  className="rounded-lg bg-[#21382B] px-2.5 py-1 text-[11px] font-medium text-[#D7F2DE] hover:bg-[#294636]"
                >
                  Apply
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[#25312B] bg-[#18201C] p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-[#CFE0D6]">
                  <Sun className="w-3.5 h-3.5 text-amber-300" />
                  Brightness
                </span>
                <span className="font-mono text-[#8FA097]">{brightness}/255</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={10}
                  max={255}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="flex-1 accent-[#4ADE80]"
                />
                <button
                  type="button"
                  onClick={() => void runAction('bright', 'brightness', { level: brightness })}
                  className="rounded-lg bg-[#21382B] px-2.5 py-1 text-[11px] font-medium text-[#D7F2DE] hover:bg-[#294636]"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>

          {/* Open Apps */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#8FA097]">
              Launch Android Apps
            </h3>
            <div className="flex flex-wrap gap-2">
              {QUICK_APPS.map((app) => (
                <button
                  key={app.pkg}
                  type="button"
                  onClick={() => void runAction(`app-${app.pkg}`, 'open_app', { package: app.pkg })}
                  className="rounded-full border border-[#25312B] bg-[#18201C] px-3 py-1.5 text-xs text-[#EBF2EE] hover:border-[#4ADE80]/45 hover:bg-[#1E2B24]"
                >
                  {app.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => void runAction('vibrate', 'vibrate', { durationMs: 300 })}
                className="inline-flex items-center gap-1 rounded-full border border-[#25312B] bg-[#18201C] px-3 py-1.5 text-xs text-[#CFE0D6] hover:border-[#4ADE80]/45"
              >
                <Vibrate className="w-3 h-3" />
                Ping / Vibrate
              </button>
            </div>
            <div className="flex gap-2">
              <input
                value={customPkg}
                onChange={(e) => setCustomPkg(e.target.value)}
                placeholder="Custom package (e.g. org.telegram.messenger)"
                className="flex-1 rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-xs font-mono text-[#EBF2EE]"
              />
              <button
                type="button"
                disabled={!customPkg.trim()}
                onClick={() => void runAction('custom-app', 'open_app', { package: customPkg.trim() })}
                className="rounded-lg bg-[#21382B] px-3.5 py-2 text-xs font-semibold text-[#D7F2DE] hover:bg-[#2B4837] disabled:opacity-45"
              >
                Open
              </button>
            </div>
          </div>

          {/* Speak, Notify, URL, Dial */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex gap-2">
              <input
                value={ttsText}
                onChange={(e) => setTtsText(e.target.value)}
                placeholder="Speak aloud on phone (TTS)"
                className="flex-1 rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-xs text-[#EBF2EE]"
              />
              <button
                type="button"
                disabled={!ttsText.trim()}
                onClick={() => {
                  void runAction('speak', 'speak', { text: ttsText.trim() });
                  setTtsText('');
                }}
                className="rounded-lg bg-[#21382B] px-3 py-2 text-xs font-medium text-[#D7F2DE] disabled:opacity-45"
              >
                Speak
              </button>
            </div>
            <div className="flex gap-2">
              <input
                value={notifyText}
                onChange={(e) => setNotifyText(e.target.value)}
                placeholder="Send Android notification"
                className="flex-1 rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-xs text-[#EBF2EE]"
              />
              <button
                type="button"
                disabled={!notifyText.trim()}
                onClick={() => {
                  void runAction('notify', 'notify', {
                    title: 'CREO AI OS',
                    content: notifyText.trim(),
                  });
                  setNotifyText('');
                }}
                className="rounded-lg bg-[#21382B] px-3 py-2 text-xs font-medium text-[#D7F2DE] disabled:opacity-45"
              >
                Notify
              </button>
            </div>
            <div className="flex gap-2">
              <input
                value={openUrlInput}
                onChange={(e) => setOpenUrlInput(e.target.value)}
                placeholder="Open URL (https://...)"
                className="flex-1 rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-xs font-mono text-[#EBF2EE]"
              />
              <button
                type="button"
                disabled={!openUrlInput.trim()}
                onClick={() => void runAction('url', 'open_url', { url: openUrlInput.trim() })}
                className="inline-flex items-center gap-1 rounded-lg bg-[#21382B] px-3 py-2 text-xs font-medium text-[#D7F2DE] disabled:opacity-45"
              >
                <ExternalLink className="w-3 h-3" />
                Go
              </button>
            </div>
            <div className="flex gap-2">
              <input
                value={callNumber}
                onChange={(e) => setCallNumber(e.target.value)}
                placeholder="Dial phone number (+91...)"
                className="flex-1 rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-xs font-mono text-[#EBF2EE]"
              />
              <button
                type="button"
                disabled={!callNumber.trim()}
                onClick={() => setConfirmCallNumber(callNumber.trim())}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-medium text-amber-200 disabled:opacity-45"
              >
                <Phone className="w-3 h-3" />
                Call
              </button>
            </div>
          </div>

          {/* Script Download & Copy Commands */}
          <div className="rounded-xl border border-[#25312B] bg-[#0F1512] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#EBF2EE]">
                Termux Bridge Script & Commands
              </span>
              <div className="flex items-center gap-2">
                <a
                  href="/termux_bridge.py"
                  download="termux_bridge.py"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#4ADE80] px-3 py-1 text-[11px] font-semibold text-[#08150D] hover:bg-[#62EA94]"
                >
                  <Download className="w-3 h-3" />
                  Download termux_bridge.py
                </a>
                <button
                  type="button"
                  onClick={() => void copyText('termux-cmd', termuxSetupCommands)}
                  className="inline-flex items-center gap-1 rounded-full border border-[#2C3A32] px-3 py-1 text-[11px] text-[#CFE0D6] hover:border-[#4ADE80]/40"
                >
                  {copiedId === 'termux-cmd' ? (
                    <Check className="w-3 h-3 text-[#5BE49B]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  {copiedId === 'termux-cmd' ? 'Copied' : 'Copy Commands'}
                </button>
              </div>
            </div>
            <p className="text-[11px] text-[#8FA097]">
              Replace any older <code className="font-mono text-[#CFE0D6]">termux_bridge.py</code>{' '}
              in Termux with the latest download above, then restart it.
            </p>
            <pre className="overflow-x-auto rounded-lg bg-[#0A0F0D] p-3 text-[11px] font-mono text-[#B7E1C6] leading-relaxed">
              {termuxSetupCommands}
            </pre>
          </div>
        </div>
      )}

      {/* TAB 2: OFFLINE LOCAL AI */}
      {tab === 'local-ai' && (
        <div className="space-y-4">
          {snapshot && (
            <div className="rounded-xl border border-[#25312B] bg-[#101914] px-3.5 py-2.5 text-xs text-[#CFE0D6] flex flex-wrap items-center justify-between gap-2">
              <span>
                Offline cache ready: <strong>{snapshot.agents.length}</strong> agents &{' '}
                <strong>{snapshot.workspaces.length}</strong> workspaces saved locally
              </span>
              <span className="font-mono text-[10px] text-[#8FA097]">
                {new Date(snapshot.savedAt).toLocaleString()}
              </span>
            </div>
          )}

          <div className="rounded-xl border border-[#25312B] bg-[#18201C] p-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] text-[#8FA097] mb-1">
                  Local OpenAI-compatible Endpoint
                </label>
                <input
                  value={localCfg.endpointUrl}
                  onChange={(e) =>
                    handleSaveLocalConfig({ ...localCfg, endpointUrl: e.target.value })
                  }
                  placeholder="http://127.0.0.1:11434/v1/chat/completions"
                  className="w-full rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-xs font-mono text-[#EBF2EE]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#8FA097] mb-1">Local Model Name</label>
                <input
                  value={localCfg.model}
                  onChange={(e) => handleSaveLocalConfig({ ...localCfg, model: e.target.value })}
                  placeholder="qwen2.5:1.5b"
                  className="w-full rounded-lg border border-[#2C3A32] bg-[#0F1512] px-3 py-2 text-xs font-mono text-[#EBF2EE]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {RECOMMENDED_LOCAL_MODELS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSaveLocalConfig({ ...localCfg, model: m.id })}
                  title={m.note}
                  className={`rounded-full px-2.5 py-1 text-[11px] transition-colors ${
                    localCfg.model === m.id
                      ? 'bg-[#21382B] text-[#5BE49B] border border-[#4ADE80]/40'
                      : 'border border-[#25312B] bg-[#121815] text-[#9FB0A6] hover:text-[#EBF2EE]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-[#CFE0D6] cursor-pointer">
                <input
                  type="checkbox"
                  checked={localCfg.autoFallbackOffline}
                  onChange={(e) =>
                    handleSaveLocalConfig({ ...localCfg, autoFallbackOffline: e.target.checked })
                  }
                  className="accent-[#4ADE80]"
                />
                <span>Use local model automatically when offline</span>
              </label>

              <button
                type="button"
                onClick={() => void handleTestLocalModel()}
                disabled={testingModel}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#D7F2DE] px-3.5 py-1.5 text-xs font-semibold text-[#0C1A12] hover:bg-[#C3E9CE] disabled:opacity-50"
              >
                {testingModel && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Test Local AI</span>
              </button>
            </div>

            {modelTestResult && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs ${
                  modelTestResult.ok
                    ? 'border-[#4ADE80]/35 bg-[#132219] text-[#B9F3CC]'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                }`}
              >
                {modelTestResult.text}
              </div>
            )}
          </div>

          {/* Direct Offline Local Chat */}
          <div className="rounded-xl border border-[#25312B] bg-[#0F1512] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-[#EBF2EE]">
                Offline Chat ({localCfg.model}) — Zero Data
              </div>
              {chatHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => setChatHistory([])}
                  className="inline-flex items-center gap-1 text-[11px] text-[#8FA097] hover:text-rose-300"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear
                </button>
              )}
            </div>

            <div className="max-h-64 overflow-y-auto space-y-2.5 pr-1">
              {chatHistory.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#7F9187]">
                  Runs 100% on your phone via localhost Ollama or llama.cpp — works even in Airplane
                  Mode.
                </p>
              ) : (
                chatHistory.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'ml-8 bg-[#21382B] text-[#EBF5EF]'
                        : 'mr-8 border border-[#25312B] bg-[#161E1A] text-[#D7E6DD]'
                    }`}
                  >
                    {msg.content}
                  </div>
                ))
              )}
              {chatBusy && (
                <div className="mr-8 inline-flex items-center gap-2 rounded-xl border border-[#25312B] bg-[#161E1A] px-3.5 py-2 text-xs text-[#8FA097]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#5BE49B]" />
                  Thinking locally on device...
                </div>
              )}
            </div>

            {chatError && (
              <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {chatError}
              </div>
            )}

            <form onSubmit={(e) => void handleSendLocalChat(e)} className="flex gap-2">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask your local offline AI..."
                className="flex-1 rounded-full border border-[#2C3A32] bg-[#141B17] px-4 py-2 text-xs text-[#EBF2EE]"
              />
              <button
                type="submit"
                disabled={!chatInput.trim() || chatBusy}
                aria-label="Send local chat message"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#4ADE80] text-[#08150D] hover:bg-[#62EA94] disabled:opacity-45 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>

          {/* Ollama setup commands */}
          <div className="rounded-xl border border-[#25312B] bg-[#0F1512] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#EBF2EE]">
                Install Free Local Model in Termux
              </span>
              <button
                type="button"
                onClick={() => void copyText('ollama-cmd', OLLAMA_SETUP_COMMANDS)}
                className="inline-flex items-center gap-1 rounded-full border border-[#2C3A32] px-3 py-1 text-[11px] text-[#CFE0D6] hover:border-[#4ADE80]/40"
              >
                {copiedId === 'ollama-cmd' ? (
                  <Check className="w-3 h-3 text-[#5BE49B]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedId === 'ollama-cmd' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg bg-[#0A0F0D] p-3 text-[11px] font-mono text-[#B7E1C6] leading-relaxed">
              {OLLAMA_SETUP_COMMANDS}
            </pre>
          </div>
        </div>
      )}

      {/* TAB 3: SELF-HOST SETUP GUIDE */}
      {tab === 'guide' && (
        <div className="space-y-3 text-xs text-[#CFE0D6]">
          {[
            {
              step: '1. Push to Your GitHub Repo',
              body: 'Use the GitHub action button in chat to sync this project to your own GitHub repository, then clone it locally or onto your preferred host.',
            },
            {
              step: '2. Create Your Own Firebase Project',
              body: 'In Firebase Console, create a project, enable Google Sign-In under Authentication, add localhost / 127.0.0.1 / your domain to Authorized Domains, and replace the client config in src/lib/firebase.ts. Enable Gmail, Drive, Sheets, Docs, Calendar, and Tasks APIs in Google Cloud Console if using Workspace automations.',
            },
            {
              step: '3. Add Your Own API Keys & Database (.env)',
              body: 'Copy .env.example to .env and fill in GEMINI_API_KEY, optional provider keys (OPENROUTER_API_KEY, GITHUB_TOKEN, HF_TOKEN), APP_URL, and your PostgreSQL connection settings. Keep all API keys server-side and never commit .env to GitHub.',
            },
            {
              step: '4. Start Termux Localhost Controller on Android',
              body: 'Install Termux and Termux:API from F-Droid. Run pkg install python termux-api, download termux_bridge.py from the Phone Control tab, export a strong CREO_BRIDGE_TOKEN, and run python termux_bridge.py (binds only to 127.0.0.1:8787).',
            },
            {
              step: '5. Free Offline AI (No Data Required)',
              body: 'Install CREO AI OS to your home screen once while online so the service worker caches the app shell. In Termux, run OLLAMA_ORIGINS="*" ollama serve & and ollama pull qwen2.5:1.5b (or llama3.2:1b / gemma2:2b). Open the Offline Local AI tab whenever mobile data is off.',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-[#25312B] bg-[#18201C] p-3.5 space-y-1"
            >
              <div className="font-display text-sm font-semibold text-[#EBF2EE]">{item.step}</div>
              <p className="text-[#9FB0A6] leading-relaxed">{item.body}</p>
            </div>
          ))}
          <p className="text-[11px] text-[#7F9187]">
            Full copy-paste commands are also saved in <code className="font-mono">SETUP_GUIDE.md</code>{' '}
            inside your project root.
          </p>
        </div>
      )}

      {/* Explicit Confirmation Modal for Phone Call */}
      {confirmCallNumber && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xs rounded-2xl border border-[#25312B] bg-[#121815] p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-amber-200">
                <Phone className="w-4 h-4" />
                <h3 className="font-display text-sm font-semibold">Confirm Phone Call</h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmCallNumber(null)}
                aria-label="Cancel call confirmation"
                className="p-0.5 text-[#8FA097] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#CFE0D6]">
              Place a cellular call to{' '}
              <span className="font-mono font-semibold text-[#EBF2EE]">{confirmCallNumber}</span>{' '}
              via Termux?
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmCallNumber(null)}
                className="flex-1 rounded-full border border-[#2C3A32] py-2 text-xs text-[#CFE0D6]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const num = confirmCallNumber;
                  setConfirmCallNumber(null);
                  void runAction('call', 'call', { number: num });
                }}
                className="flex-1 rounded-full bg-[#4ADE80] py-2 text-xs font-semibold text-[#08150D]"
              >
                Dial Now
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
