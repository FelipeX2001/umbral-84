import { CatModelId } from '../characters';
import {
  ClientMessage,
  DifficultyId,
  DoorSyncState,
  normalizeRoomCode,
  PlayerSoundKind,
  PlayerStateSample,
  PROTOCOL_VERSION,
  RemotePlayerSnapshot,
  RoomSnapshot,
  ServerErrorCode,
  ServerMessage,
} from '../../shared/protocol';

const SESSION_STORAGE_KEY = 'umbral84_mp_reconnect_session';

interface StoredReconnectSession {
  code: string;
  reconnectToken: string;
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

export interface MultiplayerClientState {
  status: ConnectionStatus;
  playerId: string | null;
  room: RoomSnapshot | null;
  savedSessionCode: string | null;
  pingMs: number | null;
  errorCode: ServerErrorCode | 'SERVER_UNAVAILABLE' | null;
  errorMessage: string | null;
  noticeMessage: string | null;
}

export interface MultiplayerEventHandlers {
  onStateChange?: (state: MultiplayerClientState) => void;
  onMatchLoading?: (payload: {
    room: RoomSnapshot;
    spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
    doors: DoorSyncState[];
    serverTime: number;
  }) => void;
  onMatchStarted?: (payload: {
    room: RoomSnapshot;
    spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
    doors: DoorSyncState[];
    hidingSpots: Record<string, string>;
    playersState: Record<string, RemotePlayerSnapshot>;
    remainingSec: number;
    serverTime: number;
  }) => void;
  onRejoinedMatch?: (payload: {
    room: RoomSnapshot;
    spawn?: { x: number; y: number; z: number; yaw: number };
    doors: DoorSyncState[];
    hidingSpots: Record<string, string>;
    playersState: Record<string, RemotePlayerSnapshot>;
    serverTime: number;
  }) => void;
  onWorldSnapshot?: (payload: {
    serverTime: number;
    remainingSec: number;
    players: Record<string, RemotePlayerSnapshot>;
  }) => void;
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
    mood?: 'calm' | 'warn';
    on?: boolean;
  }) => void;
  onTimeUp?: (room: RoomSnapshot) => void;
  onError?: (code: ServerErrorCode | 'SERVER_UNAVAILABLE', message: string) => void;
}

const BACKOFF_MS = [1000, 2000, 4000, 6000];
const PING_INTERVAL_MS = 2500;

