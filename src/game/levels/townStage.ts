import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getNaturalezaBuffer, prepararFollaje, VIENTO } from '../assets/forest3d/naturaleza';
import { localAMundo, type WorldCollision } from '../assets/forest3d/worldCollision';
import { PROP_INFO } from '../assets/town3d/propInfo';
import {
  getPropBuffer,
  moverArticulacion,
  type Articulacion,
  type PropName,
} from '../assets/town3d/props';
import {
  ARBOLES,
  CABINAS,
  crearColisionesPueblo,
  OBJETOS_PUEBLO,
  PUNTO_CAMPANA,
  SALIDA,
  type ObjetoPueblo,
  type PiezaPueblo,
} from '../assets/town3d/townLayout';
import { getFuenteBuffer } from '../assets/world3d/fuente_leones';
import { getQualityPreset } from '../quality';
import type { QualityLevel } from '../types';
import { conVelas, DetallePueblo, MatasPueblo } from './townDetalle';
import { CollisionWorldAdapter, type WorldAdapter } from './worldAdapter';

function getTownAnisotropy(quality: QualityLevel, maxHardwareAnisotropy: number): number {
  const cap = quality === 'low' ? 2 : quality === 'medium' ? 4 : 8;
  return Math.max(1, Math.min(maxHardwareAnisotropy, cap));
}

export interface TownLoadProgress {
  progress: number;
  label: string;
}

const ALWAYS_LIT_EMISSIVES = new Set(['luz_brasas', 'luz_llama', 'luz_velas']);
const TOWN_TREE_PROPS = ['pino_alto', 'pino_joven', 'pino_muerto', 'roble_viejo'] as const;
type TownTreeProp = (typeof TOWN_TREE_PROPS)[number];

const ARTICULATED_NODES_BY_OBJ_ID: Record<string, ReadonlySet<string>> = {
  porton: new Set(['hoja_izq', 'hoja_der']),
  planta: new Set(['puerta', 'palanca']),
  iglesia: new Set(['campana']),
};

const NEONES = new Set(['luz_neon', 'luz_nombre', 'luz_motel', 'luz_video']);
const MAX_TOWN_POINT_LIGHTS = 4;
const LIGHT_ZONE_COUNT = 9; // 3 seconds / 9 steps = 3 changes/sec
const LIGHT_RAMP_DURATION_SEC = 3.0;
const TREE_BLOCK_SIZE = 48;

// Power plant origin for radial zone wave when electricity is restored
const PLANTA_X = 15;
const PLANTA_Z = -131;

// --- Module-level CPU buffer cache (no GPU objects) for background prefetch ---

type TownBufferKey = PiezaPueblo | PropName;

interface TownBufferCache {
  props: Map<TownBufferKey, ArrayBuffer>;
  naturaleza: ArrayBuffer | null;
  sueloBosqueUrl: string | null;
}

const bufferCache: TownBufferCache = {
  props: new Map(),
  naturaleza: null,
  sueloBosqueUrl: null,
};

let prefetchInFlight: Promise<void> | null = null;

function getUniqueTownPieces(): TownBufferKey[] {
  const seen = new Set<TownBufferKey>();
  const list: TownBufferKey[] = [];
  for (const obj of OBJETOS_PUEBLO) {
    if (!seen.has(obj.prop)) {
      seen.add(obj.prop);
      list.push(obj.prop);
    }
  }
  if (!seen.has('fusible')) {
    seen.add('fusible');
    list.push('fusible');
  }
  return list;
}

async function fetchPieceBuffer(prop: TownBufferKey): Promise<ArrayBuffer> {
  const cached = bufferCache.props.get(prop);
  if (cached) return cached;
  const buf = prop === 'fuente_leones' ? await getFuenteBuffer() : await getPropBuffer(prop);
  bufferCache.props.set(prop, buf);
  return buf;
}

async function fetchNaturalezaBuffer(): Promise<ArrayBuffer> {
  if (bufferCache.naturaleza) return bufferCache.naturaleza;
  const buf = await getNaturalezaBuffer();
  bufferCache.naturaleza = buf;
  return buf;
}

async function fetchSueloBosqueUrl(): Promise<string> {
  if (bufferCache.sueloBosqueUrl) return bufferCache.sueloBosqueUrl;
  const mod = await import('../assets/forest3d/suelos');
  bufferCache.sueloBosqueUrl = mod.SUELO_BOSQUE;
  return mod.SUELO_BOSQUE;
}

/**
 * Background CPU-only prefetch of town model chunks and buffers.
 * Never creates Three.js geometries, materials, or textures on the GPU.
 */
export function prefetchTownBuffers(): Promise<void> {
  if (prefetchInFlight) return prefetchInFlight;
  const pieces = getUniqueTownPieces();
  prefetchInFlight = (async () => {
    try {
      await fetchSueloBosqueUrl();
      await fetchNaturalezaBuffer();
      // Fetch in modest concurrent batches to avoid starving the forest render thread
      const batchSize = 6;
      for (let i = 0; i < pieces.length; i += batchSize) {
        const batch = pieces.slice(i, i + batchSize);
        await Promise.all(batch.map((p) => fetchPieceBuffer(p)));
      }
    } catch {
      // Non-fatal: real town load will retry any missing buffers
    } finally {
      prefetchInFlight = null;
    }
  })();
  return prefetchInFlight;
}

export function clearTownBufferCache(): void {
  bufferCache.props.clear();
  bufferCache.naturaleza = null;
  bufferCache.sueloBosqueUrl = null;
}

// --- Geometry merging helpers ---

interface MeshGeoItem {
  geometry: THREE.BufferGeometry;
  matrix: THREE.Matrix4;
}

function flipWindingNonIndexed(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position');
  if (!pos) return;
  const attrs = Object.values(geo.attributes);
  const count = pos.count;
  for (let i = 0; i + 2 < count; i += 3) {
    for (let a = 0; a < attrs.length; a++) {
      const attr = attrs[a];
      const itemSize = attr.itemSize;
      for (let k = 0; k < itemSize; k++) {
        const v1 = attr.array[(i + 1) * itemSize + k];
        attr.array[(i + 1) * itemSize + k] = attr.array[(i + 2) * itemSize + k];
        attr.array[(i + 2) * itemSize + k] = v1;
      }
    }
  }
}

function flipWindingIndexed(geo: THREE.BufferGeometry): void {
  const index = geo.index;
  if (!index) return;
  const arr = index.array;
  for (let i = 0; i + 2 < arr.length; i += 3) {
    const tmp = arr[i + 1];
    (arr as Uint16Array | Uint32Array)[i + 1] = arr[i + 2];
    (arr as Uint16Array | Uint32Array)[i + 2] = tmp;
  }
  index.needsUpdate = true;
}

/**
 * Merges meshes sharing the same material into one BufferGeometry, baking each
 * mesh's local matrix relative to the model root. Handles indexed/non-indexed
 * mixes, mirrored scales, and differing extra attributes safely.
 */
