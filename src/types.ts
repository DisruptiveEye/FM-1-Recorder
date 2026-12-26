export type AudioFormat = 'wav' | 'mp3';
export type WavBitDepth = 16 | 24;
export type Mp3Bitrate = 128 | 192 | 320;
export type VisualizerMode = 'timeline' | 'oscilloscope' | 'spectrum';
export type RecordingStatus = 'idle' | 'recording' | 'paused';
export type ChannelMode = 'stereo' | 'mono';

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
  kind: MediaDeviceKind;
  isFm1: boolean;
  isUsb: boolean;
}

export interface RecordingSettings {
  defaultFormat: AudioFormat;
  wavBitDepth: WavBitDepth;
  mp3Bitrate: Mp3Bitrate;
  channelMode: ChannelMode;
  autoDownload: boolean;
  normalizeOnExport: boolean;
}

export interface RecordingItem {
  id: string;
  name: string;
  createdAt: number;
  durationSec: number;
  sampleRate: number;
  channels: number;
  bitDepth: WavBitDepth;
  sourceLabel: string;
  sizeBytes: number;
  peaks: number[];
  wavBlob: Blob;
}

export interface LiveMeterSnapshot {
  peakL: number;
  peakR: number;
  rmsL: number;
  rmsR: number;
  holdL: number;
  holdR: number;
  clipped: boolean;
}

export interface ExportProgressState {
  recordingId: string;
  format: AudioFormat;
  progress: number; // 0..100
}
