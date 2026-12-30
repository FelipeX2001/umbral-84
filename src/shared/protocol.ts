import type { SonidoPista } from './guia';
import type { TiemposPartida } from './tiempos';
import type { CierrePartida } from './cierre';
import { CatModelId, isCatModelId } from '../game/characters';
import type { SignoMapa, Zona } from '../game/assets/forest3d/forestMap';
import type { AccionPrologo, EstadoPrologo, EventoPrologo } from '../game/assets/prologue3d/prologo';
import type { AccionPueblo, EstadoPueblo, EventoPueblo } from '../game/assets/town3d/townMision';
import type { AccionLab, EstadoLab, EventoLab } from '../game/assets/lab3d/labMision';
import type { GuardianSnapshot } from '../game/assets/lab3d/guardian';
import type { AccionArma, ArmaId, ArmasEstado } from './armas';

export type EventoPuebloCliente = Exclude<EventoPueblo, { tipo: 'ruido' }>;
export type EventoLabCliente = Exclude<EventoLab, { tipo: 'ruido' | 'dano' | 'trasladar' | 'g_golpe' | 'fin' | 'invocar' | 'desterrar' }>;
export type {
  AccionLab,
  EstadoLab,
  GuardianSnapshot,
  AccionPrologo,
  AccionPueblo,
  EstadoPrologo,
  EstadoPueblo,
  EventoPrologo,
  EventoPueblo,
  SignoMapa,
  Zona,
};
import { CameraViewMode, Postura } from '../game/types';
import type { MonsterEvent, MonsterSnapshot } from './monsterShared';

export const PROTOCOL_VERSION = 2;
export const MAX_ROOM_PLAYERS = 5;
export const MIN_MATCH_PLAYERS = 2;
export const ROOM_CODE_LENGTH = 4;
/** 24 unambiguous uppercase letters: excludes O, I, 0, 1 */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const RECONNECT_GRACE_MS = 60_000;
export const EMPTY_ROOM_TTL_MS = 120_000;
export const LOADING_TIMEOUT_MS = 60_000;
export const ZONE_LOADING_TIMEOUT_MS = 45_000;
export const MP_INTRO_POOL_DURATION_SEC = 25;
export const MP_INTRO_WAKE_DURATION_SEC = 8;
export const MP_INTRO_DURATION_SEC = MP_INTRO_POOL_DURATION_SEC + MP_INTRO_WAKE_DURATION_SEC;
export const MAX_TOTAL_ROOMS = 100;
export const CREATE_ROOM_COOLDOWN_MS = 5_000;
export const SNAPSHOT_HZ = 15;
export const MAX_CLIENT_PAYLOAD_BYTES = 4096;
export const MAX_VOICE_SIGNAL_BYTES = 16384;
export const MAX_VOICE_ICE_CANDIDATES = 32;
export const MAX_VOICE_SDP_LENGTH = 12000;
export const MAX_VOICE_CANDIDATE_LENGTH = 1024;
export const MAX_CHAT_LENGTH = 80;
export const MAP_MARK_COOLDOWN_MS = 5_000;

export type DifficultyId = 'normal' | 'hard' | 'nightmare';

export interface DifficultyPreset {
  id: DifficultyId;
  label: string;
  minutes: number;
  durationSec: number;
}

export const DIFFICULTY_PRESETS: Record<DifficultyId, DifficultyPreset> = {
  normal: { id: 'normal', label: 'Normal', minutes: 45, durationSec: 45 * 60 },
  hard: { id: 'hard', label: 'Difícil', minutes: 30, durationSec: 30 * 60 },
  nightmare: { id: 'nightmare', label: 'Pesadilla', minutes: 15, durationSec: 15 * 60 },
};

export type RoomPhase = 'lobby' | 'loading' | 'intro' | 'prologo' | 'playing';
export type ZonaPartida = 'bosque' | 'pueblo' | 'laboratorio';
/** 'historia' es el recorrido completo con prólogo. Las demás entran directo a ese mapa. */
export type ZonaInicial = ZonaPartida | 'historia';
/**
 * false: al salir del pueblo la partida termina en victoria, como hasta ahora.
 * true: sigue al laboratorio. Cambiar SOLO cuando el cliente ya sepa cargar 'laboratorio_inicio'.
 */
export const LAB_TRAS_PUEBLO: boolean = true;
export type PlayerRole = 'capturado' | 'rescatador';
export type HeartId = 'corazon_lago' | 'corazon_cabana' | 'corazon_mina';
export type ValveId = 'valvula_1' | 'valvula_2' | 'valvula_3';
export type PieceId = 'plato' | 'varilla' | 'bobina';
export type ClockId = 'reloj_claro' | 'reloj_guardabosques' | 'reloj_cabana';
export type Signo = 'pez' | 'luna' | 'hoja';
export interface Hora {
  hora: number;
  minuto: 0 | 30;
}
export interface TramoLuz {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
}

export interface PublicPieceState {
  x: number;
  y: number;
  z: number;
  holderId: string | null;
  placed: boolean;
}

/**
 * Public puzzle state synchronized to all players in a room.
 * NEVER includes secret solutions (ordenValvulas, horaCorrecta, semilla).
 */
export interface PublicPuzzleState {
  difficulty: DifficultyId;
  heartsRequired: number;
  burnedHearts: HeartId[];
  heartBurnProgress: Record<HeartId, number>;
  keyCollected: boolean;
  backDoorLocked: boolean;
  mainBarrierDown: boolean;
  matchVictory: boolean;
  walkiePos: { x: number; y: number; z: number };
  walkieHolderId: string | null;
  pieces: Record<PieceId, PublicPieceState>;
  radioPowered: boolean;
  valveSigns: Record<ValveId, Signo>;
  turnedValves: Signo[];
  valveErrorNonce: number;
  lakeDrained: boolean;
  clocks: Record<ClockId, Hora>;
  clocksSolved: boolean;
  mineLampOn: boolean;
  crystalSteps: [number, number, number];
  lightBeams: TramoLuz[];
  mineSolved: boolean;
}