function mergeMaterialGeometries(items: MeshGeoItem[]): THREE.BufferGeometry | null {
  if (items.length === 0) return null;

  if (items.length === 1) {
    const { geometry, matrix } = items[0];
    const cloned = geometry.clone();
    cloned.applyMatrix4(matrix);
    if (matrix.determinant() < 0) {
      if (cloned.index) flipWindingIndexed(cloned);
      else flipWindingNonIndexed(cloned);
    }
    if (!cloned.getAttribute('normal')) {
      cloned.computeVertexNormals();
    }
    cloned.computeBoundingBox();
    cloned.computeBoundingSphere();
    return cloned;
  }

  const prepared: THREE.BufferGeometry[] = [];
  for (const { geometry, matrix } of items) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.applyMatrix4(matrix);
    if (matrix.determinant() < 0) {
      flipWindingNonIndexed(g);
    }
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    // Strip morph targets so mergeGeometries never rejects differing morph schemas
    g.morphAttributes = {};
    prepared.push(g);
  }

  // Compute intersection of attribute names + matching itemSize across all pieces
  const firstAttrs = prepared[0].attributes;
  const commonKeys = Object.keys(firstAttrs).filter((key) => {
    const itemSize = firstAttrs[key].itemSize;
    const normalized = firstAttrs[key].normalized;
    for (let i = 1; i < prepared.length; i++) {
      const other = prepared[i].getAttribute(key);
      if (!other || other.itemSize !== itemSize || other.normalized !== normalized) {
        return false;
      }
    }
    return true;
  });

  const commonSet = new Set(commonKeys);
  for (const g of prepared) {
    for (const key of Object.keys(g.attributes)) {
      if (!commonSet.has(key)) {
        g.deleteAttribute(key);
      }
    }
  }

  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();

  if (!merged) return null;
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function getOriginalNodeName(obj: THREE.Object3D): string {
  if (typeof obj.userData?.name === 'string' && obj.userData.name.length > 0) {
    return obj.userData.name;
  }
  return obj.name;
}

function isDescendantOfSet(
  obj: THREE.Object3D,
  root: THREE.Object3D,
  names: ReadonlySet<string>,
): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== root) {
    if (names.has(getOriginalNodeName(cur))) return true;
    cur = cur.parent;
  }
  return false;
}

function findNodeInRoot(root: THREE.Object3D, name: string): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (!found && getOriginalNodeName(obj) === name) {
      found = obj;
    }
  });
  return found;
}

function getArticulation(prop: PropName, nodo: string): Articulacion | null {
  const info = PROP_INFO[prop];
  for (const a of info.articulaciones) {
    if (a.nodo === nodo) return a;
  }
  return null;
}

function computeZoneIndex(x: number, z: number): number {
  const dist = Math.hypot(x - PLANTA_X, z - PLANTA_Z);
  // Distance across town from planta (15, -131) spans ~0..185 m
  const norm = Math.min(0.9999, Math.max(0, dist / 185));
  return Math.floor(norm * LIGHT_ZONE_COUNT);
}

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

// --- Internal data structures ---

interface EmissiveEntry {
  mat: THREE.MeshStandardMaterial;
  baseIntensity: number;
  zone: number;
  isFire: boolean;
  phase: number;
}

interface TownLightAnchor {
  x: number;
  y: number;
  z: number;
  isFire: boolean;
  isExit?: boolean;
  zone: number;
  color: number;
  intensity: number;
  distance: number;
  phase: number;
}

interface LooseFuseSlot {
  root: THREE.Group;
  mesh: THREE.Object3D;
  halo: THREE.Sprite;
  baseY: number;
  active: boolean;
  fuseId: string;
}

interface TreeLodBlock {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  nearMeshes: THREE.InstancedMesh[];
  farMeshes: THREE.InstancedMesh[];
}

export class TownStage {
  public readonly group = new THREE.Group();
  public readonly collision: WorldCollision;
  public readonly world: WorldAdapter;
  public isLoaded = false;
  private detalle: DetallePueblo | null = null;
  private matas: MatasPueblo | null = null;

  private quality: QualityLevel = 'medium';
  private maxHardwareAnisotropy = 4;
  private isTouchDevice = false;
  private shadowsAllowed = true;
  private disposed = false;

  private readonly ownedGeometries = new Set<THREE.BufferGeometry>();
  private readonly ownedMaterials = new Set<THREE.Material>();
  private readonly ownedTextures = new Set<THREE.Texture>();
  private readonly trackedTextures = new Set<THREE.Texture>();

  // Night sky dome (moon + stars + faint night clouds)
  private nightSkyDome: THREE.Mesh | null = null;
  private nightSkyUniforms: { uTime: { value: number } } | null = null;

  // Articulated nodes
  private portonIzqNode: THREE.Object3D | null = null;
  private portonDerNode: THREE.Object3D | null = null;
  private portonIzqArt: Articulacion | null = null;
  private portonDerArt: Articulacion | null = null;
  private portonCurrent = 0;
  private portonTarget = 0;

  private plantaPalancaNode: THREE.Object3D | null = null;
  private plantaPalancaArt: Articulacion | null = null;
  private palancaCurrent = 0;
  private palancaTarget = 0;

  private iglesiaCampanaNode: THREE.Object3D | null = null;
  private iglesiaCampanaArt: Articulacion | null = null;
  private campanaRingElapsed = -1;

  // Progressive lighting (`luz_*`) & 4 constant PointLights
  private emissiveEntries: EmissiveEntry[] = [];
  private fireEmissives: EmissiveEntry[] = [];
  private lightAnchors: TownLightAnchor[] = [];
  private readonly pooledLights: THREE.PointLight[] = [];
  private lightsLit = false;
  private litZonesUpTo = -1; // -1 = none, 0..8 = zones <= litZonesUpTo are ON
  private lightRampElapsed = -1;

  // Trees LOD blocks
  private treeBlocks: TreeLodBlock[] = [];

  // Mission props: fuse template, reusable loose fuse pool, installed fuses on planta, exit beacon
  private fuseTemplate: THREE.Group | null = null;
  private fuseGlowMat: THREE.SpriteMaterial | null = null;
  private readonly looseFusePool: LooseFuseSlot[] = [];
  private readonly installedFuseNodes: THREE.Object3D[] = [];
  private salidaBeaconGroup: THREE.Group | null = null;
  private salidaBeamMat: THREE.MeshBasicMaterial | null = null;
  private salidaRingMat: THREE.MeshBasicMaterial | null = null;
  private salidaOpen = false;
  private portonWorldPos = { x: 0, y: 1.8, z: -150 };
  private iglesiaCampanaWorldPos = {
    x: PUNTO_CAMPANA.x,
    y: PUNTO_CAMPANA.y + 8.5,
    z: PUNTO_CAMPANA.z,
  };

  // Reusable scratch buffers (zero per-frame allocations)
  private readonly _tmpMat = new THREE.Matrix4();
  private readonly _tmpPos = new THREE.Vector3();
  private readonly _tmpQuat = new THREE.Quaternion();
  private readonly _tmpScale = new THREE.Vector3();
  private readonly _upAxis = new THREE.Vector3(0, 1, 0);
  private readonly _nearestIdx = new Int32Array(MAX_TOWN_POINT_LIGHTS);
  private readonly _nearestDistSq = new Float64Array(MAX_TOWN_POINT_LIGHTS);

  constructor() {
    this.group.name = 'valdeluna_town_stage';
    this.group.visible = false;
    this.collision = crearColisionesPueblo();
    this.world = new CollisionWorldAdapter(this.collision, () => false);
  }

  public setRendererCapabilities(
    maxAnisotropy: number,
    shadowsAllowed: boolean,
    isTouchDevice = false,
  ): void {
    this.maxHardwareAnisotropy = Math.max(1, maxAnisotropy);
    this.shadowsAllowed = shadowsAllowed;
    this.isTouchDevice = isTouchDevice;
    this.applyTextureAnisotropy();
  }

  /** Lamparas cercanas que alumbran de verdad. El resto solo se ve prendido. */
  public setLuces(n: number): void {
    for (let i = 0; i < this.pooledLights.length; i++) this.pooledLights[i].visible = i < n;
  }

