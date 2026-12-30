import { RetroSynthAudio } from '../audio/synthAudio';
import {
  MAX_VOICE_ICE_CANDIDATES,
  PlayerRole,
  RoomPhase,
  RoomSnapshot,
  VoiceIceCandidatePayload,
  VoiceSignalData,
} from '../../shared/protocol';
import { VoiceMode } from '../types';
import {
  CalibracionVoz,
  MEDIR_CADA_MS,
  MedidorVoz,
  NivelVoz,
  SIN_CALIBRAR,
  calcularCalibracion,
  cargarCalibracion,
  clasificarVoz,
  decibeles,
  guardarCalibracion,
} from './vozNivel';
import { Compuerta, Reproductor, capturar } from './relevoVoz';

/** Single place to configure ICE servers (ready to append TURN entries later). */
export const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];

const MAX_VOICE_PEERS = 4;
const ICE_BATCH_MS = 200;
const MAX_ICE_RESTARTS = 2;
/** Si en este tiempo no hay conexion directa, la voz pasa por el servidor */
const ESPERA_DIRECTA_MS = 6000;
/** Cuadros guardados para no cortar el comienzo de una palabra */
const CUADROS_PREVIOS = 3;
const WALL_CHECK_INTERVAL_MS = 250; // 4 Hz
const GAIN_RAMP_SEC = 0.08; // 80 ms smooth fade
const SPEAKING_RMS_THRESHOLD = 0.026;
const SPEAKING_HOLD_MS = 280;
/** Un voz_ruido como maximo cada tanto, con el nivel mas alto de ese rato. */
const RUIDO_CADA_MS = 500;
const CALIBRAR_SILENCIO_MS = 1500;
const CALIBRAR_HABLA_MS = 3500;
const RADIO_CLICK_END_HOLD_MS = 380;
const SPATIAL_REF_DIST = 3.0;
const SPATIAL_MAX_DIST = 18.0;

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface VoiceFrameContext {
  room: RoomSnapshot | null;
  myId: string | null;
  myRole: PlayerRole | null;
  radioIds: readonly string[];
  voiceMode: VoiceMode;
  pttHeld: boolean;
  windowFocused: boolean;
  docHidden: boolean;
  isWakeIntro: boolean;
  isPrologoWaiting: boolean;
  listenerPos: Vec3Like | null;
  getRemoteHeadPos: (peerId: string) => Vec3Like | null;
  isWallBetween: (a: Vec3Like, b: Vec3Like) => boolean;
}

export interface VoiceUiSnapshot {
  micActive: boolean;
  transmitting: boolean;
  canTransmit: boolean;
  speakingLocal: boolean;
  speakingIds: string[];
  mutedIds: string[];
  failedNames: string[];
  error: string | null;
  notice: string | null;
  /** 0 callado, 1 susurro, 2 normal, 3 grito. Solo mientras transmite. */
  nivelVoz?: NivelVoz;
  vozCalibrada?: boolean;
}

export type ResultadoCalibracion = 'ok' | 'poca_voz' | 'cancelada' | 'sin_microfono';

/** Lo que oye el microfono en una prueba: nada de esto sale hacia los demas. */
export interface MedidaVoz {
  paso: 'silencio' | 'habla' | 'prueba';
  /** 0 a 1 dentro del paso; en la prueba siempre 0 */
  avance: number;
  db: number;
  nivel: NivelVoz;
}

type VoiceRouteMode = 'silent' | 'clean' | 'spatial' | 'radio';

interface PeerEntry {
  peerId: string;
  name: string;
  pc: RTCPeerConnection;
  /** null on the answering side until the first offer creates it */
  transceiver: RTCRtpTransceiver | null;
  audioEl: HTMLAudioElement;
  remoteStream: MediaStream | null;
  /** desde cuando esta sin conexion directa; 0 si la tiene */
  sinDirectaDesde: number;
  /** true si su voz y la mia van por el servidor */
  relevo: boolean;
  reproductor: Reproductor | null;
  /** todo lo que suena de este jugador entra por aqui */
  entrada: GainNode | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  analyser: AnalyserNode | null;
  cleanGain: GainNode | null;
  spatialGain: GainNode | null;
  spatialFilter: BiquadFilterNode | null;
  panner: PannerNode | null;
  radioGain: GainNode | null;
  radioHp: BiquadFilterNode | null;
  radioLp: BiquadFilterNode | null;
  radioShaper: WaveShaperNode | null;
  connectedAudio: boolean;
  iceQueue: VoiceIceCandidatePayload[];
  iceTimer: number | null;
  pendingRemoteIce: VoiceIceCandidatePayload[];
  makingOffer: boolean;
  ignoreOffer: boolean;
  iceRestarts: number;
  disconnectRetryTimer: number | null;
  failed: boolean;
  routeMode: VoiceRouteMode;
  wallOccluded: boolean;
  lastSpeakingMs: number;
  speaking: boolean;
  radioWasSpeaking: boolean;
  radioSilenceSinceMs: number;
  rmsBuf: Uint8Array<ArrayBuffer> | null;
}

/** Second field of the o= line: identifies the RTCPeerConnection that wrote the SDP. */
function sdpSessionId(sdp: string): string {
  return /^o=\S+ (\S+)/m.exec(sdp)?.[1] ?? '';
}

function makeRadioDistortionCurve(amount = 14): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const k = amount;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

function computeRmsFromTimeDomain(analyser: AnalyserNode, buf: Uint8Array<ArrayBuffer>): number {
  analyser.getByteTimeDomainData(buf);
  let sumSq = 0;
  for (let i = 0; i < buf.length; i++) {
    const centered = (buf[i] - 128) / 128;
    sumSq += centered * centered;
  }
  return Math.sqrt(sumSq / buf.length);
}

export class VoiceChatManager {
  private readonly audio: RetroSynthAudio;
  private readonly sendSignal: (toId: string, datos: VoiceSignalData) => void;
  private readonly sendMicState: (activa: boolean) => void;
  private readonly onUiChange?: (snapshot: VoiceUiSnapshot) => void;
  private readonly sendRuido?: (nivel: 1 | 2 | 3) => void;
  private readonly sendRelevo?: (para: string[]) => void;
  private piden = new Set<string>();
  private readonly sendAudio?: (audio: Uint8Array<ArrayBuffer>) => void;
  private soltarCaptura: (() => void) | null = null;
  private relevoPara = '';
  private previos: Uint8Array<ArrayBuffer>[] = [];

