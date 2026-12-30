import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  ExtractedMeshPart,
  extractTemplateParts,
  findAllNodesByOriginalName,
  findNodeByOriginalName,
  LoadedForestAssets,
  loadForest3DAssets,
} from '../assets/forestAssetLoader';
import {
  ARROYO,
  arroyoZ,
  CORAZONES,
  crearColisiones,
  distanciaSendero,
  enAgua,
  EstadoLago,
  generarVegetacion,
  HUECO_PISCINA,
  INICIO,
  LAGO,
  LLAVE,
  MAPA,
  OBJETOS,
  PORTAL,
  puntoDe,
  terreno,
  WALKIE,
} from '../assets/forest3d/forestLayout';
import { ALIJO_INFO, CAJA_INFO, SIGNOS_MAPA, Zona } from '../assets/forest3d/forestMap';
import { agujas, giroCristal } from '../assets/forest3d/forestPuzzles';
import {
  createWalkieInstance,
  loadWalkieTemplate,
  setWalkieSignalVisible,
} from '../assets/walkieModel';
import {
  ClockId,
  HeartId,
  PieceId,
  PublicCajaMapa,
  PublicPuzzleState,
  PublicTornMapState,
  Signo,
  TramoLuz,
  ValveId,
} from '../../shared/protocol';

type ObjetoMapa = (typeof OBJETOS)[number];
import {
  Articulacion,
  moverArticulacion,
  NATURALES,
  PropName,
} from '../assets/forest3d/forestProps';
import { PROP_INFO } from '../assets/forest3d/forestPropInfo';
import { CON_VERSION_LEJOS, VIENTO } from '../assets/forest3d/naturaleza';
import { WorldCollision } from '../assets/forest3d/worldCollision';
import { RetroSynthAudio } from '../audio/synthAudio';
import { getQualityPreset } from '../quality';
import { EnemyArchetype, EnemySpawnConfig, Postura, QualityLevel, SubtitleCue } from '../types';
import { CircleObstacle } from './terrain';
import { CollisionWorldAdapter, WorldAdapter } from './worldAdapter';

export interface ActiveEnemyTrailInput { archetype: EnemyArchetype; x: number; y: number; z: number; active: boolean; movingFast: boolean }
export interface PacingUpdateOutput { cue: SubtitleCue | null; silenceActive: boolean }

interface TornMapBoxEntry {
  zona: Zona;
  root: THREE.Object3D;
  tapa: THREE.Object3D | null;
  luzCajaMats: THREE.MeshStandardMaterial[];
  bulbMats: THREE.MeshStandardMaterial[][];
  fragmentNode: THREE.Object3D | null;
  fragmentMats: THREE.MeshStandardMaterial[];
  fragmentBaseY: number;
  abierta: boolean;
  openProgress: number; // 0 closed -> 1 open
  fragmentAnimTime: number; // elapsed since open
  fragmentAnimActive: boolean;
  musicBoxTimer: number;
  brillo?: THREE.Group;
  pos: THREE.Vector3;
  cierreTipo: PublicCajaMapa['cierre']['tipo'];
  luces: boolean[];
}

interface TornMapStashEntry {
  root: THREE.Object3D;
  tapa: THREE.Object3D | null;
  abierto: boolean;
  openProgress: number;
  pilasRestantes: number;
  pos: THREE.Vector3;
}

export type TornMapInteractTarget =
  | { kind: 'box'; zona: Zona; dist: number; prompt: string }
  | { kind: 'stash_open'; dist: number; prompt: string }
  | { kind: 'stash_battery'; dist: number; prompt: string };

export interface Level2OtherSideLoadProgress {
  progress: number; // 0..1
  label: string;
}

export interface DoorController {
  id: string;
  prop: PropName;
  art: Articulacion;
  node: THREE.Object3D;
  worldCenter: THREE.Vector3;
  closedCenter: THREE.Vector3;
  hingePos: THREE.Vector3;
  worldBox: THREE.Box3;
  isFurniture: boolean;
  closed: boolean;
  currentValue: number;
  targetValue: number;
}

export type HidingSpotKind = 'acostado' | 'agachado' | 'escondite';

export interface HidingSpotController {
  id: string; // `${objectId}:${pointName}`
  objectId: string;
  pointName: string;
  kind: HidingSpotKind;
  postura: Postura;
  actionLabel: string;
  worldPos: THREE.Vector3;
  outwardYaw: number;
  wardrobeDoor: DoorController | null;
  /** casillero o ropero sin puerta propia: se mira por las rendijas */
  cerrado?: boolean;
}

export interface LadderController {
  id: string;
  bottomPos: THREE.Vector3;
  topPos: THREE.Vector3;
}

export interface LampAnchor {
  position: THREE.Vector3;
  color: number;
  intensity: number;
  distance: number;
  flickerKind: 'none' | 'fire' | 'tv' | 'crystal';
  phase: number;
  enabled: boolean;
  ownerId?: string;
  luzName?: string;
}

interface HeartVisualEntry {
  id: HeartId;
  instance: THREE.Object3D;
  center: THREE.Vector3;
  lampAnchor: LampAnchor | null;
  emissiveMaterials: THREE.MeshStandardMaterial[];
  basePos: THREE.Vector3;
  burned: boolean;
  burnProgress: number;
}

interface ValveVisualEntry {
  id: ValveId;
  instance: THREE.Object3D;
  ruedaNode: THREE.Object3D | null;
  ruedaArt: Articulacion | null;
  signos: Record<Signo, THREE.Object3D | null>;
  currentAngle: number;
  targetAngle: number;
  recoilVelocity: number;
}

interface ClockVisualEntry {
  id: ClockId;
  instance: THREE.Object3D;
  horario: THREE.Object3D | null;
  minutero: THREE.Object3D | null;
  pendulo: THREE.Object3D | null;
  currentHorario: number;
  targetHorario: number;
  currentMinutero: number;
  targetMinutero: number;
}

interface CrystalVisualEntry {
  index: 0 | 1 | 2;
  id: string;
  instance: THREE.Object3D;
  node: THREE.Object3D | null;
  currentY: number;
  targetY: number;
}

interface SapEmberParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  baseScale: number;
  isEmber: boolean;
}

interface OccluderEntry {
  node: THREE.Object3D;
  meshes: THREE.Mesh[];
  worldBox: THREE.Box3;
  ownerId: string;
  kind: 'techo' | 'segundo_piso';
}

interface InstancedBlock {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  nearLodTrees: THREE.InstancedMesh[];
  farLodTrees: THREE.InstancedMesh[];
  solidProps: THREE.InstancedMesh[]; // trees without _lejos, rocks, cliffs
  plants: THREE.InstancedMesh[];
}

interface TerrainChunkEntry {
  mesh: THREE.Mesh;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const CHUNK_SIZE = 32;
const MAX_POOLED_LIGHTS = 4;

const NATURAL_SET = new Set<string>(NATURALES);
const LOD_TREE_SET = new Set<string>(CON_VERSION_LEJOS);
const INSTANCED_OBJECT_PROPS = new Set<PropName>(['risco', 'zarza', 'farol_camino']);
const PLANT_PROPS = new Set<PropName>(['arbusto', 'helecho', 'pasto_alto', 'hongos', 'zarza']);
const INTERIOR_PROPS = new Set<PropName>([
  'casa_ruina',
  'cabana',
  'caseta_radio',
  'cueva',
  'mina',
  'guardabosques',
  'aserradero',
]);
const DISTANCE_CULLED_LANDMARKS = new Set<PropName>([
  'cabana',
  'caseta_radio',
  'cueva',
  'mina',
  'guardabosques',
  'aserradero',
]);
const MINE_MAX_DRAW_DIST = 70;

function distPointToAABB2D(
  px: number,
  pz: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): number {
  const dx = px < minX ? minX - px : px > maxX ? px - maxX : 0;
  const dz = pz < minZ ? minZ - pz : pz > maxZ ? pz - maxZ : 0;
  return Math.hypot(dx, dz);
}

function getLampStyle(luzName: string): {
  color: number;
  intensity: number;
  distance: number;
  emissiveIntensity: number;
  flickerKind: LampAnchor['flickerKind'];
} {
  switch (luzName) {
    case 'luz_tele':
      return { color: 0x7dd3fc, intensity: 1.4, distance: 12, emissiveIntensity: 0.25, flickerKind: 'tv' };
    case 'luz_sala':
    case 'luz_cocina':
    case 'luz_cuartos':
      return { color: 0xffd29d, intensity: 5.5, distance: 15, emissiveIntensity: 2.0, flickerKind: 'none' };
    case 'luz_farol':
      return { color: 0xffcf8b, intensity: 6.2, distance: 18, emissiveIntensity: 2.4, flickerKind: 'none' };
    case 'luz_llama':
      return { color: 0xff8a3d, intensity: 8.0, distance: 18, emissiveIntensity: 2.8, flickerKind: 'fire' };
    case 'luz_estufa':
      return { color: 0xff7b36, intensity: 5.2, distance: 13, emissiveIntensity: 2.4, flickerKind: 'fire' };
    case 'luz_radio':
      return { color: 0x38bdf8, intensity: 1.6, distance: 10, emissiveIntensity: 0.5, flickerKind: 'tv' };
    case 'luz_cristales':
      return { color: 0x67e8f9, intensity: 5.4, distance: 16, emissiveIntensity: 2.3, flickerKind: 'crystal' };
    case 'luz_runas':
      return { color: 0x60a5fa, intensity: 9.0, distance: 22, emissiveIntensity: 2.8, flickerKind: 'crystal' };
    case 'luz_corazon':
    case 'venas':
      return { color: 0xf43f5e, intensity: 4.8, distance: 14, emissiveIntensity: 2.1, flickerKind: 'crystal' };
    case 'luz_hongos':
      return { color: 0x34d399, intensity: 3.4, distance: 11, emissiveIntensity: 1.9, flickerKind: 'crystal' };
    case 'luz_consola':
    case 'luz_torre':
      return { color: 0x4ade80, intensity: 3, distance: 16, emissiveIntensity: 0.8, flickerKind: 'tv' };
    case 'luz_valvula':
      return { color: 0xf59e0b, intensity: 3.6, distance: 10, emissiveIntensity: 1.9, flickerKind: 'none' };
    case 'luz_lampara':
      return { color: 0xfef08a, intensity: 7.5, distance: 20, emissiveIntensity: 2.8, flickerKind: 'none' };
    case 'luz_cristal':
    case 'luz_receptor':
      return { color: 0x38bdf8, intensity: 4.5, distance: 13, emissiveIntensity: 2.3, flickerKind: 'crystal' };
    default:
      return { color: 0xffd29d, intensity: 4.5, distance: 14, emissiveIntensity: 2.0, flickerKind: 'none' };
  }
}

function localPointToWorld(obj: ObjetoMapa, pt: readonly number[]): THREE.Vector3 {
  const px = pt[0] ?? 0;
  const py = pt[1] ?? 0;
  const pz = pt[2] ?? 0;
  const c = Math.cos(obj.yaw);
  const s = Math.sin(obj.yaw);
  return new THREE.Vector3(
    obj.x + px * c + pz * s,
    obj.y + py,
    obj.z - px * s + pz * c,
  );
}

function localBoxToWorldBox(
  obj: ObjetoMapa,
  b: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number },
): THREE.Box3 {
  const box = new THREE.Box3();
  const corners: [number, number, number][] = [
    [b.x0, b.y0, b.z0],
    [b.x1, b.y0, b.z0],
    [b.x0, b.y1, b.z0],
    [b.x1, b.y1, b.z0],
    [b.x0, b.y0, b.z1],
    [b.x1, b.y0, b.z1],
    [b.x0, b.y1, b.z1],
    [b.x1, b.y1, b.z1],
  ];
  for (const pt of corners) {
    box.expandByPoint(localPointToWorld(obj, pt));
  }
  return box;
}

/**
 * New Level 2 open-forest + two-story pool house exploration map ("El otro lado").
 * Implements chunked PBR terrain with pool hole & organic trail blending, lake & stream water,
 * placed landmarks/furniture, 32 m block InstancedMesh forest with _lejos LOD and quality culling,
 * dynamic occlusion for house/cave roofs & 2nd floor, pooled point lights, and wind animation.
 */
/** Columna de luz suave y anillo en el piso: marca lo que se puede recoger, tambien en la oscuridad. */
export function crearBrillo(color: number, escala: number): THREE.Group {
  const g = new THREE.Group();
  const material = (opacidad: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: opacidad, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const tubo = new THREE.CylinderGeometry(0.3, 0.13, 1.9, 14, 6, true), p = tubo.attributes.position, c = new Float32Array(p.count * 3);
  for (let k = 0; k < p.count; k++) c.fill(Math.pow(Math.max(0, 0.5 - p.getY(k) / 1.9), 1.6), k * 3, k * 3 + 3);
  tubo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const luz = new THREE.Mesh(tubo, material(0.5));
  luz.material.vertexColors = true;
  luz.position.y = 0.85;
  const aro = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.38, 28), material(0.75));
  aro.rotation.x = -Math.PI / 2;
  aro.position.y = -0.06;
  g.add(luz, aro);
  g.scale.setScalar(escala);
  return g;
}

export class Level2OtherSideScene {
  public readonly group = new THREE.Group();
  public readonly obstacles: CircleObstacle[] = [];
  public readonly enemySpawns: EnemySpawnConfig[] = [];
  public readonly playerStart = new THREE.Vector3(INICIO.x, INICIO.y, INICIO.z);
  public readonly playerStartYaw = INICIO.yaw;
  public readonly portalPosition = new THREE.Vector3(PORTAL.x, PORTAL.y, PORTAL.z);

  public readonly vegetation: ReturnType<typeof generarVegetacion>;
  public readonly lago: EstadoLago = { bajo: false };
  public collision: WorldCollision;
  public readonly world: WorldAdapter;
  private readonly collisionAdapter: CollisionWorldAdapter;

  public readonly doors: DoorController[] = [];
  public readonly hidingSpots: HidingSpotController[] = [];
  public readonly phonePosts: Array<{ id: string; pos: THREE.Vector3 }> = [];
  public ladder: LadderController | null = null;
  public isLoaded = false;

  private assets: LoadedForestAssets | null = null;
  private quality: QualityLevel = 'medium';
  private maxHardwareAnisotropy = 8;
  private shadowsAllowed = true;
  private isTouchDevice = false;
  private multiplayerPuzzleMode = false;

  private terrainChunks: TerrainChunkEntry[] = [];
  private instancedBlocks: InstancedBlock[] = [];
  private occluders: OccluderEntry[] = [];
  private lampAnchors: LampAnchor[] = [];
  private pooledLights: THREE.PointLight[] = [];
  private waterMat: THREE.MeshStandardMaterial | null = null;
  private lakeMesh: THREE.Mesh | null = null;
  private lakeCurrentY: number = LAGO.nivel;
  private lakeTargetY: number = LAGO.nivel;
  private nightSkyDome: THREE.Mesh | null = null;
  private nightSkyUniforms: { uTime: { value: number } } | null = null;
  private indoorZones: THREE.Box3[] = [];
  private distanceCulledLandmarks: Array<{
    node: THREE.Object3D;
    x: number;
    z: number;
    isMine: boolean;
  }> = [];
  private ambientSpinNodes: THREE.Object3D[] = [];
  private ownGeometries: THREE.BufferGeometry[] = [];
  private ownMaterials: THREE.Material[] = [];

