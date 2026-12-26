import crypto from 'crypto';
import { CAT_ROSTER, CatModelId } from '../game/characters';
import {
  crearColisiones,
  generarVegetacion,
  INICIO,
  MAPA,
  OBJETOS,
  Vegetacion,
} from '../game/assets/forest3d/forestLayout';
import { PROP_INFO } from '../game/assets/forest3d/forestPropInfo';
import { localAMundo, POSTURAS, WorldCollision } from '../game/assets/forest3d/worldCollision';
import {
  ClientMessage,
  DIFFICULTY_PRESETS,
  DifficultyId,
  DoorSyncState,
  EMPTY_ROOM_TTL_MS,
  MAX_ROOM_PLAYERS,
  MIN_MATCH_PLAYERS,
  PlayerStateSample,
  PROTOCOL_VERSION,
  RECONNECT_GRACE_MS,
  RemotePlayerSnapshot,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  RoomPhase,
  RoomPlayerInfo,
  RoomSnapshot,
  ServerErrorCode,
  ServerMessage,
  SNAPSHOT_HZ,
} from '../shared/protocol';

const PLAYER_COLLISION_RADIUS = 0.36;
const MAX_HORIZONTAL_SPEED = 9.8; // Generous headroom over ~6.1 m/s sprint to tolerate jitter
const MAX_VERTICAL_DELTA = 3.2;
const DOOR_INTERACT_RADIUS = 3.4;
const DOOR_BLOCK_MARGIN = 0.42;

export interface ConnectionSink {
  id: string;
  send: (msg: ServerMessage) => void;
}

interface DoorRecord {
  key: string;
  objectId: string;
  nodeName: string;
  closed: boolean;
  centerX: number;
  centerY: number;
  centerZ: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

interface LadderLink {
  bottom: { x: number; y: number; z: number };
  top: { x: number; y: number; z: number };
}

interface ServerPlayer {
  id: string;
  reconnectToken: string;
  name: string;
  catId: CatModelId;
  ready: boolean;
  joinedAt: number;
  connected: boolean;
  disconnectedAt: number | null;
  sink: ConnectionSink | null;
  lastSeq: number;
  lastStateServerMs: number;
  state: PlayerStateSample;
}

interface Room {
  code: string;
  phase: RoomPhase;
  difficulty: DifficultyId;
  hostId: string;
  createdAt: number;
  emptySince: number | null;
  matchStartedAt: number | null;
  remainingSec: number;
  players: Map<string, ServerPlayer>;
  collision: WorldCollision;
  doors: Map<string, DoorRecord>;
}

function createInitialPlayerState(spawn: { x: number; y: number; z: number; yaw: number }): PlayerStateSample {
  return {
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    yaw: spawn.yaw,
    pitch: 0,
    postura: 'de_pie',
    cameraView: 'third_person',
    flashlightOn: true,
    flashlightFocused: false,
    animPhase: 0,
    moveMag: 0,
    isSprinting: false,
    aplastado: 0,
  };
}

function buildDoorRecordsFromLayout(): Map<string, DoorRecord> {
  const doors = new Map<string, DoorRecord>();
  for (const obj of OBJETOS) {
    const info = PROP_INFO[obj.prop];
    if (!info || !info.articulaciones) continue;
    for (const art of info.articulaciones) {
      if (!art.bloqueo) continue;
      const b = art.bloqueo;
      const corners = [
        localAMundo(obj, b.x0, b.y0, b.z0),
        localAMundo(obj, b.x1, b.y0, b.z0),
        localAMundo(obj, b.x0, b.y0, b.z1),
        localAMundo(obj, b.x1, b.y0, b.z1),
        localAMundo(obj, b.x0, b.y1, b.z0),
        localAMundo(obj, b.x1, b.y1, b.z1),
      ];
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const c of corners) {
        if (c.x < minX) minX = c.x;
        if (c.x > maxX) maxX = c.x;
        if (c.y < minY) minY = c.y;
        if (c.y > maxY) maxY = c.y;
        if (c.z < minZ) minZ = c.z;
        if (c.z > maxZ) maxZ = c.z;
      }
      const key = `${obj.id}:${art.nodo}`;
      doors.set(key, {
        key,
        objectId: obj.id,
        nodeName: art.nodo,
        closed: false,
        centerX: (minX + maxX) * 0.5,
        centerY: (minY + maxY) * 0.5,
        centerZ: (minZ + maxZ) * 0.5,
        minX,
        maxX,
        minY,
        maxY,
        minZ,
        maxZ,
      });
    }
  }
  return doors;
}