  private readonly peers = new Map<string, PeerEntry>();
  private readonly mutedIds = new Set<string>();
  private readonly radioCurve = makeRadioDistortionCurve(14);

  private localStream: MediaStream | null = null;
  private localTrack: MediaStreamTrack | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localBuf: Float32Array<ArrayBuffer> | null = null;
  private localCompressor: DynamicsCompressorNode | null = null;
  private localDest: MediaStreamAudioDestinationNode | null = null;
  /** Copia sin comprimir, para cuando el audio del juego no esta corriendo */
  private localClon: MediaStreamTrack | null = null;
  /** Lo que de verdad reciben los demas: la comprimida o el clon */
  private sendTrack: MediaStreamTrack | null = null;
  private localCtx: AudioContext | null = null;
  private readonly medidor = new MedidorVoz();
  private calibracion: CalibracionVoz | null = cargarCalibracion();
  private nivelVoz: NivelVoz = 0;
  private nivelPendiente: NivelVoz = 0;
  private lastMedidaMs = 0;
  private lastRuidoMs = 0;
  /** Prueba o calibracion en curso; mientras exista no se transmite */
  private pararPrueba: ((r: ResultadoCalibracion) => void) | null = null;
  private lastLocalSpeakingMs = 0;
  private speakingLocal = false;

  private micActive = false;
  private requestingMic = false;
  private transmitting = false;
  private canTransmit = false;
  private voiceError: string | null = null;
  private voiceNotice: string | null = null;

  private currentRoomCode: string | null = null;
  private currentMyId: string | null = null;
  private lastJoinSeq: number | null = null;
  private readonly signalChains = new Map<string, Promise<void>>();
  private lastWallCheckMs = 0;
  private lastSnapshotKey = '';
  private lastDucking = false;
  private disposed = false;

  private hiddenAudioContainer: HTMLDivElement | null = null;

  constructor(options: {
    audio: RetroSynthAudio;
    sendSignal: (toId: string, datos: VoiceSignalData) => void;
    sendMicState: (activa: boolean) => void;
    onUiChange?: (snapshot: VoiceUiSnapshot) => void;
    /** Voz real como ruido del juego. Se llama solo en partida y con la opcion de sala activa. */
    sendRuido?: (nivel: 1 | 2 | 3) => void;
    /** a quienes el servidor les debe reenviar mi voz */
    sendRelevo?: (para: string[]) => void;
    sendAudio?: (audio: Uint8Array<ArrayBuffer>) => void;
  }) {
    this.audio = options.audio;
    this.sendSignal = options.sendSignal;
    this.sendMicState = options.sendMicState;
    this.onUiChange = options.onUiChange;
    this.sendRuido = options.sendRuido;
    this.sendRelevo = options.sendRelevo;
    this.sendAudio = options.sendAudio;
  }

  public isWebRtcSupported(): boolean {
    return typeof window !== 'undefined' && typeof RTCPeerConnection !== 'undefined';
  }

  public isMicActive(): boolean {
    return this.micActive;
  }

  public getUiSnapshot(): VoiceUiSnapshot {
    const speakingIds: string[] = [];
    const failedNames: string[] = [];
    for (const entry of this.peers.values()) {
      if (entry.speaking) speakingIds.push(entry.peerId);
      if (entry.failed && !entry.relevo) failedNames.push(entry.name);
    }
    speakingIds.sort();
    failedNames.sort();
    const mutedIds = Array.from(this.mutedIds).sort();
    return {
      micActive: this.micActive,
      transmitting: this.transmitting,
      canTransmit: this.canTransmit,
      speakingLocal: this.speakingLocal,
      speakingIds,
      mutedIds,
      failedNames,
      error: this.voiceError,
      notice: this.voiceNotice,
      nivelVoz: this.nivelVoz,
      vozCalibrada: this.calibracion !== null,
    };
  }

  private emitIfChanged(force = false): void {
    const snap = this.getUiSnapshot();
    const key = JSON.stringify(snap);
    if (!force && key === this.lastSnapshotKey) return;
    this.lastSnapshotKey = key;
    this.onUiChange?.(snap);
  }

  private ensureAudioContainer(): HTMLDivElement | null {
    if (typeof document === 'undefined') return null;
    if (this.hiddenAudioContainer) return this.hiddenAudioContainer;
    const div = document.createElement('div');
    div.style.display = 'none';
    div.setAttribute('aria-hidden', 'true');
    document.body.appendChild(div);
    this.hiddenAudioContainer = div;
    return div;
  }

