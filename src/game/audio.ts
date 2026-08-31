/** Tiny procedural audio engine: synthesized SFX + a looping synthwave sequencer. */

type Osc = OscillatorType;

const SCALE = [0, 3, 5, 7, 10, 12, 15]; // minor pentatonic-ish

function note(semi: number, base = 220) {
  return base * Math.pow(2, semi / 12);
}

class AudioEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  sfxBus: GainNode | null = null;
  musicBus: GainNode | null = null;
  muted = false;
  private step = 0;
  private nextNoteTime = 0;
  private timer: number | null = null;
  private musicOn = false;
  private bpm = 132;

  init() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new Ctor();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(ctx.destination);

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      comp.connect(this.master);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 0.85;
      this.sfxBus.connect(comp);

      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0.0;
      this.musicBus.connect(comp);
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.setTargetAtTime(
        m ? 0 : 0.9,
        this.ctx.currentTime,
        0.05,
      );
    }
  }

  private tone(
    freq: number,
    dur: number,
    type: Osc = "square",
    vol = 0.2,
    slideTo?: number,
    delay = 0,
    bus?: GainNode | null,
  ) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(bus ?? this.sfxBus ?? ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol = 0.25, hp = 400, lp = 6000, delay = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = (hp + lp) / 2;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxBus ?? ctx.destination);
    src.start(t);
  }

  /* ---------- game sfx ---------- */
  coin(streak = 0) {
    const i = Math.min(SCALE.length - 1, streak % SCALE.length);
    const f = note(SCALE[i] + 24, 440);
    this.tone(f, 0.09, "square", 0.16);
    this.tone(f * 2, 0.13, "triangle", 0.1, undefined, 0.02);
  }

  jump() {
    this.tone(330, 0.16, "triangle", 0.16, 720);
    this.noise(0.12, 0.06, 900, 3200);
  }

  land() {
    this.tone(120, 0.12, "sine", 0.2, 60);
    this.noise(0.1, 0.1, 200, 1400);
  }

  slide() {
    this.noise(0.42, 0.16, 260, 2600);
    this.tone(180, 0.3, "sawtooth", 0.07, 90);
  }

  lane() {
    this.tone(520, 0.07, "triangle", 0.07, 700);
  }

  crash() {
    this.noise(0.55, 0.4, 80, 900);
    this.tone(180, 0.7, "sawtooth", 0.3, 40);
    this.tone(90, 0.9, "square", 0.22, 30, 0.04);
  }

  smash() {
    this.noise(0.3, 0.3, 200, 4000);
    this.tone(420, 0.18, "square", 0.14, 120);
  }

  power() {
    [0, 4, 7, 12, 16].forEach((s, i) =>
      this.tone(note(s + 12, 330), 0.16, "triangle", 0.14, undefined, i * 0.055),
    );
  }

  shieldBreak() {
    this.noise(0.25, 0.22, 1200, 7000);
    this.tone(700, 0.22, "square", 0.12, 180);
  }

  ui() {
    this.tone(660, 0.06, "square", 0.1);
  }

  milestone() {
    this.tone(note(12, 440), 0.18, "triangle", 0.12);
    this.tone(note(19, 440), 0.24, "triangle", 0.1, undefined, 0.09);
  }

  /* ---------- music ---------- */
  startMusic() {
    if (!this.ctx || !this.musicBus || this.musicOn) return;
    this.musicOn = true;
    this.musicBus.gain.cancelScheduledValues(this.ctx.currentTime);
    this.musicBus.gain.setTargetAtTime(0.34, this.ctx.currentTime, 0.6);
    this.step = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.scheduler(), 25);
  }

  stopMusic(fade = 0.4) {
    this.musicOn = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(0, this.ctx.currentTime, fade);
    }
  }

  setIntensity(v: number) {
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(0.22 + 0.2 * v, this.ctx.currentTime, 0.8);
    }
  }

  private scheduler() {
    const ctx = this.ctx;
    if (!ctx || !this.musicOn) return;
    const spb = 60 / this.bpm / 4; // 16th
    while (this.nextNoteTime < ctx.currentTime + 0.15) {
      this.playStep(this.step, this.nextNoteTime);
      this.nextNoteTime += spb;
      this.step = (this.step + 1) % 32;
    }
  }

  private playStep(s: number, t: number) {
    const ctx = this.ctx;
    const bus = this.musicBus;
    if (!ctx || !bus) return;
    const bassPat = [0, 0, 7, 0, 0, 5, 0, 3];
    const root = 55; // A1

    // kick
    if (s % 8 === 0) this.drum(t, 0.5, 120, 44, 0.22);
    // snare-ish
    if (s % 16 === 8) this.hat(t, 0.12, 0.1);
    // hats
    if (s % 4 === 2) this.hat(t, 0.05, 0.05);

    // bass
    if (s % 2 === 0) {
      const b = bassPat[(s / 2) % bassPat.length];
      this.at(t, note(b, root), 0.16, "sawtooth", 0.16, 480);
    }
    // arp
    const arp = [0, 7, 12, 15, 19, 15, 12, 7];
    if (s % 2 === 1) {
      const a = arp[Math.floor(s / 2) % arp.length];
      this.at(t, note(a + 12, root * 2), 0.1, "square", 0.05, 2600);
    }
    // pad chord every bar
    if (s === 0) {
      [0, 3, 7].forEach((n) =>
        this.at(t, note(n + 12, root), 1.6, "triangle", 0.035, 900),
      );
    }
  }

  private at(
    t: number,
    f: number,
    dur: number,
    type: Osc,
    vol: number,
    lp: number,
  ) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const fl = ctx.createBiquadFilter();
    fl.type = "lowpass";
    fl.frequency.value = lp;
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(fl);
    fl.connect(g);
    g.connect(this.musicBus!);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private drum(t: number, dur: number, f0: number, f1: number, vol: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.5);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.musicBus!);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private hat(t: number, dur: number, vol: number) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * dur) || 1;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 6500;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f);
    f.connect(g);
    g.connect(this.musicBus!);
    src.start(t);
  }
}

export const audio = new AudioEngine();
