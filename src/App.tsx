import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Circle,
  Pause,
  Play,
  Search,
  Square,
  Trash2,
  Usb,
  X,
} from 'lucide-react';
import { DevicePanel } from './components/DevicePanel';
import { LevelMeters } from './components/LevelMeters';
import { RecordingCard } from './components/RecordingCard';
import { UsbGuideSection } from './components/UsbGuideSection';
import { WaveformStage } from './components/WaveformStage';
import { TEST_SIGNAL_DEVICE_ID, useAudioEngine } from './hooks/useAudioEngine';
import {
  applyTrimAndNormalize,
  decodeWavBlobToChannels,
  encodeMp3,
  encodeWav,
} from './lib/audioCodecs';
import {
  estimateFileSizeBytes,
  formatBytes,
  formatDuration,
  sanitizeFileName,
  triggerBlobDownload,
} from './lib/formatters';
import {
  clearAllRecordings,
  deleteRecordingById,
  loadAllRecordings,
  saveRecording,
} from './lib/recordingsDb';
import type {
  AudioFormat,
  ExportProgressState,
  RecordingItem,
  RecordingSettings,
  VisualizerMode,
} from './types';

const SETTINGS_STORAGE_KEY = 'fm1-recorder-settings-v1';

const DEFAULT_SETTINGS: RecordingSettings = {
  defaultFormat: 'wav',
  wavBitDepth: 16,
  mp3Bitrate: 192,
  channelMode: 'stereo',
  autoDownload: false,
  normalizeOnExport: false,
};

