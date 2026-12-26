/**
 * 100% procedural 1980s dark-synth audio engine built on Web Audio API.
 * Generates moody analog arpeggios, sub-bass drones, flickering neon hum,
 * water ambience, flashlight clicks, monster screeches, and walkie-talkie cues.
 */
export class RetroSynthAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private droneOsc1: OscillatorNode | null = null;
  private droneOsc2: OscillatorNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;
  private droneGain: GainNode | null = null;

  private arpTimer: number | null = null;
  private heartbeatTimer = 0;
  private arpStep = 0;
  private dangerLevel = 0;
  private mode: 'title' | 'pool' | 'forest' | 'paused' = 'title';
  private muted = false;
  private silenced = false;
  private underwaterFiltered = false;
  private unlocked = false;

  // Classic 80s dark minor arpeggio (D minor / Phrygian tension)
  private readonly arpNotesForest = [146.83, 174.61, 220.0, 233.08, 220.0, 174.61, 155.56, 130.81];
  private readonly arpNotesPool = [130.81, 164.81, 196.0, 246.94, 196.0, 164.81, 146.83, 123.47];

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public unlock(): void {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.72;
    this.masterGain.connect(this.ctx.destination);

    this.masterFilter = this.ctx.createBiquadFilter();
    this.masterFilter.type = 'lowpass';
    this.masterFilter.frequency.value = this.underwaterFiltered ? 340 : 18000;
    this.masterFilter.Q.value = this.underwaterFiltered ? 2.2 : 0.7;
    this.masterFilter.connect(this.masterGain);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.42;
    this.musicGain.connect(this.masterFilter);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.85;
    this.sfxGain.connect(this.masterFilter);

    this.startDrone();
    this.startArpeggiator();
    this.unlocked = true;
  }

  public setUnderwaterFilter(active: boolean): void {
    this.underwaterFiltered = active;
    if (!this.ctx || !this.masterFilter) return;
    const now = this.ctx.currentTime;
    this.masterFilter.frequency.setTargetAtTime(active ? 340 : 18000, now, active ? 0.12 : 0.16);
    this.masterFilter.Q.setTargetAtTime(active ? 2.4 : 0.7, now, 0.14);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.06);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setSilence(silent: boolean): void {
    if (this.silenced === silent) return;
    this.silenced = silent;
    if (!this.ctx || !this.musicGain || !this.droneGain) return;
    const now = this.ctx.currentTime;
    if (silent) {
      this.musicGain.gain.setTargetAtTime(0.0001, now, 0.14);
      this.droneGain.gain.setTargetAtTime(0.0001, now, 0.12);
    } else {
      const targetMusic = this.mode === 'paused' ? 0.14 : this.mode === 'title' ? 0.32 : 0.44;
      this.musicGain.gain.setTargetAtTime(targetMusic, now, 0.35);
      this.droneGain.gain.setTargetAtTime(0.18 + this.dangerLevel * 0.16, now, 0.3);
    }
  }

  public setMode(mode: 'title' | 'pool' | 'forest' | 'paused'): void {
    this.mode = mode;
    if (!this.ctx || !this.musicGain || !this.droneFilter) return;
    const now = this.ctx.currentTime;
    if (this.silenced) {
      this.musicGain.gain.setTargetAtTime(0.0001, now, 0.12);
      return;
    }
    if (mode === 'paused') {
      this.musicGain.gain.setTargetAtTime(0.14, now, 0.2);
    } else if (mode === 'title') {
      this.musicGain.gain.setTargetAtTime(0.32, now, 0.3);
    } else {
      this.musicGain.gain.setTargetAtTime(0.44, now, 0.25);
    }
  }

  public updateAmbience(dt: number, dangerLevel: number): void {
    this.dangerLevel = dangerLevel;
    if (!this.ctx || !this.droneFilter || !this.droneGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (this.silenced) {
      this.droneGain.gain.setTargetAtTime(0.0001, now, 0.12);
      return;
    }

    const cutoff = this.mode === 'pool' ? 240 + dangerLevel * 380 : 180 + dangerLevel * 540;
    this.droneFilter.frequency.setTargetAtTime(cutoff, now, 0.15);
    this.droneGain.gain.setTargetAtTime(0.18 + dangerLevel * 0.16, now, 0.2);

    // Subtle heartbeat thump when an enemy is close
    if (this.mode === 'forest' && dangerLevel > 0.32) {
      const interval = Math.max(0.42, 1.15 - dangerLevel * 0.65);
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = interval;
        this.playHeartbeat(0.15 + dangerLevel * 0.35);
      }
    }
  }

  private startDrone(): void {
    if (!this.ctx || !this.musicGain) return;
    this.droneFilter = this.ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 210;
    this.droneFilter.Q.value = 3.2;

    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.value = 0.2;

    this.droneOsc1 = this.ctx.createOscillator();
    this.droneOsc1.type = 'sawtooth';
    this.droneOsc1.frequency.value = 36.71; // D1

    this.droneOsc2 = this.ctx.createOscillator();
    this.droneOsc2.type = 'triangle';
    this.droneOsc2.frequency.value = 55.0; // A1
    this.droneOsc2.detune.value = 7;

    this.droneOsc1.connect(this.droneFilter);
    this.droneOsc2.connect(this.droneFilter);
    this.droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.musicGain);

    this.droneOsc1.start();
    this.droneOsc2.start();
  }

  private startArpeggiator(): void {
    if (this.arpTimer !== null) window.clearInterval(this.arpTimer);
    this.arpTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.muted || this.silenced || this.ctx.state !== 'running') return;
      if (this.mode === 'paused') return;

      const notes = this.mode === 'pool' ? this.arpNotesPool : this.arpNotesForest;
      const freq = notes[this.arpStep % notes.length];
      this.arpStep += 1;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.setValueAtTime((Math.random() - 0.5) * 6, now);

      filter.type = 'lowpass';
      const baseCut = this.mode === 'pool' ? 620 : 480 + this.dangerLevel * 900;
      filter.frequency.setValueAtTime(baseCut * 1.4, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.28);
      filter.Q.value = 2.4;

      const peak = this.mode === 'title' ? 0.08 : 0.1 + this.dangerLevel * 0.06;
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + 0.018);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

      osc.connect(filter);
      filter.connect(env);
      env.connect(this.musicGain);

      osc.start(now);
      osc.stop(now + 0.36);
    }, 260);
  }

  private playHeartbeat(volume: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const start = now + i * 0.16;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(i === 0 ? 64 : 52, start);
      osc.frequency.exponentialRampToValueAtTime(28, start + 0.14);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(volume * (i === 0 ? 1 : 0.7), start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.17);
    }
  }

  public playFlashlightClick(on: boolean): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(on ? 1200 : 720, now);
    osc.frequency.exponentialRampToValueAtTime(on ? 420 : 280, now + 0.035);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public playFlickerBuzz(intensity = 0.25): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(120, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12 * intensity, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playWaterSplash(heavy = false): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const duration = heavy ? 1.15 : 0.4;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.45));
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(heavy ? 480 : 880, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + duration);
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.55 : 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now);
  }

  public playMonsterStun(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.55);

    osc2.type = 'square';
    osc2.frequency.setValueAtTime(547, now);
    osc2.frequency.exponentialRampToValueAtTime(92, now + 0.55);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.6);
    osc2.stop(now + 0.6);
  }

  public playMonsterGrowl(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(84, now);
    osc.frequency.linearRampToValueAtTime(56, now + 0.6);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    osc.stop(now + 0.66);
  }

  public playDistantGrowl(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(68, now);
    osc.frequency.linearRampToValueAtTime(48, now + 1.15);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(175, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    osc.stop(now + 1.25);
  }

  public playSelectTick(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(610, now + 0.055);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playBatSwing(hit: boolean): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = hit ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(hit ? 190 : 280, now);
    osc.frequency.exponentialRampToValueAtTime(hit ? 48 : 110, now + (hit ? 0.18 : 0.12));

    gain.gain.setValueAtTime(hit ? 0.45 : 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (hit ? 0.2 : 0.13));

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playPickup(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const start = now + idx * 0.065;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.16, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  }

  public playWalkieCue(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.setValueAtTime(1180, now + 0.05);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playCheckpoint(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    [293.66, 440.0, 587.33].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const start = now + idx * 0.09;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.18, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.48);
    });
  }

  public playPlayerHit(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.28);
    gain.gain.setValueAtTime(0.4, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public playAgitatedBreath(intensity = 0.65): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const phases = [
      { offset: 0, duration: 0.24, freqStart: 920, freqEnd: 620, peak: 0.14 * intensity },
      { offset: 0.28, duration: 0.28, freqStart: 540, freqEnd: 310, peak: 0.18 * intensity },
    ];
    for (const p of phases) {
      const start = now + p.offset;
      const sampleCount = Math.floor(this.ctx.sampleRate * p.duration);
      const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        const env = Math.sin((i / sampleCount) * Math.PI);
        data[i] = (Math.random() * 2 - 1) * env;
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(p.freqStart, start);
      filter.frequency.exponentialRampToValueAtTime(p.freqEnd, start + p.duration);
      filter.Q.value = 2.6;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(p.peak, start + p.duration * 0.35);
      gain.gain.exponentialRampToValueAtTime(0.001, start + p.duration);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      noise.start(start);
    }
  }

  public playSilhouetteSting(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(110, now);
    osc1.frequency.exponentialRampToValueAtTime(92.5, now + 1.45);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(116.54, now);
    osc2.frequency.exponentialRampToValueAtTime(98.0, now + 1.45);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 1.45);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.32);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 1.55);
    osc2.stop(now + 1.55);
  }

  public playPolePowerDown(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Relay clack
    const clack = this.ctx.createOscillator();
    const clackGain = this.ctx.createGain();
    clack.type = 'square';
    clack.frequency.setValueAtTime(640, now);
    clack.frequency.exponentialRampToValueAtTime(160, now + 0.04);
    clackGain.gain.setValueAtTime(0.2, now);
    clackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    clack.connect(clackGain);
    clackGain.connect(this.sfxGain);
    clack.start(now);
    clack.stop(now + 0.05);

    // Dying electrical hum
    const hum = this.ctx.createOscillator();
    const humGain = this.ctx.createGain();
    hum.type = 'sawtooth';
    hum.frequency.setValueAtTime(120, now + 0.02);
    hum.frequency.exponentialRampToValueAtTime(42, now + 0.36);
    humGain.gain.setValueAtTime(0.14, now + 0.02);
    humGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    hum.connect(humGain);
    humGain.connect(this.sfxGain);
    hum.start(now + 0.02);
    hum.stop(now + 0.4);
  }

  public dispose(): void {
    if (this.arpTimer !== null) {
      window.clearInterval(this.arpTimer);
      this.arpTimer = null;
    }
    try {
      this.droneOsc1?.stop();
      this.droneOsc2?.stop();
    } catch {
      // Ignore already stopped oscillators
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.unlocked = false;
  }
}
