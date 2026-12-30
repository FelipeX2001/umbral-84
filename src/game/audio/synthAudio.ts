import type { SonidoPista } from '../../shared/guia';
import * as THREE from 'three';
import { CatModelId } from '../characters';
import { EnemyArchetype } from '../types';
import { tramoDe, type SonidoGato } from './maullidosIndice';
import { TEMAS, VOCES_MONSTRUO, VOLUMEN_TEMA, type Tema, type VozMonstruo } from './musicaIndice';

export interface AudioPos {
  x: number;
  y: number;
  z: number;
}

const CAT_MEOW_BASE_HZ: Record<CatModelId, number> = {
  gato_atigrado: 330, // lowest voice
  gato_naranja: 420, // medium-low voice
  gato_crema: 515, // warm mid-high voice
  gato_gris: 640, // high voice
  gato_blanco: 800, // highest voice
};

/**
 * 100% procedural 1980s dark-synth & spatial horror audio engine built on Web Audio API.
 * Features:
 * - 3D spatialization via PannerNode + camera-synced AudioListener (routed through masterFilter)
 * - Web Audio lookahead clock scheduler with layered adaptive tension (wind/silence -> bass pulse -> chase arp)
 * - Title screen night ambience (water lapping, lamp hum, crickets that go silent when the demon appears)
 * - Distinct spatial voices per enemy archetype, cat footsteps, expressive per-cat meows, thunder, defeat & portal cues
 */