function loadInitialSettings(): RecordingSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [settings, setSettings] = useState<RecordingSettings>(loadInitialSettings);
  const [vizMode, setVizMode] = useState<VisualizerMode>('timeline');
  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [exportState, setExportState] = useState<ExportProgressState | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string>('');
  const activeAudioElRef = useRef<HTMLAudioElement | null>(null);

  const engine = useAudioEngine(settings.channelMode);

  // Persist user preferences
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
  }, [settings]);

  // Load saved recordings from IndexedDB on mount
  useEffect(() => {
    let mounted = true;
    loadAllRecordings()
      .then((items) => {
        if (mounted) setRecordings(items);
      })
      .finally(() => {
        if (mounted) setLoadingLibrary(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Auto-dismiss transient toast notice
  useEffect(() => {
    if (!noticeMessage) return;
    const t = window.setTimeout(() => setNoticeMessage(null), 4000);
    return () => window.clearTimeout(t);
  }, [noticeMessage]);

  const handleUpdateSettings = useCallback((partial: Partial<RecordingSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const handleRequestPlay = useCallback((id: string, audioEl: HTMLAudioElement | null) => {
    if (activeAudioElRef.current && activeAudioElRef.current !== audioEl) {
      activeAudioElRef.current.pause();
    }
    activeAudioElRef.current = audioEl;
    setPlayingId(id);
    if (audioEl) {
      audioEl.play().catch(() => {
        setPlayingId('');
      });
    }
  }, []);

  const handleExport = useCallback(
    async (
      item: RecordingItem,
      format: AudioFormat,
      trimStartSec: number,
      trimEndSec: number,
      normalize: boolean
    ) => {
      setExportState({ recordingId: item.id, format, progress: 5 });
      try {
        const isTrimmed = trimStartSec > 0.05 || trimEndSec < item.durationSec - 0.05;
        const safeBase = sanitizeFileName(item.name);

        if (format === 'wav' && !isTrimmed && !normalize) {
          triggerBlobDownload(item.wavBlob, `${safeBase}.wav`);
          setExportState(null);
          return;
        }

        const { channels, sampleRate } = await decodeWavBlobToChannels(item.wavBlob);
        const processed = applyTrimAndNormalize(
          channels,
          sampleRate,
          trimStartSec,
          trimEndSec,
          normalize
        );

        if (format === 'wav') {
          const blob = encodeWav(processed, sampleRate, settings.wavBitDepth);
          triggerBlobDownload(blob, `${safeBase}.wav`);
        } else {
          const blob = await encodeMp3(processed, sampleRate, settings.mp3Bitrate, (pct) => {
            setExportState({ recordingId: item.id, format: 'mp3', progress: pct });
          });
          triggerBlobDownload(blob, `${safeBase}.mp3`);
        }
      } catch {
        setNoticeMessage('Unable to export audio file. Please try again.');
      } finally {
        setExportState(null);
      }
    },
    [settings.mp3Bitrate, settings.wavBitDepth]
  );

  const handleConnectPrimary = useCallback(async () => {
    if (engine.isConnected) {
      if (engine.recordingStatus !== 'idle') {
        const nextNum = recordings.length + 1;
        const item = engine.stopRecording({
          name: `FM-1 Take ${String(nextNum).padStart(2, '0')}`,
          bitDepth: settings.wavBitDepth,
          channelMode: settings.channelMode,
        });
        if (item) {
          setRecordings((prev) => [item, ...prev]);
          saveRecording(item).catch(() => {});
        }
      }
      engine.disconnectInput();
      return;
    }

    const devices = await engine.refreshDevices(true);
    if (devices.length === 0) return;
    const fm1 = devices.find((d) => d.isFm1);
    const usb = devices.find((d) => d.isUsb);
    const targetId =
      fm1?.deviceId || usb?.deviceId || engine.selectedInputId || devices[0]?.deviceId || 'default';
    await engine.connectInput(targetId, settings.channelMode);
  }, [engine, recordings.length, settings.channelMode, settings.wavBitDepth]);

  const handleSelectInput = useCallback(
    async (deviceId: string) => {
      if (!deviceId) return;
      await engine.connectInput(deviceId, settings.channelMode);
    },
    [engine, settings.channelMode]
  );

  const handleStartTestSignal = useCallback(async () => {
    const ok = await engine.connectInput(TEST_SIGNAL_DEVICE_ID, settings.channelMode);
    if (ok) {
      engine.setMonitorEnabled(true);
      setNoticeMessage('FM test signal active with live monitoring.');
    }
  }, [engine, settings.channelMode]);

  const handleStartRecord = useCallback(async () => {
    // Pause any active playback before recording
    if (activeAudioElRef.current) {
      activeAudioElRef.current.pause();
      setPlayingId('');
    }
    await engine.startRecording(settings.channelMode);
  }, [engine, settings.channelMode]);

  const handleStopRecord = useCallback(async () => {
    const nextNum = recordings.length + 1;
    const timestamp = new Date();
    const hh = String(timestamp.getHours()).padStart(2, '0');
    const mm = String(timestamp.getMinutes()).padStart(2, '0');
    const name = `FM-1 Take ${String(nextNum).padStart(2, '0')} (${hh}:${mm})`;

    const item = engine.stopRecording({
      name,
      bitDepth: settings.wavBitDepth,
      channelMode: settings.channelMode,
    });

    if (!item) return;

    setRecordings((prev) => [item, ...prev]);
    try {
      await saveRecording(item);
    } catch {
      setNoticeMessage('Recording is ready, but could not be persisted in local browser storage.');
    }

    if (settings.autoDownload) {
      await handleExport(item, settings.defaultFormat, 0, item.durationSec, settings.normalizeOnExport);
    } else {
      setNoticeMessage(`Saved recording: ${item.name}`);
    }
  }, [engine, handleExport, recordings.length, settings]);

  const handleRenameRecording = useCallback(
    async (id: string, newName: string) => {
      setRecordings((prev) =>
        prev.map((rec) => {
          if (rec.id !== id) return rec;
          const updated = { ...rec, name: newName };
          saveRecording(updated).catch(() => {});
          return updated;
        })
      );
    },
    []
  );

  const handleDeleteRecording = useCallback(
    async (id: string) => {
      if (playingId === id && activeAudioElRef.current) {
        activeAudioElRef.current.pause();
        setPlayingId('');
      }
      setRecordings((prev) => prev.filter((r) => r.id !== id));
      await deleteRecordingById(id).catch(() => {});
    },
    [playingId]
  );

  const handleClearAll = useCallback(async () => {
    if (activeAudioElRef.current) {
      activeAudioElRef.current.pause();
      setPlayingId('');
    }
    setRecordings([]);
    setConfirmClearAll(false);
    await clearAllRecordings().catch(() => {});
  }, []);

  // Keyboard shortcuts (R record/stop, Space pause/resume, M monitor toggle)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }

      if (e.code === 'KeyR' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (engine.recordingStatus === 'idle') {
          handleStartRecord();
        } else {
          handleStopRecord();
        }
      } else if (e.code === 'Space' && engine.recordingStatus !== 'idle') {
        e.preventDefault();
        if (engine.recordingStatus === 'recording') {
          engine.pauseRecording();
        } else {
          engine.resumeRecording();
        }
      } else if (e.code === 'KeyM' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        engine.setMonitorEnabled(!engine.monitorEnabled);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [engine, handleStartRecord, handleStopRecord]);

  const filteredRecordings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return recordings;
    return recordings.filter(
      (r) => r.name.toLowerCase().includes(q) || r.sourceLabel.toLowerCase().includes(q)
    );
  }, [recordings, searchQuery]);

  const estimatedBytes = estimateFileSizeBytes(
    engine.elapsedSec,
    engine.sampleRate,
    settings.channelMode === 'stereo' ? 2 : 1,
    settings.defaultFormat,
    settings.wavBitDepth,
    settings.mp3Bitrate
  );

  const isRec = engine.recordingStatus === 'recording';
  const isPaused = engine.recordingStatus === 'paused';

  return (
    <div className="min-h-screen bg-[#0d0f12] text-neutral-100 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#0d0f12]/95 backdrop-blur-sm border-b border-white/[0.08]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single wordmark */}
          <a
            href="#recorder"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            FM-1 Recorder
          </a>

          {/* Zone 2: Clean single-line text nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-neutral-400">
            <a
              href="#recorder"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Recorder
            </a>
            <a
              href="#recordings"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Recordings
            </a>
            <a
              href="#usb-guide"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              USB Guide
            </a>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              disabled={engine.isConnecting}
              onClick={handleConnectPrimary}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                engine.isConnected
                  ? 'bg-white/[0.08] hover:bg-white/[0.14] text-neutral-100 border border-white/[0.12]'
                  : 'bg-amber-500 hover:bg-amber-400 text-[#0d0f12]'
              }`}
            >
              <Usb className="w-4 h-4" aria-hidden="true" />
              {engine.isConnecting
                ? 'Connecting...'
                : engine.isConnected
                  ? 'Disconnect'
                  : 'Connect USB'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8">
        {/* Error / Status Inline Feedback */}
        {engine.errorMessage && (
          <div
            role="alert"
            className="mt-5 flex items-start justify-between gap-3 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{engine.errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={engine.clearError}
              aria-label="Dismiss notice"
              className="text-red-300/70 hover:text-red-200 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {noticeMessage && !engine.errorMessage && (
          <div
            role="status"
            className="mt-5 flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-sm text-amber-200"
          >
            <span>{noticeMessage}</span>
            <button
              type="button"
              onClick={() => setNoticeMessage(null)}
              aria-label="Dismiss notice"
              className="text-amber-300/70 hover:text-amber-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Primary Capture Workstation */}
        <section id="recorder" className="pt-7 pb-12">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                USB recording studio
              </h1>
              <p className="mt-1 text-sm text-neutral-400 font-mono tabular-nums">
                {engine.isConnected ? (
                  <>
                    <span className="font-sans text-neutral-200">{engine.activeInputLabel}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{(engine.sampleRate / 1000).toFixed(1)} kHz</span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-sans">
                      {settings.channelMode === 'stereo' ? 'Stereo' : 'Mono'}
                    </span>
                  </>
                ) : (
                  <span className="font-sans">
                    M-Vave FM-1 · Direct WAV or MP3 capture with real-time monitoring
                  </span>
                )}
              </p>
            </div>

            {/* Visualizer Mode Segmented Switch */}
            <div
              role="tablist"
              aria-label="Visualizer mode"
              className="inline-flex items-center gap-1 p-1 bg-[#14171c] border border-white/[0.08] rounded-lg self-start sm:self-auto"
            >
              {(
                [
                  { id: 'timeline', label: 'Waveform' },
                  { id: 'oscilloscope', label: 'Oscilloscope' },
                  { id: 'spectrum', label: 'Spectrum' },
                ] as { id: VisualizerMode; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={vizMode === tab.id}
                  onClick={() => setVizMode(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    vizMode === tab.id
                      ? 'bg-[#232832] text-white'
                      : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Asymmetric Studio Split Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_328px] gap-5 items-stretch">
            {/* Left Main Instrument Stage */}
            <div className="flex flex-col gap-4 min-w-0">
              <WaveformStage
                mode={vizMode}
                isConnected={engine.isConnected}
                isTestSignal={engine.isTestSignal}
                recordingStatus={engine.recordingStatus}
                mainAnalyserRef={engine.mainAnalyserRef}
                timelinePeaksRef={engine.timelinePeaksRef}
                meterRef={engine.meterRef}
                onConnectPrompt={handleConnectPrimary}
                onStartTestSignal={handleStartTestSignal}
              />

              <LevelMeters
                meterRef={engine.meterRef}
                isConnected={engine.isConnected}
                channels={settings.channelMode === 'stereo' ? 2 : 1}
                onClearClip={engine.clearClipIndicator}
              />

              {/* Transport Control Deck */}
              <div className="bg-[#14171c] border border-white/[0.08] rounded-lg px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-auto">
                <div>
                  <div className="font-mono text-3xl sm:text-4xl font-semibold tabular-nums tracking-tight text-white">
                    {formatDuration(engine.elapsedSec, true)}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-neutral-400 font-mono tabular-nums">
                    <span>
                      {settings.defaultFormat === 'wav'
                        ? `WAV ${settings.wavBitDepth}-bit`
                        : `MP3 ${settings.mp3Bitrate} kbps`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(estimatedBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans">
                      {isRec
                        ? 'Recording'
                        : isPaused
                          ? 'Paused'
                          : engine.isConnected
                            ? 'Ready to record'
                            : 'Disconnected'}
                    </span>
                  </div>
                </div>

                {/* Transport Buttons */}
                <div className="flex items-center gap-2.5 flex-wrap">
                  {engine.recordingStatus === 'idle' ? (
                    <button
                      type="button"
                      disabled={engine.isConnecting}
                      onClick={handleStartRecord}
                      className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#14171c]"
                    >
                      <Circle className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      Record
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={isRec ? engine.pauseRecording : engine.resumeRecording}
                        className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                      >
                        {isRec ? (
                          <>
                            <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                            Resume
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleStopRecord}
                        className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0d0f12] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#14171c]"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        Stop & save
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Right Control Sidebar */}
            <DevicePanel
              inputDevices={engine.inputDevices}
              outputDevices={engine.outputDevices}
              selectedInputId={engine.selectedInputId}
              selectedOutputId={engine.selectedOutputId}
              isConnected={engine.isConnected}
              isConnecting={engine.isConnecting}
              isRecordingActive={engine.recordingStatus !== 'idle'}
              monitorEnabled={engine.monitorEnabled}
              monitorVolume={engine.monitorVolume}
              inputGain={engine.inputGain}
              limiterEnabled={engine.limiterEnabled}
              supportsOutputRouting={engine.supportsOutputRouting}
              settings={settings}
              onSelectInput={handleSelectInput}
              onRefreshDevices={() => engine.refreshDevices(true)}
              onSelectOutput={engine.selectOutputDevice}
              onToggleMonitor={engine.setMonitorEnabled}
              onChangeMonitorVolume={engine.setMonitorVolume}
              onChangeInputGain={engine.setInputGain}
              onToggleLimiter={engine.setLimiterEnabled}
              onUpdateSettings={handleUpdateSettings}
            />
          </div>
        </section>

        {/* Recordings Library */}
        <section id="recordings" className="pt-10 pb-14 border-t border-white/[0.08]">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="font-display text-2xl font-semibold text-white tracking-tight">
                Recent recordings
              </h2>
              <p className="mt-1 text-sm text-neutral-400 font-mono tabular-nums">
                {recordings.length}{' '}
                <span className="font-sans">
                  {recordings.length === 1 ? 'take saved' : 'takes saved'} in this browser
                </span>
              </p>
            </div>

            {recordings.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                {recordings.length > 2 && (
                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search takes..."
                      className="bg-[#14171c] border border-white/[0.1] rounded-lg pl-8 pr-3 py-1.5 text-xs text-neutral-200 placeholder:text-neutral-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                    />
                  </div>
                )}

                {confirmClearAll ? (
                  <button
                    type="button"
                    onClick={handleClearAll}
                    onBlur={() => setConfirmClearAll(false)}
                    className="px-3 py-1.5 rounded-lg bg-red-500/20 border border-red-500/40 text-xs font-medium text-red-300 hover:bg-red-500/30 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Confirm clear all
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-transparent border border-white/[0.1] text-xs font-medium text-neutral-400 hover:text-red-400 hover:border-red-500/30 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Clear list
                  </button>
                )}
              </div>
            )}
          </div>

          {loadingLibrary ? (
            <div className="space-y-3">
              <div className="h-[112px] rounded-lg bg-[#14171c] border border-white/[0.06] animate-pulse" />
            </div>
          ) : recordings.length === 0 ? (
            <div className="bg-[#14171c]/60 border border-white/[0.07] border-dashed rounded-lg px-6 py-12 text-center">
              <p className="text-sm font-medium text-neutral-200">
                No recordings saved yet
              </p>
              <p className="mt-1 text-xs text-neutral-500 max-w-md mx-auto">
                When you click Stop & save, each take appears here with a waveform player, start/end trim controls, and WAV or MP3 download.
              </p>
            </div>
          ) : filteredRecordings.length === 0 ? (
            <div className="py-10 text-center text-sm text-neutral-400">
              No recordings match “{searchQuery}”.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRecordings.map((item) => (
                <RecordingCard
                  key={item.id}
                  item={item}
                  isPlaying={playingId === item.id}
                  exportState={exportState}
                  normalizeOnExport={settings.normalizeOnExport}
                  onRequestPlay={handleRequestPlay}
                  onRename={handleRenameRecording}
                  onDelete={handleDeleteRecording}
                  onExport={handleExport}
                />
              ))}
            </div>
          )}
        </section>

        {/* USB Connection Guide */}
        <UsbGuideSection />
      </main>

      <footer className="border-t border-white/[0.07] py-6">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-center text-xs text-neutral-500">
          <span>2027 © - Lisandro Carnielli, MD</span>
        </div>
      </footer>
    </div>
  );
}
