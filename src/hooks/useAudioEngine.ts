import { useCallback, useEffect, useRef, useState } from 'react';
import { computePeaks, encodeWav, mergeChunks } from '../lib/audioCodecs';
import type {
  AudioDeviceOption,
  ChannelMode,
  LiveMeterSnapshot,
  RecordingItem,
  RecordingStatus,
  WavBitDepth,
} from '../types';

export const TEST_SIGNAL_DEVICE_ID = '__fm1_test_signal__';

function matchesFm1(label: string): boolean {
  const lower = label.toLowerCase();
  return (
    lower.includes('fm-1') ||
    lower.includes('fm1') ||
    lower.includes('m-vave') ||
    lower.includes('mvave') ||
    lower.includes('cuvave')
  );
}

function matchesUsb(label: string): boolean {
  const lower = label.toLowerCase();
  return lower.includes('usb') || lower.includes('audio interface') || matchesFm1(label);
}

interface SynthCleanup {
  stop: () => void;
}

function createFm1TestSynth(ctx: AudioContext): { node: AudioNode; cleanup: SynthCleanup } {
  // Creates a gentle, warm FM-style chord/arpeggio test tone so the user can test
  // waveform, VU meters, live monitoring, and WAV/MP3 export without hardware plugged in.
  const outGain = ctx.createGain();
  outGain.gain.value = 0.28;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 2100;
  filter.Q.value = 1.8;

  const panner = ctx.createStereoPanner();
  panner.pan.value = 0;

  filter.connect(panner);
  panner.connect(outGain);

  const notes = [261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66, 369.99];
  let step = 0;
  let stopped = false;

  const playNote = () => {
    if (stopped || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    const freq = notes[step % notes.length];

    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const env = ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, now);

    mod.type = 'triangle';
    mod.frequency.setValueAtTime(freq * 2, now);

    modGain.gain.setValueAtTime(freq * 0.85, now);
    modGain.gain.exponentialRampToValueAtTime(freq * 0.08, now + 0.36);

    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.65, now + 0.02);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    panner.pan.setValueAtTime(Math.sin(step * 0.8) * 0.55, now);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    env.connect(filter);

    carrier.start(now);
    mod.start(now);
    carrier.stop(now + 0.46);
    mod.stop(now + 0.46);

    step++;
  };

  playNote();
  const intervalId = window.setInterval(playNote, 360);

  return {
    node: outGain,
    cleanup: {
      stop: () => {
        stopped = true;
        window.clearInterval(intervalId);
        try {
          outGain.disconnect();
          filter.disconnect();
          panner.disconnect();
        } catch {
          // ignore
        }
      },
    },
  };
}

export interface UseAudioEngineReturn {
  inputDevices: AudioDeviceOption[];
  outputDevices: AudioDeviceOption[];
  selectedInputId: string;
  selectedOutputId: string;
  activeInputLabel: string;
  isConnected: boolean;
  isConnecting: boolean;
  isTestSignal: boolean;
  permissionGranted: boolean;
  errorMessage: string | null;
  sampleRate: number;
  actualChannels: number;
  recordingStatus: RecordingStatus;
  elapsedSec: number;
  monitorEnabled: boolean;
  monitorVolume: number;
  inputGain: number;
  limiterEnabled: boolean;
  supportsOutputRouting: boolean;
  meterRef: React.MutableRefObject<LiveMeterSnapshot>;
  mainAnalyserRef: React.MutableRefObject<AnalyserNode | null>;
  timelinePeaksRef: React.MutableRefObject<number[]>;
  refreshDevices: (requestPermission?: boolean) => Promise<AudioDeviceOption[]>;
  connectInput: (deviceId: string, channelMode?: ChannelMode) => Promise<boolean>;
  disconnectInput: () => void;
  selectOutputDevice: (deviceId: string) => Promise<void>;
  setMonitorEnabled: (enabled: boolean) => void;
  setMonitorVolume: (volume: number) => void;
  setInputGain: (gain: number) => void;
  setLimiterEnabled: (enabled: boolean) => void;
  clearClipIndicator: () => void;
  startRecording: (channelMode: ChannelMode) => Promise<boolean>;
  pauseRecording: () => void;
  resumeRecording: () => void;
  stopRecording: (options: {
    name: string;
    bitDepth: WavBitDepth;
    channelMode: ChannelMode;
  }) => RecordingItem | null;
  clearError: () => void;
}