/** Sent ONLY to the capturado player, ONLY after radioPowered === true. */
export interface CapturedSecrets {
  ordenValvulas: Signo[];
  horaCorrecta: Record<ClockId, Hora>;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: PlayerRole;
  text: string;
  ts: number;
}

export type PuzzleActionPayload =
  | { action: 'pickup_key' }
  | { action: 'pickup_walkie' }
  | { action: 'pickup_piece'; pieceId: PieceId }
  | { action: 'place_piece' }
  | { action: 'pull_radio_lever' }
  | { action: 'turn_valve'; valveId: ValveId }
  | { action: 'advance_clock'; clockId: ClockId }
  | { action: 'rotate_crystal'; crystalIndex: 0 | 1 | 2 }
  | { action: 'toggle_mine_lamp' };

export interface PublicEstacaMapa {
  x: number;
  y: number;
  z: number;
  yaw: number;
  signo: SignoMapa;
  orden: 1 | 2 | 3;
}

export type PublicCierreMapa =
  | { tipo: 'signos'; estacas: PublicEstacaMapa[] }
  | { tipo: 'melodia'; longitud: number }
  | { tipo: 'luces'; luces: boolean[] };

export interface PublicCajaMapa {
  zona: Zona;
  x: number;
  y: number;
  z: number;
  yaw: number;
  abierta: boolean;
  abiertaPorNombre: string | null;
  cierre: PublicCierreMapa;
}

export interface PublicAlijoMapa {
  x: number;
  y: number;
  z: number;
  yaw: number;
  abierto: boolean;
  pilasRestantes: number;
}

export interface CapturedMapMark {
  u: number;
  v: number;
  zona: Zona;
  at: number;
}

/** Public torn map state. NEVER includes secret solutions or stash location before all 3 fragments. */
export interface PublicTornMapState {
  cajas: PublicCajaMapa[];
  completo: boolean;
  alijo: PublicAlijoMapa | null;
  marcaCapturado?: CapturedMapMark | null;
}

export type TornMapEvent =
  | {
      tipo: 'fragmento_encontrado';
      zona: Zona;
      total: number;
      catName: string;
      completo: boolean;
    }
  | {
      tipo: 'marca_capturado';
      at: number;
    };

export type MapBoxActionPayload =
  | { zona: Zona; action: 'try_signos'; intento: [SignoMapa, SignoMapa, SignoMapa] }
  | { zona: Zona; action: 'listen_melodia' }
  | { zona: Zona; action: 'try_melodia'; intento: number[] }
  | { zona: Zona; action: 'press_luz'; index: 0 | 1 | 2 | 3 | 4 }
  | { zona: Zona; action: 'reset_luces' };

export type MapStashActionPayload =
  | { action: 'open_stash' }
  | { action: 'pickup_battery' };

export type ServerErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'CAT_TAKEN'
  | 'VERSION_MISMATCH'
  | 'NOT_HOST'
  | 'NOT_ENOUGH_PLAYERS'
  | 'NOT_ALL_READY'
  | 'MATCH_IN_PROGRESS'
  | 'INVALID_MESSAGE'
  | 'RATE_LIMITED'
  | 'CREATE_ROOM_COOLDOWN'
  | 'MAX_ROOMS_REACHED'
  | 'RECONNECT_EXPIRED'
  | 'DOOR_BLOCKED'
  | 'DOOR_TOO_FAR'
  | 'DOOR_LOCKED'
  | 'HIDING_OCCUPIED'
  | 'HIDING_TOO_FAR'
  | 'ACTION_TOO_FAR'
  | 'ACTION_INVALID'
  | 'WRONG_ROLE'
  | 'CHAT_OUT_OF_RANGE';

export interface RoomPlayerInfo {
  id: string;
  name: string;
  catId: CatModelId;
  ready: boolean;
  loaded: boolean;
  isHost: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  role?: PlayerRole;
  vozActiva?: boolean;
}

export interface DoorSyncState {
  key: string; // `${objectId}:${nodeName}`
  objectId: string;
  nodeName: string;
  closed: boolean;
}

export interface PlayerStateSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  postura: Postura;
  cameraView: CameraViewMode;
  flashlightOn: boolean;
  flashlightFocused: boolean;
  animPhase: number;
  moveMag: number;
  isSprinting: boolean;
  aplastado: number;
  oculto?: boolean;
  holdingMap?: boolean;
  beamOrigin?: [number, number, number];
  beamDir?: [number, number, number];
  /** quiere usar el arma que lleva */
  usaArma?: boolean;
}

export interface RemotePlayerSnapshot extends PlayerStateSample {
  id: string;
  /** lo pone el servidor */
  arma?: ArmaId | null;
  armaViva?: boolean;
  name: string;
  catId: CatModelId;
  connected: boolean;
  ts: number;
}

export interface IntroCastEntry {
  id: string;
  name: string;
  catId: CatModelId;
  isCaptured: boolean;
}

export interface IntroSyncState {
  startedAt: number;
  durationSec: number;
  capturedPlayerId: string;
  cast: IntroCastEntry[];
  skipVoterIds: string[];
  skipEligibleCount: number;
}

export interface PrologoSkipState {
  skipVoterIds: string[];
  skipEligibleCount: number;
}

export interface RoomSnapshot {
  code: string;
  phase: RoomPhase;
  zona: ZonaPartida;
  zonaInicial: ZonaInicial;
  difficulty: DifficultyId;
  vozAtraeMonstruos: boolean;
  maxPlayers: number;
  availableCatsCount: number;
  remainingSec: number;
  loadingRemainingSec: number;
  capturadoSignalLost?: boolean;
  intro?: IntroSyncState;
  prologoSkip?: PrologoSkipState;
  players: RoomPlayerInfo[];
}

