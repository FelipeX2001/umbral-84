import type { SonidoPista } from '../../shared/guia';
import { anotarIntento, type CierrePartida } from '../../shared/cierre';
import { guardarTiempos, leerTiempos, type TiemposPartida } from '../../shared/tiempos';
import type { AccionArma, ArmasEstado } from '../../shared/armas';
import { CatModelId } from '../characters';
import {
  AccionPrologo,
  AccionPueblo,
  CapturedSecrets,
  ChatMessage,
  ClientMessage,
  DifficultyId,
  DoorSyncState,
  EstadoPrologo,
  EstadoPueblo,
  EventoPrologo,
  EventoLabCliente,
  EventoPuebloCliente,
  HeartId,
  IntroSyncState,
  isPlayerRole,
  MapBoxActionPayload,
  MapStashActionPayload,
  normalizeRoomCode,
  PlayerRole,
  PlayerSoundKind,
  PlayerStateSample,
  PROTOCOL_VERSION,
  PublicPuzzleState,
  PublicTornMapState,
  PuzzleActionPayload,
  RemotePlayerSnapshot,
  RoomSnapshot,
  ServerErrorCode,
  ServerMessage,
  TornMapEvent,
  VoiceSignalData,
  Zona,
  ZonaInicial,
  ZonaPartida,
} from '../../shared/protocol';
import { MonsterEvent, MonsterSnapshot } from '../../shared/monsterShared';
import type { AccionLab, EstadoLab } from '../assets/lab3d/labMision';
import type { GuardianSnapshot } from '../assets/lab3d/guardian';

const SESSION_STORAGE_KEY = 'umbral84_mp_reconnect_session';

interface StoredReconnectSession {
  code: string;
  reconnectToken: string;
}

function getDevPreferredRoleFromUrl(): PlayerRole | undefined {
  try {
    if (!import.meta.env?.DEV) return undefined;
    if (typeof window === 'undefined') return undefined;
    const params = new URLSearchParams(window.location.search);
    const rol = params.get('rol');
    return isPlayerRole(rol) ? rol : undefined;
  } catch {
    return undefined;
  }
}

function getDevInitialZonaFromUrl(): ZonaInicial | undefined {
  try {
    // Temporal: tambien en el juego publicado, para poder probar el pueblo desde cualquier equipo
    if (typeof window === 'undefined') return undefined;
    const params = new URLSearchParams(window.location.search);
    const zona = params.get('zona');
    return zona === 'bosque' || zona === 'pueblo' || zona === 'laboratorio' ? zona : undefined;
  } catch {
    return undefined;
  }
}

function loadStoredSession(): StoredReconnectSession | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredReconnectSession>;
    const code = normalizeRoomCode(parsed.code);
    if (!code || typeof parsed.reconnectToken !== 'string' || parsed.reconnectToken.length < 16) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return { code, reconnectToken: parsed.reconnectToken };
  } catch {
    return null;
  }
}

function saveStoredSession(code: string, reconnectToken: string): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ code, reconnectToken }),
    );
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
}

function clearStoredSession(): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'unavailable';

export interface MultiplayerVictoryInfo {
  elapsedSec: number;
  burnedHearts: HeartId[];
  /** Solo en el final del laboratorio: id de quien se quedo adentro, o null si cruzaron todos */
  laboratorio?: { atrapado: string | null };
}

export interface MultiplayerClientState {
  status: ConnectionStatus;
  playerId: string | null;
  myRole: PlayerRole | null;
  room: RoomSnapshot | null;
  prologoState: EstadoPrologo | null;
  puebloState: EstadoPueblo | null;
  labState: EstadoLab | null;
  puzzleState: PublicPuzzleState | null;
  tornMap: PublicTornMapState | null;
  capturedSecrets: CapturedSecrets | null;
  chatMessages: ChatMessage[];
  voiceRadioIds: string[];
  joinSeq: number;
  victory: MultiplayerVictoryInfo | null;
  savedSessionCode: string | null;
  pingMs: number | null;
  errorCode: ServerErrorCode | 'SERVER_UNAVAILABLE' | null;
  errorMessage: string | null;
  noticeMessage: string | null;
  /** hoja de "tan cerca": hasta donde llegaron cuando se acabo el tiempo */
  cierre: CierrePartida | null;
  /** ultima partida que se jugo siendo anfitrion */
  tiempos: TiemposPartida | null;
}

export interface LabInicioPayload {
  room: RoomSnapshot;
  spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
  playersState: Record<string, RemotePlayerSnapshot>;
  estado: EstadoLab;
  remainingSec: number;
  serverTime: number;
}