  public setQuality(quality: QualityLevel): void {
    this.quality = quality;
    this.applyTextureAnisotropy();
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public isNearCabina(pos: THREE.Vector3, radius = 3.0): boolean {
    const r2 = radius * radius;
    for (let i = 0; i < CABINAS.length; i++) {
      const c = CABINAS[i];
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      if (dx * dx + dz * dz <= r2 && Math.abs(pos.y - c.y) <= 2.4) {
        return true;
      }
    }
    return false;
  }

  public async load(onProgress?: (info: TownLoadProgress) => void): Promise<void> {
    if (this.isLoaded) {
      onProgress?.({ progress: 1, label: 'Valdeluna lista' });
      return;
    }

    const loader = new GLTFLoader();
    const textureLoader = new THREE.TextureLoader();

    // 1. Always create the 4 constant non-shadow PointLights first
    this.initPooledLights();
    this.detalle = new DetallePueblo(
      getTownAnisotropy(this.quality, this.maxHardwareAnisotropy),
      this.quality !== 'low',
    );

    // 2. Night sky dome + dark grass ground plane (260 x 280 centered at (0, -63), y = -0.03)
    onProgress?.({ progress: 0.04, label: 'Preparando cielo y suelo de Valdeluna...' });
    this.buildNightSkyDome();

    const sueloUrl = await fetchSueloBosqueUrl();
    if (this.disposed) return;
    const grassTex = await textureLoader.loadAsync(sueloUrl);
    if (this.disposed) {
      grassTex.dispose();
      return;
    }
    grassTex.colorSpace = THREE.SRGBColorSpace;
    grassTex.wrapS = THREE.RepeatWrapping;
    grassTex.wrapT = THREE.RepeatWrapping;
    grassTex.repeat.set(65, 70);
    grassTex.anisotropy = getTownAnisotropy(this.quality, this.maxHardwareAnisotropy);
    grassTex.needsUpdate = true;
    this.ownedTextures.add(grassTex);
    this.trackedTextures.add(grassTex);

    const groundGeo = new THREE.PlaneGeometry(260, 280);
    groundGeo.rotateX(-Math.PI / 2);
    groundGeo.computeBoundingSphere();
    this.ownedGeometries.add(groundGeo);

    const groundMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.96,
      metalness: 0.0,
      // La textura es muy oscura: sin esto el pasto se ve negro, sobre todo en la sombra de los edificios
      emissiveMap: grassTex,
    });
    groundMat.color.setRGB(1.25, 1.75, 1.35);
    groundMat.emissive.setRGB(0.11, 0.15, 0.13);
    this.ownedMaterials.add(groundMat);

    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.name = 'town_ground_grass';
    groundMesh.position.set(0, -0.03, -63);
    groundMesh.receiveShadow = true;
    groundMesh.castShadow = false;
    this.group.add(groundMesh);

    // 3. Group placements by model name
    const placementsByPiece = new Map<PiezaPueblo, ObjetoPueblo[]>();
    for (const obj of OBJETOS_PUEBLO) {
      let arr = placementsByPiece.get(obj.prop);
      if (!arr) {
        arr = [];
        placementsByPiece.set(obj.prop, arr);
      }
      arr.push(obj);
    }

    const pieces = Array.from(placementsByPiece.keys());
    const totalSteps = pieces.length + 2; // pieces + trees + finalize
    let completed = 0;

    // 4. Load each unique prop/fountain model, merge meshes by material, create InstancedMesh
    for (const piece of pieces) {
      if (this.disposed) return;
      onProgress?.({
        progress: 0.08 + (completed / totalSteps) * 0.78,
        label: `Cargando ${piece.replace(/_/g, ' ')}...`,
      });

      const buf = await fetchPieceBuffer(piece);
      if (this.disposed) return;
      const gltf = await loader.parseAsync(buf, '');
      if (this.disposed) return;
      if (!gltf?.scene) {
        throw new Error(`El modelo "${piece}" no contiene escena válida.`);
      }

      const placements = placementsByPiece.get(piece)!;
      this.buildPieceInstances(piece, gltf.scene, placements);

      completed += 1;
    }

    // 5. Load border trees (ARBOLES) from forest3d/naturaleza with _lejos LOD InstancedMesh blocks
    onProgress?.({ progress: 0.88, label: 'Cargando árboles del perímetro...' });
    const natBuf = await fetchNaturalezaBuffer();
    if (this.disposed) return;
    const natGltf = await loader.parseAsync(natBuf, '');
    if (this.disposed) return;
    if (!natGltf?.scene) {
      throw new Error('No se pudo cargar la vegetación del perímetro.');
    }
    this.buildTreeBlocks(natGltf.scene);

    // 5b. Load reusable 'fusible' model for loose fuses, installed fuses on planta, and carried visuals
    onProgress?.({ progress: 0.93, label: 'Preparando fusibles y salida...' });
    await this.loadFuseAndExitVisuals(loader);
    if (this.disposed) return;

    // 6. Collect dynamic PointLight anchors (fires + streetlamps + exit light anchor)
    this.buildLightAnchors();

    // Ensure gate starts strictly CLOSED (both leaves at 0)
    this.ponerPorton(0, true);
    this.moverPalanca(0, true);
    this.ponerLuz(false, true);
    this.ponerFusiblesPuestos(0);
    this.ponerSalidaVisible(false);

    if (this.quality !== 'low') {
      this.matas = new MatasPueblo(this.quality === 'high' ? 1500 : 800);
      this.group.add(this.matas.grupo);
    }

