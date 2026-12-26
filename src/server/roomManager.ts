import crypto from 'crypto';
import { CAT_ROSTER, CatModelId } from '../game/characters';
import {
  crearColisiones,
  generarVegetacion,
  INICIO,
  MAPA,
  OBJETOS,
  puntoDe,
  Vegetacion,
} from '../game/assets/forest3d/forestLayout';
import { getPropBuffer, PropName } from '../game/assets/forest3d/forestProps';
import { PROP_INFO } from '../game/assets/forest3d/forestPropInfo';
import { localAMundo, POSTURAS, WorldCollision } from '../game/assets/forest3d/worldCollision';
import {
  ClientMessage,
  CREATE_ROOM_COOLDOWN_MS,
  DIFFICULTY_PRESETS,
  DifficultyId,
  DoorSyncState,
  EMPTY_ROOM_TTL_MS,
  LOADING_TIMEOUT_MS,
  MAX_ROOM_PLAYERS,
  MAX_TOTAL_ROOMS,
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
  isFurniture: boolean;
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

interface HidingSpotRecord {
  id: string;
  objectId: string;
  pointName: string;
  x: number;
  y: number;
  z: number;
  wardrobeDoorKey: string | null;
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
  loaded: boolean;
  joinedAt: number;
  connected: boolean;
  disconnectedAt: number | null;
  sink: ConnectionSink | null;
  lastSeq: number;
  lastStateServerMs: number;
  hidingSpotId: string | null;
  state: PlayerStateSample;
}

interface Room {
  code: string;
  phase: RoomPhase;
  difficulty: DifficultyId;
  hostId: string;
  createdAt: number;
  emptySince: number | null;
  loadingStartedAt: number | null;
  loadingDeadlineMs: number | null;
  lastLoadingSecBroadcast: number;
  matchStartedAt: number | null;
  remainingSec: number;
  players: Map<string, ServerPlayer>;
  collision: WorldCollision;
  doors: Map<string, DoorRecord>;
  hidingOccupancy: Map<string, string>; // spotId -> playerId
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
    oculto: false,
  };
}

/**
 * Extracts local node translations directly from a GLB binary's JSON chunk without Three.js.
 * Used on the server to locate furniture door hinges (puerta_ropero, puerta_armario) dynamically.
 */
async function readGlbNodeLocalPositions(prop: PropName): Promise<Map<string, [number, number, number]>> {
  const result = new Map<string, [number, number, number]>();
  try {
    const buf = await getPropBuffer(prop);
    if (!buf || buf.byteLength < 20) return result;
    const view = new DataView(buf);
    const jsonLen = view.getUint32(12, true);
    const jsonBytes = new Uint8Array(buf, 20, jsonLen);
    const jsonText = new TextDecoder('utf-8').decode(jsonBytes);
    const gltf = JSON.parse(jsonText) as {
      nodes?: Array<{ name?: string; translation?: [number, number, number]; children?: number[] }>;
    };
    const nodes = gltf.nodes ?? [];
    const parentOf = new Map<number, number>();
    nodes.forEach((n, idx) => {
      if (n.children) {
        for (const c of n.children) parentOf.set(c, idx);
      }
    });
    const worldPosOf = (idx: number): [number, number, number] => {
      let x = 0;
      let y = 0;
      let z = 0;
      let cur: number | undefined = idx;
      let guard = 0;
      while (cur !== undefined && guard < 20) {
        const node = nodes[cur];
        if (node?.translation) {
          x += node.translation[0];
          y += node.translation[1];
          z += node.translation[2];
        }
        cur = parentOf.get(cur);
        guard++;
      }
      return [x, y, z];
    };
    nodes.forEach((n, idx) => {
      if (n.name) {
        result.set(n.name, worldPosOf(idx));
      }
    });
  } catch {
    // Ignore if prop buffer is unavailable
  }
  return result;
}

