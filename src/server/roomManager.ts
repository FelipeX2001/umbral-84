import { RelojDePistas, avanceBosque, pistaBosque } from './guiaPistas';
import { RegistroTiempos, hechosBosque } from './registroTiempos';
import type { TiemposPartida } from '../shared/tiempos';
import { ALCANCE_MAULLIDO, PAUSA_MAULLIDO, RUIDO_MAULLIDO } from '../shared/maullidos';
import { ubicarHilos } from '../shared/guia';
import { avanceTotal, type CierrePartida } from '../shared/cierre';
import { ArmasSala } from './armasSala';
import { ARMAS_LAB, ARMAS_POZO, LAVAMANOS, PARLANTES, REAPARECE_POZO } from '../game/assets/lab3d/labLayout';
import { ARMAS_PUEBLO, HIDRANTES } from '../game/assets/town3d/townLayout';
import crypto from 'crypto';
import { CAT_ROSTER, CatModelId, getCatProfile } from '../game/characters';
import {
  CORAZONES,
  crearColisiones,
  EstadoLago,
  generarVegetacion,
  INICIO,
  LLAVE,
  MAPA,
  OBJETOS,
  PORTAL,
  puntoDe,
  Vegetacion,
  WALKIE,
} from '../game/assets/forest3d/forestLayout';
import {
  adelantar,
  CORAZONES_NECESARIOS,
  crearPartida,
  girarValvula,
  mismaHora,
  Partida,
  revisarPuzzles,
  trazarLuz,
} from '../game/assets/forest3d/forestPuzzles';
import {
  abreCierre,
  ALIJO_INFO,
  ALIJO_PILAS,
  CAJA_INFO,
  CajaMapa,
  crearMapa,
  idsDe,
  MapaPartida,
  pulsarLuz,
  revisarMapa,
  RUIDO_ERROR,
  Zona,
  zonaDe,
} from '../game/assets/forest3d/forestMap';
import { getPropBuffer, PropName } from '../game/assets/forest3d/forestProps';
import { PROP_INFO } from '../game/assets/forest3d/forestPropInfo';
import { localAMundo, POSTURAS, WorldCollision } from '../game/assets/forest3d/worldCollision';
import { aJugadorVisto, JugadorVisto, MonsterDirector, PuertaMonstruo, RUIDO } from './monsterDirector';
import { DISTANCIA_ENVIO, MonsterEvent } from '../shared/monsterShared';
import {
  AccionPrologo,
  EstadoPrologo,
  EventoPrologo,
  JugadorPrologo,
  Prologo,
} from '../game/assets/prologue3d/prologo';
import {
  crearColisionesPrologo,
  INICIOS,
  JARDIN,
  PISCINA,
  vaciar,
} from '../game/assets/prologue3d/prologoLayout';
import {
  AccionPueblo,
  EstadoPueblo,
  EventoPueblo,
  JugadorPueblo,
  Pueblo,
} from '../game/assets/town3d/townMision';
import {
  abrirPorton,
  CABINAS,
  crearColisionesPueblo,
  ENEMIGOS_PUEBLO,
  INICIOS_PUEBLO,
  LIMITES,
  LUGARES_IMITADOR_PUEBLO,
  terrenoPueblo,
  zonaSeguraPueblo,
} from '../game/assets/town3d/townLayout';
import {
  AccionLab,
  EstadoLab,
  EventoLab,
  Laboratorio,
} from '../game/assets/lab3d/labMision';
import type { JugadorGuardian } from '../game/assets/lab3d/guardian';
import {
  CAMARAS_LAB,
  CONTROL,
  crearColisionesLab,
  ENEMIGOS_LAB,
  INICIOS_LAB,
  LIMITES_LAB,
  LUGARES_IMITADOR_LAB,
  REAPARECE_LAB,
  TELEFONOS,
  terrenoLab,
  zonaSeguraLab,
} from '../game/assets/lab3d/labLayout';
import {
  CapturedMapMark,
  CapturedSecrets,
  ChatMessage,
  ClientMessage,
  ClockId,
  CREATE_ROOM_COOLDOWN_MS,
  MAP_MARK_COOLDOWN_MS,
  DIFFICULTY_PRESETS,
  DifficultyId,
  DoorSyncState,
  EMPTY_ROOM_TTL_MS,
  EventoPuebloCliente,
  HeartId,
  IntroCastEntry,
  IntroSyncState,
  LAB_TRAS_PUEBLO,
  LOADING_TIMEOUT_MS,
  MapBoxActionPayload,
  MapStashActionPayload,
  MAX_ROOM_PLAYERS,
  MAX_TOTAL_ROOMS,
  MIN_MATCH_PLAYERS,
  MP_INTRO_DURATION_SEC,
  MP_INTRO_POOL_DURATION_SEC,
  PieceId,
  PlayerRole,
  PlayerStateSample,
  PrologoSkipState,
  PROTOCOL_VERSION,
  PublicCajaMapa,
  PublicCierreMapa,
  PublicPieceState,
  PublicPuzzleState,
  PublicTornMapState,
  PuzzleActionPayload,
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
  TornMapEvent,
  ValveId,
  ZonaInicial,
  ZonaPartida,
  ZONE_LOADING_TIMEOUT_MS,
} from '../shared/protocol';

const PLAYER_COLLISION_RADIUS = 0.36;
const MAX_HORIZONTAL_SPEED = 9.8; // Generous headroom over ~6.1 m/s sprint to tolerate jitter
const MAX_VERTICAL_DELTA = 3.2;
const DOOR_INTERACT_RADIUS = 3.4;
const DOOR_BLOCK_MARGIN = 0.42;
const ACTION_MAX_HORIZ_DIST = 3.2;
const ACTION_MAX_VERT_DIST = 2;
const HIDING_MAX_HORIZ_DIST = 2.6;
const PHONE_CHAT_RADIUS = 3.0;
const HEART_BURN_MAX_DIST = 9.0;
const HEART_BURN_DURATION_SEC = 2.0;
const HEART_SEVE_STOP_MARGIN = 0.9;
const HEART_AIM_COS_THRESHOLD = Math.cos((19 * Math.PI) / 180);
const PORTAL_EXTRACT_RADIUS = 4.0;
const MAX_CHAT_HISTORY = 60;
const CHAT_COOLDOWN_MS = 350;
/** Las demas acciones del laboratorio son de quien camina. */
const ACCIONES_CAPTURADO_LAB: ReadonlySet<AccionLab['accion']> = new Set<AccionLab['accion']>([
  'cegar',
  'anillo',
  'telefono',
  'apagar_piso',
  'cerrar_puerta',
  'sirena',
]);
const VOZ_RUIDO_COOLDOWN_MS = 400;
const VOZ_RUIDO_RADIO_RESCATADOR: Record<1 | 2 | 3, number> = { 1: 3, 2: 9, 3: 24 };
const VOZ_RUIDO_RADIO_CAPTURADO: Record<2 | 3, number> = { 2: 5, 3: 9 };

const PIECE_IDS: readonly PieceId[] = ['plato', 'varilla', 'bobina'];
const CLOCK_IDS: readonly ClockId[] = ['reloj_claro', 'reloj_guardabosques', 'reloj_cabana'];
const CRYSTAL_IDS = ['cristal_1', 'cristal_2', 'cristal_3'] as const;

function allowDevRoleOverride(): boolean {
  return process.env.NODE_ENV !== 'production';
}

export interface ConnectionSink {
  id: string;
  send: (msg: ServerMessage) => void;
  /** audio de voz, sin JSON */
  sendAudio?: (datos: Buffer) => void;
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

interface Vec3Point {
  x: number;
  y: number;
  z: number;
}

interface ServerPlayer {
  id: string;
  reconnectToken: string;
  name: string;
  catId: CatModelId;
  preferredRole?: PlayerRole;
  role?: PlayerRole;
  ready: boolean;
  loaded: boolean;
  joinedAt: number;
  connected: boolean;
  disconnectedAt: number | null;
  sink: ConnectionSink | null;
  lastSeq: number;
  lastStateServerMs: number;
  lastChatMs: number;
  lastMeowMs: number;
  lastVozRuidoMs: number;
  hidingSpotId: string | null;
  vozActiva: boolean;
  /** a quienes hay que reenviarles su voz */
  relevoVoz: string[];
  state: PlayerStateSample;
}

interface ReplacedCapturadoRecord {
  name: string;
  catId: CatModelId;
  replacedAt: number;
}

interface Room {
  code: string;
  phase: RoomPhase;
  zona: ZonaPartida;
  zonaInicial: ZonaInicial;
  difficulty: DifficultyId;
  vozAtraeMonstruos: boolean;
  hostId: string;
  createdAt: number;
  emptySince: number | null;
  insufficientPlayersSince: number | null;
  replacedCapturados: Map<string, ReplacedCapturadoRecord>;
  loadingStartedAt: number | null;
  loadingDeadlineMs: number | null;
  lastLoadingSecBroadcast: number;
  introStartedAt: number | null;
  introDurationSec: number;
  introCapturedPlayerId: string | null;
  introCast: IntroCastEntry[];
  introSkipVotes: Set<string>;
  prologoHecho: boolean;
  prologo: Prologo | null;
  prologoCollision: WorldCollision | null;
  prologoStates: Map<string, PlayerStateSample>;
  prologoLastStateBroadcastMs: number;
  pueblo: Pueblo | null;
  zonaListos: Set<string>;
  zonaInicioMs: number | null;
  zonaActiva: boolean;
  puebloLastStateBroadcastMs: number;
  lab: Laboratorio | null;
  labLastStateBroadcastMs: number;
  /** El capturado ya salio del panel: desde ahi todos son rescatadores y nadie lo reemplaza */
  labCapturadoLibre: boolean;
  /** Camara que mira el capturado */
  labCamara: string | null;
  /** Armas de juguete de la zona actual */
  armas: ArmasSala | null;
  /** cuenta cuanto llevan trabados en el mapa actual */
  pistas: { zona: ZonaPartida; reloj: RelojDePistas } | null;
  /** cuanto tardan en cada paso. Se le manda al anfitrion al terminar */
  tiempos: RegistroTiempos | null;
  matchStartedAt: number | null;
  remainingSec: number;
  players: Map<string, ServerPlayer>;
  lago: EstadoLago;
  collision: WorldCollision;
  doors: Map<string, DoorRecord>;
  hidingOccupancy: Map<string, string>; // spotId -> playerId
  partida: Partida | null;
  matchSeed: number | null;
  puzzle: PublicPuzzleState | null;
  heartBurnSec: Record<HeartId, number>;
  chatHistory: ChatMessage[];
  monsterDirector: MonsterDirector | null;
  idsMapaAnterior: string[];
  mapa: MapaPartida | null;
  tornMap: InternalTornMapState | null;
  lastVoiceChannelsKey: string;
  lastVoiceChannelsCheckMs: number;
}

interface InternalTornMapState {
  openByZona: Record<Zona, boolean>;
  openedByName: Record<Zona, string | null>;
  lucesByZona: Partial<Record<Zona, boolean[]>>;
  completo: boolean;
  alijoAbierto: boolean;
  pilasRestantes: number;
  marcaCapturado: CapturedMapMark | null;
  lastMapMarkAt: number;
}

function createInitialTornMapState(mapa: MapaPartida): InternalTornMapState {
  const lucesByZona: Partial<Record<Zona, boolean[]>> = {};
  for (const c of mapa.cajas) {
    if (c.cierre.tipo === 'luces') {
      lucesByZona[c.zona] = [...c.cierre.inicio];
    }
  }
  return {
    openByZona: { sur: false, centro: false, norte: false },
    openedByName: { sur: null, centro: null, norte: null },
    lucesByZona,
    completo: false,
    alijoAbierto: false,
    pilasRestantes: ALIJO_PILAS,
    marcaCapturado: null,
    lastMapMarkAt: 0,
  };
}

function createInitialPlayerState(spawn: { x: number; y: number; z: number; yaw: number }): PlayerStateSample {
  return {
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    yaw: spawn.yaw,
    pitch: 0,
    postura: 'de_pie',
    cameraView: 'first_person',
    flashlightOn: true,
    flashlightFocused: false,
    animPhase: 0,
    moveMag: 0,
    isSprinting: false,
    aplastado: 0,
    oculto: false,
    holdingMap: false,
  };
}

function createInitialPuzzleState(difficulty: DifficultyId, partida: Partida): PublicPuzzleState {
  const pieces: Record<PieceId, PublicPieceState> = {
    plato: {
      x: partida.piezas.plato.x,
      y: partida.piezas.plato.y,
      z: partida.piezas.plato.z,
      holderId: null,
      placed: false,
    },
    varilla: {
      x: partida.piezas.varilla.x,
      y: partida.piezas.varilla.y,
      z: partida.piezas.varilla.z,
      holderId: null,
      placed: false,
    },
    bobina: {
      x: partida.piezas.bobina.x,
      y: partida.piezas.bobina.y,
      z: partida.piezas.bobina.z,
      holderId: null,
      placed: false,
    },
  };

  return {
    difficulty,
    heartsRequired: CORAZONES_NECESARIOS[difficulty],
    burnedHearts: [],
    heartBurnProgress: {
      corazon_lago: 0,
      corazon_cabana: 0,
      corazon_mina: 0,
    },
    keyCollected: false,
    backDoorLocked: true,
    mainBarrierDown: false,
    matchVictory: false,
    walkiePos: { x: WALKIE.x, y: WALKIE.y, z: WALKIE.z },
    walkieHolderId: null,
    pieces,
    radioPowered: false,
    valveSigns: {
      valvula_1: partida.signos.valvula_1,
      valvula_2: partida.signos.valvula_2,
      valvula_3: partida.signos.valvula_3,
    },
    turnedValves: [],
    valveErrorNonce: 0,
    lakeDrained: false,
    clocks: {
      reloj_claro: { ...partida.horaDetenida.reloj_claro },
      reloj_guardabosques: { ...partida.horaDetenida.reloj_guardabosques },
      reloj_cabana: { ...partida.horaDetenida.reloj_cabana },
    },
    clocksSolved: false,
    mineLampOn: false,
    crystalSteps: [
      partida.girosIniciales[0],
      partida.girosIniciales[1],
      partida.girosIniciales[2],
    ],
    lightBeams: [],
    mineSolved: false,
  };
}

function clonePublicPuzzleState(p: PublicPuzzleState): PublicPuzzleState {
  return {
    difficulty: p.difficulty,
    heartsRequired: p.heartsRequired,
    burnedHearts: [...p.burnedHearts],
    heartBurnProgress: { ...p.heartBurnProgress },
    keyCollected: p.keyCollected,
    backDoorLocked: p.backDoorLocked,
    mainBarrierDown: p.mainBarrierDown,
    matchVictory: p.matchVictory,
    walkiePos: { ...p.walkiePos },
    walkieHolderId: p.walkieHolderId,
    pieces: {
      plato: { ...p.pieces.plato },
      varilla: { ...p.pieces.varilla },
      bobina: { ...p.pieces.bobina },
    },
    radioPowered: p.radioPowered,
    valveSigns: { ...p.valveSigns },
    turnedValves: [...p.turnedValves],
    valveErrorNonce: p.valveErrorNonce,
    lakeDrained: p.lakeDrained,
    clocks: {
      reloj_claro: { ...p.clocks.reloj_claro },
      reloj_guardabosques: { ...p.clocks.reloj_guardabosques },
      reloj_cabana: { ...p.clocks.reloj_cabana },
    },
    clocksSolved: p.clocksSolved,
    mineLampOn: p.mineLampOn,
    crystalSteps: [p.crystalSteps[0], p.crystalSteps[1], p.crystalSteps[2]],
    lightBeams: p.lightBeams.map((t) => ({ ...t })),
    mineSolved: p.mineSolved,
  };
}

function isFurnitureDoorNode(nodeName: string): boolean {
  return nodeName === 'puerta_ropero' || nodeName === 'puerta_armario' || nodeName === 'puerta_gabinete';
}

/**
 * Extracts local node translations directly from a GLB binary's JSON chunk without Three.js.
 * Used on the server to locate furniture door hinges dynamically.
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
      const isFurniture = isFurnitureDoorNode(art.nodo);
      if (!art.bloqueo && !isFurniture) continue;
      const key = `${obj.id}:${art.nodo}`;
      const startsClosed = key === 'casa:puerta_atras';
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
          closed: startsClosed,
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

function extractPhonePosts(): Vec3Point[] {
  return OBJETOS.filter((o) => o.prop === 'telefono_poste').map((o) => ({
    x: o.x,
    y: o.y,
    z: o.z,
  }));
}

function extractHeartCenters(): Record<HeartId, Vec3Point> {
  const centers: Partial<Record<HeartId, Vec3Point>> = {};
  for (const id of CORAZONES as readonly HeartId[]) {
    const obj = OBJETOS.find((o) => o.id === id);
    if (obj) {
      centers[id] = { x: obj.x, y: obj.y + 0.95, z: obj.z };
    }
  }
  return centers as Record<HeartId, Vec3Point>;
}

function getObjectAnchorPoints(objectId: string, collision?: WorldCollision): Vec3Point[] {
  const obj = OBJETOS.find((o) => o.id === objectId);
  if (!obj) return [];
  const points: Vec3Point[] = [];
  const info = PROP_INFO[obj.prop];
  if (info?.puntos) {
    for (const ptName of Object.keys(info.puntos)) {
      if (ptName.startsWith('usar_') || ptName.startsWith('colocar_')) {
        points.push(puntoDe(objectId, ptName));
      }
    }
  }
  const baseY = collision ? collision.pisoEn(obj.x, obj.z, obj.y) : obj.y;
  // Wall-mounted objects (like reloj_pared) use the floor below them as vertical anchor
  const anchorY = Math.abs(obj.y - baseY) > 1.0 ? baseY : obj.y;
  points.push({ x: obj.x, y: anchorY, z: obj.z });
  return points;
}

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly connectionToMembership = new Map<string, { roomCode: string; playerId: string }>();
  private readonly lastRoomCreateByConn = new Map<string, number>();
  private readonly sharedVegetation: Vegetacion;
  private readonly ladderLinks: LadderLink[];
  private readonly phonePosts: Vec3Point[];
  private readonly heartCenters: Record<HeartId, Vec3Point>;
  private readonly glbNodePosCache = new Map<PropName, Map<string, [number, number, number]>>();
  private hidingSpots: Map<string, HidingSpotRecord>;
  public readonly ready: Promise<void>;
  private snapshotTimer: ReturnType<typeof setInterval> | null = null;
  private lastTickMs = Date.now();
  private readonly introDurationSec: number;

  constructor(options?: { introDurationSec?: number }) {
    this.introDurationSec =
      options?.introDurationSec !== undefined && options.introDurationSec > 0
        ? options.introDurationSec
        : MP_INTRO_DURATION_SEC;
    const missingPuzzles = revisarPuzzles();
    if (missingPuzzles.length > 0) {
      console.warn('[No Maúlles] revisarPuzzles() detectó objetos faltantes:', missingPuzzles.join(', '));
    }
    this.sharedVegetation = generarVegetacion();
    const mapIssues = revisarMapa(this.createRoomCollision({ bajo: false }));
    if (mapIssues.length > 0) {
      console.warn('[No Maúlles] revisarMapa() detectó problemas:', mapIssues.join(' | '));
    }
    this.ladderLinks = extractLadderLinksFromLayout();
    this.phonePosts = extractPhonePosts();
    this.heartCenters = extractHeartCenters();
    ubicarHilos(OBJETOS);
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
        if (isFurnitureDoorNode(art.nodo)) {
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

  private createRoomCollision(lago: EstadoLago): WorldCollision {
    const col = crearColisiones(this.sharedVegetation, lago);
    // Keep casa:puerta_atras closed & locked; open all other pass-through doors.
    // Keep barrera and barrera_relojes active, and corazon_mina inactive until mine puzzle solved.
    for (const obj of OBJETOS) {
      const info = PROP_INFO[obj.prop];
      if (!info) continue;
      for (const art of info.articulaciones) {
        if (art.bloqueo) {
          const isLockedBackDoor = obj.id === 'casa' && art.nodo === 'puerta_atras';
          col.cerrarPuerta(obj.id, art.nodo, isLockedBackDoor);
        }
      }
    }
    col.activar('barrera', true);
    col.activar('barrera_relojes', true);
    col.activar('corazon_mina', false);
    return col;
  }

  private createRoomMonsterDirector(room: Room): MonsterDirector {
    const capturado = Array.from(room.players.values()).find((p) => p.role === 'capturado');
    const gatoInicial: CatModelId = capturado?.catId ?? CAT_ROSTER[0].id;
    const semilla = room.matchSeed ?? 1;
    // Con 2 jugadores hay un solo rescatador. Se cuenta al entrar a cada mapa
    const extras = Math.max(0, Array.from(room.players.values()).filter((p) => p.connected).length - 2);
    if (room.zona === 'pueblo') {
      return new MonsterDirector(
        room.collision,
        { ...this.sharedVegetation, plantas: [] },
        room.difficulty,
        semilla,
        gatoInicial,
        () => [],
        {
          enemigos: ENEMIGOS_PUEBLO,
          lugaresImitador: LUGARES_IMITADOR_PUEBLO,
          terreno: terrenoPueblo,
          zonaSegura: (x, z) => zonaSeguraPueblo(x, z),
          limites: LIMITES,
        },
        extras,
      );
    }
    if (room.zona === 'laboratorio') {
      return new MonsterDirector(
        room.collision,
        { ...this.sharedVegetation, plantas: [] },
        room.difficulty,
        semilla,
        gatoInicial,
        () => [],
        {
          enemigos: ENEMIGOS_LAB,
          lugaresImitador: LUGARES_IMITADOR_LAB,
          terreno: terrenoLab,
          zonaSegura: zonaSeguraLab,
          limites: LIMITES_LAB,
          conLuz: () => room.lab?.conEnergia() ?? false,
        },
        extras,
      );
    }
    return new MonsterDirector(
      room.collision,
      this.sharedVegetation,
      room.difficulty,
      semilla,
      gatoInicial,
      () => {
        const doors: PuertaMonstruo[] = [];
        const backDoorLocked = room.puzzle?.backDoorLocked ?? true;
        for (const d of room.doors.values()) {
          if (d.isFurniture) continue;
          doors.push({
            key: d.key,
            x: d.centerX,
            z: d.centerZ,
            cerrada: d.closed,
            conLlave: d.key === 'casa:puerta_atras' && backDoorLocked,
          });
        }
        return doors;
      },
      undefined,
      extras,
    );
  }

  private applyTornMapCollisions(room: Room): void {
    if (!room.mapa || !room.tornMap) return;
    for (const caja of room.mapa.cajas) {
      room.collision.agregar(`mapa_${caja.zona}`, CAJA_INFO, caja);
    }
    if (room.tornMap.completo) {
      room.collision.agregar('mapa_alijo', ALIJO_INFO, room.mapa.secreto);
    }
  }

  private serializePublicTornMap(room: Room): PublicTornMapState | undefined {
    const mapa = room.mapa;
    const st = room.tornMap;
    if (!mapa || !st) return undefined;
    const cajas: PublicCajaMapa[] = mapa.cajas.map((caja) => {
      let cierre: PublicCierreMapa;
      if (caja.cierre.tipo === 'signos') {
        cierre = {
          tipo: 'signos',
          estacas: caja.cierre.estacas.map((e) => ({ ...e })),
        };
      } else if (caja.cierre.tipo === 'melodia') {
        cierre = {
          tipo: 'melodia',
          longitud: caja.cierre.clave.length,
        };
      } else {
        const luces = st.lucesByZona[caja.zona] ?? caja.cierre.inicio;
        cierre = {
          tipo: 'luces',
          luces: [...luces],
        };
      }
      return {
        zona: caja.zona,
        x: caja.x,
        y: caja.y,
        z: caja.z,
        yaw: caja.yaw,
        abierta: st.openByZona[caja.zona],
        abiertaPorNombre: st.openedByName[caja.zona],
        cierre,
      };
    });
    return {
      cajas,
      completo: st.completo,
      alijo: st.completo
        ? {
            x: mapa.secreto.x,
            y: mapa.secreto.y,
            z: mapa.secreto.z,
            yaw: mapa.secreto.yaw,
            abierto: st.alijoAbierto,
            pilasRestantes: st.pilasRestantes,
          }
        : null,
      marcaCapturado: st.marcaCapturado ? { ...st.marcaCapturado } : null,
    };
  }

  private broadcastTornMapState(room: Room, event?: TornMapEvent): void {
    const tornMap = this.serializePublicTornMap(room);
    if (!tornMap) return;
    this.broadcastToRoom(room, {
      type: 'torn_map_state',
      tornMap,
      ...(event ? { event } : {}),
    });
  }

  private setRoomCollision(room: Room, collision: WorldCollision): void {
    room.collision = collision;
    if (room.zona === 'bosque') {
      this.applyTornMapCollisions(room);
    }
    if (room.monsterDirector) {
      room.monsterDirector = this.createRoomMonsterDirector(room);
    }
  }

  private getObjectXZ(objectId: string, fallback: { x: number; z: number }): { x: number; z: number } {
    const obj = OBJETOS.find((o) => o.id === objectId);
    return obj ? { x: obj.x, z: obj.z } : { x: fallback.x, z: fallback.z };
  }

  /** Puesto libre donde se llega o se reaparece en el pueblo o el laboratorio. */
  private findFreeZonaSpawn(
    room: Room,
    excludePlayerId?: string,
  ): { x: number; y: number; z: number; yaw: number } {
    const puestos =
      room.zona !== 'laboratorio'
        ? INICIOS_PUEBLO
        : room.lab?.enPelea()
          ? REAPARECE_POZO
          : room.lab?.entradaAbierta()
          ? [0, -1.4, 1.4, -2.8, 2.8].map((dx) => ({ ...REAPARECE_LAB, x: REAPARECE_LAB.x + dx }))
          : this.iniciosLab(room);
    for (const sp of puestos) {
      let occupied = false;
      for (const p of room.players.values()) {
        if (p.id === excludePlayerId || !p.connected || p.role === 'capturado') continue;
        if (Math.hypot(p.state.x - sp.x, p.state.z - sp.z) < 1.0 && Math.abs(p.state.y - sp.y) < 2) {
          occupied = true;
          break;
        }
      }
      if (!occupied) return { ...sp };
    }
    return { ...puestos[0] };
  }