    this.applyTextureAnisotropy();
    this.isLoaded = true;
    onProgress?.({ progress: 1, label: 'Valdeluna lista' });
  }

  private createSoftRadialGlowTexture(
    innerRgba: string,
    midRgba: string,
    outerRgba: string,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
      grad.addColorStop(0, innerRgba);
      grad.addColorStop(0.45, midRgba);
      grad.addColorStop(1, outerRgba);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.ownedTextures.add(tex);
    return tex;
  }

  private async loadFuseAndExitVisuals(loader: GLTFLoader): Promise<void> {
    // Record porton and iglesia world positions for 3D audio
    const portonObj = OBJETOS_PUEBLO.find((o) => o.id === 'porton');
    if (portonObj) {
      this.portonWorldPos = { x: portonObj.x, y: portonObj.y + 1.8, z: portonObj.z };
    }
    const iglesiaObj = OBJETOS_PUEBLO.find((o) => o.id === 'iglesia');
    if (iglesiaObj) {
      this.iglesiaCampanaWorldPos = { x: iglesiaObj.x, y: iglesiaObj.y + 9.0, z: iglesiaObj.z };
    }

    // Load 'fusible' prop template once
    const fuseBuf = await fetchPieceBuffer('fusible');
    if (this.disposed) return;
    const fuseGltf = await loader.parseAsync(fuseBuf, '');
    if (this.disposed) return;

    if (fuseGltf?.scene) {
      const tpl = fuseGltf.scene;
      tpl.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = false;
          child.receiveShadow = true;
          if (child.geometry) {
            this.ownedGeometries.add(child.geometry);
          }
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const m of mats) {
            if (!m) continue;
            this.ownedMaterials.add(m);
            this.registerMaterialTextures(m);
            const std = m as THREE.MeshStandardMaterial;
            if ('emissive' in std && std.emissive) {
              // Subtle warm electrical emissive tint so loose/installed fuses are readable in dark rooms
              if (std.emissive.r === 0 && std.emissive.g === 0 && std.emissive.b === 0) {
                std.emissive.setHex(0x6ad6ff);
                std.emissiveIntensity = 0.28;
              }
            }
          }
        }
      });
      this.fuseTemplate = tpl;
    }

    // Shared soft halo material for loose fuses
    const fuseGlowTex = this.createSoftRadialGlowTexture(
      'rgba(180, 236, 255, 0.72)',
      'rgba(96, 200, 255, 0.24)',
      'rgba(96, 200, 255, 0)',
    );
    this.fuseGlowMat = new THREE.SpriteMaterial({
      map: fuseGlowTex,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ownedMaterials.add(this.fuseGlowMat);

    // Pre-allocate pool of 3 reusable loose fuse rigs (never recreated on pueblo_estado)
    for (let i = 0; i < 3; i++) {
      this.createLooseFusePoolSlot();
    }

    // Mount 3 installed fuse meshes on `planta` at fusible_1, fusible_2, fusible_3 (scale 0.75)
    const plantaObj = OBJETOS_PUEBLO.find((o) => o.id === 'planta');
    if (plantaObj && this.fuseTemplate) {
      const slotNames = ['fusible_1', 'fusible_2', 'fusible_3'] as const;
      for (const slotName of slotNames) {
        const pt = PROP_INFO.planta.puntos[slotName];
        if (!pt) continue;
        const w = localAMundo(plantaObj, pt[0], pt[1], pt[2]);
        const fuseNode = this.cloneFuseForCarry();
        if (!fuseNode) continue;
        fuseNode.name = `planta_${slotName}`;
        fuseNode.position.set(w.x, w.y, w.z);
        fuseNode.rotation.set(0, plantaObj.yaw, 0);
        fuseNode.visible = false;
        this.group.add(fuseNode);
        this.installedFuseNodes.push(fuseNode);
      }
    }

    // Soft exit light beacon at SALIDA (visible once north gate is open)
    const beaconGroup = new THREE.Group();
    beaconGroup.name = 'valdeluna_salida_beacon';
    beaconGroup.position.set(SALIDA.x, SALIDA.y, SALIDA.z);
    beaconGroup.visible = false;

    const ringTex = this.createSoftRadialGlowTexture(
      'rgba(145, 255, 214, 0.55)',
      'rgba(74, 222, 178, 0.22)',
      'rgba(74, 222, 178, 0)',
    );
    const ringGeo = new THREE.PlaneGeometry(SALIDA.radio * 2.1, SALIDA.radio * 2.1);
    ringGeo.rotateX(-Math.PI / 2);
    this.ownedGeometries.add(ringGeo);

    const ringMat = new THREE.MeshBasicMaterial({
      map: ringTex,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.ownedMaterials.add(ringMat);
    this.salidaRingMat = ringMat;

    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.06;
    ringMesh.renderOrder = 4;
    beaconGroup.add(ringMesh);

    const beamGeo = new THREE.CylinderGeometry(1.1, 2.8, 12, 20, 1, true);
    beamGeo.translate(0, 6, 0);
    this.ownedGeometries.add(beamGeo);

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x7ef2cc,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ownedMaterials.add(beamMat);
    this.salidaBeamMat = beamMat;

    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.renderOrder = 4;
    beaconGroup.add(beamMesh);

    this.group.add(beaconGroup);
    this.salidaBeaconGroup = beaconGroup;
  }

  private createLooseFusePoolSlot(): LooseFuseSlot {
    const root = new THREE.Group();
    root.name = `town_loose_fuse_${this.looseFusePool.length}`;
    root.visible = false;

    const mesh = this.cloneFuseForCarry() ?? new THREE.Group();
    mesh.position.set(0, 0.08, 0);
    root.add(mesh);

    const halo = new THREE.Sprite(this.fuseGlowMat ?? undefined);
    halo.scale.set(0.92, 0.92, 1);
    halo.position.set(0, 0.24, 0);
    halo.renderOrder = 4;
    root.add(halo);

    this.group.add(root);
    const slot: LooseFuseSlot = {
      root,
      mesh,
      halo,
      baseY: 0,
      active: false,
      fuseId: '',
    };
    this.looseFusePool.push(slot);
    return slot;
  }

  /**
   * Returns a lightweight clone of the 'fusible' model at scale 0.75 sharing geometries/materials
   * owned by TownStage (caller must detach before TownStage.dispose() and never dispose geometry/material).
   */
  public cloneFuseForCarry(): THREE.Object3D | null {
    if (!this.fuseTemplate) return null;
    const clone = this.fuseTemplate.clone(true);
    clone.scale.setScalar(0.75);
    clone.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = false;
        child.receiveShadow = true;
        child.userData.sharedGeometry = true;
        child.userData.sharedMaterial = true;
      }
    });
    return clone;
  }

  /** Updates pooled loose fuse meshes in-place without allocating new GPU objects. */
  public syncSueltos(sueltos: ReadonlyArray<{ id: string; x: number; y: number; z: number }>): void {
    while (this.looseFusePool.length < sueltos.length) {
      this.createLooseFusePoolSlot();
    }
    for (let i = 0; i < this.looseFusePool.length; i++) {
      const slot = this.looseFusePool[i];
      if (i < sueltos.length) {
        const f = sueltos[i];
        slot.active = true;
        slot.fuseId = f.id;
        slot.baseY = f.y;
        slot.root.position.set(f.x, f.y, f.z);
        slot.root.visible = true;
      } else {
        slot.active = false;
        slot.fuseId = '';
        slot.root.visible = false;
      }
    }
  }

  /** Shows `puestos` installed fuses (0..3) at planta's fusible_1..fusible_3 sockets. */
  public ponerFusiblesPuestos(puestos: number): void {
    for (let i = 0; i < this.installedFuseNodes.length; i++) {
      this.installedFuseNodes[i].visible = i < puestos;
    }
  }

  /** Toggles the soft exit light & beacon at SALIDA once the north gate is open. */
  public ponerSalidaVisible(abierta: boolean): void {
    this.salidaOpen = abierta;
    if (this.salidaBeaconGroup) {
      this.salidaBeaconGroup.visible = abierta;
    }
  }

  public isPortonMoving(): boolean {
    return Math.abs(this.portonTarget - this.portonCurrent) > 0.002;
  }

  public getPortonWorldPos(): { x: number; y: number; z: number } {
    return this.portonWorldPos;
  }

  public getIglesiaCampanaWorldPos(): { x: number; y: number; z: number } {
    return this.iglesiaCampanaWorldPos;
  }

  private registerMaterialTextures(mat: THREE.Material): void {
    const std = mat as THREE.MeshStandardMaterial;
    const candidates = [
      std.map,
      std.normalMap,
      std.roughnessMap,
      std.metalnessMap,
      std.emissiveMap,
      std.alphaMap,
      (mat as THREE.MeshBasicMaterial).map,
    ];
    for (const tex of candidates) {
      if (tex) {
        this.ownedTextures.add(tex);
        this.trackedTextures.add(tex);
      }
    }
  }

  private registerLuzMaterial(
    mat: THREE.Material,
    zone: number,
  ): void {
    if (!mat.name || !mat.name.startsWith('luz_')) return;
    const std = mat as THREE.MeshStandardMaterial;
    if (!('emissiveIntensity' in std)) return;

    const baseIntensity =
      typeof std.emissiveIntensity === 'number' && std.emissiveIntensity > 0.05
        ? std.emissiveIntensity
        : 1.35;
    if (std.emissive && std.emissive.r === 0 && std.emissive.g === 0 && std.emissive.b === 0) {
      std.emissive.copy(std.color);
    }

    const isFire = ALWAYS_LIT_EMISSIVES.has(mat.name);
    const entry: EmissiveEntry = {
      mat: std,
      baseIntensity,
      zone,
      isFire,
      phase: Math.random() * Math.PI * 2,
    };

    if (isFire) {
      std.emissiveIntensity = baseIntensity;
      this.fireEmissives.push(entry);
    } else {
      std.emissiveIntensity = 0;
      this.emissiveEntries.push(entry);
    }
  }

  private buildPieceInstances(
    piece: PiezaPueblo,
    sceneRoot: THREE.Group,
    placements: ObjetoPueblo[],
  ): void {
    sceneRoot.updateMatrixWorld(true);
    // Las hojas de la iglesia abrian hacia adentro y tapaban el arranque de la escalera: ahora abren hacia el atrio
    if (piece === 'iglesia') {
      for (const [hoja, grados] of [['puerta_frente_1_a', -95], ['puerta_frente_1_b', 95]] as const) {
        findNodeInRoot(sceneRoot, hoja)?.rotation.set(0, THREE.MathUtils.degToRad(grados), 0);
      }
      sceneRoot.updateMatrixWorld(true);
    }
    const rootInv = new THREE.Matrix4().copy(sceneRoot.matrixWorld).invert();

    // Determine which node names must be excluded from static merging for this piece
    let excludedNodeNames: ReadonlySet<string> | null = null;
    if (piece === 'porton') excludedNodeNames = ARTICULATED_NODES_BY_OBJ_ID.porton;
    else if (piece === 'planta') excludedNodeNames = ARTICULATED_NODES_BY_OBJ_ID.planta;
    else if (piece === 'iglesia') excludedNodeNames = ARTICULATED_NODES_BY_OBJ_ID.iglesia;

    // Collect static meshes grouped by material
    const staticByMat = new Map<THREE.Material, MeshGeoItem[]>();
    const excludedByMat = new Map<THREE.Material, MeshGeoItem[]>();
    const disposedSourceGeos = new Set<THREE.BufferGeometry>();

    sceneRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const geo = obj.geometry;
      if (!geo) return;

      const isExcluded = excludedNodeNames
        ? isDescendantOfSet(obj, sceneRoot, excludedNodeNames)
        : false;

      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      if (mats.length === 0) return;

      const localMat = new THREE.Matrix4().multiplyMatrices(rootInv, obj.matrixWorld);

      if (isExcluded) {
        // Keep articulated subtree meshes untouched for articulated objects;
        // also record static copy for non-articulated placements (e.g. porton_cementerio).
        for (const m of mats) {
          this.ownedMaterials.add(m);
          this.registerMaterialTextures(m);
        }
        if (piece === 'porton' && placements.some((pl) => pl.id !== 'porton')) {
          const mat = mats[0];
          let bucket = excludedByMat.get(mat);
          if (!bucket) {
            bucket = [];
            excludedByMat.set(mat, bucket);
          }
          bucket.push({ geometry: geo, matrix: localMat });
        }
        return;
      }

      // Single-material mesh (standard glTF primitive)
      const mat = mats[0];
      this.ownedMaterials.add(mat);
      this.registerMaterialTextures(mat);
      let bucket = staticByMat.get(mat);
      if (!bucket) {
        bucket = [];
        staticByMat.set(mat, bucket);
      }
      bucket.push({ geometry: geo, matrix: localMat });
      disposedSourceGeos.add(geo);
    });

    // Special case: split `poste` into 3 spatial bands for its `luz_farol` material so streetlights
    // ripple on progressively across town when power is restored (adds only 2 extra draw calls).
    const isStreetlamp = piece === 'poste';

    // Average placement position for zone assignment on single/grouped models
    let avgX = 0;
    let avgZ = 0;
    for (const pl of placements) {
      avgX += pl.x;
      avgZ += pl.z;
    }
    avgX /= Math.max(1, placements.length);
    avgZ /= Math.max(1, placements.length);
    const defaultZone = computeZoneIndex(avgX, avgZ);

    const castShadow = this.shadowsAllowed && !piece.startsWith('calle_');

    for (const [mat, items] of staticByMat.entries()) {
      const mergedGeo = mergeMaterialGeometries(items);
      if (!mergedGeo) continue;
      this.ownedGeometries.add(mergedGeo);

      if (isStreetlamp && mat.name.startsWith('luz_')) {
        // Split streetlamp bulbs into 3 zone groups (north, center, south)
        const groups: [ObjetoPueblo[], ObjetoPueblo[], ObjetoPueblo[]] = [[], [], []];
        for (const pl of placements) {
          const zBand = pl.z < -90 ? 0 : pl.z < -35 ? 1 : 2;
          groups[zBand].push(pl);
        }
        const bandZones = [1, 4, 7];
        for (let b = 0; b < 3; b++) {
          const bandPlacements = groups[b];
          if (bandPlacements.length === 0) continue;
          const bandMat = b === 0 ? mat : mat.clone();
          this.ownedMaterials.add(bandMat);
          this.registerLuzMaterial(bandMat, bandZones[b]);
          this.addInstancedMesh(mergedGeo, bandMat, bandPlacements, false, false, `${piece}_luz_${b}`);
        }
        continue;
      }

      if (mat.name === 'pueblo') this.detalle?.aplicar(mat, piece);
      else if (mat.name === 'vidrio' && conVelas(piece)) this.detalle?.aplicarVentanas(mat, mergedGeo);
      this.registerLuzMaterial(mat, defaultZone);
      this.addInstancedMesh(mergedGeo, mat, placements, castShadow, true, `${piece}_${mat.name || 'mat'}`);
    }

    // Dispose raw unmerged source geometries from GLTF static meshes
    for (const g of disposedSourceGeos) {
      g.dispose();
    }

    // Mount unmerged articulated nodes for porton, planta, iglesia
    if (excludedNodeNames) {
      for (const pl of placements) {
        const specificNodes = ARTICULATED_NODES_BY_OBJ_ID[pl.id];
        if (!specificNodes) {
          // Non-articulated placement of `porton` (e.g. porton_cementerio): draw its leaves at GLB rest pose
          if (piece === 'porton' && excludedByMat.size > 0) {
            for (const [mat, items] of excludedByMat.entries()) {
              const leafGeo = mergeMaterialGeometries(items);
              if (!leafGeo) continue;
              this.ownedGeometries.add(leafGeo);
              this.addInstancedMesh(leafGeo, mat, [pl], castShadow, true, `${pl.id}_hojas`);
            }
          }
          continue;
        }

        const objGroup = new THREE.Group();
        objGroup.name = `${pl.id}_articulated`;
        objGroup.position.set(pl.x, pl.y, pl.z);
        objGroup.rotation.set(0, pl.yaw, 0);

        for (const nodeName of specificNodes) {
          const node = findNodeInRoot(sceneRoot, nodeName);
          if (!node) continue;

          // Preserve exact parent transform relative to sceneRoot so moverArticulacion pivots accurately
          const wrapper = new THREE.Group();
          wrapper.name = `${pl.id}_${nodeName}_pivot`;
          if (node.parent) {
            const parentRel = new THREE.Matrix4().multiplyMatrices(rootInv, node.parent.matrixWorld);
            parentRel.decompose(wrapper.position, wrapper.quaternion, wrapper.scale);
          }

          node.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              child.castShadow = castShadow;
              child.receiveShadow = true;
              if (child.geometry) {
                this.ownedGeometries.add(child.geometry);
              }
              const ms = Array.isArray(child.material) ? child.material : [child.material];
              for (const m of ms) {
                if (m) {
                  this.ownedMaterials.add(m);
                  this.registerMaterialTextures(m);
                  this.registerLuzMaterial(m, computeZoneIndex(pl.x, pl.z));
                }
              }
            }
          });

          wrapper.add(node);
          objGroup.add(wrapper);

          if (pl.id === 'porton' && nodeName === 'hoja_izq') {
            this.portonIzqNode = node;
            this.portonIzqArt = getArticulation('porton', 'hoja_izq');
          } else if (pl.id === 'porton' && nodeName === 'hoja_der') {
            this.portonDerNode = node;
            this.portonDerArt = getArticulation('porton', 'hoja_der');
          } else if (pl.id === 'planta' && nodeName === 'palanca') {
            this.plantaPalancaNode = node;
            this.plantaPalancaArt = getArticulation('planta', 'palanca');
          } else if (pl.id === 'iglesia' && nodeName === 'campana') {
            this.iglesiaCampanaNode = node;
            this.iglesiaCampanaArt = getArticulation('iglesia', 'campana');
          }
        }

        this.group.add(objGroup);
      }
    }
  }

  private addInstancedMesh(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    placements: ObjetoPueblo[],
    castShadow: boolean,
    receiveShadow: boolean,
    name: string,
  ): THREE.InstancedMesh {
    const im = new THREE.InstancedMesh(geo, mat, placements.length);
    im.name = name;
    im.castShadow = castShadow;
    im.receiveShadow = receiveShadow;
    im.frustumCulled = true;

    for (let i = 0; i < placements.length; i++) {
      const pl = placements[i];
      this._tmpPos.set(pl.x, pl.y, pl.z);
      this._tmpQuat.setFromAxisAngle(this._upAxis, pl.yaw);
      this._tmpScale.set(1, 1, 1);
      this._tmpMat.compose(this._tmpPos, this._tmpQuat, this._tmpScale);
      im.setMatrixAt(i, this._tmpMat);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    this.group.add(im);
    return im;
  }

  private buildTreeBlocks(natScene: THREE.Group): void {
    natScene.updateMatrixWorld(true);

    const foliageHooked = new Set<THREE.Material>();
    const extractMergedModel = (
      child: THREE.Object3D,
    ): Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> => {
      child.updateMatrixWorld(true);
      const childInv = new THREE.Matrix4().copy(child.matrixWorld).invert();
      const byMat = new Map<THREE.Material, MeshGeoItem[]>();

      child.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        if (mats.length === 0) return;
        const mat = mats[0];

        this.ownedMaterials.add(mat);
        this.registerMaterialTextures(mat);

        if (mat.name === 'follaje' && !foliageHooked.has(mat)) {
          foliageHooked.add(mat);
          mat.side = THREE.DoubleSide;
          if (mat.alphaTest <= 0) mat.alphaTest = 0.45;
          prepararFollaje(mat);
        }

        const localMat = new THREE.Matrix4().multiplyMatrices(childInv, obj.matrixWorld);
        let bucket = byMat.get(mat);
        if (!bucket) {
          bucket = [];
          byMat.set(mat, bucket);
        }
        bucket.push({ geometry: obj.geometry, matrix: localMat });
      });

      const out: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> = [];
      for (const [mat, items] of byMat.entries()) {
        const merged = mergeMaterialGeometries(items);
        if (!merged) continue;
        this.ownedGeometries.add(merged);
        out.push({ geometry: merged, material: mat });
      }
      return out;
    };

    const neededTreeModels = new Set<string>();
    for (const p of TOWN_TREE_PROPS) {
      neededTreeModels.add(p);
      neededTreeModels.add(`${p}_lejos`);
    }

    const treeParts = new Map<string, Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }>>();
    for (const child of natScene.children) {
      const name = getOriginalNodeName(child);
      if (neededTreeModels.has(name)) {
        treeParts.set(name, extractMergedModel(child));
      }
    }

    // Dispose raw geometries from naturaleza GLTF (merged geometries are retained in ownedGeometries)
    natScene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry && !this.ownedGeometries.has(obj.geometry)) {
        obj.geometry.dispose();
      }
    });

    // Partition ARBOLES into spatial blocks for distance culling + near/_lejos LOD swaps
    interface RawBlock {
      bx: number;
      bz: number;
      byProp: Map<TownTreeProp, Array<{ x: number; z: number; yaw: number; s: number }>>;
    }
    const blockMap = new Map<string, RawBlock>();

    for (const tree of ARBOLES) {
      const bx = Math.floor(tree.x / TREE_BLOCK_SIZE);
      const bz = Math.floor(tree.z / TREE_BLOCK_SIZE);
      const key = `${bx},${bz}`;
      let b = blockMap.get(key);
      if (!b) {
        b = { bx, bz, byProp: new Map() };
        blockMap.set(key, b);
      }
      let list = b.byProp.get(tree.prop);
      if (!list) {
        list = [];
        b.byProp.set(tree.prop, list);
      }
      list.push(tree);
    }

    const createTreeInstances = (
      parts: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }>,
      items: Array<{ x: number; z: number; yaw: number; s: number }>,
      castShadow: boolean,
    ): THREE.InstancedMesh[] => {
      const out: THREE.InstancedMesh[] = [];
      for (const part of parts) {
        const im = new THREE.InstancedMesh(part.geometry, part.material, items.length);
        im.castShadow = castShadow;
        im.receiveShadow = true;
        im.frustumCulled = true;
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          this._tmpPos.set(item.x, 0, item.z);
          this._tmpQuat.setFromAxisAngle(this._upAxis, item.yaw);
          this._tmpScale.setScalar(item.s);
          this._tmpMat.compose(this._tmpPos, this._tmpQuat, this._tmpScale);
          im.setMatrixAt(i, this._tmpMat);
        }
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        this.group.add(im);
        out.push(im);
      }
      return out;
    };

    for (const raw of blockMap.values()) {
      const block: TreeLodBlock = {
        minX: raw.bx * TREE_BLOCK_SIZE,
        maxX: (raw.bx + 1) * TREE_BLOCK_SIZE,
        minZ: raw.bz * TREE_BLOCK_SIZE,
        maxZ: (raw.bz + 1) * TREE_BLOCK_SIZE,
        nearMeshes: [],
        farMeshes: [],
      };

      for (const [prop, items] of raw.byProp.entries()) {
        const nearParts = treeParts.get(prop);
        const farParts = treeParts.get(`${prop}_lejos`);
        if (nearParts && nearParts.length > 0) {
          block.nearMeshes.push(...createTreeInstances(nearParts, items, this.shadowsAllowed));
        }
        if (farParts && farParts.length > 0) {
          const farMeshes = createTreeInstances(farParts, items, false);
          for (const fm of farMeshes) fm.visible = false;
          block.farMeshes.push(...farMeshes);
        }
      }

      this.treeBlocks.push(block);
    }
  }

  private buildLightAnchors(): void {
    this.lightAnchors = [];
    for (const obj of OBJETOS_PUEBLO) {
      if (obj.prop === 'fogata' || obj.prop === 'barril_fuego') {
        const pt = PROP_INFO[obj.prop].puntos.fuego ?? [0, 0.8, 0];
        const w = localAMundo(obj, pt[0], pt[1] + 0.35, pt[2]);
        this.lightAnchors.push({
          x: w.x,
          y: w.y,
          z: w.z,
          isFire: true,
          zone: 0,
          color: 0xff823a,
          intensity: 11.5,
          distance: 15,
          phase: Math.random() * Math.PI * 2,
        });
      } else if (obj.prop === 'poste') {
        const pt = PROP_INFO.poste.puntos.puntoLuz ?? [0.72, 5.8, 1.45];
        const w = localAMundo(obj, pt[0], pt[1] - 0.15, pt[2]);
        const zBand = obj.z < -90 ? 1 : obj.z < -35 ? 4 : 7;
        this.lightAnchors.push({
          x: w.x,
          y: w.y,
          z: w.z,
          isFire: false,
          zone: zBand,
          color: 0xffd79a,
          intensity: 17.0,
          distance: 22,
          phase: 0,
        });
      }
    }
    // Exit soft light anchor (active only once porton >= 1, uses existing pooled PointLights)
    this.lightAnchors.push({
      x: SALIDA.x,
      y: SALIDA.y + 3.0,
      z: SALIDA.z,
      isFire: false,
      isExit: true,
      zone: 0,
      color: 0x7ef2cc,
      intensity: 18.0,
      distance: 24,
      phase: 0,
    });
  }

  private initPooledLights(): void {
    if (this.pooledLights.length > 0) return;
    for (let i = 0; i < MAX_TOWN_POINT_LIGHTS; i++) {
      const pl = new THREE.PointLight(0xffd79a, 0, 20, 1.6);
      pl.castShadow = false;
      this.group.add(pl);
      this.pooledLights.push(pl);
    }
  }

  private buildNightSkyDome(): void {
    const geo = new THREE.SphereGeometry(120, 32, 20);
    this.ownedGeometries.add(geo);

    const uniforms = { uTime: { value: 0 } };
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

          vec3 horizonCol = vec3(0.039, 0.078, 0.149);
          vec3 midCol     = vec3(0.018, 0.040, 0.088);
          vec3 zenithCol  = vec3(0.008, 0.018, 0.044);
          vec3 col = mix(horizonCol, midCol, smoothstep(0.0, 0.34, elev));
          col = mix(col, zenithCol, smoothstep(0.28, 0.85, elev));

          float skyMask = smoothstep(0.04, 0.24, elev);
          vec2 sphereUv = vec2(atan(dir.z, dir.x) / 6.2831853 + 0.5, acos(clamp(dir.y, -1.0, 1.0)) / 3.1415926);
          float stars =
            starLayer(sphereUv, 95.0, 0.925) * 0.9 +
            starLayer(sphereUv + vec2(0.37, 0.19), 175.0, 0.945) * 0.55;

          vec3 moonDir = normalize(vec3(0.28, 0.48, -0.83));
          float moonDot = max(0.0, dot(dir, moonDir));
          float moonAngle = acos(clamp(moonDot, -1.0, 1.0));
          float moonDisc = smoothstep(0.038, 0.030, moonAngle);
          float maria = fbm(vec2(dot(dir, vec3(0.9, 0.1, 0.3)), dot(dir, vec3(-0.2, 0.85, 0.4))) * 34.0);
          vec3 moonColor = mix(vec3(0.72, 0.78, 0.88), vec3(0.90, 0.94, 0.99), maria);
          float moonHalo = exp(-moonAngle * 7.2) * 0.22 + exp(-moonAngle * 2.5) * 0.065;

          vec2 cloudUv = dir.xz / (elev + 0.24) * 1.45 + vec2(uTime * 0.004, uTime * 0.002);
          float c1 = fbm(cloudUv);
          float c2 = fbm(cloudUv * 2.1 - vec2(uTime * 0.002, 0.0));
          float cloudDensity = smoothstep(0.50, 0.82, c1 * 0.72 + c2 * 0.28) * smoothstep(0.03, 0.26, elev) * (1.0 - smoothstep(0.75, 0.98, elev) * 0.35);
          vec3 cloudCol = vec3(0.06, 0.095, 0.16) + vec3(0.07, 0.09, 0.12) * moonHalo * 2.4;

          col += vec3(0.78, 0.86, 0.98) * stars * skyMask * (1.0 - cloudDensity * 0.72);
          col += vec3(0.46, 0.60, 0.80) * moonHalo;
          col = mix(col, moonColor, moonDisc * (1.0 - cloudDensity * 0.35));
          col = mix(col, cloudCol, cloudDensity * 0.42);

          col = mix(vec3(0.039, 0.078, 0.149), col, smoothstep(-0.08, 0.06, dir.y));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.ownedMaterials.add(mat);

    const dome = new THREE.Mesh(geo, mat);
    dome.name = 'valdeluna_night_sky';
    dome.frustumCulled = false;
    dome.renderOrder = -10;
    this.nightSkyDome = dome;
    this.group.add(dome);
  }

  private applyTextureAnisotropy(): void {
    const aniso = getTownAnisotropy(this.quality, this.maxHardwareAnisotropy);
    for (const tex of this.trackedTextures) {
      if (tex.anisotropy !== aniso) {
        tex.anisotropy = aniso;
        tex.needsUpdate = true;
      }
    }
  }

  // --- Public animation / state hooks (also used by next prompt's mission logic) ---

  /** Opens/closes the north gate (`porton`) with value in [0..1]. Starts closed at 0. */
  public ponerPorton(valor: number, snap = false): void {
    const v = Math.max(0, Math.min(1, valor));
    this.portonTarget = v;
    if (snap) {
      this.portonCurrent = v;
      this.applyPortonPose(v);
    }
  }

  private applyPortonPose(v: number): void {
    if (this.portonIzqNode && this.portonIzqArt) {
      moverArticulacion(this.portonIzqNode, this.portonIzqArt, v * this.portonIzqArt.max);
    }
    if (this.portonDerNode && this.portonDerArt) {
      moverArticulacion(this.portonDerNode, this.portonDerArt, v * this.portonDerArt.min);
    }
  }

  /** Moves the power plant lever (`planta.palanca`) with value in [0..1]. */
  public moverPalanca(valor: number, snap = false): void {
    const v = Math.max(0, Math.min(1, valor));
    this.palancaTarget = v;
    if (snap) {
      this.palancaCurrent = v;
      this.applyPalancaPose(v);
    }
  }

  private applyPalancaPose(v: number): void {
    if (this.plantaPalancaNode && this.plantaPalancaArt) {
      const deg = this.plantaPalancaArt.min + v * (this.plantaPalancaArt.max - this.plantaPalancaArt.min);
      moverArticulacion(this.plantaPalancaNode, this.plantaPalancaArt, deg);
    }
  }

  /** Turns town electricity (`luz_*` materials, excluding fire/candles) ON progressively over 3 s (max 3 steps/sec) or OFF. */
  public ponerLuz(encendida: boolean, snap = false): void {
    this.lightsLit = encendida;
    if (!encendida) {
      this.lightRampElapsed = -1;
      this.litZonesUpTo = -1;
      for (let i = 0; i < this.emissiveEntries.length; i++) {
        this.emissiveEntries[i].mat.emissiveIntensity = 0;
      }
      return;
    }

    if (snap) {
      this.lightRampElapsed = -1;
      this.litZonesUpTo = LIGHT_ZONE_COUNT - 1;
      for (let i = 0; i < this.emissiveEntries.length; i++) {
        const e = this.emissiveEntries[i];
        e.mat.emissiveIntensity = e.baseIntensity;
      }
      return;
    }

    if (this.litZonesUpTo >= LIGHT_ZONE_COUNT - 1) return;
    this.lightRampElapsed = 0;
    this.applyLitZoneStep(0);
  }

  private applyLitZoneStep(upToZone: number): void {
    if (upToZone <= this.litZonesUpTo) return;
    this.litZonesUpTo = Math.min(LIGHT_ZONE_COUNT - 1, upToZone);
    for (let i = 0; i < this.emissiveEntries.length; i++) {
      const e = this.emissiveEntries[i];
      if (e.zone <= this.litZonesUpTo) {
        e.mat.emissiveIntensity = e.baseIntensity;
      }
    }
  }

  /** Swings the church bell (`iglesia.campana`). */
  public sonarCampana(): void {
    this.campanaRingElapsed = 0;
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    reducedMotion: boolean,
  ): void {
    if (!this.isLoaded) return;

    // 1. Night sky dome tracks player & foliage wind uniform updates
    if (this.nightSkyDome) {
      this.nightSkyDome.position.set(playerPos.x, playerPos.y - 4, playerPos.z);
    }
    if (this.nightSkyUniforms && !reducedMotion) {
      this.nightSkyUniforms.uTime.value = elapsed;
    }
    if (reducedMotion) {
      VIENTO.fuerza.value = 0;
    } else {
      VIENTO.fuerza.value = 1.0;
      VIENTO.tiempo.value += dt;
    }

    if (this.matas) {
      this.matas.grupo.visible = this.quality !== 'low';
      if (this.matas.grupo.visible) this.matas.actualizar(playerPos.x, playerPos.z);
    }
    if (this.detalle) {
      this.detalle.uniformes.uLuz.value = (this.litZonesUpTo + 1) / LIGHT_ZONE_COUNT;
      if (!reducedMotion) this.detalle.uniformes.uTiempo.value = elapsed;
    }

    // 2. Progressive lighting ramp (3 s total, 9 zones = 3 changes/sec)
    if (this.lightsLit && this.lightRampElapsed >= 0) {
      this.lightRampElapsed += dt;
      const step = Math.min(
        LIGHT_ZONE_COUNT - 1,
        Math.floor((this.lightRampElapsed / LIGHT_RAMP_DURATION_SEC) * LIGHT_ZONE_COUNT),
      );
      this.applyLitZoneStep(step);
      if (this.lightRampElapsed >= LIGHT_RAMP_DURATION_SEC) {
        this.applyLitZoneStep(LIGHT_ZONE_COUNT - 1);
        this.lightRampElapsed = -1;
      }
    }

    // 3. Smooth articulated animations (porton, palanca, campana)
    if (Math.abs(this.portonTarget - this.portonCurrent) > 0.0005) {
      if (reducedMotion) {
        this.portonCurrent = this.portonTarget;
      } else {
        const diff = this.portonTarget - this.portonCurrent;
        this.portonCurrent += diff * Math.min(1, dt * 4.5);
        if (Math.abs(this.portonTarget - this.portonCurrent) < 0.002) {
          this.portonCurrent = this.portonTarget;
        }
      }
      this.applyPortonPose(this.portonCurrent);
    }

    if (Math.abs(this.palancaTarget - this.palancaCurrent) > 0.0005) {
      if (reducedMotion) {
        this.palancaCurrent = this.palancaTarget;
      } else {
        const diff = this.palancaTarget - this.palancaCurrent;
        this.palancaCurrent += diff * Math.min(1, dt * 7.0);
        if (Math.abs(this.palancaTarget - this.palancaCurrent) < 0.002) {
          this.palancaCurrent = this.palancaTarget;
        }
      }
      this.applyPalancaPose(this.palancaCurrent);
    }

    if (this.campanaRingElapsed >= 0 && this.iglesiaCampanaNode && this.iglesiaCampanaArt) {
      this.campanaRingElapsed += dt;
      if (reducedMotion || this.campanaRingElapsed >= 5.5) {
        this.campanaRingElapsed = -1;
        moverArticulacion(this.iglesiaCampanaNode, this.iglesiaCampanaArt, 0);
      } else {
        const swingDeg =
          38 * Math.sin(this.campanaRingElapsed * 7.2) * Math.exp(-this.campanaRingElapsed * 0.55);
        moverArticulacion(this.iglesiaCampanaNode, this.iglesiaCampanaArt, swingDeg);
      }
    }

    // 4. Subtle fire/candle emissive flicker
    if (!reducedMotion && this.fireEmissives.length > 0) {
      for (let i = 0; i < this.fireEmissives.length; i++) {
        const f = this.fireEmissives[i];
        const flicker = 0.88 + 0.12 * Math.sin(elapsed * 8.5 + f.phase) * Math.cos(elapsed * 5.1 + f.phase);
        f.mat.emissiveIntensity = f.baseIntensity * flicker;
      }
    }

    // 4a. Neones viejos: cada uno baja un momento cada varios segundos (muy por debajo de 3 destellos por segundo)
    if (!reducedMotion && this.litZonesUpTo >= 0) {
      for (let i = 0; i < this.emissiveEntries.length; i++) {
        const e = this.emissiveEntries[i];
        if (e.zone > this.litZonesUpTo || !NEONES.has(e.mat.name)) continue;
        const ciclo = (elapsed + e.phase * 2.3) % (4.5 + e.phase);
        e.mat.emissiveIntensity = e.baseIntensity * (ciclo < 0.35 ? 0.3 : 1);
      }
    }

    // 4b. Gentle pulse for loose fuses & exit beacon
    if (this.looseFusePool.length > 0) {
      for (let i = 0; i < this.looseFusePool.length; i++) {
        const slot = this.looseFusePool[i];
        if (!slot.active) continue;
        if (reducedMotion) {
          slot.mesh.position.y = 0.08;
          slot.halo.scale.set(0.92, 0.92, 1);
        } else {
          const phase = elapsed * 2.4 + i * 1.7;
          slot.mesh.position.y = 0.08 + Math.sin(phase) * 0.035;
          slot.mesh.rotation.y = elapsed * 0.85 + i * 1.1;
          const s = 0.86 + Math.sin(phase * 1.3) * 0.1;
          slot.halo.scale.set(s, s, 1);
        }
      }
    }
    if (this.salidaOpen && this.salidaBeamMat && this.salidaRingMat) {
      const pulse = reducedMotion ? 1.0 : 0.85 + 0.15 * Math.sin(elapsed * 2.1);
      this.salidaBeamMat.opacity = 0.12 * pulse;
      this.salidaRingMat.opacity = 0.72 * pulse;
    }

    // 5. Distance culling & near/_lejos LOD swaps for perimeter trees
    const preset = getQualityPreset(this.quality, this.isTouchDevice);
    const maxDist = Math.max(98, preset.drawDistance);
    const lodSwitchDist = preset.lodSwitchDist;
    const shadowCastDist = preset.shadowCastDist;
    const px = playerPos.x;
    const pz = playerPos.z;

    for (let i = 0; i < this.treeBlocks.length; i++) {
      const block = this.treeBlocks[i];
      const d = distPointToAABB2D(px, pz, block.minX, block.maxX, block.minZ, block.maxZ);
      const visible = d <= maxDist;
      const useFar = d > lodSwitchDist;
      const castNearShadow = this.shadowsAllowed && d <= shadowCastDist && !useFar;

      for (let j = 0; j < block.nearMeshes.length; j++) {
        const m = block.nearMeshes[j];
        m.visible = visible && !useFar;
        m.castShadow = castNearShadow;
      }
      for (let j = 0; j < block.farMeshes.length; j++) {
        block.farMeshes[j].visible = visible && useFar;
      }
    }

    // 6. Position the 4 constant non-shadow PointLights on the 4 nearest active fires/streetlamps/exit
    for (let i = 0; i < MAX_TOWN_POINT_LIGHTS; i++) {
      this._nearestIdx[i] = -1;
      this._nearestDistSq[i] = Infinity;
    }

    for (let i = 0; i < this.lightAnchors.length; i++) {
      const a = this.lightAnchors[i];
      if (a.isExit) {
        if (!this.salidaOpen) continue;
      } else if (!a.isFire && a.zone > this.litZonesUpTo) {
        continue;
      }
      const dx = a.x - px;
      const dz = a.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 > 68 * 68) continue;

      if (d2 < this._nearestDistSq[MAX_TOWN_POINT_LIGHTS - 1]) {
        let slot = MAX_TOWN_POINT_LIGHTS - 1;
        while (slot > 0 && d2 < this._nearestDistSq[slot - 1]) {
          this._nearestDistSq[slot] = this._nearestDistSq[slot - 1];
          this._nearestIdx[slot] = this._nearestIdx[slot - 1];
          slot--;
        }
        this._nearestDistSq[slot] = d2;
        this._nearestIdx[slot] = i;
      }
    }

    for (let i = 0; i < MAX_TOWN_POINT_LIGHTS; i++) {
      const pl = this.pooledLights[i];
      const idx = this._nearestIdx[i];
      if (idx < 0) {
        pl.intensity = 0;
        continue;
      }
      const a = this.lightAnchors[idx];
      pl.position.set(a.x, a.y, a.z);
      pl.color.setHex(a.color);
      pl.distance = a.distance;
      const fireMod =
        a.isFire && !reducedMotion
          ? 0.86 + 0.14 * Math.sin(elapsed * 9.3 + a.phase) * Math.cos(elapsed * 4.7 + a.phase)
          : 1.0;
      pl.intensity = a.intensity * fireMod;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.isLoaded = false;
    this.detalle?.dispose();
    this.detalle = null;
    this.matas?.dispose();
    this.matas = null;

    for (const geo of this.ownedGeometries) geo.dispose();
    this.ownedGeometries.clear();

    for (const mat of this.ownedMaterials) mat.dispose();
    this.ownedMaterials.clear();

    for (const tex of this.ownedTextures) tex.dispose();
    this.ownedTextures.clear();
    this.trackedTextures.clear();

    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }

    this.pooledLights.length = 0;
    this.emissiveEntries.length = 0;
    this.fireEmissives.length = 0;
    this.lightAnchors.length = 0;
    this.treeBlocks.length = 0;
    this.looseFusePool.length = 0;
    this.installedFuseNodes.length = 0;
    this.fuseTemplate = null;
    this.fuseGlowMat = null;
    this.salidaBeaconGroup = null;
    this.salidaBeamMat = null;
    this.salidaRingMat = null;
    this.salidaOpen = false;
    this.nightSkyDome = null;
    this.nightSkyUniforms = null;
    this.portonIzqNode = null;
    this.portonDerNode = null;
    this.plantaPalancaNode = null;
    this.iglesiaCampanaNode = null;
    clearTownBufferCache();
  }
}