  // Cooperative puzzle & heart visual controllers
  private readonly objectPosMap = new Map<string, THREE.Vector3>();
  private mainBarrierNode: THREE.Object3D | null = null;
  private mainBarrierBaseY = 0;
  private mainBarrierOffset = -2.8;
  private mainBarrierTargetOffset = -2.8;

  private clockBarrierNode: THREE.Object3D | null = null;
  private clockBarrierBaseY = 0;
  private clockBarrierOffset = 0;
  private clockBarrierTargetOffset = 0;

  private compuertaHojaNode: THREE.Object3D | null = null;
  private compuertaHojaBaseY = 0;
  private compuertaOffset = 0;
  private compuertaTargetOffset = 0;

  private radioPalancaNode: THREE.Object3D | null = null;
  private radioPalancaArt: Articulacion | null = null;
  private radioPalancaCurrent = 0;
  private radioPalancaTarget = 0;
  private radioPuestaNodes: Record<PieceId, THREE.Object3D | null> = {
    plato: null,
    varilla: null,
    bobina: null,
  };
  private radioLightMats: THREE.MeshStandardMaterial[] = [];
  private radioLightAnchors: LampAnchor[] = [];

  private valveEntries = new Map<ValveId, ValveVisualEntry>();
  private lastValveErrorNonce = 0;
  private clockEntries = new Map<ClockId, ClockVisualEntry>();
  private crystalEntries: CrystalVisualEntry[] = [];

  private mineLampMats: THREE.MeshStandardMaterial[] = [];
  private mineLampAnchors: LampAnchor[] = [];
  private minePetals: Array<{ node: THREE.Object3D; baseY: number }> = [];
  private minePetalsOffset = 0;
  private minePetalsTargetOffset = 0;
  private mineBeamSlots: Array<{ core: THREE.Mesh; halo: THREE.Mesh }> = [];
  private mineBeamGroup = new THREE.Group();

  private heartEntries = new Map<HeartId, HeartVisualEntry>();
  private portalRuneAnchors: LampAnchor[] = [];
  private portalBeaconMesh: THREE.Mesh | null = null;
  private portalActive = false;

  // World pickup visuals (shown only in multiplayer puzzle mode)
  private keyPickupNode: THREE.Object3D | null = null;
  private walkiePickupNode: THREE.Object3D | null = null;
  private piecePickupNodes: Record<PieceId, THREE.Object3D | null> = {
    plato: null,
    varilla: null,
    bobina: null,
  };
  private pickupBaseY = new Map<THREE.Object3D, number>();

  // Pre-allocated sap & ember particle pool for burning hearts
  private sapEmberPool: SapEmberParticle[] = [];
  private sapEmberCursor = 0;
  private burnSizzleEmitAccum = 0;

  // Ruined house interior bounds & 60s TV blackout state (triggered on key pickup)
  private houseBounds: THREE.Box3 | null = null;
  private houseTvMats: THREE.MeshStandardMaterial[] = [];
  private houseTvAnchors: LampAnchor[] = [];
  private houseBlackoutRemaining = 0;
  private houseBlackoutElapsed = 0;

  // Torn map templates & live multiplayer objects (no real lights; emissives only)
  private tornMapTemplates: {
    caja: THREE.Object3D;
    estaca: THREE.Object3D;
    fragmento: THREE.Object3D;
    alijo: THREE.Object3D;
    mapaAbierto: THREE.Object3D | null;
  } | null = null;
  private tornMapGroup = new THREE.Group();
  private tornMapBoxes = new Map<Zona, TornMapBoxEntry>();
  private tornMapStakes: THREE.Object3D[] = [];
  private tornMapStash: TornMapStashEntry | null = null;
  private tornMapClonedMats: THREE.Material[] = [];
  private tornMapCollidedIds = new Set<string>();
  private tornMapLayoutKey: string | null = null;
  private tornMapStashCollided = false;

