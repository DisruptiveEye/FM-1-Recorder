import { Mp3Encoder } from '@breezystack/lamejs';
import type { Mp3Bitrate, WavBitDepth } from '../types';

export function mergeChunks(chunks: Float32Array[]): Float32Array {
  let totalLength = 0;
  for (let i = 0; i < chunks.length; i++) {
    totalLength += chunks[i].length;
  }
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    merged.set(chunks[i], offset);
    offset += chunks[i].length;
  }
  return merged;
}

export function computePeaks(channels: Float32Array[], targetBins = 180): number[] {
  if (channels.length === 0 || channels[0].length === 0) {
    return new Array(targetBins).fill(0);
  }
  const length = channels[0].length;
  const binSize = Math.max(1, Math.floor(length / targetBins));
  const peaks = new Array<number>(targetBins);

  for (let b = 0; b < targetBins; b++) {
    const start = b * binSize;
    const end = b === targetBins - 1 ? length : Math.min(length, start + binSize);
    let maxAmp = 0;
    const step = Math.max(1, Math.floor((end - start) / 64));
    for (let i = start; i < end; i += step) {
      for (let c = 0; c < channels.length; c++) {
        const v = Math.abs(channels[c][i]);
        if (v > maxAmp) maxAmp = v;
      }
    }
    peaks[b] = Math.min(1, maxAmp);
  }
  return peaks;
}

export function applyTrimAndNormalize(
  channels: Float32Array[],
  sampleRate: number,
  trimStartSec: number,
  trimEndSec: number,
  normalize: boolean
): Float32Array[] {
  if (channels.length === 0) return [];
  const totalSamples = channels[0].length;
  const startSample = Math.max(0, Math.min(totalSamples - 1, Math.floor(trimStartSec * sampleRate)));
  const endSample = Math.max(
    startSample + 1,
    Math.min(totalSamples, Math.ceil(trimEndSec * sampleRate))
  );

  const sliced = channels.map((ch) => ch.slice(startSample, endSample));

  if (!normalize) return sliced;

  let maxPeak = 0;
  for (let c = 0; c < sliced.length; c++) {
    const buf = sliced[c];
    for (let i = 0; i < buf.length; i++) {
      const a = Math.abs(buf[i]);
      if (a > maxPeak) maxPeak = a;
    }
  }

  // Target -1 dBFS (~0.89125) and avoid amplifying pure silence
  if (maxPeak > 0.002) {
    const targetPeak = 0.89125;
    const gain = targetPeak / maxPeak;
    for (let c = 0; c < sliced.length; c++) {
      const buf = sliced[c];
      for (let i = 0; i < buf.length; i++) {
        buf[i] = Math.max(-1, Math.min(1, buf[i] * gain));
      }
    }
  }

  return sliced;
}