export type PlayerSoundKind = 'meow' | 'flashlight';

export interface VoiceIceCandidatePayload {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

export type VoiceSignalData =
  | { kind: 'offer'; sdp: string }
  | { kind: 'answer'; sdp: string }
  | { kind: 'ice'; candidates: VoiceIceCandidatePayload[] };

export type ClientMessage =
  | {
      type: 'create_room';
      version: number;
      name: string;
      catId?: CatModelId;
      difficulty?: DifficultyId;
      preferredRole?: PlayerRole;
      zonaInicial?: ZonaInicial;
    }
  | {
      type: 'join_room';
      version: number;
      code: string;
      name: string;
      catId?: CatModelId;
      preferredRole?: PlayerRole;
    }
  | { type: 'reconnect_room'; version: number; code: string; reconnectToken: string }
  /** Cambio de conexion sin salir de la partida: el alojamiento corta cada conexion a los 5 minutos */
  | { type: 'relevar_conexion'; code: string; reconnectToken: string }
  | { type: 'leave_room' }
  | { type: 'select_cat'; catId: CatModelId }
  | { type: 'set_name'; name: string }
  | { type: 'set_ready'; ready: boolean }
  | { type: 'set_difficulty'; difficulty: DifficultyId }
  | { type: 'set_zona_inicial'; zona: ZonaInicial }
  | { type: 'set_voz_monstruos'; activa: boolean }
  | { type: 'start_match' }
  | { type: 'return_to_lobby' }
  | { type: 'map_loaded' }
  | { type: 'vote_skip_intro' }
  | { type: 'player_state'; seq: number; state: PlayerStateSample }
  | { type: 'arma_accion'; accion: AccionArma }
  | { type: 'toggle_door'; objectId: string; nodeName: string }
  | { type: 'enter_hiding'; spotId: string }
  | { type: 'exit_hiding' }
  | { type: 'puzzle_action'; payload: PuzzleActionPayload }
  | { type: 'map_box_action'; payload: MapBoxActionPayload }
  | { type: 'map_stash_action'; payload: MapStashActionPayload }
  | { type: 'map_set_mark'; u: number; v: number }
  | { type: 'prologo_accion'; accion: AccionPrologo }
  | { type: 'pueblo_accion'; accion: AccionPueblo }
  | { type: 'laboratorio_accion'; accion: AccionLab }
  /** capturado: la camara que esta mirando, o null. Decide que monstruos se le envian */
  | { type: 'laboratorio_camara'; id: string | null }
  | { type: 'zona_lista'; zona: ZonaPartida }
  | { type: 'send_chat'; text: string }
  | { type: 'player_sound'; kind: PlayerSoundKind; on?: boolean }
  | { type: 'voz_estado'; activa: boolean }
  | { type: 'voz_ruido'; nivel: 1 | 2 | 3 }
  /** jugadores a los que mi voz les llega por el servidor porque la conexion directa no se pudo */
  | { type: 'voz_relevo'; para: string[] }
  | { type: 'voz_senal'; para: string; datos: VoiceSignalData }
  | { type: 'ping'; t: number };

export type ServerMessage =
  | {
      type: 'room_joined';
      version: number;
      playerId: string;
      reconnectToken: string;
      room: RoomSnapshot;
      doors: DoorSyncState[];
      hidingSpots?: Record<string, string>;
      playersState: Record<string, RemotePlayerSnapshot>;
      spawn?: { x: number; y: number; z: number; yaw: number };
      puzzleState?: PublicPuzzleState;
      tornMap?: PublicTornMapState;
      capturedSecrets?: CapturedSecrets | null;
      chatHistory?: ChatMessage[];
      serverTime: number;
    }
  | { type: 'room_state'; room: RoomSnapshot; serverTime: number }
  | {
      type: 'match_loading';
      room: RoomSnapshot;
      spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
      doors: DoorSyncState[];
      puzzleState?: PublicPuzzleState;
      tornMap?: PublicTornMapState;
      capturedSecrets?: CapturedSecrets | null;
      chatHistory?: ChatMessage[];
      serverTime: number;
    }
  | {
      type: 'match_intro';
      room: RoomSnapshot;
      introStartedAt: number;
      durationSec: number;
      capturedPlayerId: string;
      cast: IntroCastEntry[];
      spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
      doors: DoorSyncState[];
      playersState: Record<string, RemotePlayerSnapshot>;
      puzzleState?: PublicPuzzleState;
      tornMap?: PublicTornMapState;
      serverTime: number;
    }
  | {
      type: 'prologo_inicio';
      room: RoomSnapshot;
      posiciones: Record<string, { x: number; y: number; z: number; yaw: number }>;
      playersState: Record<string, RemotePlayerSnapshot>;
      estado: EstadoPrologo;
      serverTime: number;
    }
  | {
      type: 'prologo_estado';
      estado: EstadoPrologo;
      serverTime: number;
    }
  | {
      type: 'prologo_evento';
      evento: EventoPrologo;
      serverTime: number;
    }
  | {
      type: 'match_started';
      room: RoomSnapshot;
      spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
      doors: DoorSyncState[];
      hidingSpots?: Record<string, string>;
      playersState: Record<string, RemotePlayerSnapshot>;
      puzzleState?: PublicPuzzleState;
      tornMap?: PublicTornMapState;
      capturedSecrets?: CapturedSecrets | null;
      chatHistory?: ChatMessage[];
      remainingSec: number;
      serverTime: number;
    }
  | {
      type: 'zona_inicio';
      zona: ZonaPartida;
      room: RoomSnapshot;
      spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
      playersState: Record<string, RemotePlayerSnapshot>;
      estado: EstadoPueblo;
      remainingSec: number;
      serverTime: number;
    }
  | {
      type: 'laboratorio_inicio';
      room: RoomSnapshot;
      spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
      playersState: Record<string, RemotePlayerSnapshot>;
      estado: EstadoLab;
      remainingSec: number;
      serverTime: number;
    }
  | {
      type: 'laboratorio_estado';
      estado: EstadoLab;
      serverTime: number;
    }
  | {
      type: 'laboratorio_evento';
      evento: EventoLabCliente;
      serverTime: number;
    }
  | { type: 'armas_estado'; estado: ArmasEstado }
  | {
      type: 'laboratorio_aviso';
      texto: string;
    }
  | {
      /** El servidor movio a este jugador. 'control': el capturado deja el panel y desde ahora camina */
      type: 'laboratorio_traslado';
      motivo: 'montacargas' | 'control';
      x: number;
      y: number;
      z: number;
      yaw: number;
    }
  | {
      type: 'pueblo_estado';
      estado: EstadoPueblo;
      serverTime: number;
    }
  | {
      type: 'pueblo_evento';
      evento: EventoPuebloCliente;
      serverTime: number;
    }
  | {
      type: 'pueblo_aviso';
      texto: string;
    }
  | {
      /** Ayuda para un grupo trabado. 1: algo suena en un lugar. 2: llega una nota */
      type: 'pista';
      nivel: 1 | 2;
      texto: string;
      sonido?: SonidoPista;
      x?: number;
      y?: number;
      z?: number;
    }
  | {
      type: 'world_snapshot';
      serverTime: number;
      remainingSec: number;
      players: Record<string, RemotePlayerSnapshot>;
      heartBurnProgress?: Record<HeartId, number>;
      monsters?: MonsterSnapshot[];
      vida?: number;
      /** solo en el laboratorio */
      guardian?: GuardianSnapshot;
    }
  | {
      type: 'monster_event';
      event: MonsterEvent;
    }
  | {
      type: 'player_respawn';
      x: number;
      y: number;
      z: number;
      yaw: number;
    }
  | {
      type: 'player_respawn_notice';
      playerId: string;
      playerName: string;
    }
  | {
      type: 'puzzle_state';
      puzzleState: PublicPuzzleState;
      actorId?: string;
      event?: string;
    }
  | {
      type: 'torn_map_state';
      tornMap: PublicTornMapState;
      event?: TornMapEvent;
    }
  | {
      type: 'map_melodia_clue';
      zona: Zona;
      notes: number[];
    }
  | {
      type: 'map_box_feedback';
      zona: Zona;
      ok: boolean;
    }
  | {
      type: 'map_battery_granted';
    }
  | {
      type: 'captured_secrets';
      secrets: CapturedSecrets;
    }
  | {
      type: 'heart_burned';
      heartId: HeartId;
      burnedCount: number;
      heartsRequired: number;
      mainBarrierDown: boolean;
    }
  | {
      type: 'match_victory';
      elapsedSec: number;
      burnedHearts: HeartId[];
      puzzleState: PublicPuzzleState;
      /** Final del laboratorio: quien no alcanzo a cruzar, o null si cruzaron todos */
      laboratorio?: { atrapado: string | null };
      serverTime: number;
    }
  | {
      type: 'chat_message';
      message: ChatMessage;
    }
  | {
      type: 'pos_correction';
      x: number;
      y: number;
      z: number;
      reason: string;
    }
  | {
      type: 'door_updated';
      door: DoorSyncState;
      actorId: string;
    }
  | {
      type: 'hiding_updated';
      spotId: string;
      occupiedBy: string | null;
    }
  | {
      type: 'player_sound';
      playerId: string;
      catId: CatModelId;
      kind: PlayerSoundKind;
      x: number;
      y: number;
      z: number;
      /** lo oye el capturado por el telefono */
      radio?: boolean;
      on?: boolean;
    }
  | {
      type: 'voz_senal';
      de: string;
      datos: VoiceSignalData;
    }
  | {
      type: 'voz_canales';
      radio: string[];
    }
  | {
      type: 'role_changed';
      room: RoomSnapshot;
      role: PlayerRole;
      capturedSecrets?: CapturedSecrets | null;
      chatHistory?: ChatMessage[];
      serverTime: number;
    }
  | { type: 'tiempos'; tiempos: TiemposPartida }
  | {
      type: 'time_up';
      /** hasta donde llegaron */
      cierre: CierrePartida;
      room: RoomSnapshot;
      serverTime: number;
    }
  | {
      type: 'match_ended';
      reason: 'not_enough_players';
      message: string;
      room: RoomSnapshot;
      serverTime: number;
    }
  | { type: 'pong'; t: number; serverTime: number }
  | { type: 'conexion_relevada' }
  | { type: 'error'; code: ServerErrorCode; message: string };

const VALID_DIFFICULTIES = new Set<string>(['normal', 'hard', 'nightmare']);
const VALID_POSTURAS = new Set<string>(['de_pie', 'agachado', 'acostado']);
const VALID_VIEWS = new Set<string>(['third_person', 'first_person']);
const VALID_ROLES = new Set<string>(['capturado', 'rescatador']);
const VALID_PIECES = new Set<string>(['plato', 'varilla', 'bobina']);
const VALID_VALVES = new Set<string>(['valvula_1', 'valvula_2', 'valvula_3']);
const VALID_CLOCKS = new Set<string>(['reloj_claro', 'reloj_guardabosques', 'reloj_cabana']);
const VALID_ZONAS = new Set<string>(['sur', 'centro', 'norte']);
const VALID_ZONAS_PARTIDA = new Set<string>(['bosque', 'pueblo', 'laboratorio']);
const VALID_SIGNOS_MAPA = new Set<string>(['huella', 'campana', 'corona', 'vela', 'rayo', 'ojo']);

export function isDifficultyId(value: unknown): value is DifficultyId {
  return typeof value === 'string' && VALID_DIFFICULTIES.has(value);
}

export function isPostura(value: unknown): value is Postura {
  return typeof value === 'string' && VALID_POSTURAS.has(value);
}

export function isCameraViewMode(value: unknown): value is CameraViewMode {
  return typeof value === 'string' && VALID_VIEWS.has(value);
}

export function isPlayerRole(value: unknown): value is PlayerRole {
  return typeof value === 'string' && VALID_ROLES.has(value);
}

export function isZonaInicial(value: unknown): value is ZonaInicial {
  return value === 'historia' || isZonaPartida(value);
}

export function isZonaPartida(value: unknown): value is ZonaPartida {
  return typeof value === 'string' && VALID_ZONAS_PARTIDA.has(value);
}

export function sanitizePlayerName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Gato';
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
  return cleaned.length > 0 ? cleaned : 'Gato';
}

