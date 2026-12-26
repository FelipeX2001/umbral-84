import * as THREE from 'three';
import {
  ExtractedMeshPart,
  findAllNodesByOriginalName,
  findNodeByOriginalName,
  LoadedForestAssets,
  loadForest3DAssets,
} from '../assets/forestAssetLoader';
import {
  ARROYO,
  arroyoZ,
  crearColisiones,
  distanciaSendero,
  enAgua,
  generarVegetacion,
  HUECO_PISCINA,
  INICIO,
  LAGO,
  MAPA,
  OBJETOS,
  PORTAL,
  puntoDe,
  terreno,
} from '../assets/forest3d/forestLayout';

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
import { EnemySpawnConfig, Postura, QualityLevel } from '../types';
import {
  ActiveCheckpoint,
  ActiveEnemyTrailInput,
  ActivePickup,
  PacingUpdateOutput,
} from './level2Forest';
import { CircleObstacle } from './terrain';
import { CollisionWorldAdapter, WorldAdapter } from './worldAdapter';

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
const LOD_SWITCH_DIST = 28;
const SHADOW_CAST_DIST = 28;
const MAX_POOLED_LIGHTS = 4;

const NATURAL_SET = new Set<string>(NATURALES);
const LOD_TREE_SET = new Set<string>(CON_VERSION_LEJOS);
const INSTANCED_OBJECT_PROPS = new Set<PropName>(['risco', 'zarza']);
const PLANT_PROPS = new Set<PropName>(['arbusto', 'helecho', 'pasto_alto', 'hongos', 'zarza']);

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
      return { color: 0x7dd3fc, intensity: 4.2, distance: 12, emissiveIntensity: 2.2, flickerKind: 'tv' };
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
      return { color: 0x38bdf8, intensity: 3.6, distance: 10, emissiveIntensity: 2.2, flickerKind: 'tv' };
    case 'luz_cristales':
      return { color: 0x67e8f9, intensity: 5.4, distance: 16, emissiveIntensity: 2.3, flickerKind: 'crystal' };
    case 'luz_runas':
      return { color: 0x60a5fa, intensity: 9.0, distance: 22, emissiveIntensity: 2.8, flickerKind: 'crystal' };
    case 'luz_corazon':
    case 'venas':
      return { color: 0xf43f5e, intensity: 4.8, distance: 14, emissiveIntensity: 2.1, flickerKind: 'crystal' };
    case 'luz_hongos':
      return { color: 0x34d399, intensity: 3.4, distance: 11, emissiveIntensity: 1.9, flickerKind: 'crystal' };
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
export class Level2OtherSideScene {
  public readonly group = new THREE.Group();
  public readonly obstacles: CircleObstacle[] = [];
  public readonly pickups: ActivePickup[] = [];
  public readonly checkpoints: ActiveCheckpoint[] = [];
  public readonly enemySpawns: EnemySpawnConfig[] = [];
  public readonly playerStart = new THREE.Vector3(INICIO.x, INICIO.y, INICIO.z);
  public readonly playerStartYaw = INICIO.yaw;
  public readonly portalPosition = new THREE.Vector3(PORTAL.x, PORTAL.y, PORTAL.z);

  public readonly vegetation: ReturnType<typeof generarVegetacion>;
  public readonly collision: WorldCollision;
  public readonly world: WorldAdapter;

  public readonly doors: DoorController[] = [];
  public readonly hidingSpots: HidingSpotController[] = [];
  public ladder: LadderController | null = null;
  public isLoaded = false;

  private assets: LoadedForestAssets | null = null;
  private quality: QualityLevel = 'medium';
  private maxHardwareAnisotropy = 8;
  private shadowsAllowed = true;