export function useAudioEngine(preferredChannelMode: ChannelMode): UseAudioEngineReturn {
  const [inputDevices, setInputDevices] = useState<AudioDeviceOption[]>([]);
  const [outputDevices, setOutputDevices] = useState<AudioDeviceOption[]>([]);
  const [selectedInputId, setSelectedInputId] = useState<string>('');
  const [selectedOutputId, setSelectedOutputId] = useState<string>('default');
  const [activeInputLabel, setActiveInputLabel] = useState<string>('');
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isTestSignal, setIsTestSignal] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sampleRate, setSampleRate] = useState(48000);
  const [actualChannels, setActualChannels] = useState(2);

  const [recordingStatus, setRecordingStatus] = useState<RecordingStatus>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);

  const [monitorEnabled, setMonitorEnabledState] = useState(false);
  const [monitorVolume, setMonitorVolumeState] = useState(0.75);
  const [inputGain, setInputGainState] = useState(1.0);
  const [limiterEnabled, setLimiterEnabledState] = useState(true);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sourceNodeRef = useRef<AudioNode | null>(null);
  const synthCleanupRef = useRef<SynthCleanup | null>(null);
  const inputGainNodeRef = useRef<GainNode | null>(null);
  const limiterNodeRef = useRef<DynamicsCompressorNode | null>(null);
  const postProcessNodeRef = useRef<GainNode | null>(null);
  const processorNodeRef = useRef<ScriptProcessorNode | null>(null);
  const silentSinkRef = useRef<GainNode | null>(null);
  const monitorGainNodeRef = useRef<GainNode | null>(null);
  const mainAnalyserRef = useRef<AnalyserNode | null>(null);
  const analyserLRef = useRef<AnalyserNode | null>(null);
  const analyserRRef = useRef<AnalyserNode | null>(null);

  const recordingStatusRef = useRef<RecordingStatus>('idle');
  const monitorEnabledRef = useRef(false);
  const monitorVolumeRef = useRef(0.75);
  const inputGainRef = useRef(1.0);
  const limiterEnabledRef = useRef(true);
  const captureChannelsRef = useRef<number>(2);
  const chunksLRef = useRef<Float32Array[]>([]);
  const chunksRRef = useRef<Float32Array[]>([]);
  const recordedSamplesRef = useRef<number>(0);

  const timelinePeaksRef = useRef<number[]>([]);
  const meterRef = useRef<LiveMeterSnapshot>({
    peakL: 0,
    peakR: 0,
    rmsL: 0,
    rmsR: 0,
    holdL: 0,
    holdR: 0,
    clipped: false,
  });
  const holdTimerLRef = useRef<number>(0);
  const holdTimerRRef = useRef<number>(0);

  const supportsOutputRouting =
    typeof window !== 'undefined' &&
    typeof AudioContext !== 'undefined' &&
    'setSinkId' in AudioContext.prototype;

  // Sync refs with React state
  useEffect(() => {
    recordingStatusRef.current = recordingStatus;
  }, [recordingStatus]);

  const setMonitorEnabled = useCallback((enabled: boolean) => {
    monitorEnabledRef.current = enabled;
    setMonitorEnabledState(enabled);
    if (monitorGainNodeRef.current && audioCtxRef.current) {
      const target = enabled ? monitorVolumeRef.current : 0;
      monitorGainNodeRef.current.gain.setTargetAtTime(target, audioCtxRef.current.currentTime, 0.015);
    }
  }, []);

  const setMonitorVolume = useCallback((volume: number) => {
    const clamped = Math.max(0, Math.min(1.5, volume));
    monitorVolumeRef.current = clamped;
    setMonitorVolumeState(clamped);
    if (monitorGainNodeRef.current && audioCtxRef.current && monitorEnabledRef.current) {
      monitorGainNodeRef.current.gain.setTargetAtTime(clamped, audioCtxRef.current.currentTime, 0.015);
    }
  }, []);

  const setInputGain = useCallback((gain: number) => {
    const clamped = Math.max(0, Math.min(2.5, gain));
    inputGainRef.current = clamped;
    setInputGainState(clamped);
    if (inputGainNodeRef.current && audioCtxRef.current) {
      inputGainNodeRef.current.gain.setTargetAtTime(clamped, audioCtxRef.current.currentTime, 0.015);
    }
  }, []);

  const setLimiterEnabled = useCallback((enabled: boolean) => {
    limiterEnabledRef.current = enabled;
    setLimiterEnabledState(enabled);
    const inputGainNode = inputGainNodeRef.current;
    const limiterNode = limiterNodeRef.current;
    const postNode = postProcessNodeRef.current;
    if (!inputGainNode || !limiterNode || !postNode) return;

    try {
      inputGainNode.disconnect();
      limiterNode.disconnect();
    } catch {
      // ignore
    }

    if (enabled) {
      inputGainNode.connect(limiterNode);
      limiterNode.connect(postNode);
    } else {
      inputGainNode.connect(postNode);
    }
  }, []);

  const clearClipIndicator = useCallback(() => {
    meterRef.current.clipped = false;
  }, []);

  const clearError = useCallback(() => setErrorMessage(null), []);

  const enumerateAndSortDevices = useCallback(async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      setErrorMessage('This browser does not support USB audio device access.');
      return [] as AudioDeviceOption[];
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    const inputs: AudioDeviceOption[] = devices
      .filter((d) => d.kind === 'audioinput')
      .map((d, idx) => {
        const label = d.label || `Audio Input ${idx + 1}`;
        return {
          deviceId: d.deviceId,
          label,
          kind: d.kind,
          isFm1: matchesFm1(label),
          isUsb: matchesUsb(label),
        };
      })
      .sort((a, b) => {
        if (a.isFm1 !== b.isFm1) return a.isFm1 ? -1 : 1;
        if (a.isUsb !== b.isUsb) return a.isUsb ? -1 : 1;
        return 0;
      });

    const outputs: AudioDeviceOption[] = devices
      .filter((d) => d.kind === 'audiooutput')
      .map((d, idx) => {
        const label = d.label || `System Output ${idx + 1}`;
        return {
          deviceId: d.deviceId,
          label,
          kind: d.kind,
          isFm1: matchesFm1(label),
          isUsb: matchesUsb(label),
        };
      });

    const hasLabels = devices.some((d) => d.kind === 'audioinput' && d.label.length > 0);
    if (hasLabels) setPermissionGranted(true);

    setInputDevices(inputs);
    setOutputDevices(outputs);

    setSelectedInputId((current) => {
      if (current === TEST_SIGNAL_DEVICE_ID) return current;
      if (current && inputs.some((d) => d.deviceId === current)) return current;
      const fm1 = inputs.find((d) => d.isFm1);
      if (fm1) return fm1.deviceId;
      const usb = inputs.find((d) => d.isUsb);
      if (usb) return usb.deviceId;
      return inputs[0]?.deviceId ?? '';
    });

    return inputs;
  }, []);

  const refreshDevices = useCallback(
    async (requestPermission = false): Promise<AudioDeviceOption[]> => {
      setErrorMessage(null);
      try {
        if (requestPermission && navigator.mediaDevices?.getUserMedia) {
          const tempStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
            },
          });
          tempStream.getTracks().forEach((t) => t.stop());
          setPermissionGranted(true);
        }
        return await enumerateAndSortDevices();
      } catch (err) {
        const error = err as DOMException;
        if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') {
          setErrorMessage(
            'Audio permission denied. Allow microphone/USB audio access in your browser to detect your M-Vave FM-1.'
          );
        } else if (error?.name === 'NotFoundError') {
          setErrorMessage('No audio input detected. Check the USB connection of your M-Vave FM-1.');
        } else {
          setErrorMessage('Unable to list audio devices right now.');
        }
        return [];
      }
    },
    [enumerateAndSortDevices]
  );

  // Listen to USB plug/unplug events
  useEffect(() => {
    enumerateAndSortDevices();
    if (!navigator.mediaDevices?.addEventListener) return;
    const handleChange = () => {
      enumerateAndSortDevices();
    };
    navigator.mediaDevices.addEventListener('devicechange', handleChange);
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', handleChange);
    };
  }, [enumerateAndSortDevices]);

  // Meter polling loop via requestAnimationFrame (no React re-render per frame!)
  useEffect(() => {
    let rafId = 0;
    const bufL = new Float32Array(512);
    const bufR = new Float32Array(512);

    const tick = (now: number) => {
      if (analyserLRef.current && analyserRRef.current) {
        analyserLRef.current.getFloatTimeDomainData(bufL);
        analyserRRef.current.getFloatTimeDomainData(bufR);

        let peakL = 0;
        let peakR = 0;
        let sumL = 0;
        let sumR = 0;
        for (let i = 0; i < bufL.length; i++) {
          const al = Math.abs(bufL[i]);
          const ar = Math.abs(bufR[i]);
          if (al > peakL) peakL = al;
          if (ar > peakR) peakR = ar;
          sumL += bufL[i] * bufL[i];
          sumR += bufR[i] * bufR[i];
        }
        const rmsL = Math.sqrt(sumL / bufL.length);
        const rmsR = Math.sqrt(sumR / bufR.length);

        const m = meterRef.current;
        m.peakL = peakL > m.peakL ? peakL : m.peakL * 0.86 + peakL * 0.14;
        m.peakR = peakR > m.peakR ? peakR : m.peakR * 0.86 + peakR * 0.14;
        m.rmsL = rmsL > m.rmsL ? rmsL : m.rmsL * 0.88 + rmsL * 0.12;
        m.rmsR = rmsR > m.rmsR ? rmsR : m.rmsR * 0.88 + rmsR * 0.12;

        if (peakL >= m.holdL) {
          m.holdL = peakL;
          holdTimerLRef.current = now + 1400;
        } else if (now > holdTimerLRef.current) {
          m.holdL = Math.max(peakL, m.holdL * 0.94);
        }

        if (peakR >= m.holdR) {
          m.holdR = peakR;
          holdTimerRRef.current = now + 1400;
        } else if (now > holdTimerRRef.current) {
          m.holdR = Math.max(peakR, m.holdR * 0.94);
        }

        if (peakL >= 0.985 || peakR >= 0.985) {
          m.clipped = true;
        }
      } else {
        const m = meterRef.current;
        m.peakL *= 0.8;
        m.peakR *= 0.8;
        m.rmsL *= 0.8;
        m.rmsR *= 0.8;
        m.holdL *= 0.88;
        m.holdR *= 0.88;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Update live elapsed timer smoothly while recording (15Hz UI tick, zero audio impact)
  useEffect(() => {
    if (recordingStatus !== 'recording') return;
    const id = window.setInterval(() => {
      if (audioCtxRef.current && audioCtxRef.current.sampleRate > 0) {
        setElapsedSec(recordedSamplesRef.current / audioCtxRef.current.sampleRate);
      }
    }, 65);
    return () => window.clearInterval(id);
  }, [recordingStatus]);

  const teardownGraph = useCallback(() => {
    if (synthCleanupRef.current) {
      synthCleanupRef.current.stop();
      synthCleanupRef.current = null;
    }
    if (processorNodeRef.current) {
      processorNodeRef.current.onaudioprocess = null;
      try {
        processorNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      processorNodeRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    sourceNodeRef.current = null;
    inputGainNodeRef.current = null;
    limiterNodeRef.current = null;
    postProcessNodeRef.current = null;
    monitorGainNodeRef.current = null;
    silentSinkRef.current = null;
    mainAnalyserRef.current = null;
    analyserLRef.current = null;
    analyserRRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      teardownGraph();
    };
  }, [teardownGraph]);

  const selectOutputDevice = useCallback(
    async (deviceId: string) => {
      setSelectedOutputId(deviceId);
      const ctx = audioCtxRef.current as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null;
      if (ctx && typeof ctx.setSinkId === 'function') {
        try {
          await ctx.setSinkId(deviceId === 'default' ? '' : deviceId);
        } catch {
          setErrorMessage('Unable to switch system audio output in this browser.');
        }
      }
    },
    []
  );

  const connectInput = useCallback(
    async (deviceId: string, channelMode: ChannelMode = preferredChannelMode): Promise<boolean> => {
      setIsConnecting(true);
      setErrorMessage(null);
      teardownGraph();

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx({ latencyHint: 'interactive' });
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }

        // Apply selected output sink if supported
        const ctxWithSink = ctx as AudioContext & { setSinkId?: (id: string) => Promise<void> };
        if (selectedOutputId && selectedOutputId !== 'default' && typeof ctxWithSink.setSinkId === 'function') {
          await ctxWithSink.setSinkId(selectedOutputId).catch(() => {});
        }

        let sourceNode: AudioNode;
        let resolvedLabel = '';
        let detectedChannels = channelMode === 'stereo' ? 2 : 1;
        let usingTest = false;

        if (deviceId === TEST_SIGNAL_DEVICE_ID) {
          usingTest = true;
          const synth = createFm1TestSynth(ctx);
          sourceNode = synth.node;
          synthCleanupRef.current = synth.cleanup;
          resolvedLabel = 'FM Test Signal (Stereo)';
          detectedChannels = 2;
        } else {
          const audioConstraints: MediaTrackConstraints = {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            channelCount: channelMode === 'stereo' ? { ideal: 2 } : { ideal: 1 },
          };
          if (deviceId && deviceId !== 'default') {
            audioConstraints.deviceId = { exact: deviceId };
          }
          const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
          streamRef.current = stream;
          const track = stream.getAudioTracks()[0];
          const settings = track?.getSettings?.();
          detectedChannels = settings?.channelCount === 1 ? 1 : 2;
          resolvedLabel = track?.label || 'USB Audio Device';
          sourceNode = ctx.createMediaStreamSource(stream);
          setPermissionGranted(true);
          // Refresh device list so labels become populated after permission grant
          await enumerateAndSortDevices();
        }

        const inputGainNode = ctx.createGain();
        inputGainNode.gain.value = inputGainRef.current;

        const limiterNode = ctx.createDynamicsCompressor();
        limiterNode.threshold.value = -1.5;
        limiterNode.knee.value = 6;
        limiterNode.ratio.value = 12;
        limiterNode.attack.value = 0.002;
        limiterNode.release.value = 0.12;

        const postProcessNode = ctx.createGain();
        postProcessNode.gain.value = 1;

        const mainAnalyser = ctx.createAnalyser();
        mainAnalyser.fftSize = 2048;
        mainAnalyser.smoothingTimeConstant = 0.78;

        const splitter = ctx.createChannelSplitter(2);
        const analyserL = ctx.createAnalyser();
        analyserL.fftSize = 512;
        const analyserR = ctx.createAnalyser();
        analyserR.fftSize = 512;

        const processorNode = ctx.createScriptProcessor(2048, 2, 2);
        const silentSink = ctx.createGain();
        silentSink.gain.value = 0;

        const monitorGainNode = ctx.createGain();
        monitorGainNode.gain.value = monitorEnabledRef.current ? monitorVolumeRef.current : 0;

        processorNode.onaudioprocess = (event: AudioProcessingEvent) => {
          if (recordingStatusRef.current !== 'recording') return;

          const inputBuffer = event.inputBuffer;
          const leftIn = inputBuffer.getChannelData(0);
          const hasRight = inputBuffer.numberOfChannels > 1;
          const rightIn = hasRight ? inputBuffer.getChannelData(1) : leftIn;

          const wantStereo = captureChannelsRef.current === 2;
          const leftCopy = new Float32Array(leftIn.length);
          leftCopy.set(leftIn);
          chunksLRef.current.push(leftCopy);

          let peak = 0;
          if (wantStereo) {
            const rightCopy = new Float32Array(rightIn.length);
            rightCopy.set(rightIn);
            chunksRRef.current.push(rightCopy);
            for (let i = 0; i < leftIn.length; i++) {
              const a = Math.max(Math.abs(leftIn[i]), Math.abs(rightIn[i]));
              if (a > peak) peak = a;
            }
          } else {
            for (let i = 0; i < leftIn.length; i++) {
              const mixed = hasRight ? (leftIn[i] + rightIn[i]) * 0.5 : leftIn[i];
              leftCopy[i] = mixed;
              const a = Math.abs(mixed);
              if (a > peak) peak = a;
            }
          }

          recordedSamplesRef.current += leftIn.length;
          timelinePeaksRef.current.push(Math.min(1, peak));
        };

        // Connect signal graph
        sourceNode.connect(inputGainNode);
        if (limiterEnabledRef.current) {
          inputGainNode.connect(limiterNode);
          limiterNode.connect(postProcessNode);
        } else {
          inputGainNode.connect(postProcessNode);
        }

        // Visual metering & oscilloscope branch
        postProcessNode.connect(mainAnalyser);
        postProcessNode.connect(splitter);
        splitter.connect(analyserL, 0);
        splitter.connect(analyserR, detectedChannels > 1 ? 1 : 0);

        // Recording branch (always routed to silent sink so onaudioprocess fires even when monitor is muted!)
        postProcessNode.connect(processorNode);
        processorNode.connect(silentSink);
        silentSink.connect(ctx.destination);

        // Live monitoring branch
        postProcessNode.connect(monitorGainNode);
        monitorGainNode.connect(ctx.destination);

        audioCtxRef.current = ctx;
        sourceNodeRef.current = sourceNode;
        inputGainNodeRef.current = inputGainNode;
        limiterNodeRef.current = limiterNode;
        postProcessNodeRef.current = postProcessNode;
        processorNodeRef.current = processorNode;
        silentSinkRef.current = silentSink;
        monitorGainNodeRef.current = monitorGainNode;
        mainAnalyserRef.current = mainAnalyser;
        analyserLRef.current = analyserL;
        analyserRRef.current = analyserR;

        setSelectedInputId(deviceId);
        setActiveInputLabel(resolvedLabel);
        setSampleRate(ctx.sampleRate);
        setActualChannels(detectedChannels);
        setIsTestSignal(usingTest);
        setIsConnected(true);
        meterRef.current.clipped = false;
        return true;
      } catch (err) {
        const error = err as DOMException;
        if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') {
          setErrorMessage(
            'Permission denied to access USB audio. Allow access in your browser or use the FM Test Signal.'
          );
        } else if (error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError') {
          setErrorMessage(
            'Selected device not found. Make sure your M-Vave FM-1 is powered on and connected via USB.'
          );
        } else {
          setErrorMessage('Error initializing audio input. Try reconnecting the USB device.');
        }
        setIsConnected(false);
        setIsTestSignal(false);
        return false;
      } finally {
        setIsConnecting(false);
      }
    },
    [enumerateAndSortDevices, preferredChannelMode, selectedOutputId, teardownGraph]
  );

  const disconnectInput = useCallback(() => {
    setRecordingStatus('idle');
    recordingStatusRef.current = 'idle';
    teardownGraph();
    setIsConnected(false);
    setIsTestSignal(false);
    setActiveInputLabel('');
    setElapsedSec(0);
    chunksLRef.current = [];
    chunksRRef.current = [];
    recordedSamplesRef.current = 0;
  }, [teardownGraph]);

  const startRecording = useCallback(
    async (channelMode: ChannelMode): Promise<boolean> => {
      if (!isConnected || !audioCtxRef.current) {
        const targetId = selectedInputId || TEST_SIGNAL_DEVICE_ID;
        const ok = await connectInput(targetId, channelMode);
        if (!ok) return false;
      }
      if (audioCtxRef.current?.state === 'suspended') {
        await audioCtxRef.current.resume();
      }
      captureChannelsRef.current = channelMode === 'stereo' ? 2 : 1;
      chunksLRef.current = [];
      chunksRRef.current = [];
      recordedSamplesRef.current = 0;
      timelinePeaksRef.current = [];
      meterRef.current.clipped = false;
      setElapsedSec(0);
      setRecordingStatus('recording');
      recordingStatusRef.current = 'recording';
      return true;
    },
    [connectInput, isConnected, selectedInputId]
  );

  const pauseRecording = useCallback(() => {
    if (recordingStatusRef.current !== 'recording') return;
    setRecordingStatus('paused');
    recordingStatusRef.current = 'paused';
  }, []);

  const resumeRecording = useCallback(() => {
    if (recordingStatusRef.current !== 'paused') return;
    setRecordingStatus('recording');
    recordingStatusRef.current = 'recording';
  }, []);

  const stopRecording = useCallback(
    (options: { name: string; bitDepth: WavBitDepth; channelMode: ChannelMode }): RecordingItem | null => {
      if (recordingStatusRef.current === 'idle') return null;
      setRecordingStatus('idle');
      recordingStatusRef.current = 'idle';

      const ctxRate = audioCtxRef.current?.sampleRate || sampleRate;
      const totalSamples = recordedSamplesRef.current;

      if (totalSamples === 0 || chunksLRef.current.length === 0) {
        setElapsedSec(0);
        return null;
      }

      const leftMerged = mergeChunks(chunksLRef.current);
      const isStereo = captureChannelsRef.current === 2 && chunksRRef.current.length > 0;
      const channels: Float32Array[] = isStereo
        ? [leftMerged, mergeChunks(chunksRRef.current)]
        : [leftMerged];

      const wavBlob = encodeWav(channels, ctxRate, options.bitDepth);
      const peaks = computePeaks(channels, 200);
      const durationSec = leftMerged.length / ctxRate;

      chunksLRef.current = [];
      chunksRRef.current = [];
      recordedSamplesRef.current = 0;
      setElapsedSec(0);

      const item: RecordingItem = {
        id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: options.name,
        createdAt: Date.now(),
        durationSec,
        sampleRate: ctxRate,
        channels: channels.length,
        bitDepth: options.bitDepth,
        sourceLabel: activeInputLabel || 'USB Input',
        sizeBytes: wavBlob.size,
        peaks,
        wavBlob,
      };

      return item;
    },
    [activeInputLabel, sampleRate]
  );

  return {
    inputDevices,
    outputDevices,
    selectedInputId,
    selectedOutputId,
    activeInputLabel,
    isConnected,
    isConnecting,
    isTestSignal,
    permissionGranted,
    errorMessage,
    sampleRate,
    actualChannels,
    recordingStatus,
    elapsedSec,
    monitorEnabled,
    monitorVolume,
    inputGain,
    limiterEnabled,
    supportsOutputRouting,
    meterRef,
    mainAnalyserRef,
    timelinePeaksRef,
    refreshDevices,
    connectInput,
    disconnectInput,
    selectOutputDevice,
    setMonitorEnabled,
    setMonitorVolume,
    setInputGain,
    setLimiterEnabled,
    clearClipIndicator,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    clearError,
  };
}