export function sanitizeChatText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CHAT_LENGTH);
}

export function normalizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  if (code.length !== ROOM_CODE_LENGTH) return null;
  for (let i = 0; i < code.length; i++) {
    if (!ROOM_CODE_ALPHABET.includes(code[i])) return null;
  }
  return code;
}

function isFiniteNum(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

function parseVec3Tuple(v: unknown, min: number, max: number): [number, number, number] | undefined {
  if (!Array.isArray(v) || v.length !== 3) return undefined;
  if (!isFiniteNum(v[0], min, max) || !isFiniteNum(v[1], min, max) || !isFiniteNum(v[2], min, max)) {
    return undefined;
  }
  return [v[0], v[1], v[2]];
}

function isSafeIdentifier(v: unknown, maxLen = 40): v is string {
  return typeof v === 'string' && v.length >= 1 && v.length <= maxLen && /^[a-zA-Z0-9_-]+$/.test(v);
}

function isSafeSpotId(v: unknown): v is string {
  return typeof v === 'string' && v.length >= 3 && v.length <= 80 && /^[a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+$/.test(v);
}

function parsePuzzleActionPayload(raw: unknown): PuzzleActionPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const p = raw as Record<string, unknown>;
  switch (p.action) {
    case 'pickup_key':
      return { action: 'pickup_key' };
    case 'pickup_walkie':
      return { action: 'pickup_walkie' };
    case 'pickup_piece':
      if (typeof p.pieceId !== 'string' || !VALID_PIECES.has(p.pieceId)) return null;
      return { action: 'pickup_piece', pieceId: p.pieceId as PieceId };
    case 'place_piece':
      return { action: 'place_piece' };
    case 'pull_radio_lever':
      return { action: 'pull_radio_lever' };
    case 'turn_valve':
      if (typeof p.valveId !== 'string' || !VALID_VALVES.has(p.valveId)) return null;
      return { action: 'turn_valve', valveId: p.valveId as ValveId };
    case 'advance_clock':
      if (typeof p.clockId !== 'string' || !VALID_CLOCKS.has(p.clockId)) return null;
      return { action: 'advance_clock', clockId: p.clockId as ClockId };
    case 'rotate_crystal':
      if (p.crystalIndex !== 0 && p.crystalIndex !== 1 && p.crystalIndex !== 2) return null;
      return { action: 'rotate_crystal', crystalIndex: p.crystalIndex };
    case 'toggle_mine_lamp':
      return { action: 'toggle_mine_lamp' };
    default:
      return null;
  }
}

function parseMapBoxActionPayload(raw: unknown): MapBoxActionPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.zona !== 'string' || !VALID_ZONAS.has(p.zona)) return null;
  const zona = p.zona as Zona;
  switch (p.action) {
    case 'try_signos': {
      if (!Array.isArray(p.intento) || p.intento.length !== 3) return null;
      const [s0, s1, s2] = p.intento;
      if (
        typeof s0 !== 'string' || !VALID_SIGNOS_MAPA.has(s0) ||
        typeof s1 !== 'string' || !VALID_SIGNOS_MAPA.has(s1) ||
        typeof s2 !== 'string' || !VALID_SIGNOS_MAPA.has(s2)
      ) {
        return null;
      }
      return {
        zona,
        action: 'try_signos',
        intento: [s0 as SignoMapa, s1 as SignoMapa, s2 as SignoMapa],
      };
    }
    case 'listen_melodia':
      return { zona, action: 'listen_melodia' };
    case 'try_melodia': {
      if (!Array.isArray(p.intento) || p.intento.length !== 4) return null;
      const notes: number[] = [];
      for (let i = 0; i < 4; i++) {
        const n = p.intento[i];
        if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 3) return null;
        notes.push(n);
      }
      return { zona, action: 'try_melodia', intento: notes };
    }
    case 'press_luz': {
      const idx = p.index;
      if (idx !== 0 && idx !== 1 && idx !== 2 && idx !== 3 && idx !== 4) return null;
      return { zona, action: 'press_luz', index: idx };
    }
    case 'reset_luces':
      return { zona, action: 'reset_luces' };
    default:
      return null;
  }
}