function extractLadderLinksFromLayout(): LadderLink[] {
  const links: LadderLink[] = [];
  for (const obj of OBJETOS) {
    const puntos = PROP_INFO[obj.prop]?.puntos;
    if (!puntos) continue;
    const pBottom = puntos.escalera_abajo;
    const pTop = puntos.escalera_arriba;
    if (pBottom && pTop) {
      links.push({
        bottom: localAMundo(obj, pBottom[0], pBottom[1], pBottom[2]),
        top: localAMundo(obj, pTop[0], pTop[1], pTop[2]),
      });
    }
  }
  return links;
}

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly connectionToMembership = new Map<string, { roomCode: string; playerId: string }>();
  private readonly sharedVegetation: Vegetacion;
  private readonly ladderLinks: LadderLink[];
  private snapshotTimer: ReturnType<typeof setInterval> | null = null;
  private lastTickMs = Date.now();

  constructor() {
    this.sharedVegetation = generarVegetacion();
    this.ladderLinks = extractLadderLinksFromLayout();
  }

  public startLoop(): void {
    if (this.snapshotTimer) return;
    this.lastTickMs = Date.now();
    this.snapshotTimer = setInterval(() => {
      this.tick(Date.now());
    }, Math.round(1000 / SNAPSHOT_HZ));
  }

  public stopLoop(): void {
    if (this.snapshotTimer) {
      clearInterval(this.snapshotTimer);
      this.snapshotTimer = null;
    }
  }

  private createRoomCollision(): WorldCollision {
    const col = crearColisiones(this.sharedVegetation);
    // Match Level2OtherSide exploration mode: all doors start open and portal barrier is lowered
    for (const obj of OBJETOS) {
      const info = PROP_INFO[obj.prop];
      if (!info) continue;
      for (const art of info.articulaciones) {
        if (art.bloqueo) {
          col.cerrarPuerta(obj.id, art.nodo, false);
        }
      }
    }
    col.activar('barrera', false);
    return col;
  }

  private generateUniqueRoomCode(): string {
    for (let attempt = 0; attempt < 200; attempt++) {
      let code = '';
      const bytes = crypto.randomBytes(ROOM_CODE_LENGTH);
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('No se pudo generar un código de sala único.');
  }

  private findFreeSpawns(collision: WorldCollision, count: number): { x: number; y: number; z: number; yaw: number }[] {
    const results: { x: number; y: number; z: number; yaw: number }[] = [];
    const baseY = collision.pisoEn(INICIO.x, INICIO.z, INICIO.y);
    const minSep = 1.25;
    const alto = POSTURAS.de_pie.alto;

    const isAcceptable = (x: number, z: number): { x: number; y: number; z: number } | null => {
      const y = collision.pisoEn(x, z, baseY + 0.35);
      // Stay on the same floor plane as INICIO (avoid popping onto pool deck above basin)
      if (Math.abs(y - baseY) > 0.45) return null;
      if (!collision.cabe(x, z, y, PLAYER_COLLISION_RADIUS + 0.08, alto)) return null;
      for (const existing of results) {
        if (Math.hypot(existing.x - x, existing.z - z) < minSep) return null;
      }
      return { x, y, z };
    };

    // First slot tries INICIO itself
    const first = isAcceptable(INICIO.x, INICIO.z);
    if (first) {
      results.push({ ...first, yaw: INICIO.yaw });
    }

    // Expanding rings around INICIO (no hardcoded coordinates; adapts automatically to any INICIO)
    const radii = [1.45, 2.2, 3.0, 3.8, 4.6];
    for (const radius of radii) {
      if (results.length >= count) break;
      const steps = Math.max(8, Math.round(radius * 6));
      for (let i = 0; i < steps && results.length < count; i++) {
        const angle = (i / steps) * Math.PI * 2;
        const cx = INICIO.x + Math.cos(angle) * radius;
        const cz = INICIO.z + Math.sin(angle) * radius;
        const candidate = isAcceptable(cx, cz);
        if (candidate) {
          results.push({ ...candidate, yaw: INICIO.yaw });
        }
      }
    }

    // Safe fallback if space is somehow tighter than expected
    while (results.length < count) {
      const idx = results.length;
      const offsetX = ((idx % 3) - 1) * 0.95;
      const offsetZ = Math.floor(idx / 3) * 0.95;
      results.push({
        x: INICIO.x + offsetX,
        y: baseY,
        z: INICIO.z + offsetZ,
        yaw: INICIO.yaw,
      });
    }

    return results;
  }

  private getTakenCats(room: Room, excludePlayerId?: string): Set<CatModelId> {
    const taken = new Set<CatModelId>();
    for (const p of room.players.values()) {
      if (p.id !== excludePlayerId) {
        taken.add(p.catId);
      }
    }
    return taken;
  }

  private pickAvailableCat(room: Room, preferred?: CatModelId): CatModelId | null {
    const taken = this.getTakenCats(room);
    if (preferred && !taken.has(preferred)) return preferred;
    for (const cat of CAT_ROSTER) {
      if (!taken.has(cat.id)) return cat.id;
    }
    return null;
  }

  private serializeDoors(room: Room): DoorSyncState[] {
    const list: DoorSyncState[] = [];
    for (const d of room.doors.values()) {
      list.push({
        key: d.key,
        objectId: d.objectId,
        nodeName: d.nodeName,
        closed: d.closed,
      });
    }
    return list;
  }

  private serializePlayersState(room: Room): Record<string, RemotePlayerSnapshot> {
    const map: Record<string, RemotePlayerSnapshot> = {};
    for (const p of room.players.values()) {
      map[p.id] = {
        ...p.state,
        id: p.id,
        name: p.name,
        catId: p.catId,
        connected: p.connected,
        ts: p.lastStateServerMs,
      };
    }
    return map;
  }

  private serializeRoom(room: Room): RoomSnapshot {
    const players: RoomPlayerInfo[] = Array.from(room.players.values())
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => ({
        id: p.id,
        name: p.name,
        catId: p.catId,
        ready: p.ready,
        isHost: p.id === room.hostId,
        connected: p.connected,
        disconnectedAt: p.disconnectedAt,
      }));

    return {
      code: room.code,
      phase: room.phase,
      difficulty: room.difficulty,
      maxPlayers: MAX_ROOM_PLAYERS,
      availableCatsCount: CAT_ROSTER.length,
      remainingSec: Math.max(0, Math.ceil(room.remainingSec)),
      players,
    };
  }

  private sendError(sink: ConnectionSink, code: ServerErrorCode, message: string): void {
    sink.send({ type: 'error', code, message });
  }

  private broadcastToRoom(room: Room, msg: ServerMessage, excludePlayerId?: string): void {
    for (const p of room.players.values()) {
      if (excludePlayerId && p.id === excludePlayerId) continue;
      if (p.connected && p.sink) {
        p.sink.send(msg);
      }
    }
  }

  private broadcastRoomState(room: Room): void {
    this.broadcastToRoom(room, {
      type: 'room_state',
      room: this.serializeRoom(room),
      serverTime: Date.now(),
    });
  }

  private ensureValidHost(room: Room): void {
    const current = room.players.get(room.hostId);
    if (current && current.connected) return;
    const connectedCandidates = Array.from(room.players.values())
      .filter((p) => p.connected)
      .sort((a, b) => a.joinedAt - b.joinedAt);
    if (connectedCandidates.length > 0) {
      room.hostId = connectedCandidates[0].id;
      return;
    }
    const anyCandidates = Array.from(room.players.values()).sort((a, b) => a.joinedAt - b.joinedAt);
    if (anyCandidates.length > 0) {
      room.hostId = anyCandidates[0].id;
    }
  }

  private updateEmptyMarker(room: Room, now: number): void {
    let anyConnected = false;
    for (const p of room.players.values()) {
      if (p.connected) {
        anyConnected = true;
        break;
      }
    }
    if (anyConnected) {
      room.emptySince = null;
    } else if (room.emptySince === null) {
      room.emptySince = now;
    }
  }

  private detachConnectionIfInRoom(sink: ConnectionSink): void {
    const membership = this.connectionToMembership.get(sink.id);
    if (!membership) return;
    this.removePlayerImmediately(membership.roomCode, membership.playerId);
    this.connectionToMembership.delete(sink.id);
  }

  private removePlayerImmediately(roomCode: string, playerId: string): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;
    const player = room.players.get(playerId);
    if (!player) return;

    if (player.sink) {
      this.connectionToMembership.delete(player.sink.id);
    }
    room.players.delete(playerId);

    const now = Date.now();
    if (room.players.size === 0) {
      room.emptySince = now;
      return;
    }

    if (room.hostId === playerId) {
      this.ensureValidHost(room);
    }
    this.updateEmptyMarker(room, now);
    this.broadcastRoomState(room);
  }

  public handleMessage(sink: ConnectionSink, msg: ClientMessage): void {
    const now = Date.now();

    if (msg.type === 'ping') {
      sink.send({ type: 'pong', t: msg.t, serverTime: now });
      return;
    }

    if (msg.type === 'create_room') {
      if (msg.version !== PROTOCOL_VERSION) {
        this.sendError(
          sink,
          'VERSION_MISMATCH',
          'Tu versión del juego es distinta a la del servidor. Recarga la página.',
        );
        return;
      }
      this.detachConnectionIfInRoom(sink);

      const code = this.generateUniqueRoomCode();
      const difficulty: DifficultyId = msg.difficulty ?? 'normal';
      const collision = this.createRoomCollision();
      const doors = buildDoorRecordsFromLayout();
      const spawns = this.findFreeSpawns(collision, 1);

      const playerId = `p_${crypto.randomBytes(6).toString('hex')}`;
      const reconnectToken = crypto.randomBytes(16).toString('hex');
      const catId: CatModelId = msg.catId ?? CAT_ROSTER[0].id;

      const player: ServerPlayer = {
        id: playerId,
        reconnectToken,
        name: msg.name,
        catId,
        ready: false,
        joinedAt: now,
        connected: true,
        disconnectedAt: null,
        sink,
        lastSeq: 0,
        lastStateServerMs: now,
        state: createInitialPlayerState(spawns[0]),
      };

      const room: Room = {
        code,
        phase: 'lobby',
        difficulty,
        hostId: playerId,
        createdAt: now,
        emptySince: null,
        matchStartedAt: null,
        remainingSec: DIFFICULTY_PRESETS[difficulty].durationSec,
        players: new Map([[playerId, player]]),
        collision,
        doors,
      };

      this.rooms.set(code, room);
      this.connectionToMembership.set(sink.id, { roomCode: code, playerId });

      sink.send({
        type: 'room_joined',
        version: PROTOCOL_VERSION,
        playerId,
        reconnectToken,
        room: this.serializeRoom(room),
        doors: this.serializeDoors(room),
        playersState: this.serializePlayersState(room),
        spawn: spawns[0],
        serverTime: now,
      });
      return;
    }

    if (msg.type === 'join_room') {
      if (msg.version !== PROTOCOL_VERSION) {
        this.sendError(
          sink,
          'VERSION_MISMATCH',
          'Tu versión del juego es distinta a la del servidor. Recarga la página.',
        );
        return;
      }

      const room = this.rooms.get(msg.code);
      if (!room) {
        this.sendError(sink, 'ROOM_NOT_FOUND', 'No existe ninguna sala con ese código.');
        return;
      }

      if (room.players.size >= MAX_ROOM_PLAYERS) {
        this.sendError(sink, 'ROOM_FULL', 'La sala está llena (máximo 5 jugadores).');
        return;
      }

      if (room.players.size >= CAT_ROSTER.length) {
        this.sendError(sink, 'FIFTH_CAT_SOON', 'Pronto habrá un quinto gato.');
        return;
      }

      const catId = this.pickAvailableCat(room, msg.catId);
      if (!catId) {
        this.sendError(sink, 'FIFTH_CAT_SOON', 'Pronto habrá un quinto gato.');
        return;
      }

      this.detachConnectionIfInRoom(sink);

      const spawns = this.findFreeSpawns(room.collision, room.players.size + 1);
      const spawn = spawns[room.players.size] ?? spawns[0];
      const playerId = `p_${crypto.randomBytes(6).toString('hex')}`;
      const reconnectToken = crypto.randomBytes(16).toString('hex');

      const player: ServerPlayer = {
        id: playerId,
        reconnectToken,
        name: msg.name,
        catId,
        ready: false,
        joinedAt: now,
        connected: true,
        disconnectedAt: null,
        sink,
        lastSeq: 0,
        lastStateServerMs: now,
        state: createInitialPlayerState(spawn),
      };

      room.players.set(playerId, player);
      room.emptySince = null;
      this.ensureValidHost(room);
      this.connectionToMembership.set(sink.id, { roomCode: room.code, playerId });

      sink.send({
        type: 'room_joined',
        version: PROTOCOL_VERSION,
        playerId,
        reconnectToken,
        room: this.serializeRoom(room),
        doors: this.serializeDoors(room),
        playersState: this.serializePlayersState(room),
        spawn,
        serverTime: now,
      });

      this.broadcastRoomState(room);
      return;
    }

    if (msg.type === 'reconnect_room') {
      if (msg.version !== PROTOCOL_VERSION) {
        this.sendError(
          sink,
          'VERSION_MISMATCH',
          'Tu versión del juego es distinta a la del servidor. Recarga la página.',
        );
        return;
      }
      const room = this.rooms.get(msg.code);
      if (!room) {
        this.sendError(sink, 'ROOM_NOT_FOUND', 'La sala ya no existe.');
        return;
      }

      let found: ServerPlayer | null = null;
      for (const p of room.players.values()) {
        if (p.reconnectToken === msg.reconnectToken) {
          found = p;
          break;
        }
      }

      if (!found) {
        this.sendError(sink, 'RECONNECT_EXPIRED', 'Tu cupo en la sala expiró. Vuelve a unirte.');
        return;
      }

      if (found.sink && found.sink.id !== sink.id) {
        this.connectionToMembership.delete(found.sink.id);
      }

      found.sink = sink;
      found.connected = true;
      found.disconnectedAt = null;
      found.lastStateServerMs = now;
      room.emptySince = null;
      this.connectionToMembership.set(sink.id, { roomCode: room.code, playerId: found.id });

      sink.send({
        type: 'room_joined',
        version: PROTOCOL_VERSION,
        playerId: found.id,
        reconnectToken: found.reconnectToken,
        room: this.serializeRoom(room),
        doors: this.serializeDoors(room),
        playersState: this.serializePlayersState(room),
        spawn: {
          x: found.state.x,
          y: found.state.y,
          z: found.state.z,
          yaw: found.state.yaw,
        },
        serverTime: now,
      });

      this.broadcastRoomState(room);
      return;
    }

    // All remaining messages require an active room membership derived from the socket
    const membership = this.connectionToMembership.get(sink.id);
    if (!membership) {
      this.sendError(sink, 'ROOM_NOT_FOUND', 'No estás dentro de una sala.');
      return;
    }
    const room = this.rooms.get(membership.roomCode);
    const player = room?.players.get(membership.playerId);
    if (!room || !player) {
      this.connectionToMembership.delete(sink.id);
      this.sendError(sink, 'ROOM_NOT_FOUND', 'La sala ya no existe.');
      return;
    }

    switch (msg.type) {
      case 'leave_room':
        this.removePlayerImmediately(room.code, player.id);
        return;

      case 'set_name':
        player.name = msg.name;
        this.broadcastRoomState(room);
        return;

      case 'select_cat': {
        if (room.phase !== 'lobby') {
          this.sendError(sink, 'MATCH_IN_PROGRESS', 'No puedes cambiar de gato durante la partida.');
          return;
        }
        const taken = this.getTakenCats(room, player.id);
        if (taken.has(msg.catId)) {
          this.sendError(sink, 'CAT_TAKEN', 'Ese gato ya fue elegido por otro jugador.');
          return;
        }
        player.catId = msg.catId;
        this.broadcastRoomState(room);
        return;
      }

      case 'set_ready': {
        if (room.phase !== 'lobby') return;
        player.ready = msg.ready;
        this.broadcastRoomState(room);
        return;
      }

      case 'set_difficulty': {
        if (room.hostId !== player.id) {
          this.sendError(sink, 'NOT_HOST', 'Solo el anfitrión puede cambiar la dificultad.');
          return;
        }
        if (room.phase !== 'lobby') {
          this.sendError(sink, 'MATCH_IN_PROGRESS', 'No se puede cambiar la dificultad en partida.');
          return;
        }
        room.difficulty = msg.difficulty;
        room.remainingSec = DIFFICULTY_PRESETS[msg.difficulty].durationSec;
        this.broadcastRoomState(room);
        return;
      }

      case 'start_match': {
        if (room.hostId !== player.id) {
          this.sendError(sink, 'NOT_HOST', 'Solo el anfitrión puede iniciar la partida.');
          return;
        }
        if (room.phase !== 'lobby') return;

        const connectedPlayers = Array.from(room.players.values()).filter((p) => p.connected);
        if (connectedPlayers.length < MIN_MATCH_PLAYERS) {
          this.sendError(sink, 'NOT_ENOUGH_PLAYERS', 'Se necesitan al menos 2 jugadores para iniciar.');
          return;
        }

        const unready = connectedPlayers.find((p) => !p.ready && p.id !== room.hostId);
        if (unready) {
          this.sendError(sink, 'NOT_ALL_READY', 'Todos los jugadores deben marcar "Listo" antes de iniciar.');
          return;
        }

        this.startMatch(room, now);
        return;
      }

      case 'player_state': {
        if (room.phase !== 'playing') return;
        if (msg.seq < player.lastSeq) return;
        player.lastSeq = msg.seq;
        this.applyPlayerStateUpdate(room, player, msg.state, now);
        return;
      }

      case 'toggle_door': {
        if (room.phase !== 'playing') return;
        this.handleToggleDoor(room, player, msg.objectId, msg.nodeName);
        return;
      }

      case 'player_sound': {
        if (room.phase !== 'playing') return;
        this.broadcastToRoom(
          room,
          {
            type: 'player_sound',
            playerId: player.id,
            catId: player.catId,
            kind: msg.kind,
            x: player.state.x,
            y: player.state.y,
            z: player.state.z,
            mood: msg.mood,
            on: msg.on,
          },
          player.id,
        );
        return;
      }
    }
  }

  private startMatch(room: Room, now: number): void {
    room.phase = 'playing';
    room.matchStartedAt = now;
    room.remainingSec = DIFFICULTY_PRESETS[room.difficulty].durationSec;

    // Reset all doors to open at match start
    for (const door of room.doors.values()) {
      door.closed = false;
      room.collision.cerrarPuerta(door.objectId, door.nodeName, false);
    }

    const orderedPlayers = Array.from(room.players.values()).sort((a, b) => a.joinedAt - b.joinedAt);
    const spawnList = this.findFreeSpawns(room.collision, orderedPlayers.length);
    const spawns: Record<string, { x: number; y: number; z: number; yaw: number }> = {};

    orderedPlayers.forEach((p, idx) => {
      const sp = spawnList[idx] ?? spawnList[0];
      p.state = createInitialPlayerState(sp);
      p.lastStateServerMs = now;
      p.lastSeq = 0;
      spawns[p.id] = sp;
    });

    this.broadcastToRoom(room, {
      type: 'match_started',
      room: this.serializeRoom(room),
      spawns,
      doors: this.serializeDoors(room),
      remainingSec: room.remainingSec,
      serverTime: now,
    });
  }

  private isValidLadderTransition(
    prev: { x: number; y: number; z: number },
    next: { x: number; y: number; z: number },
  ): boolean {
    for (const link of this.ladderLinks) {
      const prevNearBottom = Math.hypot(prev.x - link.bottom.x, prev.z - link.bottom.z) < 2.2;
      const nextNearTop = Math.hypot(next.x - link.top.x, next.z - link.top.z) < 2.2;
      if (prevNearBottom && nextNearTop) return true;

      const prevNearTop = Math.hypot(prev.x - link.top.x, prev.z - link.top.z) < 2.2;
      const nextNearBottom = Math.hypot(next.x - link.bottom.x, next.z - link.bottom.z) < 2.2;
      if (prevNearTop && nextNearBottom) return true;
    }
    return false;
  }

  private applyPlayerStateUpdate(
    room: Room,
    player: ServerPlayer,
    next: PlayerStateSample,
    now: number,
  ): void {
    // Clamp server-measured dt so returning from background tabs never produces speed bursts
    const rawDt = (now - player.lastStateServerMs) / 1000;
    const clampedDt = Math.max(0.05, Math.min(0.4, rawDt));

    const prev = player.state;
    const horizDist = Math.hypot(next.x - prev.x, next.z - prev.z);
    const vertDist = Math.abs(next.y - prev.y);

    const outOfMapBounds =
      next.x < MAPA.x0 || next.x > MAPA.x1 || next.z < MAPA.z0 || next.z > MAPA.z1 || next.y < -10 || next.y > 25;

    const isLadderJump = this.isValidLadderTransition(prev, next);
    const maxAllowedHoriz = Math.max(1.2, MAX_HORIZONTAL_SPEED * clampedDt);
    const speedViolation = !isLadderJump && (horizDist > maxAllowedHoriz || vertDist > MAX_VERTICAL_DELTA);

    if (outOfMapBounds || speedViolation) {
      player.lastStateServerMs = now;
      player.sink?.send({
        type: 'pos_correction',
        x: prev.x,
        y: prev.y,
        z: prev.z,
        reason: outOfMapBounds ? 'bounds' : 'speed',
      });
      return;
    }

    // Validate posture/space loosely against authoritative collision (only reject hard penetration into closed doors/walls)
    const alto = POSTURAS[next.postura].alto;
    const fitsAtNext = room.collision.cabe(next.x, next.z, next.y, PLAYER_COLLISION_RADIUS * 0.65, alto * 0.85);
    if (!fitsAtNext && horizDist > 0.25 && !isLadderJump) {
      // Slide softly via server collision instead of rubber-banding unnecessarily
      const moved = room.collision.mover(
        prev.x,
        prev.z,
        prev.y,
        next.x - prev.x,
        next.z - prev.z,
        PLAYER_COLLISION_RADIUS,
        alto,
      );
      player.state = {
        ...next,
        x: moved.x,
        y: moved.y,
        z: moved.z,
      };
      player.lastStateServerMs = now;
      if (Math.hypot(moved.x - next.x, moved.z - next.z) > 0.7) {
        player.sink?.send({
          type: 'pos_correction',
          x: moved.x,
          y: moved.y,
          z: moved.z,
          reason: 'collision',
        });
      }
      return;
    }

    player.state = next;
    player.lastStateServerMs = now;
  }

  private isPlayerBlockingDoor(door: DoorRecord, p: ServerPlayer): boolean {
    const sx = p.state.x;
    const sy = p.state.y;
    const sz = p.state.z;
    return (
      sx >= door.minX - DOOR_BLOCK_MARGIN &&
      sx <= door.maxX + DOOR_BLOCK_MARGIN &&
      sz >= door.minZ - DOOR_BLOCK_MARGIN &&
      sz <= door.maxZ + DOOR_BLOCK_MARGIN &&
      sy + 1.4 >= door.minY &&
      sy <= door.maxY
    );
  }

  private handleToggleDoor(
    room: Room,
    actor: ServerPlayer,
    objectId: string,
    nodeName: string,
  ): void {
    const key = `${objectId}:${nodeName}`;
    const door = room.doors.get(key);
    if (!door) return;

    const dist = Math.hypot(
      actor.state.x - door.centerX,
      actor.state.y + 0.7 - door.centerY,
      actor.state.z - door.centerZ,
    );
    if (dist > DOOR_INTERACT_RADIUS) {
      if (actor.sink) {
        this.sendError(actor.sink, 'DOOR_TOO_FAR', 'Acércate más para usar la puerta.');
      }
      return;
    }

    const nextClosed = !door.closed;
    if (nextClosed) {
      for (const p of room.players.values()) {
        if (this.isPlayerBlockingDoor(door, p)) {
          if (actor.sink) {
            this.sendError(actor.sink, 'DOOR_BLOCKED', 'Alguien está en el umbral de la puerta.');
          }
          return;
        }
      }
    }

    door.closed = nextClosed;
    room.collision.cerrarPuerta(door.objectId, door.nodeName, nextClosed);

    this.broadcastToRoom(room, {
      type: 'door_updated',
      door: {
        key: door.key,
        objectId: door.objectId,
        nodeName: door.nodeName,
        closed: door.closed,
      },
      actorId: actor.id,
    });
  }

  public handleDisconnect(sink: ConnectionSink): void {
    const membership = this.connectionToMembership.get(sink.id);
    if (!membership) return;
    this.connectionToMembership.delete(sink.id);

    const room = this.rooms.get(membership.roomCode);
    if (!room) return;
    const player = room.players.get(membership.playerId);
    if (!player) return;

    const now = Date.now();
    player.connected = false;
    player.disconnectedAt = now;
    player.sink = null;
    // Stop remote ghost movement immediately
    player.state.moveMag = 0;
    player.state.isSprinting = false;

    this.ensureValidHost(room);
    this.updateEmptyMarker(room, now);
    this.broadcastRoomState(room);
  }

  private tick(now: number): void {
    const dtSec = Math.max(0, Math.min(0.5, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;

    for (const [code, room] of this.rooms.entries()) {
      let roomChanged = false;

      // 1. Expire players disconnected for > 60 seconds
      for (const [pid, p] of room.players.entries()) {
        if (!p.connected && p.disconnectedAt !== null && now - p.disconnectedAt >= RECONNECT_GRACE_MS) {
          room.players.delete(pid);
          roomChanged = true;
          if (room.hostId === pid) {
            this.ensureValidHost(room);
          }
        }
      }

      this.updateEmptyMarker(room, now);

      // 2. Delete empty rooms 2 minutes after last player disconnected/left
      if (room.emptySince !== null && now - room.emptySince >= EMPTY_ROOM_TTL_MS) {
        this.rooms.delete(code);
        continue;
      }

      if (roomChanged) {
        this.broadcastRoomState(room);
      }

      // 3. Advance match clock and broadcast 15 Hz world snapshot
      if (room.phase === 'playing') {
        room.remainingSec = Math.max(0, room.remainingSec - dtSec);

        if (room.remainingSec <= 0) {
          // Time up -> return room to lobby
          room.phase = 'lobby';
          room.matchStartedAt = null;
          room.remainingSec = DIFFICULTY_PRESETS[room.difficulty].durationSec;
          for (const p of room.players.values()) {
            p.ready = false;
          }
          for (const d of room.doors.values()) {
            d.closed = false;
            room.collision.cerrarPuerta(d.objectId, d.nodeName, false);
          }
          this.broadcastToRoom(room, {
            type: 'time_up',
            room: this.serializeRoom(room),
            serverTime: now,
          });
          continue;
        }

        const snapshot: ServerMessage = {
          type: 'world_snapshot',
          serverTime: now,
          remainingSec: Math.ceil(room.remainingSec),
          players: this.serializePlayersState(room),
          doors: this.serializeDoors(room),
        };
        this.broadcastToRoom(room, snapshot);
      }
    }
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }
}
