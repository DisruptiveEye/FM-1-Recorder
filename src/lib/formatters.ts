export function formatDuration(seconds: number, showMillis = true): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const millis = Math.floor((safe % 1) * 1000);

  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  const mmm = String(millis).padStart(3, '0');

  const base = hours > 0 ? `${String(hours).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
  return showMillis ? `${base}.${mmm}` : base;
}

export function formatShortTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function linearToDb(value: number): number {
  if (value <= 0.00001) return -60;
  const db = 20 * Math.log10(value);
  return Math.max(-60, Math.min(6, db));
}

export function formatDb(value: number): string {
  const db = linearToDb(value);
  if (db <= -59.5) return '-∞ dB';
  return `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

export function dbToMeterPercent(value: number): number {
  const db = linearToDb(value);
  // Map -60 dB .. 0 dB -> 0% .. 100%
  return Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
}

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || 'fm1-recording';
}

export function formatTimestampLabel(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}

export function estimateFileSizeBytes(
  durationSec: number,
  sampleRate: number,
  channels: number,
  format: 'wav' | 'mp3',
  wavBitDepth: 16 | 24,
  mp3Bitrate: 128 | 192 | 320
): number {
  if (durationSec <= 0) return 0;
  if (format === 'wav') {
    const bytesPerSample = wavBitDepth / 8;
    return 44 + Math.round(durationSec * sampleRate * channels * bytesPerSample);
  }
  return Math.round((durationSec * mp3Bitrate * 1000) / 8);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