function parseMapStashActionPayload(raw: unknown): MapStashActionPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const p = raw as Record<string, unknown>;
  if (p.action === 'open_stash') return { action: 'open_stash' };
  if (p.action === 'pickup_battery') return { action: 'pickup_battery' };
  return null;
}

function parsePrologoAccion(raw: unknown): AccionPrologo | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const a = raw as Record<string, unknown>;
  switch (a.accion) {
    case 'recoger_llave':
      return { accion: 'recoger_llave' };
    case 'abrir_caseta':
      return { accion: 'abrir_caseta' };
    case 'cortar_corriente':
      return { accion: 'cortar_corriente' };
    case 'girar':
      if ((a.valvula !== 'a' && a.valvula !== 'b') || typeof a.activo !== 'boolean') {
        return null;
      }
      return { accion: 'girar', valvula: a.valvula, activo: a.activo };
    default:
      return null;
  }
}

function parsePuebloAccion(raw: unknown): AccionPueblo | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const a = raw as Record<string, unknown>;
  switch (a.accion) {
    case 'tomar_fusible':
      if (!isSafeIdentifier(a.id, 40)) return null;
      return { accion: 'tomar_fusible', id: a.id };
    case 'poner_fusible':
      return { accion: 'poner_fusible' };
    case 'bajar_palanca':
      return { accion: 'bajar_palanca' };
    case 'tocar_campana':
      return { accion: 'tocar_campana' };
    default:
      return null;
  }
}

