// Phone microphone -> 16 kHz mono PCM frames, the same format the PC player expects.
export interface MicHandle {
  stop(): void;
}

export async function startMic(onFrame: (pcm: Int16Array) => void, onLevel: (peak: number) => void): Promise<MicHandle> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('This device does not allow the microphone.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  const Ctor: typeof AudioContext =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctor();
  await ctx.resume().catch(() => undefined);
  const src = ctx.createMediaStreamSource(stream);
  const outRate = 16000;
  const inRate = ctx.sampleRate || 48000;
  const ratio = inRate / outRate;
  const proc = ctx.createScriptProcessor(2048, 1, 1);
  let closed = false;
  proc.onaudioprocess = (ev) => {
    if (closed) return;
    const input = ev.inputBuffer.getChannelData(0);
    const n = Math.floor(input.length / ratio);
    if (n < 1) return;
    const out = new Int16Array(n);
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      for (let j = start; j < end; j++) sum += input[j];
      let v = sum / Math.max(1, end - start);
      const a = v < 0 ? -v : v;
      if (a > peak) peak = a;
      v = Math.max(-1, Math.min(1, v));
      out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    onLevel(Math.min(1, peak));
    onFrame(out);
  };
  src.connect(proc);
  // A ScriptProcessor only runs when connected to the destination;
  // route it through a silent gain node so the phone does not echo itself.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  proc.connect(mute);
  mute.connect(ctx.destination);
  return {
    stop() {
      closed = true;
      try {
        proc.disconnect();
      } catch {
        /* ignore */
      }
      try {
        src.disconnect();
      } catch {
        /* ignore */
      }
      try {
        mute.disconnect();
      } catch {
        /* ignore */
      }
      try {
        void ctx.close();
      } catch {
        /* ignore */
      }
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}
