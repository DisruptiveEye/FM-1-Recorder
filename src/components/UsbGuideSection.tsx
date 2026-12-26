export function UsbGuideSection() {
  return (
    <section id="usb-guide" className="pt-12 pb-16 border-t border-white/[0.08]">
      <div className="mb-8">
        <h2 className="font-display text-2xl font-semibold text-white tracking-tight">
          How to connect your M-Vave FM-1 via USB
        </h2>
        <p className="mt-1.5 text-sm text-neutral-400 max-w-2xl leading-relaxed">
          Audio processing, live monitoring, and WAV or MP3 encoding all run directly inside your browser — nothing is uploaded to external servers.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        <div className="space-y-2">
          <p className="font-mono text-xs text-amber-400">01.</p>
          <h3 className="font-display text-base font-semibold text-white">
            USB data connection
          </h3>
          <p className="text-sm text-neutral-400 leading-relaxed">
            Connect the M-Vave FM-1 using a USB cable that supports data transfer (not charge-only). Your operating system recognizes it as a standard USB audio interface with no extra drivers required.
          </p>
        </div>

        <div className="space-y-2">
          <p className="font-mono text-xs text-amber-400">02.</p>
          <h3 className="font-display text-base font-semibold text-white">
            Input selection & gain
          </h3>
          <p className="text-sm text-neutral-400 leading-relaxed">
            Click Connect USB and grant audio access. Browser echo cancellation and noise suppression are disabled automatically to preserve the original instrument or stereo line signal.
          </p>
        </div>

        <div className="space-y-2">
          <p className="font-mono text-xs text-amber-400">03.</p>
          <h3 className="font-display text-base font-semibold text-white">
            Low-latency monitoring
          </h3>
          <p className="text-sm text-neutral-400 leading-relaxed">
            Turn on Live Monitoring to hear the incoming audio through your speakers or headphones. In Chrome and Edge you can choose the exact output device from the sidebar.
          </p>
        </div>
      </div>

      <div className="mt-10 pt-6 border-t border-white/[0.06] flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-neutral-500">
        <span>Keyboard shortcuts:</span>
        <span>
          <kbd className="font-mono text-neutral-300 bg-white/[0.06] px-1.5 py-0.5 rounded">R</kbd>{' '}
          Record / Stop
        </span>
        <span>
          <kbd className="font-mono text-neutral-300 bg-white/[0.06] px-1.5 py-0.5 rounded">Space</kbd>{' '}
          Pause / Resume
        </span>
        <span>
          <kbd className="font-mono text-neutral-300 bg-white/[0.06] px-1.5 py-0.5 rounded">M</kbd>{' '}
          Toggle monitoring
        </span>
      </div>
    </section>
  );
}