function parseLabAccion(raw: unknown): AccionLab | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const a = raw as Record<string, unknown>;
  const entero = (v: unknown, max: number): v is number =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
  switch (a.accion) {
    case 'cuchilla':
      return entero(a.n, 4) ? { accion: 'cuchilla', n: a.n } : null;
    case 'girar_turbina':
      return entero(a.n, 2) ? { accion: 'girar_turbina', n: a.n } : null;
    case 'palanca':
      return entero(a.n, 2) ? { accion: 'palanca', n: a.n } : null;
    case 'tomar_carne':
      return isSafeIdentifier(a.id, 40) ? { accion: 'tomar_carne', id: a.id } : null;
    case 'tomar_frasco':
      return isSafeIdentifier(a.id, 40) ? { accion: 'tomar_frasco', id: a.id } : null;
    case 'telefono':
      return isSafeIdentifier(a.id, 40) ? { accion: 'telefono', id: a.id } : null;
    case 'cerrar_puerta':
      return isSafeIdentifier(a.id, 40) ? { accion: 'cerrar_puerta', id: a.id } : null;
    case 'maullar_bocina':
      return entero(a.nota, 3) && typeof a.larga === 'boolean'
        ? { accion: 'maullar_bocina', nota: a.nota, larga: a.larga }
        : null;
    case 'montacargas':
      return entero(a.piso, 3) ? { accion: 'montacargas', piso: a.piso } : null;
    case 'apagar_piso':
      return entero(a.piso, 3) ? { accion: 'apagar_piso', piso: a.piso } : null;
    case 'sirena':
      return isSafeIdentifier(a.id, 40) && typeof a.tono === 'number' && a.tono >= 0 && a.tono <= 1 ? { accion: 'sirena', id: a.id, tono: a.tono } : null;
    case 'probar_carga':
    case 'usar_carne':
    case 'soltar_turbina':
    case 'verter':
    case 'cegar':
    case 'anillo':
      return { accion: a.accion };
    default:
      return null;
  }
}

function parseVoiceSignalData(raw: unknown): VoiceSignalData | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const d = raw as Record<string, unknown>;
  if (d.kind === 'offer' || d.kind === 'answer') {
    if (typeof d.sdp !== 'string' || d.sdp.length === 0 || d.sdp.length > MAX_VOICE_SDP_LENGTH) {
      return null;
    }
    return { kind: d.kind, sdp: d.sdp };
  }
  if (d.kind === 'ice') {
    if (!Array.isArray(d.candidates) || d.candidates.length === 0 || d.candidates.length > MAX_VOICE_ICE_CANDIDATES) {
      return null;
    }
    const candidates: VoiceIceCandidatePayload[] = [];
    for (const item of d.candidates) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
      const c = item as Record<string, unknown>;
      if (typeof c.candidate !== 'string' || c.candidate.length > MAX_VOICE_CANDIDATE_LENGTH) {
        return null;
      }
      const parsed: VoiceIceCandidatePayload = { candidate: c.candidate };
      if (c.sdpMid !== undefined) {
        if (c.sdpMid !== null && (typeof c.sdpMid !== 'string' || c.sdpMid.length > 64)) return null;
        parsed.sdpMid = c.sdpMid;
      }
      if (c.sdpMLineIndex !== undefined) {
        if (c.sdpMLineIndex !== null && !isFiniteNum(c.sdpMLineIndex, 0, 16)) return null;
        parsed.sdpMLineIndex = c.sdpMLineIndex === null ? null : Math.floor(c.sdpMLineIndex);
      }
      if (c.usernameFragment !== undefined) {
        if (
          c.usernameFragment !== null &&
          (typeof c.usernameFragment !== 'string' || c.usernameFragment.length > 128)
        ) {
          return null;
        }
        parsed.usernameFragment = c.usernameFragment;
      }
      candidates.push(parsed);
    }
    return { kind: 'ice', candidates };
  }
  return null;
}