  private findFreeRespawnPoint(
    room: Room,
    excludePlayerId: string,
  ): { x: number; y: number; z: number; yaw: number } {
    if (room.zona !== 'bosque') {
      return this.findFreeZonaSpawn(room, excludePlayerId);
    }
    const candidates = this.findFreeSpawns(room.collision, MAX_ROOM_PLAYERS);
    for (const sp of candidates) {
      let occupied = false;
      for (const p of room.players.values()) {
        if (p.id === excludePlayerId || !p.connected || p.role === 'capturado') continue;
        if (Math.hypot(p.state.x - sp.x, p.state.z - sp.z) < 1.0) {
          occupied = true;
          break;
        }
      }
      if (!occupied) return sp;
    }
    return candidates[0];
  }

  private buildWorldSnapshotForPlayer(
    room: Room,
    player: ServerPlayer,
    now: number,
    serializedPlayers: Record<string, RemotePlayerSnapshot>,
    heartBurnProgress?: Record<HeartId, number>,
  ): ServerMessage {
    const base = {
      type: 'world_snapshot' as const,
      serverTime: now,
      remainingSec: Math.ceil(room.remainingSec),
      players: serializedPlayers,
      ...(room.zona === 'bosque' && heartBurnProgress ? { heartBurnProgress } : {}),
      ...(room.zona === 'laboratorio' && room.lab ? { guardian: room.lab.guardian.snapshot() } : {}),
    };
    if (player.role === 'capturado' || !room.monsterDirector) {
      // Por las camaras del laboratorio el capturado si ve monstruos, pero solo los de la que mira
      const camara =
        room.zona === 'laboratorio' && room.zonaActiva && room.labCamara !== null
          ? CAMARAS_LAB.find((c) => c.id === room.labCamara)
          : undefined;
      if (!camara || !room.monsterDirector) return base;
      return {
        ...base,
        monsters: room.monsterDirector
          .snapshot(camara.x, camara.z)
          .filter((m) => camara.y - m.y > -1 && camara.y - m.y < 5 && Math.hypot(m.x - camara.x, m.z - camara.z) < 26),
      };
    }
    if (room.zona !== 'bosque' && (!room.zonaActiva || !room.zonaListos.has(player.id))) {
      return base;
    }
    return {
      ...base,
      monsters: room.monsterDirector.snapshot(player.state.x, player.state.z),
      vida: room.monsterDirector.vidaDe(player.id),
    };
  }

  private handleMonsterEvents(room: Room, events: MonsterEvent[], now: number): void {
    for (const e of events) {
      if (e.tipo === 'rompe_puerta') {
        if (room.zona !== 'bosque') continue;
        const door = room.doors.get(e.key);
        if (door && door.closed) {
          door.closed = false;
          if (!door.isFurniture) {
            room.collision.cerrarPuerta(door.objectId, door.nodeName, false);
          }
          this.broadcastToRoom(room, {
            type: 'door_updated',
            door: {
              key: door.key,
              objectId: door.objectId,
              nodeName: door.nodeName,
              closed: false,
            },
            actorId: 'monster',
          });
        }
        continue;
      }

      if (e.tipo === 'descubierto') {
        const target = room.players.get(e.jugadorId);
        if (target) {
          this.releasePlayerHidingSpot(room, target, true);
          target.state.oculto = false;
        }
      }

      if (e.tipo === 'derribado') {
        const target = room.players.get(e.jugadorId);
        if (target) {
          this.releasePlayerHidingSpot(room, target, true);
          target.state.oculto = false;
          if (room.zona !== 'bosque') {
            this.dropZonaItemsForPlayer(room, target, now);
            this.transferWalkieIfHeld(room, target, true);
          } else {
            const dropped = this.dropPlayerCarriedItems(room, target);
            if (dropped) {
              this.broadcastPuzzleState(room, target.id, 'item_dropped');
            }
          }
          const spawn = this.findFreeRespawnPoint(room, target.id);
          target.state = createInitialPlayerState(spawn);
          target.lastStateServerMs = now;
          if (target.connected && target.sink) {
            target.sink.send({
              type: 'player_respawn',
              x: spawn.x,
              y: spawn.y,
              z: spawn.z,
              yaw: spawn.yaw,
            });
          }
          this.broadcastToRoom(room, {
            type: 'player_respawn_notice',
            playerId: target.id,
            playerName: target.name,
          });
        }
      }

      const recipients = new Set<string>();
      if ('x' in e) {
        for (const p of room.players.values()) {
          if (!p.connected || !p.loaded || !p.sink || p.role !== 'rescatador') continue;
          if (room.zona !== 'bosque' && !room.zonaListos.has(p.id)) continue;
          if (Math.hypot(p.state.x - e.x, p.state.z - e.z) <= DISTANCIA_ENVIO) {
            recipients.add(p.id);
          }
        }
      }
      if ('jugadorId' in e) {
        const target = room.players.get(e.jugadorId);
        if (
          target &&
          target.connected &&
          target.loaded &&
          target.sink &&
          target.role === 'rescatador' &&
          (room.zona === 'bosque' || room.zonaListos.has(target.id))
        ) {
          recipients.add(target.id);
        }
      }
      if (recipients.size > 0) {
        const msg: ServerMessage = { type: 'monster_event', event: e };
        for (const pid of recipients) {
          room.players.get(pid)?.sink?.send(msg);
        }
      }
    }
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
      if (Math.abs(y - baseY) > 0.45) return null;
      if (!collision.cabe(x, z, y, PLAYER_COLLISION_RADIUS + 0.08, alto)) return null;
      for (const existing of results) {
        if (Math.hypot(existing.x - x, existing.z - z) < minSep) return null;
      }
      return { x, y, z };
    };

    const first = isAcceptable(INICIO.x, INICIO.z);
    if (first) {
      results.push({ ...first, yaw: INICIO.yaw });
    }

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

