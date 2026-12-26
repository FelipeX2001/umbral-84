import { CatModelId, isCatModelId } from '../game/characters';
import { CameraViewMode, Postura } from '../game/types';

export const PROTOCOL_VERSION = 1;
export const MAX_ROOM_PLAYERS = 5;
export const MIN_MATCH_PLAYERS = 2;
export const ROOM_CODE_LENGTH = 4;
/** 24 unambiguous uppercase letters: excludes O, I, 0, 1 */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const RECONNECT_GRACE_MS = 60_000;
export const EMPTY_ROOM_TTL_MS = 120_000;
export const LOADING_TIMEOUT_MS = 60_000;
export const MAX_TOTAL_ROOMS = 100;
export const CREATE_ROOM_COOLDOWN_MS = 5_000;
export const SNAPSHOT_HZ = 15;
export const MAX_CLIENT_PAYLOAD_BYTES = 4096;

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

export type RoomPhase = 'lobby' | 'loading' | 'playing';

export type ServerErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'FIFTH_CAT_SOON'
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
  | 'HIDING_OCCUPIED'
  | 'HIDING_TOO_FAR';

export interface RoomPlayerInfo {
  id: string;
  name: string;
  catId: CatModelId;
  ready: boolean;
  loaded: boolean;
  isHost: boolean;
  connected: boolean;
  disconnectedAt: number | null;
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
}

export interface RemotePlayerSnapshot extends PlayerStateSample {
  id: string;
  name: string;
  catId: CatModelId;
  connected: boolean;
  ts: number;
}

export interface RoomSnapshot {
  code: string;
  phase: RoomPhase;
  difficulty: DifficultyId;
  maxPlayers: number;
  availableCatsCount: number;
  remainingSec: number;
  loadingRemainingSec: number;
  players: RoomPlayerInfo[];
}

export type PlayerSoundKind = 'meow' | 'flashlight';

export type ClientMessage =
  | { type: 'create_room'; version: number; name: string; catId?: CatModelId; difficulty?: DifficultyId }
  | { type: 'join_room'; version: number; code: string; name: string; catId?: CatModelId }
  | { type: 'reconnect_room'; version: number; code: string; reconnectToken: string }
  | { type: 'leave_room' }
  | { type: 'select_cat'; catId: CatModelId }
  | { type: 'set_name'; name: string }
  | { type: 'set_ready'; ready: boolean }
  | { type: 'set_difficulty'; difficulty: DifficultyId }
  | { type: 'start_match' }
  | { type: 'map_loaded' }
  | { type: 'player_state'; seq: number; state: PlayerStateSample }
  | { type: 'toggle_door'; objectId: string; nodeName: string }
  | { type: 'enter_hiding'; spotId: string }
  | { type: 'exit_hiding' }
  | { type: 'player_sound'; kind: PlayerSoundKind; mood?: 'calm' | 'warn'; on?: boolean }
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
      serverTime: number;
    }
  | { type: 'room_state'; room: RoomSnapshot; serverTime: number }
  | {
      type: 'match_loading';
      room: RoomSnapshot;
      spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
      doors: DoorSyncState[];
      serverTime: number;
    }
  | {
      type: 'match_started';
      room: RoomSnapshot;
      spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
      doors: DoorSyncState[];
      hidingSpots?: Record<string, string>;
      playersState: Record<string, RemotePlayerSnapshot>;
      remainingSec: number;
      serverTime: number;
    }
  | {
      type: 'world_snapshot';
      serverTime: number;
      remainingSec: number;
      players: Record<string, RemotePlayerSnapshot>;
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
      mood?: 'calm' | 'warn';
      on?: boolean;
    }
  | {
      type: 'time_up';
      room: RoomSnapshot;
      serverTime: number;
    }
  | { type: 'pong'; t: number; serverTime: number }
  | { type: 'error'; code: ServerErrorCode; message: string };

const VALID_DIFFICULTIES = new Set<string>(['normal', 'hard', 'nightmare']);
const VALID_POSTURAS = new Set<string>(['de_pie', 'agachado', 'acostado']);
const VALID_VIEWS = new Set<string>(['third_person', 'first_person']);

export function isDifficultyId(value: unknown): value is DifficultyId {
  return typeof value === 'string' && VALID_DIFFICULTIES.has(value);
}

export function isPostura(value: unknown): value is Postura {
  return typeof value === 'string' && VALID_POSTURAS.has(value);
}

export function isCameraViewMode(value: unknown): value is CameraViewMode {
  return typeof value === 'string' && VALID_VIEWS.has(value);
}

export function sanitizePlayerName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Gato';
  // Strip control characters and collapse whitespace
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
  return cleaned.length > 0 ? cleaned : 'Gato';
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

function isSafeIdentifier(v: unknown, maxLen = 40): v is string {
  return typeof v === 'string' && v.length >= 1 && v.length <= maxLen && /^[a-zA-Z0-9_-]+$/.test(v);
}

function isSafeSpotId(v: unknown): v is string {
  return typeof v === 'string' && v.length >= 3 && v.length <= 80 && /^[a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+$/.test(v);
}

export function parseClientMessage(
  raw: string,
): { ok: true; msg: ClientMessage } | { ok: false; code: ServerErrorCode; message: string } {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_CLIENT_PAYLOAD_BYTES) {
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

  switch (type) {
    case 'create_room': {
      if (!isFiniteNum(obj.version, 0, 1000)) {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Falta la versión del protocolo.' };
      }
      const catId = obj.catId !== undefined ? (isCatModelId(obj.catId) ? obj.catId : undefined) : undefined;
      const difficulty =
        obj.difficulty !== undefined && isDifficultyId(obj.difficulty) ? obj.difficulty : undefined;
      return {
        ok: true,
        msg: {
          type: 'create_room',
          version: Math.floor(obj.version),
          name: sanitizePlayerName(obj.name),
          catId,
          difficulty,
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
      return {
        ok: true,
        msg: {
          type: 'join_room',
          version: Math.floor(obj.version),
          code,
          name: sanitizePlayerName(obj.name),
          catId,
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

    case 'start_match':
      return { ok: true, msg: { type: 'start_match' } };

    case 'map_loaded':
      return { ok: true, msg: { type: 'map_loaded' } };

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

    case 'player_sound': {
      if (obj.kind !== 'meow' && obj.kind !== 'flashlight') {
        return { ok: false, code: 'INVALID_MESSAGE', message: 'Tipo de sonido inválido.' };
      }
      const mood = obj.mood === 'calm' || obj.mood === 'warn' ? obj.mood : undefined;
      const on = typeof obj.on === 'boolean' ? obj.on : undefined;
      return {
        ok: true,
        msg: { type: 'player_sound', kind: obj.kind, mood, on },
      };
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