export interface MultiplayerEventHandlers {
  onStateChange?: (state: MultiplayerClientState) => void;
  onMatchLoading?: (payload: {
    room: RoomSnapshot;
    spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
    doors: DoorSyncState[];
    puzzleState?: PublicPuzzleState;
    tornMap?: PublicTornMapState;
    serverTime: number;
  }) => void;
  onMatchIntro?: (payload: {
    room: RoomSnapshot;
    intro: IntroSyncState;
    spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
    doors: DoorSyncState[];
    playersState: Record<string, RemotePlayerSnapshot>;
    puzzleState?: PublicPuzzleState;
    tornMap?: PublicTornMapState;
    serverTime: number;
  }) => void;
  onPrologoInicio?: (payload: {
    room: RoomSnapshot;
    posiciones: Record<string, { x: number; y: number; z: number; yaw: number }>;
    playersState: Record<string, RemotePlayerSnapshot>;
    estado: EstadoPrologo;
    serverTime: number;
  }) => void;
  onPrologoEstado?: (payload: {
    estado: EstadoPrologo;
    serverTime: number;
  }) => void;
  onPrologoEvento?: (payload: {
    evento: EventoPrologo;
    serverTime: number;
  }) => void;
  onMatchStarted?: (payload: {
    room: RoomSnapshot;
    spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
    doors: DoorSyncState[];
    hidingSpots: Record<string, string>;
    playersState: Record<string, RemotePlayerSnapshot>;
    puzzleState?: PublicPuzzleState;
    tornMap?: PublicTornMapState;
    remainingSec: number;
    serverTime: number;
  }) => void;
  onRejoinedIntro?: (payload: {
    room: RoomSnapshot;
    intro: IntroSyncState;
    spawn?: { x: number; y: number; z: number; yaw: number };
    doors: DoorSyncState[];
    playersState: Record<string, RemotePlayerSnapshot>;
    puzzleState?: PublicPuzzleState;
    tornMap?: PublicTornMapState;
    serverTime: number;
  }) => void;
  onRejoinedPrologo?: (payload: {
    room: RoomSnapshot;
    spawn?: { x: number; y: number; z: number; yaw: number };
    playersState: Record<string, RemotePlayerSnapshot>;
    serverTime: number;
  }) => void;
  onRejoinedMatch?: (payload: {
    room: RoomSnapshot;
    spawn?: { x: number; y: number; z: number; yaw: number };
    doors: DoorSyncState[];
    hidingSpots: Record<string, string>;
    playersState: Record<string, RemotePlayerSnapshot>;
    puzzleState?: PublicPuzzleState;
    tornMap?: PublicTornMapState;
    serverTime: number;
  }) => void;
  onZonaInicio?: (payload: {
    zona: ZonaPartida;
    room: RoomSnapshot;
    spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
    playersState: Record<string, RemotePlayerSnapshot>;
    estado: EstadoPueblo;
    remainingSec: number;
    serverTime: number;
  }) => void;
  onPuebloEstado?: (payload: {
    estado: EstadoPueblo;
    serverTime: number;
  }) => void;
  onPuebloEvento?: (payload: {
    evento: EventoPuebloCliente;
    serverTime: number;
  }) => void;
  onPuebloAviso?: (payload: {
    texto: string;
  }) => void;
  onLabInicio?: (payload: LabInicioPayload) => void;
  onLabEstado?: (estado: EstadoLab) => void;
  onLabEvento?: (evento: EventoLabCliente) => void;
  onLabAviso?: (texto: string) => void;
  onArmasEstado?: (estado: ArmasEstado) => void;
  onLabTraslado?: (payload: { motivo: 'montacargas' | 'control'; x: number; y: number; z: number; yaw: number }) => void;
  onWorldSnapshot?: (payload: {
    serverTime: number;
    remainingSec: number;
    players: Record<string, RemotePlayerSnapshot>;
    heartBurnProgress?: Record<HeartId, number>;
    monsters?: MonsterSnapshot[];
    vida?: number;
    guardian?: GuardianSnapshot;
  }) => void;
  onMonsterEvent?: (event: MonsterEvent) => void;
  onPlayerRespawn?: (payload: { x: number; y: number; z: number; yaw: number }) => void;
  onPista?: (p: { nivel: 1 | 2; texto: string; sonido?: SonidoPista; x?: number; y?: number; z?: number }) => void;
  onPlayerRespawnNotice?: (payload: { playerId: string; playerName: string }) => void;
  onPuzzleState?: (puzzleState: PublicPuzzleState, actorId?: string, event?: string) => void;
  onTornMapState?: (tornMap: PublicTornMapState, event?: TornMapEvent) => void;
  onMapMelodiaClue?: (payload: { zona: Zona; notes: number[] }) => void;
  onMapBoxFeedback?: (payload: { zona: Zona; ok: boolean }) => void;
  onMapBatteryGranted?: () => void;
  onCapturedSecrets?: (secrets: CapturedSecrets) => void;
  onHeartBurned?: (payload: {
    heartId: HeartId;
    burnedCount: number;
    heartsRequired: number;
    mainBarrierDown: boolean;
  }) => void;
  onMatchVictory?: (payload: {
    elapsedSec: number;
    burnedHearts: HeartId[];
    puzzleState: PublicPuzzleState;
  }) => void;
  onChatMessage?: (message: ChatMessage) => void;
  onDoorUpdated?: (door: DoorSyncState, actorId: string) => void;
  onHidingUpdated?: (spotId: string, occupiedBy: string | null) => void;
  onPosCorrection?: (x: number, y: number, z: number, reason: string) => void;
  onPlayerSound?: (payload: {
    playerId: string;
    catId: CatModelId;
    kind: PlayerSoundKind;
    x: number;
    y: number;
    z: number;
    radio?: boolean;
    on?: boolean;
  }) => void;
  onRoleChanged?: (payload: { room: RoomSnapshot; role: PlayerRole }) => void;
  onTimeUp?: (room: RoomSnapshot) => void;
  onMatchEnded?: (payload: {
    room: RoomSnapshot;
    reason: 'not_enough_players';
    message: string;
  }) => void;
  onVozSenal?: (payload: { de: string; datos: VoiceSignalData }) => void;
  onVozAudio?: (payload: { de: string; audio: Uint8Array }) => void;
  onVozCanales?: (radioIds: string[]) => void;
  onError?: (code: ServerErrorCode | 'SERVER_UNAVAILABLE', message: string) => void;
}

const BACKOFF_MS = [1000, 2000, 4000, 6000];
const PING_INTERVAL_MS = 2500;
/** El alojamiento corta cada conexion a los 5 minutos: se abre otra antes y se cambia sin salir de la partida. */
const RELEVO_MS = 3.5 * 60_000;
const RELEVO_ESPERA_MS = 8_000;
const RELEVO_REINTENTO_MS = 5_000;

