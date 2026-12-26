import { useEffect, useRef } from 'react';
import { Mic, Radio } from 'lucide-react';
import type { LiveMeterSnapshot, RecordingStatus, VisualizerMode } from '../types';

interface WaveformStageProps {
  mode: VisualizerMode;
  isConnected: boolean;
  isTestSignal: boolean;
  recordingStatus: RecordingStatus;
  mainAnalyserRef: React.MutableRefObject<AnalyserNode | null>;
  timelinePeaksRef: React.MutableRefObject<number[]>;
  meterRef: React.MutableRefObject<LiveMeterSnapshot>;
  onConnectPrompt: () => void;
  onStartTestSignal: () => void;
}

export function WaveformStage({
  mode,
  isConnected,
  isTestSignal,
  recordingStatus,
  mainAnalyserRef,
  timelinePeaksRef,
  meterRef,
  onConnectPrompt,
  onStartTestSignal,
}: WaveformStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const previewHistoryRef = useRef<number[]>([]);
  const fftPeakCapsRef = useRef<number[]>(new Array(64).fill(0));

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const timeData = new Float32Array(2048);
    const freqData = new Uint8Array(1024);
    let lastPreviewSampleTime = 0;

    const drawGrid = (w: number, h: number, dpr: number) => {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = Math.max(1, dpr * 0.75);

      const midY = h / 2;
      // Horizontal dB lines
      const ratios = [0.1, 0.25, 0.5, 0.75, 0.9];
      for (const r of ratios) {
        const y = Math.round(h * r) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Vertical time grid lines
      const vCols = 10;
      for (let i = 1; i < vCols; i++) {
        const x = Math.round((w / vCols) * i) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }

      // Center zero-axis slightly brighter
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(w, midY);
      ctx.stroke();

      // Scale annotations (left edge)
      if (mode !== 'spectrum') {
        ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('0 dB', 10 * dpr, 8 * dpr);
        ctx.fillText('-6', 10 * dpr, h * 0.25 + 4 * dpr);
        ctx.fillText('-∞', 10 * dpr, midY + 4 * dpr);
        ctx.textBaseline = 'bottom';
        ctx.fillText('-6', 10 * dpr, h * 0.75 - 4 * dpr);
        ctx.fillText('0 dB', 10 * dpr, h - 8 * dpr);
      }
    };

    const render = (now: number) => {
      const w = canvas.width;
      const h = canvas.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const midY = h / 2;
      const isRec = recordingStatus === 'recording';
      const isPaused = recordingStatus === 'paused';
      const primaryColor = isRec ? '#ef4444' : isPaused ? '#f59e0b' : '#f59e0b';
      const primaryFill = isRec
        ? 'rgba(239, 68, 68, 0.24)'
        : 'rgba(245, 158, 11, 0.2)';

      // Clear background
      ctx.fillStyle = '#090b0e';
      ctx.fillRect(0, 0, w, h);

      drawGrid(w, h, dpr);

      if (!isConnected) {
        rafId = window.requestAnimationFrame(render);
        return;
      }

      const analyser = mainAnalyserRef.current;

      if (mode === 'timeline') {
        const barWidth = Math.max(2 * dpr, 2.5 * dpr);
        const gap = Math.max(1 * dpr, 1.5 * dpr);
        const step = barWidth + gap;
        const maxBars = Math.max(1, Math.floor((w - 52 * dpr) / step));
        const startX = 42 * dpr;

        let peaks: number[];
        if (isRec || isPaused) {
          const raw = timelinePeaksRef.current;
          // Show most recent scrolling window matching canvas width
          peaks = raw.length > maxBars ? raw.slice(raw.length - maxBars) : raw;
        } else {
          // Live idle preview strip
          if (now - lastPreviewSampleTime > 38) {
            const p = Math.max(meterRef.current.peakL, meterRef.current.peakR);
            previewHistoryRef.current.push(Math.min(1, p));
            if (previewHistoryRef.current.length > maxBars) {
              previewHistoryRef.current.splice(0, previewHistoryRef.current.length - maxBars);
            }
            lastPreviewSampleTime = now;
          }
          peaks = previewHistoryRef.current;
        }

        const usableHalfH = h * 0.43;

        for (let i = 0; i < peaks.length; i++) {
          const amp = Math.max(0.015, Math.min(1, peaks[i]));
          const barH = amp * usableHalfH;
          const x = startX + i * step;

          ctx.fillStyle = amp >= 0.96 ? '#ef4444' : primaryColor;
          ctx.globalAlpha = isPaused ? 0.55 : 0.92;
          ctx.fillRect(x, midY - barH, barWidth, Math.max(2 * dpr, barH * 2));
        }
        ctx.globalAlpha = 1;

        // Playhead line at right edge of active recording envelope
        if (peaks.length > 0) {
          const headX = Math.min(w - 6 * dpr, startX + peaks.length * step);
          ctx.strokeStyle = isRec ? '#ef4444' : 'rgba(245, 158, 11, 0.85)';
          ctx.lineWidth = Math.max(1.5, 2 * dpr);
          ctx.beginPath();
          ctx.moveTo(headX, 0);
          ctx.lineTo(headX, h);
          ctx.stroke();

          ctx.fillStyle = isRec ? '#ef4444' : '#f59e0b';
          ctx.beginPath();
          ctx.moveTo(headX - 5 * dpr, 0);
          ctx.lineTo(headX + 5 * dpr, 0);
          ctx.lineTo(headX, 8 * dpr);
          ctx.closePath();
          ctx.fill();
        }
      } else if (mode === 'oscilloscope' && analyser) {
        analyser.getFloatTimeDomainData(timeData);

        // Simple rising zero-crossing trigger for steady instrument display
        let triggerIdx = 0;
        const searchLimit = Math.min(512, timeData.length / 2);
        for (let i = 1; i < searchLimit; i++) {
          if (timeData[i - 1] < 0 && timeData[i] >= 0) {
            triggerIdx = i;
            break;
          }
        }

        const samplesToDraw = Math.min(1024, timeData.length - triggerIdx);
        const startX = 40 * dpr;
        const drawW = w - startX - 12 * dpr;
        const usableHalfH = h * 0.42;

        // Subtle area fill
        ctx.beginPath();
        ctx.moveTo(startX, midY);
        for (let i = 0; i < samplesToDraw; i++) {
          const x = startX + (i / (samplesToDraw - 1)) * drawW;
          const y = midY - Math.max(-1, Math.min(1, timeData[triggerIdx + i])) * usableHalfH;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(startX + drawW, midY);
        ctx.closePath();
        ctx.fillStyle = primaryFill;
        ctx.fill();

        // Crisp trace stroke
        ctx.beginPath();
        for (let i = 0; i < samplesToDraw; i++) {
          const x = startX + (i / (samplesToDraw - 1)) * drawW;
          const y = midY - Math.max(-1, Math.min(1, timeData[triggerIdx + i])) * usableHalfH;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = primaryColor;
        ctx.lineWidth = Math.max(1.75, 2.2 * dpr);
        ctx.lineJoin = 'round';
        ctx.stroke();
      } else if (mode === 'spectrum' && analyser) {
        analyser.getByteFrequencyData(freqData);
        const bands = 64;
        const padX = 24 * dpr;
        const padBottom = 26 * dpr;
        const padTop = 18 * dpr;
        const plotW = w - padX * 2;
        const plotH = h - padBottom - padTop;
        const gap = Math.max(2 * dpr, plotW * 0.004);
        const barW = (plotW - gap * (bands - 1)) / bands;

        const minBin = 2;
        const maxBin = Math.min(freqData.length - 1, 700);
        const logRatio = Math.pow(maxBin / minBin, 1 / bands);

        for (let b = 0; b < bands; b++) {
          const startBin = Math.floor(minBin * Math.pow(logRatio, b));
          const endBin = Math.max(startBin + 1, Math.floor(minBin * Math.pow(logRatio, b + 1)));
          let maxVal = 0;
          for (let i = startBin; i <= endBin && i < freqData.length; i++) {
            if (freqData[i] > maxVal) maxVal = freqData[i];
          }
          const norm = maxVal / 255;
          const cap = fftPeakCapsRef.current[b];
          fftPeakCapsRef.current[b] = norm >= cap ? norm : Math.max(0, cap - 0.009);

          const x = padX + b * (barW + gap);
          const barH = Math.max(2 * dpr, norm * plotH);
          const y = h - padBottom - barH;

          ctx.fillStyle = norm > 0.88 ? '#ef4444' : primaryColor;
          ctx.globalAlpha = 0.86;
          ctx.fillRect(x, y, barW, barH);
          ctx.globalAlpha = 1;

          // Peak cap tick
          const capY = h - padBottom - fftPeakCapsRef.current[b] * plotH;
          if (fftPeakCapsRef.current[b] > 0.02) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
            ctx.fillRect(x, capY - 2 * dpr, barW, Math.max(1.5, 2 * dpr));
          }
        }

        // Frequency axis labels
        const labels = [
          { text: '60 Hz', pos: 0.06 },
          { text: '200 Hz', pos: 0.25 },
          { text: '1 kHz', pos: 0.5 },
          { text: '4 kHz', pos: 0.74 },
          { text: '16 kHz', pos: 0.96 },
        ];
        ctx.font = `${10 * dpr}px "JetBrains Mono", monospace`;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        for (const lbl of labels) {
          ctx.fillText(lbl.text, padX + plotW * lbl.pos, h - 6 * dpr);
        }
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [isConnected, mainAnalyserRef, meterRef, mode, recordingStatus, timelinePeaksRef]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[280px] sm:h-[320px] lg:h-[350px] bg-[#090b0e] border border-white/10 rounded-lg overflow-hidden"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />

      {/* Live indicator corner label when active */}
      {isConnected && (
        <div className="pointer-events-none absolute top-3 right-3.5 flex items-center gap-2 font-mono text-[11px] tracking-wide text-neutral-300 bg-[#0d0f12]/80 px-2.5 py-1 rounded border border-white/10">
          {recordingStatus === 'recording' ? (
            <>
              <span className="inline-block w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span className="text-red-400 font-medium">REC</span>
            </>
          ) : recordingStatus === 'paused' ? (
            <>
              <span className="inline-block w-2 h-2 rounded-sm bg-amber-400" />
              <span className="text-amber-300 font-medium">PAUSED</span>
            </>
          ) : (
            <span className="text-neutral-300">
              {isTestSignal ? 'Test signal active' : 'Live input active'}
            </span>
          )}
        </div>
      )}

      {/* Calm disconnected overlay with direct actions */}
      {!isConnected && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#090b0e]/75">
          <p className="font-display text-lg sm:text-xl font-semibold text-white tracking-tight">
            Connect your M-Vave FM-1 via USB
          </p>
          <p className="mt-1.5 max-w-md text-sm text-neutral-400 leading-relaxed">
            Allow audio access to view the real-time waveform, monitor the signal through your speakers or headphones, and record in WAV or MP3.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onConnectPrompt}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0d0f12] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#090b0e]"
            >
              <Mic className="w-4 h-4" aria-hidden="true" />
              Connect USB input
            </button>
            <button
              type="button"
              onClick={onStartTestSignal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-neutral-200 border border-white/10 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <Radio className="w-4 h-4" aria-hidden="true" />
              Try FM test signal
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
