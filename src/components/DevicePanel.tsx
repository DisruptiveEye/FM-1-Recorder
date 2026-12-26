import { Headphones, RefreshCw, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import { TEST_SIGNAL_DEVICE_ID } from '../hooks/useAudioEngine';
import type {
  AudioDeviceOption,
  AudioFormat,
  ChannelMode,
  Mp3Bitrate,
  RecordingSettings,
  WavBitDepth,
} from '../types';

interface DevicePanelProps {
  inputDevices: AudioDeviceOption[];
  outputDevices: AudioDeviceOption[];
  selectedInputId: string;
  selectedOutputId: string;
  isConnected: boolean;
  isConnecting: boolean;
  isRecordingActive: boolean;
  monitorEnabled: boolean;
  monitorVolume: number;
  inputGain: number;
  limiterEnabled: boolean;
  supportsOutputRouting: boolean;
  settings: RecordingSettings;
  onSelectInput: (deviceId: string) => void;
  onRefreshDevices: () => void;
  onSelectOutput: (deviceId: string) => void;
  onToggleMonitor: (enabled: boolean) => void;
  onChangeMonitorVolume: (vol: number) => void;
  onChangeInputGain: (gain: number) => void;
  onToggleLimiter: (enabled: boolean) => void;
  onUpdateSettings: (partial: Partial<RecordingSettings>) => void;
}

export function DevicePanel({
  inputDevices,
  outputDevices,
  selectedInputId,
  selectedOutputId,
  isConnected,
  isConnecting,
  isRecordingActive,
  monitorEnabled,
  monitorVolume,
  inputGain,
  limiterEnabled,
  supportsOutputRouting,
  settings,
  onSelectInput,
  onRefreshDevices,
  onSelectOutput,
  onToggleMonitor,
  onChangeMonitorVolume,
  onChangeInputGain,
  onToggleLimiter,
  onUpdateSettings,
}: DevicePanelProps) {
  const gainDb =
    inputGain <= 0.01
      ? '-∞'
      : `${20 * Math.log10(inputGain) >= 0 ? '+' : ''}${(20 * Math.log10(inputGain)).toFixed(1)}`;
  const selectedDevice = inputDevices.find((d) => d.deviceId === selectedInputId);

  return (
    <aside className="flex flex-col gap-5 bg-[#14171c] border border-white/[0.08] rounded-lg p-5 h-full">
      {/* Input Device Section */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="audio-input-select"
            className="text-sm font-semibold text-neutral-100"
          >
            Audio input
          </label>
          <button
            type="button"
            onClick={onRefreshDevices}
            title="Refresh USB device list"
            className="inline-flex items-center gap-1.5 text-xs text-neutral-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded px-1.5 py-0.5"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Refresh
          </button>
        </div>

        <select
          id="audio-input-select"
          value={selectedInputId}
          disabled={isConnecting || isRecordingActive}
          onChange={(e) => onSelectInput(e.target.value)}
          className="w-full bg-[#090b0e] border border-white/[0.12] rounded-lg px-3 py-2.5 text-sm text-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-50"
        >
          {inputDevices.length === 0 && (
            <option value="">No USB device detected</option>
          )}
          {inputDevices.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.isFm1 ? `${d.label} (M-Vave detected)` : d.isUsb ? `${d.label} (USB)` : d.label}
            </option>
          ))}
          <option value={TEST_SIGNAL_DEVICE_ID}>FM Test Signal (Stereo)</option>
        </select>

        {selectedDevice?.isFm1 && (
          <p className="text-xs text-emerald-400">
            M-Vave FM-1 detected and prioritized automatically.
          </p>
        )}
        {isRecordingActive && (
          <p className="text-xs text-neutral-500">
            Stop recording to switch the audio input.
          </p>
        )}
      </section>

      <div className="h-px bg-white/[0.07]" />

      {/* Live Monitoring Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Headphones className="w-4 h-4 text-neutral-300" aria-hidden="true" />
            <span className="text-sm font-semibold text-neutral-100">Live monitoring</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={monitorEnabled}
            onClick={() => onToggleMonitor(!monitorEnabled)}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
              monitorEnabled
                ? 'bg-amber-500 text-[#0d0f12]'
                : 'bg-white/[0.07] text-neutral-300 hover:bg-white/[0.12]'
            }`}
          >
            {monitorEnabled ? (
              <>
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                On
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                Muted
              </>
            )}
          </button>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <label htmlFor="monitor-volume">Monitor volume</label>
            <span className="font-mono tabular-nums text-neutral-200">
              {Math.round(monitorVolume * 100)}%
            </span>
          </div>
          <input
            id="monitor-volume"
            type="range"
            min={0}
            max={1.5}
            step={0.01}
            value={monitorVolume}
            disabled={!monitorEnabled}
            onChange={(e) => onChangeMonitorVolume(Number(e.target.value))}
            className="studio-slider w-full"
          />
        </div>

        {supportsOutputRouting && outputDevices.length > 0 && (
          <div className="space-y-1">
            <label htmlFor="audio-output-select" className="text-xs text-neutral-400 block">
              Audio output
            </label>
            <select
              id="audio-output-select"
              value={selectedOutputId}
              onChange={(e) => onSelectOutput(e.target.value)}
              className="w-full bg-[#090b0e] border border-white/[0.12] rounded-md px-2.5 py-2 text-xs text-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <option value="default">System default output</option>
              {outputDevices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <p className="text-xs text-neutral-500 leading-relaxed">
          Plays incoming audio through your computer in real time. Use headphones if recording from an open microphone to prevent feedback.
        </p>
      </section>

      <div className="h-px bg-white/[0.07]" />

      {/* Input Gain & Limiter */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="input-gain" className="text-sm font-semibold text-neutral-100">
            Input gain
          </label>
          <button
            type="button"
            onClick={() => onChangeInputGain(1.0)}
            title="Reset gain to 0.0 dB"
            className="font-mono text-xs tabular-nums text-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
          >
            {gainDb} dB
          </button>
        </div>

        <input
          id="input-gain"
          type="range"
          min={0}
          max={2.5}
          step={0.01}
          value={inputGain}
          onChange={(e) => onChangeInputGain(Number(e.target.value))}
          className="studio-slider w-full"
        />

        <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer select-none">
          <span className="flex items-center gap-2 text-xs text-neutral-300">
            <ShieldCheck className="w-4 h-4 text-neutral-400" aria-hidden="true" />
            Soft anti-clip limiter
          </span>
          <input
            type="checkbox"
            checked={limiterEnabled}
            onChange={(e) => onToggleLimiter(e.target.checked)}
            className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
          />
        </label>
      </section>

      <div className="h-px bg-white/[0.07]" />

      {/* Recording Format Defaults */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-neutral-100">File format</h3>

        {/* WAV / MP3 segmented switch */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#090b0e] rounded-lg border border-white/[0.06]">
          {(['wav', 'mp3'] as AudioFormat[]).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => onUpdateSettings({ defaultFormat: fmt })}
              className={`py-1.5 px-3 rounded-md text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                settings.defaultFormat === fmt
                  ? 'bg-[#1f242c] text-white shadow-sm'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              {fmt === 'wav' ? 'WAV' : 'MP3'}
            </button>
          ))}
        </div>

        {/* Quality selector based on format */}
        {settings.defaultFormat === 'wav' ? (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-neutral-400">Bit depth</span>
            <div className="flex items-center gap-1">
              {([16, 24] as WavBitDepth[]).map((bits) => (
                <button
                  key={bits}
                  type="button"
                  onClick={() => onUpdateSettings({ wavBitDepth: bits })}
                  className={`px-2.5 py-1 rounded font-mono text-[11px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    settings.wavBitDepth === bits
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'bg-[#090b0e] text-neutral-400 border border-white/[0.08] hover:text-neutral-200'
                  }`}
                >
                  {bits}-bit
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-neutral-400">MP3 bitrate</span>
            <div className="flex items-center gap-1">
              {([128, 192, 320] as Mp3Bitrate[]).map((kbps) => (
                <button
                  key={kbps}
                  type="button"
                  onClick={() => onUpdateSettings({ mp3Bitrate: kbps })}
                  className={`px-2 py-1 rounded font-mono text-[11px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    settings.mp3Bitrate === kbps
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'bg-[#090b0e] text-neutral-400 border border-white/[0.08] hover:text-neutral-200'
                  }`}
                >
                  {kbps}k
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Channels */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-neutral-400">Channels</span>
          <div className="flex items-center gap-1">
            {([
              { id: 'stereo', label: 'Stereo' },
              { id: 'mono', label: 'Mono' },
            ] as { id: ChannelMode; label: string }[]).map((ch) => (
              <button
                key={ch.id}
                type="button"
                disabled={isRecordingActive}
                onClick={() => onUpdateSettings({ channelMode: ch.id })}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40 ${
                  settings.channelMode === ch.id
                    ? 'bg-white/[0.12] text-white'
                    : 'bg-[#090b0e] text-neutral-400 border border-white/[0.08] hover:text-neutral-200'
                }`}
              >
                {ch.label}
              </button>
            ))}
          </div>
        </div>

        {/* Extra toggles */}
        <div className="space-y-2 pt-1">
          <label className="flex items-center justify-between gap-3 text-xs text-neutral-300 cursor-pointer select-none">
            <span>Normalize volume (-1 dB)</span>
            <input
              type="checkbox"
              checked={settings.normalizeOnExport}
              onChange={(e) => onUpdateSettings({ normalizeOnExport: e.target.checked })}
              className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between gap-3 text-xs text-neutral-300 cursor-pointer select-none">
            <span>Auto-download on stop</span>
            <input
              type="checkbox"
              checked={settings.autoDownload}
              onChange={(e) => onUpdateSettings({ autoDownload: e.target.checked })}
              className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
            />
          </label>
        </div>

        {!isConnected && (
          <p className="text-[11px] text-neutral-500 pt-1">
            Recordings are stored as lossless WAV masters in your browser and can be exported as WAV or MP3 anytime.
          </p>
        )}
      </section>
    </aside>
  );
}