  private terrainChunks: TerrainChunkEntry[] = [];
  private instancedBlocks: InstancedBlock[] = [];
  private occluders: OccluderEntry[] = [];
  private lampAnchors: LampAnchor[] = [];
  private pooledLights: THREE.PointLight[] = [];
  private waterMat: THREE.MeshStandardMaterial | null = null;
  private nightSkyDome: THREE.Mesh | null = null;
  private nightSkyUniforms: { uTime: { value: number } } | null = null;
  private indoorZones: THREE.Box3[] = [];
  private ownGeometries: THREE.BufferGeometry[] = [];
  private ownMaterials: THREE.Material[] = [];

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
    this.collision = crearColisiones(this.vegetation);
    this.world = new CollisionWorldAdapter(this.collision, enAgua);
    this.group.visible = false;
  }

  public setRendererCapabilities(maxAnisotropy: number, shadowsAllowed: boolean): void {
    this.maxHardwareAnisotropy = Math.max(1, maxAnisotropy);
    this.shadowsAllowed = shadowsAllowed;
    this.assets?.setAnisotropy(this.quality, this.maxHardwareAnisotropy);
  }

  public async load(onProgress?: (info: Level2OtherSideLoadProgress) => void): Promise<void> {
    if (this.isLoaded) {
      onProgress?.({ progress: 1, label: 'Mapa listo' });
      return;
    }

    // Load only the non-natural props actually referenced in OBJETOS (skips unused casa_ruina etc.)
    const requiredNonNaturalProps: PropName[] = [];
    const seen = new Set<PropName>();
    for (const obj of OBJETOS) {
      if (!NATURAL_SET.has(obj.prop) && !seen.has(obj.prop)) {
        seen.add(obj.prop);
        requiredNonNaturalProps.push(obj.prop);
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

    onProgress?.({ progress: 0.97, label: 'Instanciando bosque y rocas...' });
    this.buildInstancedBlocks(this.assets);

    this.initPooledLights();

    // Exploration test mode setup:
    // 1) Back door of the house starts open (collision + visual rest pose)
    this.collision.cerrarPuerta('casa', 'puerta_atras', false);
    // 2) Portal barrier disabled & visually lowered 2.8 m so the portal can be reached
    this.collision.activar('barrera', false);

    this.isLoaded = true;
    onProgress?.({ progress: 1, label: 'Mapa listo' });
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
    const geo = new THREE.SphereGeometry(240, 32, 20);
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

      // 1. Barrier test mode: lower node 'barrera' by 2.8 m
      if (obj.id === 'barrera') {
        const barreraNode = findNodeByOriginalName(instance, 'barrera');
        if (barreraNode) {
          barreraNode.position.y -= 2.8;
          barreraNode.updateMatrixWorld(true);
        }
      }

      // 2. Doors with bloqueo (house/cabin doors) AND furniture doors (puerta_ropero, puerta_armario)
      if (info?.articulaciones) {
        for (const art of info.articulaciones) {
          const isFurniture = art.nodo === 'puerta_ropero' || art.nodo === 'puerta_armario';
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

      // 4. Indoor camera pull-in zones (house, cabin, radio shack, cave)
      if (
        obj.prop === 'casa_piscina' ||
        obj.prop === 'cabana' ||
        obj.prop === 'caseta_radio' ||
        obj.prop === 'cueva'
      ) {
        const b = new THREE.Box3().setFromObject(instance);
        b.expandByScalar(-0.2);
        this.indoorZones.push(b);
      }

      // 5. Roof / 2nd-floor dynamic occluders (only hidden when actually blocking 3P view)
      if (
        obj.prop === 'casa_piscina' ||
        obj.prop === 'cabana' ||
        obj.prop === 'caseta_radio' ||
        obj.prop === 'cueva'
      ) {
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
          const lampNodes = findAllNodesByOriginalName(instance, luzName);
          const style = getLampStyle(luzName);
          for (const lampNode of lampNodes) {
            lampNode.traverse((c) => {
              if (!(c instanceof THREE.Mesh)) return;
              const mats = Array.isArray(c.material) ? c.material : c.material ? [c.material] : [];
              for (const m of mats) {
                if (m instanceof THREE.MeshStandardMaterial && !boostedEmissiveMats.has(m)) {
                  boostedEmissiveMats.add(m);
                  if (m.emissive.getHex() === 0x000000) {
                    m.emissive.setHex(style.color);
                  }
                  m.emissiveIntensity = Math.max(m.emissiveIntensity, style.emissiveIntensity);
                }
              }
            });

            const box = new THREE.Box3().setFromObject(lampNode);
            const pos = box.isEmpty()
              ? lampNode.getWorldPosition(new THREE.Vector3())
              : box.getCenter(new THREE.Vector3());

            this.lampAnchors.push({
              position: pos,
              color: style.color,
              intensity: style.intensity,
              distance: style.distance,
              flickerKind: style.flickerKind,
              phase: pos.x * 0.73 + pos.z * 0.41,
            });
          }
        }
      }
    }

    this.group.add(propsGroup);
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
    for (const obj of OBJETOS) {
      if (INSTANCED_OBJECT_PROPS.has(obj.prop)) {
        addEntry(obj.prop, obj.x, obj.y, obj.z, obj.yaw, 1);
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
        const nearParts = assets.naturalParts.get(prop);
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

  public setQuality(quality: QualityLevel): void {
    this.quality = quality;
    this.assets?.setAnisotropy(quality, this.maxHardwareAnisotropy);
  }

  private getMaxDrawDistance(): number {
    if (this.quality === 'high') return 65;
    if (this.quality === 'medium') return 50;
    return 38;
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

    // 3. Animate doors smoothly
    this.updateDoors(dt);

    // 4. Distance culling & LOD swaps across 32 m blocks and terrain chunks
    const maxDist = this.getMaxDrawDistance();
    const plantDist = maxDist * 0.5;
    const terrainMaxDist = maxDist + 28;
    const px = playerPos.x;
    const pz = playerPos.z;

    for (let i = 0; i < this.terrainChunks.length; i++) {
      const chunk = this.terrainChunks[i];
      const d = distPointToAABB2D(px, pz, chunk.minX, chunk.maxX, chunk.minZ, chunk.maxZ);
      chunk.mesh.visible = d <= terrainMaxDist;
    }

    for (let i = 0; i < this.instancedBlocks.length; i++) {
      const block = this.instancedBlocks[i];
      const d = distPointToAABB2D(px, pz, block.minX, block.maxX, block.minZ, block.maxZ);

      const showPlants = d <= plantDist;
      for (let j = 0; j < block.plants.length; j++) {
        block.plants[j].visible = showPlants;
      }

      const showSolid = d <= maxDist;
      const castNearShadow = this.shadowsAllowed && d <= SHADOW_CAST_DIST;
      for (let j = 0; j < block.solidProps.length; j++) {
        const m = block.solidProps[j];
        m.visible = showSolid;
        m.castShadow = castNearShadow;
      }

      const useFarLod = d > LOD_SWITCH_DIST;
      for (let j = 0; j < block.nearLodTrees.length; j++) {
        const m = block.nearLodTrees[j];
        m.visible = showSolid && !useFarLod;
        m.castShadow = castNearShadow && !useFarLod;
      }
      for (let j = 0; j < block.farLodTrees.length; j++) {
        block.farLodTrees[j].visible = showSolid && useFarLod;
      }
    }

    // 5. Move fixed pool of 4 real PointLights onto the 4 nearest lamps (zero add/remove!)
    if (this.pooledLights.length > 0 && this.lampAnchors.length > 0) {
      const topIndices: number[] = [-1, -1, -1, -1];
      const topDists: number[] = [Infinity, Infinity, Infinity, Infinity];
      const maxLampRangeSq = 38 * 38;

      for (let i = 0; i < this.lampAnchors.length; i++) {
        const a = this.lampAnchors[i];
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
            flicker = 0.88 + Math.sin(elapsed * 14.0 + anchor.phase) * 0.12;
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
    this.pooledLights.length = 0;
    this.doors.length = 0;
    this.hidingSpots.length = 0;
    this.nightSkyDome = null;
    this.nightSkyUniforms = null;
    this.group.clear();
  }
}