export function parseClientMessage(
  raw: string,
): { ok: true; msg: ClientMessage } | { ok: false; code: ServerErrorCode; message: string } {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_VOICE_SIGNAL_BYTES) {
    return { ok: false, code: 'INVALID_MESSAGE', message: 'Mensaje inválido o demasiado grande.' };
  }

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, code: 'INVALID_MESSAGE', message: 'Formato JSON inválido.' };
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, code: 'INVALID_MESSAGE', message: 'Estructura de mensaje inválida.' };
  }

  const obj = data as Record<string, unknown>;
  const type = obj.type;

  // Keep the strict 4096-byte cap for every message except voz_senal (16384 bytes)
  if (type !== 'voz_senal' && raw.length > MAX_CLIENT_PAYLOAD_BYTES) {
    return { ok: false, code: 'INVALID_MESSAGE', message: 'Mensaje inválido o demasiado grande.' };
  }

  switch (type) {
    case 'create_room': {
      if (!isFiniteNum(obj.version, 0, 1000)) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Falta la versión del protocolo.' };
      }
      const catId = obj.catId !== undefined ? (isCatModelId(obj.catId) ? obj.catId : undefined) : undefined;
      const difficulty =
        obj.difficulty !== undefined && isDifficultyId(obj.difficulty) ? obj.difficulty : undefined;
      const preferredRole = isPlayerRole(obj.preferredRole) ? obj.preferredRole : undefined;
      let zonaInicial: ZonaInicial | undefined;
      if (obj.zonaInicial !== undefined) {
        if (!isZonaInicial(obj.zonaInicial)) {
          return { ok: false, code: 'INVALID_MESSAGE', message: 'Zona inicial inválida.' };
        }
        zonaInicial = obj.zonaInicial;
      }
      return {
        ok: true,
        msg: {
          type: 'create_room',
          version: Math.floor(obj.version),
          name: sanitizePlayerName(obj.name),
          catId,
          difficulty,
          preferredRole,
          ...(zonaInicial ? { zonaInicial } : {}),
        },
      };
    }

    case 'join_room': {
      if (!isFiniteNum(obj.version, 0, 1000)) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Falta la versión del protocolo.' };
      }
      const code = normalizeRoomCode(obj.code);
      if (!code) {
        return { ok: false, code: 'ROOM_NOT_FOUND', message: 'Código de sala inválido.' };
      }
      const catId = obj.catId !== undefined ? (isCatModelId(obj.catId) ? obj.catId : undefined) : undefined;
      const preferredRole = isPlayerRole(obj.preferredRole) ? obj.preferredRole : undefined;
      return {
        ok: true,
        msg: {
          type: 'join_room',
          version: Math.floor(obj.version),
          code,
          name: sanitizePlayerName(obj.name),
          catId,
          preferredRole,
        },
      };
    }

    case 'reconnect_room': {
      if (!isFiniteNum(obj.version, 0, 1000)) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Falta la versión del protocolo.' };
      }
      const code = normalizeRoomCode(obj.code);
      if (!code) {
        return { ok: false, code: 'ROOM_NOT_FOUND', message: 'Código de sala inválido.' };
      }
      if (typeof obj.reconnectToken !== 'string' || obj.reconnectToken.length < 16 || obj.reconnectToken.length > 128) {
        return { ok: false, code: 'RECONNECT_EXPIRED', message: 'Token de reconexión inválido.' };
      }
      return {
        ok: true,
        msg: {
          type: 'reconnect_room',
          version: Math.floor(obj.version),
          code,
          reconnectToken: obj.reconnectToken,
        },
      };
    }

    case 'relevar_conexion': {
      const code = normalizeRoomCode(obj.code);
      if (!code || typeof obj.reconnectToken !== 'string' || obj.reconnectToken.length < 16 || obj.reconnectToken.length > 128) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Relevo inválido.' };
      }
      return { ok: true, msg: { type: 'relevar_conexion', code, reconnectToken: obj.reconnectToken } };
    }

    case 'leave_room':
      return { ok: true, msg: { type: 'leave_room' } };

    case 'select_cat':
      if (!isCatModelId(obj.catId)) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Gato no reconocido.' };
      }
      return { ok: true, msg: { type: 'select_cat', catId: obj.catId } };

    case 'set_name':
      return { ok: true, msg: { type: 'set_name', name: sanitizePlayerName(obj.name) } };

    case 'set_ready':
      if (typeof obj.ready !== 'boolean') {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Estado listo inválido.' };
      }
      return { ok: true, msg: { type: 'set_ready', ready: obj.ready } };

    case 'set_difficulty':
      if (!isDifficultyId(obj.difficulty)) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Dificultad inválida.' };
      }
      return { ok: true, msg: { type: 'set_difficulty', difficulty: obj.difficulty } };

    case 'set_zona_inicial':
      if (!isZonaInicial(obj.zona)) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Zona inicial inválida.' };
      }
      return { ok: true, msg: { type: 'set_zona_inicial', zona: obj.zona } };

    case 'set_voz_monstruos':
      if (typeof obj.activa !== 'boolean') {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Opción de voz inválida.' };
      }
      return { ok: true, msg: { type: 'set_voz_monstruos', activa: obj.activa } };

    case 'start_match':
      return { ok: true, msg: { type: 'start_match' } };

    case 'return_to_lobby':
      return { ok: true, msg: { type: 'return_to_lobby' } };

    case 'map_loaded':
      return { ok: true, msg: { type: 'map_loaded' } };

    case 'arma_accion': {
      const a = obj.accion as Record<string, unknown> | null;
      if (a?.accion === 'recargar') return { ok: true, msg: { type: 'arma_accion', accion: { accion: 'recargar' } } };
      if (a?.accion === 'tomar' && isSafeIdentifier(a.id, 40)) return { ok: true, msg: { type: 'arma_accion', accion: { accion: 'tomar', id: a.id } } };
      return { ok: false, code: 'INVALID_MESSAGE', message: 'Acción inválida.' };
    }

    case 'vote_skip_intro':
      return { ok: true, msg: { type: 'vote_skip_intro' } };

    case 'player_state': {
      if (!isFiniteNum(obj.seq, 0, 1e12) || !obj.state || typeof obj.state !== 'object') {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Estado de jugador inválido.' };
      }
      const s = obj.state as Record<string, unknown>;
      if (
        !isFiniteNum(s.x, -5000, 5000) ||
        !isFiniteNum(s.y, -200, 200) ||
        !isFiniteNum(s.z, -5000, 5000) ||
        !isFiniteNum(s.yaw, -100, 100) ||
        !isFiniteNum(s.pitch, -2, 2) ||
        !isPostura(s.postura) ||
        !isCameraViewMode(s.cameraView) ||
        typeof s.flashlightOn !== 'boolean' ||
        typeof s.flashlightFocused !== 'boolean' ||
        !isFiniteNum(s.animPhase, -1e6, 1e6) ||
        !isFiniteNum(s.moveMag, 0, 2) ||
        typeof s.isSprinting !== 'boolean' ||
        !isFiniteNum(s.aplastado, 0, 1)
      ) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Campos de estado fuera de rango.' };
      }
      const beamOrigin = parseVec3Tuple(s.beamOrigin, -5000, 5000);
      const beamDir = parseVec3Tuple(s.beamDir, -2, 2);
      return {
        ok: true,
        msg: {
          type: 'player_state',
          seq: Math.floor(obj.seq),
          state: {
            x: s.x,
            y: s.y,
            z: s.z,
            yaw: s.yaw,
            pitch: s.pitch,
            postura: s.postura,
            cameraView: s.cameraView,
            flashlightOn: s.flashlightOn,
            flashlightFocused: s.flashlightFocused,
            animPhase: s.animPhase,
            moveMag: s.moveMag,
            isSprinting: s.isSprinting,
            aplastado: s.aplastado,
            oculto: typeof s.oculto === 'boolean' ? s.oculto : false,
            holdingMap: typeof s.holdingMap === 'boolean' ? s.holdingMap : false,
            usaArma: s.usaArma === true,
            ...(beamOrigin ? { beamOrigin } : {}),
            ...(beamDir ? { beamDir } : {}),
          },
        },
      };
    }

    case 'toggle_door':
      if (!isSafeIdentifier(obj.objectId) || !isSafeIdentifier(obj.nodeName)) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Puerta inválida.' };
      }
      return {
        ok: true,
        msg: { type: 'toggle_door', objectId: obj.objectId, nodeName: obj.nodeName },
      };

    case 'enter_hiding':
      if (!isSafeSpotId(obj.spotId)) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Escondite inválido.' };
      }
      return {
        ok: true,
        msg: { type: 'enter_hiding', spotId: obj.spotId },
      };

    case 'exit_hiding':
      return { ok: true, msg: { type: 'exit_hiding' } };

    case 'puzzle_action': {
      const payload = parsePuzzleActionPayload(obj.payload);
      if (!payload) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Acción de puzzle inválida.' };
      }
      return { ok: true, msg: { type: 'puzzle_action', payload } };
    }

    case 'map_box_action': {
      const payload = parseMapBoxActionPayload(obj.payload);
      if (!payload) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Acción de caja del mapa inválida.' };
      }
      return { ok: true, msg: { type: 'map_box_action', payload } };
    }

    case 'map_stash_action': {
      const payload = parseMapStashActionPayload(obj.payload);
      if (!payload) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Acción de alijo inválida.' };
      }
      return { ok: true, msg: { type: 'map_stash_action', payload } };
    }

    case 'map_set_mark': {
      if (!isFiniteNum(obj.u, 0, 1) || !isFiniteNum(obj.v, 0, 1)) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Marca del mapa fuera de rango.' };
      }
      return { ok: true, msg: { type: 'map_set_mark', u: obj.u, v: obj.v } };
    }

    case 'prologo_accion': {
      const accion = parsePrologoAccion(obj.accion);
      if (!accion) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Acción de prólogo inválida.' };
      }
      return { ok: true, msg: { type: 'prologo_accion', accion } };
    }

    case 'pueblo_accion': {
      const accion = parsePuebloAccion(obj.accion);
      if (!accion) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Acción de pueblo inválida.' };
      }
      return { ok: true, msg: { type: 'pueblo_accion', accion } };
    }

    case 'laboratorio_accion': {
      const accion = parseLabAccion(obj.accion);
      if (!accion) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Acción de laboratorio inválida.' };
      }
      return { ok: true, msg: { type: 'laboratorio_accion', accion } };
    }

    case 'laboratorio_camara': {
      if (obj.id !== null && !isSafeIdentifier(obj.id, 40)) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Cámara inválida.' };
      }
      return { ok: true, msg: { type: 'laboratorio_camara', id: obj.id } };
    }

    case 'zona_lista': {
      if (!isZonaPartida(obj.zona)) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Zona de partida inválida.' };
      }
      return { ok: true, msg: { type: 'zona_lista', zona: obj.zona } };
    }

    case 'send_chat': {
      const text = sanitizeChatText(obj.text);
      if (!text) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Mensaje de chat vacío.' };
      }
      return { ok: true, msg: { type: 'send_chat', text } };
    }

    case 'player_sound': {
      if (obj.kind !== 'meow' && obj.kind !== 'flashlight') {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Tipo de sonido inválido.' };
      }
      const on = typeof obj.on === 'boolean' ? obj.on : undefined;
      return {
        ok: true,
        msg: { type: 'player_sound', kind: obj.kind, on },
      };
    }

    case 'voz_estado': {
      if (typeof obj.activa !== 'boolean') {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Estado de voz inválido.' };
      }
      return { ok: true, msg: { type: 'voz_estado', activa: obj.activa } };
    }

    case 'voz_relevo': {
      if (!Array.isArray(obj.para) || obj.para.length > 4 || !obj.para.every((v) => isSafeIdentifier(v) && v.length <= 48)) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Lista de voz inválida.' };
      }
      return { ok: true, msg: { type: 'voz_relevo', para: obj.para as string[] } };
    }

    case 'voz_ruido': {
      if (obj.nivel !== 1 && obj.nivel !== 2 && obj.nivel !== 3) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Nivel de ruido de voz inválido.' };
      }
      return { ok: true, msg: { type: 'voz_ruido', nivel: obj.nivel } };
    }

    case 'voz_senal': {
      if (!isSafeIdentifier(obj.para) || obj.para.length > 48) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Destinatario de voz inválido.' };
      }
      const datos = parseVoiceSignalData(obj.datos);
      if (!datos) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Señal de voz inválida.' };
      }
      return { ok: true, msg: { type: 'voz_senal', para: obj.para, datos } };
    }

    case 'ping':
      if (!isFiniteNum(obj.t, 0, 1e15)) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Ping inválido.' };
      }
      return { ok: true, msg: { type: 'ping', t: obj.t } };

    default:
      return { ok: false, code: 'INVALID_MESSAGE', message: 'Tipo de mensaje no soportado.' };
  }
}

export function formatClockMMSS(totalSec: number): string {
  const clamped = Math.max(0, Math.ceil(totalSec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatHora(h: Hora): string {
  return `${String(h.hora).padStart(2, '0')}:${h.minuto === 0 ? '00' : '30'}`;
}
