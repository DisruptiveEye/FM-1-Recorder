# M-VAVE FM-1 Recorder

A browser-based USB audio recorder designed for capturing audio directly from an **M-Vave FM-1** (or any standard USB audio class interface) with real-time waveform visualization, low-latency live monitoring, and client-side **WAV** and **MP3** export.

All audio capture, processing, storage, and encoding run locally in the browser — no audio is ever uploaded to a server.

---

## Features

- **Automatic USB Device Detection** — Prioritizes M-Vave FM-1 and USB audio interfaces when listing connected audio inputs, and automatically updates when devices are plugged in or removed.
- **Unprocessed Audio Capture** — Disables browser echo cancellation, noise suppression, and auto-gain control so instrument and stereo line signals remain faithful to the source.
- **Real-Time Visualization (60 fps Canvas)**
  - **Waveform** — Scrolling amplitude envelope with live playhead.
  - **Oscilloscope** — Zero-crossing triggered time-domain trace.
  - **Spectrum** — 64-band logarithmic FFT analyzer with peak-hold ticks.
- **Stereo Peak / RMS Metering** — Dual L/R dBFS meters (`-60 dB` to `0 dB`) with peak-hold markers and a resettable clipping (`CLIP`) indicator.
- **Live Monitoring** — Plays incoming audio through your computer's speakers or headphones in real time with volume control, mute toggle, and output device selection (where supported by the browser).
- **Input Gain & Soft Limiter** — Adjustable input gain (`-∞` to `+8 dB`) and optional soft anti-clip dynamics limiter.
- **Lossless WAV & MP3 Export**
  - **WAV** — 16-bit or 24-bit PCM.
  - **MP3** — 128, 192, or 320 kbps via [`@breezystack/lamejs`](https://www.npmjs.com/package/@breezystack/lamejs) with non-blocking encoding progress.
  - Optional **-1 dB peak normalization** and **auto-download on stop**.
- **Built-in Take Library** — Recordings are persisted locally in **IndexedDB** with:
  - Interactive waveform scrubber and playback.
  - Start/end trim controls applied during export.
  - Inline renaming, search filter, and delete controls.
- **FM Test Signal** — Built-in stereo FM synth test generator so you can test the waveform, meters, live monitoring, and export pipeline even without USB hardware connected.

---

## Connecting Your M-Vave FM-1

1. Connect the M-Vave FM-1 to your computer using a **USB data cable** (not charge-only). Your operating system recognizes it as a standard USB audio interface with no extra drivers required.
2. Open the app in a Chromium-based browser (Chrome, Edge, Brave) or another browser supporting the Web Audio API and `getUserMedia`.
3. Click **Connect USB** and grant audio permission. The M-Vave FM-1 is detected and selected automatically when available.
4. *(Optional)* Turn on **Live monitoring** to hear the signal through your computer. Use headphones if recording from an open microphone to prevent acoustic feedback.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `R` | Start / Stop & save recording |
| `Space` | Pause / Resume while recording |
| `M` | Toggle live monitoring |

*(Shortcuts are disabled while typing in text inputs or interacting with dropdowns.)*

---

## Tech Stack

- **React 19** + **TypeScript**
- **Vite 8**
- **Tailwind CSS 4**
- **Web Audio API** (`AudioContext`, `AnalyserNode`, `DynamicsCompressorNode`, `ScriptProcessorNode`, `setSinkId`)
- **@breezystack/lamejs** — Client-side MP3 encoding
- **IndexedDB** — Local persistent storage for recorded audio blobs
- **lucide-react** — Icons

---

## Getting Started

### Prerequisites

- Node.js 18+
- npm

### Installation & Development

```bash
# Install dependencies
npm install

# Start the local development server on port 3000
npm run dev
```

Open `http://localhost:3000` in your browser.

> **Note:** Browsers require a secure context (`https://` or `http://localhost`) to access USB audio inputs via `navigator.mediaDevices.getUserMedia`.

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Vite dev server on `0.0.0.0:3000` |
| `npm run build` | Builds the production bundle into `dist/` |
| `npm run preview` | Previews the production build locally |
| `npm run lint` | Runs TypeScript type checking (`tsc --noEmit`) |

---

## Project Structure

```text
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
└── src/
    ├── App.tsx                       # Main studio layout, transport deck, library & shortcuts
    ├── index.css                     # Theme tokens, typography & studio slider styles
    ├── main.tsx                      # React entry point
    ├── types.ts                      # Shared TypeScript types
    ├── components/
    │   ├── DevicePanel.tsx           # Input/output selectors, monitoring, gain & format panel
    │   ├── LevelMeters.tsx           # Stereo Peak/RMS dBFS meters with peak hold & clip indicator
    │   ├── RecordingCard.tsx         # Take player, waveform scrubber, trim, rename & export controls
    │   ├── UsbGuideSection.tsx       # Quick USB setup guide & keyboard shortcuts
    │   └── WaveformStage.tsx         # 60 fps canvas (waveform, oscilloscope & FFT spectrum)
    ├── hooks/
    │   └── useAudioEngine.ts         # Web Audio capture graph, monitoring, metering & test signal
    └── lib/
        ├── audioCodecs.ts            # WAV (16/24-bit), MP3 encoder, trim, normalize & peak tools
        ├── formatters.ts             # Time, file size, dBFS, filename & download helpers
        └── recordingsDb.ts           # IndexedDB persistence layer
```

---

## Browser Compatibility

- **Chrome / Edge / Brave (Recommended):** Full support for USB audio capture, live monitoring, WAV/MP3 export, and output device routing (`setSinkId`).
- **Firefox / Safari:** Supports USB audio capture, real-time visualization, live monitoring, and WAV/MP3 export. Output device routing uses the operating system's default output.

---

## Privacy

FM-1 Recorder operates entirely client-side. No audio streams, recordings, or metadata leave your device. Stored takes live exclusively in your browser's local IndexedDB until you delete them.

---

2027 © - Lisandro Carnielli, MD