  private readonly _raycaster = new THREE.Raycaster();
  private readonly _rayDir = new THREE.Vector3();
  private readonly _tmpBox = new THREE.Box3();
  private readonly _tmpMat = new THREE.Matrix4();
  private readonly _tmpPos = new THREE.Vector3();
  private readonly _tmpQuat = new THREE.Quaternion();
  private readonly _tmpScale = new THREE.Vector3();
  private readonly _upAxis = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.vegetation = generarVegetacion();
    this.collision = crearColisiones(this.vegetation, this.lago);
    this.collisionAdapter = new CollisionWorldAdapter(this.collision, (x, z, pies) => {
      if (this.lago.bajo) {
        const dx = (x - LAGO.x) / LAGO.rx;
        const dz = (z - LAGO.z) / LAGO.rz;
        if (dx * dx + dz * dz <= 1.15) {
          return pies < LAGO.nivelBajo - 0.05;
        }
      }
      return enAgua(x, z, pies);
    });
    this.world = this.collisionAdapter;
    this.group.add(this.tornMapGroup);
    for (const obj of OBJETOS) {
      this.objectPosMap.set(obj.id, new THREE.Vector3(obj.x, obj.y, obj.z));
      if (obj.prop === 'telefono_poste') {
        this.phonePosts.push({ id: obj.id, pos: new THREE.Vector3(obj.x, obj.y, obj.z) });
      }
    }
    this.group.visible = false;
  }

  public setRendererCapabilities(
    maxAnisotropy: number,
    shadowsAllowed: boolean,
    isTouchDevice = false,
  ): void {
    this.maxHardwareAnisotropy = Math.max(1, maxAnisotropy);
    this.shadowsAllowed = shadowsAllowed;
    this.isTouchDevice = isTouchDevice;
    this.assets?.setAnisotropy(this.quality, this.maxHardwareAnisotropy);
  }

  public async load(onProgress?: (info: Level2OtherSideLoadProgress) => void): Promise<void> {
    if (this.isLoaded) {
      onProgress?.({ progress: 1, label: 'Mapa listo' });
      return;
    }

    // Load all non-natural props referenced in OBJETOS + pickup/piece props used in multiplayer puzzles
    const requiredNonNaturalProps: PropName[] = [];
    const seen = new Set<PropName>();
    for (const obj of OBJETOS) {
      if (!NATURAL_SET.has(obj.prop) && !seen.has(obj.prop)) {
        seen.add(obj.prop);
        requiredNonNaturalProps.push(obj.prop);
      }
    }
    const extraPickupProps: PropName[] = [
      'llave',
      'walkie',
      'pieza_plato',
      'pieza_varilla',
      'pieza_bobina',
    ];
    for (const prop of extraPickupProps) {
      if (!seen.has(prop)) {
        seen.add(prop);
        requiredNonNaturalProps.push(prop);
      }
    }

    this.assets = await loadForest3DAssets(requiredNonNaturalProps, this.quality, (p) => {
      onProgress?.({ progress: p.progress * 0.82, label: p.label });
    });
    this.assets.setAnisotropy(this.quality, this.maxHardwareAnisotropy);

    onProgress?.({ progress: 0.85, label: 'Generando terreno y senderos...' });
    this.buildTerrainChunks(this.assets);

    onProgress?.({ progress: 0.9, label: 'Creando lago y arroyo...' });
    this.buildWater();
    this.buildNightSkyDome();

    onProgress?.({ progress: 0.94, label: 'Colocando casa y lugares...' });
    this.buildPlacedObjects(this.assets);
    this.buildPuzzlePickupsAndFx(this.assets);

    onProgress?.({ progress: 0.97, label: 'Instanciando bosque y rocas...' });
    this.buildInstancedBlocks(this.assets);

    onProgress?.({ progress: 0.985, label: 'Preparando cajas del mapa...' });
    await this.loadTornMapAssets();
    await loadWalkieTemplate();
    this.replaceGroundWalkieWithItemModel();

    this.initPooledLights();

    // Default to solo exploration test mode (multiplayer overrides via applyPuzzleState)
    this.setExplorationMode();

    this.isLoaded = true;
    onProgress?.({ progress: 1, label: 'Mapa listo' });
  }

  private async loadTornMapAssets(): Promise<void> {
    if (this.tornMapTemplates) return;
    const mod = await import('../assets/forest3d/forestMapData');
    const buf = await mod.getMapaBuffer();
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.parse(buf, '', resolve, reject);
    });
    const root = gltf.scene;
    const caja = findNodeByOriginalName(root, 'caja_mapa') ?? root.getObjectByName('caja_mapa');
    const estaca =
      findNodeByOriginalName(root, 'estaca_pista') ?? root.getObjectByName('estaca_pista');
    const fragmento =
      findNodeByOriginalName(root, 'fragmento_mapa') ?? root.getObjectByName('fragmento_mapa');
    const alijo =
      findNodeByOriginalName(root, 'alijo_secreto') ?? root.getObjectByName('alijo_secreto');
    const mapaAbierto =
      findNodeByOriginalName(root, 'mapa_abierto') ?? root.getObjectByName('mapa_abierto') ?? null;
    if (caja && estaca && fragmento && alijo) {
      this.tornMapTemplates = { caja, estaca, fragmento, alijo, mapaAbierto };
    } else {
      console.warn('[TornMap] Faltan nodos raíz en el GLB del mapa rasgado.');
    }
  }

  public getOpenMapTemplate(): THREE.Object3D | null {
    return this.tornMapTemplates?.mapaAbierto ?? null;
  }

  private cloneMeshesMaterials(
    root: THREE.Object3D,
    outMats: THREE.MeshStandardMaterial[],
  ): void {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = false;
      obj.receiveShadow = true;
      if (Array.isArray(obj.material)) {
        const cloned = obj.material.map((m) => {
          const c = m.clone();
          this.tornMapClonedMats.push(c);
          if (c instanceof THREE.MeshStandardMaterial) outMats.push(c);
          return c;
        });
        obj.material = cloned;
      } else if (obj.material) {
        const c = obj.material.clone();
        this.tornMapClonedMats.push(c);
        obj.material = c;
        if (c instanceof THREE.MeshStandardMaterial) outMats.push(c);
      }
    });
  }

  /**
   * Recreates base WorldCollision so torn map boxes/stash from previous matches never linger.
   */
  public resetWorldCollisionForMatch(): void {
    this.collision = crearColisiones(this.vegetation, this.lago);
    this.collisionAdapter.setCollision(this.collision);
    this.tornMapCollidedIds.clear();
    this.tornMapStashCollided = false;
    this.tornMapLayoutKey = null;

    // Re-apply current non-furniture door states onto fresh collision
    for (let i = 0; i < this.doors.length; i++) {
      const door = this.doors[i];
      if (!door.isFurniture) {
        this.collision.cerrarPuerta(door.id, door.art.nodo, door.closed);
        this.collision.agregarHoja(door.id, door.art.nodo, door.hingePos, door.art.reposo);
      }
    }
  }

  public clearTornMap(resetCollision = false): void {
    this.tornMapGroup.clear();
    this.tornMapBoxes.clear();
    this.tornMapStakes.length = 0;
    this.tornMapStash = null;
    for (const m of this.tornMapClonedMats) {
      m.dispose();
    }
    this.tornMapClonedMats.length = 0;
    if (resetCollision) {
      this.resetWorldCollisionForMatch();
    } else {
      this.tornMapCollidedIds.clear();
      this.tornMapStashCollided = false;
      this.tornMapLayoutKey = null;
    }
  }

  public syncTornMap(tornMap: PublicTornMapState | null, snap = false): void {
    if (!tornMap) {
      this.clearTornMap(true);
      return;
    }
    if (!this.tornMapTemplates) return;

    const layoutKey = tornMap.cajas
      .map((c) => `${c.zona}:${c.x.toFixed(2)}:${c.z.toFixed(2)}:${c.cierre.tipo}`)
      .join('|');

    if (this.tornMapLayoutKey !== layoutKey) {
      this.clearTornMap(false);
      this.tornMapLayoutKey = layoutKey;

      for (let i = 0; i < tornMap.cajas.length; i++) {
        const caja = tornMap.cajas[i];
        const boxId = `mapa_${caja.zona}`;
        if (!this.tornMapCollidedIds.has(boxId)) {
          this.collision.agregar(boxId, CAJA_INFO, {
            x: caja.x,
            y: caja.y,
            z: caja.z,
            yaw: caja.yaw,
          });
          this.tornMapCollidedIds.add(boxId);
        }

        const root = this.tornMapTemplates.caja.clone(true);
        root.position.set(caja.x, caja.y, caja.z);
        root.rotation.set(0, caja.yaw, 0);
        this.tornMapGroup.add(root);

        const tapa = findNodeByOriginalName(root, 'tapa') ?? null;
        const cierreSignos = findNodeByOriginalName(root, 'cierre_signos');
        const cierreMelodia = findNodeByOriginalName(root, 'cierre_melodia');
        const cierreLuces = findNodeByOriginalName(root, 'cierre_luces');

        if (cierreSignos) cierreSignos.visible = caja.cierre.tipo === 'signos';
        if (cierreMelodia) cierreMelodia.visible = caja.cierre.tipo === 'melodia';
        if (cierreLuces) cierreLuces.visible = caja.cierre.tipo === 'luces';

        const luzCajaMats: THREE.MeshStandardMaterial[] = [];
        const luzCajaNode = findNodeByOriginalName(root, 'luz_caja');
        if (luzCajaNode) {
          this.cloneMeshesMaterials(luzCajaNode, luzCajaMats);
          for (const mat of luzCajaMats) {
            mat.emissive.setHex(0xffc978);
            mat.emissiveIntensity = caja.abierta ? 0 : 0.85;
          }
        }

        const bulbMats: THREE.MeshStandardMaterial[][] = [[], [], [], [], []];
        if (cierreLuces) {
          for (let b = 0; b < 5; b++) {
            const bNode = findNodeByOriginalName(cierreLuces, `luz_${b + 1}`);
            if (bNode) {
              this.cloneMeshesMaterials(bNode, bulbMats[b]);
              const isOn = caja.cierre.tipo === 'luces' && Boolean(caja.cierre.luces[b]);
              for (const mat of bulbMats[b]) {
                mat.emissive.setHex(0xffd27a);
                mat.emissiveIntensity = isOn ? 2.2 : 0.04;
              }
            }
          }
        }

        // Rolled fragment tucked inside the box; rises and disappears on open
        const fragmentNode = this.tornMapTemplates.fragmento.clone(true);
        const fragmentMats: THREE.MeshStandardMaterial[] = [];
        this.cloneMeshesMaterials(fragmentNode, fragmentMats);
        for (const mat of fragmentMats) {
          mat.emissive.setHex(0xffe7b8);
          mat.emissiveIntensity = 0.08;
        }
        const fragmentBaseY = 0.22;
        fragmentNode.position.set(0, fragmentBaseY, 0);
        fragmentNode.visible = !caja.abierta || !snap;
        root.add(fragmentNode);

        if (tapa) {
          tapa.rotation.x = caja.abierta && snap ? -1.75 : 0;
        }

        const entry: TornMapBoxEntry = {
          zona: caja.zona,
          root,
          tapa,
          luzCajaMats,
          bulbMats,
          fragmentNode,
          fragmentMats,
          fragmentBaseY,
          abierta: caja.abierta,
          openProgress: caja.abierta && snap ? 1 : 0,
          fragmentAnimTime: caja.abierta && snap ? 2.5 : 0,
          fragmentAnimActive: caja.abierta && !snap,
          musicBoxTimer: 1.5 + i * 2.0,
          pos: new THREE.Vector3(caja.x, caja.y, caja.z),
          cierreTipo: caja.cierre.tipo,
          luces: caja.cierre.tipo === 'luces' ? [...caja.cierre.luces] : [],
        };
        if (caja.abierta && snap && fragmentNode) {
          fragmentNode.visible = false;
        }
        if (caja.zona === 'sur' && !caja.abierta) {
          // La primera caja se ve de lejos: el mapa es lo primero
          entry.brillo = crearBrillo(0x8fd2ff, 1.7);
          entry.brillo.position.set(caja.x, caja.y + 0.25, caja.z);
          this.tornMapGroup.add(entry.brillo);
        }
        this.tornMapBoxes.set(caja.zona, entry);

        // Stakes only for 'signos' lock
        if (caja.cierre.tipo === 'signos') {
          for (const est of caja.cierre.estacas) {
            const stRoot = this.tornMapTemplates.estaca.clone(true);
            stRoot.position.set(est.x, est.y, est.z);
            stRoot.rotation.set(0, est.yaw, 0);
            for (const signoName of SIGNOS_MAPA) {
              const sNode = findNodeByOriginalName(stRoot, `signo_${signoName}`);
              if (sNode) sNode.visible = signoName === est.signo;
            }
            for (let p = 1; p <= 3; p++) {
              const pNode = findNodeByOriginalName(stRoot, `puntos_${p}`);
              if (pNode) pNode.visible = p === est.orden;
            }
            this.tornMapGroup.add(stRoot);
            this.tornMapStakes.push(stRoot);
          }
        }
      }
    } else {
      // Update dynamic state on existing boxes
      for (const caja of tornMap.cajas) {
        const entry = this.tornMapBoxes.get(caja.zona);
        if (!entry) continue;

        if (caja.cierre.tipo === 'luces') {
          entry.luces = [...caja.cierre.luces];
          for (let b = 0; b < 5; b++) {
            const isOn = Boolean(caja.cierre.luces[b]);
            for (const mat of entry.bulbMats[b]) {
              mat.emissive.setHex(0xffd27a);
              mat.emissiveIntensity = isOn ? 2.2 : 0.04;
            }
          }
        }

        if (caja.abierta && !entry.abierta) {
          entry.abierta = true;
          entry.brillo?.removeFromParent();
          if (snap) {
            entry.openProgress = 1;
            entry.fragmentAnimTime = 2.5;
            entry.fragmentAnimActive = false;
            if (entry.tapa) entry.tapa.rotation.x = -1.75;
            if (entry.fragmentNode) entry.fragmentNode.visible = false;
          } else {
            entry.fragmentAnimTime = 0;
            entry.fragmentAnimActive = true;
            if (entry.fragmentNode) {
              entry.fragmentNode.visible = true;
              entry.fragmentNode.position.y = entry.fragmentBaseY;
              entry.fragmentNode.scale.setScalar(1);
            }
          }
          for (const mat of entry.luzCajaMats) {
            mat.emissiveIntensity = 0;
          }
        }
      }
    }

    // Secret stash: ONLY instantiated and added to collision once all 3 fragments are found
    if (tornMap.alijo) {
      if (!this.tornMapStashCollided) {
        this.collision.agregar('alijo_secreto', ALIJO_INFO, {
          x: tornMap.alijo.x,
          y: tornMap.alijo.y,
          z: tornMap.alijo.z,
          yaw: tornMap.alijo.yaw,
        });
        this.tornMapStashCollided = true;
      }
      if (!this.tornMapStash) {
        const sRoot = this.tornMapTemplates.alijo.clone(true);
        sRoot.position.set(tornMap.alijo.x, tornMap.alijo.y, tornMap.alijo.z);
        sRoot.rotation.set(0, tornMap.alijo.yaw, 0);
        this.tornMapGroup.add(sRoot);
        const tapa = findNodeByOriginalName(sRoot, 'tapa') ?? null;
        if (tapa && tornMap.alijo.abierto && snap) {
          tapa.rotation.x = -1.5;
        }
        this.tornMapStash = {
          root: sRoot,
          tapa,
          abierto: tornMap.alijo.abierto,
          openProgress: tornMap.alijo.abierto && snap ? 1 : 0,
          pilasRestantes: tornMap.alijo.pilasRestantes,
          pos: new THREE.Vector3(tornMap.alijo.x, tornMap.alijo.y, tornMap.alijo.z),
        };
      } else {
        this.tornMapStash.abierto = tornMap.alijo.abierto;
        this.tornMapStash.pilasRestantes = tornMap.alijo.pilasRestantes;
        if (tornMap.alijo.abierto && snap) {
          this.tornMapStash.openProgress = 1;
          if (this.tornMapStash.tapa) this.tornMapStash.tapa.rotation.x = -1.5;
        }
      }
    }
  }

  public updateTornMap(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    audio: RetroSynthAudio | null,
    reducedMotion: boolean,
  ): void {
    if (!this.tornMapBoxes.size && !this.tornMapStash) return;

    for (const entry of this.tornMapBoxes.values()) {
      if (!entry.abierta) {
        // Gentle breathing emissive on luz_caja while closed
        const breath = reducedMotion ? 0.85 : 0.62 + Math.sin(elapsed * 2.1 + entry.pos.x * 0.3) * 0.34;
        for (const mat of entry.luzCajaMats) {
          mat.emissiveIntensity = breath;
        }

        // Gentle music-box note every 6 s audible < 18 m
        if (audio) {
          entry.musicBoxTimer -= dt;
          if (entry.musicBoxTimer <= 0) {
            entry.musicBoxTimer = 6.0;
            const d = Math.hypot(entry.pos.x - playerPos.x, entry.pos.z - playerPos.z);
            if (d < 18) {
              audio.playMusicBoxNote({ x: entry.pos.x, y: entry.pos.y + 0.4, z: entry.pos.z });
            }
          }
        }
      } else {
        // Lid opens to -1.75 rad over 0.8 s
        if (entry.openProgress < 1) {
          entry.openProgress = Math.min(1, entry.openProgress + dt / 0.8);
          const eased = 1 - Math.pow(1 - entry.openProgress, 3);
          if (entry.tapa) entry.tapa.rotation.x = -1.75 * eased;
        }

        // Rolled fragment rises & vanishes with a soft paper flash
        if (entry.fragmentAnimActive && entry.fragmentNode) {
          entry.fragmentAnimTime += dt;
          const t = entry.fragmentAnimTime;
          if (t < 1.35) {
            const rise = Math.min(1, t / 0.85);
            const easedRise = 1 - Math.pow(1 - rise, 2);
            entry.fragmentNode.position.y = entry.fragmentBaseY + easedRise * 0.62;
            if (!reducedMotion) {
              entry.fragmentNode.rotation.y += dt * 1.9;
            }
            const flash = t > 0.72 ? Math.sin(((t - 0.72) / 0.63) * Math.PI) * 3.0 : 0.15;
            for (const mat of entry.fragmentMats) {
              mat.emissiveIntensity = Math.max(0.08, flash);
            }
            if (t > 1.0) {
              const shrink = Math.max(0.001, 1 - (t - 1.0) / 0.35);
              entry.fragmentNode.scale.setScalar(shrink);
            }
          } else {
            entry.fragmentNode.visible = false;
            entry.fragmentAnimActive = false;
          }
        }
      }
    }

    // Stash lid opens to -1.5 rad over 0.8 s
    if (this.tornMapStash && this.tornMapStash.abierto && this.tornMapStash.openProgress < 1) {
      this.tornMapStash.openProgress = Math.min(1, this.tornMapStash.openProgress + dt / 0.8);
      const eased = 1 - Math.pow(1 - this.tornMapStash.openProgress, 3);
      if (this.tornMapStash.tapa) {
        this.tornMapStash.tapa.rotation.x = -1.5 * eased;
      }
    }
  }

  public getTornMapBoxPos(zona: Zona): THREE.Vector3 | null {
    return this.tornMapBoxes.get(zona)?.pos ?? null;
  }

  public getTornMapStashPos(): THREE.Vector3 | null {
    return this.tornMapStash?.pos ?? null;
  }

  public getNearbyTornMapInteract(playerPos: THREE.Vector3): TornMapInteractTarget | null {
    let best: TornMapInteractTarget | null = null;
    for (const entry of this.tornMapBoxes.values()) {
      if (entry.abierta) continue;
      const d = Math.hypot(entry.pos.x - playerPos.x, entry.pos.z - playerPos.z);
      if (d < 2.2 && Math.abs(entry.pos.y - playerPos.y) <= 2.0) {
        if (!best || d < best.dist) {
          best = { kind: 'box', zona: entry.zona, dist: d, prompt: 'Abrir la caja del mapa' };
        }
      }
    }
    if (this.tornMapStash) {
      const d = Math.hypot(
        this.tornMapStash.pos.x - playerPos.x,
        this.tornMapStash.pos.z - playerPos.z,
      );
      if (d < 2.2 && Math.abs(this.tornMapStash.pos.y - playerPos.y) <= 2.0) {
        if (!this.tornMapStash.abierto) {
          if (!best || d < best.dist) {
            best = { kind: 'stash_open', dist: d, prompt: 'Abrir alijo' };
          }
        } else if (this.tornMapStash.pilasRestantes > 0) {
          if (!best || d < best.dist) {
            best = {
              kind: 'stash_battery',
              dist: d,
              prompt: `Recoger pila (${this.tornMapStash.pilasRestantes})`,
            };
          }
        }
      }
    }
    return best;
  }

  private createTerrainMaterial(assets: LoadedForestAssets): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.0,
    });

    mat.customProgramCacheKey = () => 'other-side-terrain-blend-v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uForestTex = { value: assets.groundForestTex };
      shader.uniforms.uDirtTex = { value: assets.groundDirtTex };
      shader.uniforms.uTileInv = { value: 1.0 / 3.5 };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          attribute float aPathWeight;
          varying vec3 vTerrainWorldPos;
          varying float vPathWeight;
          `,
        )
        .replace(
          '#include <worldpos_vertex>',
          /* glsl */ `
          #include <worldpos_vertex>
          vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vPathWeight = aPathWeight;
          `,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          uniform sampler2D uForestTex;
          uniform sampler2D uDirtTex;
          uniform float uTileInv;
          varying vec3 vTerrainWorldPos;
          varying float vPathWeight;
          `,
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          #include <map_fragment>
          vec2 tileUv = vTerrainWorldPos.xz * uTileInv;
          vec3 forestSample = texture2D(uForestTex, tileUv).rgb;
          vec3 dirtSample = texture2D(uDirtTex, tileUv).rgb;

          // Subtle micro break-up on transition edge + large-scale organic tonal variation
          float edgeRipple =
            sin(vTerrainWorldPos.x * 0.43 + vTerrainWorldPos.z * 0.37) * 0.07 +
            cos(vTerrainWorldPos.x * 0.89 - vTerrainWorldPos.z * 0.61) * 0.04;
          float pathMix = clamp(vPathWeight + edgeRipple * (1.0 - abs(vPathWeight * 2.0 - 1.0)), 0.0, 1.0);
          vec3 groundCol = mix(forestSample, dirtSample, pathMix);

          float macroVar =
            0.88 +
            0.09 * sin(vTerrainWorldPos.x * 0.075 + vTerrainWorldPos.z * 0.062) *
                   cos(vTerrainWorldPos.x * 0.048 - vTerrainWorldPos.z * 0.083) +
            0.05 * sin(vTerrainWorldPos.x * 0.19 - vTerrainWorldPos.z * 0.14);
          // Dampen tone subtly near water level (lake & stream banks)
          float bankWet = smoothstep(-0.25, 0.38, vTerrainWorldPos.y);
          float wetness = mix(0.66, 1.0, bankWet);

          diffuseColor.rgb *= groundCol * macroVar * wetness;
          `,
        );
    };

    this.ownMaterials.push(mat);
    return mat;
  }

  private buildTerrainChunks(assets: LoadedForestAssets): void {
    const terrainMat = this.createTerrainMaterial(assets);
    const terrainGroup = new THREE.Group();
    terrainGroup.name = 'other_side_terrain';

    const step = 1; // 1 m grid resolution

    for (let x0 = MAPA.x0; x0 < MAPA.x1; x0 += CHUNK_SIZE) {
      const x1 = Math.min(MAPA.x1, x0 + CHUNK_SIZE);
      const cols = Math.round((x1 - x0) / step);

      for (let z0 = MAPA.z0; z0 < MAPA.z1; z0 += CHUNK_SIZE) {
        const z1 = Math.min(MAPA.z1, z0 + CHUNK_SIZE);
        const rows = Math.round((z1 - z0) / step);

        const vertCols = cols + 1;
        const vertRows = rows + 1;
        const vertCount = vertCols * vertRows;

        const positions = new Float32Array(vertCount * 3);
        const pathWeights = new Float32Array(vertCount);
        const uvs = new Float32Array(vertCount * 2);

        for (let r = 0; r < vertRows; r++) {
          const wz = z0 + r * step;
          for (let c = 0; c < vertCols; c++) {
            const wx = x0 + c * step;
            const idx = r * vertCols + c;
            const wy = terreno(wx, wz);

            positions[idx * 3] = wx;
            positions[idx * 3 + 1] = wy;
            positions[idx * 3 + 2] = wz;

            uvs[idx * 2] = wx / 3.5;
            uvs[idx * 2 + 1] = wz / 3.5;

            // Smooth irregular path transition (1..1.5 m soft edge)
            const dPath = distanciaSendero(wx, wz);
            const irregular =
              Math.sin(wx * 0.31 + wz * 0.27) * 0.35 +
              Math.cos(wx * 0.67 - wz * 0.51) * 0.22;
            const inner = -0.3 + irregular;
            const outer = 1.0 + irregular;
            const t = THREE.MathUtils.clamp((dPath - inner) / Math.max(0.25, outer - inner), 0, 1);
            const smooth = t * t * (3 - 2 * t);
            pathWeights[idx] = 1 - smooth;
          }
        }

        const indices: number[] = [];
        for (let r = 0; r < rows; r++) {
          const cz = z0 + r * step + 0.5 * step;
          for (let c = 0; c < cols; c++) {
            const cx = x0 + c * step + 0.5 * step;

            // Skip terrain quads inside HUECO_PISCINA so the empty pool basin is completely open
            if (
              cx > HUECO_PISCINA.x0 &&
              cx < HUECO_PISCINA.x1 &&
              cz > HUECO_PISCINA.z0 &&
              cz < HUECO_PISCINA.z1
            ) {
              continue;
            }

            const a = r * vertCols + c;
            const b = a + 1;
            const d = a + vertCols;
            const e = d + 1;

            indices.push(a, d, b);
            indices.push(b, d, e);
          }
        }

        if (indices.length === 0) continue;

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        geo.setAttribute('aPathWeight', new THREE.BufferAttribute(pathWeights, 1));
        geo.setIndex(indices);
        geo.computeVertexNormals();
        geo.computeBoundingSphere();
        this.ownGeometries.push(geo);

        const mesh = new THREE.Mesh(geo, terrainMat);
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        mesh.userData.sharedGeometry = true; // Disposed explicitly via ownGeometries
        terrainGroup.add(mesh);

        this.terrainChunks.push({
          mesh,
          minX: x0,
          maxX: x1,
          minZ: z0,
          maxZ: z1,
        });
      }
    }

    this.group.add(terrainGroup);
  }

  private buildWater(): void {
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x071826,
      emissive: 0x030c15,
      emissiveIntensity: 0.35,
      roughness: 0.14,
      metalness: 0.38,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    this.waterMat = waterMat;
    this.ownMaterials.push(waterMat);

    // 1. Lake plane covering LAGO at LAGO.nivel
    const lakeGeo = new THREE.CircleGeometry(1, 36);
    lakeGeo.rotateX(-Math.PI / 2);
    lakeGeo.scale(LAGO.rx * 1.18, 1, LAGO.rz * 1.18);
    this.ownGeometries.push(lakeGeo);

    const lakeMesh = new THREE.Mesh(lakeGeo, waterMat);
    lakeMesh.position.set(LAGO.x, LAGO.nivel, LAGO.z);
    lakeMesh.receiveShadow = true;
    lakeMesh.userData.sharedGeometry = true;
    this.lakeMesh = lakeMesh;
    this.lakeCurrentY = LAGO.nivel;
    this.lakeTargetY = LAGO.nivel;
    this.group.add(lakeMesh);

    // 2. Stream ribbon following arroyoZ(x) from ARROYO.x0 to ARROYO.x1 at ARROYO.nivel
    const streamStep = 2.0;
    const xStart = ARROYO.x0 - 3;
    const xEnd = ARROYO.x1 + 2;
    const halfW = ARROYO.ancho * 0.5 + 1.45;
    const count = Math.ceil((xEnd - xStart) / streamStep) + 1;

    const positions = new Float32Array(count * 2 * 3);
    const uvs = new Float32Array(count * 2 * 2);
    const indices: number[] = [];

    for (let i = 0; i < count; i++) {
      const wx = Math.min(xEnd, xStart + i * streamStep);
      const cz = arroyoZ(wx);
      // Approximate normal perpendicular to stream tangent for clean width
      const dzdx = (arroyoZ(wx + 0.5) - arroyoZ(wx - 0.5));
      const invLen = 1 / Math.hypot(1, dzdx);
      const nx = -dzdx * invLen;
      const nz = invLen;

      const vLeft = i * 2;
      const vRight = vLeft + 1;

      positions[vLeft * 3] = wx - nx * halfW;
      positions[vLeft * 3 + 1] = ARROYO.nivel;
      positions[vLeft * 3 + 2] = cz - nz * halfW;

      positions[vRight * 3] = wx + nx * halfW;
      positions[vRight * 3 + 1] = ARROYO.nivel;
      positions[vRight * 3 + 2] = cz + nz * halfW;

      uvs[vLeft * 2] = i * 0.25;
      uvs[vLeft * 2 + 1] = 0;
      uvs[vRight * 2] = i * 0.25;
      uvs[vRight * 2 + 1] = 1;

      if (i < count - 1) {
        const a = vLeft;
        const b = vRight;
        const c = vLeft + 2;
        const d = vRight + 2;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    const streamGeo = new THREE.BufferGeometry();
    streamGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    streamGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    streamGeo.setIndex(indices);
    streamGeo.computeVertexNormals();
    this.ownGeometries.push(streamGeo);

    const streamMesh = new THREE.Mesh(streamGeo, waterMat);
    streamMesh.receiveShadow = true;
    streamMesh.userData.sharedGeometry = true;
    this.group.add(streamMesh);
  }

  /**
   * Procedural night sky dome behind the forest silhouettes: dark-blue gradient, soft crisp stars,
   * pale moon disc with subtle atmospheric halo, and faint wispy clouds. Adds zero scene lighting.
   */
  private buildNightSkyDome(): void {
    const geo = new THREE.SphereGeometry(120, 32, 20);
    this.ownGeometries.push(geo);

    const uniforms = {
      uTime: { value: 0 },
    };
    this.nightSkyUniforms = uniforms;

    const mat = new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float amp = 0.5;
          for (int i = 0; i < 4; i++) {
            v += amp * valueNoise(p);
            p = p * 2.03 + vec2(17.1, 9.4);
            amp *= 0.5;
          }
          return v;
        }

        float starLayer(vec2 uv, float scale, float threshold) {
          vec2 gv = fract(uv * scale) - 0.5;
          vec2 id = floor(uv * scale);
          float rnd = hash21(id);
          if (rnd < threshold) return 0.0;
          vec2 jitter = vec2(hash21(id + 13.7) - 0.5, hash21(id + 29.3) - 0.5) * 0.58;
          float d = length(gv - jitter);
          float size = mix(0.025, 0.065, fract(rnd * 37.3));
          float star = smoothstep(size, 0.0, d);
          float twinkle = 0.78 + 0.22 * sin(uTime * (0.9 + fract(rnd * 19.1) * 1.4) + rnd * 62.8);
          return star * twinkle * smoothstep(threshold, 1.0, rnd);
        }

        void main() {
          vec3 dir = normalize(vDir);
          float elev = clamp(dir.y, 0.0, 1.0);

          // Deep night blue zenith-to-horizon gradient (subtle so forest stays dark & atmospheric)
          vec3 horizonCol = vec3(0.032, 0.058, 0.11);
          vec3 midCol     = vec3(0.015, 0.032, 0.072);
          vec3 zenithCol  = vec3(0.006, 0.014, 0.036);
          vec3 col = mix(horizonCol, midCol, smoothstep(0.0, 0.34, elev));
          col = mix(col, zenithCol, smoothstep(0.28, 0.85, elev));

          // Stars projected onto upper hemisphere (faded near horizon haze)
          float skyMask = smoothstep(0.04, 0.24, elev);
          vec2 sphereUv = vec2(atan(dir.z, dir.x) / 6.2831853 + 0.5, acos(clamp(dir.y, -1.0, 1.0)) / 3.1415926);
          float stars =
            starLayer(sphereUv, 95.0, 0.925) * 0.9 +
            starLayer(sphereUv + vec2(0.37, 0.19), 175.0, 0.945) * 0.55;

          // Subtle night moon high over the forest (-Z / +X quadrant)
          vec3 moonDir = normalize(vec3(0.32, 0.52, -0.79));
          float moonDot = max(0.0, dot(dir, moonDir));
          float moonAngle = acos(clamp(moonDot, -1.0, 1.0));
          float moonDisc = smoothstep(0.036, 0.029, moonAngle);
          // Subtle lunar maria shading on the disc
          float maria = fbm(vec2(dot(dir, vec3(0.9, 0.1, 0.3)), dot(dir, vec3(-0.2, 0.85, 0.4))) * 34.0);
          vec3 moonColor = mix(vec3(0.68, 0.74, 0.84), vec3(0.86, 0.90, 0.96), maria);
          float moonHalo = exp(-moonAngle * 7.5) * 0.18 + exp(-moonAngle * 2.6) * 0.055;

          // Faint drifting dark-blue night clouds
          vec2 cloudUv = dir.xz / (elev + 0.24) * 1.45 + vec2(uTime * 0.0045, uTime * 0.0022);
          float c1 = fbm(cloudUv);
          float c2 = fbm(cloudUv * 2.1 - vec2(uTime * 0.0025, 0.0));
          float cloudDensity = smoothstep(0.50, 0.82, c1 * 0.72 + c2 * 0.28) * smoothstep(0.03, 0.26, elev) * (1.0 - smoothstep(0.75, 0.98, elev) * 0.35);
          vec3 cloudCol = vec3(0.055, 0.088, 0.145) + vec3(0.07, 0.09, 0.12) * moonHalo * 2.4;

          // Stars fade slightly behind thicker cloud wisps
          col += vec3(0.78, 0.86, 0.98) * stars * skyMask * (1.0 - cloudDensity * 0.72);
          col += vec3(0.45, 0.56, 0.74) * moonHalo;
          col = mix(col, moonColor, moonDisc * (1.0 - cloudDensity * 0.35));
          col = mix(col, cloudCol, cloudDensity * 0.42);

          // Blend smoothly into dark fog below horizon
          col = mix(vec3(0.016, 0.026, 0.044), col, smoothstep(-0.08, 0.06, dir.y));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.ownMaterials.push(mat);

    const dome = new THREE.Mesh(geo, mat);
    dome.name = 'other_side_night_sky';
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    dome.userData.sharedGeometry = true;
    this.nightSkyDome = dome;
    this.group.add(dome);
  }

  private buildPlacedObjects(assets: LoadedForestAssets): void {
    const propsGroup = new THREE.Group();
    propsGroup.name = 'other_side_places';
    const boostedEmissiveMats = new Set<THREE.Material>();

    for (const obj of OBJETOS) {
      // Cliffs & brambles are instanced in 32 m blocks for low draw calls
      if (INSTANCED_OBJECT_PROPS.has(obj.prop)) continue;

      const template =
        assets.propTemplates.get(obj.prop) ?? assets.naturalTemplates.get(obj.prop);
      if (!template) continue;

      // Clone hierarchy ONLY (materials & geometries stay shared, except piscina_umbral darkened 35%)
      const instance = template.clone(true);
      instance.position.set(obj.x, obj.y, obj.z);
      instance.rotation.set(0, obj.yaw, 0);
      instance.name = obj.id;

      const castSh =
        this.shadowsAllowed &&
        obj.id !== 'piscina' &&
        obj.prop !== 'hongos' &&
        obj.prop !== 'capullo';
      const isPoolRim = obj.prop === 'piscina_umbral';

      instance.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = castSh;
          child.receiveShadow = true;
          child.userData.sharedGeometry = true;

          // Part C.3: darken pool rim/concrete by 35% so it doesn't look stark white at night
          if (isPoolRim && child.material) {
            if (Array.isArray(child.material)) {
              child.material = child.material.map((m) => {
                const cloned = m.clone();
                if ('color' in cloned && cloned.color instanceof THREE.Color) {
                  cloned.color.multiplyScalar(0.65);
                }
                this.ownMaterials.push(cloned);
                return cloned;
              });
            } else {
              const cloned = child.material.clone();
              if ('color' in cloned && cloned.color instanceof THREE.Color) {
                cloned.color.multiplyScalar(0.65);
              }
              this.ownMaterials.push(cloned);
              child.material = cloned;
            }
          }
        }
      });

      propsGroup.add(instance);
      instance.updateMatrixWorld(true);

      const info = PROP_INFO[obj.prop];

      // 1. Root barriers (barrera & barrera_relojes) + dam gate (compuerta) + puzzle controllers
      if (obj.id === 'barrera') {
        const barreraNode = findNodeByOriginalName(instance, 'barrera');
        if (barreraNode) {
          this.mainBarrierNode = barreraNode;
          this.mainBarrierBaseY = barreraNode.position.y;
        }
      } else if (obj.id === 'barrera_relojes') {
        const barreraNode = findNodeByOriginalName(instance, 'barrera');
        if (barreraNode) {
          this.clockBarrierNode = barreraNode;
          this.clockBarrierBaseY = barreraNode.position.y;
        }
      } else if (obj.id === 'compuerta') {
        const hojaNode = findNodeByOriginalName(instance, 'hoja');
        if (hojaNode) {
          this.compuertaHojaNode = hojaNode;
          this.compuertaHojaBaseY = hojaNode.position.y;
        }
      } else if (obj.id === 'torre_radio') {
        this.radioPalancaNode = findNodeByOriginalName(instance, 'palanca');
        this.radioPalancaArt = info?.articulaciones?.find((a) => a.nodo === 'palanca') ?? null;
        this.radioPuestaNodes = {
          plato: findNodeByOriginalName(instance, 'puesta_plato'),
          varilla: findNodeByOriginalName(instance, 'puesta_varilla'),
          bobina: findNodeByOriginalName(instance, 'puesta_bobina'),
        };
      } else if (obj.id === 'valvula_1' || obj.id === 'valvula_2' || obj.id === 'valvula_3') {
        this.valveEntries.set(obj.id, {
          id: obj.id,
          instance,
          ruedaNode: findNodeByOriginalName(instance, 'rueda'),
          ruedaArt: info?.articulaciones?.find((a) => a.nodo === 'rueda') ?? null,
          signos: {
            pez: findNodeByOriginalName(instance, 'signo_pez'),
            luna: findNodeByOriginalName(instance, 'signo_luna'),
            hoja: findNodeByOriginalName(instance, 'signo_hoja'),
          },
          currentAngle: 0,
          targetAngle: 0,
          recoilVelocity: 0,
        });
      } else if (obj.id === 'reloj_claro' || obj.id === 'reloj_guardabosques' || obj.id === 'reloj_cabana') {
        this.clockEntries.set(obj.id, {
          id: obj.id,
          instance,
          horario: findNodeByOriginalName(instance, 'horario'),
          minutero: findNodeByOriginalName(instance, 'minutero'),
          pendulo: findNodeByOriginalName(instance, 'pendulo'),
          currentHorario: 0,
          targetHorario: 0,
          currentMinutero: 0,
          targetMinutero: 0,
        });
      } else if (obj.id === 'cristal_1' || obj.id === 'cristal_2' || obj.id === 'cristal_3') {
        const idx = obj.id === 'cristal_1' ? 0 : obj.id === 'cristal_2' ? 1 : 2;
        this.crystalEntries.push({
          index: idx,
          id: obj.id,
          instance,
          node: findNodeByOriginalName(instance, 'cristal'),
          currentY: 0,
          targetY: 0,
        });
      } else if (obj.id === 'receptor') {
        for (let pIdx = 1; pIdx <= 6; pIdx++) {
          const petalo = findNodeByOriginalName(instance, `petalo_${pIdx}`);
          if (petalo) {
            this.minePetals.push({ node: petalo, baseY: petalo.position.y });
          }
        }
      } else if (obj.id === 'corazon_lago' || obj.id === 'corazon_cabana' || obj.id === 'corazon_mina') {
        const heartMats: THREE.MeshStandardMaterial[] = [];
        instance.traverse((c) => {
          if (!(c instanceof THREE.Mesh) || !c.material) return;
          if (Array.isArray(c.material)) {
            c.material = c.material.map((m) => {
              const cloned = m.clone();
              this.ownMaterials.push(cloned);
              if (cloned instanceof THREE.MeshStandardMaterial) heartMats.push(cloned);
              return cloned;
            });
          } else {
            const cloned = c.material.clone();
            this.ownMaterials.push(cloned);
            if (cloned instanceof THREE.MeshStandardMaterial) heartMats.push(cloned);
            c.material = cloned;
          }
        });
        this.heartEntries.set(obj.id, {
          id: obj.id,
          instance,
          center: new THREE.Vector3(obj.x, obj.y + 0.95, obj.z),
          lampAnchor: null,
          emissiveMaterials: heartMats,
          basePos: new THREE.Vector3(obj.x, obj.y, obj.z),
          burned: false,
          burnProgress: 0,
        });
      }

      // 2. Doors with bloqueo (house/cabin/guardabosques doors) AND furniture doors (puerta_ropero, puerta_armario, puerta_gabinete)
      if (info?.articulaciones) {
        for (const art of info.articulaciones) {
          const isFurniture =
            art.nodo === 'puerta_ropero' ||
            art.nodo === 'puerta_armario' ||
            art.nodo === 'puerta_gabinete';
          if (!art.bloqueo && !isFurniture) continue;
          const doorNode = findNodeByOriginalName(instance, art.nodo);
          if (!doorNode) continue;

          // Measure closed visual bounding box at 0 deg so closedCenter & worldBox are exact
          moverArticulacion(doorNode, art, 0);
          instance.updateMatrixWorld(true);
          const hingePos = doorNode.getWorldPosition(new THREE.Vector3());
          const closedNodeBox = new THREE.Box3().setFromObject(doorNode);
          const closedCenter = closedNodeBox.isEmpty()
            ? hingePos.clone()
            : closedNodeBox.getCenter(new THREE.Vector3());

          // Restore initial visual state to OPEN (rest pose art.reposo)
          moverArticulacion(doorNode, art, art.reposo);
          instance.updateMatrixWorld(true);

          const worldBox = art.bloqueo ? localBoxToWorldBox(obj, art.bloqueo) : closedNodeBox.clone();
          const worldCenter = art.bloqueo
            ? worldBox.getCenter(new THREE.Vector3())
            : closedCenter.clone();

          this.doors.push({
            id: obj.id,
            prop: obj.prop,
            art,
            node: doorNode,
            worldCenter,
            closedCenter,
            hingePos,
            worldBox,
            isFurniture,
            closed: false,
            currentValue: art.reposo,
            targetValue: art.reposo,
          });
        }
      }

      // 3. Watchtower ladder points
      if (obj.id === 'torre' && info?.puntos?.escalera_abajo && info?.puntos?.escalera_arriba) {
        this.ladder = {
          id: obj.id,
          bottomPos: localPointToWorld(obj, info.puntos.escalera_abajo),
          topPos: localPointToWorld(obj, info.puntos.escalera_arriba),
        };
      }

      // 3b. Hiding spots from PROP_INFO[obj.prop].puntos via puntoDe(obj.id, key)
      if (info?.puntos) {
        for (const pointName of Object.keys(info.puntos)) {
          let kind: HidingSpotKind | null = null;
          let postura: Postura = 'de_pie';
          let actionLabel = 'Esconderse';
          if (pointName.startsWith('acostado_')) {
            kind = 'acostado';
            postura = 'acostado';
            actionLabel = 'Meterse debajo';
          } else if (pointName.startsWith('agachado_')) {
            kind = 'agachado';
            postura = 'agachado';
            actionLabel = 'Esconderse debajo';
          } else if (pointName.startsWith('escondite_')) {
            kind = 'escondite';
            postura = 'de_pie';
            actionLabel = 'Esconderse';
          }
          if (!kind) continue;

          const worldCoords = puntoDe(obj.id, pointName);
          if (!worldCoords) continue;
          const worldPos = new THREE.Vector3(worldCoords.x, worldCoords.y, worldCoords.z);

          // Associate any furniture door within < 1 m of an escondite_N spot
          let wardrobeDoor: DoorController | null = null;
          if (kind === 'escondite') {
            let bestDoorDist = 1.0;
            for (const door of this.doors) {
              if (!door.isFurniture || door.id !== obj.id) continue;
              const dHinge = Math.hypot(
                door.hingePos.x - worldPos.x,
                door.hingePos.z - worldPos.z,
              );
              const dCenter = Math.hypot(
                door.closedCenter.x - worldPos.x,
                door.closedCenter.z - worldPos.z,
              );
              const dVert = Math.abs(door.hingePos.y - worldPos.y);
              const d = Math.min(dHinge, dCenter);
              if (d < bestDoorDist && dVert < 1.5) {
                bestDoorDist = d;
                wardrobeDoor = door;
              }
            }
          }

          // Compute natural outward look yaw (for wardrobes: straight out through the door;
          // for beds/tables/hollows: clearest open direction via collision check)
          let outwardYaw = obj.yaw;
          if (wardrobeDoor) {
            const dx = wardrobeDoor.closedCenter.x - worldPos.x;
            const dz = wardrobeDoor.closedCenter.z - worldPos.z;
            if (dx * dx + dz * dz > 0.001) {
              outwardYaw = Math.atan2(dx, dz);
            }
          } else {
            let bestScore = -1;
            for (let k = 0; k < 12; k++) {
              const ang = obj.yaw + (k / 12) * Math.PI * 2;
              const sx = Math.sin(ang);
              const sz = Math.cos(ang);
              const tx = worldPos.x + sx * 1.15;
              const tz = worldPos.z + sz * 1.15;
              const ty = this.collision.pisoEn(tx, tz, worldPos.y + 0.25);
              if (Math.abs(ty - worldPos.y) > 0.65) continue;
              let score = 0;
              if (this.collision.cabe(tx, tz, ty, 0.36, 1.4)) score += 3;
              else if (this.collision.cabe(tx, tz, ty, 0.36, 0.8)) score += 1.5;
              // Check slightly further out too
              const fx = worldPos.x + sx * 1.8;
              const fz = worldPos.z + sz * 1.8;
              const fy = this.collision.pisoEn(fx, fz, worldPos.y + 0.25);
              if (Math.abs(fy - worldPos.y) <= 0.65 && this.collision.cabe(fx, fz, fy, 0.36, 1.4)) {
                score += 2;
              }
              if (score > bestScore) {
                bestScore = score;
                outwardYaw = ang;
              }
            }
          }

          this.hidingSpots.push({
            id: `${obj.id}:${pointName}`,
            objectId: obj.id,
            pointName,
            kind,
            postura,
            actionLabel,
            worldPos,
            outwardYaw,
            wardrobeDoor,
          });
        }
      }

      // 4. Indoor camera pull-in zones (house, cabin, radio shack, cave, mine, ranger post, sawmill)
      if (INTERIOR_PROPS.has(obj.prop)) {
        const b = new THREE.Box3().setFromObject(instance);
        b.expandByScalar(-0.2);
        this.indoorZones.push(b);
        if (obj.id === 'casa') {
          this.houseBounds = b.clone();
        }
      }

      // 4b. Distance culling for large landmarks (mine strictly < 70 m; cabin/cave/ranger/sawmill follow draw distance)
      if (DISTANCE_CULLED_LANDMARKS.has(obj.prop)) {
        this.distanceCulledLandmarks.push({
          node: instance,
          x: obj.x,
          z: obj.z,
          isMine: obj.prop === 'mina',
        });
      }

      // 4c. Sawmill ambient spinning saw blade
      if (obj.prop === 'aserradero') {
        const discoNode = findNodeByOriginalName(instance, 'disco');
        if (discoNode) this.ambientSpinNodes.push(discoNode);
      }

      // 5. Roof / 2nd-floor dynamic occluders (only hidden when actually blocking 3P view)
      if (INTERIOR_PROPS.has(obj.prop)) {
        for (const kind of ['techo', 'segundo_piso'] as const) {
          const nodes = findAllNodesByOriginalName(instance, kind);
          for (const node of nodes) {
            const meshes: THREE.Mesh[] = [];
            node.traverse((c) => {
              if (c instanceof THREE.Mesh) meshes.push(c);
            });
            if (meshes.length === 0) continue;
            const worldBox = new THREE.Box3().setFromObject(node);
            this.occluders.push({
              node,
              meshes,
              worldBox,
              ownerId: obj.id,
              kind,
            });
          }
        }
      }

      // 6. Lamps listed in PROP_INFO[prop].luces (emissive glow + anchors for 4 pooled PointLights)
      if (info?.luces && info.luces.length > 0) {
        for (const luzName of info.luces) {
          const isToggleableLamp =
            obj.id === 'torre_radio' ||
            obj.id === 'lampara_mina' ||
            (obj.id === 'casa' && luzName === 'luz_tele');
          const lampNodes = findAllNodesByOriginalName(instance, luzName);
          const style = getLampStyle(luzName);
          for (const lampNode of lampNodes) {
            lampNode.traverse((c) => {
              if (!(c instanceof THREE.Mesh)) return;
              if (isToggleableLamp && c.material) {
                const cloneLampMat = (m: THREE.Material): THREE.Material => {
                  const cloned = m.clone();
                  this.ownMaterials.push(cloned);
                  if (cloned instanceof THREE.MeshStandardMaterial) {
                    if (cloned.emissive.getHex() === 0x000000) cloned.emissive.setHex(style.color);
                    cloned.emissiveIntensity = style.emissiveIntensity;
                    if (obj.id === 'torre_radio') this.radioLightMats.push(cloned);
                    if (obj.id === 'lampara_mina') this.mineLampMats.push(cloned);
                    if (obj.id === 'casa' && luzName === 'luz_tele') this.houseTvMats.push(cloned);
                  }
                  return cloned;
                };
                c.material = Array.isArray(c.material)
                  ? c.material.map(cloneLampMat)
                  : cloneLampMat(c.material);
                return;
              }
              const mats = Array.isArray(c.material) ? c.material : c.material ? [c.material] : [];
              for (const m of mats) {
                if (m instanceof THREE.MeshStandardMaterial && !boostedEmissiveMats.has(m)) {
                  boostedEmissiveMats.add(m);
                  if (m.emissive.getHex() === 0x000000) {
                    m.emissive.setHex(style.color);
                  }
                  m.emissiveIntensity = style.emissiveIntensity;
                }
              }
            });

            const box = new THREE.Box3().setFromObject(lampNode);
            const pos = box.isEmpty()
              ? lampNode.getWorldPosition(new THREE.Vector3())
              : box.getCenter(new THREE.Vector3());

            const anchor: LampAnchor = {
              position: pos,
              color: style.color,
              intensity: style.intensity,
              distance: style.distance,
              flickerKind: style.flickerKind,
              phase: pos.x * 0.73 + pos.z * 0.41,
              enabled: true,
              ownerId: obj.id,
              luzName,
            };
            this.lampAnchors.push(anchor);
            if (obj.id === 'torre_radio') this.radioLightAnchors.push(anchor);
            if (obj.id === 'lampara_mina') this.mineLampAnchors.push(anchor);
            if (obj.id === 'casa' && luzName === 'luz_tele') this.houseTvAnchors.push(anchor);
            if (obj.id === 'ruina_portal') this.portalRuneAnchors.push(anchor);
            if (obj.id === 'corazon_lago' || obj.id === 'corazon_cabana' || obj.id === 'corazon_mina') {
              const he = this.heartEntries.get(obj.id);
              if (he) he.lampAnchor = anchor;
            }
          }
        }
      }
    }

    this.group.add(propsGroup);
  }

  private buildPuzzlePickupsAndFx(assets: LoadedForestAssets): void {
    const createPickupVisual = (prop: PropName, scale = 1.15): THREE.Object3D | null => {
      const tpl = assets.propTemplates.get(prop);
      if (!tpl) return null;
      const clone = tpl.clone(true);
      clone.scale.setScalar(scale);
      clone.visible = false;
      clone.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.castShadow = false;
          c.receiveShadow = true;
          c.userData.sharedGeometry = true;
        }
      });
      clone.add(crearBrillo(prop.startsWith('pieza_') ? 0xffb347 : 0xffe9a8, 1 / scale));
      this.group.add(clone);
      return clone;
    };

    this.keyPickupNode = createPickupVisual('llave', 1.35);
    if (this.keyPickupNode) {
      this.keyPickupNode.position.set(LLAVE.x, LLAVE.y + 0.08, LLAVE.z);
      this.pickupBaseY.set(this.keyPickupNode, LLAVE.y + 0.08);
    }

    this.walkiePickupNode = createPickupVisual('walkie', 1.25);
    if (this.walkiePickupNode) {
      this.walkiePickupNode.position.set(WALKIE.x, WALKIE.y + 0.12, WALKIE.z);
      this.pickupBaseY.set(this.walkiePickupNode, WALKIE.y + 0.12);
    }

    const piecePropMap: Record<PieceId, PropName> = {
      plato: 'pieza_plato',
      varilla: 'pieza_varilla',
      bobina: 'pieza_bobina',
    };
    (['plato', 'varilla', 'bobina'] as const).forEach((pid) => {
      this.piecePickupNodes[pid] = createPickupVisual(piecePropMap[pid], 1.15);
    });

    // Pre-allocate 6 reusable mine laser beam segments (core + soft outer halo)
    const beamUnitGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    beamUnitGeo.rotateX(Math.PI / 2);
    this.ownGeometries.push(beamUnitGeo);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xe0f7ff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ownMaterials.push(coreMat, haloMat);

    this.mineBeamGroup.name = 'mine_light_beams';
    for (let i = 0; i < 6; i++) {
      const core = new THREE.Mesh(beamUnitGeo, coreMat);
      const halo = new THREE.Mesh(beamUnitGeo, haloMat);
      core.visible = false;
      halo.visible = false;
      core.renderOrder = 5;
      halo.renderOrder = 4;
      core.userData.sharedGeometry = true;
      halo.userData.sharedGeometry = true;
      this.mineBeamGroup.add(core);
      this.mineBeamGroup.add(halo);
      this.mineBeamSlots.push({ core, halo });
    }
    this.group.add(this.mineBeamGroup);

    // Subtle activated portal vertical energy veil at PORTAL (only visible when main barrier lowers)
    const portalGeo = new THREE.CylinderGeometry(1.45, 1.45, 3.6, 20, 1, true);
    this.ownGeometries.push(portalGeo);
    const portalMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ownMaterials.push(portalMat);
    const portalMesh = new THREE.Mesh(portalGeo, portalMat);
    portalMesh.position.set(PORTAL.x, PORTAL.y + 1.8, PORTAL.z);
    portalMesh.visible = false;
    portalMesh.renderOrder = 4;
    portalMesh.userData.sharedGeometry = true;
    this.portalBeaconMesh = portalMesh;
    this.group.add(portalMesh);

    // Pre-allocated sap & ember burst particle pool (zero allocation during burn)
    const particleGeo = new THREE.IcosahedronGeometry(0.08, 0);
    this.ownGeometries.push(particleGeo);
    const emberMat = new THREE.MeshBasicMaterial({
      color: 0xff7b29,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sapMat = new THREE.MeshBasicMaterial({
      color: 0x5c1126,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.ownMaterials.push(emberMat, sapMat);

    for (let i = 0; i < 42; i++) {
      const isEmber = i % 3 !== 0;
      const mesh = new THREE.Mesh(particleGeo, isEmber ? emberMat : sapMat);
      mesh.visible = false;
      mesh.userData.sharedGeometry = true;
      this.group.add(mesh);
      this.sapEmberPool.push({
        mesh,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        baseScale: isEmber ? 0.75 : 1.15,
        isEmber,
      });
    }
  }

  public getPieceTemplate(pieceId: PieceId): THREE.Group | null {
    if (!this.assets) return null;
    const propMap: Record<PieceId, PropName> = {
      plato: 'pieza_plato',
      varilla: 'pieza_varilla',
      bobina: 'pieza_bobina',
    };
    return this.assets.propTemplates.get(propMap[pieceId]) ?? null;
  }

  public getObjectWorldPos(id: string): THREE.Vector3 | null {
    return this.objectPosMap.get(id) ?? null;
  }

  public isPointInHouse(pos: THREE.Vector3): boolean {
    if (!this.houseBounds) return false;
    return this.houseBounds.containsPoint(pos);
  }

  public getHouseFrontDoorPos(): THREE.Vector3 | null {
    const front = this.findDoor('casa', 'puerta_frente');
    if (front) return front.worldCenter;
    return this.objectPosMap.get('casa') ?? null;
  }

  public triggerHouseBlackout(durationSec = 60): void {
    this.houseBlackoutRemaining = Math.max(this.houseBlackoutRemaining, durationSec);
    this.houseBlackoutElapsed = 0;
  }

  public clearHouseBlackout(): void {
    this.houseBlackoutRemaining = 0;
    this.houseBlackoutElapsed = 0;
    this.setToggleableLight(
      this.houseTvMats,
      this.houseTvAnchors,
      true,
      getLampStyle('luz_tele').emissiveIntensity,
    );
  }

  public isNearPhonePost(pos: THREE.Vector3, maxHoriz = 3.0): boolean {
    for (let i = 0; i < this.phonePosts.length; i++) {
      const pp = this.phonePosts[i].pos;
      if (Math.hypot(pos.x - pp.x, pos.z - pp.z) < maxHoriz && Math.abs(pos.y - pp.y) <= 2.2) {
        return true;
      }
    }
    return false;
  }

  public spawnHeartBurnBurst(heartId: HeartId): void {
    const entry = this.heartEntries.get(heartId);
    if (!entry) return;
    for (let i = 0; i < 26; i++) {
      const p = this.sapEmberPool[this.sapEmberCursor];
      this.sapEmberCursor = (this.sapEmberCursor + 1) % this.sapEmberPool.length;
      const angle = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 2.8;
      p.mesh.position.set(
        entry.center.x + (Math.random() - 0.5) * 0.6,
        entry.center.y + (Math.random() - 0.5) * 0.6,
        entry.center.z + (Math.random() - 0.5) * 0.6,
      );
      p.vel.set(
        Math.cos(angle) * spd,
        p.isEmber ? 1.8 + Math.random() * 2.6 : 1.0 + Math.random() * 1.8,
        Math.sin(angle) * spd,
      );
      p.maxLife = p.isEmber ? 0.75 + Math.random() * 0.55 : 0.65 + Math.random() * 0.45;
      p.life = p.maxLife;
      p.mesh.scale.setScalar(p.baseScale);
      p.mesh.visible = true;
    }
  }

  /**
   * Restores solo exploration test mode: back door open, main barrier down, lake full,
   * multiplayer pickups hidden.
   */
  public setExplorationMode(): void {
    this.multiplayerPuzzleMode = false;
    this.lago.bajo = false;
    this.lakeCurrentY = LAGO.nivel;
    this.lakeTargetY = LAGO.nivel;
    if (this.lakeMesh) this.lakeMesh.position.y = LAGO.nivel;

    this.collision.cerrarPuerta('casa', 'puerta_atras', false);
    this.collision.activar('barrera', false);
    this.collision.activar('barrera_relojes', false);
    this.collision.activar('corazon_mina', false);
    this.collision.activar('corazon_lago', true);
    this.collision.activar('corazon_cabana', true);

    this.mainBarrierOffset = -2.8;
    this.mainBarrierTargetOffset = -2.8;
    if (this.mainBarrierNode) this.mainBarrierNode.position.y = this.mainBarrierBaseY - 2.8;

    this.clockBarrierOffset = -2.8;
    this.clockBarrierTargetOffset = -2.8;
    if (this.clockBarrierNode) this.clockBarrierNode.position.y = this.clockBarrierBaseY - 2.8;

    this.compuertaOffset = 0;
    this.compuertaTargetOffset = 0;
    if (this.compuertaHojaNode) this.compuertaHojaNode.position.y = this.compuertaHojaBaseY;

    this.portalActive = false;
    if (this.portalBeaconMesh) this.portalBeaconMesh.visible = false;

    if (this.keyPickupNode) this.keyPickupNode.visible = false;
    if (this.walkiePickupNode) this.walkiePickupNode.visible = false;
    (['plato', 'varilla', 'bobina'] as const).forEach((pid) => {
      if (this.piecePickupNodes[pid]) this.piecePickupNodes[pid]!.visible = false;
      if (this.radioPuestaNodes[pid]) this.radioPuestaNodes[pid]!.visible = true;
    });
    this.setMineLightBeams([]);
    this.setToggleableLight(
      this.radioLightMats,
      this.radioLightAnchors,
      true,
      getLampStyle('luz_torre').emissiveIntensity,
    );
    this.setToggleableLight(this.mineLampMats, this.mineLampAnchors, true, 2.8);
    this.clearHouseBlackout();
    this.clearTornMap(false);

    for (const he of this.heartEntries.values()) {
      he.burned = false;
      he.burnProgress = 0;
      he.instance.visible = he.id !== 'corazon_mina';
      if (he.lampAnchor) he.lampAnchor.enabled = he.id !== 'corazon_mina';
    }
  }

  private setToggleableLight(
    mats: THREE.MeshStandardMaterial[],
    anchors: LampAnchor[],
    on: boolean,
    onEmissive: number,
  ): void {
    for (let i = 0; i < mats.length; i++) {
      mats[i].emissiveIntensity = on ? onEmissive : 0.0;
    }
    for (let i = 0; i < anchors.length; i++) {
      anchors[i].enabled = on;
    }
  }

  private setMineLightBeams(tramos: TramoLuz[]): void {
    const up = new THREE.Vector3();
    const start = new THREE.Vector3();
    const end = new THREE.Vector3();
    const mid = new THREE.Vector3();

    for (let i = 0; i < this.mineBeamSlots.length; i++) {
      const slot = this.mineBeamSlots[i];
      const seg = tramos[i];
      if (!seg) {
        slot.core.visible = false;
        slot.halo.visible = false;
        continue;
      }
      start.set(seg.x0, seg.y0, seg.z0);
      end.set(seg.x1, seg.y1, seg.z1);
      const len = start.distanceTo(end);
      if (len < 0.05) {
        slot.core.visible = false;
        slot.halo.visible = false;
        continue;
      }
      mid.addVectors(start, end).multiplyScalar(0.5);
      up.subVectors(end, start).normalize();

      slot.core.position.copy(mid);
      slot.core.lookAt(end);
      slot.core.scale.set(0.032, 0.032, len);
      slot.core.visible = true;

      slot.halo.position.copy(mid);
      slot.halo.lookAt(end);
      slot.halo.scale.set(0.11, 0.11, len);
      slot.halo.visible = true;
    }
  }

  /**
   * Synchronizes all 4 puzzles, key, walkie, hearts, barriers, lake level, and collisions
   * from the authoritative server PublicPuzzleState.
   */
  public applyPuzzleState(state: PublicPuzzleState, snap = false): void {
    this.multiplayerPuzzleMode = true;

    // 1. Key & walkie pickups
    if (this.keyPickupNode) {
      this.keyPickupNode.visible = !state.keyCollected;
    }
    if (snap && !state.keyCollected) {
      this.clearHouseBlackout();
    }
    if (this.walkiePickupNode) {
      const showWalkie = state.walkieHolderId === null;
      this.walkiePickupNode.visible = showWalkie;
      if (showWalkie) {
        this.walkiePickupNode.position.set(
          state.walkiePos.x,
          state.walkiePos.y + 0.12,
          state.walkiePos.z,
        );
        this.pickupBaseY.set(this.walkiePickupNode, state.walkiePos.y + 0.12);
      }
    }

    // 2. Puzzle 1 (Radio tower & antenna pieces)
    (['plato', 'varilla', 'bobina'] as const).forEach((pid) => {
      const pState = state.pieces[pid];
      const groundNode = this.piecePickupNodes[pid];
      if (groundNode) {
        const onGround = !pState.placed && pState.holderId === null;
        groundNode.visible = onGround;
        if (onGround) {
          groundNode.position.set(pState.x, pState.y + 0.14, pState.z);
          this.pickupBaseY.set(groundNode, pState.y + 0.14);
        }
      }
      const puestaNode = this.radioPuestaNodes[pid];
      if (puestaNode) {
        puestaNode.visible = pState.placed;
      }
    });

    this.radioPalancaTarget = state.radioPowered ? 70 : 0;
    if (snap) {
      this.radioPalancaCurrent = this.radioPalancaTarget;
      if (this.radioPalancaNode && this.radioPalancaArt) {
        moverArticulacion(this.radioPalancaNode, this.radioPalancaArt, this.radioPalancaCurrent);
      }
    }
    this.setToggleableLight(
      this.radioLightMats,
      this.radioLightAnchors,
      state.radioPowered,
      getLampStyle('luz_torre').emissiveIntensity,
    );

    // 3. Puzzle 2 (Valves, dam gate, lake level)
    const valveErrorHappened = !snap && state.valveErrorNonce > this.lastValveErrorNonce;
    this.lastValveErrorNonce = state.valveErrorNonce;

    (['valvula_1', 'valvula_2', 'valvula_3'] as const).forEach((vid) => {
      const entry = this.valveEntries.get(vid);
      if (!entry) return;
      const assignedSign = state.valveSigns[vid];
      (['pez', 'luna', 'hoja'] as const).forEach((s) => {
        const sNode = entry.signos[s];
        if (sNode) sNode.visible = s === assignedSign;
      });
      const isTurned = state.lakeDrained || state.turnedValves.includes(assignedSign);
      entry.targetAngle = isTurned ? 180 : 0;
      if (valveErrorHappened) {
        // Trigger recoil spin visual
        entry.currentAngle = Math.max(entry.currentAngle, 160);
        entry.recoilVelocity = -540;
      } else if (snap) {
        entry.currentAngle = entry.targetAngle;
        entry.recoilVelocity = 0;
        if (entry.ruedaNode && entry.ruedaArt) {
          moverArticulacion(entry.ruedaNode, entry.ruedaArt, entry.currentAngle);
        }
      }
    });

    this.lago.bajo = state.lakeDrained;
    this.lakeTargetY = state.lakeDrained ? LAGO.nivelBajo : LAGO.nivel;
    this.compuertaTargetOffset = state.lakeDrained ? 1.5 : 0;
    if (snap) {
      this.lakeCurrentY = this.lakeTargetY;
      if (this.lakeMesh) this.lakeMesh.position.y = this.lakeCurrentY;
      this.compuertaOffset = this.compuertaTargetOffset;
      if (this.compuertaHojaNode) {
        this.compuertaHojaNode.position.y = this.compuertaHojaBaseY + this.compuertaOffset;
      }
    }

    // 4. Puzzle 3 (Clocks & barrera_relojes)
    (['reloj_claro', 'reloj_guardabosques', 'reloj_cabana'] as const).forEach((cid) => {
      const entry = this.clockEntries.get(cid);
      if (!entry) return;
      const hands = agujas(state.clocks[cid]);
      entry.targetHorario = hands.horario;
      entry.targetMinutero = hands.minutero;
      if (snap) {
        entry.currentHorario = hands.horario;
        entry.currentMinutero = hands.minutero;
        if (entry.horario) entry.horario.rotation.z = hands.horario;
        if (entry.minutero) entry.minutero.rotation.z = hands.minutero;
      }
    });
    this.collision.activar('barrera_relojes', !state.clocksSolved);
    this.clockBarrierTargetOffset = state.clocksSolved ? -2.8 : 0;
    if (snap) {
      this.clockBarrierOffset = this.clockBarrierTargetOffset;
      if (this.clockBarrierNode) {
        this.clockBarrierNode.position.y = this.clockBarrierBaseY + this.clockBarrierOffset;
      }
    }

    // 5. Puzzle 4 (Mine lamp, crystals, light beams, receptor petals)
    this.setToggleableLight(this.mineLampMats, this.mineLampAnchors, state.mineLampOn, 2.9);
    for (const c of this.crystalEntries) {
      const step = state.crystalSteps[c.index] ?? 0;
      c.targetY = giroCristal(step);
      if (snap) {
        c.currentY = c.targetY;
        if (c.node) c.node.rotation.y = c.currentY;
      }
    }
    this.setMineLightBeams(state.mineLampOn ? state.lightBeams : []);
    this.minePetalsTargetOffset = state.mineSolved ? -1.1 : 0;
    if (snap) {
      this.minePetalsOffset = this.minePetalsTargetOffset;
      for (const p of this.minePetals) {
        p.node.position.y = p.baseY + this.minePetalsOffset;
      }
    }

    // 6. Hearts, main barrier, and portal activation
    for (const heartId of CORAZONES as readonly HeartId[]) {
      const he = this.heartEntries.get(heartId);
      if (!he) continue;
      const isBurned = state.burnedHearts.includes(heartId);
      const justBurned = !snap && isBurned && !he.burned;
      he.burned = isBurned;
      he.burnProgress = state.heartBurnProgress[heartId] ?? (isBurned ? 1 : 0);

      const unlocked = heartId !== 'corazon_mina' || state.mineSolved;
      const visible = unlocked && !isBurned;
      he.instance.visible = visible;
      if (he.lampAnchor) he.lampAnchor.enabled = visible;
      this.collision.activar(heartId, visible);

      if (justBurned) {
        this.spawnHeartBurnBurst(heartId);
      }
    }

    this.collision.activar('barrera', !state.mainBarrierDown);
    this.mainBarrierTargetOffset = state.mainBarrierDown ? -2.8 : 0;
    if (snap) {
      this.mainBarrierOffset = this.mainBarrierTargetOffset;
      if (this.mainBarrierNode) {
        this.mainBarrierNode.position.y = this.mainBarrierBaseY + this.mainBarrierOffset;
      }
    }

    this.portalActive = state.mainBarrierDown;
    if (this.portalBeaconMesh) {
      this.portalBeaconMesh.visible = this.portalActive;
    }
    for (const pa of this.portalRuneAnchors) {
      pa.intensity = this.portalActive ? 14.0 : 5.5;
    }
  }

  private replaceGroundWalkieWithItemModel(): void {
    let targetMaxDim = 0.28;
    if (this.walkiePickupNode) {
      const box = new THREE.Box3().setFromObject(this.walkiePickupNode);
      if (!box.isEmpty()) {
        const size = new THREE.Vector3();
        box.getSize(size);
        targetMaxDim = Math.max(0.18, size.x, size.y, size.z);
      }
    }
    const replacement = createWalkieInstance({ targetMaxDim });
    if (!replacement) return;
    replacement.visible = false;
    const baseY = this.walkiePickupNode
      ? (this.pickupBaseY.get(this.walkiePickupNode) ?? WALKIE.y + 0.12)
      : WALKIE.y + 0.12;
    const prevPos = this.walkiePickupNode?.position.clone() ?? new THREE.Vector3(WALKIE.x, baseY, WALKIE.z);
    if (this.walkiePickupNode) {
      this.pickupBaseY.delete(this.walkiePickupNode);
      this.group.remove(this.walkiePickupNode);
    }
    replacement.position.copy(prevPos);
    this.group.add(replacement);
    this.pickupBaseY.set(replacement, baseY);
    this.walkiePickupNode = replacement;
  }

  public setWalkieSignal(visible: boolean): void {
    setWalkieSignalVisible(this.walkiePickupNode, visible);
  }

  public updateHeartBurnProgress(progress: Record<HeartId, number>): void {
    if (!this.multiplayerPuzzleMode) return;
    for (const heartId of CORAZONES as readonly HeartId[]) {
      const he = this.heartEntries.get(heartId);
      if (!he || he.burned) continue;
      he.burnProgress = progress[heartId] ?? 0;
    }
  }

  private updatePuzzleAnimations(dt: number, elapsed: number, reducedMotion: boolean): void {
    // 1. Main barrier (2.8 m over 4 s -> 0.7 m/s)
    if (this.mainBarrierNode && Math.abs(this.mainBarrierTargetOffset - this.mainBarrierOffset) > 0.002) {
      const step = (2.8 / 4.0) * dt;
      const diff = this.mainBarrierTargetOffset - this.mainBarrierOffset;
      this.mainBarrierOffset += Math.sign(diff) * Math.min(Math.abs(diff), step);
      this.mainBarrierNode.position.y = this.mainBarrierBaseY + this.mainBarrierOffset;
    }

    // 2. Clock barrier (2.8 m over 3.5 s -> 0.8 m/s)
    if (this.clockBarrierNode && Math.abs(this.clockBarrierTargetOffset - this.clockBarrierOffset) > 0.002) {
      const step = (2.8 / 3.5) * dt;
      const diff = this.clockBarrierTargetOffset - this.clockBarrierOffset;
      this.clockBarrierOffset += Math.sign(diff) * Math.min(Math.abs(diff), step);
      this.clockBarrierNode.position.y = this.clockBarrierBaseY + this.clockBarrierOffset;
    }

    // 3. Compuerta gate hoja (+1.5 m over 3.5 s) & lake water level (-0.22 -> -1.3 over 6 s)
    if (this.compuertaHojaNode && Math.abs(this.compuertaTargetOffset - this.compuertaOffset) > 0.002) {
      const step = (1.5 / 3.5) * dt;
      const diff = this.compuertaTargetOffset - this.compuertaOffset;
      this.compuertaOffset += Math.sign(diff) * Math.min(Math.abs(diff), step);
      this.compuertaHojaNode.position.y = this.compuertaHojaBaseY + this.compuertaOffset;
    }
    if (this.lakeMesh && Math.abs(this.lakeTargetY - this.lakeCurrentY) > 0.002) {
      const step = (Math.abs(LAGO.nivel - LAGO.nivelBajo) / 6.0) * dt;
      const diff = this.lakeTargetY - this.lakeCurrentY;
      this.lakeCurrentY += Math.sign(diff) * Math.min(Math.abs(diff), step);
      this.lakeMesh.position.y = this.lakeCurrentY;
    }

    // 4. Radio tower lever (0 -> 70 deg)
    if (this.radioPalancaNode && this.radioPalancaArt) {
      const diff = this.radioPalancaTarget - this.radioPalancaCurrent;
      if (Math.abs(diff) > 0.1) {
        this.radioPalancaCurrent += diff * Math.min(1, dt * 8);
        if (Math.abs(this.radioPalancaTarget - this.radioPalancaCurrent) < 0.2) {
          this.radioPalancaCurrent = this.radioPalancaTarget;
        }
        moverArticulacion(this.radioPalancaNode, this.radioPalancaArt, this.radioPalancaCurrent);
      }
    }

    // 5. Valves wheel rotation & metallic recoil
    for (const v of this.valveEntries.values()) {
      if (!v.ruedaNode || !v.ruedaArt) continue;
      if (v.recoilVelocity !== 0) {
        v.currentAngle += v.recoilVelocity * dt;
        if (v.currentAngle <= 0) {
          v.currentAngle = 0;
          v.recoilVelocity = 0;
        }
        moverArticulacion(v.ruedaNode, v.ruedaArt, v.currentAngle);
      } else {
        const diff = v.targetAngle - v.currentAngle;
        if (Math.abs(diff) > 0.2) {
          v.currentAngle += diff * Math.min(1, dt * 7);
          if (Math.abs(v.targetAngle - v.currentAngle) < 0.5) v.currentAngle = v.targetAngle;
          moverArticulacion(v.ruedaNode, v.ruedaArt, v.currentAngle);
        }
      }
    }

    // 6. Clocks hands smooth interpolation + pendulum swing
    for (const c of this.clockEntries.values()) {
      if (c.horario) {
        let diff = c.targetHorario - c.currentHorario;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) > 0.002) {
          c.currentHorario += diff * Math.min(1, dt * 12);
          c.horario.rotation.z = c.currentHorario;
        }
      }
      if (c.minutero) {
        let diff = c.targetMinutero - c.currentMinutero;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) > 0.002) {
          c.currentMinutero += diff * Math.min(1, dt * 14);
          c.minutero.rotation.z = c.currentMinutero;
        }
      }
      if (c.pendulo && !reducedMotion) {
        c.pendulo.rotation.z = Math.sin(elapsed * 2.2) * 0.11;
      }
    }

    // 7. Mine crystals rotation & receptor petals (1.1 m over 3 s -> 0.367 m/s)
    for (const cr of this.crystalEntries) {
      if (!cr.node) continue;
      let diff = cr.targetY - cr.currentY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > 0.002) {
        cr.currentY += diff * Math.min(1, dt * 10);
        cr.node.rotation.y = cr.currentY;
      }
    }
    if (this.minePetals.length > 0 && Math.abs(this.minePetalsTargetOffset - this.minePetalsOffset) > 0.002) {
      const step = (1.1 / 3.0) * dt;
      const diff = this.minePetalsTargetOffset - this.minePetalsOffset;
      this.minePetalsOffset += Math.sign(diff) * Math.min(Math.abs(diff), step);
      for (const p of this.minePetals) {
        p.node.position.y = p.baseY + this.minePetalsOffset;
      }
    }

    // 8. Pickups gentle hover & rotation
    if (this.multiplayerPuzzleMode && !reducedMotion) {
      const hover = Math.sin(elapsed * 2.6) * 0.045;
      const pickups = [
        this.keyPickupNode,
        this.walkiePickupNode,
        this.piecePickupNodes.plato,
        this.piecePickupNodes.varilla,
        this.piecePickupNodes.bobina,
      ];
      for (let i = 0; i < pickups.length; i++) {
        const node = pickups[i];
        if (!node || !node.visible) continue;
        const baseY = this.pickupBaseY.get(node) ?? node.position.y;
        node.position.y = baseY + hover;
        node.rotation.y = elapsed * 1.1 + i * 1.3;
      }
    }

    // 9. Portal beacon pulse when active
    if (this.portalBeaconMesh && this.portalActive && !reducedMotion) {
      this.portalBeaconMesh.rotation.y = elapsed * 0.85;
      const mat = this.portalBeaconMesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.22 + Math.sin(elapsed * 3.2) * 0.08;
    }

    // 10. Heart burn jitter, glow ramp & continuous sizzle embers
    this.burnSizzleEmitAccum += dt;
    for (const he of this.heartEntries.values()) {
      if (!he.instance.visible || he.burned) continue;
      if (he.burnProgress > 0.02) {
        const p = he.burnProgress;
        if (!reducedMotion) {
          const jitter = 0.028 * p;
          he.instance.position.set(
            he.basePos.x + Math.sin(elapsed * 52) * jitter,
            he.basePos.y + Math.cos(elapsed * 44) * jitter * 0.5,
            he.basePos.z + Math.cos(elapsed * 59) * jitter,
          );
        }
        const scalePulse = 1 + Math.sin(elapsed * 22) * 0.05 * p;
        he.instance.scale.setScalar(scalePulse);
        for (const m of he.emissiveMaterials) {
          m.emissiveIntensity = 1.8 + p * 3.8;
        }
        if (this.burnSizzleEmitAccum >= 0.07) {
          const sp = this.sapEmberPool[this.sapEmberCursor];
          this.sapEmberCursor = (this.sapEmberCursor + 1) % this.sapEmberPool.length;
          sp.mesh.position.set(
            he.center.x + (Math.random() - 0.5) * 0.7,
            he.center.y + (Math.random() - 0.5) * 0.6,
            he.center.z + (Math.random() - 0.5) * 0.7,
          );
          sp.vel.set((Math.random() - 0.5) * 0.9, 1.3 + Math.random() * 1.6, (Math.random() - 0.5) * 0.9);
          sp.maxLife = 0.45 + Math.random() * 0.3;
          sp.life = sp.maxLife;
          sp.mesh.scale.setScalar(sp.baseScale * (0.65 + p * 0.6));
          sp.mesh.visible = true;
        }
      } else {
        he.instance.position.copy(he.basePos);
        he.instance.scale.setScalar(1);
      }
    }
    if (this.burnSizzleEmitAccum >= 0.07) {
      this.burnSizzleEmitAccum = 0;
    }

    // 11. Update sap & ember particles
    for (let i = 0; i < this.sapEmberPool.length; i++) {
      const p = this.sapEmberPool[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= (p.isEmber ? 1.6 : 6.2) * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const ratio = p.life / p.maxLife;
      p.mesh.scale.setScalar(Math.max(0.05, p.baseScale * ratio));
    }
  }

  private buildInstancedBlocks(assets: LoadedForestAssets): void {
    const instGroup = new THREE.Group();
    instGroup.name = 'other_side_instanced';

    interface InstanceTransform {
      x: number;
      y: number;
      z: number;
      yaw: number;
      scale: number;
    }

    // Group by blockKey -> propName -> transforms[]
    const blockMap = new Map<
      string,
      {
        bx: number;
        bz: number;
        byProp: Map<PropName, InstanceTransform[]>;
      }
    >();

    const addEntry = (prop: PropName, x: number, y: number, z: number, yaw: number, scale: number) => {
      const bx = Math.floor(x / CHUNK_SIZE);
      const bz = Math.floor(z / CHUNK_SIZE);
      const key = `${bx},${bz}`;
      let block = blockMap.get(key);
      if (!block) {
        block = { bx, bz, byProp: new Map() };
        blockMap.set(key, block);
      }
      let list = block.byProp.get(prop);
      if (!list) {
        list = [];
        block.byProp.set(prop, list);
      }
      list.push({ x, y, z, yaw, scale });
    };

    for (const t of this.vegetation.arboles) {
      addEntry(t.prop, t.x, t.y, t.z, t.yaw, t.escala);
    }
    for (const r of this.vegetation.rocas) {
      addEntry(r.prop, r.x, r.y, r.z, r.yaw, r.escala);
    }
    for (const p of this.vegetation.plantas) {
      addEntry(p.prop, p.x, p.y, p.z, p.yaw, p.escala);
    }
    // Prepare farol_camino parts & emissive material from propTemplates for InstancedMesh
    const propInstancedParts = new Map<PropName, ExtractedMeshPart[]>();
    const farolTemplate = assets.propTemplates.get('farol_camino');
    let farolLampLocalOffset = new THREE.Vector3(0, 2.75, 0);
    if (farolTemplate) {
      const farolStyle = getLampStyle('luz_farol');
      const farolLampNodes = findAllNodesByOriginalName(farolTemplate, 'luz_farol');
      for (const ln of farolLampNodes) {
        ln.traverse((c) => {
          if (!(c instanceof THREE.Mesh)) return;
          const mats = Array.isArray(c.material) ? c.material : c.material ? [c.material] : [];
          for (const m of mats) {
            if (m instanceof THREE.MeshStandardMaterial) {
              if (m.emissive.getHex() === 0x000000) m.emissive.setHex(farolStyle.color);
              m.emissiveIntensity = Math.max(m.emissiveIntensity, farolStyle.emissiveIntensity);
            }
          }
        });
      }
      farolTemplate.updateMatrixWorld(true);
      if (farolLampNodes.length > 0) {
        const b = new THREE.Box3().setFromObject(farolLampNodes[0]);
        if (!b.isEmpty()) b.getCenter(farolLampLocalOffset);
      }
      propInstancedParts.set('farol_camino', extractTemplateParts(farolTemplate));
    }

    const farolStyle = getLampStyle('luz_farol');
    for (const obj of OBJETOS) {
      if (INSTANCED_OBJECT_PROPS.has(obj.prop)) {
        addEntry(obj.prop, obj.x, obj.y, obj.z, obj.yaw, 1);
        if (obj.prop === 'farol_camino') {
          const c = Math.cos(obj.yaw);
          const s = Math.sin(obj.yaw);
          const lx = farolLampLocalOffset.x;
          const ly = farolLampLocalOffset.y;
          const lz = farolLampLocalOffset.z;
          const pos = new THREE.Vector3(
            obj.x + lx * c + lz * s,
            obj.y + ly,
            obj.z - lx * s + lz * c,
          );
          this.lampAnchors.push({
            position: pos,
            color: farolStyle.color,
            intensity: farolStyle.intensity,
            distance: farolStyle.distance,
            flickerKind: farolStyle.flickerKind,
            phase: pos.x * 0.73 + pos.z * 0.41,
            enabled: true,
          });
        }
      }
    }

    const createInstancedMeshes = (
      parts: ExtractedMeshPart[],
      items: InstanceTransform[],
      castShadow: boolean,
      receiveShadow: boolean,
    ): THREE.InstancedMesh[] => {
      const meshes: THREE.InstancedMesh[] = [];
      for (const part of parts) {
        const im = new THREE.InstancedMesh(part.geometry, part.material, items.length);
        im.castShadow = castShadow;
        im.receiveShadow = receiveShadow;
        im.userData.sharedGeometry = true;

        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          this._tmpPos.set(item.x, item.y, item.z);
          this._tmpQuat.setFromAxisAngle(this._upAxis, item.yaw);
          this._tmpScale.setScalar(item.scale);
          this._tmpMat.compose(this._tmpPos, this._tmpQuat, this._tmpScale);
          this._tmpMat.multiply(part.localMatrix);
          im.setMatrixAt(i, this._tmpMat);
        }
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        im.frustumCulled = true;
        instGroup.add(im);
        meshes.push(im);
      }
      return meshes;
    };

    for (const blockData of blockMap.values()) {
      const block: InstancedBlock = {
        minX: blockData.bx * CHUNK_SIZE,
        maxX: (blockData.bx + 1) * CHUNK_SIZE,
        minZ: blockData.bz * CHUNK_SIZE,
        maxZ: (blockData.bz + 1) * CHUNK_SIZE,
        nearLodTrees: [],
        farLodTrees: [],
        solidProps: [],
        plants: [],
      };

      for (const [prop, items] of blockData.byProp.entries()) {
        const nearParts = assets.naturalParts.get(prop) ?? propInstancedParts.get(prop);
        if (!nearParts || nearParts.length === 0) continue;

        const isPlant = PLANT_PROPS.has(prop);
        const hasFarLod = LOD_TREE_SET.has(prop);

        if (isPlant) {
          const plantMeshes = createInstancedMeshes(nearParts, items, false, true);
          block.plants.push(...plantMeshes);
        } else if (hasFarLod) {
          const nearMeshes = createInstancedMeshes(nearParts, items, this.shadowsAllowed, true);
          block.nearLodTrees.push(...nearMeshes);

          const farParts = assets.naturalParts.get(`${prop}_lejos`);
          if (farParts && farParts.length > 0) {
            const farMeshes = createInstancedMeshes(farParts, items, false, true);
            for (const fm of farMeshes) fm.visible = false;
            block.farLodTrees.push(...farMeshes);
          } else {
            block.solidProps.push(...nearMeshes);
          }
        } else {
          const solidMeshes = createInstancedMeshes(nearParts, items, this.shadowsAllowed, true);
          block.solidProps.push(...solidMeshes);
        }
      }

      this.instancedBlocks.push(block);
    }

    this.group.add(instGroup);
  }

  private initPooledLights(): void {
    for (let i = 0; i < MAX_POOLED_LIGHTS; i++) {
      const pl = new THREE.PointLight(0xffd29d, 0, 16, 1.65);
      pl.castShadow = false;
      this.group.add(pl);
      this.pooledLights.push(pl);
    }
  }

  /** Lamparas cercanas que alumbran de verdad. El resto solo se ve prendido. */
  public setLuces(n: number): void {
    for (let i = 0; i < this.pooledLights.length; i++) this.pooledLights[i].visible = i < n;
  }

  public setQuality(quality: QualityLevel): void {
    this.quality = quality;
    this.assets?.setAnisotropy(quality, this.maxHardwareAnisotropy);
  }

  public isPointIndoors(pos: THREE.Vector3): boolean {
    for (let i = 0; i < this.indoorZones.length; i++) {
      if (this.indoorZones[i].containsPoint(pos)) return true;
    }
    return false;
  }

  /**
   * Hides 'techo' or 'segundo_piso' ONLY when the ray from camera to player actually intersects
   * them in third-person view; restores all occluders in first-person or when unobstructed.
   */
  public updateCameraOcclusion(
    cameraPos: THREE.Vector3,
    playerHeadPos: THREE.Vector3,
    inFirstPerson: boolean,
  ): void {
    if (this.occluders.length === 0) return;

    if (inFirstPerson) {
      for (let i = 0; i < this.occluders.length; i++) {
        this.occluders[i].node.visible = true;
      }
      return;
    }

    this._rayDir.subVectors(playerHeadPos, cameraPos);
    const dist = this._rayDir.length();
    if (dist < 0.05) {
      for (let i = 0; i < this.occluders.length; i++) {
        this.occluders[i].node.visible = true;
      }
      return;
    }
    this._rayDir.divideScalar(dist);
    this._raycaster.set(cameraPos, this._rayDir);
    this._raycaster.near = 0.05;
    this._raycaster.far = dist - 0.1;

    for (let i = 0; i < this.occluders.length; i++) {
      const occ = this.occluders[i];
      // Never hide segundo_piso when the player is standing ON the 2nd floor!
      if (occ.kind === 'segundo_piso' && playerHeadPos.y > 3.1) {
        occ.node.visible = true;
        continue;
      }
      // Fast AABB reject before mesh raycast
      if (!this._raycaster.ray.intersectsBox(occ.worldBox)) {
        occ.node.visible = true;
        continue;
      }
      const prevVis = occ.node.visible;
      occ.node.visible = true;
      const hits = this._raycaster.intersectObjects(occ.meshes, false);
      occ.node.visible = hits.length === 0;
      if (prevVis !== occ.node.visible) {
        // Keep hierarchy clean
      }
    }
  }

  /**
   * Smoothly animates hinged/sliding door nodes toward their open/closed target pose.
   */
  public updateDoors(dt: number): void {
    for (let i = 0; i < this.doors.length; i++) {
      const door = this.doors[i];
      const diff = door.targetValue - door.currentValue;
      if (Math.abs(diff) > 0.01) {
        door.currentValue += diff * Math.min(1, dt * 10);
        if (Math.abs(door.targetValue - door.currentValue) < 0.05) {
          door.currentValue = door.targetValue;
        }
        moverArticulacion(door.node, door.art, door.currentValue);
      }
    }
  }

  public isDoorBlockedByActor(door: DoorController, actorPos: THREE.Vector3, actorRadius: number): boolean {
    this._tmpBox.copy(door.worldBox);
    this._tmpBox.min.x -= actorRadius;
    this._tmpBox.max.x += actorRadius;
    this._tmpBox.min.z -= actorRadius;
    this._tmpBox.max.z += actorRadius;
    return (
      actorPos.x >= this._tmpBox.min.x &&
      actorPos.x <= this._tmpBox.max.x &&
      actorPos.z >= this._tmpBox.min.z &&
      actorPos.z <= this._tmpBox.max.z &&
      actorPos.y + 1.4 >= this._tmpBox.min.y &&
      actorPos.y <= this._tmpBox.max.y
    );
  }

  public toggleDoor(
    door: DoorController,
    actors: { pos: THREE.Vector3; radius: number }[],
  ): { changed: boolean; blocked: boolean; closed: boolean } {
    const nextClosed = !door.closed;
    if (nextClosed && !door.isFurniture) {
      for (const actor of actors) {
        if (this.isDoorBlockedByActor(door, actor.pos, actor.radius)) {
          return { changed: false, blocked: true, closed: door.closed };
        }
      }
    }
    door.closed = nextClosed;
    door.targetValue = nextClosed ? 0 : door.art.reposo;
    if (!door.isFurniture) {
      this.collision.cerrarPuerta(door.id, door.art.nodo, nextClosed);
    }
    return { changed: true, blocked: false, closed: nextClosed };
  }

  public setDoorClosed(door: DoorController, closed: boolean, snap = false): boolean {
    const changed = door.closed !== closed;
    door.closed = closed;
    door.targetValue = closed ? 0 : door.art.reposo;
    if (snap) {
      door.currentValue = door.targetValue;
      moverArticulacion(door.node, door.art, door.currentValue);
    }
    if (!door.isFurniture) {
      this.collision.cerrarPuerta(door.id, door.art.nodo, closed);
    }
    return changed;
  }

  public findDoor(objectId: string, nodeName: string): DoorController | null {
    for (let i = 0; i < this.doors.length; i++) {
      const door = this.doors[i];
      if (door.id === objectId && door.art.nodo === nodeName) {
        return door;
      }
    }
    return null;
  }

  public findHidingSpot(spotId: string): HidingSpotController | null {
    for (let i = 0; i < this.hidingSpots.length; i++) {
      if (this.hidingSpots[i].id === spotId) return this.hidingSpots[i];
    }
    return null;
  }

  public setDoorStateFromServer(
    objectId: string,
    nodeName: string,
    closed: boolean,
    snap = false,
  ): boolean {
    const door = this.findDoor(objectId, nodeName);
    if (!door) return false;
    door.closed = closed;
    door.targetValue = closed ? 0 : door.art.reposo;
    if (snap) {
      door.currentValue = door.targetValue;
      moverArticulacion(door.node, door.art, door.currentValue);
    }
    if (!door.isFurniture) {
      this.collision.cerrarPuerta(door.id, door.art.nodo, closed);
    }
    return true;
  }

  public setParticleQualityScale(_scale: number): void {
    // No-op in exploration stage
  }

  public setParticlePixelRatio(_dpr: number): void {
    // No-op in exploration stage
  }

  public setLairRootsState(_visible: boolean, _retract = 0, _opacity = 1): void {
    // No-op in new map
  }

  public resetPacingEvents(_spawnZ: number): void {
    // No-op in exploration stage
  }

  public updatePacingEvents(
    _dt: number,
    _playerPosZ: number,
    _audio: RetroSynthAudio,
    _finalEnemyActive: boolean,
    _allyName: string,
  ): PacingUpdateOutput {
    return { cue: null, silenceActive: false };
  }

  public updateAtmosphere(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    _enemyTrails: ActiveEnemyTrailInput[],
    reducedMotion: boolean,
    _onThunder?: () => void,
  ): void {
    // 1. Advance foliage wind shader uniform unless reduced motion is active
    if (reducedMotion) {
      VIENTO.fuerza.value = 0;
    } else {
      VIENTO.fuerza.value = 1.0;
      VIENTO.tiempo.value += dt;
    }

    // 2. Subtle night water shimmer + night sky dome follows player behind trees
    if (this.waterMat && !reducedMotion) {
      this.waterMat.roughness = 0.13 + Math.sin(elapsed * 1.4) * 0.025;
    }
    if (this.nightSkyDome) {
      this.nightSkyDome.position.set(playerPos.x, playerPos.y - 4, playerPos.z);
    }
    if (this.nightSkyUniforms && !reducedMotion) {
      this.nightSkyUniforms.uTime.value = elapsed;
    }

    // 3. Animate doors & cooperative puzzle mechanisms smoothly
    this.updateDoors(dt);
    this.updatePuzzleAnimations(dt, elapsed, reducedMotion);

    // 4. Distance culling & LOD swaps across 32 m blocks and terrain chunks
    const preset = getQualityPreset(this.quality, this.isTouchDevice);
    const maxDist = preset.drawDistance;
    const lodSwitchDist = preset.lodSwitchDist;
    const shadowCastDist = preset.shadowCastDist;
    const plantDist = maxDist * 0.5;
    const terrainMaxDist = maxDist + 28;
    const px = playerPos.x;
    const pz = playerPos.z;

    for (let i = 0; i < this.terrainChunks.length; i++) {
      const chunk = this.terrainChunks[i];
      const d = distPointToAABB2D(px, pz, chunk.minX, chunk.maxX, chunk.minZ, chunk.maxZ);
      chunk.mesh.visible = d <= terrainMaxDist;
    }

    // Distance culling for landmarks (mine strictly < 70 m; cabin/cave/ranger/sawmill follow draw distance)
    const landmarkDist = maxDist + 28;
    for (let i = 0; i < this.distanceCulledLandmarks.length; i++) {
      const lm = this.distanceCulledLandmarks[i];
      const dist = Math.hypot(px - lm.x, pz - lm.z);
      lm.node.visible = lm.isMine ? dist < MINE_MAX_DRAW_DIST : dist <= landmarkDist;
    }

    if (!reducedMotion) {
      for (let i = 0; i < this.ambientSpinNodes.length; i++) {
        this.ambientSpinNodes[i].rotation.z -= dt * 0.85;
      }
    }

    for (let i = 0; i < this.instancedBlocks.length; i++) {
      const block = this.instancedBlocks[i];
      const d = distPointToAABB2D(px, pz, block.minX, block.maxX, block.minZ, block.maxZ);

      const showPlants = d <= plantDist;
      for (let j = 0; j < block.plants.length; j++) {
        block.plants[j].visible = showPlants;
      }

      const showSolid = d <= maxDist;
      const castNearShadow = this.shadowsAllowed && d <= shadowCastDist;
      for (let j = 0; j < block.solidProps.length; j++) {
        const m = block.solidProps[j];
        m.visible = showSolid;
        m.castShadow = castNearShadow;
      }

      const useFarLod = d > lodSwitchDist;
      for (let j = 0; j < block.nearLodTrees.length; j++) {
        const m = block.nearLodTrees[j];
        m.visible = showSolid && !useFarLod;
        m.castShadow = castNearShadow && !useFarLod;
      }
      for (let j = 0; j < block.farLodTrees.length; j++) {
        block.farLodTrees[j].visible = showSolid && useFarLod;
      }
    }

    // 4b. Ruined house TV blackout sequence (flicker for ~1.4s, then off for remaining 60s)
    if (this.houseBlackoutRemaining > 0) {
      this.houseBlackoutElapsed += dt;
      this.houseBlackoutRemaining = Math.max(0, this.houseBlackoutRemaining - dt);
      const baseTvEmissive = getLampStyle('luz_tele').emissiveIntensity;
      if (this.houseBlackoutRemaining <= 0) {
        this.setToggleableLight(this.houseTvMats, this.houseTvAnchors, true, baseTvEmissive);
      } else if (this.houseBlackoutElapsed < 1.4 && !reducedMotion) {
        const wave =
          Math.sin(this.houseBlackoutElapsed * 37.0) *
          Math.cos(this.houseBlackoutElapsed * 23.0 + 0.7);
        const on = wave > -0.15;
        this.setToggleableLight(
          this.houseTvMats,
          this.houseTvAnchors,
          on,
          on ? baseTvEmissive * 1.15 : 0,
        );
      } else {
        this.setToggleableLight(this.houseTvMats, this.houseTvAnchors, false, 0);
      }
    }

    // 5. Move fixed pool of 4 real PointLights onto the 4 nearest lamps (zero add/remove!)
    if (this.pooledLights.length > 0 && this.lampAnchors.length > 0) {
      const topIndices: number[] = [-1, -1, -1, -1];
      const topDists: number[] = [Infinity, Infinity, Infinity, Infinity];
      const maxLampRangeSq = 38 * 38;

      for (let i = 0; i < this.lampAnchors.length; i++) {
        const a = this.lampAnchors[i];
        if (!a.enabled) continue;
        const dx = a.position.x - px;
        const dy = a.position.y - playerPos.y;
        const dz = a.position.z - pz;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq > maxLampRangeSq) continue;

        if (dSq < topDists[3]) {
          let slot = 3;
          while (slot > 0 && dSq < topDists[slot - 1]) {
            topDists[slot] = topDists[slot - 1];
            topIndices[slot] = topIndices[slot - 1];
            slot--;
          }
          topDists[slot] = dSq;
          topIndices[slot] = i;
        }
      }

      for (let s = 0; s < this.pooledLights.length; s++) {
        const light = this.pooledLights[s];
        const idx = topIndices[s];
        if (idx < 0) {
          light.intensity = 0;
          continue;
        }
        const anchor = this.lampAnchors[idx];
        light.position.copy(anchor.position);
        light.color.setHex(anchor.color);
        light.distance = anchor.distance;

        let flicker = 1.0;
        if (!reducedMotion) {
          if (anchor.flickerKind === 'fire') {
            flicker = 0.86 + Math.sin(elapsed * 9.5 + anchor.phase) * 0.1 + Math.sin(elapsed * 17.3 + anchor.phase) * 0.06;
          } else if (anchor.flickerKind === 'tv') {
            // Cap TV/radio flicker strictly within +20% above base intensity
            flicker = Math.min(1.2, 0.94 + Math.sin(elapsed * 14.0 + anchor.phase) * 0.14);
          } else if (anchor.flickerKind === 'crystal') {
            flicker = 0.9 + Math.sin(elapsed * 2.4 + anchor.phase) * 0.1;
          }
        }

        const distFade = THREE.MathUtils.clamp(1 - Math.sqrt(topDists[s]) / 38, 0.15, 1);
        light.intensity = anchor.intensity * flicker * distFade;
      }
    }
  }

  public getLightningFlash(): number {
    return 0;
  }

  public dispose(): void {
    for (const geo of this.ownGeometries) geo.dispose();
    for (const mat of this.ownMaterials) mat.dispose();
    this.ownGeometries.length = 0;
    this.ownMaterials.length = 0;
    this.assets?.dispose();
    this.assets = null;
    this.terrainChunks.length = 0;
    this.instancedBlocks.length = 0;
    this.occluders.length = 0;
    this.lampAnchors.length = 0;
    this.houseTvMats.length = 0;
    this.houseTvAnchors.length = 0;
    this.houseBounds = null;
    this.houseBlackoutRemaining = 0;
    this.houseBlackoutElapsed = 0;
    this.clearTornMap(false);
    this.tornMapTemplates = null;
    this.pooledLights.length = 0;
    this.doors.length = 0;
    this.hidingSpots.length = 0;
    this.distanceCulledLandmarks.length = 0;
    this.ambientSpinNodes.length = 0;
    this.nightSkyDome = null;
    this.nightSkyUniforms = null;
    this.group.clear();
  }
}
