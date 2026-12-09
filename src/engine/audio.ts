// Procedural Web Audio (design.dai "Audio"): sound effects plus an adaptive
// western loop (guitar plucks, upright bass, harmonica) whose intensity
// rises when humans are chasing or shooing the moose.

export class Audio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private noiseBuf!: AudioBuffer;
  private nextBeat = 0;
  private beat = 0;
  intensity = 0; // 0..1 target
  private level = 0; // smoothed
  musicOn = true;
  /** Marching-band mode for the parade. */
  parade = false;
  muted = false;

  /** Must be called from a user gesture. */
  start() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = 0.9;
    this.sfx.connect(this.master);
    this.music = ctx.createGain();
    this.music.gain.value = 0.32;
    this.music.connect(this.master);
    const len = ctx.sampleRate * 1;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.nextBeat = ctx.currentTime + 0.1;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.8;
  }

  private get t() {
    return this.ctx!.currentTime;
  }

  private env(g: GainNode, t: number, a: number, peak: number, d: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  private osc(type: OscillatorType, freq: number, t: number, dur: number, peak: number, out: AudioNode, attack = 0.005) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    const g = ctx.createGain();
    this.env(g, t, attack, peak, dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + attack + dur + 0.05);
    return o;
  }

  private noise(t: number, dur: number, peak: number, filter: BiquadFilterType, freq: number, q = 1, out?: AudioNode) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    this.env(g, t, 0.003, peak, dur);
    s.connect(f).connect(g).connect(out ?? this.sfx);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
    return f;
  }

  // ---------- sound effects ----------
  bellow(vol = 0.7, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.t + delay;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(95, t);
    o.frequency.linearRampToValueAtTime(135, t + 0.35);
    o.frequency.linearRampToValueAtTime(70, t + 1.3);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 7;
    const lg = ctx.createGain();
    lg.gain.value = 6;
    lfo.connect(lg).connect(o.frequency);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(500, t);
    f.frequency.linearRampToValueAtTime(900, t + 0.4);
    f.frequency.linearRampToValueAtTime(300, t + 1.3);
    f.Q.value = 4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.15);
    g.gain.setValueAtTime(vol, t + 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    o.connect(f).connect(g).connect(this.sfx);
    o.start(t);
    lfo.start(t);
    o.stop(t + 1.5);
    lfo.stop(t + 1.5);
    this.noise(t, 1.2, 0.08 * vol / 0.7, 'bandpass', 400, 0.7);
  }

  clop(wood: boolean, trot: boolean) {
    if (!this.ctx) return;
    const t = this.t;
    const pitch = (wood ? 900 : 500) * (0.85 + Math.random() * 0.3);
    this.noise(t, wood ? 0.06 : 0.05, trot ? 0.32 : 0.2, 'bandpass', pitch, wood ? 6 : 2);
    if (wood) this.osc('triangle', pitch / 4, t, 0.05, 0.12, this.sfx);
  }

  whoosh() {
    if (!this.ctx) return;
    const t = this.t;
    const f = this.noise(t, 0.3, 0.18, 'bandpass', 600, 1.2);
    f.frequency.linearRampToValueAtTime(1800, t + 0.2);
  }

  thud(weight: string) {
    if (!this.ctx) return;
    const t = this.t;
    const k = weight === 'heavy' ? 1 : weight === 'medium' ? 0.7 : 0.45;
    this.osc('sine', 110 / k, t, 0.18, 0.5 * k, this.sfx);
    this.noise(t, 0.12, 0.3 * k, 'lowpass', 900, 1);
  }

  crash() {
    if (!this.ctx) return;
    const t = this.t;
    this.noise(t, 0.6, 0.45, 'highpass', 1500, 0.5);
    this.thud('heavy');
  }

  pop() {
    if (!this.ctx) return;
    const t = this.t;
    const o = this.osc('sine', 420, t, 0.09, 0.3, this.sfx);
    o.frequency.exponentialRampToValueAtTime(900, t + 0.08);
  }

  munch() {
    if (!this.ctx) return;
    this.noise(this.t, 0.07, 0.18, 'bandpass', 1200 + Math.random() * 800, 3);
  }

  bell() {
    if (!this.ctx) return;
    const t = this.t;
    for (const [f, a] of [[1046, 0.3], [1568, 0.15], [2637, 0.08]]) this.osc('sine', f, t, 1.4, a, this.sfx, 0.002);
  }

  honk(pitch = 1) {
    if (!this.ctx) return;
    const t = this.t;
    this.osc('square', 330 * pitch, t, 0.35, 0.12, this.sfx, 0.01);
    this.osc('square', 415 * pitch, t, 0.35, 0.1, this.sfx, 0.01);
  }

  coins() {
    if (!this.ctx) return;
    for (let i = 0; i < 8; i++) this.osc('triangle', 2000 + Math.random() * 2500, this.t + i * 0.05 + Math.random() * 0.03, 0.12, 0.08, this.sfx, 0.002);
  }

  splash() {
    if (!this.ctx) return;
    this.noise(this.t, 0.5, 0.3, 'lowpass', 2000, 0.5);
  }

  /** The bellow comes back off the bridge, twice. */
  echo() {
    this.bellow(0.32, 0.5);
    this.bellow(0.14, 1.05);
  }

  squeak() {
    if (!this.ctx) return;
    const t = this.t;
    const o = this.osc('triangle', 700, t, 0.45, 0.12, this.sfx, 0.02);
    o.frequency.linearRampToValueAtTime(1150, t + 0.2);
    o.frequency.linearRampToValueAtTime(820, t + 0.45);
  }

  neigh() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(900, t);
    o.frequency.linearRampToValueAtTime(1300, t + 0.15);
    o.frequency.linearRampToValueAtTime(500, t + 0.9);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 22;
    const lg = ctx.createGain();
    lg.gain.value = 60;
    lfo.connect(lg).connect(o.frequency);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1400;
    f.Q.value = 2;
    const g = ctx.createGain();
    this.env(g, t, 0.05, 0.25, 0.9);
    o.connect(f).connect(g).connect(this.sfx);
    o.start(t);
    lfo.start(t);
    o.stop(t + 1.1);
    lfo.stop(t + 1.1);
  }

  cluck() {
    if (!this.ctx) return;
    const t = this.t;
    for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {
      const o = this.osc('square', 600 + Math.random() * 300, t + i * 0.09, 0.05, 0.05, this.sfx, 0.004);
      o.frequency.exponentialRampToValueAtTime(1200, t + i * 0.09 + 0.05);
    }
  }

  shutter() {
    if (!this.ctx) return;
    const t = this.t;
    this.noise(t, 0.03, 0.35, 'highpass', 4000, 1);
    this.noise(t + 0.07, 0.04, 0.25, 'bandpass', 2500, 2);
  }

  tv() {
    if (!this.ctx) return;
    const t = this.t;
    [523, 659, 784, 659, 1047].forEach((f, i) => this.osc('square', f, t + i * 0.11, 0.1, 0.06, this.sfx));
    this.noise(t + 0.6, 0.8, 0.05, 'bandpass', 3000, 0.4);
  }

  spray() {
    if (!this.ctx) return;
    this.noise(this.t, 0.45, 0.12, 'highpass', 2500, 0.3);
  }

  ice() {
    if (!this.ctx) return;
    for (let i = 0; i < 14; i++) this.osc('sine', 1800 + Math.random() * 2400, this.t + i * 0.035 + Math.random() * 0.03, 0.05, 0.07, this.sfx, 0.001);
  }

  stamp() {
    if (!this.ctx) return;
    const t = this.t;
    this.noise(t, 0.15, 0.6, 'lowpass', 700, 1);
    this.osc('sine', 80, t, 0.2, 0.6, this.sfx);
  }

  fanfare() {
    if (!this.ctx) return;
    const t = this.t;
    [392, 494, 587, 784].forEach((f, i) => {
      this.osc('triangle', f, t + i * 0.12, 0.5, 0.25, this.sfx);
      this.osc('square', f / 2, t + i * 0.12, 0.3, 0.05, this.sfx);
    });
  }

  /** Short mumbled speech for a human bark. */
  bark(pitch: number, syllables = 4) {
    if (!this.ctx) return;
    const t = this.t;
    for (let i = 0; i < syllables; i++) {
      const f = pitch * (0.85 + Math.random() * 0.35);
      const o = this.osc('square', f, t + i * 0.09, 0.06, 0.05, this.sfx, 0.01);
      o.frequency.linearRampToValueAtTime(f * 1.15, t + i * 0.09 + 0.06);
    }
  }

  // ---------- music ----------
  // I–IV–V–I in G with a walking bass and guitar arpeggios. Busier at high intensity.
  private chords = [
    [196, 247, 294], // G
    [262, 330, 392], // C
    [294, 370, 440], // D
    [196, 247, 294], // G
  ];

  update(dt: number) {
    if (!this.ctx || !this.musicOn) return;
    this.level += (this.intensity - this.level) * Math.min(1, dt * 0.8);
    const bpm = this.parade ? 116 : 96 + this.level * 34;
    const spb = 60 / bpm / 2; // eighth notes
    while (this.nextBeat < this.t + 0.2) {
      this.scheduleBeat(this.nextBeat, this.beat);
      this.nextBeat += spb;
      this.beat++;
    }
  }

  private scheduleBeat(t: number, n: number) {
    const bar = Math.floor(n / 8) % 4;
    const step = n % 8;
    const ch = this.chords[bar];
    const L = this.level;
    if (this.parade) {
      // bass drum, snare with a roll into the bar, oom-pah tuba and a brass line
      if (step === 0 || step === 4) {
        const o = this.osc('sine', 70, t, 0.25, 0.6, this.music, 0.002);
        o.frequency.exponentialRampToValueAtTime(40, t + 0.2);
      }
      if (step === 2 || step === 6) this.noise(t, 0.12, 0.12, 'highpass', 1800, 0.7, this.music);
      if (step === 7) for (let i = 0; i < 3; i++) this.noise(t + i * 0.05, 0.05, 0.06, 'highpass', 2200, 0.7, this.music);
      if (step % 2 === 0) this.osc('triangle', (step % 4 === 0 ? ch[0] : ch[2]) / 2, t, 0.22, 0.3, this.music);
      const tune = [ch[2], ch[2], ch[1], ch[2], ch[0] * 2, ch[2], ch[1], ch[0]];
      if (step !== 7) this.osc('square', tune[step] * 2, t, step % 2 ? 0.14 : 0.24, 0.05, this.music, 0.01);
      return;
    }
    // bass on 1 and 5 (root, fifth), walking on 7 when busy
    if (step === 0) this.osc('triangle', ch[0] / 2, t, 0.35, 0.35, this.music);
    if (step === 4) this.osc('triangle', ch[2] / 2, t, 0.35, 0.3, this.music);
    if (step === 6 && L > 0.4) this.osc('triangle', ch[1] / 2, t, 0.2, 0.25, this.music);
    // guitar plucks: sparse when calm, full strum pattern when busy
    const pattern = L > 0.5 ? [0, 2, 3, 4, 6, 7] : L > 0.2 ? [0, 3, 4, 6] : [0, 4];
    if (pattern.includes(step)) {
      const f = ch[(step + bar) % 3] * (step % 4 === 3 ? 2 : 1);
      this.osc('triangle', f, t, 0.25, 0.12, this.music, 0.003);
      this.osc('sine', f * 2, t, 0.15, 0.04, this.music, 0.003);
    }
    // brushed snare when busy
    if (L > 0.35 && (step === 2 || step === 6)) this.noise(t, 0.08, 0.06 * L, 'highpass', 3000, 0.5, this.music);
    // harmonica wail at high intensity
    if (L > 0.65 && step === 0 && bar % 2 === 1) {
      const o = this.osc('square', ch[1] * 2, t, 0.9, 0.035, this.music, 0.08);
      o.frequency.linearRampToValueAtTime(ch[2] * 2, t + 0.5);
    }
  }
}