export function encodeWav(
  channels: Float32Array[],
  sampleRate: number,
  bitDepth: WavBitDepth = 16
): Blob {
  const numChannels = channels.length;
  const numFrames = numChannels > 0 ? channels[0].length : 0;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;

  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  if (bitDepth === 16) {
    for (let i = 0; i < numFrames; i++) {
      for (let c = 0; c < numChannels; c++) {
        const s = Math.max(-1, Math.min(1, channels[c][i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      }
    }
  } else {
    for (let i = 0; i < numFrames; i++) {
      for (let c = 0; c < numChannels; c++) {
        const s = Math.max(-1, Math.min(1, channels[c][i]));
        const intVal = Math.round(s < 0 ? s * 0x800000 : s * 0x7fffff);
        view.setUint8(offset, intVal & 0xff);
        view.setUint8(offset + 1, (intVal >> 8) & 0xff);
        view.setUint8(offset + 2, (intVal >> 16) & 0xff);
        offset += 3;
      }
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function floatToInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export async function encodeMp3(
  channels: Float32Array[],
  sampleRate: number,
  kbps: Mp3Bitrate = 192,
  onProgress?: (percent: number) => void
): Promise<Blob> {
  const numChannels = Math.min(2, Math.max(1, channels.length));
  const left = floatToInt16(channels[0]);
  const right = numChannels === 2 ? floatToInt16(channels[1]) : undefined;
  const encoder = new Mp3Encoder(numChannels, sampleRate, kbps);

  const chunkSize = 1152;
  const totalSamples = left.length;
  const mp3Parts: BlobPart[] = [];
  let iter = 0;

  for (let i = 0; i < totalSamples; i += chunkSize) {
    const end = Math.min(totalSamples, i + chunkSize);
    const leftChunk = left.subarray(i, end);
    const encoded =
      numChannels === 2 && right
        ? encoder.encodeBuffer(leftChunk, right.subarray(i, end))
        : encoder.encodeBuffer(leftChunk);

    if (encoded.length > 0) {
      mp3Parts.push(new Uint8Array(encoded));
    }

    iter++;
    if (iter % 45 === 0) {
      if (onProgress && totalSamples > 0) {
        onProgress(Math.min(98, Math.round((end / totalSamples) * 100)));
      }
      // Yield to keep the UI responsive during MP3 encoding
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Parts.push(new Uint8Array(flushed));
  }

  if (onProgress) onProgress(100);
  return new Blob(mp3Parts, { type: 'audio/mpeg' });
}

export async function decodeWavBlobToChannels(
  wavBlob: Blob
): Promise<{ channels: Float32Array[]; sampleRate: number }> {
  const arrayBuffer = await wavBlob.arrayBuffer();
  const view = new DataView(arrayBuffer);

  const readStr = (offset: number, len: number) => {
    let str = '';
    for (let i = 0; i < len; i++) {
      str += String.fromCharCode(view.getUint8(offset + i));
    }
    return str;
  };

  if (
    arrayBuffer.byteLength >= 44 &&
    readStr(0, 4) === 'RIFF' &&
    readStr(8, 4) === 'WAVE'
  ) {
    let offset = 12;
    let audioFormat = 1;
    let numChannels = 1;
    let sampleRate = 48000;
    let bitDepth = 16;
    let dataOffset = 0;
    let dataSize = 0;

    while (offset + 8 <= arrayBuffer.byteLength) {
      const chunkId = readStr(offset, 4);
      const chunkSize = view.getUint32(offset + 4, true);
      if (chunkId === 'fmt ' && chunkSize >= 16) {
        audioFormat = view.getUint16(offset + 8, true);
        numChannels = view.getUint16(offset + 10, true);
        sampleRate = view.getUint32(offset + 12, true);
        bitDepth = view.getUint16(offset + 22, true);
      } else if (chunkId === 'data') {
        dataOffset = offset + 8;
        dataSize = Math.min(chunkSize, arrayBuffer.byteLength - dataOffset);
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }

    if (audioFormat === 1 && dataOffset > 0 && (bitDepth === 16 || bitDepth === 24)) {
      const bytesPerSample = bitDepth / 8;
      const numFrames = Math.floor(dataSize / (numChannels * bytesPerSample));
      const channels = Array.from({ length: numChannels }, () => new Float32Array(numFrames));

      let pos = dataOffset;
      if (bitDepth === 16) {
        for (let i = 0; i < numFrames; i++) {
          for (let c = 0; c < numChannels; c++) {
            const val = view.getInt16(pos, true);
            channels[c][i] = val < 0 ? val / 0x8000 : val / 0x7fff;
            pos += 2;
          }
        }
      } else {
        for (let i = 0; i < numFrames; i++) {
          for (let c = 0; c < numChannels; c++) {
            const b0 = view.getUint8(pos);
            const b1 = view.getUint8(pos + 1);
            const b2 = view.getUint8(pos + 2);
            let val = (b2 << 16) | (b1 << 8) | b0;
            if (val & 0x800000) val |= ~0xffffff;
            channels[c][i] = val < 0 ? val / 0x800000 : val / 0x7fffff;
            pos += 3;
          }
        }
      }

      return { channels, sampleRate };
    }
  }

  // Fallback to Web Audio decoding if non-standard WAV header
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channels: Float32Array[] = [];
    for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
      channels.push(audioBuffer.getChannelData(c).slice());
    }
    return { channels, sampleRate: audioBuffer.sampleRate };
  } finally {
    await ctx.close().catch(() => {});
  }
}
