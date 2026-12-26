import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Loader2,
  Pause,
  Pencil,
  Play,
  Scissors,
  Trash2,
} from 'lucide-react';
import {
  formatBytes,
  formatDuration,
  formatShortTime,
  formatTimestampLabel,
} from '../lib/formatters';
import type { AudioFormat, ExportProgressState, RecordingItem } from '../types';

interface RecordingCardProps {
  item: RecordingItem;
  isPlaying: boolean;
  exportState: ExportProgressState | null;
  normalizeOnExport: boolean;
  onRequestPlay: (id: string, audioEl: HTMLAudioElement | null) => void;
  onRename: (id: string, newName: string) => void;
  onDelete: (id: string) => void;
  onExport: (
    item: RecordingItem,
    format: AudioFormat,
    trimStartSec: number,
    trimEndSec: number,
    normalize: boolean
  ) => void;
}

export function RecordingCard({
  item,
  isPlaying,
  exportState,
  normalizeOnExport,
  onRequestPlay,
  onRename,
  onDelete,
  onExport,
}: RecordingCardProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState(item.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showTrim, setShowTrim] = useState(false);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(item.durationSec);

  useEffect(() => {
    const url = URL.createObjectURL(item.wavBlob);
    setAudioUrl(url);
    return () => {
      setAudioUrl(null);
      URL.revokeObjectURL(url);
    };
  }, [item.wavBlob]);

  useEffect(() => {
    setTrimEnd(item.durationSec);
    setTrimStart(0);
  }, [item.id, item.durationSec]);

  useEffect(() => {
    setDraftName(item.name);
  }, [item.name]);

  const progressRatio = item.durationSec > 0 ? Math.min(1, currentTime / item.durationSec) : 0;
  const trimStartRatio = item.durationSec > 0 ? trimStart / item.durationSec : 0;
  const trimEndRatio = item.durationSec > 0 ? trimEnd / item.durationSec : 1;

  const isExportingThis = exportState?.recordingId === item.id;

  const waveformBars = useMemo(() => {
    const target = 96;
    const src = item.peaks;
    if (!src || src.length === 0) return new Array(target).fill(0.08);
    const out: number[] = [];
    for (let i = 0; i < target; i++) {
      const idx = Math.floor((i / target) * src.length);
      out.push(Math.max(0.05, Math.min(1, src[idx] ?? 0.05)));
    }
    return out;
  }, [item.peaks]);

  const handleTogglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (!isPlaying) {
      if (el.currentTime < trimStart || el.currentTime >= trimEnd - 0.05) {
        el.currentTime = trimStart;
      }
      onRequestPlay(item.id, el);
    } else {
      el.pause();
      onRequestPlay('', null);
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetSec = ratio * item.durationSec;
    if (audioRef.current) {
      audioRef.current.currentTime = targetSec;
    }
    setCurrentTime(targetSec);
  };

  const commitRename = () => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== item.name) {
      onRename(item.id, trimmed);
    } else {
      setDraftName(item.name);
    }
    setIsEditingName(false);
  };

  const activeDuration = Math.max(0.01, trimEnd - trimStart);
  const isTrimmed = trimStart > 0.05 || trimEnd < item.durationSec - 0.05;

  return (
    <article className="bg-[#14171c] border border-white/[0.08] rounded-lg p-4 sm:p-5 transition-colors hover:border-white/[0.14]">
      <audio
        ref={audioRef}
        src={audioUrl ?? undefined}
        preload="metadata"
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setCurrentTime(t);
          if (isPlaying && t >= trimEnd) {
            e.currentTarget.pause();
            e.currentTarget.currentTime = trimStart;
            onRequestPlay('', null);
          }
        }}
        onEnded={() => {
          setCurrentTime(trimStart);
          onRequestPlay('', null);
        }}
      />

      {/* Top row: Title + Metadata + Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3.5">
        <div className="min-w-0 flex-1">
          {isEditingName ? (
            <div className="flex items-center gap-2 max-w-sm">
              <input
                type="text"
                autoFocus
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename();
                  if (e.key === 'Escape') {
                    setDraftName(item.name);
                    setIsEditingName(false);
                  }
                }}
                onBlur={commitRename}
                className="w-full bg-[#090b0e] border border-amber-500/60 rounded px-2.5 py-1 text-sm text-white focus:outline-none"
              />
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  commitRename();
                }}
                aria-label="Save name"
                className="p-1.5 rounded bg-amber-500 text-[#0d0f12] hover:bg-amber-400 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="font-display text-base font-semibold text-white truncate">
                {item.name}
              </h3>
              <button
                type="button"
                onClick={() => setIsEditingName(true)}
                title="Rename recording"
                aria-label="Rename recording"
                className="p-1 text-neutral-500 hover:text-neutral-200 transition-colors cursor-pointer shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Unboxed clean metadata line (zero-pill rule) */}
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-400 font-mono tabular-nums">
            <span>{formatDuration(item.durationSec, false)}</span>
            <span aria-hidden="true">·</span>
            <span>{(item.sampleRate / 1000).toFixed(1)} kHz</span>
            <span aria-hidden="true">·</span>
            <span>{item.channels > 1 ? 'Stereo' : 'Mono'}</span>
            <span aria-hidden="true">·</span>
            <span>{formatBytes(item.sizeBytes)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-sans">{formatTimestampLabel(item.createdAt)}</span>
          </div>
        </div>

        {/* Export & Utility Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isExportingThis}
            onClick={() => onExport(item, 'wav', trimStart, trimEnd, normalizeOnExport)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-medium text-neutral-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {isExportingThis && exportState.format === 'wav' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            WAV
          </button>

          <button
            type="button"
            disabled={isExportingThis}
            onClick={() => onExport(item, 'mp3', trimStart, trimEnd, normalizeOnExport)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-xs font-semibold text-[#0d0f12] transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {isExportingThis && exportState.format === 'mp3' ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>MP3 {exportState.progress}%</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>MP3</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowTrim((v) => !v)}
            title="Trim start or end before exporting"
            aria-label="Trim audio"
            className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
              showTrim || isTrimmed
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-transparent border-white/[0.08] text-neutral-400 hover:text-white'
            }`}
          >
            <Scissors className="w-3.5 h-3.5" />
          </button>

          {confirmDelete ? (
            <button
              type="button"
              onClick={() => onDelete(item.id)}
              onBlur={() => setConfirmDelete(false)}
              className="px-2.5 py-1.5 rounded-md bg-red-500/20 border border-red-500/50 text-xs font-medium text-red-300 hover:bg-red-500/30 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Confirm
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              title="Delete recording"
              aria-label="Delete recording"
              className="p-1.5 rounded-md border border-white/[0.08] text-neutral-500 hover:text-red-400 hover:border-red-500/30 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Interactive Waveform Player */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-label={isPlaying ? 'Pause playback' : 'Play recording'}
          className="w-10 h-10 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.1] flex items-center justify-center text-white transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        <div className="flex-1 min-w-0">
          <div
            role="slider"
            tabIndex={0}
            aria-label="Playback position"
            aria-valuemin={0}
            aria-valuemax={Math.round(item.durationSec)}
            aria-valuenow={Math.round(currentTime)}
            onClick={handleSeek}
            className="relative h-12 bg-[#090b0e] rounded-md border border-white/[0.06] px-2 flex items-center gap-[2px] cursor-pointer overflow-hidden select-none"
          >
            {/* Trim masked overlays */}
            {trimStartRatio > 0.005 && (
              <div
                className="pointer-events-none absolute inset-y-0 left-0 bg-black/65 border-r border-amber-400/70 z-10"
                style={{ width: `${trimStartRatio * 100}%` }}
              />
            )}
            {trimEndRatio < 0.995 && (
              <div
                className="pointer-events-none absolute inset-y-0 right-0 bg-black/65 border-l border-amber-400/70 z-10"
                style={{ width: `${(1 - trimEndRatio) * 100}%` }}
              />
            )}

            {waveformBars.map((amp, i) => {
              const ratio = i / waveformBars.length;
              const isPast = ratio <= progressRatio;
              return (
                <div
                  key={i}
                  className="flex-1 rounded-[1px] transition-colors duration-75"
                  style={{
                    height: `${Math.max(10, amp * 84)}%`,
                    backgroundColor: isPast ? '#f59e0b' : 'rgba(255, 255, 255, 0.22)',
                  }}
                />
              );
            })}

            {/* Current playhead line */}
            <div
              className="pointer-events-none absolute inset-y-0 w-[1.5px] bg-white z-20"
              style={{ left: `${progressRatio * 100}%` }}
            />
          </div>
        </div>

        <span className="font-mono text-xs tabular-nums text-neutral-400 w-12 text-right shrink-0">
          {formatShortTime(currentTime)}
        </span>
      </div>

      {/* Optional Trim Controls */}
      {showTrim && (
        <div className="mt-4 pt-3.5 border-t border-white/[0.07] grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <label htmlFor={`trim-start-${item.id}`}>Trim start</label>
              <span className="font-mono tabular-nums text-amber-300">
                {formatDuration(trimStart, false)}
              </span>
            </div>
            <input
              id={`trim-start-${item.id}`}
              type="range"
              min={0}
              max={Math.max(0, item.durationSec - 0.1)}
              step={0.05}
              value={trimStart}
              onChange={(e) => {
                const next = Math.min(Number(e.target.value), trimEnd - 0.1);
                setTrimStart(Math.max(0, next));
              }}
              className="studio-slider w-full"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <label htmlFor={`trim-end-${item.id}`}>Trim end</label>
              <span className="font-mono tabular-nums text-amber-300">
                {formatDuration(trimEnd, false)}
              </span>
            </div>
            <input
              id={`trim-end-${item.id}`}
              type="range"
              min={0.1}
              max={item.durationSec}
              step={0.05}
              value={trimEnd}
              onChange={(e) => {
                const next = Math.max(Number(e.target.value), trimStart + 0.1);
                setTrimEnd(Math.min(item.durationSec, next));
              }}
              className="studio-slider w-full"
            />
          </div>

          <div className="sm:col-span-2 flex items-center justify-between text-xs text-neutral-400">
            <span>
              Selected duration:{' '}
              <strong className="font-mono tabular-nums text-neutral-200">
                {formatDuration(activeDuration, false)}
              </strong>{' '}
              (applied when downloading WAV or MP3)
            </span>
            {isTrimmed && (
              <button
                type="button"
                onClick={() => {
                  setTrimStart(0);
                  setTrimEnd(item.durationSec);
                }}
                className="text-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
              >
                Reset trim
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
