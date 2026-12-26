import { useEffect, useRef } from 'react';
import { dbToMeterPercent, formatDb } from '../lib/formatters';
import type { LiveMeterSnapshot } from '../types';

interface LevelMetersProps {
  meterRef: React.MutableRefObject<LiveMeterSnapshot>;
  isConnected: boolean;
  channels: number;
  onClearClip: () => void;
}

export function LevelMeters({ meterRef, isConnected, channels, onClearClip }: LevelMetersProps) {
  const barLRef = useRef<HTMLDivElement | null>(null);
  const barRRef = useRef<HTMLDivElement | null>(null);
  const rmsLRef = useRef<HTMLDivElement | null>(null);
  const rmsRRef = useRef<HTMLDivElement | null>(null);
  const holdLRef = useRef<HTMLDivElement | null>(null);
  const holdRRef = useRef<HTMLDivElement | null>(null);
  const dbLTextRef = useRef<HTMLSpanElement | null>(null);
  const dbRTextRef = useRef<HTMLSpanElement | null>(null);
  const clipBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    let rafId = 0;

    const update = () => {
      const m = meterRef.current;
      const pctPeakL = dbToMeterPercent(m.peakL);
      const pctPeakR = dbToMeterPercent(m.peakR);
      const pctRmsL = dbToMeterPercent(m.rmsL);
      const pctRmsR = dbToMeterPercent(m.rmsR);
      const pctHoldL = dbToMeterPercent(m.holdL);
      const pctHoldR = dbToMeterPercent(m.holdR);

      if (barLRef.current) barLRef.current.style.width = `${pctPeakL}%`;
      if (barRRef.current) barRRef.current.style.width = `${pctPeakR}%`;
      if (rmsLRef.current) rmsLRef.current.style.width = `${pctRmsL}%`;
      if (rmsRRef.current) rmsRRef.current.style.width = `${pctRmsR}%`;

      if (holdLRef.current) {
        holdLRef.current.style.left = `${Math.min(99.2, pctHoldL)}%`;
        holdLRef.current.style.opacity = pctHoldL > 2 ? '1' : '0';
      }
      if (holdRRef.current) {
        holdRRef.current.style.left = `${Math.min(99.2, pctHoldR)}%`;
        holdRRef.current.style.opacity = pctHoldR > 2 ? '1' : '0';
      }

      if (dbLTextRef.current) {
        dbLTextRef.current.textContent = isConnected ? formatDb(m.holdL) : '-∞ dB';
      }
      if (dbRTextRef.current) {
        dbRTextRef.current.textContent = isConnected ? formatDb(m.holdR) : '-∞ dB';
      }

      if (clipBtnRef.current) {
        if (m.clipped) {
          clipBtnRef.current.dataset.clipped = 'true';
        } else {
          clipBtnRef.current.dataset.clipped = 'false';
        }
      }

      rafId = window.requestAnimationFrame(update);
    };

    rafId = window.requestAnimationFrame(update);
    return () => window.cancelAnimationFrame(rafId);
  }, [isConnected, meterRef]);

  const meterGradient =
    'linear-gradient(90deg, #10b981 0%, #10b981 70%, #f59e0b 70%, #f59e0b 91%, #ef4444 91%, #ef4444 100%)';

  return (
    <div className="bg-[#14171c] border border-white/[0.08] rounded-lg px-4 py-3.5">
      <div className="flex items-center justify-between gap-4 mb-2.5">
        <div className="flex items-center gap-2 text-xs text-neutral-400">
          <span className="font-medium text-neutral-200">Input meters</span>
          <span aria-hidden="true">·</span>
          <span>dBFS Peak / RMS</span>
        </div>
        <button
          ref={clipBtnRef}
          type="button"
          data-clipped="false"
          onClick={onClearClip}
          title="Click to reset clipping indicator"
          className="font-mono text-[11px] font-medium px-2 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 data-[clipped=true]:bg-red-500/20 data-[clipped=true]:text-red-400 data-[clipped=true]:border-red-500/50 data-[clipped=false]:bg-transparent data-[clipped=false]:text-neutral-500 data-[clipped=false]:border-white/10"
        >
          CLIP
        </button>
      </div>

      <div className="space-y-2">
        {/* Channel L */}
        <div className="grid grid-cols-[18px_1fr_58px] items-center gap-3">
          <span className="font-mono text-[11px] text-neutral-400 font-medium">
            {channels > 1 ? 'L' : 'M'}
          </span>
          <div className="relative h-3 bg-[#090b0e] rounded-sm overflow-hidden border border-white/[0.06]">
            <div
              ref={barLRef}
              className="absolute inset-y-0 left-0 opacity-35"
              style={{ width: '0%', background: meterGradient }}
            />
            <div
              ref={rmsLRef}
              className="absolute inset-y-0 left-0"
              style={{ width: '0%', background: meterGradient }}
            />
            <div
              ref={holdLRef}
              className="absolute inset-y-0 w-[2px] bg-white opacity-0"
              style={{ left: '0%' }}
            />
          </div>
          <span
            ref={dbLTextRef}
            className="font-mono text-[11px] text-neutral-300 text-right tabular-nums"
          >
            -∞ dB
          </span>
        </div>

        {/* Channel R (only when stereo) */}
        {channels > 1 && (
          <div className="grid grid-cols-[18px_1fr_58px] items-center gap-3">
            <span className="font-mono text-[11px] text-neutral-400 font-medium">R</span>
            <div className="relative h-3 bg-[#090b0e] rounded-sm overflow-hidden border border-white/[0.06]">
              <div
                ref={barRRef}
                className="absolute inset-y-0 left-0 opacity-35"
                style={{ width: '0%', background: meterGradient }}
              />
              <div
                ref={rmsRRef}
                className="absolute inset-y-0 left-0"
                style={{ width: '0%', background: meterGradient }}
              />
              <div
                ref={holdRRef}
                className="absolute inset-y-0 w-[2px] bg-white opacity-0"
                style={{ left: '0%' }}
              />
            </div>
            <span
              ref={dbRTextRef}
              className="font-mono text-[11px] text-neutral-300 text-right tabular-nums"
            >
              -∞ dB
            </span>
          </div>
        )}
      </div>

      {/* dB Scale */}
      <div className="grid grid-cols-[18px_1fr_58px] gap-3 mt-1.5">
        <span />
        <div className="flex items-center justify-between font-mono text-[10px] text-neutral-500 tabular-nums select-none">
          <span>-60</span>
          <span>-42</span>
          <span>-24</span>
          <span>-12</span>
          <span>-6</span>
          <span>0</span>
        </div>
        <span />
      </div>
    </div>
  );
}
