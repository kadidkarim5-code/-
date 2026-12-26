/**
 * Procedural Web Audio tactical foley synthesizer (zero external audio files / zero 404s).
 * Produces layered gunshots, metallic slide rack, mag drop/clatter, shell pings,
 * knife slash whooshes, helmet headshot rings, and enemy gunfire.
 */
export class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const len = this.ctx.sampleRate * 1.2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.noiseBuffer = null;
    }
  }

  private playNoiseBurst(
    startOffset: number,
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    gainPeak: number,
    q = 1,
  ) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime + startOffset;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freqStart, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(gainPeak, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  private playTone(
    startOffset: number,
    duration: number,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    gainPeak: number,
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), t + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(gainPeak, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  /** Heavy layered 9mm pistol crack + bass punch + outdoor slapback echo */
  public playGunshot() {
    this.playTone(0, 0.14, 'triangle', 175, 42, 0.42);
    this.playNoiseBurst(0, 0.09, 'bandpass', 2400, 520, 0.52, 0.7);
    this.playNoiseBurst(0.006, 0.22, 'lowpass', 1800, 260, 0.28, 0.6);
    // Crisp metallic slide slap
    this.playTone(0.015, 0.045, 'square', 2200, 980, 0.06);
    // Outdoor courtyard echo tail
    this.playNoiseBurst(0.14, 0.28, 'lowpass', 950, 220, 0.09, 0.9);
  }

  /** Hollow dry-fire click when magazine is empty */
  public playEmptyClick() {
    this.playTone(0, 0.028, 'square', 1400, 620, 0.11);
    this.playNoiseBurst(0, 0.02, 'highpass', 3000, 1800, 0.09, 2.0);
  }

  /** Stage 1: Mag release button click + hollow magazine clatter dropping onto concrete */
  public playMagEject() {
    this.playTone(0, 0.035, 'square', 1100, 480, 0.12);
    this.playNoiseBurst(0.02, 0.09, 'bandpass', 1800, 900, 0.14, 1.5);
    // Magazine hits concrete floor twice
    this.playTone(0.32, 0.04, 'triangle', 680, 280, 0.08);
    this.playNoiseBurst(0.32, 0.05, 'bandpass', 2200, 1100, 0.07, 2.5);
    this.playTone(0.45, 0.028, 'triangle', 790, 340, 0.045);
  }

  /** Stage 2: Fresh steel mag sliding up the grip well & snapping flush */
  public playMagInsert() {
    this.playNoiseBurst(0, 0.08, 'bandpass', 900, 1600, 0.11, 2.0);
    // Crisp polymer + steel latch seat CLACK
    this.playTone(0.09, 0.055, 'triangle', 520, 190, 0.22);
    this.playTone(0.11, 0.045, 'square', 1950, 1100, 0.13);
    this.playNoiseBurst(0.09, 0.04, 'highpass', 2600, 1400, 0.16, 1.5);
  }

  /** Stage 3: Iconic dual-stage metallic slide pull-back & forward chamber snap */
  public playSlideRack() {
    // Pull back: metallic ratchet scrape
    this.playNoiseBurst(0, 0.08, 'bandpass', 3200, 2100, 0.18, 2.4);
    this.playTone(0.01, 0.06, 'sawtooth', 820, 1280, 0.08);
    // Snap forward: heavy resonant CHICK-CLACK
    this.playNoiseBurst(0.12, 0.06, 'bandpass', 2400, 1100, 0.24, 1.6);
    this.playTone(0.12, 0.065, 'square', 1650, 520, 0.16);
    this.playTone(0.13, 0.08, 'triangle', 260, 95, 0.22);
  }

  /** Tiny high-pitched brass shell casing ping on concrete */
  public playShellBounce(delay = 0.26) {
    const f = 4100 + Math.random() * 900;
    this.playTone(delay, 0.03, 'sine', f, f * 0.92, 0.025);
    this.playTone(delay + 0.13, 0.022, 'sine', f * 1.06, f, 0.014);
  }

  /** Sharp steel blade slash whoosh */
  public playKnifeSlash(heavy = false) {
    this.playNoiseBurst(0, heavy ? 0.22 : 0.14, 'bandpass', heavy ? 1100 : 1900, 420, heavy ? 0.28 : 0.2, 1.4);
    this.playTone(0.01, 0.12, 'sine', heavy ? 320 : 480, 140, 0.08);
  }

  /** Heavy melee impact */
  public playKnifeHit() {
    this.playTone(0, 0.11, 'triangle', 140, 45, 0.34);
    this.playNoiseBurst(0, 0.08, 'lowpass', 900, 220, 0.22, 1.0);
  }

  /** Crisp tactical hitmarker tick or metallic helmet headshot ring */
  public playHitMarker(headshot: boolean) {
    if (headshot) {
      this.playTone(0, 0.18, 'sine', 2450, 2320, 0.16);
      this.playTone(0.01, 0.14, 'triangle', 3680, 3100, 0.1);
    } else {
      this.playTone(0, 0.035, 'triangle', 1350, 620, 0.1);
    }
  }

  /** Distant enemy rifle fire */
  public playEnemyShot(distanceFactor = 1) {
    const vol = Math.max(0.08, Math.min(0.32, 0.28 / Math.max(0.8, distanceFactor * 0.09)));
    this.playNoiseBurst(0, 0.1, 'bandpass', 1500, 380, vol, 0.8);
    this.playTone(0, 0.09, 'triangle', 140, 48, vol * 0.7);
  }

  /** Low thump when player takes damage */
  public playPlayerHurt() {
    this.playTone(0, 0.18, 'sine', 110, 36, 0.38);
    this.playNoiseBurst(0, 0.12, 'lowpass', 520, 140, 0.2, 0.8);
  }

  /** Switch weapon metallic rustle */
  public playWeaponSwap() {
    this.playNoiseBurst(0, 0.07, 'bandpass', 1400, 2200, 0.1, 1.8);
    this.playTone(0.04, 0.04, 'triangle', 480, 290, 0.06);
  }
}