function buildDoorRecordsFromLayout(
  glbNodePosCache: Map<PropName, Map<string, [number, number, number]>>,
): Map<string, DoorRecord> {
  const doors = new Map<string, DoorRecord>();
  for (const obj of OBJETOS) {
    const info = PROP_INFO[obj.prop];
    if (!info || !info.articulaciones) continue;
    for (const art of info.articulaciones) {
      const isFurniture = art.nodo === 'puerta_ropero' || art.nodo === 'puerta_armario';
      if (!art.bloqueo && !isFurniture) continue;
      const key = `${obj.id}:${art.nodo}`;
      if (art.bloqueo) {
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
        doors.set(key, {
          key,
          objectId: obj.id,
          nodeName: art.nodo,
          isFurniture: false,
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
      } else {
        // Furniture door without bloqueo: resolve world hinge position from cached GLB JSON header
        const propNodes = glbNodePosCache.get(obj.prop);
        const localPos = propNodes?.get(art.nodo) ?? [0, 0, 0];
        const worldPos = localAMundo(obj, localPos[0], localPos[1], localPos[2]);
        doors.set(key, {
          key,
          objectId: obj.id,
          nodeName: art.nodo,
          isFurniture: true,
          closed: false,
          centerX: worldPos.x,
          centerY: worldPos.y + 0.9,
          centerZ: worldPos.z,
          minX: worldPos.x - 0.5,
          maxX: worldPos.x + 0.5,
          minY: worldPos.y,
          maxY: worldPos.y + 1.9,
          minZ: worldPos.z - 0.5,
          maxZ: worldPos.z + 0.5,
        });
      }
    }
  }
  return doors;
}

function extractHidingSpotsFromLayout(
  doorTemplate: Map<string, DoorRecord>,
): Map<string, HidingSpotRecord> {
  const spots = new Map<string, HidingSpotRecord>();
  for (const obj of OBJETOS) {
    const puntos = PROP_INFO[obj.prop]?.puntos;
    if (!puntos) continue;
    for (const pointName of Object.keys(puntos)) {
      if (
        !pointName.startsWith('acostado_') &&
        !pointName.startsWith('agachado_') &&
        !pointName.startsWith('escondite_')
      ) {
        continue;
      }
      const wp = puntoDe(obj.id, pointName);
      if (!wp) continue;
      let wardrobeDoorKey: string | null = null;
      if (pointName.startsWith('escondite_')) {
        let bestDist = 1.0;
        for (const door of doorTemplate.values()) {
          if (!door.isFurniture || door.objectId !== obj.id) continue;
          const dHoriz = Math.hypot(door.centerX - wp.x, door.centerZ - wp.z);
          const dVert = Math.abs(door.minY - wp.y);
          if (dHoriz < bestDist && dVert < 1.5) {
            bestDist = dHoriz;
            wardrobeDoorKey = door.key;
          }
        }
      }
      const id = `${obj.id}:${pointName}`;
      spots.set(id, {
        id,
        objectId: obj.id,
        pointName,
        x: wp.x,
        y: wp.y,
        z: wp.z,
        wardrobeDoorKey,
      });
    }
  }
  return spots;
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
  private readonly lastRoomCreateByConn = new Map<string, number>();
  private readonly sharedVegetation: Vegetacion;
  private readonly ladderLinks: LadderLink[];
  private readonly glbNodePosCache = new Map<PropName, Map<string, [number, number, number]>>();
  private hidingSpots: Map<string, HidingSpotRecord>;
  public readonly ready: Promise<void>;
  private snapshotTimer: ReturnType<typeof setInterval> | null = null;
  private lastTickMs = Date.now();

  constructor() {
    this.sharedVegetation = generarVegetacion();
    this.ladderLinks = extractLadderLinksFromLayout();
    const doorTemplate = buildDoorRecordsFromLayout(this.glbNodePosCache);
    this.hidingSpots = extractHidingSpotsFromLayout(doorTemplate);
    this.ready = this.preloadFurnitureDoorGeometry();
  }

  private async preloadFurnitureDoorGeometry(): Promise<void> {
    const furnitureProps = new Set<PropName>();
    for (const obj of OBJETOS) {
      const info = PROP_INFO[obj.prop];
      if (!info?.articulaciones) continue;
      for (const art of info.articulaciones) {
        if (art.nodo === 'puerta_ropero' || art.nodo === 'puerta_armario') {
          furnitureProps.add(obj.prop);
        }
      }
    }
    await Promise.all(
      Array.from(furnitureProps).map(async (prop) => {
        const nodes = await readGlbNodeLocalPositions(prop);
        this.glbNodePosCache.set(prop, nodes);
      }),
    );
    const updatedTemplate = buildDoorRecordsFromLayout(this.glbNodePosCache);
    this.hidingSpots = extractHidingSpotsFromLayout(updatedTemplate);
    for (const room of this.rooms.values()) {
      for (const [key, fresh] of updatedTemplate.entries()) {
        if (!fresh.isFurniture) continue;
        const existing = room.doors.get(key);
        if (existing) {
          existing.centerX = fresh.centerX;
          existing.centerY = fresh.centerY;
          existing.centerZ = fresh.centerZ;
          existing.minX = fresh.minX;
          existing.maxX = fresh.maxX;
          existing.minY = fresh.minY;
          existing.maxY = fresh.maxY;
          existing.minZ = fresh.minZ;
          existing.maxZ = fresh.maxZ;
        }
      }
    }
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

  private serializeHidingSpots(room: Room): Record<string, string> {
    const map: Record<string, string> = {};
    for (const [spotId, pid] of room.hidingOccupancy.entries()) {
      map[spotId] = pid;
    }
    return map;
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

  private serializeRoom(room: Room, now = Date.now()): RoomSnapshot {
    const players: RoomPlayerInfo[] = Array.from(room.players.values())
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => ({
        id: p.id,
        name: p.name,
        catId: p.catId,
        ready: p.ready,
        loaded: p.loaded,
        isHost: p.id === room.hostId,
        connected: p.connected,
        disconnectedAt: p.disconnectedAt,
      }));

    const loadingRemainingSec =
      room.phase === 'loading' && room.loadingDeadlineMs !== null
        ? Math.max(0, Math.ceil((room.loadingDeadlineMs - now) / 1000))
        : 0;

    return {
      code: room.code,
      phase: room.phase,
      difficulty: room.difficulty,
      maxPlayers: MAX_ROOM_PLAYERS,
      availableCatsCount: CAT_ROSTER.length,
      remainingSec: Math.max(0, Math.ceil(room.remainingSec)),
      loadingRemainingSec,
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

    this.releasePlayerHidingSpot(room, player, true);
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
    if (room.phase === 'loading') {
      this.maybeTransitionLoadingToPlaying(room, now);
    }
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

      const lastCreate = this.lastRoomCreateByConn.get(sink.id);
      if (lastCreate !== undefined && now - lastCreate < CREATE_ROOM_COOLDOWN_MS) {
        const waitSec = Math.max(1, Math.ceil((CREATE_ROOM_COOLDOWN_MS - (now - lastCreate)) / 1000));
        this.sendError(
          sink,
          'CREATE_ROOM_COOLDOWN',
          `Espera ${waitSec} s antes de crear otra sala (máximo 1 cada 5 segundos).`,
        );
        return;
      }

      if (this.rooms.size >= MAX_TOTAL_ROOMS) {
        this.sendError(
          sink,
          'MAX_ROOMS_REACHED',
          `El servidor alcanzó el límite de ${MAX_TOTAL_ROOMS} salas activas. Intenta más tarde.`,
        );
        return;
      }

      this.detachConnectionIfInRoom(sink);
      this.lastRoomCreateByConn.set(sink.id, now);

      const code = this.generateUniqueRoomCode();
      const difficulty: DifficultyId = msg.difficulty ?? 'normal';
      const collision = this.createRoomCollision();
      const doors = buildDoorRecordsFromLayout(this.glbNodePosCache);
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
        loaded: false,
        joinedAt: now,
        connected: true,
        disconnectedAt: null,
        sink,
        lastSeq: 0,
        lastStateServerMs: now,
        hidingSpotId: null,
        state: createInitialPlayerState(spawns[0]),
      };

      const room: Room = {
        code,
        phase: 'lobby',
        difficulty,
        hostId: playerId,
        createdAt: now,
        emptySince: null,
        loadingStartedAt: null,
        loadingDeadlineMs: null,
        lastLoadingSecBroadcast: -1,
        matchStartedAt: null,
        remainingSec: DIFFICULTY_PRESETS[difficulty].durationSec,
        players: new Map([[playerId, player]]),
        collision,
        doors,
        hidingOccupancy: new Map(),
      };

      this.rooms.set(code, room);
      this.connectionToMembership.set(sink.id, { roomCode: code, playerId });

      sink.send({
        type: 'room_joined',
        version: PROTOCOL_VERSION,
        playerId,
        reconnectToken,
        room: this.serializeRoom(room, now),
        doors: this.serializeDoors(room),
        hidingSpots: this.serializeHidingSpots(room),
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
        loaded: false,
        joinedAt: now,
        connected: true,
        disconnectedAt: null,
        sink,
        lastSeq: 0,
        lastStateServerMs: now,
        hidingSpotId: null,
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
        hidingSpots: this.serializeHidingSpots(room),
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
      if (room.phase === 'loading') {
        found.loaded = false;
      }
      room.emptySince = null;
      this.connectionToMembership.set(sink.id, { roomCode: room.code, playerId: found.id });

      sink.send({
        type: 'room_joined',
        version: PROTOCOL_VERSION,
        playerId: found.id,
        reconnectToken: found.reconnectToken,
        room: this.serializeRoom(room, now),
        doors: this.serializeDoors(room),
        hidingSpots: this.serializeHidingSpots(room),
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

        this.beginLoadingPhase(room, now);
        return;
      }

      case 'map_loaded': {
        if (room.phase === 'loading') {
          if (!player.loaded) {
            player.loaded = true;
            this.broadcastRoomState(room);
          }
          this.maybeTransitionLoadingToPlaying(room, now);
          return;
        }
        if (room.phase === 'playing') {
          // Late loader or page-reload reconnector: send FRESH current doors, players, and clock
          const wasLoaded = player.loaded;
          player.loaded = true;
          player.lastStateServerMs = now;
          player.lastSeq = 0;
          if (!wasLoaded) {
            this.broadcastRoomState(room);
          }
          const currentSpawns: Record<string, { x: number; y: number; z: number; yaw: number }> = {};
          for (const p of room.players.values()) {
            currentSpawns[p.id] = {
              x: p.state.x,
              y: p.state.y,
              z: p.state.z,
              yaw: p.state.yaw,
            };
          }
          player.sink?.send({
            type: 'match_started',
            room: this.serializeRoom(room, now),
            spawns: currentSpawns,
            doors: this.serializeDoors(room),
            hidingSpots: this.serializeHidingSpots(room),
            playersState: this.serializePlayersState(room),
            remainingSec: Math.ceil(room.remainingSec),
            serverTime: now,
          });
        }
        return;
      }

      case 'player_state': {
        if (room.phase !== 'playing' || !player.loaded) return;
        if (msg.seq < player.lastSeq) return;
        player.lastSeq = msg.seq;
        this.applyPlayerStateUpdate(room, player, msg.state, now);
        return;
      }

      case 'toggle_door': {
        if (room.phase !== 'playing' || !player.loaded) return;
        this.handleToggleDoor(room, player, msg.objectId, msg.nodeName);
        return;
      }

      case 'enter_hiding': {
        if (room.phase !== 'playing' || !player.loaded) return;
        this.handleEnterHiding(room, player, msg.spotId);
        return;
      }

      case 'exit_hiding': {
        if (room.phase !== 'playing' || !player.loaded) return;
        this.releasePlayerHidingSpot(room, player, true);
        return;
      }

      case 'player_sound': {
        if (room.phase !== 'playing' || !player.loaded) return;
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

  private beginLoadingPhase(room: Room, now: number): void {
    room.phase = 'loading';
    room.matchStartedAt = null;
    room.loadingStartedAt = now;
    room.loadingDeadlineMs = now + LOADING_TIMEOUT_MS;
    room.lastLoadingSecBroadcast = Math.ceil(LOADING_TIMEOUT_MS / 1000);
    room.remainingSec = DIFFICULTY_PRESETS[room.difficulty].durationSec;

    // Reset all doors and hiding spots to open/free before players load in
    room.hidingOccupancy.clear();
    for (const door of room.doors.values()) {
      door.closed = false;
      if (!door.isFurniture) {
        room.collision.cerrarPuerta(door.objectId, door.nodeName, false);
      }
    }

    const orderedPlayers = Array.from(room.players.values()).sort((a, b) => a.joinedAt - b.joinedAt);
    const spawnList = this.findFreeSpawns(room.collision, orderedPlayers.length);
    const spawns: Record<string, { x: number; y: number; z: number; yaw: number }> = {};

    orderedPlayers.forEach((p, idx) => {
      const sp = spawnList[idx] ?? spawnList[0];
      p.state = createInitialPlayerState(sp);
      p.hidingSpotId = null;
      p.lastStateServerMs = now;
      p.lastSeq = 0;
      p.loaded = false;
      spawns[p.id] = sp;
    });

    this.broadcastToRoom(room, {
      type: 'match_loading',
      room: this.serializeRoom(room, now),
      spawns,
      doors: this.serializeDoors(room),
      serverTime: now,
    });
  }

  private maybeTransitionLoadingToPlaying(room: Room, now: number): void {
    if (room.phase !== 'loading') return;
    const connected = Array.from(room.players.values()).filter((p) => p.connected);
    if (connected.length === 0) return;
    if (connected.every((p) => p.loaded)) {
      this.transitionLoadingToPlaying(room, now);
    }
  }

  private transitionLoadingToPlaying(room: Room, now: number): void {
    if (room.phase !== 'loading') return;
    room.phase = 'playing';
    room.matchStartedAt = now;
    room.loadingStartedAt = null;
    room.loadingDeadlineMs = null;
    room.lastLoadingSecBroadcast = -1;
    room.remainingSec = DIFFICULTY_PRESETS[room.difficulty].durationSec;

    const spawns: Record<string, { x: number; y: number; z: number; yaw: number }> = {};
    for (const p of room.players.values()) {
      p.lastStateServerMs = now;
      p.lastSeq = 0;
      spawns[p.id] = {
        x: p.state.x,
        y: p.state.y,
        z: p.state.z,
        yaw: p.state.yaw,
      };
    }

    const serializedRoom = this.serializeRoom(room, now);
    const serializedDoors = this.serializeDoors(room);
    const serializedHiding = this.serializeHidingSpots(room);
    const serializedPlayers = this.serializePlayersState(room);

    // Players who already finished loading enter immediately; slow loaders will receive
    // fresh doors & playersState when their map_loaded arrives.
    for (const p of room.players.values()) {
      if (!p.connected || !p.sink) continue;
      if (p.loaded) {
        p.sink.send({
          type: 'match_started',
          room: serializedRoom,
          spawns,
          doors: serializedDoors,
          hidingSpots: serializedHiding,
          playersState: serializedPlayers,
          remainingSec: Math.ceil(room.remainingSec),
          serverTime: now,
        });
      } else {
        p.sink.send({
          type: 'room_state',
          room: serializedRoom,
          serverTime: now,
        });
      }
    }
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

    // Skip tight collision slide while player is actively gliding into or inside a hiding spot
    if (player.hidingSpotId !== null) {
      player.state = next;
      player.lastStateServerMs = now;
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
    if (!p.connected) return false;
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
    if (nextClosed && !door.isFurniture) {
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
    if (!door.isFurniture) {
      room.collision.cerrarPuerta(door.objectId, door.nodeName, nextClosed);
    }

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

  private handleEnterHiding(room: Room, actor: ServerPlayer, spotId: string): void {
    const spot = this.hidingSpots.get(spotId);
    if (!spot) return;

    const currentOccupant = room.hidingOccupancy.get(spotId);
    if (currentOccupant && currentOccupant !== actor.id) {
      const occupantPlayer = room.players.get(currentOccupant);
      if (occupantPlayer && occupantPlayer.connected) {
        if (actor.sink) {
          this.sendError(actor.sink, 'HIDING_OCCUPIED', 'Ese escondite ya está ocupado.');
        }
        return;
      }
      // Stale occupant cleared automatically
      room.hidingOccupancy.delete(spotId);
    }

    const dist = Math.hypot(
      actor.state.x - spot.x,
      actor.state.y - spot.y,
      actor.state.z - spot.z,
    );
    if (dist > 2.6) {
      if (actor.sink) {
        this.sendError(actor.sink, 'HIDING_TOO_FAR', 'Acércate más para esconderte ahí.');
      }
      return;
    }

    if (actor.hidingSpotId && actor.hidingSpotId !== spotId) {
      this.releasePlayerHidingSpot(room, actor, true);
    }

    room.hidingOccupancy.set(spotId, actor.id);
    actor.hidingSpotId = spotId;

    this.broadcastToRoom(room, {
      type: 'hiding_updated',
      spotId,
      occupiedBy: actor.id,
    });

    // If hiding inside a wardrobe with an associated furniture door, close it automatically
    if (spot.wardrobeDoorKey) {
      const door = room.doors.get(spot.wardrobeDoorKey);
      if (door && !door.closed) {
        door.closed = true;
        this.broadcastToRoom(room, {
          type: 'door_updated',
          door: {
            key: door.key,
            objectId: door.objectId,
            nodeName: door.nodeName,
            closed: true,
          },
          actorId: actor.id,
        });
      }
    }
  }

  private releasePlayerHidingSpot(room: Room, player: ServerPlayer, openWardrobeDoor: boolean): void {
    const spotId = player.hidingSpotId;
    if (!spotId) return;
    player.hidingSpotId = null;
    if (room.hidingOccupancy.get(spotId) === player.id) {
      room.hidingOccupancy.delete(spotId);
      this.broadcastToRoom(room, {
        type: 'hiding_updated',
        spotId,
        occupiedBy: null,
      });
    }
    if (openWardrobeDoor) {
      const spot = this.hidingSpots.get(spotId);
      if (spot?.wardrobeDoorKey) {
        const door = room.doors.get(spot.wardrobeDoorKey);
        if (door && door.closed) {
          door.closed = false;
          this.broadcastToRoom(room, {
            type: 'door_updated',
            door: {
              key: door.key,
              objectId: door.objectId,
              nodeName: door.nodeName,
              closed: false,
            },
            actorId: player.id,
          });
        }
      }
    }
  }

  public handleDisconnect(sink: ConnectionSink): void {
    this.lastRoomCreateByConn.delete(sink.id);
    const membership = this.connectionToMembership.get(sink.id);
    if (!membership) return;
    this.connectionToMembership.delete(sink.id);

    const room = this.rooms.get(membership.roomCode);
    if (!room) return;
    const player = room.players.get(membership.playerId);
    if (!player) return;

    const now = Date.now();
    this.releasePlayerHidingSpot(room, player, true);
    player.connected = false;
    player.disconnectedAt = now;
    player.sink = null;
    // Stop remote ghost movement immediately
    player.state.moveMag = 0;
    player.state.isSprinting = false;
    player.state.oculto = false;

    this.ensureValidHost(room);
    this.updateEmptyMarker(room, now);
    this.broadcastRoomState(room);
    if (room.phase === 'loading') {
      this.maybeTransitionLoadingToPlaying(room, now);
    }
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

      // 3. Loading phase timeout (max 60 s) & 1 Hz countdown broadcast
      if (room.phase === 'loading') {
        if (room.loadingDeadlineMs !== null && now >= room.loadingDeadlineMs) {
          this.transitionLoadingToPlaying(room, now);
        } else if (room.loadingDeadlineMs !== null) {
          const secLeft = Math.max(0, Math.ceil((room.loadingDeadlineMs - now) / 1000));
          if (secLeft !== room.lastLoadingSecBroadcast) {
            room.lastLoadingSecBroadcast = secLeft;
            this.broadcastRoomState(room);
          }
        }
        continue;
      }

      // 4. Advance match clock and broadcast 15 Hz world snapshot (without doors)
      if (room.phase === 'playing') {
        room.remainingSec = Math.max(0, room.remainingSec - dtSec);

        if (room.remainingSec <= 0) {
          // Time up -> return room to lobby
          room.phase = 'lobby';
          room.matchStartedAt = null;
          room.loadingStartedAt = null;
          room.loadingDeadlineMs = null;
          room.lastLoadingSecBroadcast = -1;
          room.remainingSec = DIFFICULTY_PRESETS[room.difficulty].durationSec;
          room.hidingOccupancy.clear();
          for (const p of room.players.values()) {
            p.ready = false;
            p.loaded = false;
            p.hidingSpotId = null;
          }
          for (const d of room.doors.values()) {
            d.closed = false;
            if (!d.isFurniture) {
              room.collision.cerrarPuerta(d.objectId, d.nodeName, false);
            }
          }
          this.broadcastToRoom(room, {
            type: 'time_up',
            room: this.serializeRoom(room, now),
            serverTime: now,
          });
          continue;
        }

        const snapshot: ServerMessage = {
          type: 'world_snapshot',
          serverTime: now,
          remainingSec: Math.ceil(room.remainingSec),
          players: this.serializePlayersState(room),
        };
        for (const p of room.players.values()) {
          if (p.connected && p.loaded && p.sink) {
            p.sink.send(snapshot);
          }
        }
      }
    }
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }
}