  private getSecretsForPlayer(room: Room, player: ServerPlayer): CapturedSecrets | undefined {
    if (player.role !== 'capturado') return undefined;
    if (!room.partida || !room.puzzle || !room.puzzle.radioPowered) return undefined;
    return {
      ordenValvulas: [...room.partida.ordenValvulas],
      horaCorrecta: {
        reloj_claro: { ...room.partida.horaCorrecta.reloj_claro },
        reloj_guardabosques: { ...room.partida.horaCorrecta.reloj_guardabosques },
        reloj_cabana: { ...room.partida.horaCorrecta.reloj_cabana },
      },
    };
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
      // Captured player does NOT exist inside the forest world
      if (p.role === 'capturado') continue;
      map[p.id] = {
        ...p.state,
        id: p.id,
        name: p.name,
        catId: p.catId,
        connected: p.connected,
        ts: p.lastStateServerMs,
        ...(room.armas && room.zona !== 'bosque' ? { arma: room.armas.de(p.id), armaViva: room.armas.dispara(p.id) } : {}),
      };
    }
    return map;
  }

  private getIntroEligibleVoters(room: Room): ServerPlayer[] {
    return Array.from(room.players.values()).filter((p) => p.connected && p.loaded);
  }

  private serializeIntroState(room: Room): IntroSyncState | undefined {
    if (room.phase !== 'intro' || room.introStartedAt === null || !room.introCapturedPlayerId) {
      return undefined;
    }
    const eligible = this.getIntroEligibleVoters(room);
    const skipVoterIds = eligible.filter((p) => room.introSkipVotes.has(p.id)).map((p) => p.id);
    return {
      startedAt: room.introStartedAt,
      durationSec: room.introDurationSec,
      capturedPlayerId: room.introCapturedPlayerId,
      cast: room.introCast.map((entry) => ({ ...entry })),
      skipVoterIds,
      skipEligibleCount: eligible.length,
    };
  }

  private serializePrologoSkipState(room: Room): PrologoSkipState | undefined {
    if (room.phase !== 'prologo') return undefined;
    const eligible = this.getIntroEligibleVoters(room);
    const skipVoterIds = eligible.filter((p) => room.introSkipVotes.has(p.id)).map((p) => p.id);
    return {
      skipVoterIds,
      skipEligibleCount: eligible.length,
    };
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
        vozActiva: p.vozActiva,
        ...(p.role ? { role: p.role } : {}),
      }));

    const loadingRemainingSec =
      room.phase === 'loading' && room.loadingDeadlineMs !== null
        ? Math.max(0, Math.ceil((room.loadingDeadlineMs - now) / 1000))
        : 0;

    let capturadoSignalLost = false;
    if (room.phase === 'playing' || room.phase === 'loading') {
      const capturado = Array.from(room.players.values()).find((p) => p.role === 'capturado');
      capturadoSignalLost = !capturado || !capturado.connected;
    }

    const intro = this.serializeIntroState(room);
    const prologoSkip = this.serializePrologoSkipState(room);

    return {
      code: room.code,
      phase: room.phase,
      zona: room.zona,
      zonaInicial: room.zonaInicial,
      difficulty: room.difficulty,
      vozAtraeMonstruos: room.vozAtraeMonstruos,
      maxPlayers: MAX_ROOM_PLAYERS,
      availableCatsCount: CAT_ROSTER.length,
      remainingSec: Math.max(0, Math.ceil(room.remainingSec)),
      loadingRemainingSec,
      ...(capturadoSignalLost ? { capturadoSignalLost: true } : {}),
      ...(intro ? { intro } : {}),
      ...(prologoSkip ? { prologoSkip } : {}),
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

  private broadcastPuzzleState(room: Room, actorId?: string, event?: string): void {
    if (!room.puzzle) return;
    this.broadcastToRoom(room, {
      type: 'puzzle_state',
      puzzleState: clonePublicPuzzleState(room.puzzle),
      ...(actorId ? { actorId } : {}),
      ...(event ? { event } : {}),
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

  private dropPlayerCarriedItems(room: Room, player: ServerPlayer): boolean {
    if (!room.puzzle) return false;
    let changed = false;
    for (const pid of PIECE_IDS) {
      const piece = room.puzzle.pieces[pid];
      if (piece.holderId === player.id && !piece.placed) {
        piece.holderId = null;
        piece.x = player.state.x;
        piece.y = player.state.y;
        piece.z = player.state.z;
        changed = true;
      }
    }
    if (room.puzzle.walkieHolderId === player.id) {
      room.puzzle.walkieHolderId = null;
      room.puzzle.walkiePos = {
        x: player.state.x,
        y: player.state.y,
        z: player.state.z,
      };
      changed = true;
    }
    return changed;
  }

  private transferWalkieIfHeld(
    room: Room,
    player: ServerPlayer,
    keepIfSoleRescuer: boolean,
  ): boolean {
    if (!room.puzzle || room.puzzle.walkieHolderId !== player.id) return false;
    let closest: ServerPlayer | null = null;
    let closestDist = Infinity;
    for (const p of room.players.values()) {
      if (p.id === player.id || !p.connected || p.role !== 'rescatador') continue;
      const dist = Math.hypot(p.state.x - player.state.x, p.state.z - player.state.z);
      if (dist < closestDist) {
        closestDist = dist;
        closest = p;
      }
    }
    if (closest) {
      room.puzzle.walkieHolderId = closest.id;
      this.broadcastPuzzleState(room, player.id, 'walkie_transferred');
      return true;
    }
    if (!keepIfSoleRescuer) {
      room.puzzle.walkieHolderId = null;
      this.broadcastPuzzleState(room, player.id, 'walkie_dropped');
      return true;
    }
    return false;
  }

  private dropPuebloItemsForPlayer(room: Room, player: ServerPlayer, now: number): void {
    if (room.zona !== 'pueblo' || !room.pueblo) return;
    room.pueblo.soltar(player.id, {
      x: player.state.x,
      y: player.state.y,
      z: player.state.z,
    });
    const eventos = room.pueblo.tick(0, this.buildPuebloJugadores(room));
    if (eventos.length > 0) {
      if (!this.handlePuebloEvents(room, eventos, now)) {
        this.broadcastPuebloEstado(room, now);
      }
    }
  }

  /** Lo que lleva quien cae, se va o pasa a ser el capturado vuelve al mundo. */
  private dropZonaItemsForPlayer(room: Room, player: ServerPlayer, now: number): void {
    room.armas?.soltar(player.id, player.state);
    if (room.zona === 'laboratorio') {
      room.lab?.soltar(player.id);
      return;
    }
    this.dropPuebloItemsForPlayer(room, player, now);
  }

  private detachConnectionIfInRoom(sink: ConnectionSink): void {
    const membership = this.connectionToMembership.get(sink.id);
    if (!membership) return;
    this.removePlayerImmediately(membership.roomCode, membership.playerId);
    this.connectionToMembership.delete(sink.id);
  }

  private updateInsufficientPlayersMarker(room: Room, now: number): void {
    if (
      (room.phase !== 'playing' && room.phase !== 'loading' && room.phase !== 'prologo') ||
      room.puzzle?.matchVictory ||
      // Alguien ya cruzo el portal: la partida se decide ahi, no por falta de jugadores
      (room.zona === 'laboratorio' && this.labHayCruzados(room))
    ) {
      room.insufficientPlayersSince = null;
      return;
    }
    const connected = Array.from(room.players.values()).filter((p) => p.connected);
    const connectedRescuers = connected.filter((p) => p.role === 'rescatador');
    if (connected.length <= 1 || connectedRescuers.length === 0) {
      if (room.insufficientPlayersSince === null) {
        room.insufficientPlayersSince = now;
      }
    } else {
      room.insufficientPlayersSince = null;
    }
  }

  private endMatchInsufficientPlayers(room: Room, now: number, quien?: string): void {
    this.resetRoomToLobby(room);
    this.broadcastToRoom(room, {
      type: 'match_ended',
      reason: 'not_enough_players',
      message: quien ? `${quien} salió de la partida y no quedan suficientes jugadores. Volvieron a la sala.` : 'No quedan suficientes jugadores',
      room: this.serializeRoom(room, now),
      serverTime: now,
    });
  }

  private promoteToCapturado(room: Room, chosen: ServerPlayer, now: number): void {
    this.releasePlayerHidingSpot(room, chosen, true);
    chosen.state.oculto = false;
    chosen.state.flashlightFocused = false;
    chosen.role = 'capturado';
    room.monsterDirector?.olvidar(chosen.id);
    let dropped = false;
    if (room.zona !== 'bosque') {
      this.dropZonaItemsForPlayer(room, chosen, now);
      this.transferWalkieIfHeld(room, chosen, false);
    } else {
      dropped = this.dropPlayerCarriedItems(room, chosen);
    }
    if (room.phase === 'loading') {
      chosen.loaded = true;
    }

    const serializedRoom = this.serializeRoom(room, now);
    this.broadcastToRoom(room, {
      type: 'room_state',
      room: serializedRoom,
      serverTime: now,
    });

    if (dropped) {
      this.broadcastPuzzleState(room, chosen.id, 'item_dropped');
    }

    const secrets = this.getSecretsForPlayer(room, chosen);
    chosen.sink?.send({
      type: 'role_changed',
      room: serializedRoom,
      role: 'capturado',
      ...(secrets ? { capturedSecrets: secrets } : {}),
      chatHistory: [...room.chatHistory],
      serverTime: now,
    });
    if (secrets) {
      chosen.sink?.send({ type: 'captured_secrets', secrets });
    }
    if (room.phase === 'playing' && room.zona === 'pueblo' && room.pueblo) {
      chosen.sink?.send({
        type: 'pueblo_estado',
        estado: this.getPuebloEstadoForPlayer(room, chosen),
        serverTime: now,
      });
    }
    if (room.phase === 'playing' && room.zona === 'laboratorio' && room.lab) {
      room.labCamara = null;
      chosen.sink?.send({
        type: 'laboratorio_estado',
        estado: this.getLabEstadoForPlayer(room, chosen),
        serverTime: now,
      });
    }

    // Immediately sync world snapshot so the promoted player disappears from the 3D world
    if (room.phase === 'playing') {
      const serializedPlayers = this.serializePlayersState(room);
      const heartBurnProgress =
        room.zona === 'bosque' && room.puzzle ? { ...room.puzzle.heartBurnProgress } : undefined;
      for (const p of room.players.values()) {
        if (p.connected && p.loaded && p.sink && p.role !== 'capturado') {
          p.sink.send(
            this.buildWorldSnapshotForPlayer(room, p, now, serializedPlayers, heartBurnProgress),
          );
        }
      }
    }
  }

  private tryReplaceCapturado(room: Room, now: number): boolean {
    if (room.phase !== 'playing' && room.phase !== 'loading') return false;
    if (room.zona === 'laboratorio' && room.labCapturadoLibre) return false;
    const existingCapturado = Array.from(room.players.values()).find((p) => p.role === 'capturado');
    if (existingCapturado) return false;

    if (room.phase === 'playing') {
      const candidates = Array.from(room.players.values()).filter(
        (p) => p.connected && p.loaded && p.role === 'rescatador',
      );
      if (candidates.length === 0) return false;
      const chosen = candidates[crypto.randomInt(0, candidates.length)];
      this.promoteToCapturado(room, chosen, now);
      return true;
    }

    // Loading phase: prefer already-loaded connected rescuers, else any connected rescuer
    const connectedRescuers = Array.from(room.players.values()).filter(
      (p) => p.connected && p.role === 'rescatador',
    );
    if (connectedRescuers.length === 0) return false;
    const loadedRescuers = connectedRescuers.filter((p) => p.loaded);
    const pool = loadedRescuers.length > 0 ? loadedRescuers : connectedRescuers;
    const chosen = pool[crypto.randomInt(0, pool.length)];
    this.promoteToCapturado(room, chosen, now);
    return true;
  }

  private removePlayerImmediately(roomCode: string, playerId: string): void {
    const room = this.rooms.get(roomCode);
    if (!room) return;
    const player = room.players.get(playerId);
    if (!player) return;

    const now = Date.now();
    const wasCapturado = player.role === 'capturado';

    this.releasePlayerHidingSpot(room, player, true);
    room.zonaListos.delete(playerId);
    let droppedItems = false;
    if (room.zona !== 'bosque') {
      this.dropZonaItemsForPlayer(room, player, now);
      this.transferWalkieIfHeld(room, player, false);
    } else {
      droppedItems = this.dropPlayerCarriedItems(room, player);
    }
    if (player.sink) {
      this.connectionToMembership.delete(player.sink.id);
    }
    if (
      wasCapturado &&
      (room.phase === 'playing' || room.phase === 'loading' || room.phase === 'intro' || room.phase === 'prologo')
    ) {
      room.replacedCapturados.set(player.reconnectToken, {
        name: player.name,
        catId: player.catId,
        replacedAt: now,
      });
    }
    room.players.delete(playerId);
    room.prologoStates.delete(playerId);
    room.introSkipVotes.delete(playerId);
    room.monsterDirector?.olvidar(playerId);

    if (room.players.size === 0) {
      room.emptySince = now;
      return;
    }

    if (room.hostId === playerId) {
      this.ensureValidHost(room);
    }
    this.updateEmptyMarker(room, now);

    if (room.phase === 'intro' || room.phase === 'prologo') {
      // Do NOT replace a capturado mid-intro or mid-prologo; replacement happens when the intro finishes.
      // However, if fewer than 2 players remain (or a capturado remains with 0 rescuers), return to lobby immediately.
      const remainingPlayers = Array.from(room.players.values());
      const hasCapturado = remainingPlayers.some((p) => p.role === 'capturado');
      const rescuerCount = remainingPlayers.filter((p) => p.role === 'rescatador').length;
      if (remainingPlayers.length < MIN_MATCH_PLAYERS || (hasCapturado && rescuerCount === 0)) {
        this.endMatchInsufficientPlayers(room, now, player.name);
        return;
      }
      this.updateInsufficientPlayersMarker(room, now);
      if (!this.maybeSkipIntroByVotes(room, now)) {
        this.broadcastRoomState(room);
      }
      return;
    }

    // Se fue y ya no hay con quien jugar: se avisa y se cierra de una, no se deja a nadie esperando solo
    if (
      (room.phase === 'playing' || room.phase === 'loading') &&
      room.players.size < MIN_MATCH_PLAYERS &&
      !room.puzzle?.matchVictory &&
      !(room.zona === 'laboratorio' && this.labHayCruzados(room))
    ) {
      this.endMatchInsufficientPlayers(room, now, player.name);
      return;
    }

    let replaced = false;
    if (wasCapturado && (room.phase === 'playing' || room.phase === 'loading')) {
      replaced = this.tryReplaceCapturado(room, now);
    }
    this.updateInsufficientPlayersMarker(room, now);

    if (!replaced) {
      this.broadcastRoomState(room);
    }
    if (droppedItems) {
      this.broadcastPuzzleState(room, playerId, 'item_dropped');
    }
    if (room.phase === 'loading') {
      this.maybeTransitionLoadingToIntro(room, now);
    }
    if (room.phase === 'playing' && room.zona !== 'bosque' && !room.zonaActiva) {
      this.maybeActivateZona(room, now);
    }
  }

  public handleMessage(sink: ConnectionSink, msg: ClientMessage): void {
    const now = Date.now();

    if (msg.type === 'ping') {
      sink.send({ type: 'pong', t: msg.t, serverTime: now });
      return;
    }

    if (msg.type === 'relevar_conexion') {
      const sala = this.rooms.get(msg.code);
      const jugador = sala
        ? Array.from(sala.players.values()).find((p) => p.reconnectToken === msg.reconnectToken)
        : undefined;
      if (!sala || !jugador || !jugador.connected) {
        this.sendError(sink, 'RECONNECT_EXPIRED', 'No se pudo relevar la conexión.');
        return;
      }
      // Primero la respuesta: el cliente cambia al recibirla y no pierde nada de lo que sigue.
      // La conexion vieja conserva su sala un momento, para lo que ya venia en camino.
      sink.send({ type: 'conexion_relevada' });
      this.connectionToMembership.set(sink.id, { roomCode: sala.code, playerId: jugador.id });
      jugador.sink = sink;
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
      const lago: EstadoLago = { bajo: false };
      const collision = this.createRoomCollision(lago);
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
        preferredRole: allowDevRoleOverride() ? msg.preferredRole : undefined,
        ready: false,
        loaded: false,
        joinedAt: now,
        connected: true,
        disconnectedAt: null,
        sink,
        lastSeq: 0,
        lastStateServerMs: now,
        lastChatMs: 0, lastMeowMs: 0,
        lastVozRuidoMs: 0,
        hidingSpotId: null,
        vozActiva: false, relevoVoz: [],
        state: createInitialPlayerState(spawns[0]),
      };

      const room: Room = {
        code,
        phase: 'lobby',
        zona: 'bosque',
        zonaInicial:
          msg.zonaInicial === 'laboratorio' && !LAB_TRAS_PUEBLO
            ? 'historia'
            : (msg.zonaInicial ?? 'historia'),
        difficulty,
        vozAtraeMonstruos: true,
        hostId: playerId,
        createdAt: now,
        emptySince: null,
        insufficientPlayersSince: null,
        replacedCapturados: new Map(),
        loadingStartedAt: null,
        loadingDeadlineMs: null,
        lastLoadingSecBroadcast: -1,
        introStartedAt: null,
        introDurationSec: this.introDurationSec,
        introCapturedPlayerId: null,
        introCast: [],
        introSkipVotes: new Set(),
        prologoHecho: false,
        prologo: null,
        prologoCollision: null,
        prologoStates: new Map(),
        prologoLastStateBroadcastMs: 0,
        pueblo: null,
        zonaListos: new Set(),
        zonaInicioMs: null,
        zonaActiva: true,
        puebloLastStateBroadcastMs: 0,
        lab: null,
        labLastStateBroadcastMs: 0,
        labCapturadoLibre: false,
        labCamara: null,
      armas: null,
      pistas: null,
      tiempos: null,
        matchStartedAt: null,
        remainingSec: DIFFICULTY_PRESETS[difficulty].durationSec,
        players: new Map([[playerId, player]]),
        lago,
        collision,
        doors,
        hidingOccupancy: new Map(),
        partida: null,
        matchSeed: null,
        puzzle: null,
        heartBurnSec: { corazon_lago: 0, corazon_cabana: 0, corazon_mina: 0 },
        chatHistory: [],
        monsterDirector: null,
        idsMapaAnterior: [],
        mapa: null,
        tornMap: null,
        lastVoiceChannelsKey: '',
        lastVoiceChannelsCheckMs: 0,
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

      const catId = this.pickAvailableCat(room, msg.catId);
      if (!catId) {
        this.sendError(sink, 'ROOM_FULL', 'La sala está llena (máximo 5 jugadores).');
        return;
      }

      this.detachConnectionIfInRoom(sink);

      const isZonaJoin = room.phase === 'playing' && room.zona !== 'bosque';
      const spawn = isZonaJoin
        ? this.findFreeZonaSpawn(room)
        : (() => {
            const spawns = this.findFreeSpawns(room.collision, room.players.size + 1);
            return spawns[room.players.size] ?? spawns[0];
          })();
      const playerId = `p_${crypto.randomBytes(6).toString('hex')}`;
      const reconnectToken = crypto.randomBytes(16).toString('hex');

      const player: ServerPlayer = {
        id: playerId,
        reconnectToken,
        name: msg.name,
        catId,
        preferredRole: allowDevRoleOverride() ? msg.preferredRole : undefined,
        role: room.phase === 'lobby' ? undefined : 'rescatador',
        ready: false,
        loaded: isZonaJoin,
        joinedAt: now,
        connected: true,
        disconnectedAt: null,
        sink,
        lastSeq: 0,
        lastStateServerMs: now,
        lastChatMs: 0, lastMeowMs: 0,
        lastVozRuidoMs: 0,
        hidingSpotId: null,
        vozActiva: false, relevoVoz: [],
        state: createInitialPlayerState(spawn),
      };

      room.players.set(playerId, player);
      if (room.phase !== 'lobby' && player.role === 'rescatador') {
        room.monsterDirector?.reiniciarVida(playerId);
      }
      let joinSpawn = spawn;
      if (room.phase === 'prologo' && player.role === 'rescatador') {
        const ps = this.ensurePrologoPlayerState(room, player);
        joinSpawn = { x: ps.x, y: ps.y, z: ps.z, yaw: ps.yaw };
      }
      room.emptySince = null;
      this.ensureValidHost(room);
      this.updateInsufficientPlayersMarker(room, now);
      this.connectionToMembership.set(sink.id, { roomCode: room.code, playerId });

      // Rescuers joining late NEVER receive old chat history
      sink.send({
        type: 'room_joined',
        version: PROTOCOL_VERSION,
        playerId,
        reconnectToken,
        room: this.serializeRoom(room, now),
        doors: this.serializeDoors(room),
        hidingSpots: this.serializeHidingSpots(room),
        playersState:
          room.phase === 'prologo' ? this.serializePrologoPlayersState(room) : this.serializePlayersState(room),
        spawn: joinSpawn,
        ...(room.puzzle ? { puzzleState: clonePublicPuzzleState(room.puzzle) } : {}),
        ...(room.zona === 'bosque' && room.mapa && room.tornMap
          ? { tornMap: this.serializePublicTornMap(room) }
          : {}),
        serverTime: now,
      });

      if (isZonaJoin) {
        this.sendZonaInicioToPlayer(room, player, now);
      }
      if (room.phase === 'prologo' || room.phase === 'playing') {
        sink.send({ type: 'voz_canales', radio: this.computeVoiceRadioChannels(room) });
      }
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
        // If this was an original capturado who was replaced after leaving/disconnecting,
        // re-admit them as a rescuer while the match is still active and room has space.
        const replacedRecord = room.replacedCapturados.get(msg.reconnectToken);
        if (
          replacedRecord &&
          (room.phase === 'playing' ||
            room.phase === 'loading' ||
            room.phase === 'intro' ||
            room.phase === 'prologo') &&
          room.players.size < MAX_ROOM_PLAYERS
        ) {
          const catId = this.pickAvailableCat(room, replacedRecord.catId);
          if (catId) {
            room.replacedCapturados.delete(msg.reconnectToken);
            const isZonaRejoin = room.phase === 'playing' && room.zona !== 'bosque';
            const spawn = isZonaRejoin
              ? this.findFreeZonaSpawn(room)
              : (() => {
                  const spawns = this.findFreeSpawns(room.collision, room.players.size + 1);
                  return spawns[room.players.size] ?? spawns[0];
                })();
            const playerId = `p_${crypto.randomBytes(6).toString('hex')}`;

            const returningPlayer: ServerPlayer = {
              id: playerId,
              reconnectToken: msg.reconnectToken,
              name: replacedRecord.name,
              catId,
              role: 'rescatador',
              ready: false,
              loaded: isZonaRejoin,
              joinedAt: now,
              connected: true,
              disconnectedAt: null,
              sink,
              lastSeq: 0,
              lastStateServerMs: now,
              lastChatMs: 0, lastMeowMs: 0,
              lastVozRuidoMs: 0,
              hidingSpotId: null,
              vozActiva: false, relevoVoz: [],
              state: createInitialPlayerState(spawn),
            };

            room.players.set(playerId, returningPlayer);
            room.monsterDirector?.reiniciarVida(playerId);
            let rejoinSpawn = spawn;
            if (room.phase === 'prologo') {
              const ps = this.ensurePrologoPlayerState(room, returningPlayer);
              rejoinSpawn = { x: ps.x, y: ps.y, z: ps.z, yaw: ps.yaw };
            }
            room.emptySince = null;
            this.ensureValidHost(room);
            this.updateInsufficientPlayersMarker(room, now);
            this.connectionToMembership.set(sink.id, { roomCode: room.code, playerId });

            sink.send({
              type: 'room_joined',
              version: PROTOCOL_VERSION,
              playerId,
              reconnectToken: returningPlayer.reconnectToken,
              room: this.serializeRoom(room, now),
              doors: this.serializeDoors(room),
              hidingSpots: this.serializeHidingSpots(room),
              playersState:
                room.phase === 'prologo'
                  ? this.serializePrologoPlayersState(room)
                  : this.serializePlayersState(room),
              spawn: rejoinSpawn,
              ...(room.puzzle ? { puzzleState: clonePublicPuzzleState(room.puzzle) } : {}),
              ...(room.zona === 'bosque' && room.mapa && room.tornMap
                ? { tornMap: this.serializePublicTornMap(room) }
                : {}),
              serverTime: now,
            });

            if (isZonaRejoin) {
              this.sendZonaInicioToPlayer(room, returningPlayer, now);
            }
            if (room.phase === 'prologo' || room.phase === 'playing') {
              sink.send({ type: 'voz_canales', radio: this.computeVoiceRadioChannels(room) });
            }
            this.broadcastRoomState(room);
            return;
          }
        }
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
      found.lastSeq = 0;
      if (room.phase === 'loading') {
        found.loaded = false;
      }
      const isZonaReconnect = room.phase === 'playing' && room.zona !== 'bosque';
      if (isZonaReconnect) {
        found.loaded = true;
        room.zonaListos.delete(found.id);
      }
      if (found.role === 'rescatador') {
        room.monsterDirector?.reiniciarVida(found.id);
      }
      room.emptySince = null;
      this.updateInsufficientPlayersMarker(room, now);
      this.connectionToMembership.set(sink.id, { roomCode: room.code, playerId: found.id });

      const secrets = this.getSecretsForPlayer(room, found);
      const isPrologo = room.phase === 'prologo' && room.prologo !== null;
      const prologoPose =
        isPrologo && found.role !== 'capturado' ? this.ensurePrologoPlayerState(room, found) : null;

      // Only the capturado recovers chat history on reconnect
      sink.send({
        type: 'room_joined',
        version: PROTOCOL_VERSION,
        playerId: found.id,
        reconnectToken: found.reconnectToken,
        room: this.serializeRoom(room, now),
        doors: this.serializeDoors(room),
        hidingSpots: this.serializeHidingSpots(room),
        playersState: isPrologo ? this.serializePrologoPlayersState(room) : this.serializePlayersState(room),
        ...(found.role !== 'capturado'
          ? {
              spawn: prologoPose
                ? {
                    x: prologoPose.x,
                    y: prologoPose.y,
                    z: prologoPose.z,
                    yaw: prologoPose.yaw,
                  }
                : {
                    x: found.state.x,
                    y: found.state.y,
                    z: found.state.z,
                    yaw: found.state.yaw,
                  },
            }
          : {}),
        ...(room.puzzle ? { puzzleState: clonePublicPuzzleState(room.puzzle) } : {}),
        ...(room.zona === 'bosque' && room.mapa && room.tornMap
          ? { tornMap: this.serializePublicTornMap(room) }
          : {}),
        ...(secrets ? { capturedSecrets: secrets } : {}),
        ...(found.role === 'capturado' && room.chatHistory.length > 0
          ? { chatHistory: [...room.chatHistory] }
          : {}),
        serverTime: now,
      });

      if (isPrologo && found.loaded) {
        this.sendPrologoInicioToPlayer(room, found, now);
      }
      if (isZonaReconnect) {
        this.sendZonaInicioToPlayer(room, found, now);
      }
      if (room.phase === 'prologo' || room.phase === 'playing') {
        sink.send({ type: 'voz_canales', radio: this.computeVoiceRadioChannels(room) });
      }

      this.broadcastRoomState(room);
      return;
    }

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

      case 'set_zona_inicial': {
        if (room.hostId !== player.id) {
          this.sendError(sink, 'NOT_HOST', 'Solo el anfitrión puede cambiar dónde empiezan.');
          return;
        }
        if (room.phase !== 'lobby') {
          this.sendError(sink, 'MATCH_IN_PROGRESS', 'No se puede cambiar dónde empiezan en partida.');
          return;
        }
        if (msg.zona === 'laboratorio' && !LAB_TRAS_PUEBLO) {
          this.sendError(sink, 'INVALID_MESSAGE', 'El laboratorio todavía no está disponible.');
          return;
        }
        room.zonaInicial = msg.zona;
        this.broadcastRoomState(room);
        return;
      }

      case 'set_voz_monstruos': {
        if (room.hostId !== player.id) {
          this.sendError(sink, 'NOT_HOST', 'Solo el anfitrión puede cambiar esta opción.');
          return;
        }
        if (room.phase !== 'lobby') {
          this.sendError(sink, 'MATCH_IN_PROGRESS', 'No se puede cambiar esta opción en partida.');
          return;
        }
        if (room.vozAtraeMonstruos !== msg.activa) {
          room.vozAtraeMonstruos = msg.activa;
          this.broadcastRoomState(room);
        }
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

        if (room.zonaInicial === 'pueblo' || room.zonaInicial === 'laboratorio') {
          this.startDirectZonaMatch(room, now);
        } else {
          this.beginLoadingPhase(room, now);
        }
        return;
      }

      case 'return_to_lobby': {
        if (room.hostId !== player.id) {
          this.sendError(sink, 'NOT_HOST', 'Solo el anfitrión puede volver a la sala.');
          return;
        }
        if (room.phase !== 'playing' && room.phase !== 'intro' && room.phase !== 'prologo') return;
        this.resetRoomToLobby(room);
        this.broadcastRoomState(room);
        return;
      }

      case 'vote_skip_intro': {
        if (room.phase !== 'intro' && room.phase !== 'prologo') return;
        player.loaded = true;
        room.introSkipVotes.add(player.id);
        if (!this.maybeSkipIntroByVotes(room, now)) {
          this.broadcastRoomState(room);
        }
        return;
      }

      case 'map_loaded': {
        if (room.phase === 'loading') {
          if (!player.loaded) {
            player.loaded = true;
            this.broadcastRoomState(room);
          }
          this.maybeTransitionLoadingToIntro(room, now);
          return;
        }
        if (room.phase === 'intro') {
          const wasLoaded = player.loaded;
          player.loaded = true;
          player.lastStateServerMs = now;
          player.lastSeq = 0;
          if (!wasLoaded) {
            this.broadcastRoomState(room);
          }
          if (room.introStartedAt !== null && room.introCapturedPlayerId) {
            const currentSpawns: Record<string, { x: number; y: number; z: number; yaw: number }> = {};
            for (const p of room.players.values()) {
              if (p.role === 'capturado') continue;
              currentSpawns[p.id] = {
                x: p.state.x,
                y: p.state.y,
                z: p.state.z,
                yaw: p.state.yaw,
              };
            }
            player.sink?.send({
              type: 'match_intro',
              room: this.serializeRoom(room, now),
              introStartedAt: room.introStartedAt,
              durationSec: room.introDurationSec,
              capturedPlayerId: room.introCapturedPlayerId,
              cast: room.introCast.map((entry) => ({ ...entry })),
              spawns: currentSpawns,
              doors: this.serializeDoors(room),
              playersState: this.serializePlayersState(room),
              ...(room.puzzle ? { puzzleState: clonePublicPuzzleState(room.puzzle) } : {}),
              ...(room.mapa && room.tornMap ? { tornMap: this.serializePublicTornMap(room) } : {}),
              serverTime: now,
            });
          }
          return;
        }
        if (room.phase === 'prologo') {
          const wasLoaded = player.loaded;
          player.loaded = true;
          player.lastStateServerMs = now;
          player.lastSeq = 0;
          if (player.role !== 'capturado') {
            this.ensurePrologoPlayerState(room, player);
          }
          this.updateInsufficientPlayersMarker(room, now);
          if (!wasLoaded) {
            this.broadcastRoomState(room);
          }
          if (room.prologo) {
            this.sendPrologoInicioToPlayer(room, player, now);
          }
          return;
        }
        if (room.phase === 'playing') {
          const wasLoaded = player.loaded;
          player.loaded = true;
          player.lastStateServerMs = now;
          player.lastSeq = 0;
          // If the room somehow had no capturado waiting for a loaded player, elect one now
          if (!Array.from(room.players.values()).some((p) => p.role === 'capturado')) {
            this.tryReplaceCapturado(room, now);
          }
          this.updateInsufficientPlayersMarker(room, now);
          if (!wasLoaded) {
            this.broadcastRoomState(room);
          }
          if (room.zona !== 'bosque') {
            this.sendZonaInicioToPlayer(room, player, now);
            return;
          }
          const currentSpawns: Record<string, { x: number; y: number; z: number; yaw: number }> = {};
          for (const p of room.players.values()) {
            if (p.role === 'capturado') continue;
            currentSpawns[p.id] = {
              x: p.state.x,
              y: p.state.y,
              z: p.state.z,
              yaw: p.state.yaw,
            };
          }
          const secrets = this.getSecretsForPlayer(room, player);
          player.sink?.send({
            type: 'match_started',
            room: this.serializeRoom(room, now),
            spawns: currentSpawns,
            doors: this.serializeDoors(room),
            hidingSpots: this.serializeHidingSpots(room),
            playersState: this.serializePlayersState(room),
            ...(room.puzzle ? { puzzleState: clonePublicPuzzleState(room.puzzle) } : {}),
            ...(room.mapa && room.tornMap ? { tornMap: this.serializePublicTornMap(room) } : {}),
            ...(secrets ? { capturedSecrets: secrets } : {}),
            ...(player.role === 'capturado' && room.chatHistory.length > 0
              ? { chatHistory: [...room.chatHistory] }
              : {}),
            remainingSec: Math.ceil(room.remainingSec),
            serverTime: now,
          });
        }
        return;
      }

      case 'player_state': {
        if (
          (room.phase !== 'playing' && room.phase !== 'prologo') ||
          !player.loaded ||
          player.role === 'capturado'
        ) {
          return;
        }
        if (room.phase === 'playing' && room.zona !== 'bosque' && !room.zonaListos.has(player.id)) {
          return;
        }
        // Quien ya cruzo el portal no se mueve mas
        if (room.phase === 'playing' && room.zona === 'laboratorio' && room.lab?.yaCruzo(player.id)) return;
        if (msg.seq < player.lastSeq) return;
        player.lastSeq = msg.seq;
        if (room.phase === 'prologo') {
          this.applyPrologoPlayerStateUpdate(room, player, msg.state, now);
        } else {
          this.applyPlayerStateUpdate(room, player, msg.state, now);
        }
        return;
      }

      case 'prologo_accion': {
        if (room.phase !== 'prologo' || !player.loaded || !room.prologo) return;
        if (player.role !== 'rescatador') {
          this.sendError(sink, 'WRONG_ROLE', 'Solo los rescatadores pueden hacer esa acción.');
          return;
        }
        this.handlePrologoAccion(room, player, msg.accion, now);
        return;
      }

      case 'pueblo_accion': {
        if (room.phase !== 'playing' || room.zona !== 'pueblo' || !room.zonaActiva || !room.pueblo) return;
        if (!player.connected || !player.loaded || !room.zonaListos.has(player.id)) return;
        if (player.role !== 'rescatador') return;
        if (room.monsterDirector && room.monsterDirector.vidaDe(player.id) <= 0) return;
        this.handlePuebloAccion(room, player, msg.accion, now);
        return;
      }

      case 'arma_accion': {
        if (room.phase !== 'playing' || room.zona === 'bosque' || !room.zonaActiva || !room.armas) return;
        if (!player.connected || !player.loaded || !room.zonaListos.has(player.id) || player.role !== 'rescatador') return;
        const motivo = room.armas.accion(player.id, player.state, msg.accion);
        if (motivo !== null) player.sink?.send({ type: room.zona === 'laboratorio' ? 'laboratorio_aviso' : 'pueblo_aviso', texto: motivo });
        this.enviarArmas(room);
        return;
      }

      case 'laboratorio_accion': {
        if (room.phase !== 'playing' || room.zona !== 'laboratorio' || !room.zonaActiva || !room.lab) return;
        if (!player.connected || !player.loaded || !room.zonaListos.has(player.id)) return;
        const delCapturado = ACCIONES_CAPTURADO_LAB.has(msg.accion.accion);
        if (delCapturado !== (player.role === 'capturado')) return;
        this.handleLabAccion(room, player, msg.accion, now);
        return;
      }

      case 'laboratorio_camara': {
        if (room.zona !== 'laboratorio' || player.role !== 'capturado') return;
        room.labCamara = msg.id !== null && CAMARAS_LAB.some((c) => c.id === msg.id) ? msg.id : null;
        return;
      }

      case 'zona_lista': {
        this.handleZonaLista(room, player, msg.zona, now);
        return;
      }

      case 'toggle_door': {
        if (room.phase !== 'playing' || room.zona !== 'bosque' || !player.loaded || player.role === 'capturado') return;
        this.handleToggleDoor(room, player, msg.objectId, msg.nodeName);
        return;
      }

      case 'enter_hiding': {
        if (room.phase !== 'playing' || room.zona !== 'bosque' || !player.loaded || player.role === 'capturado') return;
        this.handleEnterHiding(room, player, msg.spotId);
        return;
      }

      case 'exit_hiding': {
        if (room.phase !== 'playing' || room.zona !== 'bosque' || !player.loaded || player.role === 'capturado') return;
        this.releasePlayerHidingSpot(room, player, true);
        return;
      }

      case 'puzzle_action': {
        if (room.phase !== 'playing' || room.zona !== 'bosque' || !player.loaded) return;
        this.handlePuzzleAction(room, player, msg.payload);
        return;
      }

      case 'send_chat': {
        if ((room.phase !== 'playing' && room.phase !== 'prologo') || !player.loaded) return;
        this.handleSendChat(room, player, msg.text, now);
        return;
      }

      case 'player_sound': {
        // En la casa de la piscina no hay monstruos: sirve para aprenderse las voces
        const enPrologo = room.phase === 'prologo';
        if ((room.phase !== 'playing' && !enPrologo) || !player.loaded || player.role === 'capturado') return;
        const maulla = msg.kind === 'meow';
        const { x, y, z } = enPrologo ? this.ensurePrologoPlayerState(room, player) : player.state;
        if (maulla) {
          if (now - player.lastMeowMs < PAUSA_MAULLIDO * 800) return;
          player.lastMeowMs = now;
          if (!enPrologo && (room.zona === 'bosque' || (room.zonaActiva && room.zonaListos.has(player.id)))) {
            room.monsterDirector?.maullido(player.catId, x, z, room.zona === 'laboratorio' ? y : undefined, player.id);
            if (room.zona === 'laboratorio') room.lab?.oir(x, y, z, RUIDO_MAULLIDO);
          }
        }
        // Solo lo oyen los companeros que estan cerca. El capturado esta en otra parte: a el nunca le llega
        for (const p of room.players.values()) {
          if (p.id === player.id || !p.connected || !p.sink || p.role === 'capturado') continue;
          const o = enPrologo ? this.ensurePrologoPlayerState(room, p) : p.state;
          if (Math.hypot(o.x - x, o.z - z) > ALCANCE_MAULLIDO) continue;
          p.sink.send({ type: 'player_sound', playerId: player.id, catId: player.catId, kind: msg.kind, x, y, z, on: msg.on });
        }
        return;
      }

      case 'voz_estado': {
        if (player.vozActiva !== msg.activa) {
          player.vozActiva = msg.activa;
          this.broadcastRoomState(room);
        }
        return;
      }

      case 'voz_relevo': {
        player.relevoVoz = msg.para.filter((id) => id !== player.id);
        return;
      }

      case 'voz_ruido': {
        if (
          room.phase !== 'playing' ||
          !room.vozAtraeMonstruos ||
          !player.connected ||
          !player.loaded
        ) {
          return;
        }
        if (room.zona !== 'bosque' && (!room.zonaActiva || !room.zonaListos.has(player.id))) {
          return;
        }
        if (now - player.lastVozRuidoMs < VOZ_RUIDO_COOLDOWN_MS) {
          return;
        }
        player.lastVozRuidoMs = now;
        if (player.role === 'rescatador') {
          const radio = VOZ_RUIDO_RADIO_RESCATADOR[msg.nivel];
          this.ruidoDeVoz(room, player.state, radio);
        } else if (player.role === 'capturado' && (msg.nivel === 2 || msg.nivel === 3)) {
          const radio = VOZ_RUIDO_RADIO_CAPTURADO[msg.nivel];
          for (const rescatador of room.players.values()) {
            if (
              rescatador.loaded &&
              (room.zona === 'bosque' || room.zonaListos.has(rescatador.id)) &&
              this.rescuerHasCapturadoContact(room, rescatador)
            ) {
              this.ruidoDeVoz(room, rescatador.state, radio);
            }
          }
        }
        return;
      }

      case 'voz_senal': {
        // Relay strictly to another connected player inside the exact same room (never self, never logged)
        if (msg.para === player.id) return;
        const target = room.players.get(msg.para);
        if (!target || !target.connected || !target.sink) return;
        target.sink.send({
          type: 'voz_senal',
          de: player.id,
          datos: msg.datos,
        });
        return;
      }

      case 'map_box_action': {
        if (room.phase !== 'playing' || room.zona !== 'bosque') return;
        this.handleMapBoxAction(room, player, msg.payload);
        return;
      }

      case 'map_stash_action': {
        if (room.phase !== 'playing' || room.zona !== 'bosque') return;
        this.handleMapStashAction(room, player, msg.payload);
        return;
      }

      case 'map_set_mark': {
        if (room.phase !== 'playing' || room.zona !== 'bosque') return;
        this.handleMapSetMark(room, player, msg.u, msg.v, now);
        return;
      }
    }
  }

  private pickCapturadoPlayerId(orderedConnected: ServerPlayer[]): string {
    if (allowDevRoleOverride()) {
      const wantingCaptured = orderedConnected.filter((p) => p.preferredRole === 'capturado');
      if (wantingCaptured.length > 0) {
        return wantingCaptured[crypto.randomInt(0, wantingCaptured.length)].id;
      }
      const flexible = orderedConnected.filter((p) => p.preferredRole !== 'rescatador');
      if (flexible.length > 0) {
        return flexible[crypto.randomInt(0, flexible.length)].id;
      }
    }
    return orderedConnected[crypto.randomInt(0, orderedConnected.length)].id;
  }

  /** Se acabo el tiempo: se mide hasta donde llegaron antes de limpiar la sala. */
  private cerrarPorTiempo(room: Room, now: number): void {
    const r = this.hastaDonde(room);
    const inicio = room.zonaInicial === 'historia' ? 'bosque' : room.zonaInicial;
    const cierre: CierrePartida = { zona: room.zona, inicio, dificultad: room.difficulty, avance: avanceTotal(room.zona, inicio, r.parte), falto: r.falto };
    this.mandarTiempos(room, 'tiempo');
    this.resetRoomToLobby(room);
    this.broadcastToRoom(room, { type: 'time_up', cierre, room: this.serializeRoom(room, now), serverTime: now });
  }

  private tickMonstruos(room: Room, dtSec: number, jugadores: JugadorVisto[]): MonsterEvent[] {
    const d = room.monsterDirector!;
    d.gatos = Array.from(room.players.values()).filter((p) => p.connected).map((p) => ({ id: p.id, catId: p.catId }));
    return d.tick(dtSec, jugadores);
  }

  private tickTiempos(room: Room, dtSec: number): void {
    room.tiempos ??= new RegistroTiempos();
    room.tiempos.tick(dtSec, room.zona, room.zona === 'laboratorio' ? (room.lab?.hechos() ?? []) : room.zona === 'pueblo' ? (room.pueblo?.hechos() ?? []) : room.puzzle ? hechosBosque(room.puzzle) : []);
  }

  private mandarTiempos(room: Room, resultado: TiemposPartida['resultado']): void {
    if (!room.tiempos) return;
    this.tickTiempos(room, 0);
    const tiempos = room.tiempos.cerrar(resultado, room.difficulty, room.players.size, this.hastaDonde(room).falto);
    room.tiempos = null;
    const anfitrion = room.hostId ? room.players.get(room.hostId) : undefined;
    if (anfitrion?.connected) anfitrion.sink?.send({ type: 'tiempos', tiempos });
  }

  private hastaDonde(room: Room): { parte: number; falto: string } {
    let r: { parte: number; falto: string };
    if (room.zona === 'laboratorio' && room.lab) r = room.lab.resumen();
    else if (room.zona === 'pueblo' && room.pueblo) r = room.pueblo.resumen();
    else {
      const total = CORAZONES_NECESARIOS[room.difficulty], van = Math.min(total, room.puzzle?.burnedHearts.length ?? 0), f = total - van;
      r = f === 0 ? { parte: 0.95, falto: 'El camino del bosque ya estaba abierto. Solo les faltaba cruzar.' }
        : { parte: (van / total) * 0.9, falto: f === 1 ? 'Les faltó quemar un corazón para salir del bosque.' : `Les faltó quemar ${f} corazones para salir del bosque.` };
    }
    return r;
  }

  /** Si el grupo lleva rato sin avanzar: primero suena algo en el lugar, luego llega una nota a cada lado. */
  private tickPistas(room: Room, dtSec: number): void {
    const enBosque = room.zona === 'bosque';
    if (room.phase !== 'playing' || room.zona === 'pueblo' || room.puzzle?.matchVictory) return;
    if (enBosque ? !room.partida || !room.puzzle : !room.lab || !room.zonaActiva) return;
    if (room.pistas?.zona !== room.zona) room.pistas = { zona: room.zona, reloj: enBosque ? new RelojDePistas(120, 70, room.difficulty) : new RelojDePistas(90, 60, room.difficulty) };
    const nivel = room.pistas.reloj.tick(dtSec, enBosque ? avanceBosque(room.puzzle!, room.partida!) : room.lab!.avance());
    if (!nivel) return;
    const quienes = Array.from(room.players.values()).filter((p) => p.connected && p.loaded && p.sink);
    const gente = quienes.filter((p) => p.role === 'rescatador').map((p) => ({ x: p.state.x, z: p.state.z }));
    const sitio = (id: string): { x: number; y: number; z: number } => { const o = OBJETOS.find((q) => q.id === id); return o ? { x: o.x, y: o.y, z: o.z } : PORTAL; };
    const g = enBosque ? pistaBosque(room.puzzle!, room.partida!, gente, sitio, LLAVE, PORTAL) : room.lab!.pista();
    if (!g) return;
    room.tiempos?.ayuda();
    for (const p of quienes) {
      if (p.role === 'capturado') { if (nivel === 2 && g.capturado) p.sink!.send({ type: 'pista', nivel, texto: g.capturado }); }
      else if (nivel === 1) p.sink!.send({ type: 'pista', nivel, texto: g.suena.texto, sonido: g.suena.sonido, x: g.suena.en.x, y: g.suena.en.y, z: g.suena.en.z });
      else p.sink!.send({ type: 'pista', nivel, texto: g.nota });
    }
  }

  private resetRoomToLobby(room: Room): void {
    // Si llega aqui con el registro abierto, el grupo dejo la partida a medias
    this.mandarTiempos(room, 'salieron');
    room.pistas = null;
    room.phase = 'lobby';
    room.zona = 'bosque';
    room.matchStartedAt = null;
    room.loadingStartedAt = null;
    room.loadingDeadlineMs = null;
    room.lastLoadingSecBroadcast = -1;
    room.introStartedAt = null;
    room.introDurationSec = this.introDurationSec;
    room.introCapturedPlayerId = null;
    room.introCast = [];
    room.introSkipVotes.clear();
    room.prologoHecho = false;
    room.prologo = null;
    room.prologoCollision = null;
    room.prologoStates.clear();
    room.prologoLastStateBroadcastMs = 0;
    room.pueblo = null;
    room.zonaListos.clear();
    room.zonaInicioMs = null;
    room.zonaActiva = true;
    room.puebloLastStateBroadcastMs = 0;
    this.limpiarLab(room);
    room.insufficientPlayersSince = null;
    room.replacedCapturados.clear();
    room.remainingSec = DIFFICULTY_PRESETS[room.difficulty].durationSec;
    room.hidingOccupancy.clear();
    room.lago = { bajo: false };
    room.monsterDirector = null;
    room.matchSeed = null;
    this.setRoomCollision(room, this.createRoomCollision(room.lago));
    room.doors = buildDoorRecordsFromLayout(this.glbNodePosCache);
    room.partida = null;
    room.puzzle = null;
    room.mapa = null;
    room.tornMap = null;
    room.heartBurnSec = { corazon_lago: 0, corazon_cabana: 0, corazon_mina: 0 };
    room.chatHistory = [];
    const hadVoiceChannels = room.lastVoiceChannelsKey.length > 0;
    room.lastVoiceChannelsKey = '';
    room.lastVoiceChannelsCheckMs = 0;
    if (hadVoiceChannels) {
      this.broadcastToRoom(room, { type: 'voz_canales', radio: [] });
    }
    for (const p of room.players.values()) {
      p.ready = false;
      p.loaded = false;
      p.role = undefined;
      p.hidingSpotId = null;
    }
  }

  private beginLoadingPhase(room: Room, now: number): void {
    room.phase = 'loading';
    room.zona = 'bosque';
    room.matchStartedAt = null;
    room.loadingStartedAt = now;
    room.loadingDeadlineMs = now + LOADING_TIMEOUT_MS;
    room.lastLoadingSecBroadcast = Math.ceil(LOADING_TIMEOUT_MS / 1000);
    room.introStartedAt = null;
    room.introDurationSec = this.introDurationSec;
    room.introCapturedPlayerId = null;
    room.introCast = [];
    room.introSkipVotes.clear();
    room.prologoHecho = false;
    room.prologo = null;
    room.prologoCollision = null;
    room.prologoStates.clear();
    room.prologoLastStateBroadcastMs = 0;
    room.pueblo = null;
    room.zonaListos.clear();
    room.zonaInicioMs = null;
    room.zonaActiva = true;
    room.puebloLastStateBroadcastMs = 0;
    this.limpiarLab(room);
    room.insufficientPlayersSince = null;
    room.replacedCapturados.clear();
    room.remainingSec = DIFFICULTY_PRESETS[room.difficulty].durationSec;

    // Fresh per-room world state (lake, collisions, doors, puzzles, chat)
    room.lago = { bajo: false };
    room.monsterDirector = null;
    room.collision = this.createRoomCollision(room.lago);
    room.doors = buildDoorRecordsFromLayout(this.glbNodePosCache);
    room.hidingOccupancy.clear();
    room.heartBurnSec = { corazon_lago: 0, corazon_cabana: 0, corazon_mina: 0 };
    room.chatHistory = [];
    room.lastVoiceChannelsKey = '';
    room.lastVoiceChannelsCheckMs = 0;

    // Random match seed & puzzle layout (NEVER logged or sent to rescuers)
    const semilla = crypto.randomInt(1, 0x7fffffff);
    room.matchSeed = semilla;
    room.partida = crearPartida(semilla);
    room.puzzle = createInitialPuzzleState(room.difficulty, room.partida);

    // Torn map boxes & secret (avoid previous match locations within this room only)
    const mapa = crearMapa(semilla, room.idsMapaAnterior);
    room.mapa = mapa;
    room.idsMapaAnterior = idsDe(mapa);
    room.tornMap = createInitialTornMapState(mapa);
    this.applyTornMapCollisions(room);

    const orderedPlayers = Array.from(room.players.values()).sort((a, b) => a.joinedAt - b.joinedAt);
    const connectedPlayers = orderedPlayers.filter((p) => p.connected);
    const capturadoId = this.pickCapturadoPlayerId(
      connectedPlayers.length > 0 ? connectedPlayers : orderedPlayers,
    );

    const rescuers: ServerPlayer[] = [];
    for (const p of orderedPlayers) {
      p.role = p.id === capturadoId ? 'capturado' : 'rescatador';
      p.hidingSpotId = null;
      p.lastStateServerMs = now;
      p.lastSeq = 0;
      p.loaded = false;
      if (p.role === 'rescatador') {
        rescuers.push(p);
      }
    }

    room.monsterDirector = this.createRoomMonsterDirector(room);

    const spawnList = this.findFreeSpawns(room.collision, Math.max(1, rescuers.length));
    const spawns: Record<string, { x: number; y: number; z: number; yaw: number }> = {};
    rescuers.forEach((p, idx) => {
      const sp = spawnList[idx] ?? spawnList[0];
      p.state = createInitialPlayerState(sp);
      spawns[p.id] = sp;
    });

    const serializedRoom = this.serializeRoom(room, now);
    const serializedDoors = this.serializeDoors(room);
    const publicPuzzle = clonePublicPuzzleState(room.puzzle);
    const publicTornMap = this.serializePublicTornMap(room);

    for (const p of room.players.values()) {
      if (!p.connected || !p.sink) continue;
      p.sink.send({
        type: 'match_loading',
        room: serializedRoom,
        spawns,
        doors: serializedDoors,
        puzzleState: publicPuzzle,
        ...(publicTornMap ? { tornMap: publicTornMap } : {}),
        chatHistory: [],
        serverTime: now,
      });
    }
  }

  private maybeTransitionLoadingToIntro(room: Room, now: number): void {
    if (room.phase !== 'loading') return;
    const connected = Array.from(room.players.values()).filter((p) => p.connected);
    if (connected.length < MIN_MATCH_PLAYERS) return;
    const hasConnectedCap = connected.some((p) => p.role === 'capturado');
    const hasConnectedRes = connected.some((p) => p.role === 'rescatador');
    if (!hasConnectedCap || !hasConnectedRes) return;
    if (connected.every((p) => p.loaded)) {
      this.transitionLoadingToIntro(room, now);
    }
  }

  private transitionLoadingToIntro(room: Room, now: number): void {
    if (room.phase !== 'loading') return;

    // Never start intro without a connected capturado AND at least one connected rescuer
    let connected = Array.from(room.players.values()).filter((p) => p.connected);
    let hasConnectedCap = connected.some((p) => p.role === 'capturado');
    if (!hasConnectedCap) {
      for (const [pid, p] of room.players.entries()) {
        if (p.role === 'capturado' && !p.connected) {
          room.replacedCapturados.set(p.reconnectToken, {
            name: p.name,
            catId: p.catId,
            replacedAt: now,
          });
          room.players.delete(pid);
        }
      }
      if (connected.length >= MIN_MATCH_PLAYERS) {
        this.tryReplaceCapturado(room, now);
      }
      connected = Array.from(room.players.values()).filter((p) => p.connected);
      hasConnectedCap = connected.some((p) => p.role === 'capturado');
    }
    const hasConnectedRes = connected.some((p) => p.role === 'rescatador');
    if (!hasConnectedCap || !hasConnectedRes || connected.length < MIN_MATCH_PLAYERS) {
      this.endMatchInsufficientPlayers(room, now);
      return;
    }

    const orderedPlayers = Array.from(room.players.values()).sort((a, b) => a.joinedAt - b.joinedAt);
    const capturado = orderedPlayers.find((p) => p.role === 'capturado');
    if (!capturado) {
      this.endMatchInsufficientPlayers(room, now);
      return;
    }

    room.phase = 'intro';
    room.matchStartedAt = null;
    room.loadingStartedAt = null;
    room.loadingDeadlineMs = null;
    room.lastLoadingSecBroadcast = -1;
    room.insufficientPlayersSince = null;
    room.remainingSec = DIFFICULTY_PRESETS[room.difficulty].durationSec;
    room.introStartedAt = now;
    room.introDurationSec = this.introDurationSec;
    room.introCapturedPlayerId = capturado.id;
    room.introSkipVotes.clear();
    room.introCast = orderedPlayers.map((p) => ({
      id: p.id,
      name: p.name,
      catId: p.catId,
      isCaptured: p.id === capturado.id,
    }));

    // Capítulo 2 directo: el mapa ya cargó, así que no hay piscina ni prólogo
    if (room.zonaInicial === 'bosque') {
      room.prologoHecho = true;
      this.transitionIntroToPlaying(room, now);
      return;
    }

    const spawns: Record<string, { x: number; y: number; z: number; yaw: number }> = {};
    for (const p of room.players.values()) {
      p.lastStateServerMs = now;
      p.lastSeq = 0;
      if (p.role === 'capturado') continue;
      spawns[p.id] = {
        x: p.state.x,
        y: p.state.y,
        z: p.state.z,
        yaw: p.state.yaw,
      };
    }

    const serializedRoom = this.serializeRoom(room, now);
    const serializedDoors = this.serializeDoors(room);
    const serializedPlayers = this.serializePlayersState(room);
    const publicPuzzle = room.puzzle ? clonePublicPuzzleState(room.puzzle) : undefined;
    const publicTornMap = this.serializePublicTornMap(room);
    const castCopy = room.introCast.map((entry) => ({ ...entry }));

    for (const p of room.players.values()) {
      if (!p.connected || !p.sink) continue;
      if (p.loaded) {
        p.sink.send({
          type: 'match_intro',
          room: serializedRoom,
          introStartedAt: room.introStartedAt,
          durationSec: room.introDurationSec,
          capturedPlayerId: room.introCapturedPlayerId,
          cast: castCopy,
          spawns,
          doors: serializedDoors,
          playersState: serializedPlayers,
          ...(publicPuzzle ? { puzzleState: publicPuzzle } : {}),
          ...(publicTornMap ? { tornMap: publicTornMap } : {}),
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

  private getPoolIntroDurationMs(room: Room): number {
    if (room.introDurationSec > MP_INTRO_POOL_DURATION_SEC) {
      return MP_INTRO_POOL_DURATION_SEC * 1000;
    }
    return Math.max(100, Math.floor(room.introDurationSec * 500));
  }

  private ensurePrologoPlayerState(room: Room, player: ServerPlayer): PlayerStateSample {
    const existing = room.prologoStates.get(player.id);
    if (existing) return existing;
    const idx = room.prologoStates.size % INICIOS.length;
    const pose = INICIOS[idx];
    const st = createInitialPlayerState(pose);
    st.flashlightOn = false;
    room.prologoStates.set(player.id, st);
    return st;
  }

  private serializePrologoPositions(
    room: Room,
  ): Record<string, { x: number; y: number; z: number; yaw: number }> {
    const pos: Record<string, { x: number; y: number; z: number; yaw: number }> = {};
    for (const p of room.players.values()) {
      if (p.role === 'capturado') continue;
      const st = this.ensurePrologoPlayerState(room, p);
      pos[p.id] = { x: st.x, y: st.y, z: st.z, yaw: st.yaw };
    }
    return pos;
  }

  private serializePrologoPlayersState(room: Room): Record<string, RemotePlayerSnapshot> {
    const map: Record<string, RemotePlayerSnapshot> = {};
    for (const p of room.players.values()) {
      if (p.role === 'capturado') continue;
      const st = this.ensurePrologoPlayerState(room, p);
      map[p.id] = {
        ...st,
        id: p.id,
        name: p.name,
        catId: p.catId,
        connected: p.connected,
        ts: p.lastStateServerMs,
      };
    }
    return map;
  }

  private getPrologoEstadoForPlayer(room: Room, player: ServerPlayer): EstadoPrologo {
    const prologo = room.prologo!;
    if (player.role === 'capturado') {
      return prologo.estado(null);
    }
    const ps = this.ensurePrologoPlayerState(room, player);
    return prologo.estado({ id: player.id, x: ps.x, y: ps.y, z: ps.z });
  }

  private buildPrologoJugadores(room: Room): JugadorPrologo[] {
    const list: JugadorPrologo[] = [];
    for (const p of room.players.values()) {
      if (p.connected && p.loaded && p.role === 'rescatador') {
        const ps = this.ensurePrologoPlayerState(room, p);
        list.push({ id: p.id, x: ps.x, y: ps.y, z: ps.z });
      }
    }
    return list;
  }

  private sendPrologoInicioToPlayer(room: Room, player: ServerPlayer, now: number): void {
    if (!room.prologo || !player.connected || !player.sink) return;
    if (player.role !== 'capturado') {
      this.ensurePrologoPlayerState(room, player);
    }
    player.sink.send({
      type: 'prologo_inicio',
      room: this.serializeRoom(room, now),
      posiciones: this.serializePrologoPositions(room),
      playersState: this.serializePrologoPlayersState(room),
      estado: this.getPrologoEstadoForPlayer(room, player),
      serverTime: now,
    });
  }

  private broadcastPrologoEstado(room: Room, now: number): void {
    if (room.phase !== 'prologo' || !room.prologo) return;
    room.prologoLastStateBroadcastMs = now;
    for (const p of room.players.values()) {
      if (!p.connected || !p.loaded || !p.sink) continue;
      p.sink.send({
        type: 'prologo_estado',
        estado: this.getPrologoEstadoForPlayer(room, p),
        serverTime: now,
      });
    }
  }

  private handlePrologoEvents(room: Room, events: EventoPrologo[], now: number): boolean {
    if (events.length === 0) return false;
    let finished = false;
    for (const ev of events) {
      if (ev.tipo === 'caseta_abierta') {
        room.prologoCollision?.cerrarPuerta('caseta', 'puerta_bombas', false);
      } else if (ev.tipo === 'piscina_seca') {
        if (room.prologoCollision) {
          vaciar(room.prologoCollision);
        }
      } else if (ev.tipo === 'fin') {
        finished = true;
      }
      for (const p of room.players.values()) {
        if (p.connected && p.loaded && p.sink) {
          p.sink.send({
            type: 'prologo_evento',
            evento: ev,
            serverTime: now,
          });
        }
      }
    }
    if (finished) {
      this.finishPrologoToWakeIntro(room, now);
      return true;
    }
    return false;
  }

  private transitionIntroToPrologo(room: Room, now: number): void {
    if (room.phase !== 'intro' || room.prologoHecho) return;

    const prologoSeed = crypto.randomInt(1, 0x7fffffff);
    room.prologo = new Prologo(prologoSeed);
    room.prologoCollision = crearColisionesPrologo();
    room.prologoStates = new Map();
    room.prologoLastStateBroadcastMs = now;
    room.phase = 'prologo';
    room.introStartedAt = null;
    room.introSkipVotes.clear();
    room.insufficientPlayersSince = null;

    const orderedRescuers = Array.from(room.players.values())
      .filter((p) => p.role !== 'capturado')
      .sort((a, b) => a.joinedAt - b.joinedAt);

    orderedRescuers.forEach((p, idx) => {
      const pose = INICIOS[idx % INICIOS.length];
      const st = createInitialPlayerState(pose);
      st.flashlightOn = false;
      room.prologoStates.set(p.id, st);
    });

    for (const p of room.players.values()) {
      p.lastStateServerMs = now;
      p.lastSeq = 0;
    }

    this.updateInsufficientPlayersMarker(room, now);

    const serializedRoom = this.serializeRoom(room, now);
    const posiciones = this.serializePrologoPositions(room);
    const playersState = this.serializePrologoPlayersState(room);

    for (const p of room.players.values()) {
      if (!p.connected || !p.sink) continue;
      if (p.loaded) {
        p.sink.send({
          type: 'prologo_inicio',
          room: serializedRoom,
          posiciones,
          playersState,
          estado: this.getPrologoEstadoForPlayer(room, p),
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

  private finishPrologoToWakeIntro(room: Room, now: number): void {
    if (room.phase !== 'prologo') return;

    room.prologoHecho = true;
    room.prologo = null;
    room.prologoCollision = null;
    room.prologoStates.clear();
    room.prologoLastStateBroadcastMs = 0;
    room.introSkipVotes.clear();
    room.insufficientPlayersSince = null;
    room.phase = 'intro';

    const poolMs = this.getPoolIntroDurationMs(room);
    room.introStartedAt = now - poolMs;

    if (!room.introCapturedPlayerId) {
      const cap = Array.from(room.players.values()).find((p) => p.role === 'capturado');
      room.introCapturedPlayerId = cap?.id ?? room.introCast[0]?.id ?? null;
    }

    // Forest spawns (p.state) were never modified during the prologue.
    const spawns: Record<string, { x: number; y: number; z: number; yaw: number }> = {};
    for (const p of room.players.values()) {
      p.lastStateServerMs = now;
      p.lastSeq = 0;
      if (p.role === 'capturado') continue;
      spawns[p.id] = {
        x: p.state.x,
        y: p.state.y,
        z: p.state.z,
        yaw: p.state.yaw,
      };
    }

    const serializedRoom = this.serializeRoom(room, now);
    const serializedDoors = this.serializeDoors(room);
    const serializedPlayers = this.serializePlayersState(room);
    const publicPuzzle = room.puzzle ? clonePublicPuzzleState(room.puzzle) : undefined;
    const publicTornMap = this.serializePublicTornMap(room);
    const castCopy = room.introCast.map((entry) => ({ ...entry }));
    const capturedPlayerId = room.introCapturedPlayerId ?? '';

    for (const p of room.players.values()) {
      if (!p.connected || !p.sink) continue;
      if (p.loaded) {
        p.sink.send({
          type: 'match_intro',
          room: serializedRoom,
          introStartedAt: room.introStartedAt,
          durationSec: room.introDurationSec,
          capturedPlayerId,
          cast: castCopy,
          spawns,
          doors: serializedDoors,
          playersState: serializedPlayers,
          ...(publicPuzzle ? { puzzleState: publicPuzzle } : {}),
          ...(publicTornMap ? { tornMap: publicTornMap } : {}),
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

  private handlePrologoAccion(
    room: Room,
    actor: ServerPlayer,
    accion: AccionPrologo,
    now: number,
  ): void {
    const prologo = room.prologo;
    if (!prologo) return;
    const ps = this.ensurePrologoPlayerState(room, actor);
    const feedback = prologo.accion({ id: actor.id, x: ps.x, y: ps.y, z: ps.z }, accion);
    if (feedback !== null) {
      if (actor.sink) {
        this.sendError(actor.sink, 'ACTION_INVALID', feedback);
      }
      return;
    }
    const events = prologo.tick(0, this.buildPrologoJugadores(room));
    const finished = this.handlePrologoEvents(room, events, now);
    if (!finished) {
      this.broadcastPrologoEstado(room, now);
    }
  }

  private applyPrologoPlayerStateUpdate(
    room: Room,
    player: ServerPlayer,
    next: PlayerStateSample,
    now: number,
  ): void {
    const collision = room.prologoCollision;
    if (!collision) return;

    const rawDt = (now - player.lastStateServerMs) / 1000;
    const clampedDt = Math.max(0.05, Math.min(0.4, rawDt));

    const prev = this.ensurePrologoPlayerState(room, player);
    const horizDist = Math.hypot(next.x - prev.x, next.z - prev.z);
    const vertDist = Math.abs(next.y - prev.y);

    const outOfBounds =
      next.x < JARDIN.x0 - 0.5 ||
      next.x > JARDIN.x1 + 0.5 ||
      next.z < JARDIN.z0 - 0.5 ||
      next.z > JARDIN.z1 + 0.5 ||
      next.y < PISCINA.fondo - 1.5 ||
      next.y > 12;

    const maxAllowedHoriz = Math.max(1.2, MAX_HORIZONTAL_SPEED * clampedDt);
    const speedViolation = horizDist > maxAllowedHoriz || vertDist > MAX_VERTICAL_DELTA;

    if (outOfBounds || speedViolation) {
      player.lastStateServerMs = now;
      player.sink?.send({
        type: 'pos_correction',
        x: prev.x,
        y: prev.y,
        z: prev.z,
        reason: outOfBounds ? 'bounds' : 'speed',
      });
      return;
    }

    const sanitizedNext: PlayerStateSample = {
      ...next,
      oculto: false,
      holdingMap: false,
    };

    const alto = POSTURAS[sanitizedNext.postura].alto;
    const fitsAtNext = collision.cabe(
      sanitizedNext.x,
      sanitizedNext.z,
      sanitizedNext.y,
      PLAYER_COLLISION_RADIUS * 0.65,
      alto * 0.85,
    );
    if (!fitsAtNext && horizDist > 0.25) {
      const moved = collision.mover(
        prev.x,
        prev.z,
        prev.y,
        sanitizedNext.x - prev.x,
        sanitizedNext.z - prev.z,
        PLAYER_COLLISION_RADIUS,
        alto,
      );
      room.prologoStates.set(player.id, {
        ...sanitizedNext,
        x: moved.x,
        y: moved.y,
        z: moved.z,
      });
      player.lastStateServerMs = now;
      if (Math.hypot(moved.x - sanitizedNext.x, moved.z - sanitizedNext.z) > 0.7) {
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

    room.prologoStates.set(player.id, sanitizedNext);
    player.lastStateServerMs = now;
  }

  private maybeSkipIntroByVotes(room: Room, now: number): boolean {
    if (room.phase !== 'intro' && room.phase !== 'prologo') return false;
    const eligible = this.getIntroEligibleVoters(room);
    if (eligible.length === 0) return false;
    if (!eligible.every((p) => room.introSkipVotes.has(p.id))) {
      return false;
    }
    if (room.phase === 'intro') {
      if (!room.prologoHecho) {
        this.transitionIntroToPrologo(room, now);
      } else {
        this.transitionIntroToPlaying(room, now);
      }
      return true;
    }
    if (room.prologo) {
      room.prologo.saltar();
      const events = room.prologo.tick(0, this.buildPrologoJugadores(room));
      this.handlePrologoEvents(room, events, now);
      return true;
    }
    return false;
  }

  private transitionIntroToPlaying(room: Room, now: number): void {
    if (room.phase !== 'intro') return;

    // If the capturado left during the intro, pick a replacement NOW (never mid-intro).
    const allPlayers = Array.from(room.players.values());
    let existingCapturado = allPlayers.find((p) => p.role === 'capturado');
    if (!existingCapturado) {
      const connectedRescuers = allPlayers.filter((p) => p.connected && p.role === 'rescatador');
      const loadedRescuers = connectedRescuers.filter((p) => p.loaded);
      const candidates =
        loadedRescuers.length > 0
          ? loadedRescuers
          : connectedRescuers.length > 0
            ? connectedRescuers
            : allPlayers.filter((p) => p.role === 'rescatador');
      // Only promote if at least 1 other rescuer will remain after promotion
      const totalRescuers = allPlayers.filter((p) => p.role === 'rescatador').length;
      if (candidates.length > 0 && totalRescuers >= 2) {
        const chosen = candidates[crypto.randomInt(0, candidates.length)];
        this.releasePlayerHidingSpot(room, chosen, true);
        chosen.state.oculto = false;
        chosen.state.flashlightFocused = false;
        this.dropPlayerCarriedItems(room, chosen);
        chosen.role = 'capturado';
        room.monsterDirector?.olvidar(chosen.id);
        existingCapturado = chosen;
      }
    }

    const finalPlayers = Array.from(room.players.values());
    const hasCapturado = finalPlayers.some((p) => p.role === 'capturado');
    const hasRescuer = finalPlayers.some((p) => p.role === 'rescatador');
    if (!hasCapturado || !hasRescuer || finalPlayers.length < MIN_MATCH_PLAYERS) {
      this.endMatchInsufficientPlayers(room, now);
      return;
    }

    room.phase = 'playing';
    room.matchStartedAt = now;
    room.introStartedAt = null;
    room.introCapturedPlayerId = null;
    room.introCast = [];
    room.introSkipVotes.clear();
    room.insufficientPlayersSince = null;
    room.remainingSec = DIFFICULTY_PRESETS[room.difficulty].durationSec;
    this.updateInsufficientPlayersMarker(room, now);

    const spawns: Record<string, { x: number; y: number; z: number; yaw: number }> = {};
    for (const p of room.players.values()) {
      p.lastStateServerMs = now;
      p.lastSeq = 0;
      if (p.role === 'capturado') continue;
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
    const publicPuzzle = room.puzzle ? clonePublicPuzzleState(room.puzzle) : undefined;
    const publicTornMap = this.serializePublicTornMap(room);

    for (const p of room.players.values()) {
      if (!p.connected || !p.sink) continue;
      if (p.loaded) {
        const secrets = this.getSecretsForPlayer(room, p);
        p.sink.send({
          type: 'match_started',
          room: serializedRoom,
          spawns,
          doors: serializedDoors,
          hidingSpots: serializedHiding,
          playersState: serializedPlayers,
          ...(publicPuzzle ? { puzzleState: publicPuzzle } : {}),
          ...(publicTornMap ? { tornMap: publicTornMap } : {}),
          ...(secrets ? { capturedSecrets: secrets } : {}),
          ...(p.role === 'capturado' ? { chatHistory: [...room.chatHistory] } : {}),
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

  private startDirectZonaMatch(room: Room, now: number): void {
    room.phase = 'playing';
    room.matchStartedAt = now;
    room.loadingStartedAt = null;
    room.loadingDeadlineMs = null;
    room.lastLoadingSecBroadcast = -1;
    room.introStartedAt = null;
    room.introDurationSec = this.introDurationSec;
    room.introCapturedPlayerId = null;
    room.introCast = [];
    room.introSkipVotes.clear();
    room.prologoHecho = true;
    room.prologo = null;
    room.prologoCollision = null;
    room.prologoStates.clear();
    room.prologoLastStateBroadcastMs = 0;
    room.insufficientPlayersSince = null;
    room.replacedCapturados.clear();
    room.remainingSec = DIFFICULTY_PRESETS[room.difficulty].durationSec;
    room.lago = { bajo: false };
    room.doors.clear();
    room.hidingOccupancy.clear();
    room.heartBurnSec = { corazon_lago: 0, corazon_cabana: 0, corazon_mina: 0 };
    room.chatHistory = [];
    room.mapa = null;
    room.tornMap = null;
    room.lastVoiceChannelsKey = '';
    room.lastVoiceChannelsCheckMs = 0;

    const semilla = crypto.randomInt(1, 0x7fffffff);
    room.matchSeed = semilla;
    room.partida = crearPartida(semilla);
    room.puzzle = createInitialPuzzleState(room.difficulty, room.partida);

    const orderedPlayers = Array.from(room.players.values()).sort((a, b) => a.joinedAt - b.joinedAt);
    const connectedPlayers = orderedPlayers.filter((p) => p.connected);
    const capturadoId = this.pickCapturadoPlayerId(
      connectedPlayers.length > 0 ? connectedPlayers : orderedPlayers,
    );

    const rescuers: ServerPlayer[] = [];
    for (const p of orderedPlayers) {
      p.role = p.id === capturadoId ? 'capturado' : 'rescatador';
      p.hidingSpotId = null;
      p.lastStateServerMs = now;
      p.lastSeq = 0;
      p.loaded = true;
      if (p.role === 'rescatador') {
        rescuers.push(p);
      }
    }

    if (rescuers.length > 0) {
      room.puzzle.walkieHolderId = rescuers[0].id;
    }

    if (room.zonaInicial === 'laboratorio') {
      this.iniciarLaboratorio(room, now);
    } else {
      this.iniciarPueblo(room, now);
    }
    this.broadcastPuzzleState(room, undefined, 'walkie_granted');
  }

  /** Lo que se repite al entrar al pueblo y al laboratorio: soltar escondites, zona sin activar y colisiones nuevas. */
  private prepararZona(room: Room, zona: 'pueblo' | 'laboratorio', now: number): void {
    // a) Free hiding spots and strip forest-carried items EXCEPT the walkie-talkie
    for (const p of room.players.values()) {
      if (p.hidingSpotId) {
        this.releasePlayerHidingSpot(room, p, false);
      }
      p.state.oculto = false;
      p.state.holdingMap = false;
      p.state.flashlightFocused = false;
    }
    room.hidingOccupancy.clear();
    if (room.puzzle) {
      for (const pid of PIECE_IDS) {
        room.puzzle.pieces[pid].holderId = null;
      }
    }

    // b) Switch zone with a fresh per-room collision instance
    room.zona = zona;
    room.collision = zona === 'pueblo' ? crearColisionesPueblo() : crearColisionesLab();
    room.doors.clear();
    room.zonaListos.clear();
    room.zonaInicioMs = now;
    room.zonaActiva = false;
    room.puebloLastStateBroadcastMs = now;
    room.labLastStateBroadcastMs = now;
    room.insufficientPlayersSince = null;

    if (room.lastVoiceChannelsKey.length > 0) {
      room.lastVoiceChannelsKey = '';
      this.broadcastToRoom(room, { type: 'voz_canales', radio: [] });
    }
    room.matchSeed ??= crypto.randomInt(1, 0x7fffffff);
  }

  /** Pone a cada rescatador en su puesto, crea los monstruos de la zona y avisa a todos los conectados. */
  private colocarEnZona(
    room: Room,
    puestos: readonly { x: number; y: number; z: number; yaw: number }[],
    now: number,
  ): void {
    const orderedRescuers = Array.from(room.players.values())
      .filter((p) => p.role !== 'capturado')
      .sort((a, b) => a.joinedAt - b.joinedAt);
    orderedRescuers.forEach((p, idx) => {
      p.state = createInitialPlayerState(puestos[idx % puestos.length]);
      p.hidingSpotId = null;
    });
    for (const p of room.players.values()) {
      p.lastSeq = 0;
      p.lastStateServerMs = now;
    }
    room.monsterDirector = this.createRoomMonsterDirector(room);
    room.armas = room.zona === 'laboratorio' ? new ArmasSala(ARMAS_LAB, LAVAMANOS) : new ArmasSala(ARMAS_PUEBLO, HIDRANTES);
    for (const p of orderedRescuers) {
      room.monsterDirector.reiniciarVida(p.id);
    }
    this.updateInsufficientPlayersMarker(room, now);
    for (const p of room.players.values()) {
      this.sendZonaInicioToPlayer(room, p, now);
    }
  }

  private iniciarPueblo(room: Room, now: number): void {
    this.prepararZona(room, 'pueblo', now);
    const fusibles = room.difficulty === 'normal' ? 3 : room.difficulty === 'hard' ? 2 : 1;
    room.pueblo = new Pueblo(room.matchSeed ?? 1, fusibles);
    this.colocarEnZona(room, INICIOS_PUEBLO, now);
  }

  // ---------- laboratorio ----------

  private iniciosLab(room: Room): { x: number; y: number; z: number; yaw: number }[] {
    return INICIOS_LAB.map((p) => ({ ...p, y: room.collision.pisoEn(p.x, p.z, terrenoLab(p.x, p.z) + 0.6) }));
  }

  private limpiarLab(room: Room): void {
    room.lab = null;
    room.labLastStateBroadcastMs = 0;
    room.labCapturadoLibre = false;
    room.labCamara = null;
  }

  private iniciarLaboratorio(room: Room, now: number): void {
    this.prepararZona(room, 'laboratorio', now);
    room.pueblo = null;
    this.limpiarLab(room);
    room.labLastStateBroadcastMs = now;
    room.lab = new Laboratorio(room.collision, room.difficulty, room.matchSeed ?? 1);
    this.colocarEnZona(room, this.iniciosLab(room), now);
  }

  private tickArmas(room: Room, dtSec: number): void {
    if (!room.armas) return;
    room.armas.tick(dtSec, (id) => {
      const p = room.players.get(id);
      return Boolean(p?.connected && p.state.usaArma && p.state.postura !== 'acostado');
    });
    if (room.armas.hayCambio()) this.enviarArmas(room);
  }

  private enviarArmas(room: Room): void {
    if (!room.armas) return;
    for (const p of room.players.values()) {
      if (p.connected && p.loaded && p.sink) {
        p.sink.send({ type: 'armas_estado', estado: room.armas.estado(p.role === 'capturado' ? null : p.id) });
      }
    }
  }

  private labHayCruzados(room: Room): boolean {
    const lab = room.lab;
    return lab !== null && Array.from(room.players.values()).some((p) => lab.yaCruzo(p.id));
  }

  private getLabEstadoForPlayer(room: Room, player: ServerPlayer): EstadoLab {
    return room.lab!.estado(player.role === 'capturado' ? null : player.id);
  }

  /** Los que caminan y no han cruzado. El capturado entra solo aqui cuando sale del panel, porque su rol cambia. */
  private buildLabJugadores(room: Room): JugadorGuardian[] {
    const list: JugadorGuardian[] = [];
    for (const p of room.players.values()) {
      if (!p.connected || !p.loaded || p.role !== 'rescatador' || !room.zonaListos.has(p.id)) continue;
      if (room.lab?.yaCruzo(p.id)) continue;
      list.push({ ...aJugadorVisto(p.id, p.state, false), arma: room.armas?.dispara(p.id) ? room.armas.de(p.id) : null });
    }
    return list;
  }

  /**
   * Avanza la mision. Si los que faltan por cruzar estan desconectados se espera a que vuelvan o a que
   * venza su cupo: sin esto, una caida de internet contaria como que todos escaparon.
   */
  private tickLab(room: Room, dtSec: number, now: number): boolean {
    const lab = room.lab;
    if (!lab || room.puzzle?.matchVictory) return false;
    const jugadores = this.buildLabJugadores(room);
    const faltan = Array.from(room.players.values()).some((p) => p.role !== 'capturado' && !lab.yaCruzo(p.id));
    if (jugadores.length === 0 && faltan) return false;
    return this.handleLabEvents(room, lab.tick(dtSec, jugadores, (n) => room.monsterDirector?.quedan(`portal${n}_`) ?? 0), now);
  }

  /** true si hubo algo que contar; el estado ya queda enviado. */
  private handleLabEvents(room: Room, eventos: EventoLab[], now: number): boolean {
    const lab = room.lab;
    if (!lab || eventos.length === 0) return false;
    let final: { atrapado: string | null } | null = null;
    for (const ev of eventos) {
      switch (ev.tipo) {
        case 'ruido':
          room.monsterDirector?.ruido(ev.x, ev.z, ev.radio, ev.y);
          continue;
        case 'invocar':
          room.monsterDirector?.invocar(ev.id, ev.m, ev.x, ev.y, ev.z);
          continue;
        case 'desterrar':
          room.monsterDirector?.desterrar();
          continue;
        case 'l_reflectores':
          room.monsterDirector?.cegarInvocados();
          break;
        case 'l_pelea':
          room.armas?.agregar(ARMAS_POZO);
          break;
        case 'l_sirena': {
          const parlante = PARLANTES.find((q) => q.id === ev.id);
          const r = room.monsterDirector?.sirena(ev.x, ev.y, ev.z, ev.tono, parlante?.radio ?? 30, lab.gustosSirena()) ?? { van: 0, miran: 0 };
          const capturado = Array.from(room.players.values()).find((p) => p.role === 'capturado');
          capturado?.sink?.send({
            type: 'laboratorio_aviso',
            texto: r.van ? (r.van === 1 ? '¡Le gustó! Uno va para allá' : `¡Les gustó! ${r.van} van para allá`) : r.miran ? 'Algo volteó a mirar. Casi es ese tono' : 'Nada respondió',
          });
          break;
        }
        case 'g_golpe':
          room.monsterDirector?.danar(ev.jugadorId, ev.dano, 'guardian', ev.x, ev.y, ev.z);
          continue;
        case 'dano': // el humo de Biologia
          room.monsterDirector?.danar(ev.jugadorId, ev.dano, 'fantasma', ev.x, ev.y, ev.z);
          continue;
        case 'trasladar': {
          const p = room.players.get(ev.jugadorId);
          if (p) this.trasladarEnLab(p, 'montacargas', { x: ev.x, y: ev.y, z: ev.z, yaw: p.state.yaw }, now);
          continue;
        }
        case 'fin':
          final = { atrapado: ev.atrapado };
          continue;
      }
      for (const p of room.players.values()) {
        if (p.connected && p.loaded && p.sink) {
          p.sink.send({ type: 'laboratorio_evento', evento: ev, serverTime: now });
        }
      }
    }
    if (lab.controlAbierto() && !room.labCapturadoLibre) this.liberarCapturado(room, now);
    this.broadcastLabEstado(room, now);
    if (final) this.terminarPartida(room, now, final);
    return true;
  }

  private trasladarEnLab(
    player: ServerPlayer,
    motivo: 'montacargas' | 'control',
    p: { x: number; y: number; z: number; yaw: number },
    now: number,
  ): void {
    player.state = { ...player.state, x: p.x, y: p.y, z: p.z, yaw: p.yaw, moveMag: 0, isSprinting: false };
    player.lastStateServerMs = now;
    player.sink?.send({ type: 'laboratorio_traslado', motivo, x: p.x, y: p.y, z: p.z, yaw: p.yaw });
  }

  /** Cae el Guardian y se abre la sala de control: el capturado deja el panel y camina con los demas. */
  private liberarCapturado(room: Room, now: number): void {
    room.labCapturadoLibre = true;
    room.labCamara = null;
    const capturado = Array.from(room.players.values()).find((p) => p.role === 'capturado');
    if (!capturado) return;
    capturado.role = 'rescatador';
    capturado.hidingSpotId = null;
    capturado.lastSeq = 0;
    capturado.state = createInitialPlayerState(CONTROL);
    capturado.lastStateServerMs = now;
    room.monsterDirector?.reiniciarVida(capturado.id);
    this.updateInsufficientPlayersMarker(room, now);
    this.broadcastRoomState(room);
    capturado.sink?.send({
      type: 'role_changed',
      room: this.serializeRoom(room, now),
      role: 'rescatador',
      capturedSecrets: null,
      serverTime: now,
    });
    this.trasladarEnLab(capturado, 'control', CONTROL, now);
  }

  private broadcastLabEstado(room: Room, now: number): void {
    if (room.phase !== 'playing' || room.zona !== 'laboratorio' || !room.lab) return;
    room.labLastStateBroadcastMs = now;
    for (const p of room.players.values()) {
      if (!p.connected || !p.loaded || !p.sink) continue;
      p.sink.send({
        type: 'laboratorio_estado',
        estado: this.getLabEstadoForPlayer(room, p),
        serverTime: now,
      });
    }
  }

  private handleLabAccion(room: Room, actor: ServerPlayer, accion: AccionLab, now: number): void {
    const lab = room.lab;
    if (!lab || room.puzzle?.matchVictory || lab.haTerminado()) return;
    const motivo = lab.accion(
      { id: actor.id, x: actor.state.x, y: actor.state.y, z: actor.state.z },
      accion,
    );
    if (motivo !== null) actor.sink?.send({ type: 'laboratorio_aviso', texto: motivo });
    // Una accion fallida tambien deja eventos: chispas, alarma, humo, eco
    if (!this.tickLab(room, 0, now)) this.broadcastLabEstado(room, now);
  }

  /** La voz real, para los monstruos de la zona y para el Guardian. */
  private ruidoDeVoz(room: Room, p: { x: number; y: number; z: number }, radio: number): void {
    if (room.zona === 'laboratorio') {
      room.monsterDirector?.ruido(p.x, p.z, radio, p.y);
      room.lab?.oir(p.x, p.y, p.z, radio);
    } else {
      room.monsterDirector?.ruido(p.x, p.z, radio);
    }
  }

  private isNearLabPhone(player: ServerPlayer): boolean {
    return TELEFONOS.some(
      (t) =>
        Math.hypot(player.state.x - t.x, player.state.z - t.z) < PHONE_CHAT_RADIUS &&
        Math.abs(player.state.y - t.y) <= 2.2,
    );
  }

  /** Envia el estado de la zona actual a todos. */
  private broadcastZonaEstado(room: Room, now: number): void {
    if (room.zona === 'laboratorio') this.broadcastLabEstado(room, now);
    else this.broadcastPuebloEstado(room, now);
  }

  /** Todos salieron por el porton norte. */
  private terminarPueblo(room: Room, now: number): void {
    if (LAB_TRAS_PUEBLO) this.iniciarLaboratorio(room, now);
    else this.terminarPartida(room, now);
  }

  private terminarPartida(room: Room, now: number, laboratorio?: { atrapado: string | null }): void {
    if (!room.puzzle) {
      const semilla = room.matchSeed ?? 1;
      const partida = room.partida ?? crearPartida(semilla);
      room.partida = partida;
      room.puzzle = createInitialPuzzleState(room.difficulty, partida);
    }
    if (room.puzzle.matchVictory) return;
    room.puzzle.matchVictory = true;
    const totalDuration = DIFFICULTY_PRESETS[room.difficulty].durationSec;
    const elapsedSec = Math.max(0, Math.round(totalDuration - room.remainingSec));
    const snap = clonePublicPuzzleState(room.puzzle);
    this.broadcastToRoom(room, {
      type: 'match_victory',
      elapsedSec,
      burnedHearts: [...room.puzzle.burnedHearts],
      puzzleState: snap,
      ...(laboratorio ? { laboratorio } : {}),
      serverTime: now,
    });
    this.broadcastPuzzleState(room, undefined, 'match_victory');
    this.mandarTiempos(room, 'ganaron');
  }

  private getPuebloEstadoForPlayer(room: Room, player: ServerPlayer): EstadoPueblo {
    const pueblo = room.pueblo!;
    if (player.role === 'capturado') {
      return pueblo.estado(null);
    }
    return pueblo.estado({
      id: player.id,
      x: player.state.x,
      y: player.state.y,
      z: player.state.z,
    });
  }

  private buildPuebloJugadores(room: Room): JugadorPueblo[] {
    const list: JugadorPueblo[] = [];
    for (const p of room.players.values()) {
      if (p.connected && p.loaded && p.role === 'rescatador' && room.zonaListos.has(p.id)) {
        list.push({ id: p.id, x: p.state.x, y: p.state.y, z: p.state.z });
      }
    }
    return list;
  }

  private sendZonaInicioToPlayer(room: Room, player: ServerPlayer, now: number): void {
    if (!player.connected || !player.sink) return;
    const spawns: Record<string, { x: number; y: number; z: number; yaw: number }> = {};
    for (const p of room.players.values()) {
      if (p.role === 'capturado') continue;
      spawns[p.id] = {
        x: p.state.x,
        y: p.state.y,
        z: p.state.z,
        yaw: p.state.yaw,
      };
    }
    if (room.zona === 'laboratorio' && room.lab) {
      player.sink.send({
        type: 'laboratorio_inicio',
        room: this.serializeRoom(room, now),
        spawns,
        playersState: this.serializePlayersState(room),
        estado: this.getLabEstadoForPlayer(room, player),
        remainingSec: Math.ceil(room.remainingSec),
        serverTime: now,
      });
      return;
    }
    if (room.zona !== 'pueblo' || !room.pueblo) return;
    player.sink.send({
      type: 'zona_inicio',
      zona: 'pueblo',
      room: this.serializeRoom(room, now),
      spawns,
      playersState: this.serializePlayersState(room),
      estado: this.getPuebloEstadoForPlayer(room, player),
      remainingSec: Math.ceil(room.remainingSec),
      serverTime: now,
    });
  }

  private broadcastPuebloEstado(room: Room, now: number): void {
    if (room.phase !== 'playing' || room.zona !== 'pueblo' || !room.pueblo) return;
    room.puebloLastStateBroadcastMs = now;
    for (const p of room.players.values()) {
      if (!p.connected || !p.loaded || !p.sink) continue;
      p.sink.send({
        type: 'pueblo_estado',
        estado: this.getPuebloEstadoForPlayer(room, p),
        serverTime: now,
      });
    }
  }

  private handlePuebloEvents(room: Room, eventos: EventoPueblo[], now: number): boolean {
    if (eventos.length === 0) return false;
    let finished = false;
    for (const ev of eventos) {
      if (ev.tipo === 'ruido') {
        room.monsterDirector?.ruido(ev.x, ev.z, ev.radio);
        continue;
      }
      if (ev.tipo === 'porton_abierto') {
        abrirPorton(room.collision);
      }
      if (ev.tipo === 'fin') {
        finished = true;
        continue;
      }
      if (ev.tipo === 'pista') room.tiempos?.ayuda();
      const clientEvent: EventoPuebloCliente = ev;
      for (const p of room.players.values()) {
        if (p.connected && p.loaded && p.sink) {
          p.sink.send({
            type: 'pueblo_evento',
            evento: clientEvent,
            serverTime: now,
          });
        }
      }
    }
    if (finished) {
      this.broadcastPuebloEstado(room, now);
      this.terminarPueblo(room, now);
      return true;
    }
    return false;
  }

  private handlePuebloAccion(
    room: Room,
    actor: ServerPlayer,
    accion: AccionPueblo,
    now: number,
  ): void {
    const pueblo = room.pueblo;
    if (!pueblo || room.puzzle?.matchVictory || pueblo.haTerminado()) return;
    const motivo = pueblo.accion(
      { id: actor.id, x: actor.state.x, y: actor.state.y, z: actor.state.z },
      accion,
    );
    if (motivo !== null) {
      actor.sink?.send({ type: 'pueblo_aviso', texto: motivo });
      return;
    }
    const eventos = pueblo.tick(0, this.buildPuebloJugadores(room));
    const finished = this.handlePuebloEvents(room, eventos, now);
    if (!finished) {
      this.broadcastPuebloEstado(room, now);
    }
  }

  private handleZonaLista(
    room: Room,
    player: ServerPlayer,
    zona: ZonaPartida,
    now: number,
  ): void {
    if (room.phase !== 'playing' || zona !== room.zona) return;
    player.loaded = true;
    player.lastStateServerMs = now;
    player.lastSeq = 0;
    room.zonaListos.add(player.id);
    this.enviarArmas(room);
    if (room.zona === 'laboratorio') {
      this.maybeActivateZona(room, now);
      if (room.zonaActiva && room.lab) {
        player.sink?.send({
          type: 'laboratorio_estado',
          estado: this.getLabEstadoForPlayer(room, player),
          serverTime: now,
        });
      }
    }
    if (room.zona === 'pueblo') {
      this.maybeActivateZona(room, now);
      if (room.zonaActiva && room.pueblo) {
        player.sink?.send({
          type: 'pueblo_estado',
          estado: this.getPuebloEstadoForPlayer(room, player),
          serverTime: now,
        });
      }
    }
  }

  private maybeActivateZona(room: Room, now: number): void {
    if (room.zonaActiva || room.phase !== 'playing' || room.zona === 'bosque') return;
    const connected = Array.from(room.players.values()).filter((p) => p.connected);
    if (connected.length === 0) return;
    if (connected.every((p) => room.zonaListos.has(p.id))) {
      room.zonaActiva = true;
      room.zonaInicioMs = null;
      room.lastVoiceChannelsCheckMs = 0;
      this.maybeBroadcastVoiceChannels(room, now);
      this.broadcastZonaEstado(room, now);
      this.enviarArmas(room);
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
    const rawDt = (now - player.lastStateServerMs) / 1000;
    const clampedDt = Math.max(0.05, Math.min(0.4, rawDt));

    const prev = player.state;
    const horizDist = Math.hypot(next.x - prev.x, next.z - prev.z);
    const vertDist = Math.abs(next.y - prev.y);

    const outOfMapBounds =
      room.zona === 'pueblo'
        ? next.x < LIMITES.x0 - 0.5 ||
          next.x > LIMITES.x1 + 0.5 ||
          next.z < LIMITES.z0 - 0.5 ||
          next.z > LIMITES.z1 + 0.5 ||
          next.y < -2 ||
          next.y > 16
        : room.zona === 'laboratorio'
          ? next.x < LIMITES_LAB.x0 ||
            next.x > LIMITES_LAB.x1 ||
            next.z < LIMITES_LAB.z0 ||
            next.z > LIMITES_LAB.z1 ||
            next.y < -8 ||
            next.y > 30
        : next.x < MAPA.x0 ||
          next.x > MAPA.x1 ||
          next.z < MAPA.z0 ||
          next.z > MAPA.z1 ||
          next.y < -10 ||
          next.y > 25;

    const isLadderJump = room.zona === 'bosque' && this.isValidLadderTransition(prev, next);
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

    const hasAnyOpenFragment =
      room.zona === 'bosque' &&
      Boolean(
        room.tornMap &&
          (room.tornMap.openByZona.sur ||
            room.tornMap.openByZona.centro ||
            room.tornMap.openByZona.norte),
      );
    const holdingMapAllowed =
      room.zona === 'bosque' &&
      player.role === 'rescatador' &&
      player.hidingSpotId === null &&
      hasAnyOpenFragment &&
      Boolean(next.holdingMap);
    const sanitizedNext: PlayerStateSample = {
      ...next,
      ...(room.zona !== 'bosque' ? { oculto: false } : {}),
      holdingMap: holdingMapAllowed,
      ...(holdingMapAllowed ? { flashlightFocused: false } : {}),
    };

    // While hidden, accept position ONLY if horizontally < 2.6 m from the hiding spot
    if (player.hidingSpotId !== null) {
      const spot = this.hidingSpots.get(player.hidingSpotId);
      if (spot) {
        const spotHoriz = Math.hypot(sanitizedNext.x - spot.x, sanitizedNext.z - spot.z);
        const spotVert = Math.abs(sanitizedNext.y - spot.y);
        if (spotHoriz >= HIDING_MAX_HORIZ_DIST || spotVert > 1.8) {
          player.lastStateServerMs = now;
          player.sink?.send({
            type: 'pos_correction',
            x: prev.x,
            y: prev.y,
            z: prev.z,
            reason: 'hiding_bounds',
          });
          return;
        }
      }
      player.state = { ...sanitizedNext, holdingMap: false };
      player.lastStateServerMs = now;
      return;
    }

    const alto = POSTURAS[sanitizedNext.postura].alto;
    const fitsAtNext = room.collision.cabe(
      sanitizedNext.x,
      sanitizedNext.z,
      sanitizedNext.y,
      PLAYER_COLLISION_RADIUS * 0.65,
      alto * 0.85,
    );
    if (!fitsAtNext && horizDist > 0.25 && !isLadderJump) {
      const moved = room.collision.mover(
        prev.x,
        prev.z,
        prev.y,
        sanitizedNext.x - prev.x,
        sanitizedNext.z - prev.z,
        PLAYER_COLLISION_RADIUS,
        alto,
      );
      player.state = {
        ...sanitizedNext,
        x: moved.x,
        y: moved.y,
        z: moved.z,
      };
      player.lastStateServerMs = now;
      if (Math.hypot(moved.x - sanitizedNext.x, moved.z - sanitizedNext.z) > 0.7) {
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

    player.state = sanitizedNext;
    player.lastStateServerMs = now;
  }

  private isPlayerBlockingDoor(door: DoorRecord, p: ServerPlayer): boolean {
    if (!p.connected || p.role === 'capturado') return false;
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

  private isWithinReach(player: ServerPlayer, targets: Vec3Point[]): boolean {
    for (const t of targets) {
      const horiz = Math.hypot(player.state.x - t.x, player.state.z - t.z);
      const vert = Math.abs(player.state.y - t.y);
      if (horiz <= ACTION_MAX_HORIZ_DIST && vert <= ACTION_MAX_VERT_DIST) {
        return true;
      }
    }
    return false;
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

    // Back door lock check
    if (key === 'casa:puerta_atras' && room.puzzle?.backDoorLocked) {
      if (!room.puzzle.keyCollected) {
        if (actor.sink) {
          this.sendError(
            actor.sink,
            'DOOR_LOCKED',
            'La puerta trasera está con llave. Busca la llave en la casa.',
          );
        }
        return;
      }
      room.puzzle.backDoorLocked = false;
      door.closed = false;
      room.collision.cerrarPuerta(door.objectId, door.nodeName, false);
      room.monsterDirector?.ruido(door.centerX, door.centerZ, RUIDO.puerta);
      this.broadcastToRoom(room, {
        type: 'door_updated',
        door: {
          key: door.key,
          objectId: door.objectId,
          nodeName: door.nodeName,
          closed: false,
        },
        actorId: actor.id,
      });
      this.broadcastPuzzleState(room, actor.id, 'back_door_unlocked');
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
    room.monsterDirector?.ruido(door.centerX, door.centerZ, RUIDO.puerta);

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

  private isWithinMapDistance(
    actor: ServerPlayer,
    target: { x: number; y: number; z: number },
    maxDist = 2.2,
  ): boolean {
    const horiz = Math.hypot(actor.state.x - target.x, actor.state.z - target.z);
    const vert = Math.abs(actor.state.y - target.y);
    return horiz < maxDist && vert <= 2.0;
  }

  private openMapBox(room: Room, actor: ServerPlayer, caja: CajaMapa): void {
    const st = room.tornMap;
    const mapa = room.mapa;
    if (!st || !mapa || st.openByZona[caja.zona]) return;
    st.openByZona[caja.zona] = true;
    const catName = getCatProfile(actor.catId).name;
    st.openedByName[caja.zona] = catName;

    const total =
      (st.openByZona.sur ? 1 : 0) +
      (st.openByZona.centro ? 1 : 0) +
      (st.openByZona.norte ? 1 : 0);
    const completo = total === 3;
    if (completo && !st.completo) {
      st.completo = true;
      room.collision.agregar('mapa_alijo', ALIJO_INFO, mapa.secreto);
    }
    this.broadcastTornMapState(room, {
      tipo: 'fragmento_encontrado',
      zona: caja.zona,
      total,
      catName,
      completo,
    });
  }

  private handleMapBoxAction(room: Room, actor: ServerPlayer, payload: MapBoxActionPayload): void {
    const mapa = room.mapa;
    const st = room.tornMap;
    if (!mapa || !st || room.puzzle?.matchVictory) return;
    if (actor.role !== 'rescatador') {
      if (actor.sink) this.sendError(actor.sink, 'WRONG_ROLE', 'Solo los rescatadores pueden abrir cajas del mapa.');
      return;
    }
    const caja = mapa.cajas.find((c) => c.zona === payload.zona);
    if (!caja) return;
    if (st.openByZona[caja.zona]) return;
    if (!this.isWithinMapDistance(actor, caja, 2.2)) {
      if (actor.sink) this.sendError(actor.sink, 'ACTION_TOO_FAR', 'Acércate más a la caja.');
      return;
    }

    switch (payload.action) {
      case 'try_signos': {
        if (caja.cierre.tipo !== 'signos') return;
        if (abreCierre(caja.cierre, payload.intento)) {
          this.openMapBox(room, actor, caja);
        } else {
          room.monsterDirector?.ruido(caja.x, caja.z, RUIDO_ERROR);
          actor.sink?.send({ type: 'map_box_feedback', zona: caja.zona, ok: false });
        }
        return;
      }

      case 'listen_melodia': {
        if (caja.cierre.tipo !== 'melodia') return;
        actor.sink?.send({
          type: 'map_melodia_clue',
          zona: caja.zona,
          notes: [...caja.cierre.clave],
        });
        return;
      }

      case 'try_melodia': {
        if (caja.cierre.tipo !== 'melodia') return;
        if (abreCierre(caja.cierre, payload.intento)) {
          this.openMapBox(room, actor, caja);
        } else {
          room.monsterDirector?.ruido(caja.x, caja.z, RUIDO_ERROR);
          actor.sink?.send({ type: 'map_box_feedback', zona: caja.zona, ok: false });
        }
        return;
      }

      case 'press_luz': {
        if (caja.cierre.tipo !== 'luces') return;
        const current = st.lucesByZona[caja.zona] ?? caja.cierre.inicio;
        const next = pulsarLuz(current, payload.index);
        st.lucesByZona[caja.zona] = next;
        if (abreCierre(caja.cierre, next)) {
          this.openMapBox(room, actor, caja);
        } else {
          this.broadcastTornMapState(room);
        }
        return;
      }

      case 'reset_luces': {
        if (caja.cierre.tipo !== 'luces') return;
        st.lucesByZona[caja.zona] = [...caja.cierre.inicio];
        this.broadcastTornMapState(room);
        return;
      }
    }
  }

  private handleMapStashAction(room: Room, actor: ServerPlayer, payload: MapStashActionPayload): void {
    const mapa = room.mapa;
    const st = room.tornMap;
    if (!mapa || !st || !st.completo || room.puzzle?.matchVictory) return;
    if (actor.role !== 'rescatador') {
      if (actor.sink) this.sendError(actor.sink, 'WRONG_ROLE', 'Solo los rescatadores pueden abrir el alijo.');
      return;
    }
    if (!this.isWithinMapDistance(actor, mapa.secreto, 2.2)) {
      if (actor.sink) this.sendError(actor.sink, 'ACTION_TOO_FAR', 'Acércate más al alijo.');
      return;
    }
    if (payload.action === 'open_stash') {
      if (st.alijoAbierto) return;
      st.alijoAbierto = true;
      st.pilasRestantes = ALIJO_PILAS;
      this.broadcastTornMapState(room);
      return;
    }
    if (payload.action === 'pickup_battery') {
      if (!st.alijoAbierto || st.pilasRestantes <= 0) return;
      st.pilasRestantes -= 1;
      actor.sink?.send({ type: 'map_battery_granted' });
      this.broadcastTornMapState(room);
    }
  }

  private handleMapSetMark(
    room: Room,
    actor: ServerPlayer,
    u: number,
    v: number,
    now: number,
  ): void {
    const mapa = room.mapa;
    const st = room.tornMap;
    if (!mapa || !st || room.puzzle?.matchVictory) return;
    if (actor.role !== 'capturado') {
      if (actor.sink) {
        this.sendError(actor.sink, 'WRONG_ROLE', 'Solo el capturado puede marcar el mapa.');
      }
      return;
    }
    if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || u > 1 || v < 0 || v > 1) {
      if (actor.sink) {
        this.sendError(actor.sink, 'ACTION_INVALID', 'La marca debe estar dentro del mapa.');
      }
      return;
    }
    if (st.lastMapMarkAt > 0 && now - st.lastMapMarkAt < MAP_MARK_COOLDOWN_MS) {
      if (actor.sink) {
        this.sendError(actor.sink, 'RATE_LIMITED', 'Espera unos segundos antes de mover la marca.');
      }
      return;
    }
    const worldZ = (v * 1600 - 1398.6) / 3.72;
    const zona = zonaDe(worldZ);
    if (!st.openByZona[zona]) {
      if (actor.sink) {
        this.sendError(actor.sink, 'ACTION_INVALID', 'Solo puedes marcar sobre fragmentos encontrados.');
      }
      return;
    }
    st.marcaCapturado = { u, v, zona, at: now };
    st.lastMapMarkAt = now;
    this.broadcastTornMapState(room, { tipo: 'marca_capturado', at: now });
  }

  private handlePuzzleAction(room: Room, actor: ServerPlayer, payload: PuzzleActionPayload): void {
    const puzzle = room.puzzle;
    const partida = room.partida;
    if (!puzzle || !partida || puzzle.matchVictory) return;

    // Capturado-only action: mine lamp
    if (payload.action === 'toggle_mine_lamp') {
      if (actor.role !== 'capturado') {
        if (actor.sink) this.sendError(actor.sink, 'WRONG_ROLE', 'Solo el capturado controla la lámpara de la mina.');
        return;
      }
      if (!puzzle.radioPowered) {
        if (actor.sink) this.sendError(actor.sink, 'ACTION_INVALID', 'Sin señal. Primero deben encender la torre de radio.');
        return;
      }
      if (!puzzle.mineLampOn) {
        puzzle.mineLampOn = true;
        this.recomputeMineLight(room);
        this.broadcastPuzzleState(room, actor.id, 'mine_lamp_on');
      }
      return;
    }

    // All other puzzle actions require rescuer role
    if (actor.role !== 'rescatador') {
      if (actor.sink) this.sendError(actor.sink, 'WRONG_ROLE', 'Solo los rescatadores pueden interactuar con el bosque.');
      return;
    }

    switch (payload.action) {
      case 'pickup_key': {
        if (puzzle.keyCollected) return;
        if (!this.isWithinReach(actor, [LLAVE])) {
          if (actor.sink) this.sendError(actor.sink, 'ACTION_TOO_FAR', 'Acércate más para recoger la llave.');
          return;
        }
        puzzle.keyCollected = true;
        room.monsterDirector?.apagon();
        this.broadcastPuzzleState(room, actor.id, 'key_collected');
        return;
      }

      case 'pickup_walkie': {
        if (puzzle.walkieHolderId !== null) return;
        if (!this.isWithinReach(actor, [puzzle.walkiePos])) {
          if (actor.sink) this.sendError(actor.sink, 'ACTION_TOO_FAR', 'Acércate más para recoger el walkie.');
          return;
        }
        puzzle.walkieHolderId = actor.id;
        this.broadcastPuzzleState(room, actor.id, 'walkie_collected');
        return;
      }

      case 'pickup_piece': {
        const piece = puzzle.pieces[payload.pieceId];
        if (!piece || piece.placed || piece.holderId !== null) return;
        // Each rescuer can carry at most 1 antenna piece at a time
        const alreadyHolding = PIECE_IDS.some((id) => puzzle.pieces[id].holderId === actor.id);
        if (alreadyHolding) {
          if (actor.sink) this.sendError(actor.sink, 'ACTION_INVALID', 'Ya llevas una pieza de antena.');
          return;
        }
        if (!this.isWithinReach(actor, [piece])) {
          if (actor.sink) this.sendError(actor.sink, 'ACTION_TOO_FAR', 'Acércate más para recoger la pieza.');
          return;
        }
        piece.holderId = actor.id;
        this.broadcastPuzzleState(room, actor.id, `piece_picked:${payload.pieceId}`);
        return;
      }

      case 'place_piece': {
        const heldId = PIECE_IDS.find((id) => puzzle.pieces[id].holderId === actor.id && !puzzle.pieces[id].placed);
        if (!heldId) {
          if (actor.sink) this.sendError(actor.sink, 'ACTION_INVALID', 'No llevas ninguna pieza de antena.');
          return;
        }
        const anchors = getObjectAnchorPoints('torre_radio', room.collision);
        if (!this.isWithinReach(actor, anchors)) {
          if (actor.sink) this.sendError(actor.sink, 'ACTION_TOO_FAR', 'Acércate a la torre de radio para colocar la pieza.');
          return;
        }
        const piece = puzzle.pieces[heldId];
        piece.holderId = null;
        piece.placed = true;
        this.broadcastPuzzleState(room, actor.id, `piece_placed:${heldId}`);
        return;
      }

      case 'pull_radio_lever': {
        if (puzzle.radioPowered) return;
        const allPlaced = PIECE_IDS.every((id) => puzzle.pieces[id].placed);
        if (!allPlaced) {
          if (actor.sink) this.sendError(actor.sink, 'ACTION_INVALID', 'Faltan piezas en la torre de radio.');
          return;
        }
        const anchors = getObjectAnchorPoints('torre_radio', room.collision);
        if (!this.isWithinReach(actor, anchors)) {
          if (actor.sink) this.sendError(actor.sink, 'ACTION_TOO_FAR', 'Acércate a la palanca de la torre de radio.');
          return;
        }
        puzzle.radioPowered = true;
        this.broadcastPuzzleState(room, actor.id, 'radio_powered');
        // Send secret solutions ONLY to the capturado player
        for (const p of room.players.values()) {
          if (p.role === 'capturado' && p.connected && p.sink) {
            const secrets = this.getSecretsForPlayer(room, p);
            if (secrets) {
              p.sink.send({ type: 'captured_secrets', secrets });
            }
          }
        }
        return;
      }

      case 'turn_valve': {
        if (puzzle.lakeDrained) return;
        const valveId: ValveId = payload.valveId;
        const anchors = getObjectAnchorPoints(valveId, room.collision);
        if (!this.isWithinReach(actor, anchors)) {
          if (actor.sink) this.sendError(actor.sink, 'ACTION_TOO_FAR', 'Acércate más a la válvula.');
          return;
        }
        const signo = partida.signos[valveId];
        const res = girarValvula(partida, puzzle.turnedValves, signo);
        if (res.error) {
          puzzle.turnedValves = [];
          puzzle.valveErrorNonce += 1;
          const vp = this.getObjectXZ(valveId, actor.state);
          room.monsterDirector?.ruido(vp.x, vp.z, RUIDO.valvula_error);
          this.broadcastPuzzleState(room, actor.id, 'valve_error');
          return;
        }
        puzzle.turnedValves = res.giradas;
        if (res.abierto) {
          puzzle.lakeDrained = true;
          room.lago.bajo = true;
          const cp = this.getObjectXZ('compuerta', actor.state);
          room.monsterDirector?.ruido(cp.x, cp.z, RUIDO.compuerta);
          this.broadcastPuzzleState(room, actor.id, 'lake_drained');
        } else {
          this.broadcastPuzzleState(room, actor.id, `valve_turned:${valveId}`);
        }
        return;
      }

      case 'advance_clock': {
        if (puzzle.clocksSolved) return;
        const clockId: ClockId = payload.clockId;
        const anchors = getObjectAnchorPoints(clockId, room.collision);
        if (!this.isWithinReach(actor, anchors)) {
          if (actor.sink) this.sendError(actor.sink, 'ACTION_TOO_FAR', 'Acércate más al reloj.');
          return;
        }
        puzzle.clocks[clockId] = adelantar(puzzle.clocks[clockId]);
        const clkPos = this.getObjectXZ(clockId, actor.state);
        room.monsterDirector?.ruido(clkPos.x, clkPos.z, RUIDO.reloj);
        const allMatch = CLOCK_IDS.every((id) => mismaHora(puzzle.clocks[id], partida.horaCorrecta[id]));
        if (allMatch) {
          puzzle.clocksSolved = true;
          room.collision.activar('barrera_relojes', false);
          this.broadcastPuzzleState(room, actor.id, 'clocks_solved');
        } else {
          this.broadcastPuzzleState(room, actor.id, `clock_tick:${clockId}`);
        }
        return;
      }

      case 'rotate_crystal': {
        if (puzzle.mineSolved) return;
        const idx = payload.crystalIndex;
        const crystalId = CRYSTAL_IDS[idx];
        const anchors = getObjectAnchorPoints(crystalId, room.collision);
        if (!this.isWithinReach(actor, anchors)) {
          if (actor.sink) this.sendError(actor.sink, 'ACTION_TOO_FAR', 'Acércate más al cristal.');
          return;
        }
        puzzle.crystalSteps[idx] = (puzzle.crystalSteps[idx] + 1) % 8;
        if (puzzle.mineLampOn) {
          const solvedNow = this.recomputeMineLight(room);
          this.broadcastPuzzleState(room, actor.id, solvedNow ? 'mine_solved' : `crystal_rotated:${idx}`);
        } else {
          this.broadcastPuzzleState(room, actor.id, `crystal_rotated:${idx}`);
        }
        return;
      }
    }
  }

  private recomputeMineLight(room: Room): boolean {
    if (!room.puzzle) return false;
    if (!room.puzzle.mineLampOn) {
      room.puzzle.lightBeams = [];
      return false;
    }
    const res = trazarLuz(room.collision, room.puzzle.crystalSteps);
    room.puzzle.lightBeams = res.tramos;
    if (res.resuelto && !room.puzzle.mineSolved) {
      room.puzzle.mineSolved = true;
      room.collision.activar('corazon_mina', true);
      return true;
    }
    return false;
  }

  private isNearAnyPhonePost(player: ServerPlayer): boolean {
    for (const phone of this.phonePosts) {
      const horiz = Math.hypot(player.state.x - phone.x, player.state.z - phone.z);
      const vert = Math.abs(player.state.y - phone.y);
      if (horiz < PHONE_CHAT_RADIUS && vert <= 2.2) {
        return true;
      }
    }
    return false;
  }

  private isNearAnyCabina(player: ServerPlayer): boolean {
    for (const cabina of CABINAS) {
      const horiz = Math.hypot(player.state.x - cabina.x, player.state.z - cabina.z);
      const vert = Math.abs(player.state.y - cabina.y);
      if (horiz < PHONE_CHAT_RADIUS && vert <= 2.2) {
        return true;
      }
    }
    return false;
  }

  /**
   * Single source of truth for whether a rescuer currently has radio/TV/phone/booth
   * contact with the capturado, shared by handleSendChat and computeVoiceRadioChannels.
   */
  private rescuerHasCapturadoContact(room: Room, player: ServerPlayer): boolean {
    if (!player.connected || player.role !== 'rescatador') return false;
    if (room.phase === 'prologo') {
      const prologo = room.prologo;
      if (!prologo || !prologo.teleEncendida()) return false;
      const ps = room.prologoStates.get(player.id);
      return Boolean(ps && prologo.juntoALaTele({ id: player.id, x: ps.x, y: ps.y, z: ps.z }));
    }
    if (room.phase === 'playing') {
      if (room.zona === 'pueblo') {
        if (!room.zonaActiva) return false;
        return room.puzzle?.walkieHolderId === player.id || this.isNearAnyCabina(player);
      }
      if (room.zona === 'laboratorio') {
        if (!room.zonaActiva || room.labCapturadoLibre) return false;
        return room.puzzle?.walkieHolderId === player.id || this.isNearLabPhone(player);
      }
      if (room.zona === 'bosque') {
        return room.puzzle?.walkieHolderId === player.id || this.isNearAnyPhonePost(player);
      }
    }
    return false;
  }

  /** Computes rescuer IDs currently in radio/TV contact using rescuerHasCapturadoContact. */
  private computeVoiceRadioChannels(room: Room): string[] {
    if (room.phase !== 'prologo' && room.phase !== 'playing') return [];
    if (room.phase === 'playing' && room.zona !== 'bosque' && !room.zonaActiva) return [];
    const ids: string[] = [];
    for (const p of room.players.values()) {
      if (this.rescuerHasCapturadoContact(room, p)) {
        ids.push(p.id);
      }
    }
    ids.sort();
    return ids;
  }

  private maybeBroadcastVoiceChannels(room: Room, now: number): void {
    if (now - room.lastVoiceChannelsCheckMs < 200) return;
    room.lastVoiceChannelsCheckMs = now;
    const radio = this.computeVoiceRadioChannels(room);
    const key = radio.join(',');
    if (key === room.lastVoiceChannelsKey) return;
    room.lastVoiceChannelsKey = key;
    this.broadcastToRoom(room, { type: 'voz_canales', radio });
  }

  private handleSendChat(room: Room, actor: ServerPlayer, text: string, now: number): void {
    // Solo escribe el capturado: los exploradores contestan con maullidos
    if (actor.role !== 'capturado') return;
    if (now - actor.lastChatMs < CHAT_COOLDOWN_MS) return;

    if (room.phase === 'prologo') {
      if (!room.prologo?.teleEncendida()) {
        if (actor.sink) this.sendError(actor.sink, 'CHAT_OUT_OF_RANGE', 'La tele está apagada');
        return;
      }
    } else if (room.phase !== 'playing' || (room.zona !== 'bosque' && !room.zonaActiva)) return;

    actor.lastChatMs = now;
    const message: ChatMessage = {
      id: `m_${crypto.randomBytes(5).toString('hex')}`,
      senderId: actor.id,
      senderName: actor.name,
      senderRole: actor.role ?? 'rescatador',
      text,
      ts: now,
    };
    room.chatHistory.push(message);
    if (room.chatHistory.length > MAX_CHAT_HISTORY) {
      room.chatHistory.splice(0, room.chatHistory.length - MAX_CHAT_HISTORY);
    }

    // Deliver strictly to: sender, capturado, and rescuers with active contact in the current phase/zone
    for (const recipient of room.players.values()) {
      if (!recipient.connected || !recipient.sink) continue;
      const isSender = recipient.id === actor.id;
      const isCaptured = recipient.role === 'capturado';
      if (isSender || isCaptured || this.rescuerHasCapturadoContact(room, recipient)) {
        recipient.sink.send({ type: 'chat_message', message });
      }
    }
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

  /** Reenvia un pedazo de voz a los companeros que no lograron conexion directa. Va el id de quien habla y luego el audio. */
  public relevarVoz(sink: ConnectionSink, audio: Buffer): void {
    const m = this.connectionToMembership.get(sink.id);
    const room = m && this.rooms.get(m.roomCode), player = m && room?.players.get(m.playerId);
    if (!room || !player || !player.vozActiva || player.relevoVoz.length === 0) return;
    const id = Buffer.from(player.id, 'utf8'), datos = Buffer.concat([Buffer.from([id.length]), id, audio]);
    for (const para of player.relevoVoz) {
      const p = room.players.get(para);
      if (p?.connected) p.sink?.sendAudio?.(datos);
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
    // Se cerro una conexion que ya habia sido relevada: el jugador sigue en la otra
    if (player.sink && player.sink.id !== sink.id) return;

    const now = Date.now();
    this.releasePlayerHidingSpot(room, player, true);
    let droppedItems = false;
    if (room.zona === 'bosque') {
      droppedItems = this.dropPlayerCarriedItems(room, player);
    }
    player.connected = false;
    player.disconnectedAt = now;
    player.sink = null;
    player.vozActiva = false;
    player.state.moveMag = 0;
    player.state.isSprinting = false;
    player.state.oculto = false;
    player.state.flashlightFocused = false;
    const prologoSt = room.prologoStates.get(player.id);
    if (prologoSt) {
      prologoSt.moveMag = 0;
      prologoSt.isSprinting = false;
      prologoSt.flashlightFocused = false;
    }
    room.zonaListos.delete(player.id);
    room.monsterDirector?.olvidar(player.id);
    if (room.zona !== 'bosque') {
      this.dropZonaItemsForPlayer(room, player, now);
      this.transferWalkieIfHeld(room, player, true);
    }

    this.ensureValidHost(room);
    this.updateEmptyMarker(room, now);
    this.updateInsufficientPlayersMarker(room, now);
    if (room.phase === 'intro' || room.phase === 'prologo') {
      if (!this.maybeSkipIntroByVotes(room, now)) {
        this.broadcastRoomState(room);
      }
      return;
    }
    this.broadcastRoomState(room);
    if (droppedItems) {
      this.broadcastPuzzleState(room, player.id, 'item_dropped');
    }
    if (room.phase === 'loading') {
      this.maybeTransitionLoadingToIntro(room, now);
    }
    if (room.phase === 'playing' && room.zona !== 'bosque' && !room.zonaActiva) {
      this.maybeActivateZona(room, now);
    }
  }

  private isPlayerBurningHeart(room: Room, player: ServerPlayer, heartCenter: Vec3Point): boolean {
    if (!player.connected || !player.loaded || player.role !== 'rescatador') return false;
    const s = player.state;
    if (!s.flashlightOn || !s.flashlightFocused || s.oculto) return false;

    let ox: number;
    let oy: number;
    let oz: number;
    if (s.beamOrigin) {
      // Clamp spoofed beam origin near player's authoritative position
      const drift = Math.hypot(s.beamOrigin[0] - s.x, s.beamOrigin[1] - (s.y + 0.9), s.beamOrigin[2] - s.z);
      if (drift <= 1.8) {
        ox = s.beamOrigin[0];
        oy = s.beamOrigin[1];
        oz = s.beamOrigin[2];
      } else {
        ox = s.x;
        oy = s.y + POSTURAS[s.postura].alto * 0.78;
        oz = s.z;
      }
    } else {
      ox = s.x;
      oy = s.y + POSTURAS[s.postura].alto * 0.78;
      oz = s.z;
    }

    let dx: number;
    let dy: number;
    let dz: number;
    if (s.beamDir) {
      const len = Math.hypot(s.beamDir[0], s.beamDir[1], s.beamDir[2]);
      if (len > 0.001) {
        dx = s.beamDir[0] / len;
        dy = s.beamDir[1] / len;
        dz = s.beamDir[2] / len;
      } else {
        return false;
      }
    } else {
      const cosP = Math.cos(s.pitch);
      dx = Math.sin(s.yaw) * cosP;
      dy = Math.sin(s.pitch);
      dz = Math.cos(s.yaw) * cosP;
    }

    const tx = heartCenter.x - ox;
    const ty = heartCenter.y - oy;
    const tz = heartCenter.z - oz;
    const dist = Math.hypot(tx, ty, tz);
    if (dist < 0.15 || dist >= HEART_BURN_MAX_DIST) return false;

    const nx = tx / dist;
    const ny = ty / dist;
    const nz = tz / dist;
    const dot = dx * nx + dy * ny + dz * nz;
    if (dot < HEART_AIM_COS_THRESHOLD) return false;

    // Line-of-sight check stopping 0.9 m before the heart center so the heart's own collision cylinder isn't hit
    const stopDist = Math.max(0.05, dist - HEART_SEVE_STOP_MARGIN);
    const endX = ox + nx * stopDist;
    const endY = oy + ny * stopDist;
    const endZ = oz + nz * stopDist;
    return room.collision.seVe(ox, oy, oz, endX, endY, endZ);
  }

  private updateHeartsAndPortal(room: Room, dtSec: number, now: number): void {
    const puzzle = room.puzzle;
    if (!puzzle || puzzle.matchVictory) return;

    const heartIds = CORAZONES as readonly HeartId[];
    for (const heartId of heartIds) {
      if (puzzle.burnedHearts.includes(heartId)) {
        puzzle.heartBurnProgress[heartId] = 1;
        continue;
      }
      if (heartId === 'corazon_mina' && !puzzle.mineSolved) {
        room.heartBurnSec[heartId] = 0;
        puzzle.heartBurnProgress[heartId] = 0;
        continue;
      }
      const center = this.heartCenters[heartId];
      if (!center) continue;

      let beingBurned = false;
      for (const p of room.players.values()) {
        if (this.isPlayerBurningHeart(room, p, center)) {
          beingBurned = true;
          break;
        }
      }

      if (beingBurned) {
        room.heartBurnSec[heartId] = Math.min(HEART_BURN_DURATION_SEC, room.heartBurnSec[heartId] + dtSec);
      } else {
        room.heartBurnSec[heartId] = 0;
      }

      puzzle.heartBurnProgress[heartId] = Math.min(1, room.heartBurnSec[heartId] / HEART_BURN_DURATION_SEC);

      if (room.heartBurnSec[heartId] >= HEART_BURN_DURATION_SEC) {
        puzzle.burnedHearts.push(heartId);
        puzzle.heartBurnProgress[heartId] = 1;
        room.collision.activar(heartId, false);

        if (!puzzle.mainBarrierDown && puzzle.burnedHearts.length >= puzzle.heartsRequired) {
          puzzle.mainBarrierDown = true;
          room.collision.activar('barrera', false);
        }

        this.broadcastToRoom(room, {
          type: 'heart_burned',
          heartId,
          burnedCount: puzzle.burnedHearts.length,
          heartsRequired: puzzle.heartsRequired,
          mainBarrierDown: puzzle.mainBarrierDown,
        });
        this.broadcastPuzzleState(room, undefined, `heart_burned:${heartId}`);
      }
    }

    // Check portal transition to Pueblo when main barrier is lowered
    if (puzzle.mainBarrierDown && !puzzle.matchVictory) {
      const connectedRescuers = Array.from(room.players.values()).filter(
        (p) => p.connected && p.loaded && p.role === 'rescatador',
      );
      if (
        connectedRescuers.length > 0 &&
        connectedRescuers.every(
          (p) =>
            Math.hypot(p.state.x - PORTAL.x, p.state.z - PORTAL.z) < PORTAL_EXTRACT_RADIUS &&
            Math.abs(p.state.y - PORTAL.y) <= 2.5,
        )
      ) {
        this.iniciarPueblo(room, now);
      }
    }
  }

  private tick(now: number): void {
    const dtSec = Math.max(0, Math.min(0.5, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;

    for (const [code, room] of this.rooms.entries()) {
      let roomChanged = false;

      // 1. Expire players disconnected for >= 60 seconds (never expire mid-intro; rule applies after intro)
      let capturadoExpired = false;
      if (room.phase !== 'intro') {
        for (const [pid, p] of room.players.entries()) {
          if (!p.connected && p.disconnectedAt !== null && now - p.disconnectedAt >= RECONNECT_GRACE_MS) {
            if (
              p.role === 'capturado' &&
              (room.phase === 'playing' || room.phase === 'loading' || room.phase === 'prologo')
            ) {
              room.replacedCapturados.set(p.reconnectToken, {
                name: p.name,
                catId: p.catId,
                replacedAt: now,
              });
              capturadoExpired = true;
            }
            room.players.delete(pid);
            room.prologoStates.delete(pid);
            room.zonaListos.delete(pid);
            room.introSkipVotes.delete(pid);
            room.monsterDirector?.olvidar(pid);
            if (room.zona !== 'bosque') {
              this.transferWalkieIfHeld(room, p, false);
            }
            roomChanged = true;
            if (room.hostId === pid) {
              this.ensureValidHost(room);
            }
          }
        }
      }

      this.updateEmptyMarker(room, now);

      // 2. Delete empty rooms 2 minutes after last player disconnected/left
      if (room.emptySince !== null && now - room.emptySince >= EMPTY_ROOM_TTL_MS) {
        room.pueblo = null;
        this.limpiarLab(room);
        room.zonaListos.clear();
        room.zonaInicioMs = null;
        room.monsterDirector = null;
        this.rooms.delete(code);
        continue;
      }

      // 2b. If capturado expired after 60 s disconnected, elect a replacement immediately (never in prologo)
      let replacedCapturado = false;
      if (capturadoExpired && (room.phase === 'playing' || room.phase === 'loading')) {
        replacedCapturado = this.tryReplaceCapturado(room, now);
      }

      // 2b2. In prologo, if expiry left too few players (or capturado with 0 rescuers), return to lobby
      if (roomChanged && room.phase === 'prologo') {
        const remainingPlayers = Array.from(room.players.values());
        const hasCapturado = remainingPlayers.some((p) => p.role === 'capturado');
        const rescuerCount = remainingPlayers.filter((p) => p.role === 'rescatador').length;
        if (remainingPlayers.length < MIN_MATCH_PLAYERS || (hasCapturado && rescuerCount === 0)) {
          this.endMatchInsufficientPlayers(room, now);
          continue;
        }
      }

      // 2c. If <= 1 connected player or 0 connected rescuers for > 60 s, end match and return to lobby
      this.updateInsufficientPlayersMarker(room, now);
      if (
        (room.phase === 'playing' || room.phase === 'loading' || room.phase === 'prologo') &&
        !room.puzzle?.matchVictory &&
        room.insufficientPlayersSince !== null &&
        now - room.insufficientPlayersSince > RECONNECT_GRACE_MS
      ) {
        this.endMatchInsufficientPlayers(room, now);
        continue;
      }

      if (roomChanged && !replacedCapturado) {
        this.broadcastRoomState(room);
      }
      if (roomChanged && room.phase === 'playing' && room.zona !== 'bosque' && !room.zonaActiva) {
        this.maybeActivateZona(room, now);
      }

      // 3. Loading phase timeout (max 60 s) & 1 Hz countdown broadcast
      if (room.phase === 'loading') {
        if (room.loadingDeadlineMs !== null && now >= room.loadingDeadlineMs) {
          this.transitionLoadingToIntro(room, now);
        } else if (room.loadingDeadlineMs !== null) {
          const secLeft = Math.max(0, Math.ceil((room.loadingDeadlineMs - now) / 1000));
          if (secLeft !== room.lastLoadingSecBroadcast) {
            room.lastLoadingSecBroadcast = secLeft;
            this.broadcastRoomState(room);
          }
        }
        continue;
      }

      // 3b. Intro phase: pool (25 s) -> prologo -> wake (8 s) -> playing
      if (room.phase === 'intro') {
        if (room.introStartedAt !== null) {
          if (!room.prologoHecho) {
            if (now >= room.introStartedAt + this.getPoolIntroDurationMs(room)) {
              this.transitionIntroToPrologo(room, now);
            }
          } else if (now >= room.introStartedAt + room.introDurationSec * 1000) {
            this.transitionIntroToPlaying(room, now);
          }
        }
        continue;
      }

      // 3c. Prologo phase: no match clock, no monsters, no forest puzzles/tornMap
      if (room.phase === 'prologo') {
        if (room.prologo) {
          const jugadores = this.buildPrologoJugadores(room);
          const events = room.prologo.tick(dtSec, jugadores);
          if (events.length > 0) {
            if (this.handlePrologoEvents(room, events, now)) {
              continue;
            }
            this.broadcastPrologoEstado(room, now);
          } else if (now - room.prologoLastStateBroadcastMs >= 200) {
            this.broadcastPrologoEstado(room, now);
          }

          this.maybeBroadcastVoiceChannels(room, now);
          const serializedPlayers = this.serializePrologoPlayersState(room);
          for (const p of room.players.values()) {
            if (p.connected && p.loaded && p.sink) {
              p.sink.send({
                type: 'world_snapshot',
                serverTime: now,
                remainingSec: Math.ceil(room.remainingSec),
                players: serializedPlayers,
              });
            }
          }
        }
        continue;
      }

      // 4. Playing phase: bosque, pueblo or laboratorio
      if (room.phase === 'playing') {
        if (room.zona !== 'bosque') {
          if (!room.zonaActiva) {
            if (room.zonaInicioMs !== null && now - room.zonaInicioMs >= ZONE_LOADING_TIMEOUT_MS) {
              room.zonaActiva = true;
              room.zonaInicioMs = null;
              room.lastVoiceChannelsCheckMs = 0;
              this.broadcastZonaEstado(room, now);
            } else {
              this.maybeBroadcastVoiceChannels(room, now);
              const serializedPlayers = this.serializePlayersState(room);
              for (const p of room.players.values()) {
                if (p.connected && p.loaded && p.sink) {
                  p.sink.send(this.buildWorldSnapshotForPlayer(room, p, now, serializedPlayers));
                }
              }
              continue;
            }
          }

          if (!room.puzzle?.matchVictory) {
            // Vencido el Guardian ya no corre el tiempo: solo falta volver a casa
            if (!(room.zona === 'laboratorio' && room.lab?.controlAbierto())) {
              room.remainingSec = Math.max(0, room.remainingSec - dtSec);
            }
            this.tickTiempos(room, dtSec);
            this.tickArmas(room, dtSec);
            this.tickPistas(room, dtSec);

            if (room.zona === 'laboratorio') {
              if (!this.tickLab(room, dtSec, now) && now - room.labLastStateBroadcastMs >= 250) {
                this.broadcastLabEstado(room, now);
              }
            } else if (room.pueblo) {
              const puebloJugadores = this.buildPuebloJugadores(room);
              const puebloEvents = room.pueblo.tick(dtSec, puebloJugadores);
              if (puebloEvents.length > 0) {
                if (this.handlePuebloEvents(room, puebloEvents, now)) {
                  // Termino la partida o empezo el laboratorio: lo demas espera al siguiente paso
                  continue;
                } else {
                  this.broadcastPuebloEstado(room, now);
                }
              } else if (now - room.puebloLastStateBroadcastMs >= 250) {
                this.broadcastPuebloEstado(room, now);
              }
            }

            if (!room.puzzle?.matchVictory && room.monsterDirector) {
              const jugadores: JugadorVisto[] = [];
              for (const p of room.players.values()) {
                if (
                  p.connected &&
                  p.loaded &&
                  p.role === 'rescatador' &&
                  room.zonaListos.has(p.id) &&
                  !(room.zona === 'laboratorio' && room.lab?.yaCruzo(p.id))
                ) {
                  jugadores.push({
                    ...aJugadorVisto(p.id, p.state, false),
                    arma: room.armas?.dispara(p.id) ? room.armas.de(p.id) : null,
                    ocupado: room.zona === 'laboratorio' && Boolean(room.lab?.estaOcupado({ ...p.state, id: p.id })),
                  });
                }
              }
              const monsterEvents = this.tickMonstruos(room, dtSec, jugadores);
              if (monsterEvents.length > 0) {
                this.handleMonsterEvents(room, monsterEvents, now);
              }
            }

            if (room.remainingSec <= 0 && !room.puzzle?.matchVictory) {
              this.cerrarPorTiempo(room, now);
              continue;
            }
          }

          this.maybeBroadcastVoiceChannels(room, now);
          const serializedPlayers = this.serializePlayersState(room);
          for (const p of room.players.values()) {
            if (p.connected && p.loaded && p.sink) {
              p.sink.send(this.buildWorldSnapshotForPlayer(room, p, now, serializedPlayers));
            }
          }
          continue;
        }

        // Bosque zone: hearts, portal, monsters, match clock, and 15 Hz world snapshot
        if (!room.puzzle?.matchVictory) {
          room.remainingSec = Math.max(0, room.remainingSec - dtSec);
          this.tickTiempos(room, dtSec);
          this.updateHeartsAndPortal(room, dtSec, now);
          if ((room.zona as ZonaPartida) !== 'bosque') {
            continue;
          }
          this.tickPistas(room, dtSec);

          if (!room.puzzle?.matchVictory && room.monsterDirector) {
            const jugadores: JugadorVisto[] = [];
            for (const p of room.players.values()) {
              if (p.connected && p.loaded && p.role === 'rescatador') {
                jugadores.push(aJugadorVisto(p.id, p.state, p.hidingSpotId !== null));
              }
            }
            const monsterEvents = this.tickMonstruos(room, dtSec, jugadores);
            if (monsterEvents.length > 0) {
              this.handleMonsterEvents(room, monsterEvents, now);
            }
          }

          if (room.remainingSec <= 0 && !room.puzzle?.matchVictory) {
            this.cerrarPorTiempo(room, now);
            continue;
          }
        }

        this.maybeBroadcastVoiceChannels(room, now);
        const serializedPlayers = this.serializePlayersState(room);
        const heartBurnProgress = room.puzzle ? { ...room.puzzle.heartBurnProgress } : undefined;
        for (const p of room.players.values()) {
          if (p.connected && p.loaded && p.sink) {
            p.sink.send(
              this.buildWorldSnapshotForPlayer(room, p, now, serializedPlayers, heartBurnProgress),
            );
          }
        }
      }
    }
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  /** Test helper: inspect whether a room's lake is drained without leaking secrets. */
  public getRoomLakeDrained(roomCode: string): boolean | null {
    const room = this.rooms.get(roomCode);
    return room ? room.lago.bajo : null;
  }
}