export function mapErrorMessage(code: ServerErrorCode | 'SERVER_UNAVAILABLE', fallback?: string): string {
  switch (code) {
    case 'ROOM_FULL':
      return 'La sala está llena (máximo 5 jugadores).';
    case 'FIFTH_CAT_SOON':
      return 'Pronto habrá un quinto gato.';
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
    case 'HIDING_OCCUPIED':
      return 'Ese escondite ya está ocupado.';
    case 'HIDING_TOO_FAR':
      return 'Acércate más para esconderte ahí.';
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
  private storedSession: StoredReconnectSession | null = loadStoredSession();
  private attemptingSavedResume = false;
  private pingMs: number | null = null;
  private serverClockOffsetMs = 0;
  private errorCode: ServerErrorCode | 'SERVER_UNAVAILABLE' | null = null;
  private errorMessage: string | null = null;
  private noticeMessage: string | null = null;

  private pendingOpenMessages: ClientMessage[] = [];
  private stateSeq = 0;
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private manualClose = false;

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

  public getState(): MultiplayerClientState {
    return {
      status: this.status,
      playerId: this.playerId,
      room: this.room,
      savedSessionCode: this.room ? null : (this.storedSession?.code ?? null),
      pingMs: this.pingMs,
      errorCode: this.errorCode,
      errorMessage: this.errorMessage,
      noticeMessage: this.noticeMessage,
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

      // If we were already inside a room, immediately re-authenticate with our reconnectToken
      if (this.room && this.reconnectToken) {
        this.sendRaw({
          type: 'reconnect_room',
          version: PROTOCOL_VERSION,
          code: this.room.code,
          reconnectToken: this.reconnectToken,
        });
      }

      // Flush queued messages (create_room / join_room)
      const queued = this.pendingOpenMessages.splice(0);
      for (const m of queued) {
        this.sendRaw(m);
      }

      this.startPingLoop();
      this.emitState();
    };

    socket.onmessage = (event) => {
      if (this.ws !== socket) return;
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
        this.attemptingSavedResume = false;
        this.storedSession = { code: msg.room.code, reconnectToken: msg.reconnectToken };
        saveStoredSession(msg.room.code, msg.reconnectToken);
        this.errorCode = null;
        this.errorMessage = null;
        this.noticeMessage = null;
        this.serverClockOffsetMs = msg.serverTime - Date.now();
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
              serverTime: msg.serverTime,
            });
          }
        } else if (msg.room.phase === 'playing') {
          for (const ev of this.eventListeners) {
            ev.onRejoinedMatch?.({
              room: msg.room,
              spawn: msg.spawn,
              doors: msg.doors,
              hidingSpots: msg.hidingSpots ?? {},
              playersState: msg.playersState,
              serverTime: msg.serverTime,
            });
          }
        }
        return;
      }

      case 'room_state': {
        this.room = msg.room;
        this.emitState();
        return;
      }

      case 'match_loading': {
        this.room = msg.room;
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
            serverTime: msg.serverTime,
          });
        }
        return;
      }

      case 'match_started': {
        this.room = msg.room;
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
            remainingSec: msg.remainingSec,
            serverTime: msg.serverTime,
          });
        }
        return;
      }

      case 'world_snapshot': {
        if (this.room) {
          this.room = { ...this.room, remainingSec: msg.remainingSec };
        }
        for (const ev of this.eventListeners) {
          ev.onWorldSnapshot?.({
            serverTime: msg.serverTime,
            remainingSec: msg.remainingSec,
            players: msg.players,
          });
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
            mood: msg.mood,
            on: msg.on,
          });
        }
        return;
      }

      case 'time_up': {
        this.room = msg.room;
        this.noticeMessage = 'Se acabó el tiempo de la partida. De vuelta a la sala.';
        this.emitState();
        for (const ev of this.eventListeners) {
          ev.onTimeUp?.(msg.room);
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

  public createRoom(name: string, catId?: CatModelId, difficulty: DifficultyId = 'normal'): void {
    this.clearError();
    this.room = null;
    this.playerId = null;
    this.reconnectToken = null;
    this.pendingOpenMessages.length = 0;
    this.sendOrQueue({
      type: 'create_room',
      version: PROTOCOL_VERSION,
      name,
      catId,
      difficulty,
    });
  }

  public joinRoom(code: string, name: string, catId?: CatModelId): void {
    this.clearError();
    this.room = null;
    this.playerId = null;
    this.reconnectToken = null;
    this.pendingOpenMessages.length = 0;
    this.sendOrQueue({
      type: 'join_room',
      version: PROTOCOL_VERSION,
      code: code.trim().toUpperCase(),
      name,
      catId,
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

  public setReady(ready: boolean): void {
    this.sendRaw({ type: 'set_ready', ready });
  }

  public setDifficulty(difficulty: DifficultyId): void {
    this.sendRaw({ type: 'set_difficulty', difficulty });
  }

  public startMatch(): void {
    this.clearError();
    this.sendRaw({ type: 'start_match' });
  }

  public sendMapLoaded(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room) {
      return;
    }
    if (this.room.phase !== 'loading' && this.room.phase !== 'playing') {
      return;
    }
    this.sendRaw({ type: 'map_loaded' });
  }

  public sendPlayerState(state: PlayerStateSample): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || this.room.phase !== 'playing') {
      return;
    }
    this.stateSeq += 1;
    this.sendRaw({
      type: 'player_state',
      seq: this.stateSeq,
      state,
    });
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

  public sendPlayerSound(kind: PlayerSoundKind, opts?: { mood?: 'calm' | 'warn'; on?: boolean }): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.room || this.room.phase !== 'playing') {
      return;
    }
    this.sendRaw({
      type: 'player_sound',
      kind,
      mood: opts?.mood,
      on: opts?.on,
    });
  }

  public disconnect(): void {
    this.manualClose = true;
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
    this.pingMs = null;
    this.status = 'idle';
    this.emitState();
  }
}