export function mapErrorMessage(code: ServerErrorCode | 'SERVER_UNAVAILABLE', fallback?: string): string {
  switch (code) {
    case 'ROOM_FULL':
      return 'La sala está llena (máximo 5 jugadores).';
    case 'ROOM_NOT_FOUND':
      return 'No existe ninguna sala con ese código.';
    case 'CAT_TAKEN':
      return 'Ese gato ya está elegido por otro jugador.';
    case 'VERSION_MISMATCH':
      return 'Tu versión del juego es distinta a la del servidor. Recarga la página.';
    case 'NOT_HOST':
      return 'Solo el anfitrión puede realizar esa acción.';
    case 'NOT_ENOUGH_PLAYERS':
      return 'Se necesitan al menos 2 jugadores para iniciar.';
    case 'NOT_ALL_READY':
      return 'Todos los jugadores deben marcar "Estoy listo".';
    case 'RECONNECT_EXPIRED':
      return 'Tu cupo en la sala expiró tras 60 segundos.';
    case 'DOOR_BLOCKED':
      return 'Alguien está en el umbral de la puerta.';
    case 'DOOR_TOO_FAR':
      return 'Acércate más a la puerta.';
    case 'DOOR_LOCKED':
      return fallback || 'Puerta cerrada con llave.';
    case 'HIDING_OCCUPIED':
      return 'Ese escondite ya está ocupado.';
    case 'HIDING_TOO_FAR':
      return 'Acércate más para esconderte ahí.';
    case 'ACTION_TOO_FAR':
      return fallback || 'Acércate más para interactuar.';
    case 'ACTION_INVALID':
      return fallback || 'No puedes hacer esa acción ahora.';
    case 'WRONG_ROLE':
      return fallback || 'Tu rol no permite esta acción.';
    case 'CHAT_OUT_OF_RANGE':
      return fallback || 'Acércate a un poste telefónico o usa el walkie para escribir.';
    case 'RATE_LIMITED':
      return 'Demasiados envíos seguidos.';
    case 'CREATE_ROOM_COOLDOWN':
      return fallback || 'Espera 5 segundos antes de crear otra sala.';
    case 'MAX_ROOMS_REACHED':
      return fallback || 'El servidor alcanzó el máximo de 100 salas activas.';
    case 'SERVER_UNAVAILABLE':
      return 'Servidor no disponible. Reintentando conexión...';
    default:
      return fallback || 'No se pudo completar la operación.';
  }
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private status: ConnectionStatus = 'idle';
  private playerId: string | null = null;
  private reconnectToken: string | null = null;
  private room: RoomSnapshot | null = null;
  private prologoState: EstadoPrologo | null = null;
  private puebloState: EstadoPueblo | null = null;
  private labState: EstadoLab | null = null;
  private puzzleState: PublicPuzzleState | null = null;
  private tornMap: PublicTornMapState | null = null;
  private capturedSecrets: CapturedSecrets | null = null;
  private chatMessages: ChatMessage[] = [];
  private voiceRadioIds: string[] = [];
  private victory: MultiplayerVictoryInfo | null = null;
  private storedSession: StoredReconnectSession | null = loadStoredSession();
  private attemptingSavedResume = false;
  private pingMs: number | null = null;
  private serverClockOffsetMs = 0;
  private errorCode: ServerErrorCode | 'SERVER_UNAVAILABLE' | null = null;
  private errorMessage: string | null = null;
  private noticeMessage: string | null = null;
  private cierre: CierrePartida | null = null;
  private tiempos: TiemposPartida | null = leerTiempos();

  private pendingOpenMessages: ClientMessage[] = [];
  private stateSeq = 0;
  private joinSeq = 0;
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private manualClose = false;
  private relevoTimer: number | null = null;
  private relevoSocket: WebSocket | null = null;

  private readonly stateListeners = new Set<(state: MultiplayerClientState) => void>();
  private readonly eventListeners = new Set<MultiplayerEventHandlers>();

  private readonly handleOnline = (): void => {
    if (this.manualClose || !this.room || !this.reconnectToken) return;
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
      if (this.reconnectTimer !== null) {
        window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      this.reconnectAttempt = 0;
      this.ensureSocket();
    }
  };

  private readonly handleVisibilityChange = (): void => {
    if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendRaw({ type: 'ping', t: Date.now() });
    } else if (!this.manualClose && this.room && this.reconnectToken) {
      if (this.reconnectTimer !== null) {
        window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      this.reconnectAttempt = 0;
      this.ensureSocket();
    }
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private getWsUrl(): string {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  }

  private resolveMyRole(): PlayerRole | null {
    if (!this.room || !this.playerId) return null;
    const me = this.room.players.find((p) => p.id === this.playerId);
    return me?.role ?? null;
  }

  public getState(): MultiplayerClientState {
    return {
      status: this.status,
      playerId: this.playerId,
      myRole: this.resolveMyRole(),
      room: this.room,
      prologoState: this.prologoState,
      puebloState: this.puebloState,
      labState: this.labState,
      puzzleState: this.puzzleState,
      tornMap: this.tornMap,
      capturedSecrets: this.capturedSecrets,
      chatMessages: this.chatMessages,
      voiceRadioIds: this.voiceRadioIds,
      joinSeq: this.joinSeq,
      victory: this.victory,
      savedSessionCode: this.room ? null : (this.storedSession?.code ?? null),
      pingMs: this.pingMs,
      errorCode: this.errorCode,
      errorMessage: this.errorMessage,
      noticeMessage: this.noticeMessage,
      cierre: this.room?.phase === 'lobby' ? this.cierre : null,
      tiempos: this.tiempos,
    };
  }

  public getEstimatedServerTime(): number {
    return Date.now() + this.serverClockOffsetMs;
  }

  public isInActiveMatch(): boolean {
    return Boolean(this.room && this.room.phase === 'playing' && this.playerId);
  }

  public subscribeState(listener: (state: MultiplayerClientState) => void): () => void {
    this.stateListeners.add(listener);
    listener(this.getState());
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public addEventListener(handlers: MultiplayerEventHandlers): () => void {
    this.eventListeners.add(handlers);
    return () => {
      this.eventListeners.delete(handlers);
    };
  }

  public clearError(): void {
    if (this.errorCode || this.errorMessage || this.noticeMessage) {
      this.errorCode = null;
      this.errorMessage = null;
      this.noticeMessage = null;
      this.emitState();
    }
  }

  private emitState(): void {
    const snap = this.getState();
    for (const listener of this.stateListeners) {
      listener(snap);
    }
    for (const ev of this.eventListeners) {
      ev.onStateChange?.(snap);
    }
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private ensureSocket(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.manualClose = false;
    this.status = this.room ? 'reconnecting' : 'connecting';
    this.emitState();

    let socket: WebSocket;
    try {
      socket = new WebSocket(this.getWsUrl());
      socket.binaryType = 'arraybuffer';
    } catch {
      this.status = 'unavailable';
      this.errorCode = 'SERVER_UNAVAILABLE';
      this.errorMessage = mapErrorMessage('SERVER_UNAVAILABLE');
      this.emitState();
      this.scheduleReconnectIfInRoom();
      return;
    }

    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket) return;
      this.status = 'connected';
      this.reconnectAttempt = 0;
      if (this.errorCode === 'SERVER_UNAVAILABLE') {
        this.errorCode = null;
        this.errorMessage = null;
      }

      if (this.room && this.reconnectToken) {
        this.sendRaw({
          type: 'reconnect_room',
          version: PROTOCOL_VERSION,
          code: this.room.code,
          reconnectToken: this.reconnectToken,
        });
      }

      const queued = this.pendingOpenMessages.splice(0);
      for (const m of queued) {
        this.sendRaw(m);
      }

      this.startPingLoop();
      this.programarRelevo(RELEVO_MS);
      this.emitState();
    };

    this.atenderSocket(socket);
  }

  /** Lo que comparten la conexion inicial y las que la relevan. */
  private atenderSocket(socket: WebSocket): void {
    socket.onmessage = (event) => {
      if (this.ws !== socket) return;
      if (event.data instanceof ArrayBuffer) this.recibirVoz(event.data);
      if (typeof event.data !== 'string') return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(event.data) as ServerMessage;
      } catch {
        return;
      }
      this.handleServerMessage(msg);
    };

    socket.onerror = () => {
      if (this.ws !== socket) return;
      if (!this.manualClose) {
        this.errorCode = 'SERVER_UNAVAILABLE';
        this.errorMessage = mapErrorMessage('SERVER_UNAVAILABLE');
        this.emitState();
      }
    };

    socket.onclose = () => {
      if (this.ws !== socket) return;
      this.ws = null;
      if (this.pingTimer !== null) {
        window.clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      this.cancelarRelevo();
      this.pingMs = null;

      if (this.manualClose) {
        this.status = 'idle';
        this.emitState();
        return;
      }

      if (this.room && this.reconnectToken) {
        this.status = 'reconnecting';
        this.errorCode = 'SERVER_UNAVAILABLE';
        this.errorMessage = 'Conexión perdida. Reconectando a la sala...';
        this.emitState();
        this.scheduleReconnectIfInRoom();
      } else {
        this.status = 'unavailable';
        this.pendingOpenMessages.length = 0;
        if (!this.errorCode) {
          this.errorCode = 'SERVER_UNAVAILABLE';
          this.errorMessage = 'No se pudo conectar con el servidor.';
        }
        this.emitState();
      }
    };
  }

  private cancelarRelevo(): void {
    if (this.relevoTimer !== null) {
      window.clearTimeout(this.relevoTimer);
      this.relevoTimer = null;
    }
    const s = this.relevoSocket;
    this.relevoSocket = null;
    if (s) {
      s.onopen = s.onmessage = s.onerror = s.onclose = null;
      try {
        s.close();
      } catch {
        // Ignore
      }
    }
  }

  private programarRelevo(ms: number): void {
    this.cancelarRelevo();
    this.relevoTimer = window.setTimeout(() => {
      this.relevoTimer = null;
      this.relevar();
    }, ms);
  }

  /** Abre la conexion nueva mientras la vieja sigue viva. Si falla, reintenta; en el peor caso queda la reconexion normal. */
  private relevar(): void {
    const vieja = this.ws;
    if (this.manualClose || !vieja || vieja.readyState !== WebSocket.OPEN) return;
    if (!this.room || !this.reconnectToken) {
      this.programarRelevo(RELEVO_REINTENTO_MS);
      return;
    }
    const code = this.room.code;
    const reconnectToken = this.reconnectToken;
    let nueva: WebSocket;
    try {
      nueva = new WebSocket(this.getWsUrl());
      nueva.binaryType = 'arraybuffer';
    } catch {
      this.programarRelevo(RELEVO_REINTENTO_MS);
      return;
    }
    this.relevoSocket = nueva;
    const fallo = (): void => {
      if (this.relevoSocket === nueva) this.programarRelevo(RELEVO_REINTENTO_MS);
    };
    this.relevoTimer = window.setTimeout(fallo, RELEVO_ESPERA_MS);
    nueva.onerror = fallo;
    nueva.onclose = fallo;
    nueva.onopen = () => {
      nueva.send(JSON.stringify({ type: 'relevar_conexion', code, reconnectToken } satisfies ClientMessage));
    };
    nueva.onmessage = (event) => {
      if (this.relevoSocket !== nueva) return;
      let tipo = '';
      try {
        tipo = (JSON.parse(String(event.data)) as ServerMessage).type;
      } catch {
        // Se trata como fallo
      }
      if (tipo !== 'conexion_relevada' && tipo !== 'error') return;
      if (tipo === 'error' || this.ws !== vieja || this.room?.code !== code) {
        fallo();
        return;
      }
      this.relevoSocket = null;
      this.ws = nueva;
      this.atenderSocket(nueva);
      this.programarRelevo(RELEVO_MS);
      // La vieja termina de entregar lo que ya venia en camino y se cierra sola
      vieja.onclose = null;
      vieja.onerror = null;
      vieja.onmessage = (ev) => {
        if (typeof ev.data !== 'string' || this.ws !== nueva) return;
        try {
          this.handleServerMessage(JSON.parse(ev.data) as ServerMessage);
        } catch {
          // Ignore
        }
      };
      window.setTimeout(() => vieja.close(), 1500);
    };
  }

  private scheduleReconnectIfInRoom(): void {
    if (this.manualClose || !this.room || !this.reconnectToken) return;
    if (this.reconnectTimer !== null) return;
    const delay = BACKOFF_MS[Math.min(this.reconnectAttempt, BACKOFF_MS.length - 1)];
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manualClose && this.room && this.reconnectToken) {
        this.ensureSocket();
      }
    }, delay);
  }

  private startPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
    }
    this.sendRaw({ type: 'ping', t: Date.now() });
    this.pingTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.sendRaw({ type: 'ping', t: Date.now() });
      }
    }, PING_INTERVAL_MS);
  }

  private sendRaw(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private sendOrQueue(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      return;
    }
    this.pendingOpenMessages.push(msg);
    this.ensureSocket();
  }

  private handleServerMessage(msg: ServerMessage): void {
    switch (msg.type) {
      case 'pong': {
        const now = Date.now();
        const rtt = Math.max(0, now - msg.t);
        this.pingMs = this.pingMs === null ? rtt : Math.round(this.pingMs * 0.65 + rtt * 0.35);
        const estimatedOffset = msg.serverTime + rtt * 0.5 - now;
        this.serverClockOffsetMs =
          this.serverClockOffsetMs === 0
            ? estimatedOffset
            : this.serverClockOffsetMs * 0.8 + estimatedOffset * 0.2;
        this.emitState();
        return;
      }

      case 'room_joined': {
        this.playerId = msg.playerId;
        this.reconnectToken = msg.reconnectToken;
        this.room = msg.room;
        if (msg.room.phase !== 'prologo') {
          this.prologoState = null;
        }
        if (msg.room.zona !== 'pueblo') this.puebloState = null;
        if (msg.room.zona !== 'laboratorio') this.labState = null;
        this.puzzleState = msg.puzzleState ?? null;
        this.tornMap = msg.tornMap ?? null;
        this.capturedSecrets = msg.capturedSecrets ?? null;
        this.chatMessages = msg.chatHistory ? [...msg.chatHistory] : [];
        this.victory = msg.puzzleState?.matchVictory
          ? { elapsedSec: 0, burnedHearts: [...msg.puzzleState.burnedHearts] }
          : null;
        this.attemptingSavedResume = false;
        this.storedSession = { code: msg.room.code, reconnectToken: msg.reconnectToken };
        saveStoredSession(msg.room.code, msg.reconnectToken);
        this.errorCode = null;
        this.errorMessage = null;
        this.noticeMessage = null;
        this.serverClockOffsetMs = msg.serverTime - Date.now();
        this.joinSeq += 1;
        this.emitState();

        if (msg.room.phase === 'loading') {
          const spawns: Record<string, { x: number; y: number; z: number; yaw: number }> = {};
          for (const [pid, st] of Object.entries(msg.playersState)) {
            spawns[pid] = { x: st.x, y: st.y, z: st.z, yaw: st.yaw };
          }
          if (msg.spawn) {
            spawns[msg.playerId] = msg.spawn;
          }
          for (const ev of this.eventListeners) {
            ev.onMatchLoading?.({
              room: msg.room,
              spawns,
              doors: msg.doors,
              puzzleState: msg.puzzleState,
              tornMap: msg.tornMap,
              serverTime: msg.serverTime,
            });
          }
        } else if (msg.room.phase === 'intro' && msg.room.intro) {
          for (const ev of this.eventListeners) {
            ev.onRejoinedIntro?.({
              room: msg.room,
              intro: msg.room.intro,
              spawn: msg.spawn,
              doors: msg.doors,
              playersState: msg.playersState,
              puzzleState: msg.puzzleState,
              tornMap: msg.tornMap,
              serverTime: msg.serverTime,
            });
          }
        } else if (msg.room.phase === 'prologo') {
          for (const ev of this.eventListeners) {
            ev.onRejoinedPrologo?.({
              room: msg.room,
              spawn: msg.spawn,
              playersState: msg.playersState,
              serverTime: msg.serverTime,
            });
          }
        } else if (msg.room.phase === 'playing') {
          // When reconnecting/late-joining mid-town, the server immediately sends `zona_inicio`.
          // Do not trigger the forest preload flow in that case. El laboratorio hace lo mismo con `laboratorio_inicio`.
          if (msg.room.zona === 'bosque') {
            for (const ev of this.eventListeners) {
              ev.onRejoinedMatch?.({
                room: msg.room,
                spawn: msg.spawn,
                doors: msg.doors,
                hidingSpots: msg.hidingSpots ?? {},
                playersState: msg.playersState,
                puzzleState: msg.puzzleState,
                tornMap: msg.tornMap,
                serverTime: msg.serverTime,
              });
            }
          }
        }
        return;
      }

      case 'room_state': {
        const wasInSession =
          this.room?.phase === 'playing' ||
          this.room?.phase === 'intro' ||
          this.room?.phase === 'prologo';
        this.room = msg.room;
        if (msg.room.phase !== 'prologo') {
          this.prologoState = null;
        }
        if (msg.room.zona !== 'pueblo') this.puebloState = null;
        if (msg.room.zona !== 'laboratorio') this.labState = null;
        if (msg.room.phase === 'lobby' && wasInSession) {
          this.puebloState = null;
          this.labState = null;
          this.puzzleState = null;
          this.tornMap = null;
          this.capturedSecrets = null;
          this.chatMessages = [];
          this.voiceRadioIds = [];
          this.victory = null;
        }
        this.emitState();
        return;
      }

      case 'match_loading': {
        this.room = msg.room;
        this.prologoState = null;
        this.puebloState = null;
        this.labState = null;
        this.puzzleState = msg.puzzleState ?? null;
        this.tornMap = msg.tornMap ?? null;
        this.capturedSecrets = msg.capturedSecrets ?? null;
        this.chatMessages = msg.chatHistory ? [...msg.chatHistory] : [];
        this.victory = null;
        this.errorCode = null;
        this.errorMessage = null;
        this.noticeMessage = null;
        this.stateSeq = 0;
        this.serverClockOffsetMs = msg.serverTime - Date.now();
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onMatchLoading?.({
            room: msg.room,
            spawns: msg.spawns,
            doors: msg.doors,
            puzzleState: msg.puzzleState,
            tornMap: msg.tornMap,
            serverTime: msg.serverTime,
          });
        }
        return;
      }

      case 'match_intro': {
        this.room = msg.room;
        this.prologoState = null;
        this.puebloState = null;
        this.labState = null;
        if (msg.puzzleState) this.puzzleState = msg.puzzleState;
        if (msg.tornMap) this.tornMap = msg.tornMap;
        this.victory = null;
        this.errorCode = null;
        this.errorMessage = null;
        this.noticeMessage = null;
        this.stateSeq = 0;
        this.serverClockOffsetMs = msg.serverTime - Date.now();
        const intro: IntroSyncState = msg.room.intro ?? {
          startedAt: msg.introStartedAt,
          durationSec: msg.durationSec,
          capturedPlayerId: msg.capturedPlayerId,
          cast: msg.cast,
          skipVoterIds: [],
          skipEligibleCount: msg.room.players.filter((p) => p.connected && p.loaded).length,
        };
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onMatchIntro?.({
            room: msg.room,
            intro,
            spawns: msg.spawns,
            doors: msg.doors,
            playersState: msg.playersState,
            puzzleState: msg.puzzleState,
            tornMap: msg.tornMap,
            serverTime: msg.serverTime,
          });
        }
        return;
      }

      case 'prologo_inicio': {
        this.room = msg.room;
        this.prologoState = msg.estado;
        this.puebloState = null;
        this.labState = null;
        this.errorCode = null;
        this.errorMessage = null;
        this.noticeMessage = null;
        this.stateSeq = 0;
        this.serverClockOffsetMs = msg.serverTime - Date.now();
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onPrologoInicio?.({
            room: msg.room,
            posiciones: msg.posiciones,
            playersState: msg.playersState,
            estado: msg.estado,
            serverTime: msg.serverTime,
          });
        }
        return;
      }

      case 'prologo_estado': {
        this.prologoState = msg.estado;
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onPrologoEstado?.({
            estado: msg.estado,
            serverTime: msg.serverTime,
          });
        }
        return;
      }

      case 'prologo_evento': {
        for (const ev of this.eventListeners) {
          ev.onPrologoEvento?.({
            evento: msg.evento,
            serverTime: msg.serverTime,
          });
        }
        return;
      }

      case 'match_started': {
        this.room = msg.room;
        this.prologoState = null;
        this.puebloState = null;
        this.labState = null;
        if (msg.puzzleState) this.puzzleState = msg.puzzleState;
        if (msg.tornMap) this.tornMap = msg.tornMap;
        if (msg.capturedSecrets !== undefined) this.capturedSecrets = msg.capturedSecrets;
        if (msg.chatHistory) this.chatMessages = [...msg.chatHistory];
        this.errorCode = null;
        this.errorMessage = null;
        this.noticeMessage = null;
        this.stateSeq = 0;
        this.serverClockOffsetMs = msg.serverTime - Date.now();
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onMatchStarted?.({
            room: msg.room,
            spawns: msg.spawns,
            doors: msg.doors,
            hidingSpots: msg.hidingSpots ?? {},
            playersState: msg.playersState,
            puzzleState: msg.puzzleState,
            tornMap: msg.tornMap,
            remainingSec: msg.remainingSec,
            serverTime: msg.serverTime,
          });
        }
        return;
      }

      case 'zona_inicio': {
        this.room = msg.room;
        this.prologoState = null;
        this.puebloState = msg.estado;
        this.errorCode = null;
        this.errorMessage = null;
        this.noticeMessage = null;
        this.stateSeq = 0;
        this.serverClockOffsetMs = msg.serverTime - Date.now();
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onZonaInicio?.({
            zona: msg.zona,
            room: msg.room,
            spawns: msg.spawns,
            playersState: msg.playersState,
            estado: msg.estado,
            remainingSec: msg.remainingSec,
            serverTime: msg.serverTime,
          });
        }
        return;
      }

      case 'pueblo_estado': {
        this.puebloState = msg.estado;
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onPuebloEstado?.({
            estado: msg.estado,
            serverTime: msg.serverTime,
          });
        }
        return;
      }

      case 'pueblo_evento': {
        for (const ev of this.eventListeners) {
          ev.onPuebloEvento?.({
            evento: msg.evento,
            serverTime: msg.serverTime,
          });
        }
        return;
      }

      case 'pista': {
        for (const ev of this.eventListeners) ev.onPista?.(msg);
        return;
      }

      case 'pueblo_aviso': {
        for (const ev of this.eventListeners) {
          ev.onPuebloAviso?.({
            texto: msg.texto,
          });
        }
        return;
      }

      case 'laboratorio_inicio': {
        this.room = msg.room;
        this.prologoState = null;
        this.puebloState = null;
        this.labState = msg.estado;
        this.errorCode = null;
        this.errorMessage = null;
        this.noticeMessage = null;
        this.stateSeq = 0;
        this.serverClockOffsetMs = msg.serverTime - Date.now();
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onLabInicio?.({
            room: msg.room,
            spawns: msg.spawns,
            playersState: msg.playersState,
            estado: msg.estado,
            remainingSec: msg.remainingSec,
            serverTime: msg.serverTime,
          });
        }
        return;
      }

      case 'laboratorio_estado': {
        this.labState = msg.estado;
        this.emitState();
        for (const ev of this.eventListeners) ev.onLabEstado?.(msg.estado);
        return;
      }

      case 'laboratorio_evento': {
        for (const ev of this.eventListeners) ev.onLabEvento?.(msg.evento);
        return;
      }

      case 'armas_estado': {
        for (const ev of this.eventListeners) ev.onArmasEstado?.(msg.estado);
        return;
      }

      case 'laboratorio_aviso': {
        for (const ev of this.eventListeners) ev.onLabAviso?.(msg.texto);
        return;
      }

      case 'laboratorio_traslado': {
        for (const ev of this.eventListeners) {
          ev.onLabTraslado?.({ motivo: msg.motivo, x: msg.x, y: msg.y, z: msg.z, yaw: msg.yaw });
        }
        return;
      }

      case 'world_snapshot': {
        if (this.room) {
          this.room = { ...this.room, remainingSec: msg.remainingSec };
        }
        if (this.puzzleState && msg.heartBurnProgress) {
          this.puzzleState = {
            ...this.puzzleState,
            heartBurnProgress: msg.heartBurnProgress,
          };
        }
        for (const ev of this.eventListeners) {
          ev.onWorldSnapshot?.({
            serverTime: msg.serverTime,
            remainingSec: msg.remainingSec,
            players: msg.players,
            heartBurnProgress: msg.heartBurnProgress,
            monsters: msg.monsters,
            vida: msg.vida,
            guardian: msg.guardian,
          });
        }
        return;
      }

      case 'monster_event': {
        for (const ev of this.eventListeners) {
          ev.onMonsterEvent?.(msg.event);
        }
        return;
      }

      case 'player_respawn': {
        for (const ev of this.eventListeners) {
          ev.onPlayerRespawn?.({
            x: msg.x,
            y: msg.y,
            z: msg.z,
            yaw: msg.yaw,
          });
        }
        return;
      }

      case 'player_respawn_notice': {
        for (const ev of this.eventListeners) {
          ev.onPlayerRespawnNotice?.({
            playerId: msg.playerId,
            playerName: msg.playerName,
          });
        }
        return;
      }

      case 'puzzle_state': {
        this.puzzleState = msg.puzzleState;
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onPuzzleState?.(msg.puzzleState, msg.actorId, msg.event);
        }
        return;
      }

      case 'torn_map_state': {
        this.tornMap = msg.tornMap;
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onTornMapState?.(msg.tornMap, msg.event);
        }
        return;
      }

      case 'map_melodia_clue': {
        for (const ev of this.eventListeners) {
          ev.onMapMelodiaClue?.({ zona: msg.zona, notes: msg.notes });
        }
        return;
      }

      case 'map_box_feedback': {
        for (const ev of this.eventListeners) {
          ev.onMapBoxFeedback?.({ zona: msg.zona, ok: msg.ok });
        }
        return;
      }

      case 'map_battery_granted': {
        for (const ev of this.eventListeners) {
          ev.onMapBatteryGranted?.();
        }
        return;
      }

      case 'captured_secrets': {
        this.capturedSecrets = msg.secrets;
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onCapturedSecrets?.(msg.secrets);
        }
        return;
      }

      case 'heart_burned': {
        for (const ev of this.eventListeners) {
          ev.onHeartBurned?.({
            heartId: msg.heartId,
            burnedCount: msg.burnedCount,
            heartsRequired: msg.heartsRequired,
            mainBarrierDown: msg.mainBarrierDown,
          });
        }
        return;
      }

      case 'match_victory': {
        this.puzzleState = msg.puzzleState;
        this.victory = {
          elapsedSec: msg.elapsedSec,
          burnedHearts: [...msg.burnedHearts],
          ...(msg.laboratorio ? { laboratorio: msg.laboratorio } : {}),
        };
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onMatchVictory?.({
            elapsedSec: msg.elapsedSec,
            burnedHearts: msg.burnedHearts,
            puzzleState: msg.puzzleState,
          });
        }
        return;
      }

      case 'chat_message': {
        this.chatMessages = [...this.chatMessages.slice(-59), msg.message];
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onChatMessage?.(msg.message);
        }
        return;
      }

      case 'door_updated': {
        for (const ev of this.eventListeners) {
          ev.onDoorUpdated?.(msg.door, msg.actorId);
        }
        return;
      }

      case 'hiding_updated': {
        for (const ev of this.eventListeners) {
          ev.onHidingUpdated?.(msg.spotId, msg.occupiedBy);
        }
        return;
      }

      case 'pos_correction': {
        for (const ev of this.eventListeners) {
          ev.onPosCorrection?.(msg.x, msg.y, msg.z, msg.reason);
        }
        return;
      }

      case 'player_sound': {
        for (const ev of this.eventListeners) {
          ev.onPlayerSound?.({
            playerId: msg.playerId,
            catId: msg.catId,
            kind: msg.kind,
            x: msg.x,
            y: msg.y,
            z: msg.z,
            radio: msg.radio,
            on: msg.on,
          });
        }
        return;
      }

      case 'voz_senal': {
        for (const ev of this.eventListeners) {
          ev.onVozSenal?.({ de: msg.de, datos: msg.datos });
        }
        return;
      }

      case 'voz_canales': {
        this.voiceRadioIds = [...msg.radio];
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onVozCanales?.(this.voiceRadioIds);
        }
        return;
      }

      case 'role_changed': {
        this.room = msg.room;
        this.capturedSecrets = msg.capturedSecrets ?? null;
        if (msg.role === 'capturado' && msg.chatHistory) {
          this.chatMessages = [...msg.chatHistory];
        } else if (msg.role !== 'capturado') {
          this.chatMessages = [];
        }
        this.serverClockOffsetMs = msg.serverTime - Date.now();
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onRoleChanged?.({ room: msg.room, role: msg.role });
        }
        return;
      }

      case 'tiempos': {
        this.tiempos = guardarTiempos(msg.tiempos);
        this.emitState();
        return;
      }

      case 'time_up': {
        this.room = msg.room;
        this.prologoState = null;
        this.puebloState = null;
        this.labState = null;
        this.puzzleState = null;
        this.tornMap = null;
        this.capturedSecrets = null;
        this.chatMessages = [];
        this.voiceRadioIds = [];
        this.victory = null;
        this.noticeMessage = null;
        this.cierre = anotarIntento(msg.cierre);
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onTimeUp?.(msg.room);
        }
        return;
      }

      case 'match_ended': {
        this.room = msg.room;
        this.prologoState = null;
        this.puebloState = null;
        this.labState = null;
        this.puzzleState = null;
        this.tornMap = null;
        this.capturedSecrets = null;
        this.chatMessages = [];
        this.voiceRadioIds = [];
        this.victory = null;
        this.noticeMessage = msg.message;
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onMatchEnded?.({
            room: msg.room,
            reason: msg.reason,
            message: msg.message,
          });
        }
        return;
      }

      case 'error': {
        const text = mapErrorMessage(msg.code, msg.message);
        const shouldClearStored =
          msg.code === 'RECONNECT_EXPIRED' ||
          (msg.code === 'ROOM_NOT_FOUND' && (Boolean(this.room) || this.attemptingSavedResume));

        if (shouldClearStored) {
          this.room = null;
          this.playerId = null;
          this.reconnectToken = null;
          this.prologoState = null;
          this.puebloState = null;
          this.labState = null;
          this.puzzleState = null;
          this.tornMap = null;
          this.capturedSecrets = null;
          this.chatMessages = [];
          this.victory = null;
          this.storedSession = null;
          this.attemptingSavedResume = false;
          clearStoredSession();
        }
        this.errorCode = msg.code;
        this.errorMessage = text;
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onError?.(msg.code, text);
        }
        return;
      }
    }
  }

  public createRoom(
    name: string,
    catId?: CatModelId,
    difficulty: DifficultyId = 'normal',
    zonaInicialArg?: ZonaInicial,
  ): void {
    this.clearError();
    this.room = null;
    this.playerId = null;
    this.reconnectToken = null;
    this.prologoState = null;
    this.puebloState = null;
    this.labState = null;
    this.puzzleState = null;
    this.tornMap = null;
    this.capturedSecrets = null;
    this.chatMessages = [];
    this.victory = null;
    this.pendingOpenMessages.length = 0;
    const preferredRole = getDevPreferredRoleFromUrl();
    const zonaInicial = zonaInicialArg ?? getDevInitialZonaFromUrl();
    this.sendOrQueue({
      type: 'create_room',
      version: PROTOCOL_VERSION,
      name,
      catId,
      difficulty,
      ...(preferredRole ? { preferredRole } : {}),
      ...(zonaInicial ? { zonaInicial } : {}),
    });
  }

  public joinRoom(code: string, name: string, catId?: CatModelId): void {
    this.clearError();
    this.room = null;
    this.playerId = null;
    this.reconnectToken = null;
    this.prologoState = null;
    this.puebloState = null;
    this.labState = null;
    this.puzzleState = null;
    this.tornMap = null;
    this.capturedSecrets = null;
    this.chatMessages = [];
    this.victory = null;
    this.pendingOpenMessages.length = 0;
    const preferredRole = getDevPreferredRoleFromUrl();
    this.sendOrQueue({
      type: 'join_room',
      version: PROTOCOL_VERSION,
      code: code.trim().toUpperCase(),
      name,
      catId,
      ...(preferredRole ? { preferredRole } : {}),
    });
  }

  public resumeSavedSession(): boolean {
    const saved = this.storedSession ?? loadStoredSession();
    if (!saved) return false;
    this.storedSession = saved;
    this.clearError();
    this.room = null;
    this.playerId = null;
    this.reconnectToken = null;
    this.prologoState = null;
    this.puebloState = null;
    this.labState = null;
    this.attemptingSavedResume = true;
    this.pendingOpenMessages.length = 0;
    this.sendOrQueue({
      type: 'reconnect_room',
      version: PROTOCOL_VERSION,
      code: saved.code,
      reconnectToken: saved.reconnectToken,
    });
    return true;
  }

  public discardSavedSession(): void {
    this.storedSession = null;
    this.attemptingSavedResume = false;
    clearStoredSession();
    this.emitState();
  }

  public leaveRoom(): void {
    this.clearTimers();
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.room) {
      this.sendRaw({ type: 'leave_room' });
    }
    this.room = null;
    this.playerId = null;
    this.reconnectToken = null;
    this.prologoState = null;
    this.puebloState = null;
    this.labState = null;
    this.puzzleState = null;
    this.tornMap = null;
    this.capturedSecrets = null;
    this.chatMessages = [];
    this.voiceRadioIds = [];
    this.victory = null;
    this.storedSession = null;
    this.attemptingSavedResume = false;
    clearStoredSession();
    this.errorCode = null;
    this.errorMessage = null;
    this.noticeMessage = null;
    this.emitState();
  }

  public selectCat(catId: CatModelId): void {
    this.sendRaw({ type: 'select_cat', catId });
  }

  public setName(name: string): void {
    this.sendRaw({ type: 'set_name', name });
  }

  public cerrarCierre(): void {
    this.cierre = null;
    this.emitState();
  }

  public setReady(ready: boolean): void {
    this.sendRaw({ type: 'set_ready', ready });
  }

  public setDifficulty(difficulty: DifficultyId): void {
    this.sendRaw({ type: 'set_difficulty', difficulty });
  }

  public setZonaInicial(zona: ZonaInicial): void {
    this.sendRaw({ type: 'set_zona_inicial', zona });
  }

  public setVozMonstruos(activa: boolean): void {
    this.sendRaw({ type: 'set_voz_monstruos', activa });
  }

  public startMatch(): void {
    this.cierre = null;
    this.clearError();
    this.sendRaw({ type: 'start_match' });
  }

  public returnToLobby(): void {
    this.clearError();
    this.sendRaw({ type: 'return_to_lobby' });
  }

  public sendMapLoaded(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room) {
      return;
    }
    if (
      this.room.phase !== 'loading' &&
      this.room.phase !== 'intro' &&
      this.room.phase !== 'prologo' &&
      this.room.phase !== 'playing'
    ) {
      return;
    }
    this.sendRaw({ type: 'map_loaded' });
  }

  public voteSkipIntro(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room) {
      return;
    }
    if (this.room.phase !== 'intro' && this.room.phase !== 'prologo') {
      return;
    }
    this.sendRaw({ type: 'vote_skip_intro' });
  }

  public sendPlayerState(state: PlayerStateSample): void {
    if (
      !this.ws ||
      this.ws.readyState !== WebSocket.OPEN ||
      !this.room ||
      (this.room.phase !== 'playing' && this.room.phase !== 'prologo')
    ) {
      return;
    }
    this.stateSeq += 1;
    this.sendRaw({
      type: 'player_state',
      seq: this.stateSeq,
      state,
    });
  }

  public sendPrologoAccion(accion: AccionPrologo): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || this.room.phase !== 'prologo') {
      return;
    }
    this.sendRaw({ type: 'prologo_accion', accion });
  }

  public sendZonaLista(zona: ZonaPartida): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || this.room.phase !== 'playing') {
      return;
    }
    this.sendRaw({ type: 'zona_lista', zona });
  }

  public sendPuebloAccion(accion: AccionPueblo): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || this.room.phase !== 'playing') {
      return;
    }
    this.sendRaw({ type: 'pueblo_accion', accion });
  }

  public sendArmaAccion(accion: AccionArma): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || this.room.phase !== 'playing') return;
    this.sendRaw({ type: 'arma_accion', accion });
  }

  public sendLabAccion(accion: AccionLab): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || this.room.phase !== 'playing') {
      return;
    }
    this.sendRaw({ type: 'laboratorio_accion', accion });
  }

  public sendLabCamara(id: string | null): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || this.room.phase !== 'playing') {
      return;
    }
    this.sendRaw({ type: 'laboratorio_camara', id });
  }

  public sendToggleDoor(objectId: string, nodeName: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || this.room.phase !== 'playing') {
      return;
    }
    this.sendRaw({ type: 'toggle_door', objectId, nodeName });
  }

  public sendEnterHiding(spotId: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || this.room.phase !== 'playing') {
      return;
    }
    this.sendRaw({ type: 'enter_hiding', spotId });
  }

  public sendExitHiding(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || this.room.phase !== 'playing') {
      return;
    }
    this.sendRaw({ type: 'exit_hiding' });
  }

  public sendPuzzleAction(payload: PuzzleActionPayload): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || this.room.phase !== 'playing') {
      return;
    }
    this.sendRaw({ type: 'puzzle_action', payload });
  }

  public sendMapBoxAction(payload: MapBoxActionPayload): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || this.room.phase !== 'playing') {
      return;
    }
    this.sendRaw({ type: 'map_box_action', payload });
  }

  public sendMapStashAction(payload: MapStashActionPayload): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || this.room.phase !== 'playing') {
      return;
    }
    this.sendRaw({ type: 'map_stash_action', payload });
  }

  public sendMapSetMark(u: number, v: number): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || this.room.phase !== 'playing') {
      return;
    }
    this.sendRaw({ type: 'map_set_mark', u, v });
  }

  public sendChat(text: string): void {
    if (
      !this.ws ||
      this.ws.readyState !== WebSocket.OPEN ||
      !this.room ||
      (this.room.phase !== 'playing' && this.room.phase !== 'prologo')
    ) {
      return;
    }
    this.sendRaw({ type: 'send_chat', text });
  }

  public sendPlayerSound(kind: PlayerSoundKind, opts?: { on?: boolean }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || (this.room.phase !== 'playing' && this.room.phase !== 'prologo')) {
      return;
    }
    this.sendRaw({
      type: 'player_sound',
      kind,
      on: opts?.on,
    });
  }

  public sendVozEstado(activa: boolean): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room) {
      return;
    }
    this.sendRaw({ type: 'voz_estado', activa });
  }

  /** Voz que llego por el servidor: [largo del id][id][audio] */
  private recibirVoz(datos: ArrayBuffer): void {
    const b = new Uint8Array(datos), n = b[0] ?? 0;
    if (b.length <= n + 1) return;
    const de = new TextDecoder().decode(b.subarray(1, n + 1)), audio = b.subarray(n + 1);
    for (const ev of this.eventListeners) ev.onVozAudio?.({ de, audio });
  }

  public sendVozRelevo(para: string[]): void {
    this.sendRaw({ type: 'voz_relevo', para });
  }

  public sendVozAudio(audio: Uint8Array<ArrayBuffer>): void {
    if (this.ws?.readyState === WebSocket.OPEN && this.ws.bufferedAmount < 48_000) this.ws.send(audio);
  }

  public sendVozRuido(nivel: 1 | 2 | 3): void {
    if (
      !this.ws ||
      this.ws.readyState !== WebSocket.OPEN ||
      !this.room ||
      this.room.phase !== 'playing'
    ) {
      return;
    }
    this.sendRaw({ type: 'voz_ruido', nivel });
  }

  public sendVozSenal(para: string, datos: VoiceSignalData): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room) {
      return;
    }
    this.sendRaw({ type: 'voz_senal', para, datos });
  }

  public disconnect(): void {
    this.manualClose = true;
    this.cancelarRelevo();
    this.clearTimers();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.room = null;
    this.playerId = null;
    this.reconnectToken = null;
    this.prologoState = null;
    this.puebloState = null;
    this.labState = null;
    this.puzzleState = null;
    this.tornMap = null;
    this.capturedSecrets = null;
    this.chatMessages = [];
    this.voiceRadioIds = [];
    this.victory = null;
    this.pingMs = null;
    this.status = 'idle';
    this.emitState();
  }
}