  /** Requests microphone permission strictly on user button click. */
  public async enableMic(): Promise<boolean> {
    if (this.disposed) return false;
    if (this.micActive && this.localTrack) return true;
    if (this.requestingMic) return false;

    this.voiceError = null;
    this.voiceNotice = null;
    this.audio.unlock();

    if (!this.isWebRtcSupported()) {
      this.voiceError = 'Tu navegador no soporta voz en tiempo real. Puedes seguir jugando.';
      this.emitIfChanged(true);
      return false;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.voiceError =
        'Este navegador no permite acceso al micrófono. Aún puedes oír a los demás.';
      this.emitIfChanged(true);
      return false;
    }

    this.requestingMic = true;
    this.audio.ponerMicrofono(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          // Con ganancia automatica un susurro y un grito miden lo mismo; el volumen lo empareja el compresor
          autoGainControl: false,
        },
        video: false,
      });

      if (this.disposed) {
        for (const t of stream.getTracks()) t.stop();
        return false;
      }

      const track = stream.getAudioTracks()[0] ?? null;
      if (!track) {
        for (const t of stream.getTracks()) t.stop();
        this.voiceError = 'No se encontró un micrófono activo. Aún puedes oír a los demás.';
        this.emitIfChanged(true);
        return false;
      }

      // Mic track always starts muted until PTT / open-mic gating enables it
      track.enabled = false;
      track.onended = () => {
        if (this.localTrack === track) {
          this.disableMic('Se desconectó el micrófono.');
        }
      };

      this.localStream = stream;
      this.localTrack = track;
      this.micActive = true;
      this.localClon = track.clone();
      this.localClon.enabled = false;
      this.setupLocalAudio(stream);
      this.sendTrack = this.elegirPistaEnvio();
      this.sendMicState(true);

      // Attach local track to all active peer connections without dropping anyone
      await this.attachLocalTrackToAllPeers(this.sendTrack);
      this.emitIfChanged(true);
      return true;
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        this.voiceError =
          'Permiso de micrófono denegado. Puedes seguir jugando y oír a los demás.';
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        this.voiceError =
          'No se detectó ningún micrófono. Puedes seguir jugando y oír a los demás.';
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        this.voiceError =
          'El micrófono está ocupado por otra aplicación. Aún puedes oír a los demás.';
      } else {
        this.voiceError =
          'No se pudo activar el micrófono. El juego sigue normal y puedes oír a los demás.';
      }
      this.emitIfChanged(true);
      return false;
    } finally {
      if (!this.micActive) this.audio.ponerMicrofono(false);
      this.requestingMic = false;
    }
  }

  public disableMic(notice?: string): void {
    this.pararPrueba?.('sin_microfono');
    this.micActive = false;
    this.transmitting = false;
    this.speakingLocal = false;
    this.voiceError = null;
    this.voiceNotice = notice ?? null;

    if (this.localTrack) {
      this.localTrack.onended = null;
      this.localTrack.enabled = false;
      this.localTrack = null;
    }
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) {
        try {
          t.stop();
        } catch {
          // Ignore
        }
      }
      this.localStream = null;
    }
    this.localClon?.stop();
    this.localClon = null;
    this.sendTrack = null;
    this.audio.ponerMicrofono(false);
    this.soltarGrafoLocal();
    this.nivelVoz = 0;
    this.nivelPendiente = 0;

    for (const entry of this.peers.values()) {
      try {
        void entry.transceiver?.sender.replaceTrack(null).catch(() => {});
      } catch {
        // Ignore
      }
    }

    if (this.currentRoomCode) {
      this.sendMicState(false);
    }
    this.updateDucking(false);
    this.emitIfChanged(true);
  }

  /** microfono -> medidor, y microfono -> compresor -> lo que oyen los demas. Se mide antes de comprimir. */
  private setupLocalAudio(stream: MediaStream): void {
    this.soltarGrafoLocal();
    const ctx = this.audio.getAudioContext();
    if (!ctx) return;
    try {
      this.localSource = ctx.createMediaStreamSource(stream);
      this.localAnalyser = ctx.createAnalyser();
      this.localAnalyser.fftSize = 2048;
      this.localBuf = new Float32Array(new ArrayBuffer(this.localAnalyser.fftSize * 4));
      this.localSource.connect(this.localAnalyser);
      // El compresor del navegador ya trae su propia ganancia de compensacion
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -32;
      comp.knee.value = 18;
      comp.ratio.value = 5;
      comp.attack.value = 0.005;
      comp.release.value = 0.2;
      this.localCompressor = comp;
      this.localDest = ctx.createMediaStreamDestination();
      this.localSource.connect(comp);
      comp.connect(this.localDest);
      for (const t of this.localDest.stream.getAudioTracks()) t.enabled = false;
      this.localCtx = ctx;
      ctx.addEventListener('statechange', this.revisarPistaEnvio);
    } catch {
      this.soltarGrafoLocal();
    }
  }

  private soltarGrafoLocal(): void {
    this.soltarCaptura?.();
    this.soltarCaptura = null;
    this.previos.length = 0;
    this.localCtx?.removeEventListener('statechange', this.revisarPistaEnvio);
    this.localCtx = null;
    for (const nodo of [this.localSource, this.localCompressor, this.localAnalyser]) {
      try {
        nodo?.disconnect();
      } catch {
        // Ignore
      }
    }
    for (const t of this.localDest?.stream.getTracks() ?? []) t.stop();
    this.localSource = null;
    this.localCompressor = null;
    this.localAnalyser = null;
    this.localDest = null;
    this.localBuf = null;
    this.medidor.reiniciar();
  }

  /** Con el audio del juego detenido la pista comprimida sale muda: ahi se usa el clon. */
  private elegirPistaEnvio(): MediaStreamTrack | null {
    const comprimida = this.localDest?.stream.getAudioTracks()[0];
    return comprimida && this.localCtx?.state === 'running' ? comprimida : this.localClon;
  }

  private readonly revisarPistaEnvio = (): void => {
    if (!this.micActive || !this.localTrack) return;
    const nueva = this.elegirPistaEnvio();
    if (!nueva || nueva === this.sendTrack) return;
    if (this.sendTrack) {
      nueva.enabled = this.sendTrack.enabled;
      this.sendTrack.enabled = false;
    }
    this.sendTrack = nueva;
    void this.attachLocalTrackToAllPeers(nueva);
  };

  private medirDb(): number | null {
    if (!this.localAnalyser || !this.localBuf || this.localCtx?.state !== 'running') return null;
    this.localAnalyser.getFloatTimeDomainData(this.localBuf);
    return decibeles(this.localBuf);
  }

  private abrirMicrofono(transmite: boolean): void {
    // La pista original se apaga de verdad cuando nadie la necesita; la de envio, tambien durante una prueba
    const original = transmite || this.pararPrueba !== null;
    const envio = transmite && this.pararPrueba === null;
    if (this.localTrack && this.localTrack.enabled !== original) this.localTrack.enabled = original;
    if (this.sendTrack && this.sendTrack.enabled !== envio) this.sendTrack.enabled = envio;
  }

  /**
   * 1.5 s de silencio y 3.5 s leyendo en voz normal. Mientras tanto nadie mas oye el microfono.
   * Pide el permiso si hace falta, asi que debe llamarse desde un clic.
   */
  public async calibrarVoz(alMedir: (m: MedidaVoz) => void): Promise<ResultadoCalibracion> {
    if (!(await this.enableMic())) return 'sin_microfono';
    const silencio: number[] = [];
    const habla: number[] = [];
    const total = CALIBRAR_SILENCIO_MS + CALIBRAR_HABLA_MS;
    const r = await this.probar((db, ms) => {
      const callado = ms < CALIBRAR_SILENCIO_MS;
      // Los primeros 400 ms no cuentan: todavia suena el clic del boton
      if (callado) {
        if (ms > 400) silencio.push(db);
      } else {
        habla.push(db);
      }
      alMedir({
        paso: callado ? 'silencio' : 'habla',
        avance: Math.min(1, callado ? ms / CALIBRAR_SILENCIO_MS : (ms - CALIBRAR_SILENCIO_MS) / CALIBRAR_HABLA_MS),
        db,
        nivel: 0,
      });
      return ms >= total;
    });
    if (r !== 'ok') return r;
    if (silencio.length < 5) return 'sin_microfono';
    const c = calcularCalibracion(silencio, habla);
    if (!c) return 'poca_voz';
    this.calibracion = c;
    guardarCalibracion(c);
    this.emitIfChanged(true);
    return 'ok';
  }

  /** Barra en vivo para ensayar susurro, voz normal y grito. Termina con cancelarPruebaVoz(). */
  public async probarVoz(alMedir: (m: MedidaVoz) => void): Promise<ResultadoCalibracion> {
    if (!(await this.enableMic())) return 'sin_microfono';
    return this.probar((db) => {
      const { piso, normal } = this.calibracion ?? SIN_CALIBRAR;
      alMedir({ paso: 'prueba', avance: 0, db, nivel: clasificarVoz(db, piso, normal) });
      return false;
    });
  }

  /** Corta la calibracion o la prueba. No hace nada si no hay ninguna. */
  public cancelarPruebaVoz(): void {
    this.pararPrueba?.('cancelada');
  }

  private probar(cada: (db: number, ms: number) => boolean): Promise<ResultadoCalibracion> {
    this.pararPrueba?.('cancelada');
    return new Promise((resolver) => {
      const medidor = new MedidorVoz();
      const inicio = performance.now();
      let ultimaMedida = inicio;
      const reloj = window.setInterval(() => {
        const ahora = performance.now();
        const crudo = this.medirDb();
        if (crudo === null) {
          if (ahora - ultimaMedida > 2000) terminar('sin_microfono');
          return;
        }
        ultimaMedida = ahora;
        const db = medidor.agregar(crudo);
        if (db !== null && cada(db, ahora - inicio)) terminar('ok');
      }, MEDIR_CADA_MS);
      const terminar = (r: ResultadoCalibracion): void => {
        window.clearInterval(reloj);
        this.pararPrueba = null;
        this.medidor.reiniciar();
        this.abrirMicrofono(false); // update() lo vuelve a abrir en el siguiente cuadro si corresponde
        resolver(r);
      };
      this.pararPrueba = terminar;
      this.abrirMicrofono(false);
    });
  }

  private async attachLocalTrackToAllPeers(track: MediaStreamTrack | null): Promise<void> {
    const tasks: Promise<void>[] = [];
    for (const entry of this.peers.values()) {
      tasks.push(this.attachLocalTrackToPeer(entry, track));
    }
    await Promise.allSettled(tasks);
  }

  private async attachLocalTrackToPeer(entry: PeerEntry, track: MediaStreamTrack | null): Promise<void> {
    if (entry.pc.signalingState === 'closed') return;
    try {
      await entry.transceiver?.sender.replaceTrack(track);
    } catch {
      // Peer renegotiation may retry on next connection recovery
    }
  }

  public toggleMutePeer(peerId: string): void {
    if (this.mutedIds.has(peerId)) {
      this.mutedIds.delete(peerId);
    } else {
      this.mutedIds.add(peerId);
    }
    const entry = this.peers.get(peerId);
    if (entry && this.mutedIds.has(peerId)) {
      this.applyPeerRouteGains(entry, 'silent');
      entry.speaking = false;
    }
    this.emitIfChanged(true);
  }

  public isPeerMuted(peerId: string): boolean {
    return this.mutedIds.has(peerId);
  }

  public clearError(): void {
    if (this.voiceError || this.voiceNotice) {
      this.voiceError = null;
      this.voiceNotice = null;
      this.emitIfChanged(true);
    }
  }

  /**
   * Synchronizes WebRTC peer connections with the current room roster. Keeps peers alive across lobby returns.
   * joinSeq grows with every room_joined message: a new value in the same room means we came back after losing
   * the socket, so every old connection is rebuilt and we send the offers.
   */
  public syncRoom(room: RoomSnapshot | null, myId: string | null, joinSeq = 0): void {
    if (this.disposed) return;

    // Left room completely -> tear down everything and stop mic
    if (!room || !myId) {
      if (this.currentRoomCode !== null || this.peers.size > 0 || this.micActive) {
        this.teardownRoom();
      }
      return;
    }

    // Switched to a different room -> tear down old peers & keep mic cleanly only if user left room
    if (this.currentRoomCode !== null && this.currentRoomCode !== room.code) {
      this.teardownRoom();
    }

    const rejoined = this.lastJoinSeq !== null && this.lastJoinSeq !== joinSeq;
    this.lastJoinSeq = joinSeq;
    this.currentRoomCode = room.code;
    this.currentMyId = myId;
    if (rejoined) {
      for (const peerId of Array.from(this.peers.keys())) this.closePeer(peerId);
      if (this.micActive) this.sendMicState(true);
      this.relevoPara = '';
    }

    if (!this.isWebRtcSupported()) return;

    const activePeers = room.players
      .filter((p) => p.id !== myId && p.connected)
      .slice(0, MAX_VOICE_PEERS);
    const activeSet = new Set(activePeers.map((p) => p.id));

    // Close removed / disconnected peers
    for (const [peerId] of this.peers.entries()) {
      if (!activeSet.has(peerId)) {
        this.closePeer(peerId);
      }
    }

    // Create connections for new connected peers
    for (const player of activePeers) {
      const existing = this.peers.get(player.id);
      if (existing) {
        existing.name = player.name;
        continue;
      }
      if (this.peers.size >= MAX_VOICE_PEERS) break;
      const initiator = rejoined || myId < player.id;
      const entry = this.createPeer(player.id, player.name, myId, initiator);
      if (initiator) {
        void this.createAndSendOffer(entry);
      }
    }

    // Re-sync audio graph if AudioContext unlocked after peers arrived
    for (const entry of this.peers.values()) {
      if (entry.remoteStream && !entry.sourceNode) {
        this.connectPeerAudioGraph(entry);
      }
    }

    this.emitIfChanged();
  }

  private createPeer(peerId: string, name: string, myId: string, initiator: boolean): PeerEntry {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

    // Always negotiate one two-way line, even without a mic: turning the mic on or off is then only
    // replaceTrack(), with no renegotiation. The answering side must NOT add its own transceiver:
    // browsers do not reuse it for the incoming offer and that player would stay mute.
    const transceiver = initiator
      ? pc.addTransceiver(this.sendTrack ?? 'audio', { direction: 'sendrecv' })
      : null;

    const audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.muted = true; // Chrome requirement: muted <audio> drives Web Audio MediaStreamSource
    audioEl.setAttribute('playsinline', '');
    audioEl.dataset.peerId = peerId;
    this.ensureAudioContainer()?.appendChild(audioEl);

    const entry: PeerEntry = {
      peerId,
      name,
      pc,
      transceiver,
      audioEl,
      remoteStream: null,
      sinDirectaDesde: performance.now(),
      relevo: false,
      reproductor: null,
      entrada: null,
      sourceNode: null,
      analyser: null,
      cleanGain: null,
      spatialGain: null,
      spatialFilter: null,
      panner: null,
      radioGain: null,
      radioHp: null,
      radioLp: null,
      radioShaper: null,
      connectedAudio: false,
      iceQueue: [],
      iceTimer: null,
      pendingRemoteIce: [],
      makingOffer: false,
      ignoreOffer: false,
      iceRestarts: 0,
      disconnectRetryTimer: null,
      failed: false,
      routeMode: 'silent',
      wallOccluded: false,
      lastSpeakingMs: 0,
      speaking: false,
      radioWasSpeaking: false,
      radioSilenceSinceMs: 0,
      rmsBuf: null,
    };

    pc.onicecandidate = (ev) => {
      if (!ev.candidate) return;
      this.enqueueOutgoingIce(entry, ev.candidate);
    };

    pc.ontrack = (ev) => {
      const stream = ev.streams[0] ?? new MediaStream([ev.track]);
      entry.remoteStream = stream;
      try {
        entry.audioEl.srcObject = stream;
        entry.audioEl.muted = true;
        void entry.audioEl.play().catch(() => {});
      } catch {
        // Ignore autoplay edge cases
      }
      this.connectPeerAudioGraph(entry);
    };

    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState;
      if (state === 'connected' || state === 'completed') {
        entry.sinDirectaDesde = 0;
        entry.relevo = false;
        entry.iceRestarts = 0;
        if (entry.failed) {
          entry.failed = false;
          this.emitIfChanged(true);
        }
        if (entry.disconnectRetryTimer !== null) {
          window.clearTimeout(entry.disconnectRetryTimer);
          entry.disconnectRetryTimer = null;
        }
        return;
      }

      if (entry.sinDirectaDesde === 0) entry.sinDirectaDesde = performance.now();
      if (state === 'failed') {
        this.scheduleIceRestart(entry, myId);
        return;
      }

      if (state === 'disconnected' && entry.disconnectRetryTimer === null) {
        entry.disconnectRetryTimer = window.setTimeout(() => {
          entry.disconnectRetryTimer = null;
          if (pc.iceConnectionState === 'disconnected') {
            this.scheduleIceRestart(entry, myId);
          }
        }, 2500);
      }
    };

    this.peers.set(peerId, entry);
    return entry;
  }

  private scheduleIceRestart(entry: PeerEntry, myId: string): void {
    if (this.disposed || entry.pc.signalingState === 'closed') return;
    if (entry.iceRestarts >= MAX_ICE_RESTARTS) {
      if (!entry.failed) {
        entry.failed = true;
        this.emitIfChanged(true);
      }
      return;
    }
    entry.iceRestarts += 1;
    try {
      entry.pc.restartIce();
    } catch {
      // Ignore if unsupported
    }
    if (myId < entry.peerId) {
      void this.createAndSendOffer(entry, true);
    }
  }

  private enqueueOutgoingIce(entry: PeerEntry, candidate: RTCIceCandidate): void {
    if (entry.iceQueue.length >= MAX_VOICE_ICE_CANDIDATES) {
      this.flushOutgoingIce(entry);
    }
    entry.iceQueue.push({
      candidate: candidate.candidate,
      sdpMid: candidate.sdpMid ?? null,
      sdpMLineIndex: candidate.sdpMLineIndex ?? null,
      usernameFragment: candidate.usernameFragment ?? null,
    });
    if (entry.iceTimer === null) {
      entry.iceTimer = window.setTimeout(() => {
        entry.iceTimer = null;
        this.flushOutgoingIce(entry);
      }, ICE_BATCH_MS);
    }
  }

  private flushOutgoingIce(entry: PeerEntry): void {
    if (entry.iceQueue.length === 0) return;
    const batch = entry.iceQueue.splice(0, MAX_VOICE_ICE_CANDIDATES);
    this.sendSignal(entry.peerId, { kind: 'ice', candidates: batch });
    if (entry.iceQueue.length > 0 && entry.iceTimer === null) {
      entry.iceTimer = window.setTimeout(() => {
        entry.iceTimer = null;
        this.flushOutgoingIce(entry);
      }, ICE_BATCH_MS);
    }
  }

  private async createAndSendOffer(entry: PeerEntry, iceRestart = false): Promise<void> {
    if (this.disposed || entry.pc.signalingState === 'closed') return;
    try {
      entry.makingOffer = true;
      const offer = await entry.pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      if (this.disposed || entry.pc.signalingState !== 'stable') return;
      await entry.pc.setLocalDescription(offer);
      const sdp = entry.pc.localDescription?.sdp;
      if (sdp) {
        this.sendSignal(entry.peerId, { kind: 'offer', sdp });
      }
    } catch {
      // Handled via ICE failure retry if connection stalls
    } finally {
      entry.makingOffer = false;
    }
  }

  /** Signals from one player are handled strictly one after another. */
  public handleSignal(de: string, datos: VoiceSignalData): Promise<void> {
    const next = (this.signalChains.get(de) ?? Promise.resolve()).then(() => this.processSignal(de, datos));
    this.signalChains.set(de, next);
    return next;
  }

  private async processSignal(de: string, datos: VoiceSignalData): Promise<void> {
    if (this.disposed || !this.currentMyId || de === this.currentMyId) return;
    let entry = this.peers.get(de);
    if (!entry || entry.pc.signalingState === 'closed') return;

    let pc = entry.pc;
    const polite = this.currentMyId > de;

    try {
      if (datos.kind === 'offer') {
        const offerCollision = entry.makingOffer || pc.signalingState !== 'stable';
        entry.ignoreOffer = !polite && offerCollision;
        if (entry.ignoreOffer) return;

        // Crossed offers, or the other player rebuilt the connection: answer from a clean one
        const known = pc.remoteDescription ? sdpSessionId(pc.remoteDescription.sdp) : null;
        if (offerCollision || (known !== null && known !== sdpSessionId(datos.sdp))) {
          const name = entry.name;
          this.closePeer(de);
          entry = this.createPeer(de, name, this.currentMyId, false);
          pc = entry.pc;
        }

        await pc.setRemoteDescription({ type: 'offer', sdp: datos.sdp });
        await this.flushPendingRemoteIce(entry);

        // Ensure our transceiver matches our mic state when answering
        if (!entry.transceiver) {
          entry.transceiver = pc.getTransceivers()[0] ?? null;
          if (entry.transceiver) entry.transceiver.direction = 'sendrecv';
        }
        await entry.transceiver?.sender.replaceTrack(this.sendTrack);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        const sdp = pc.localDescription?.sdp;
        if (sdp) {
          this.sendSignal(entry.peerId, { kind: 'answer', sdp });
        }
        return;
      }

      if (datos.kind === 'answer') {
        if (pc.signalingState !== 'have-local-offer') return;
        await pc.setRemoteDescription({ type: 'answer', sdp: datos.sdp });
        await this.flushPendingRemoteIce(entry);
        return;
      }

      if (datos.kind === 'ice') {
        if (!pc.remoteDescription) {
          entry.pendingRemoteIce.push(...datos.candidates);
          if (entry.pendingRemoteIce.length > 64) {
            entry.pendingRemoteIce.splice(0, entry.pendingRemoteIce.length - 64);
          }
          return;
        }
        for (const c of datos.candidates) {
          if (!c.candidate) continue;
          try {
            await pc.addIceCandidate({
              candidate: c.candidate,
              sdpMid: c.sdpMid ?? undefined,
              sdpMLineIndex: c.sdpMLineIndex ?? undefined,
              usernameFragment: c.usernameFragment ?? undefined,
            });
          } catch {
            // Ignore stale candidates
          }
        }
      }
    } catch {
      // Never propagate signaling errors to gameplay
    }
  }

  private async flushPendingRemoteIce(entry: PeerEntry): Promise<void> {
    if (entry.pendingRemoteIce.length === 0) return;
    const queued = entry.pendingRemoteIce.splice(0, entry.pendingRemoteIce.length);
    for (const c of queued) {
      if (!c.candidate) continue;
      try {
        await entry.pc.addIceCandidate({
          candidate: c.candidate,
          sdpMid: c.sdpMid ?? undefined,
          sdpMLineIndex: c.sdpMLineIndex ?? undefined,
          usernameFragment: c.usernameFragment ?? undefined,
        });
      } catch {
        // Ignore stale candidates
      }
    }
  }

  private connectPeerAudioGraph(entry: PeerEntry): void {
    const ctx = this.audio.getAudioContext();
    const voiceBus = this.audio.getVoiceGain();
    if (!ctx || !voiceBus) return;
    if (entry.connectedAudio) {
      this.conectarDirecta(entry, ctx);
      return;
    }

    try {
      const source = ctx.createGain();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;

      // 1. Clean bus (lobby & loading)
      const cleanGain = ctx.createGain();
      cleanGain.gain.value = 0;

      // 2. 3D spatial bus (full up to 3 m, silent at 18 m, lowpass when occluded by wall)
      const spatialGain = ctx.createGain();
      spatialGain.gain.value = 0;
      const spatialFilter = ctx.createBiquadFilter();
      spatialFilter.type = 'lowpass';
      spatialFilter.frequency.value = 20000;
      spatialFilter.Q.value = 0.7;
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'linear';
      panner.refDistance = SPATIAL_REF_DIST;
      panner.maxDistance = SPATIAL_MAX_DIST;
      panner.rolloffFactor = 1.0;

      // 3. Old radio bus (350–3000 Hz bandpass + light WaveShaper distortion)
      const radioGain = ctx.createGain();
      radioGain.gain.value = 0;
      const radioHp = ctx.createBiquadFilter();
      radioHp.type = 'highpass';
      radioHp.frequency.value = 350;
      radioHp.Q.value = 0.8;
      const radioLp = ctx.createBiquadFilter();
      radioLp.type = 'lowpass';
      radioLp.frequency.value = 3000;
      radioLp.Q.value = 1.2;
      const radioShaper = ctx.createWaveShaper();
      radioShaper.curve = this.radioCurve;
      radioShaper.oversample = '2x';

      source.connect(analyser);

      source.connect(cleanGain);
      cleanGain.connect(voiceBus);

      source.connect(spatialFilter);
      spatialFilter.connect(panner);
      panner.connect(spatialGain);
      spatialGain.connect(voiceBus);

      source.connect(radioHp);
      radioHp.connect(radioLp);
      radioLp.connect(radioShaper);
      radioShaper.connect(radioGain);
      radioGain.connect(voiceBus);

      entry.entrada = source;
      entry.reproductor = new Reproductor(ctx, source);
      entry.analyser = analyser;
      entry.cleanGain = cleanGain;
      entry.spatialGain = spatialGain;
      entry.spatialFilter = spatialFilter;
      entry.panner = panner;
      entry.radioGain = radioGain;
      entry.radioHp = radioHp;
      entry.radioLp = radioLp;
      entry.radioShaper = radioShaper;
      entry.rmsBuf = new Uint8Array(new ArrayBuffer(analyser.fftSize));
      entry.connectedAudio = true;
      this.conectarDirecta(entry, ctx);
    } catch {
      // AudioContext might still be suspended; retry on next frame once unlocked
    }
  }

  private conectarDirecta(entry: PeerEntry, ctx: AudioContext): void {
    if (!entry.remoteStream || !entry.entrada || entry.sourceNode) return;
    try {
      entry.sourceNode = ctx.createMediaStreamSource(entry.remoteStream);
      entry.sourceNode.connect(entry.entrada);
    } catch {
      entry.sourceNode = null;
    }
  }

  /** A estos no les llega nuestra voz directa, aunque aqui parezca que si. */
  public pidenRelevo(de: string[]): void {
    this.piden = new Set(de);
  }

  /** Voz de un companero que llego por el servidor. */
  public recibirRelevo(de: string, audio: Uint8Array): void {
    const entry = this.peers.get(de);
    if (!entry || this.mutedIds.has(de)) return;
    if (!entry.connectedAudio) this.connectPeerAudioGraph(entry);
    entry.reproductor?.poner(audio);
  }

  /** Avisa al servidor a quien reenviarle y enciende o apaga la captura. */
  private actualizarRelevo(): void {
    const para: string[] = [];
    for (const e of this.peers.values()) if (e.relevo) para.push(e.peerId);
    const clave = para.sort().join();
    if (clave !== this.relevoPara) {
      this.relevoPara = clave;
      this.sendRelevo?.(para);
      this.emitIfChanged(true);
    }
    const piden = [...this.piden].some((id) => this.peers.has(id));
    const hace = (para.length > 0 || piden) && this.micActive && this.localCompressor !== null && this.localCtx !== null;
    if (hace && !this.soltarCaptura) {
      const compuerta = new Compuerta();
      this.soltarCaptura = capturar(this.localCtx!, this.localCompressor!, (c) => {
        if (!this.transmitting) { this.previos.length = 0; return; }
        if (!compuerta.pasa(c, performance.now())) {
          this.previos.push(c);
          if (this.previos.length > CUADROS_PREVIOS) this.previos.shift();
          return;
        }
        for (const p of this.previos) this.sendAudio?.(p);
        this.previos.length = 0;
        this.sendAudio?.(c);
      });
    } else if (!hace && this.soltarCaptura) {
      this.soltarCaptura();
      this.soltarCaptura = null;
    }
  }

  private applyPeerRouteGains(entry: PeerEntry, mode: VoiceRouteMode): void {
    const ctx = this.audio.getAudioContext();
    if (!ctx || !entry.cleanGain || !entry.spatialGain || !entry.radioGain) {
      entry.routeMode = mode;
      return;
    }
    if (entry.routeMode === mode) return;
    entry.routeMode = mode;
    const now = ctx.currentTime;
    const targetClean = mode === 'clean' ? 1.0 : 0.0;
    const targetSpatial = mode === 'spatial' ? 1.0 : 0.0;
    const targetRadio = mode === 'radio' ? 0.92 : 0.0;

    entry.cleanGain.gain.cancelScheduledValues(now);
    entry.spatialGain.gain.cancelScheduledValues(now);
    entry.radioGain.gain.cancelScheduledValues(now);

    entry.cleanGain.gain.setTargetAtTime(targetClean, now, GAIN_RAMP_SEC / 3);
    entry.spatialGain.gain.setTargetAtTime(targetSpatial, now, GAIN_RAMP_SEC / 3);
    entry.radioGain.gain.setTargetAtTime(targetRadio, now, GAIN_RAMP_SEC / 3);

    if (mode !== 'radio' && entry.radioWasSpeaking) {
      entry.radioWasSpeaking = false;
      entry.radioSilenceSinceMs = 0;
    }
  }

  private resolveRouteMode(
    entry: PeerEntry,
    ctx: VoiceFrameContext,
    radioSet: Set<string>,
  ): { mode: VoiceRouteMode; headPos: Vec3Like | null } {
    if (this.mutedIds.has(entry.peerId)) return { mode: 'silent', headPos: null };
    const room = ctx.room;
    if (!room || !ctx.myId) return { mode: 'silent', headPos: null };
    const phase: RoomPhase = room.phase;

    if (phase === 'lobby' || phase === 'loading') {
      return { mode: 'clean', headPos: null };
    }
    if (phase === 'intro' || ctx.isWakeIntro || ctx.isPrologoWaiting) {
      return { mode: 'silent', headPos: null };
    }

    const peerInfo = room.players.find((p) => p.id === entry.peerId);
    const peerRole: PlayerRole = peerInfo?.role ?? 'rescatador';
    const myRole: PlayerRole = ctx.myRole ?? 'rescatador';

    // Capturado <-> Rescuer: strictly via radio channel (capturado can hear from anywhere in control room)
    if (myRole === 'capturado' && peerRole === 'rescatador') {
      return { mode: radioSet.has(entry.peerId) ? 'radio' : 'silent', headPos: null };
    }
    if (myRole === 'rescatador' && peerRole === 'capturado') {
      return { mode: radioSet.has(ctx.myId) ? 'radio' : 'silent', headPos: null };
    }

    // Rescuer <-> Rescuer: 3D spatial (< 18 m) takes priority over radio (no double audio)
    if (myRole === 'rescatador' && peerRole === 'rescatador') {
      const headPos = ctx.getRemoteHeadPos(entry.peerId);
      if (headPos && ctx.listenerPos) {
        const dist = Math.hypot(
          headPos.x - ctx.listenerPos.x,
          headPos.y - ctx.listenerPos.y,
          headPos.z - ctx.listenerPos.z,
        );
        if (dist < SPATIAL_MAX_DIST) {
          return { mode: 'spatial', headPos };
        }
      }
      if (radioSet.has(ctx.myId) && radioSet.has(entry.peerId)) {
        return { mode: 'radio', headPos: null };
      }
    }

    return { mode: 'silent', headPos: null };
  }

  public update(nowMs: number, frame: VoiceFrameContext): void {
    if (this.disposed) return;

    // 1. Compute whether local player can transmit right now
    const room = frame.room;
    const phase = room?.phase ?? null;
    const silencedPhase =
      phase === null || phase === 'intro' || frame.isWakeIntro || frame.isPrologoWaiting;
    const canTransmitNow =
      this.micActive &&
      !silencedPhase &&
      frame.windowFocused &&
      !frame.docHidden;
    const wantsTransmit = frame.voiceMode === 'open' || frame.pttHeld;
    const transmittingNow = canTransmitNow && wantsTransmit && this.pararPrueba === null;

    this.canTransmit = canTransmitNow;
    this.transmitting = transmittingNow;
    this.abrirMicrofono(transmittingNow);

    // Local speaking level (20 Hz)
    let anySpeaking = false;
    if (!transmittingNow) {
      this.medidor.reiniciar();
      this.nivelVoz = 0;
      this.speakingLocal = false;
    } else {
      if (nowMs - this.lastMedidaMs >= MEDIR_CADA_MS) {
        this.lastMedidaMs = nowMs;
        const crudo = this.medirDb();
        const db = crudo === null ? null : this.medidor.agregar(crudo);
        const { piso, normal } = this.calibracion ?? SIN_CALIBRAR;
        this.nivelVoz = db === null ? 0 : clasificarVoz(db, piso, normal);
        if (this.nivelVoz > 0) this.lastLocalSpeakingMs = nowMs;
        if (this.nivelVoz > this.nivelPendiente) this.nivelPendiente = this.nivelVoz;
      }
      this.speakingLocal = nowMs - this.lastLocalSpeakingMs <= SPEAKING_HOLD_MS;
      if (this.speakingLocal) anySpeaking = true;
    }

    // La voz como ruido del juego: el servidor pone la posicion y decide quien la oye
    if (phase !== 'playing' || !room?.vozAtraeMonstruos) {
      this.nivelPendiente = 0;
    } else if (this.nivelPendiente > 0 && nowMs - this.lastRuidoMs >= RUIDO_CADA_MS) {
      this.lastRuidoMs = nowMs;
      const nivel = this.nivelPendiente as 1 | 2 | 3;
      this.nivelPendiente = 0;
      this.sendRuido?.(nivel);
    }

    // 2. Update remote peer routing, 3D panner, wall muffling (4 Hz), and radio clicks
    const radioSet = new Set(frame.radioIds);
    const checkWalls = nowMs - this.lastWallCheckMs >= WALL_CHECK_INTERVAL_MS;
    if (checkWalls) this.lastWallCheckMs = nowMs;

    const audioCtx = this.audio.getAudioContext();
    const audioNow = audioCtx?.currentTime ?? 0;

    for (const entry of this.peers.values()) {
      if (entry.remoteStream && !entry.sourceNode) {
        this.connectPeerAudioGraph(entry);
      }
      if (!entry.relevo && entry.sinDirectaDesde > 0 && performance.now() - entry.sinDirectaDesde > ESPERA_DIRECTA_MS) {
        entry.relevo = true;
        this.connectPeerAudioGraph(entry);
      }

      const { mode, headPos } = this.resolveRouteMode(entry, frame, radioSet);
      this.applyPeerRouteGains(entry, mode);

      if (mode === 'spatial' && headPos && entry.panner && audioCtx) {
        if (entry.panner.positionX) {
          entry.panner.positionX.setTargetAtTime(headPos.x, audioNow, 0.04);
          entry.panner.positionY.setTargetAtTime(headPos.y, audioNow, 0.04);
          entry.panner.positionZ.setTargetAtTime(headPos.z, audioNow, 0.04);
        } else {
          entry.panner.setPosition(headPos.x, headPos.y, headPos.z);
        }

        if (checkWalls && frame.listenerPos) {
          entry.wallOccluded = frame.isWallBetween(frame.listenerPos, headPos);
        }
        if (entry.spatialFilter) {
          const targetCutoff = entry.wallOccluded ? 720 : 20000;
          entry.spatialFilter.frequency.setTargetAtTime(targetCutoff, audioNow, 0.06);
        }
      }

      // Remote speaking level (only when peer is actually audible)
      if (mode !== 'silent' && entry.analyser && entry.rmsBuf) {
        const rms = computeRmsFromTimeDomain(entry.analyser, entry.rmsBuf);
        if (rms >= SPEAKING_RMS_THRESHOLD) {
          entry.lastSpeakingMs = nowMs;
        }
        const nowSpeaking = nowMs - entry.lastSpeakingMs <= SPEAKING_HOLD_MS;
        entry.speaking = nowSpeaking;
        if (nowSpeaking) anySpeaking = true;

        if (mode === 'radio') {
          if (nowSpeaking && !entry.radioWasSpeaking) {
            entry.radioWasSpeaking = true;
            entry.radioSilenceSinceMs = 0;
            this.audio.playRadioClick('start');
          } else if (!nowSpeaking && entry.radioWasSpeaking) {
            if (entry.radioSilenceSinceMs === 0) {
              entry.radioSilenceSinceMs = nowMs;
            } else if (nowMs - entry.radioSilenceSinceMs >= RADIO_CLICK_END_HOLD_MS) {
              entry.radioWasSpeaking = false;
              entry.radioSilenceSinceMs = 0;
              this.audio.playRadioClick('end');
            }
          }
        }
      } else {
        entry.speaking = false;
      }
    }

    this.actualizarRelevo();

    // 3. Music ducking (25% quieter while anyone speaks, never ducks SFX/monsters)
    this.updateDucking(anySpeaking);

    // 4. Push UI snapshot only when state changed
    this.emitIfChanged();
  }

  private updateDucking(active: boolean): void {
    if (this.lastDucking === active) return;
    this.lastDucking = active;
    this.audio.setVoiceDucking(active);
  }

  private closePeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    this.peers.delete(peerId);

    if (entry.iceTimer !== null) {
      window.clearTimeout(entry.iceTimer);
      entry.iceTimer = null;
    }
    if (entry.disconnectRetryTimer !== null) {
      window.clearTimeout(entry.disconnectRetryTimer);
      entry.disconnectRetryTimer = null;
    }
    entry.pc.onicecandidate = null;
    entry.pc.ontrack = null;
    entry.pc.oniceconnectionstatechange = null;
    try {
      entry.pc.close();
    } catch {
      // Ignore
    }

    try {
      entry.sourceNode?.disconnect();
      entry.entrada?.disconnect();
      entry.cleanGain?.disconnect();
      entry.spatialGain?.disconnect();
      entry.spatialFilter?.disconnect();
      entry.panner?.disconnect();
      entry.radioGain?.disconnect();
      entry.radioHp?.disconnect();
      entry.radioLp?.disconnect();
      entry.radioShaper?.disconnect();
    } catch {
      // Ignore
    }

    try {
      entry.audioEl.srcObject = null;
      entry.audioEl.remove();
    } catch {
      // Ignore
    }
  }

  /** Closes all peer connections and stops the microphone (leaving room / returning to title). */
  public teardownRoom(): void {
    for (const peerId of Array.from(this.peers.keys())) {
      this.closePeer(peerId);
    }
    this.currentRoomCode = null;
    this.currentMyId = null;
    this.lastJoinSeq = null;
    this.relevoPara = '';
    this.signalChains.clear();
    this.mutedIds.clear();
    this.disableMic();
    this.voiceError = null;
    this.voiceNotice = null;
    this.updateDucking(false);
    this.emitIfChanged(true);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.teardownRoom();
    if (this.hiddenAudioContainer) {
      this.hiddenAudioContainer.remove();
      this.hiddenAudioContainer = null;
    }
  }
}
