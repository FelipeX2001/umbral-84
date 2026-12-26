import { CatModelId } from '../characters';
import {
  ClientMessage,
  DifficultyId,
  DoorSyncState,
  PlayerSoundKind,
  PlayerStateSample,
  PROTOCOL_VERSION,
  RemotePlayerSnapshot,
  RoomSnapshot,
  ServerErrorCode,
  ServerMessage,
} from '../../shared/protocol';

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'unavailable';

export interface MultiplayerClientState {
  status: ConnectionStatus;
  playerId: string | null;
  room: RoomSnapshot | null;
  pingMs: number | null;
  errorCode: ServerErrorCode | 'SERVER_UNAVAILABLE' | null;
  errorMessage: string | null;
  noticeMessage: string | null;
}

export interface MultiplayerEventHandlers {
  onStateChange?: (state: MultiplayerClientState) => void;
  onMatchStarted?: (payload: {
    room: RoomSnapshot;
    spawns: Record<string, { x: number; y: number; z: number; yaw: number }>;
    doors: DoorSyncState[];
    remainingSec: number;
    serverTime: number;
  }) => void;
  onRejoinedMatch?: (payload: {
    room: RoomSnapshot;
    spawn?: { x: number; y: number; z: number; yaw: number };
    doors: DoorSyncState[];
    playersState: Record<string, RemotePlayerSnapshot>;
    serverTime: number;
  }) => void;
  onWorldSnapshot?: (payload: {
    serverTime: number;
    remainingSec: number;
    players: Record<string, RemotePlayerSnapshot>;
    doors: DoorSyncState[];
  }) => void;
  onDoorUpdated?: (door: DoorSyncState, actorId: string) => void;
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
    case 'RATE_LIMITED':
      return 'Demasiados envíos seguidos.';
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
        const wasPlaying = msg.room.phase === 'playing';
        this.playerId = msg.playerId;
        this.reconnectToken = msg.reconnectToken;
        this.room = msg.room;
        this.errorCode = null;
        this.errorMessage = null;
        this.noticeMessage = null;
        this.serverClockOffsetMs = msg.serverTime - Date.now();
        this.emitState();

        if (wasPlaying) {
          for (const ev of this.eventListeners) {
            ev.onRejoinedMatch?.({
              room: msg.room,
              spawn: msg.spawn,
              doors: msg.doors,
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
            doors: msg.doors,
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
        // Reconnect expiration or missing room while reconnecting clears stale session
        if (msg.code === 'RECONNECT_EXPIRED' || (msg.code === 'ROOM_NOT_FOUND' && this.room)) {
          this.room = null;
          this.playerId = null;
          this.reconnectToken = null;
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

  public leaveRoom(): void {
    this.clearTimers();
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.room) {
      this.sendRaw({ type: 'leave_room' });
    }
    this.room = null;
    this.playerId = null;
    this.reconnectToken = null;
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
