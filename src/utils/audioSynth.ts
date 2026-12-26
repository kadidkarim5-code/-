export type SoundscapeId = 'rain' | 'ocean' | 'breeze' | 'focus';

interface ActiveSoundscape {
  ctx: AudioContext;
  masterGain: GainNode;
  panner: StereoPannerNode;
  cleanup: () => void;
  trackId: SoundscapeId;
}

let active: ActiveSoundscape | null = null;

function createNoiseBuffer(ctx: AudioContext, seconds = 3): AudioBuffer {
  const size = ctx.sampleRate * seconds;
  const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let lastOut = 0;
  for (let i = 0; i < size; i += 1) {
    const white = Math.random() * 2 - 1;
    // Soft pink-ish filtered noise
    data[i] = (lastOut + 0.04 * white) / 1.04;
    lastOut = data[i];
    data[i] *= 2.8;
  }
  return buffer;
}

export function startSoundscape(trackId: SoundscapeId, volume: number, pan: number): void {
  stopSoundscape();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  const ctx = new AudioCtx();
  const masterGain = ctx.createGain();
  masterGain.gain.value = Math.max(0, Math.min(1, volume)) * 0.45;

  const panner = ctx.createStereoPanner();
  panner.pan.value = Math.max(-1, Math.min(1, pan));

  masterGain.connect(panner);
  panner.connect(ctx.destination);

  const stops: Array<() => void> = [];

  if (trackId === 'rain' || trackId === 'ocean' || trackId === 'breeze') {
    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(ctx, 4);
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    if (trackId === 'rain') {
      filter.type = 'bandpass';
      filter.frequency.value = 1100;
      filter.Q.value = 0.6;
    } else if (trackId === 'ocean') {
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 210;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      stops.push(() => lfo.stop());
    } else {
      filter.type = 'bandpass';
      filter.frequency.value = 540;
      filter.Q.value = 1.4;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.08;
      lfoGain.gain.value = 180;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      stops.push(() => lfo.stop());
    }

    noise.connect(filter);
    filter.connect(masterGain);
    noise.start();
    stops.push(() => noise.stop());
  } else {
    // Deep focus harmonic drone
    const freqs = [174, 261.63, 329.63];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      g.gain.value = idx === 0 ? 0.16 : 0.05;
      osc.connect(g);
      g.connect(masterGain);
      osc.start();
      stops.push(() => osc.stop());
    });
  }

  active = {
    ctx,
    masterGain,
    panner,
    trackId,
    cleanup: () => {
      stops.forEach((fn) => {
        try {
          fn();
        } catch {
          // ignore
        }
      });
      ctx.close().catch(() => {});
    },
  };
}

export function updateSoundscapeVolume(volume: number): void {
  if (!active) return;
  active.masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)) * 0.45, active.ctx.currentTime, 0.08);
}

export function updateSoundscapePan(pan: number): void {
  if (!active) return;
  active.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), active.ctx.currentTime, 0.08);
}

export function stopSoundscape(): void {
  if (!active) return;
  active.cleanup();
  active = null;
}

export function playTimerChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(792, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.9);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.92);
    setTimeout(() => ctx.close().catch(() => {}), 1050);
  } catch {
    // ignore audio block
  }
}