export class RetroSynthAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;

  // Continuous beds (drone + cold wind + fluorescent hum)
  private droneOsc1: OscillatorNode | null = null;
  private droneOsc2: OscillatorNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;
  private droneGain: GainNode | null = null;

  private windSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  private humOsc: OscillatorNode | null = null;
  private humGain: GainNode | null = null;

  private tvStaticSource: AudioBufferSourceNode | null = null;
  private tvStaticGain: GainNode | null = null;

  // Continuous irregular buzz used exclusively during title cover flicker
  private titleBuzzOsc: OscillatorNode | null = null;
  private titleBuzzFilter: BiquadFilterNode | null = null;
  private titleBuzzGain: GainNode | null = null;

  // Daytime summer cicada chorus bed (intro Shot 1 -> abrupt cut in Shot 2)
  private cicadaSource: AudioBufferSourceNode | null = null;
  private cicadaLfo: OscillatorNode | null = null;
  private cicadaGain: GainNode | null = null;
  private cicadasActive = false;
  private radioMusicState: 'off' | 'happy' | 'distorted' = 'off';
  private radioDistortElapsed = 0;

  // Continuous prologue spatial beds (pre-allocated once on unlock, zero per-frame allocation)
  private prologueTvSource: AudioBufferSourceNode | null = null;
  private prologueTvGain: GainNode | null = null;
  private prologueTvPanner: PannerNode | null = null;

  private prologueDrainSource: AudioBufferSourceNode | null = null;
  private prologueDrainOsc: OscillatorNode | null = null;
  private prologueDrainGain: GainNode | null = null;

  private prologuePortalOsc1: OscillatorNode | null = null;
  private prologuePortalOsc2: OscillatorNode | null = null;
  private prologuePortalGain: GainNode | null = null;
  private prologuePortalPanner: PannerNode | null = null;

  // Continuous Valdeluna spatial beds (pre-allocated once on unlock, zero per-frame allocation)
  private townFuseOsc1: OscillatorNode | null = null;
  private townFuseOsc2: OscillatorNode | null = null;
  private townFuseGain: GainNode | null = null;
  private townFusePanner: PannerNode | null = null;

  private townGateOsc: OscillatorNode | null = null;
  private townGateNoise: AudioBufferSourceNode | null = null;
  private townGateGain: GainNode | null = null;
  private townGatePanner: PannerNode | null = null;

  // Shared 2s white noise buffer (zero per-event buffer allocation)
  private noiseBuffer: AudioBuffer | null = null;

  // Lookahead clock scheduler state
  private schedulerTimer: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  private calmRestCounter = 0;

  // Ambient timers
  private heartbeatTimer = 0;
  private cricketTimer = 0.6;
  private waterLapTimer = 1.2;
  private titleDemonVisible = true;
  private titleFlickerSilence = false;

  // Mix & runtime state
  private dangerLevel = 0;
  private isChasing = false;
  private mode: 'title' | 'pool' | 'pool_day' | 'forest' | 'paused' = 'title';
  private muted = false;
  private silenced = false;
  private underwaterFiltered = false;
  private unlocked = false;
  private musicVolume = 0.8;
  private sfxVolume = 0.9;
  private voiceVolume = 0.9;
  private voiceDuckActive = false;

  // Classic 80s dark minor arpeggio (D minor / Phrygian tension)
  private readonly arpNotesForest = [146.83, 174.61, 220.0, 233.08, 220.0, 174.61, 155.56, 130.81];
  private readonly arpNotesPool = [130.81, 164.81, 196.0, 246.94, 196.0, 164.81, 146.83, 123.47];
  private readonly bassNotesForest = [73.42, 73.42, 65.41, 69.3, 73.42, 73.42, 58.27, 65.41];
  // Upbeat 1984 summer C-major pop radio melody & bass (16 steps)
  private readonly radioLeadNotes = [
    523.25, 0, 659.25, 587.33, 523.25, 659.25, 783.99, 0,
    659.25, 587.33, 523.25, 440.0, 523.25, 0, 587.33, 659.25,
  ];
  private readonly radioBassNotes = [
    130.81, 130.81, 130.81, 130.81, 196.0, 196.0, 196.0, 196.0,
    220.0, 220.0, 220.0, 220.0, 174.61, 174.61, 196.0, 196.0,
  ];

  // Reusable scratch vectors for AudioListener sync (zero GC)
  private readonly _camPos = new THREE.Vector3();
  private readonly _camQuat = new THREE.Quaternion();
  private readonly _camForward = new THREE.Vector3();
  private readonly _camUp = new THREE.Vector3();

  constructor(
    initialMuted = false,
    initialMusicVolume = 0.8,
    initialSfxVolume = 0.9,
    initialVoiceVolume = 0.9,
  ) {
    this.muted = initialMuted;
    this.musicVolume = THREE.MathUtils.clamp(initialMusicVolume, 0, 1);
    this.sfxVolume = THREE.MathUtils.clamp(initialSfxVolume, 0, 1);
    this.voiceVolume = THREE.MathUtils.clamp(initialVoiceVolume, 0, 1);
  }

  /**
   * En celular el sonido solo puede arrancar al LEVANTAR el dedo (touchend, pointerup o click), nunca al ponerlo.
   * Esto escucha toda la pagina y lo vuelve a prender si el telefono lo apago.
   */
  private readonly alTocar = (): void => {
    if (this.ctx?.state === 'running') return;
    this.sesion('playback');
    this.unlock();
    if (!this.ctx) return;
    // Un sonido vacio dentro del toque termina de abrir el audio en iPhone
    const vacio = this.ctx.createBufferSource();
    vacio.buffer = this.ctx.createBuffer(1, 1, 22050);
    vacio.connect(this.ctx.destination);
    vacio.start(0);
    // iPhone sin audioSession: un audio mudo en bucle evita que el interruptor de silencio apague el juego
    if (!('audioSession' in navigator) && /iP(hone|ad|od)/.test(navigator.userAgent) && !this.mudo) {
      this.mudo = document.createElement('audio');
      this.mudo.setAttribute('playsinline', '');
      this.mudo.loop = true;
      this.mudo.src = 'data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQgAAAAAAAAAAAAAAA==';
    }
    void this.mudo?.play().catch(() => undefined);
  };
  private mudo: HTMLAudioElement | null = null;
  private readonly alVolver = (): void => {
    if (!document.hidden && this.unlocked && this.ctx && this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
  };
  private static readonly GESTOS = ['touchend', 'pointerup', 'click', 'keydown'] as const;

  public escucharGestos(si: boolean): void {
    for (const g of RetroSynthAudio.GESTOS) {
      if (si) window.addEventListener(g, this.alTocar, { capture: true, passive: true });
      else window.removeEventListener(g, this.alTocar, { capture: true });
    }
    if (si) document.addEventListener('visibilitychange', this.alVolver);
    else document.removeEventListener('visibilitychange', this.alVolver);
    if (!si) this.mudo?.pause();
  }

  /** iPhone: 'playback' suena aunque el telefono este en silencio; con microfono hay que pedir los dos. */
  public sesion(tipo: 'playback' | 'play-and-record'): void {
    const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (!s || (tipo === 'playback' && this.conMicrofono)) return;
    try { s.type = tipo; } catch { /* no disponible */ }
  }
  private conMicrofono = false;
  public ponerMicrofono(si: boolean): void {
    this.conMicrofono = si;
    this.sesion(si ? 'play-and-record' : 'playback');
  }

  public unlock(): void {
    if (this.unlocked && this.ctx) {
      // En iPhone, una llamada o cambiar de app lo deja en 'interrupted'
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.78;
    this.masterGain.connect(this.ctx.destination);

    this.masterFilter = this.ctx.createBiquadFilter();
    this.masterFilter.type = 'lowpass';
    this.masterFilter.frequency.value = this.underwaterFiltered ? 340 : 18000;
    this.masterFilter.Q.value = this.underwaterFiltered ? 2.2 : 0.7;
    this.masterFilter.connect(this.masterGain);

    void this.cargarVoces();

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.computeTargetMusicGain();
    this.musicGain.connect(this.masterFilter);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.sfxVolume * 0.92;
    this.sfxGain.connect(this.masterFilter);

    // Voice chat bypasses masterFilter (underwater/lowpass) and music filters, while respecting masterGain mute
    this.voiceGain = this.ctx.createGain();
    this.voiceGain.gain.value = this.voiceVolume;
    this.voiceGain.connect(this.masterGain);

    this.noiseBuffer = this.buildSharedNoiseBuffer(this.ctx);
    this.startDrone();
    this.startWindAndHumBeds();
    this.startLookaheadScheduler();
    this.unlocked = true;
  }

  private buildSharedNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 2.0);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private computeTargetMusicGain(): number {
    if (this.silenced) return 0.0001;
    const modeBase =
      this.mode === 'paused'
        ? 0.14
        : this.mode === 'title'
          ? 0.34
          : this.mode === 'pool'
            ? 0.42
            : this.mode === 'pool_day'
              ? 0.48
              : 0.46;
    const duckFactor = this.voiceDuckActive ? 0.75 : 1.0;
    return Math.max(0.0001, modeBase * this.musicVolume * duckFactor);
  }

  public setMusicVolume(vol: number): void {
    this.musicVolume = THREE.MathUtils.clamp(vol, 0, 1);
    if (!this.ctx || !this.musicGain) return;
    this.musicGain.gain.setTargetAtTime(this.computeTargetMusicGain(), this.ctx.currentTime, 0.08);
  }

  public setSfxVolume(vol: number): void {
    this.sfxVolume = THREE.MathUtils.clamp(vol, 0, 1);
    if (!this.ctx || !this.sfxGain) return;
    this.sfxGain.gain.setTargetAtTime(Math.max(0.0001, this.sfxVolume * 0.92), this.ctx.currentTime, 0.08);
  }

  public setVoiceVolume(vol: number): void {
    this.voiceVolume = THREE.MathUtils.clamp(vol, 0, 1);
    if (!this.ctx || !this.voiceGain) return;
    this.voiceGain.gain.setTargetAtTime(this.voiceVolume, this.ctx.currentTime, 0.06);
  }

  public setVoiceDucking(active: boolean): void {
    if (this.voiceDuckActive === active) return;
    this.voiceDuckActive = active;
    if (!this.ctx || !this.musicGain) return;
    this.musicGain.gain.setTargetAtTime(this.computeTargetMusicGain(), this.ctx.currentTime, 0.08);
  }

  public getAudioContext(): AudioContext | null {
    return this.ctx;
  }

  public getVoiceGain(): GainNode | null {
    return this.voiceGain;
  }

  public playRadioClick(kind: 'start' | 'end'): void {
    if (!this.ctx || !this.voiceGain || this.muted || this.voiceVolume <= 0.001) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(kind === 'start' ? 1480 : 980, now);
    osc.frequency.exponentialRampToValueAtTime(kind === 'start' ? 920 : 540, now + 0.045);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    osc.connect(gain);
    gain.connect(this.voiceGain);
    osc.start(now);
    osc.stop(now + 0.06);

    if (this.noiseBuffer) {
      const burst = this.ctx.createBufferSource();
      burst.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(kind === 'start' ? 2100 : 1400, now);
      bp.Q.value = 1.4;
      const bg = this.ctx.createGain();
      bg.gain.setValueAtTime(0.0001, now);
      bg.gain.linearRampToValueAtTime(0.08, now + 0.003);
      bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      burst.connect(bp);
      bp.connect(bg);
      bg.connect(this.voiceGain);
      burst.start(now, Math.random() * 1.2, 0.05);
    }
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
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.78, this.ctx.currentTime, 0.06);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setTitleDemonVisible(visible: boolean): void {
    this.titleDemonVisible = visible;
  }

  /**
   * Synchronizes the title cover flicker audio:
   * - Irregular electrical buzz follows the light curve when lit and cuts off when dark
   * - Complete silence (drone, wind, hum, TV static, water, crickets, pad) during blackout
   */
  public setTitleFlickerState(flickering: boolean, lampFactor: number, inDarkness: boolean): void {
    const nextSilence = flickering && inDarkness;
    const silenceChanged = this.titleFlickerSilence !== nextSilence;
    this.titleFlickerSilence = nextSilence;
    if (!this.ctx || !this.sfxGain) return;

    const now = this.ctx.currentTime;
    if (this.titleBuzzGain && this.titleBuzzOsc && this.titleBuzzFilter) {
      if (this.muted || this.mode !== 'title' || !flickering || inDarkness || lampFactor <= 0.1) {
        this.titleBuzzGain.gain.setTargetAtTime(0.0001, now, 0.012);
      } else {
        const irregular = 0.72 + 0.28 * Math.sin(now * 43.0) * Math.sin(now * 19.3 + 0.9);
        const buzzAmp = Math.max(0.0001, Math.min(0.11, 0.095 * lampFactor * irregular));
        this.titleBuzzOsc.frequency.setTargetAtTime(116 + (1 - lampFactor) * 18 + Math.sin(now * 31) * 5, now, 0.015);
        this.titleBuzzFilter.frequency.setTargetAtTime(280 + lampFactor * 520, now, 0.015);
        this.titleBuzzGain.gain.setTargetAtTime(buzzAmp, now, 0.012);
      }
    }

    if (silenceChanged) {
      if (nextSilence) {
        if (this.musicGain) this.musicGain.gain.setTargetAtTime(0.0001, now, 0.015);
        if (this.droneGain) this.droneGain.gain.setTargetAtTime(0.0001, now, 0.015);
        if (this.windGain) this.windGain.gain.setTargetAtTime(0.0001, now, 0.015);
        if (this.humGain) this.humGain.gain.setTargetAtTime(0.0001, now, 0.012);
        if (this.tvStaticGain) this.tvStaticGain.gain.setTargetAtTime(0.0001, now, 0.012);
      } else if (this.musicGain && !this.silenced) {
        this.musicGain.gain.setTargetAtTime(this.computeTargetMusicGain(), now, 0.09);
      }
    }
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
      this.musicGain.gain.setTargetAtTime(this.computeTargetMusicGain(), now, 0.35);
      this.droneGain.gain.setTargetAtTime(0.14 + this.dangerLevel * 0.18, now, 0.3);
    }
  }

  public setMode(mode: 'title' | 'pool' | 'pool_day' | 'forest' | 'paused'): void {
    this.mode = mode;
    if (mode !== 'title') {
      this.titleFlickerSilence = false;
      if (this.ctx && this.titleBuzzGain) {
        this.titleBuzzGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.015);
      }
    }
    if (mode !== 'forest') {
      this.isChasing = false;
    }
    if (mode !== 'pool_day') {
      this.stopIntroSummerAudio();
    }
    if (!this.ctx || !this.musicGain) return;
    this.musicGain.gain.setTargetAtTime(this.computeTargetMusicGain(), this.ctx.currentTime, 0.22);
  }

  public setCicadasActive(active: boolean, abrupt = false, targetGain = 0.09): void {
    this.cicadasActive = active;
    if (!this.ctx || !this.cicadaGain) return;
    const now = this.ctx.currentTime;
    this.cicadaGain.gain.cancelScheduledValues(now);
    if (active) {
      this.cicadaGain.gain.setTargetAtTime(Math.max(0.005, targetGain), now, 0.22);
    } else if (abrupt) {
      this.cicadaGain.gain.setValueAtTime(Math.max(0.0001, this.cicadaGain.gain.value), now);
      this.cicadaGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
    } else {
      this.cicadaGain.gain.setTargetAtTime(0.0001, now, 0.14);
    }
  }

  public setRadioMusicState(state: 'off' | 'happy' | 'distorted'): void {
    if (state === 'distorted' && this.radioMusicState !== 'distorted') {
      this.radioDistortElapsed = 0;
    }
    this.radioMusicState = state;
  }

  public stopIntroSummerAudio(): void {
    this.setCicadasActive(false, true);
    this.radioMusicState = 'off';
    this.radioDistortElapsed = 0;
  }

  public updatePrologueTvStatic(active: boolean, pos: AudioPos, gainScale = 1): void {
    if (!this.ctx || !this.prologueTvGain || !this.prologueTvPanner) return;
    const now = this.ctx.currentTime;
    if (this.prologueTvPanner.positionX) {
      this.prologueTvPanner.positionX.setValueAtTime(pos.x, now);
      this.prologueTvPanner.positionY.setValueAtTime(pos.y, now);
      this.prologueTvPanner.positionZ.setValueAtTime(pos.z, now);
    } else {
      this.prologueTvPanner.setPosition(pos.x, pos.y, pos.z);
    }
    const target = active && !this.muted ? Math.max(0.0001, 0.11 * THREE.MathUtils.clamp(gainScale, 0, 1)) : 0.0001;
    this.prologueTvGain.gain.setTargetAtTime(target, now, active ? 0.06 : 0.04);
  }

  public setPrologueDrainActive(active: boolean, progress = 0): void {
    if (!this.ctx || !this.prologueDrainGain) return;
    const now = this.ctx.currentTime;
    const edgeEnv = active ? Math.sin(Math.min(1, Math.max(0.08, progress)) * Math.PI * 0.85 + 0.25) : 0;
    const target = active && !this.muted ? Math.max(0.0001, 0.19 * Math.max(0.55, edgeEnv)) : 0.0001;
    this.prologueDrainGain.gain.setTargetAtTime(target, now, active ? 0.18 : 0.22);
  }

  public updateProloguePortalHum(active: boolean, pos: AudioPos): void {
    if (!this.ctx || !this.prologuePortalGain || !this.prologuePortalPanner) return;
    const now = this.ctx.currentTime;
    if (this.prologuePortalPanner.positionX) {
      this.prologuePortalPanner.positionX.setValueAtTime(pos.x, now);
      this.prologuePortalPanner.positionY.setValueAtTime(pos.y, now);
      this.prologuePortalPanner.positionZ.setValueAtTime(pos.z, now);
    } else {
      this.prologuePortalPanner.setPosition(pos.x, pos.y, pos.z);
    }
    const target = active && !this.muted ? 0.28 : 0.0001;
    this.prologuePortalGain.gain.setTargetAtTime(target, now, active ? 0.15 : 0.12);
  }

  public stopPrologueAudio(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.prologueTvGain?.gain.setTargetAtTime(0.0001, now, 0.03);
    this.prologueDrainGain?.gain.setTargetAtTime(0.0001, now, 0.04);
    this.prologuePortalGain?.gain.setTargetAtTime(0.0001, now, 0.04);
  }

  /**
   * Syncs the Web Audio 3D AudioListener position and orientation with the active Three.js camera.
   */
  public updateListener(camera: THREE.Camera): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const listener = this.ctx.listener;
    camera.getWorldPosition(this._camPos);
    camera.getWorldQuaternion(this._camQuat);
    this._camForward.set(0, 0, -1).applyQuaternion(this._camQuat);
    this._camUp.set(0, 1, 0).applyQuaternion(this._camQuat);

    const now = this.ctx.currentTime;
    if (listener.positionX) {
      listener.positionX.setValueAtTime(this._camPos.x, now);
      listener.positionY.setValueAtTime(this._camPos.y, now);
      listener.positionZ.setValueAtTime(this._camPos.z, now);
      listener.forwardX.setValueAtTime(this._camForward.x, now);
      listener.forwardY.setValueAtTime(this._camForward.y, now);
      listener.forwardZ.setValueAtTime(this._camForward.z, now);
      listener.upX.setValueAtTime(this._camUp.x, now);
      listener.upY.setValueAtTime(this._camUp.y, now);
      listener.upZ.setValueAtTime(this._camUp.z, now);
    } else if (typeof listener.setPosition === 'function') {
      listener.setPosition(this._camPos.x, this._camPos.y, this._camPos.z);
      listener.setOrientation(
        this._camForward.x,
        this._camForward.y,
        this._camForward.z,
        this._camUp.x,
        this._camUp.y,
        this._camUp.z,
      );
    }
  }

  /**
   * Creates a 3D spatial PannerNode routed through sfxGain -> masterFilter -> masterGain.
   */
  private getSfxDestination(pos?: AudioPos, cerca = 2.8): AudioNode | null {
    if (!this.ctx || !this.sfxGain) return null;
    if (!pos) return this.sfxGain;

    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = cerca;
    panner.maxDistance = 40;
    panner.rolloffFactor = 1.15;
    panner.coneInnerAngle = 360;
    panner.coneOuterAngle = 360;

    const now = this.ctx.currentTime;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(pos.x, now);
      panner.positionY.setValueAtTime(pos.y, now);
      panner.positionZ.setValueAtTime(pos.z, now);
    } else {
      panner.setPosition(pos.x, pos.y, pos.z);
    }
    panner.connect(this.sfxGain);
    return panner;
  }

  public updateAmbience(dt: number, dangerLevel: number, isChasing = false): void {
    this.dangerLevel = THREE.MathUtils.clamp(dangerLevel, 0, 1);
    this.isChasing = isChasing;
    if (!this.ctx || !this.droneFilter || !this.droneGain || this.muted) return;

    const now = this.ctx.currentTime;
    if (this.silenced || (this.mode === 'title' && this.titleFlickerSilence)) {
      const tc = this.mode === 'title' && this.titleFlickerSilence ? 0.015 : 0.12;
      this.droneGain.gain.setTargetAtTime(0.0001, now, tc);
      if (this.windGain) this.windGain.gain.setTargetAtTime(0.0001, now, tc);
      if (this.humGain) this.humGain.gain.setTargetAtTime(0.0001, now, tc);
      if (this.tvStaticGain) this.tvStaticGain.gain.setTargetAtTime(0.0001, now, tc);
      return;
    }

    if (this.radioMusicState === 'distorted') {
      this.radioDistortElapsed += dt;
    }

    // Sub-bass drone bed: silent on sunny afternoon (pool_day) until danger creeps in
    const cutoff =
      this.mode === 'title'
        ? 145
        : this.mode === 'pool_day'
          ? 120 + this.dangerLevel * 320
          : this.mode === 'pool'
            ? 210 + this.dangerLevel * 360
            : 150 + this.dangerLevel * 540;
    const droneTarget =
      this.mode === 'title'
        ? 0.09
        : this.mode === 'paused'
          ? 0.05
          : this.mode === 'pool_day'
            ? this.dangerLevel > 0.28
              ? (this.dangerLevel - 0.28) * 0.26
              : 0.0001
            : this.mode === 'forest'
              ? 0.09 + this.dangerLevel * 0.22
              : 0.15 + this.dangerLevel * 0.18;

    this.droneFilter.frequency.setTargetAtTime(cutoff, now, 0.18);
    this.droneGain.gain.setTargetAtTime(droneTarget, now, 0.24);

    // Cold wind bed in forest, gentle breeze in pool_day
    if (this.windGain && this.windFilter) {
      const windTarget =
        this.mode === 'forest'
          ? 0.11 + (1 - this.dangerLevel) * 0.05
          : this.mode === 'title'
            ? 0.032
            : this.mode === 'pool_day'
              ? 0.016
              : this.mode === 'pool'
                ? 0.045
                : 0.015;
      const windFreq = this.mode === 'forest' ? 320 + Math.sin(now * 0.35) * 120 : 260;
      this.windGain.gain.setTargetAtTime(windTarget, now, 0.3);
      this.windFilter.frequency.setTargetAtTime(windFreq, now, 0.35);
    }

    // Subtle 120 Hz fluorescent pool lamp hum on title & night pool intro (OFF during daytime)
    if (this.humGain) {
      const humTarget =
        this.mode === 'title'
          ? 0.028
          : this.mode === 'pool'
            ? Math.max(0.004, 0.024 * (1 - this.dangerLevel * 0.7))
            : 0.0001;
      this.humGain.gain.setTargetAtTime(humTarget, now, 0.25);
    }

    // Subtle distant TV static audible strictly on the nocturnal title screen
    if (this.tvStaticGain) {
      const staticTarget = this.mode === 'title' ? 0.011 : 0.0001;
      this.tvStaticGain.gain.setTargetAtTime(staticTarget, now, 0.35);
    }

    // Title screen nocturnal pool ambience: calm still water + distant crickets (silent while demon is visible!)
    if (this.mode === 'title' && this.ctx.state === 'running') {
      this.waterLapTimer -= dt;
      if (this.waterLapTimer <= 0) {
        this.waterLapTimer = 3.8 + Math.random() * 2.4;
        this.playTitleWaterLap();
      }

      if (!this.titleDemonVisible) {
        this.cricketTimer -= dt;
        if (this.cricketTimer <= 0) {
          this.cricketTimer = 0.85 + Math.random() * 1.25;
          this.playCricketChirp();
        }
      } else {
        // Hold crickets hushed while the demon lurks in the reflection
        this.cricketTimer = Math.max(this.cricketTimer, 0.35);
      }
    }

    // Subtle heartbeat thump when an enemy is close in the forest
    if (this.mode === 'forest' && this.dangerLevel > 0.35) {
      const interval = Math.max(0.42, 1.12 - this.dangerLevel * 0.64);
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.heartbeatTimer = interval;
        this.playHeartbeat(0.14 + this.dangerLevel * 0.32);
      }
    }
  }

  private startDrone(): void {
    if (!this.ctx || !this.musicGain) return;
    this.droneFilter = this.ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 180;
    this.droneFilter.Q.value = 2.8;

    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.value = 0.1;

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

  private startWindAndHumBeds(): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;

    // Cold continuous filtered wind bed
    this.windSource = this.ctx.createBufferSource();
    this.windSource.buffer = this.noiseBuffer;
    this.windSource.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 310;
    this.windFilter.Q.value = 1.6;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.03;

    this.windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.musicGain);
    this.windSource.start();

    // Subtle fluorescent pool lamp hum
    this.humOsc = this.ctx.createOscillator();
    this.humOsc.type = 'sawtooth';
    this.humOsc.frequency.value = 120;

    const humFilter = this.ctx.createBiquadFilter();
    humFilter.type = 'bandpass';
    humFilter.frequency.value = 120;
    humFilter.Q.value = 6.0;

    this.humGain = this.ctx.createGain();
    this.humGain.gain.value = 0.022;

    this.humOsc.connect(humFilter);
    humFilter.connect(this.humGain);
    this.humGain.connect(this.musicGain);
    this.humOsc.start();

    // Very quiet distant CRT TV static bed (active only on title screen)
    this.tvStaticSource = this.ctx.createBufferSource();
    this.tvStaticSource.buffer = this.noiseBuffer;
    this.tvStaticSource.loop = true;

    const tvStaticFilter = this.ctx.createBiquadFilter();
    tvStaticFilter.type = 'bandpass';
    tvStaticFilter.frequency.value = 3400;
    tvStaticFilter.Q.value = 1.4;

    this.tvStaticGain = this.ctx.createGain();
    this.tvStaticGain.gain.value = 0.0001;

    this.tvStaticSource.connect(tvStaticFilter);
    tvStaticFilter.connect(this.tvStaticGain);
    this.tvStaticGain.connect(this.musicGain);
    this.tvStaticSource.start();

    // Irregular electrical buzz bed exclusively for title cover flicker (routed through sfxGain)
    if (this.sfxGain) {
      this.titleBuzzOsc = this.ctx.createOscillator();
      this.titleBuzzOsc.type = 'sawtooth';
      this.titleBuzzOsc.frequency.value = 120;

      this.titleBuzzFilter = this.ctx.createBiquadFilter();
      this.titleBuzzFilter.type = 'bandpass';
      this.titleBuzzFilter.frequency.value = 520;
      this.titleBuzzFilter.Q.value = 2.4;

      this.titleBuzzGain = this.ctx.createGain();
      this.titleBuzzGain.gain.value = 0.0001;

      this.titleBuzzOsc.connect(this.titleBuzzFilter);
      this.titleBuzzFilter.connect(this.titleBuzzGain);
      this.titleBuzzGain.connect(this.sfxGain);
      this.titleBuzzOsc.start();
    }

    // Summer afternoon cicada chorus (high resonant bandpass noise + 14 Hz wing-buzz AM)
    if (this.sfxGain) {
      this.cicadaSource = this.ctx.createBufferSource();
      this.cicadaSource.buffer = this.noiseBuffer;
      this.cicadaSource.loop = true;

      const cicadaBand = this.ctx.createBiquadFilter();
      cicadaBand.type = 'bandpass';
      cicadaBand.frequency.value = 5150;
      cicadaBand.Q.value = 4.2;

      const cicadaAmGain = this.ctx.createGain();
      // Also pre-allocate spatial prologue & Valdeluna beds routed through sfxGain
      this.startPrologueBeds();
      this.startTownBeds();
      cicadaAmGain.gain.value = 0.55;

      this.cicadaLfo = this.ctx.createOscillator();
      this.cicadaLfo.type = 'sine';
      this.cicadaLfo.frequency.value = 14.5;
      const lfoDepth = this.ctx.createGain();
      lfoDepth.gain.value = 0.42;
      this.cicadaLfo.connect(lfoDepth);
      lfoDepth.connect(cicadaAmGain.gain);

      this.cicadaGain = this.ctx.createGain();
      this.cicadaGain.gain.value = this.cicadasActive ? 0.09 : 0.0001;

      this.cicadaSource.connect(cicadaBand);
      cicadaBand.connect(cicadaAmGain);
      cicadaAmGain.connect(this.cicadaGain);
      this.cicadaGain.connect(this.sfxGain);

      this.cicadaSource.start();
      this.cicadaLfo.start();
    }
  }

  /**
   * Web Audio lookahead clock scheduler (replaces jittery setInterval audio triggering).
   * Schedules layered adaptive tension strictly on ctx.currentTime:
   * - Title: quiet ambience + rare haunting distant synth pad notes with wide silences
   * - Forest calm: cold wind + deliberate silences (zero nonstop arpeggio)
   * - Forest near threat: tense low bass pulse enters
   * - Forest chase / high danger: full 80s analog arpeggio kicks in dynamically
   */
  private startLookaheadScheduler(): void {
    if (this.schedulerTimer !== null) window.clearInterval(this.schedulerTimer);
    if (!this.ctx) return;

    this.nextStepTime = this.ctx.currentTime + 0.08;
    const scheduleAheadTime = 0.14;
    const lookaheadMs = 30;

    this.schedulerTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;

      // Catch up cleanly after tab sleep/resume
      if (this.nextStepTime < now - 0.35) {
        this.nextStepTime = now + 0.04;
      }

      while (this.nextStepTime < now + scheduleAheadTime) {
        this.scheduleMusicalStep(this.nextStepTime, this.stepIndex);
        this.stepIndex += 1;
        // 16th/8th-feel dark synth pulse (~0.245s base, tightening slightly during active chase)
        const stepDur =
          this.mode === 'pool_day' && this.radioMusicState === 'happy'
            ? 0.21
            : this.mode === 'pool_day' && this.radioMusicState === 'distorted'
              ? 0.275 + Math.sin(this.stepIndex * 0.7) * 0.055
              : this.mode === 'forest' && (this.isChasing || this.dangerLevel >= 0.62)
                ? 0.215
                : 0.255;
        this.nextStepTime += stepDur;
      }
    }, lookaheadMs);
  }

  private scheduleMusicalStep(time: number, step: number): void {
    if (!this.ctx || !this.musicGain || this.muted || this.silenced) return;
    if (this.mode === 'paused') return;

    // 0. Daytime summer pool intro: portable 1984 radio (cheerful 80s pop or tape-drag distortion)
    if (this.mode === 'pool_day') {
      if (this.radioMusicState !== 'off') {
        this.scheduleRadioStep(time, step, this.radioMusicState === 'distorted');
      }
      return;
    }

    // 1. Title screen: let crickets, water & hum breathe; only a lonely haunting note every 24 steps
    if (this.mode === 'title') {
      if (!this.titleFlickerSilence && step % 24 === 0) {
        const note = step % 48 === 0 ? 146.83 : 130.81;
        this.scheduleSoftPadTone(time, note, 1.9, 0.055);
      }
      return;
    }

    // 2. Pool intro: sparse nocturnal synth pulses that intensify with danger
    if (this.mode === 'pool') {
      const freq = this.arpNotesPool[step % this.arpNotesPool.length];
      if (this.dangerLevel > 0.45 || step % 2 === 0) {
        this.scheduleArpNote(time, freq, 0.065 + this.dangerLevel * 0.05, 520 + this.dangerLevel * 500);
      }
      return;
    }

    // 3. Level 2 Forest — Layered Adaptive Tension with real silent gaps
    const highThreat = this.isChasing || this.dangerLevel >= 0.6;
    const midThreat = !highThreat && this.dangerLevel >= 0.24;

    if (highThreat) {
      // Full chase layer: punchy low bass pulse on even steps + driving 80s arpeggio
      const arpFreq = this.arpNotesForest[step % this.arpNotesForest.length];
      this.scheduleArpNote(
        time,
        arpFreq,
        0.095 + this.dangerLevel * 0.055,
        640 + this.dangerLevel * 920,
      );
      if (step % 2 === 0) {
        const bassFreq = this.bassNotesForest[Math.floor(step / 2) % this.bassNotesForest.length];
        this.scheduleBassPulse(time, bassFreq, 0.14);
      }
    } else if (midThreat) {
      // Near threat layer: tense low pulsing bass with suspenseful bar rests (no full arp yet)
      const inPhrase = step % 16 < 12;
      if (inPhrase && step % 2 === 0) {
        const bassFreq = this.bassNotesForest[Math.floor(step / 2) % this.bassNotesForest.length];
        this.scheduleBassPulse(time, bassFreq, 0.08 + (this.dangerLevel - 0.24) * 0.16);
      }
      // Subtle ghostly single high arp ping occasionally to hint at impending chase
      if (this.dangerLevel > 0.46 && step % 8 === 4) {
        const hintFreq = this.arpNotesForest[step % this.arpNotesForest.length];
        this.scheduleArpNote(time, hintFreq, 0.045, 420);
      }
    } else {
      // Calm layer: cold wind + genuine silent stretches; rare solitary hollow note every ~7-9s
      this.calmRestCounter += 1;
      if (this.calmRestCounter >= 30) {
        this.calmRestCounter = 0;
        const lonelyFreq = step % 60 < 30 ? 146.83 : 130.81;
        this.scheduleSoftPadTone(time, lonelyFreq, 2.2, 0.048);
      }
    }
  }

  private scheduleArpNote(time: number, freq: number, peak: number, cutoff: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    osc.detune.setValueAtTime((Math.random() - 0.5) * 6, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff * 1.35, time);
    filter.frequency.exponentialRampToValueAtTime(170, time + 0.25);
    filter.Q.value = 2.4;

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.29);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);

    osc.start(time);
    osc.stop(time + 0.31);
  }

  private scheduleBassPulse(time: number, freq: number, peak: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(260, time);
    filter.frequency.exponentialRampToValueAtTime(95, time + 0.28);
    filter.Q.value = 3.0;

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.34);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);

    osc.start(time);
    osc.stop(time + 0.36);
  }

  private scheduleSoftPadTone(time: number, freq: number, duration: number, peak: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, time);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + duration * 0.32);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);

    osc.start(time);
    osc.stop(time + duration + 0.05);
  }

  private playTitleWaterLap(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(360 + Math.random() * 140, now);
    filter.frequency.exponentialRampToValueAtTime(190, now + 0.85);
    filter.Q.value = 2.1;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.024, now + 0.28);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now, Math.random() * 0.8, 0.98);
  }

  private playCricketChirp(): void {
    if (!this.ctx || !this.sfxGain || this.muted || this.titleDemonVisible) return;
    const now = this.ctx.currentTime;
    const baseFreq = 4250 + Math.random() * 320;
    const pulses = 3 + Math.floor(Math.random() * 2);

    for (let i = 0; i < pulses; i++) {
      const t = now + i * 0.048;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.linearRampToValueAtTime(baseFreq + 90, t + 0.025);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.018, t + 0.007);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.036);
    }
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

  /**
   * Procedural soft padded cat footsteps scaled by gait (prone = faint crawl, crouch = nearly inaudible, walk = soft, sprint = brisk).
   */
  public playCatFootstep(pace: 'prone' | 'crouch' | 'walk' | 'sprint', pos?: AudioPos): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;
    const peak = pace === 'prone' ? 0.011 : pace === 'crouch' ? 0.02 : pace === 'walk' ? 0.072 : 0.135;
    const cutoff = pace === 'prone' ? 240 : pace === 'crouch' ? 320 : pace === 'walk' ? 580 : 920;
    const dur = pace === 'sprint' ? 0.065 : 0.085;

    // Soft leaf/soil rustle
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cutoff + (Math.random() - 0.5) * 90, now);
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    noise.start(now, Math.random() * 1.4, dur + 0.02);

    // Subtle padded paw thump (skip when crouching or prone for near-silence)
    if (pace !== 'crouch' && pace !== 'prone') {
      const pad = this.ctx.createOscillator();
      const padGain = this.ctx.createGain();
      pad.type = 'sine';
      pad.frequency.setValueAtTime(pace === 'sprint' ? 140 : 105, now);
      pad.frequency.exponentialRampToValueAtTime(48, now + 0.045);
      padGain.gain.setValueAtTime(peak * 0.55, now);
      padGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
      pad.connect(padGain);
      padGain.connect(dest);
      pad.start(now);
      pad.stop(now + 0.055);
    }
  }

  /**
   * Expressive short procedural cat meow with distinct pitch per cat (atigrado lowest -> blanco highest).
   */
  /** Chorrito de agua, en pedacitos: se llama mientras se usa. */
  public playChorro(pos?: AudioPos): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const dest = pos ? this.getSfxDestination(pos) : this.sfxGain;
    if (!dest) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    n.buffer = this.noiseBuffer;
    f.type = 'bandpass';
    f.frequency.value = 2600 + Math.random() * 900;
    f.Q.value = 1.1;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.04);
    g.gain.linearRampToValueAtTime(0.0001, now + 0.24);
    n.connect(f); f.connect(g); g.connect(dest);
    n.start(now, Math.random()); n.stop(now + 0.25);
  }

  /** Sirena de los parlantes: sube y baja alrededor del tono elegido, de 0 grave a 1 agudo. */
  public playSirena(tono: number, pos?: AudioPos, fuerza = 1, dura = 2.2): void {
    if (!this.ctx || this.muted) return;
    const dest = pos ? this.getSfxDestination(pos) : this.sfxGain;
    if (!dest) return;
    const now = this.ctx.currentTime;
    const base = 170 * Math.pow(6.2, tono);
    const o = this.ctx.createOscillator();
    const lento = this.ctx.createOscillator();
    const cuanto = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = base;
    lento.type = 'sine'; lento.frequency.value = 1.4; cuanto.gain.value = base * 0.12;
    lento.connect(cuanto); cuanto.connect(o.frequency);
    f.type = 'lowpass'; f.frequency.value = base * 3.2; f.Q.value = 2;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.2 * fuerza, now + 0.12);
    g.gain.setValueAtTime(0.2 * fuerza, now + dura - 0.35);
    g.gain.linearRampToValueAtTime(0.0001, now + dura);
    o.connect(f); f.connect(g); g.connect(dest);
    o.start(now); lento.start(now); o.stop(now + dura + 0.05); lento.stop(now + dura + 0.05);
  }

  /** Un maullido con altura clara: 0 grave, 1 medio, 2 agudo, 3 muy agudo. Lo usan la grabadora y las bocinas del laboratorio. */
  public playMaullidoNota(nota: number, larga: boolean, pos?: AudioPos, fuerza = 1): void {
    if (!this.ctx || this.muted) return;
    const dest = pos ? this.getSfxDestination(pos) : this.sfxGain;
    if (!dest) return;
    const f = [185, 294, 466, 740][Math.max(0, Math.min(3, Math.floor(nota)))];
    const now = this.ctx.currentTime;
    const dur = larga ? 1.05 : 0.34;
    const boca = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    boca.type = 'bandpass';
    boca.Q.value = 1.5;
    // "mi-au": la boca se abre y se cierra, la altura casi no cambia
    boca.frequency.setValueAtTime(f * 1.6, now);
    boca.frequency.linearRampToValueAtTime(f * 3.4, now + dur * 0.35);
    boca.frequency.linearRampToValueAtTime(f * 1.5, now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.34 * fuerza, now + 0.05);
    gain.gain.setValueAtTime(0.3 * fuerza, now + dur * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    for (const [tipo, k, v] of [['sawtooth', 1, 0.7], ['triangle', 1.003, 0.8], ['sine', 2, 0.25]] as const) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = tipo;
      g.gain.value = v;
      osc.frequency.setValueAtTime(f * k * 0.94, now);
      osc.frequency.linearRampToValueAtTime(f * k, now + 0.07);
      osc.frequency.setValueAtTime(f * k, now + dur * 0.7);
      osc.frequency.linearRampToValueAtTime(f * k * 0.9, now + dur);
      osc.connect(g);
      g.connect(boca);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    }
    boca.connect(gain);
    gain.connect(dest);
  }

  private tema: { id: Tema; fuente: AudioBufferSourceNode; gain: GainNode } | null = null;
  private temaPedido: Tema | null = null;
  private temaNivel = -1;

  /**
   * Musica de fondo, una por mapa. Se llama en cada cuadro con la que toca; null es silencio.
   * Cada bucle se descarga la primera vez que hace falta y cambia con un cruce suave.
   */
  public ponerMusica(id: Tema | null): void {
    if (!this.ctx || !this.masterFilter) return;
    if (id !== this.temaPedido) {
      this.temaPedido = id;
      if (this.tema && this.tema.id !== id) this.soltarTema();
      if (id) void this.arrancarTema(id);
    }
    if (!this.tema) return;
    const nivel = this.muted || this.silenced ? 0.0001 : Math.max(0.0001, VOLUMEN_TEMA[this.tema.id] * this.musicVolume * (this.voiceDuckActive ? 0.6 : 1));
    if (Math.abs(nivel - this.temaNivel) < 0.002) return;
    this.temaNivel = nivel;
    this.tema.gain.gain.setTargetAtTime(nivel, this.ctx.currentTime, 0.5);
  }

  private soltarTema(): void {
    if (!this.tema || !this.ctx) return;
    const { fuente, gain } = this.tema, t = this.ctx.currentTime;
    this.tema = null;
    this.temaNivel = -1;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0.0001, t, 0.6);
    fuente.onended = () => gain.disconnect();
    fuente.stop(t + 3);
  }

  private async arrancarTema(id: Tema): Promise<void> {
    try {
      const { DATOS } = await TEMAS[id].traer();
      const bytes = Uint8Array.from(atob(DATOS), (c) => c.charCodeAt(0));
      const ctx = this.ctx;
      if (!ctx) return;
      const buffer = await ctx.decodeAudioData(bytes.buffer);
      if (this.temaPedido !== id || this.tema || !this.masterFilter) return;
      const fuente = ctx.createBufferSource(), gain = ctx.createGain();
      fuente.buffer = buffer;
      fuente.loop = true;
      // El archivo trae repetido el primer segundo: asi la vuelta no cae en el silencio que agrega el MP3
      fuente.loopStart = 0.5;
      fuente.loopEnd = 0.5 + TEMAS[id].dura;
      gain.gain.value = 0.0001;
      fuente.connect(gain);
      gain.connect(this.masterFilter);
      fuente.start(0, 0.5);
      this.tema = { id, fuente, gain };
      this.temaNivel = -1;
    } catch (err) {
      console.warn('[No Maúlles] No se pudo cargar la música.', err);
    }
  }

  private vocesMonstruo: AudioBuffer | null = null;
  private vocesMonstruoPedidas = false;

  /** Voz de un monstruo. Devuelve false si todavia no ha cargado, para usar el sonido sintetizado. */
  public playVozMonstruo(voz: VozMonstruo, pos?: AudioPos, { fuerza = 1, tono = 1 } = {}): boolean {
    if (!this.ctx || this.muted) return true;
    if (!this.vocesMonstruo) {
      if (!this.vocesMonstruoPedidas) {
        this.vocesMonstruoPedidas = true;
        void import('./monstruosDatos')
          .then(({ DATOS }) => this.ctx?.decodeAudioData(Uint8Array.from(atob(DATOS), (c) => c.charCodeAt(0)).buffer))
          .then((b) => { this.vocesMonstruo = b ?? null; })
          .catch((err: unknown) => console.warn('[No Maúlles] No se pudieron cargar las voces de los monstruos.', err));
      }
      return false;
    }
    const dest = pos ? this.getSfxDestination(pos, 4) : this.sfxGain;
    if (!dest) return true;
    const [ini, dur] = VOCES_MONSTRUO[voz], f = this.ctx.createBufferSource(), g = this.ctx.createGain();
    f.buffer = this.vocesMonstruo;
    f.playbackRate.value = tono * (0.94 + Math.random() * 0.12);
    g.gain.value = 0.85 * fuerza;
    f.connect(g);
    g.connect(dest);
    f.start(this.ctx.currentTime, ini, dur);
    return true;
  }

  private voces: AudioBuffer | null = null;
  private vocesPedidas = false;

  /** Trae las voces de los gatos. Mientras llegan, o si fallan, suena el maullido sintetizado. */
  private async cargarVoces(): Promise<void> {
    if (this.vocesPedidas || !this.ctx) return;
    this.vocesPedidas = true;
    try {
      const { MP3 } = await import('./maullidosDatos');
      const bytes = Uint8Array.from(atob(MP3), (c) => c.charCodeAt(0));
      if (this.ctx) this.voces = await this.ctx.decodeAudioData(bytes.buffer);
    } catch (err) {
      console.warn('[No Maúlles] No se pudieron cargar las voces de los gatos.', err);
    }
  }

  /**
   * Un gato maulla. radio: se oye por el telefono, sin lugar. raro: es el Imitador, y al final la voz se le dobla.
   */
  public playCatMeow(catId: CatModelId, sonido: SonidoGato, pos?: AudioPos, { radio = false, raro = false, fuerza = 1 } = {}): void {
    if (!this.ctx || this.muted) return;
    if (!this.voces) {
      void this.cargarVoces();
      this.playMaullidoSintetico(catId, sonido === 'dolor' ? 'hurt' : sonido === 'maullido' ? 'relief' : 'warn', pos);
      return;
    }
    const dest = pos ? this.getSfxDestination(pos, 5) : this.sfxGain;
    if (!dest) return;
    const now = this.ctx.currentTime;
    const [ini, dur] = tramoDe(catId, sonido);
    const fuente = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    fuente.buffer = this.voces;
    g.gain.value = 0.6 * fuerza;
    if (raro) {
      fuente.playbackRate.setValueAtTime(1, now);
      fuente.playbackRate.setValueAtTime(1, now + dur * 0.55);
      fuente.playbackRate.linearRampToValueAtTime(0.8, now + dur * 1.05);
    }
    if (radio) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.9;
      fuente.connect(f); f.connect(g);
    } else fuente.connect(g);
    g.connect(dest);
    fuente.start(now, ini, dur);
  }

  private playMaullidoSintetico(catId: CatModelId, mood: 'hurt' | 'warn' | 'relief', pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;
    const base = CAT_MEOW_BASE_HZ[catId] ?? 440;

    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const formant = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc2.type = 'triangle';

    let dur = 0.28;
    if (mood === 'hurt') {
      dur = 0.25;
      osc.frequency.setValueAtTime(base * 1.18, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.45, now + 0.06);
      osc.frequency.exponentialRampToValueAtTime(base * 0.78, now + dur);
      formant.frequency.setValueAtTime(base * 2.8, now);
      formant.frequency.exponentialRampToValueAtTime(base * 1.6, now + dur);
    } else if (mood === 'warn') {
      dur = 0.26;
      osc.frequency.setValueAtTime(base * 0.92, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.32, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(base * 1.05, now + dur);
      formant.frequency.setValueAtTime(base * 2.2, now);
      formant.frequency.linearRampToValueAtTime(base * 3.1, now + 0.14);
    } else {
      // relief
      dur = 0.34;
      osc.frequency.setValueAtTime(base * 1.08, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.16, now + 0.09);
      osc.frequency.exponentialRampToValueAtTime(base * 0.84, now + dur);
      formant.frequency.setValueAtTime(base * 2.4, now);
      formant.frequency.exponentialRampToValueAtTime(base * 1.5, now + dur);
    }

    osc2.frequency.setValueAtTime(osc.frequency.value * 2.0, now);
    osc2.frequency.exponentialRampToValueAtTime(base * 1.5, now + dur);

    formant.type = 'bandpass';
    formant.Q.value = 3.4;

    const peak = mood === 'hurt' ? 0.22 : mood === 'warn' ? 0.17 : 0.15;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(formant);
    osc2.connect(formant);
    formant.connect(gain);
    gain.connect(dest);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + dur + 0.03);
    osc2.stop(now + dur + 0.03);
  }

  /**
   * Distinct spatial alert voice per enemy archetype.
   */
  public playEnemyAlert(archetype: EnemyArchetype, pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;

    if (archetype === 'fast_weak') {
      // Wolf: sharp raspy snarl
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(195, now);
      osc.frequency.exponentialRampToValueAtTime(108, now + 0.36);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(520, now);
      filter.Q.value = 2.0;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.32, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.42);

      if (this.noiseBuffer) {
        const rasp = this.ctx.createBufferSource();
        rasp.buffer = this.noiseBuffer;
        const rf = this.ctx.createBiquadFilter();
        rf.type = 'bandpass';
        rf.frequency.setValueAtTime(980, now);
        rf.Q.value = 2.5;
        const rg = this.ctx.createGain();
        rg.gain.setValueAtTime(0.001, now);
        rg.gain.linearRampToValueAtTime(0.18, now + 0.04);
        rg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        rasp.connect(rf);
        rf.connect(rg);
        rg.connect(dest);
        rasp.start(now, Math.random() * 0.8, 0.36);
      }
      return;
    }

    if (archetype === 'phantom') {
      // Phantom: high eerie airy sibilant shriek/whisper
      this.playPhantomWhisper(pos ?? { x: 0, y: 1, z: 0 }, 1.0);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.45);
      osc.frequency.exponentialRampToValueAtTime(510, now + 0.9);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.95);
      return;
    }

    // Demon (slow_heavy / boss): deep slow resonant sub-growl
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(76, now);
    osc1.frequency.linearRampToValueAtTime(44, now + 0.92);

    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(79.5, now);
    osc2.frequency.linearRampToValueAtTime(46.2, now + 0.92);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(250, now);
    filter.frequency.exponentialRampToValueAtTime(115, now + 0.92);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.38, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.96);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 1.0);
    osc2.stop(now + 1.0);
  }

  /**
   * Spatialized locomotion foley per enemy:
   * - Demon: deep heavy thudding footsteps
   * - Wolf: scratching claws + raspy rhythmic panting
   */
  public playEnemyStep(archetype: EnemyArchetype, pos: AudioPos, chasing = false): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;

    if (archetype === 'slow_heavy' || archetype === 'boss_portal') {
      const thud = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(60, now);
      thud.frequency.exponentialRampToValueAtTime(24, now + 0.22);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(chasing ? 0.42 : 0.26, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      thud.connect(gain);
      gain.connect(dest);
      thud.start(now);
      thud.stop(now + 0.26);
      return;
    }

    if (archetype === 'fast_weak') {
      // Quick scratching claw click
      const claw = this.ctx.createBufferSource();
      claw.buffer = this.noiseBuffer;
      const cf = this.ctx.createBiquadFilter();
      cf.type = 'highpass';
      cf.frequency.setValueAtTime(1650, now);
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.001, now);
      cg.gain.linearRampToValueAtTime(chasing ? 0.16 : 0.09, now + 0.008);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      claw.connect(cf);
      cf.connect(cg);
      cg.connect(dest);
      claw.start(now, Math.random() * 1.2, 0.07);

      // Raspy wolf panting
      const pant = this.ctx.createBufferSource();
      pant.buffer = this.noiseBuffer;
      const pf = this.ctx.createBiquadFilter();
      pf.type = 'bandpass';
      pf.frequency.setValueAtTime(chasing ? 1020 : 760, now + 0.02);
      pf.frequency.exponentialRampToValueAtTime(480, now + 0.17);
      pf.Q.value = 2.8;
      const pg = this.ctx.createGain();
      pg.gain.setValueAtTime(0.0001, now + 0.02);
      pg.gain.linearRampToValueAtTime(chasing ? 0.14 : 0.07, now + 0.06);
      pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
      pant.connect(pf);
      pf.connect(pg);
      pg.connect(dest);
      pant.start(now + 0.02, Math.random() * 1.2, 0.2);
    }
  }

  /**
   * Eerie high airy sibilant whisper emitted by the Phantom from afar before being seen.
   */
  public playPhantomWhisper(pos: AudioPos, proximity = 0.7): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;
    const dur = 0.85;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const f1 = this.ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(1850, now);
    f1.frequency.linearRampToValueAtTime(2650, now + dur * 0.55);
    f1.frequency.linearRampToValueAtTime(1600, now + dur);
    f1.Q.value = 5.5;

    const gain = this.ctx.createGain();
    const peak = 0.06 + THREE.MathUtils.clamp(proximity, 0, 1) * 0.14;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.22);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(f1);
    f1.connect(gain);
    gain.connect(dest);
    src.start(now, Math.random() * 0.9, dur + 0.04);
  }

  /**
   * Rolling distant thunder triggered after red horizon lightning.
   */
  public playDistantThunder(pos?: AudioPos): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;
    const dur = 2.1;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(165, now);
    filter.frequency.exponentialRampToValueAtTime(52, now + dur);
    filter.Q.value = 1.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.18);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.65);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(now, 0, dur);
  }

  /**
   * Ominous descending dark-synth chord & sub impact on defeat (gameover).
   */
  public playGameOver(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [146.83, 155.56, 110.0, 55.0];

    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const start = now + idx * 0.12;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = idx === 3 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, start + 1.35);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(520, start);
      filter.frequency.exponentialRampToValueAtTime(95, start + 1.35);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(idx === 3 ? 0.28 : 0.16, start + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.45);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 1.5);
    });
  }

  /**
   * Resonant shimmering dimensional swell when crossing the return portal.
   */
  public playPortalVictory(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const chord = [293.66, 440.0, 587.33, 739.99, 880.0];

    chord.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const start = now + idx * 0.09;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq * 0.96, start);
      osc.frequency.exponentialRampToValueAtTime(freq, start + 0.35);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, start);
      filter.frequency.exponentialRampToValueAtTime(3400, start + 0.85);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.15, start + 0.24);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.85);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 1.9);
    });
  }

  public playFlashlightClick(on: boolean, pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(on ? 1200 : 720, now);
    osc.frequency.exponentialRampToValueAtTime(on ? 420 : 280, now + 0.035);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(dest);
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

  /** Dry electrical relay snap played right when the cover lights drop to blackout. */
  public playPowerCutClick(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.018);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.026);

    if (this.noiseBuffer) {
      const snap = this.ctx.createBufferSource();
      snap.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1850, now);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.12, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
      snap.connect(hp);
      hp.connect(ng);
      ng.connect(this.sfxGain);
      snap.start(now, Math.random() * 1.1, 0.022);
    }
  }

  /** Soft deep sub-bass thump played when the light returns and reveals the demon reflection. */
  public playDemonRevealThump(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(84, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.58);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(140, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.032);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.72);
  }

  public playWaterSplash(heavy = false): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const duration = heavy ? 1.15 : 0.4;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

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
    noise.start(now, 0, duration);
  }

  public playMonsterStun(pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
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
    gain.connect(dest);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.6);
    osc2.stop(now + 0.6);
  }

  public playMonsterGrowl(pos?: AudioPos): void {
    if (this.playVozMonstruo('demonioRuge', pos, { tono: 0.85 })) return;
    this.playEnemyAlert('slow_heavy', pos);
  }

  public playDistantGrowl(pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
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
    gain.connect(dest);

    osc.start(now);
    osc.stop(now + 1.25);
  }

  public playSelectTick(pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(610, now + 0.055);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playDoorSound(closing: boolean, isFurniture = false, pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;

    // 1. Wooden hinge creak (bandpass-filtered sawtooth with organic pitch glide)
    const creakDur = isFurniture ? 0.22 : 0.34;
    const creakStart = closing ? now + 0.01 : now + 0.04;
    const creakOsc = this.ctx.createOscillator();
    const creakFilter = this.ctx.createBiquadFilter();
    const creakGain = this.ctx.createGain();

    creakOsc.type = 'sawtooth';
    const baseStart = isFurniture ? (closing ? 310 : 255) : (closing ? 195 : 145);
    const baseMid = isFurniture ? (closing ? 240 : 340) : (closing ? 148 : 225);
    const baseEnd = isFurniture ? (closing ? 215 : 290) : (closing ? 126 : 182);
    creakOsc.frequency.setValueAtTime(baseStart, creakStart);
    creakOsc.frequency.exponentialRampToValueAtTime(baseMid, creakStart + creakDur * 0.55);
    creakOsc.frequency.exponentialRampToValueAtTime(baseEnd, creakStart + creakDur);

    creakFilter.type = 'bandpass';
    creakFilter.frequency.setValueAtTime(isFurniture ? 820 : 540, creakStart);
    creakFilter.Q.value = isFurniture ? 4.2 : 5.0;

    creakGain.gain.setValueAtTime(0.001, creakStart);
    creakGain.gain.linearRampToValueAtTime(isFurniture ? 0.085 : 0.11, creakStart + creakDur * 0.28);
    creakGain.gain.linearRampToValueAtTime(isFurniture ? 0.055 : 0.075, creakStart + creakDur * 0.7);
    creakGain.gain.exponentialRampToValueAtTime(0.001, creakStart + creakDur);

    creakOsc.connect(creakFilter);
    creakFilter.connect(creakGain);
    creakGain.connect(dest);
    creakOsc.start(creakStart);
    creakOsc.stop(creakStart + creakDur + 0.02);

    // 2. Latch click (opening: right away; closing: at the end with wooden thud)
    const latchTime = closing ? now + creakDur * 0.88 : now;
    const latchOsc = this.ctx.createOscillator();
    const latchGain = this.ctx.createGain();
    latchOsc.type = 'triangle';
    latchOsc.frequency.setValueAtTime(isFurniture ? 920 : 680, latchTime);
    latchOsc.frequency.exponentialRampToValueAtTime(isFurniture ? 260 : 175, latchTime + 0.045);
    latchGain.gain.setValueAtTime(isFurniture ? 0.11 : 0.14, latchTime);
    latchGain.gain.exponentialRampToValueAtTime(0.001, latchTime + 0.055);
    latchOsc.connect(latchGain);
    latchGain.connect(dest);
    latchOsc.start(latchTime);
    latchOsc.stop(latchTime + 0.06);

    // 3. Wooden frame thud on close (or subtle wood knock on open)
    const thudTime = closing ? now + creakDur * 0.9 : now + 0.02;
    const thudOsc = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thudOsc.type = 'sine';
    const thudPeak = closing ? (isFurniture ? 0.16 : 0.28) : (isFurniture ? 0.05 : 0.08);
    thudOsc.frequency.setValueAtTime(isFurniture ? 165 : 112, thudTime);
    thudOsc.frequency.exponentialRampToValueAtTime(isFurniture ? 62 : 40, thudTime + (closing ? 0.12 : 0.07));
    thudGain.gain.setValueAtTime(thudPeak, thudTime);
    thudGain.gain.exponentialRampToValueAtTime(0.001, thudTime + (closing ? 0.14 : 0.08));
    thudOsc.connect(thudGain);
    thudGain.connect(dest);
    thudOsc.start(thudTime);
    thudOsc.stop(thudTime + 0.16);

    // 4. Short filtered wood-noise transient for tactile realism
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.setValueAtTime(isFurniture ? 1100 : 620, thudTime);
      nFilter.Q.value = 1.8;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(closing ? (isFurniture ? 0.12 : 0.18) : 0.06, thudTime);
      nGain.gain.exponentialRampToValueAtTime(0.001, thudTime + (closing ? 0.095 : 0.05));
      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(dest);
      noise.start(thudTime, Math.random() * 0.5, 0.11);
    }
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

  /** Gentle music-box chime emitted periodically by closed map boxes (audible < 18 m). */
  public playMusicBoxNote(pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    if (pos) {
      const dist = Math.hypot(
        pos.x - this._camPos.x,
        pos.y - this._camPos.y,
        pos.z - this._camPos.z,
      );
      if (dist >= 18) return;
    }
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;
    const notes = [880, 1046.5, 1174.66, 987.77, 1318.51];
    const baseFreq = notes[Math.floor(Math.random() * notes.length)];
    const osc = this.ctx.createOscillator();
    const over = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const overGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    over.type = 'triangle';
    over.frequency.setValueAtTime(baseFreq * 2, now);

    // Extra distance fade strictly capped at 18 m
    let distGain = 1.0;
    if (pos) {
      const dist = Math.hypot(
        pos.x - this._camPos.x,
        pos.y - this._camPos.y,
        pos.z - this._camPos.z,
      );
      distGain = Math.max(0, Math.min(1, 1 - dist / 18));
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.095 * distGain, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.15);

    overGain.gain.setValueAtTime(0.0001, now);
    overGain.gain.linearRampToValueAtTime(0.028 * distGain, now + 0.008);
    overGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.45);

    osc.connect(gain);
    over.connect(overGain);
    overGain.connect(gain);
    gain.connect(dest);

    osc.start(now);
    over.start(now);
    osc.stop(now + 1.2);
    over.stop(now + 0.5);
  }

  /** Four distinct metallic-bell chimes for the melody lock (0 = grave, 3 = aguda). */
  public playMapChime(noteIndex: number, pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    const dest = pos ? this.getSfxDestination(pos) : this.sfxGain;
    if (!dest) return;
    const freqs = [293.66, 392.0, 493.88, 659.25];
    const freq = freqs[Math.max(0, Math.min(3, Math.floor(noteIndex)))];
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const bell = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const bellGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    bell.type = 'triangle';
    bell.frequency.setValueAtTime(freq * 2.01, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.62);

    bellGain.gain.setValueAtTime(0.001, now);
    bellGain.gain.linearRampToValueAtTime(0.07, now + 0.008);
    bellGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);

    osc.connect(gain);
    bell.connect(bellGain);
    bellGain.connect(gain);
    gain.connect(dest);

    osc.start(now);
    bell.start(now);
    osc.stop(now + 0.65);
    bell.stop(now + 0.32);
  }

  /** Sharp metallic clang when a map box attempt fails. */
  public playMapBoxError(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = [178, 251, 319];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = idx === 0 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.68, now + 0.28);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(920, now);
      filter.Q.value = 3.0;
      gain.gain.setValueAtTime(0.14 / (idx + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.35);
    });
  }

  /** Wooden latch opening + paper rustle for map boxes & stash. */
  public playMapBoxOpen(pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    const dest = pos ? this.getSfxDestination(pos) : this.sfxGain;
    if (!dest) return;
    const now = this.ctx.currentTime;

    // Warm wood creak
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(170, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.24);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.Q.value = 3.8;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.38);

    // Paper rustle shimmer
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'highpass';
      nFilter.frequency.setValueAtTime(1900, now + 0.14);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now + 0.14);
      nGain.gain.linearRampToValueAtTime(0.085, now + 0.24);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(dest);
      noise.start(now + 0.14, Math.random() * 0.4, 0.45);
    }

    // Soft discovery chime
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      if (!this.ctx || !dest) return;
      const t = now + 0.18 + idx * 0.07;
      const chime = this.ctx.createOscillator();
      const cGain = this.ctx.createGain();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(freq, t);
      cGain.gain.setValueAtTime(0.09, t);
      cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      chime.connect(cGain);
      cGain.connect(dest);
      chime.start(t);
      chime.stop(t + 0.45);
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
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const phases = [
      { offset: 0, duration: 0.24, freqStart: 920, freqEnd: 620, peak: 0.14 * intensity },
      { offset: 0.28, duration: 0.28, freqStart: 540, freqEnd: 310, peak: 0.18 * intensity },
    ];
    for (const p of phases) {
      const start = now + p.offset;
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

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
      noise.start(start, Math.random() * 0.8, p.duration + 0.02);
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

  public playPolePowerDown(pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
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
    clackGain.connect(dest);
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
    humGain.connect(dest);
    hum.start(now + 0.02);
    hum.stop(now + 0.4);
  }

  public playItemPickup(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const start = now + idx * 0.045;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  }

  public playRadioPowerUp(pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;

    // Lever mechanical clunk
    const clunk = this.ctx.createOscillator();
    const clunkGain = this.ctx.createGain();
    clunk.type = 'square';
    clunk.frequency.setValueAtTime(220, now);
    clunk.frequency.exponentialRampToValueAtTime(75, now + 0.08);
    clunkGain.gain.setValueAtTime(0.24, now);
    clunkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    clunk.connect(clunkGain);
    clunkGain.connect(dest);
    clunk.start(now);
    clunk.stop(now + 0.11);

    // Rising radio carrier sweep + lock tones
    const hum = this.ctx.createOscillator();
    const humGain = this.ctx.createGain();
    hum.type = 'sawtooth';
    hum.frequency.setValueAtTime(95, now + 0.08);
    hum.frequency.exponentialRampToValueAtTime(440, now + 0.72);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(620, now + 0.08);
    filter.Q.value = 3.2;
    humGain.gain.setValueAtTime(0.001, now + 0.08);
    humGain.gain.linearRampToValueAtTime(0.16, now + 0.25);
    humGain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    hum.connect(filter);
    filter.connect(humGain);
    humGain.connect(dest);
    hum.start(now + 0.08);
    hum.stop(now + 0.9);

    [880, 1174.66].forEach((freq, i) => {
      if (!this.ctx) return;
      const t = now + 0.52 + i * 0.12;
      const beep = this.ctx.createOscillator();
      const bg = this.ctx.createGain();
      beep.type = 'sine';
      beep.frequency.setValueAtTime(freq, t);
      bg.gain.setValueAtTime(0.001, t);
      bg.gain.linearRampToValueAtTime(0.16, t + 0.015);
      bg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      beep.connect(bg);
      bg.connect(dest);
      beep.start(t);
      beep.stop(t + 0.2);
    });
  }

  public playValveTurn(pos?: AudioPos): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;

    const squeak = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    squeak.type = 'sawtooth';
    squeak.frequency.setValueAtTime(340, now);
    squeak.frequency.linearRampToValueAtTime(480, now + 0.18);
    squeak.frequency.linearRampToValueAtTime(290, now + 0.34);
    const sf = this.ctx.createBiquadFilter();
    sf.type = 'bandpass';
    sf.frequency.setValueAtTime(920, now);
    sf.Q.value = 4.5;
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(0.13, now + 0.06);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    squeak.connect(sf);
    sf.connect(sg);
    sg.connect(dest);
    squeak.start(now);
    squeak.stop(now + 0.38);
  }

  public playValveErrorSlam(pos?: AudioPos): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;

    // Harsh metallic clang + recoil rattle
    const freqs = [195, 277, 412, 620];
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.65, now + 0.45);
      g.gain.setValueAtTime(0.14 / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 0.5);
    });

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const nf = this.ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.setValueAtTime(1100, now);
    nf.Q.value = 1.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.26, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    noise.connect(nf);
    nf.connect(ng);
    ng.connect(dest);
    noise.start(now, 0, 0.28);
  }

  public playClockTick(pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.03);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  /** Ruido corto para orientar a un grupo trabado. Suena tres veces. */
  public playPista(tipo: SonidoPista, pos: AudioPos): void {
    const una = (): void => {
      if (!this.ctx || this.muted) return;
      switch (tipo) {
        case 'reloj': this.playClockTick(pos); return;
        case 'cristal': this.playCrystalRotate(pos); return;
        case 'cajon': this.playDoorSound(true, true, pos); return;
        case 'maullido': this.playMaullidoNota(0, true, pos, 0.8); return;
        case 'respiro': this.playPhantomWhisper(pos, 0.7); return;
      }
      const dest = this.getSfxDestination(pos);
      if (!dest) return;
      // [onda, tono inicial, tono final, segundos, volumen, golpes, separacion]
      const F: Record<string, [OscillatorType, number, number, number, number, number, number]> = {
        metal: ['triangle', 2100, 1900, 0.5, 0.16, 2, 0.13], gota: ['sine', 900, 1700, 0.09, 0.26, 2, 0.42], latido: ['sine', 74, 42, 0.2, 0.6, 2, 0.26],
        chispa: ['sawtooth', 2600, 700, 0.05, 0.1, 6, 0.07], turbina: ['sawtooth', 58, 88, 1.1, 0.16, 1, 0], burbuja: ['sine', 260, 620, 0.08, 0.24, 5, 0.12],
      };
      const [onda, a, b, seg, vol, golpes, cada] = F[tipo] ?? F.metal, t0 = this.ctx.currentTime;
      for (let i = 0; i < golpes; i++) {
        const t = t0 + i * cada, o = this.ctx.createOscillator(), g = this.ctx.createGain(), k = tipo === 'burbuja' || tipo === 'chispa' ? 0.75 + Math.random() * 0.6 : 1;
        o.type = onda; o.frequency.setValueAtTime(a * k, t); o.frequency.exponentialRampToValueAtTime(b * k, t + seg);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, seg * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, t + seg);
        o.connect(g); g.connect(dest); o.start(t); o.stop(t + seg + 0.02);
      }
    };
    una();
    window.setTimeout(una, 1700);
    window.setTimeout(una, 3400);
  }

  public playClockChimes(pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;
    const bells = [329.63, 293.66, 246.94, 196.0];
    bells.forEach((freq, i) => {
      if (!this.ctx) return;
      const t = now + i * 0.34;
      const osc = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2.01, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.2, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 1.25);
      osc.connect(gain);
      overtone.connect(gain);
      gain.connect(dest);
      osc.start(t);
      overtone.start(t);
      osc.stop(t + 1.3);
      overtone.stop(t + 1.3);
    });
  }

  public playCrystalRotate(pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046.5, now);
    osc.frequency.exponentialRampToValueAtTime(1318.5, now + 0.22);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.15, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playMineSolved(pos?: AudioPos): void {
    if (!this.ctx || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      if (!this.ctx) return;
      const t = now + i * 0.08;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 1.35);
    });
  }

  public playHeartBurnBurst(pos?: AudioPos): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;

    // Sizzling ember pop
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const nf = this.ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.setValueAtTime(1900, now);
    nf.frequency.exponentialRampToValueAtTime(320, now + 0.85);
    nf.Q.value = 1.4;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(0.32, now + 0.04);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    noise.connect(nf);
    nf.connect(ng);
    ng.connect(dest);
    noise.start(now, 0, 0.95);

    // Organic deep pop + resonant release
    const sub = this.ctx.createOscillator();
    const sg = this.ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(150, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.55);
    sg.gain.setValueAtTime(0.28, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    sub.connect(sg);
    sg.connect(dest);
    sub.start(now);
    sub.stop(now + 0.62);
  }

  public playBarrierLower(pos?: AudioPos): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;
    const dur = 2.6;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(180, now);
    filter.frequency.exponentialRampToValueAtTime(62, now + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.34, now + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    noise.start(now, 0, dur);
  }

  public playCellDrip(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    osc.type = 'sine';
    const baseFreq = 920 + Math.random() * 260;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.55, now + 0.055);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.85, now + 0.14);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.Q.setValueAtTime(2.6, now);

    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.19);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.21);

    // Subtle concrete cell echo
    const echo = this.ctx.createOscillator();
    const echoGain = this.ctx.createGain();
    echo.type = 'sine';
    echo.frequency.setValueAtTime(baseFreq * 1.25, now + 0.16);
    echo.frequency.exponentialRampToValueAtTime(baseFreq * 0.9, now + 0.34);
    echoGain.gain.setValueAtTime(0.0005, now + 0.16);
    echoGain.gain.linearRampToValueAtTime(0.045, now + 0.175);
    echoGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.36);
    echo.connect(echoGain);
    echoGain.connect(this.sfxGain);
    echo.start(now + 0.16);
    echo.stop(now + 0.38);
  }

  public playCellBreath(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Slow, tense inhale + exhale in a quiet dark cell
    const phases = [
      { start: 0, dur: 0.58, freqStart: 420, freqEnd: 620, peak: 0.085 },
      { start: 0.72, dur: 0.75, freqStart: 560, freqEnd: 310, peak: 0.095 },
    ];
    for (const ph of phases) {
      const t0 = now + ph.start;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(ph.freqStart, t0);
      bp.frequency.linearRampToValueAtTime(ph.freqEnd, t0 + ph.dur);
      bp.Q.setValueAtTime(3.2, t0);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, t0);
      g.gain.linearRampToValueAtTime(ph.peak, t0 + ph.dur * 0.35);
      g.gain.exponentialRampToValueAtTime(0.0005, t0 + ph.dur);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      src.start(t0, Math.random() * 0.5, ph.dur + 0.03);
    }
  }

  public playCrtBootStatic(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Heavy CRT degauss thump
    const thump = this.ctx.createOscillator();
    const thumpGain = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(115, now);
    thump.frequency.exponentialRampToValueAtTime(36, now + 0.32);
    thumpGain.gain.setValueAtTime(0.001, now);
    thumpGain.gain.linearRampToValueAtTime(0.28, now + 0.018);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    thump.connect(thumpGain);
    thumpGain.connect(this.sfxGain);
    thump.start(now);
    thump.stop(now + 0.4);

    // High-voltage flyback tube whine settling down
    const whine = this.ctx.createOscillator();
    const whineGain = this.ctx.createGain();
    whine.type = 'sine';
    whine.frequency.setValueAtTime(4800, now + 0.03);
    whine.frequency.exponentialRampToValueAtTime(3100, now + 1.1);
    whineGain.gain.setValueAtTime(0.0005, now + 0.03);
    whineGain.gain.linearRampToValueAtTime(0.032, now + 0.14);
    whineGain.gain.exponentialRampToValueAtTime(0.0005, now + 1.2);
    whine.connect(whineGain);
    whineGain.connect(this.sfxGain);
    whine.start(now + 0.03);
    whine.stop(now + 1.25);

    // Filtered green-phosphor static burst
    const staticSrc = this.ctx.createBufferSource();
    staticSrc.buffer = this.noiseBuffer;
    const sf = this.ctx.createBiquadFilter();
    sf.type = 'bandpass';
    sf.frequency.setValueAtTime(1850, now);
    sf.Q.setValueAtTime(1.1, now);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(0.18, now + 0.04);
    sg.gain.exponentialRampToValueAtTime(0.025, now + 0.65);
    sg.gain.exponentialRampToValueAtTime(0.0008, now + 1.45);
    staticSrc.connect(sf);
    sf.connect(sg);
    sg.connect(this.sfxGain);
    staticSrc.start(now, 0, 1.5);
  }

  private scheduleRadioStep(time: number, step: number, distorted: boolean): void {
    if (!this.ctx || !this.musicGain) return;
    const idx = step % this.radioLeadNotes.length;
    const leadFreq = this.radioLeadNotes[idx];
    const bassFreq = this.radioBassNotes[idx];

    // Small portable 1984 radio bandpass speaker coloration
    const speaker = this.ctx.createBiquadFilter();
    speaker.type = 'bandpass';
    speaker.frequency.setValueAtTime(distorted ? 960 : 1450, time);
    speaker.Q.setValueAtTime(distorted ? 1.8 : 0.8, time);
    speaker.connect(this.musicGain);

    const sag = distorted
      ? Math.max(0.56, 0.88 - this.radioDistortElapsed * 0.065) *
        (1 + Math.sin(step * 1.9) * 0.07)
      : 1.0;

    // Occasional dropouts & static crackle when distorted
    if (distorted && step % 5 === 2) {
      if (this.noiseBuffer) {
        const nSrc = this.ctx.createBufferSource();
        nSrc.buffer = this.noiseBuffer;
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.08, time);
        nGain.gain.exponentialRampToValueAtTime(0.0008, time + 0.14);
        nSrc.connect(nGain);
        nGain.connect(speaker);
        nSrc.start(time, (step * 0.17) % 1.4, 0.15);
      }
      return;
    }

    if (leadFreq > 0) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = distorted ? 'sawtooth' : 'triangle';
      const baseF = leadFreq * sag;
      osc.frequency.setValueAtTime(baseF, time);
      if (distorted) {
        osc.frequency.linearRampToValueAtTime(baseF * 0.86, time + 0.24);
      }
      const peak = distorted ? 0.11 : 0.15;
      gain.gain.setValueAtTime(0.0005, time);
      gain.gain.linearRampToValueAtTime(peak, time + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0005, time + (distorted ? 0.26 : 0.19));
      osc.connect(gain);
      gain.connect(speaker);
      osc.start(time);
      osc.stop(time + 0.28);
    }

    if (step % 2 === 0 && bassFreq > 0) {
      const bOsc = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bOsc.type = 'sawtooth';
      bOsc.frequency.setValueAtTime(bassFreq * sag, time);
      bGain.gain.setValueAtTime(0.0005, time);
      bGain.gain.linearRampToValueAtTime(distorted ? 0.08 : 0.11, time + 0.012);
      bGain.gain.exponentialRampToValueAtTime(0.0005, time + 0.2);
      bOsc.connect(bGain);
      bGain.connect(speaker);
      bOsc.start(time);
      bOsc.stop(time + 0.22);
    }
  }

  /**
   * Heavy hollow wooden bangs at the ruined house front door during the key-pickup blackout.
   */
  public playFrontDoorKnock(pos?: AudioPos): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;
    const offsets = [0, 0.24, 0.5];
    offsets.forEach((off, idx) => {
      if (!this.ctx || !this.noiseBuffer) return;
      const t = now + off;
      const intensity = idx === 2 ? 1.15 : 0.9;

      // Low hollow wood thump
      const osc = this.ctx.createOscillator();
      const oGain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(118 - idx * 7, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.16);
      oGain.gain.setValueAtTime(0.001, t);
      oGain.gain.linearRampToValueAtTime(0.32 * intensity, t + 0.008);
      oGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.2);
      osc.connect(oGain);
      oGain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.22);

      // Sharp wood slap transient
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(420, t);
      filt.Q.value = 1.9;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.001, t);
      nGain.gain.linearRampToValueAtTime(0.26 * intensity, t + 0.006);
      nGain.gain.exponentialRampToValueAtTime(0.0008, t + 0.12);
      noise.connect(filt);
      filt.connect(nGain);
      nGain.connect(dest);
      noise.start(t, (idx * 0.37) % 1.2, 0.14);
    });
  }

  /**
   * Slow wooden floorboard creak inside the darkened house.
   */
  public playFloorCreak(pos?: AudioPos): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;
    const dur = 0.62;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    const base = 165 + Math.random() * 55;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.linearRampToValueAtTime(base * 0.72, now + dur * 0.45);
    osc.frequency.linearRampToValueAtTime(base * 0.88, now + dur * 0.72);
    osc.frequency.exponentialRampToValueAtTime(base * 0.56, now + dur);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620, now);
    bp.frequency.linearRampToValueAtTime(340, now + dur);
    bp.Q.value = 4.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0005, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.12);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.36);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + dur);

    osc.connect(bp);
    bp.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  private startPrologueBeds(): void {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain) return;

    // 1. Spatial living-room TV static bed (audible near house, silenced on power cut)
    this.prologueTvSource = this.ctx.createBufferSource();
    this.prologueTvSource.buffer = this.noiseBuffer;
    this.prologueTvSource.loop = true;

    const tvBp = this.ctx.createBiquadFilter();
    tvBp.type = 'bandpass';
    tvBp.frequency.value = 2750;
    tvBp.Q.value = 1.15;

    this.prologueTvGain = this.ctx.createGain();
    this.prologueTvGain.gain.value = 0.0001;

    this.prologueTvPanner = this.ctx.createPanner();
    this.prologueTvPanner.panningModel = 'HRTF';
    this.prologueTvPanner.distanceModel = 'inverse';
    this.prologueTvPanner.refDistance = 2.4;
    this.prologueTvPanner.maxDistance = 18;
    this.prologueTvPanner.rolloffFactor = 1.35;

    this.prologueTvSource.connect(tvBp);
    tvBp.connect(this.prologueTvGain);
    this.prologueTvGain.connect(this.prologueTvPanner);
    this.prologueTvPanner.connect(this.sfxGain);
    this.prologueTvSource.start();

    // 2. Deep low-frequency pipe draining rumble bed
    this.prologueDrainSource = this.ctx.createBufferSource();
    this.prologueDrainSource.buffer = this.noiseBuffer;
    this.prologueDrainSource.loop = true;

    const drainNoiseLp = this.ctx.createBiquadFilter();
    drainNoiseLp.type = 'lowpass';
    drainNoiseLp.frequency.value = 145;
    drainNoiseLp.Q.value = 2.8;

    this.prologueDrainOsc = this.ctx.createOscillator();
    this.prologueDrainOsc.type = 'sawtooth';
    this.prologueDrainOsc.frequency.value = 48;

    const drainOscLp = this.ctx.createBiquadFilter();
    drainOscLp.type = 'lowpass';
    drainOscLp.frequency.value = 105;

    const drainOscMix = this.ctx.createGain();
    drainOscMix.gain.value = 0.32;

    this.prologueDrainGain = this.ctx.createGain();
    this.prologueDrainGain.gain.value = 0.0001;

    this.prologueDrainSource.connect(drainNoiseLp);
    drainNoiseLp.connect(this.prologueDrainGain);
    this.prologueDrainOsc.connect(drainOscLp);
    drainOscLp.connect(drainOscMix);
    drainOscMix.connect(this.prologueDrainGain);
    this.prologueDrainGain.connect(this.sfxGain);
    this.prologueDrainSource.start();
    this.prologueDrainOsc.start();

    // 3. Spatial deep portal hum emanating from PORTAL_FONDO
    this.prologuePortalOsc1 = this.ctx.createOscillator();
    this.prologuePortalOsc1.type = 'sine';
    this.prologuePortalOsc1.frequency.value = 56;

    this.prologuePortalOsc2 = this.ctx.createOscillator();
    this.prologuePortalOsc2.type = 'triangle';
    this.prologuePortalOsc2.frequency.value = 84.5;

    const portalLp = this.ctx.createBiquadFilter();
    portalLp.type = 'lowpass';
    portalLp.frequency.value = 195;
    portalLp.Q.value = 2.2;

    this.prologuePortalGain = this.ctx.createGain();
    this.prologuePortalGain.gain.value = 0.0001;

    this.prologuePortalPanner = this.ctx.createPanner();
    this.prologuePortalPanner.panningModel = 'HRTF';
    this.prologuePortalPanner.distanceModel = 'inverse';
    this.prologuePortalPanner.refDistance = 2.2;
    this.prologuePortalPanner.maxDistance = 22;
    this.prologuePortalPanner.rolloffFactor = 1.25;

    this.prologuePortalOsc1.connect(portalLp);
    this.prologuePortalOsc2.connect(portalLp);
    portalLp.connect(this.prologuePortalGain);
    this.prologuePortalGain.connect(this.prologuePortalPanner);
    this.prologuePortalPanner.connect(this.sfxGain);
    this.prologuePortalOsc1.start();
    this.prologuePortalOsc2.start();
  }

  /**
   * Sharp electrical breaker cut thump + brief power-down drop for the prologue kitchen panel.
   */
  public playProloguePowerCut(pos?: AudioPos): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;

    // Heavy mechanical breaker clunk
    const thump = this.ctx.createOscillator();
    const tGain = this.ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(140, now);
    thump.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    tGain.gain.setValueAtTime(0.001, now);
    tGain.gain.linearRampToValueAtTime(0.36, now + 0.006);
    tGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.24);
    thump.connect(tGain);
    tGain.connect(dest);
    thump.start(now);
    thump.stop(now + 0.26);

    // Sharp metallic snap burst
    const snap = this.ctx.createBufferSource();
    snap.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600, now);
    bp.Q.value = 1.6;
    const sGain = this.ctx.createGain();
    sGain.gain.setValueAtTime(0.28, now);
    sGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);
    snap.connect(bp);
    bp.connect(sGain);
    sGain.connect(dest);
    snap.start(now, 0.1, 0.09);

    // Brief electrical hum dying out
    const sag = this.ctx.createOscillator();
    const sagGain = this.ctx.createGain();
    sag.type = 'sawtooth';
    sag.frequency.setValueAtTime(120, now + 0.04);
    sag.frequency.exponentialRampToValueAtTime(36, now + 0.65);
    const sagLp = this.ctx.createBiquadFilter();
    sagLp.type = 'lowpass';
    sagLp.frequency.setValueAtTime(380, now + 0.04);
    sagLp.frequency.exponentialRampToValueAtTime(90, now + 0.65);
    sagGain.gain.setValueAtTime(0.14, now + 0.04);
    sagGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.68);
    sag.connect(sagLp);
    sagLp.connect(sagGain);
    sagGain.connect(dest);
    sag.start(now + 0.04);
    sag.stop(now + 0.7);
  }

  /**
   * Metallic pump-shed door unlock & swing creak.
   */
  public playPrologueDoorOpen(pos?: AudioPos): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;

    // Metallic latch click
    const click = this.ctx.createOscillator();
    const cGain = this.ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(760, now);
    click.frequency.exponentialRampToValueAtTime(280, now + 0.06);
    cGain.gain.setValueAtTime(0.14, now);
    cGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);
    click.connect(cGain);
    cGain.connect(dest);
    click.start(now);
    click.stop(now + 0.09);

    // Heavy hinge creak
    const creak = this.ctx.createOscillator();
    creak.type = 'sawtooth';
    creak.frequency.setValueAtTime(210, now + 0.07);
    creak.frequency.linearRampToValueAtTime(155, now + 0.52);
    creak.frequency.linearRampToValueAtTime(182, now + 0.72);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(540, now + 0.07);
    bp.Q.value = 3.8;
    const kGain = this.ctx.createGain();
    kGain.gain.setValueAtTime(0.0008, now + 0.07);
    kGain.gain.linearRampToValueAtTime(0.12, now + 0.16);
    kGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.76);
    creak.connect(bp);
    bp.connect(kGain);
    kGain.connect(dest);
    creak.start(now + 0.07);
    creak.stop(now + 0.78);
  }

  /**
   * Heavy valve wheel stop clunk + brief pipe pressure release.
   */
  public playPrologueValveComplete(pos?: AudioPos): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const dest = this.getSfxDestination(pos);
    if (!dest) return;
    const now = this.ctx.currentTime;

    const clunk = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(195, now);
    clunk.frequency.exponentialRampToValueAtTime(62, now + 0.16);
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.2);
    clunk.connect(g);
    g.connect(dest);
    clunk.start(now);
    clunk.stop(now + 0.22);

    const hiss = this.ctx.createBufferSource();
    hiss.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100, now + 0.05);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.42);
    bp.Q.value = 1.5;
    const hGain = this.ctx.createGain();
    hGain.gain.setValueAtTime(0.001, now + 0.05);
    hGain.gain.linearRampToValueAtTime(0.14, now + 0.09);
    hGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.45);
    hiss.connect(bp);
    bp.connect(hGain);
    hGain.connect(dest);
    hiss.start(now + 0.05, 0.4, 0.45);
  }

  /**
   * Deep sub-bass abyss whoosh when the local cat sinks through the pool portal.
   */
  public playProloguePortalCross(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.55);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.6);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.62);
  }

  private startTownBeds(): void {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain) return;

    // 1. Loose fuse subtle 3D electrical hum (120 Hz + 240 Hz harmonics, audible within 9 m)
    this.townFuseOsc1 = this.ctx.createOscillator();
    this.townFuseOsc1.type = 'sawtooth';
    this.townFuseOsc1.frequency.value = 120;

    this.townFuseOsc2 = this.ctx.createOscillator();
    this.townFuseOsc2.type = 'triangle';
    this.townFuseOsc2.frequency.value = 240.8;

    const fuseBp = this.ctx.createBiquadFilter();
    fuseBp.type = 'bandpass';
    fuseBp.frequency.value = 260;
    fuseBp.Q.value = 2.4;

    this.townFuseGain = this.ctx.createGain();
    this.townFuseGain.gain.value = 0.0001;

    this.townFusePanner = this.ctx.createPanner();
    this.townFusePanner.panningModel = 'HRTF';
    this.townFusePanner.distanceModel = 'linear';
    this.townFusePanner.refDistance = 1.2;
    this.townFusePanner.maxDistance = 9.2;
    this.townFusePanner.rolloffFactor = 1.0;

    this.townFuseOsc1.connect(fuseBp);
    this.townFuseOsc2.connect(fuseBp);
    fuseBp.connect(this.townFuseGain);
    this.townFuseGain.connect(this.townFusePanner);
    this.townFusePanner.connect(this.sfxGain);
    this.townFuseOsc1.start();
    this.townFuseOsc2.start();

    // 2. Heavy north gate electric motor rumble (3D spatialized at porton while opening)
    this.townGateOsc = this.ctx.createOscillator();
    this.townGateOsc.type = 'sawtooth';
    this.townGateOsc.frequency.value = 54;

    const gateOscLp = this.ctx.createBiquadFilter();
    gateOscLp.type = 'lowpass';
    gateOscLp.frequency.value = 175;
    gateOscLp.Q.value = 2.0;

    this.townGateNoise = this.ctx.createBufferSource();
    this.townGateNoise.buffer = this.noiseBuffer;
    this.townGateNoise.loop = true;

    const gateNoiseBp = this.ctx.createBiquadFilter();
    gateNoiseBp.type = 'bandpass';
    gateNoiseBp.frequency.value = 320;
    gateNoiseBp.Q.value = 1.6;

    const gateNoiseMix = this.ctx.createGain();
    gateNoiseMix.gain.value = 0.35;

    this.townGateGain = this.ctx.createGain();
    this.townGateGain.gain.value = 0.0001;

    this.townGatePanner = this.ctx.createPanner();
    this.townGatePanner.panningModel = 'HRTF';
    this.townGatePanner.distanceModel = 'inverse';
    this.townGatePanner.refDistance = 5.0;
    this.townGatePanner.maxDistance = 75;
    this.townGatePanner.rolloffFactor = 1.05;

    this.townGateOsc.connect(gateOscLp);
    gateOscLp.connect(this.townGateGain);
    this.townGateNoise.connect(gateNoiseBp);
    gateNoiseBp.connect(gateNoiseMix);
    gateNoiseMix.connect(this.townGateGain);
    this.townGateGain.connect(this.townGatePanner);
    this.townGatePanner.connect(this.sfxGain);
    this.townGateOsc.start();
    this.townGateNoise.start();
  }

  public updateTownMissionAudio(
    active: boolean,
    nearestFusePos: AudioPos | null,
    nearestFuseDist: number,
    gateMoving: boolean,
    gatePos: AudioPos | null,
  ): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const silent = !active || this.muted || this.silenced || this.mode === 'paused';

    if (this.townFuseGain && this.townFusePanner) {
      if (!silent && nearestFusePos && nearestFuseDist <= 9.0) {
        this.townFusePanner.positionX.setTargetAtTime(nearestFusePos.x, now, 0.04);
        this.townFusePanner.positionY.setTargetAtTime(nearestFusePos.y + 0.25, now, 0.04);
        this.townFusePanner.positionZ.setTargetAtTime(nearestFusePos.z, now, 0.04);
        const closeness = Math.max(0, Math.min(1, 1 - nearestFuseDist / 9.0));
        const targetGain = 0.0001 + Math.pow(closeness, 1.35) * 0.16;
        this.townFuseGain.gain.setTargetAtTime(targetGain, now, 0.08);
      } else {
        this.townFuseGain.gain.setTargetAtTime(0.0001, now, 0.08);
      }
    }

    if (this.townGateGain && this.townGatePanner) {
      if (!silent && gateMoving && gatePos) {
        this.townGatePanner.positionX.setTargetAtTime(gatePos.x, now, 0.05);
        this.townGatePanner.positionY.setTargetAtTime(gatePos.y, now, 0.05);
        this.townGatePanner.positionZ.setTargetAtTime(gatePos.z, now, 0.05);
        this.townGateGain.gain.setTargetAtTime(0.24, now, 0.12);
      } else {
        this.townGateGain.gain.setTargetAtTime(0.0001, now, 0.12);
      }
    }
  }

  public stopTownMissionAudio(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.townFuseGain) {
      this.townFuseGain.gain.setTargetAtTime(0.0001, now, 0.06);
    }
    if (this.townGateGain) {
      this.townGateGain.gain.setTargetAtTime(0.0001, now, 0.08);
    }
  }

  /**
   * Realistic 3D bronze church bell toll with inharmonic bell partials + clapper strike.
   */
  public playChurchBell(pos?: AudioPos): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;

    let dest: AudioNode = this.sfxGain;
    let panner: PannerNode | null = null;
    if (pos) {
      panner = this.ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 10;
      panner.maxDistance = 185;
      panner.rolloffFactor = 0.7;
      panner.positionX.setValueAtTime(pos.x, now);
      panner.positionY.setValueAtTime(pos.y, now);
      panner.positionZ.setValueAtTime(pos.z, now);
      panner.connect(this.sfxGain);
      dest = panner;
    }

    const triggerStrike = (startTime: number, level: number) => {
      if (!this.ctx) return;
      // Classic bronze church bell partial ratios (hum, prime, minor 3rd tierce, 5th quint, nominal, superquint)
      const partials: ReadonlyArray<{ freq: number; amp: number; decay: number; type: OscillatorType }> = [
        { freq: 196.0, amp: 0.24 * level, decay: 5.4, type: 'sine' },
        { freq: 392.0, amp: 0.22 * level, decay: 4.3, type: 'sine' },
        { freq: 466.16, amp: 0.16 * level, decay: 3.6, type: 'sine' },
        { freq: 587.33, amp: 0.11 * level, decay: 2.8, type: 'triangle' },
        { freq: 784.0, amp: 0.13 * level, decay: 2.1, type: 'sine' },
        { freq: 1174.66, amp: 0.06 * level, decay: 1.25, type: 'sine' },
        { freq: 1582.0, amp: 0.04 * level, decay: 0.75, type: 'sine' },
      ];

      for (const p of partials) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = p.type;
        osc.frequency.setValueAtTime(p.freq, startTime);
        // Subtle metallic beat detune on decay
        osc.frequency.exponentialRampToValueAtTime(p.freq * 0.997, startTime + p.decay);
        g.gain.setValueAtTime(0.0005, startTime);
        g.gain.linearRampToValueAtTime(p.amp, startTime + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0004, startTime + p.decay);
        osc.connect(g);
        g.connect(dest);
        osc.start(startTime);
        osc.stop(startTime + p.decay + 0.05);
      }

      // Metallic clapper impact transient
      if (this.noiseBuffer) {
        const hit = this.ctx.createBufferSource();
        hit.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1450, startTime);
        bp.Q.value = 3.2;
        const hGain = this.ctx.createGain();
        hGain.gain.setValueAtTime(0.001, startTime);
        hGain.gain.linearRampToValueAtTime(0.2 * level, startTime + 0.004);
        hGain.gain.exponentialRampToValueAtTime(0.0005, startTime + 0.14);
        hit.connect(bp);
        bp.connect(hGain);
        hGain.connect(dest);
        hit.start(startTime, 0.2, 0.16);
      }
    };

    // Main resonant bell strike + natural back-swing toll
    triggerStrike(now, 1.0);
    triggerStrike(now + 1.55, 0.72);

    if (panner) {
      window.setTimeout(() => {
        try {
          panner.disconnect();
        } catch {
          // Ignore already disconnected node
        }
      }, 7600);
    }
  }

  public dispose(): void {
    this.escucharGestos(false);
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    try {
      this.droneOsc1?.stop();
      this.droneOsc2?.stop();
      this.windSource?.stop();
      this.humOsc?.stop();
      this.tvStaticSource?.stop();
      this.titleBuzzOsc?.stop();
      this.cicadaSource?.stop();
      this.cicadaLfo?.stop();
      this.prologueTvSource?.stop();
      this.prologueDrainSource?.stop();
      this.prologueDrainOsc?.stop();
      this.prologuePortalOsc1?.stop();
      this.prologuePortalOsc2?.stop();
      this.townFuseOsc1?.stop();
      this.townFuseOsc2?.stop();
      this.townGateOsc?.stop();
      this.townGateNoise?.stop();
    } catch {
      // Ignore already stopped nodes
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.unlocked = false;
  }
}
