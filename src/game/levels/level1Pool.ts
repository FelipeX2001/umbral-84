import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  CharacterLibrary,
  CharacterRig,
  disposeCharacterRig,
  resetCharacterRigPose,
  setCharacterRigCastShadow,
} from '../assets/characterLibrary';
import { extractTemplateParts } from '../assets/forestAssetLoader';
import { getMonsterBuffer } from '../assets/monsters3d/monsterData';
import { PROP_INFO } from '../assets/forest3d/forestPropInfo';
import { JARDIN } from '../assets/prologue3d/prologoLayout';
import {
  createSoftSporeMaterial,
  enhancePoolCausticsMaterial,
  enhancePoolWaterMaterial,
  PoolCausticsUniforms,
  PoolWaterUniforms,
  setSoftSporeOpacity,
  setSoftSporePixelRatio,
} from '../assets/fxShaders';
import { ProceduralTextureSet } from '../assets/textures';
import { CAT_ROSTER, CatModelId, getAllyCatId, getCatProfile } from '../characters';
import { QualityLevel } from '../types';

function createLightConcreteTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#d6cfc3';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    const v = 192 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${v}, ${v - 4}, ${v - 11})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  ctx.strokeStyle = 'rgba(130, 122, 110, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 126, 126);
  ctx.strokeRect(129, 129, 126, 126);
  ctx.strokeRect(129, 1, 126, 126);
  ctx.strokeRect(1, 129, 126, 126);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 12);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createDayPoolTilesTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c8eef5';
  ctx.fillRect(0, 0, 256, 256);
  const tile = 32;
  for (let y = 0; y < 256; y += tile) {
    for (let x = 0; x < 256; x += tile) {
      const jitter = Math.floor((Math.random() - 0.5) * 16);
      ctx.fillStyle = `rgb(${56 + jitter}, ${182 + jitter}, ${208 + jitter})`;
      ctx.fillRect(x + 2, y + 2, tile - 3, tile - 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 4);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createTowelTexture(stripeA: string, stripeB: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const stripes = 8;
  const h = canvas.height / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeA : stripeB;
    ctx.fillRect(0, i * h, 128, h);
  }
  ctx.fillStyle = accent;
  ctx.fillRect(0, 14, 128, 10);
  ctx.fillRect(0, 232, 128, 10);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBeachBallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const colors = ['#e11d48', '#f8fafc', '#2563eb', '#f8fafc', '#f59e0b', '#f8fafc'];
  const segW = canvas.width / colors.length;
  for (let i = 0; i < colors.length; i++) {
    ctx.fillStyle = colors[i];
    ctx.fillRect(i * segW, 0, segW + 1, 128);
  }
  // Polar caps
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 16);
  ctx.fillRect(0, 112, 256, 16);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAbyssStainTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 1)');
  grad.addColorStop(0.62, 'rgba(2, 4, 8, 0.98)');
  grad.addColorStop(0.84, 'rgba(4, 9, 16, 0.72)');
  grad.addColorStop(1.0, 'rgba(4, 9, 16, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftCloudTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  const puffs: [number, number, number, number][] = [
    [76, 74, 46, 0.55],
    [116, 56, 56, 0.72],
    [164, 62, 50, 0.65],
    [198, 78, 36, 0.48],
    [54, 82, 32, 0.42],
    [136, 76, 54, 0.58],
  ];
  for (const [cx, cy, r, alpha] of puffs) {
    const grad = ctx.createRadialGradient(cx, cy - r * 0.12, r * 0.08, cx, cy, r);
    grad.addColorStop(0.0, `rgba(255, 253, 248, ${alpha})`);
    grad.addColorStop(0.55, `rgba(240, 248, 255, ${alpha * 0.55})`);
    grad.addColorStop(1.0, 'rgba(218, 236, 252, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function isForestTreeSpotBlocked(x: number, z: number): boolean {
  // Garden fence perimeter (JARDIN) + 2.5 m margin so no tree grows inside or clips the fence
  if (
    x > JARDIN.x0 - 2.5 &&
    x < JARDIN.x1 + 2.5 &&
    z > JARDIN.z0 - 2.5 &&
    z < JARDIN.z1 + 2.5
  ) {
    return true;
  }
  // Pool + concrete deck footprint
  if (Math.abs(x) < 14.5 && Math.abs(z) < 16.0) return true;
  // casa_piscina at (0, 0, -23), GLB footprint ~ 14.02 x 14.43 + generous branch margin (front yard kept open)
  if (Math.abs(x) < 11.8 && z > -34.5 && z < -12.0) return true;
  // South camera corridor (character select & intro wide shots)
  if (Math.abs(x) < 10.5 && z > 11.0 && z < 23.0) return true;
  // East/West intro camera orbit clearance
  if (Math.abs(x) < 15.8 && z > -7.5 && z < 13.0) return true;
  return false;
}

export type IntroDemonClip = 'bajo_agua' | 'emerger' | 'agarrar';

export interface IntroCatActor {
  catId: CatModelId;
  name: string;
  isCaptured: boolean;
  container: THREE.Group;
  rig: CharacterRig;
}

export function buildSinglePlayerIntroCast(selectedCatId: CatModelId): {
  catIds: CatModelId[];
  capturedCatId: CatModelId;
} {
  const allyId = getAllyCatId(selectedCatId);
  const third =
    CAT_ROSTER.find((c) => c.id !== selectedCatId && c.id !== allyId)?.id ?? 'gato_blanco';
  return {
    catIds: [selectedCatId, allyId, third],
    capturedCatId: selectedCatId,
  };
}

export class Level1PoolScene {
  public readonly group = new THREE.Group();
  public readonly swimContainer = new THREE.Group();
  public readonly introActorsGroup = new THREE.Group();
  public protagonist: CharacterRig;
  public introCast: IntroCatActor[] = [];
  public readonly demonRoot = new THREE.Group();
  public demonMaxLocalY = 2.85;

  public readonly poolLights: THREE.PointLight[] = [];
  public readonly poolBulbMats: THREE.MeshStandardMaterial[] = [];
  public readonly emergencyLight: THREE.PointLight;
  public readonly emergencyBulbMat: THREE.MeshStandardMaterial;
  public readonly underWaterLight: THREE.PointLight;
  public readonly waterMat: THREE.MeshStandardMaterial;

  // Daytime summer props exposed for intro choreography
  public readonly summerPropsGroup = new THREE.Group();
  public readonly rideFloatie = new THREE.Group();
  public readonly spareFloatie = new THREE.Group();
  public readonly beachBall: THREE.Mesh;
  public readonly radioProp = new THREE.Group();

  public readonly waterSurfaceY = -0.22;
  public readonly ladderWorldPos = new THREE.Vector3(-4.95, 0, -4.6);

  private readonly library: CharacterLibrary;
  private readonly contactShadowTex: THREE.Texture;
  private catId: CatModelId;
  private readonly castByCatId = new Map<CatModelId, IntroCatActor>();

  private readonly lawnMat: THREE.MeshStandardMaterial;
  private readonly deckMat: THREE.MeshStandardMaterial;
  private readonly shackWallMat: THREE.MeshStandardMaterial;
  private readonly shackRoofMat: THREE.MeshStandardMaterial;
  private readonly nightConcreteDeckTex: THREE.Texture;
  private readonly dayConcreteDeckTex: THREE.CanvasTexture;
  private readonly nightPoolTilesTex: THREE.Texture;
  private readonly dayPoolTilesTex: THREE.CanvasTexture;
  private readonly waterMesh: THREE.Mesh;
  private readonly waterGeo: THREE.PlaneGeometry;
  private readonly waterBasePositions: Float32Array;
  private readonly tileWallMat: THREE.MeshStandardMaterial;
  private readonly poolFloorMat: THREE.MeshStandardMaterial;
  private readonly poolFloorMesh: THREE.Mesh;
  private readonly defaultPoolFloorGeo: THREE.PlaneGeometry;
  private prologuePoolFloorHoleGeo: THREE.ShapeGeometry | null = null;
  private prologuePortalHoleActive = false;
  private readonly abyssBoxGroup = new THREE.Group();
  private readonly abyssStainMesh: THREE.Mesh;
  private readonly abyssStainMat: THREE.MeshBasicMaterial;
  private readonly radioLedMat: THREE.MeshStandardMaterial;
  private readonly dayCloudsGroup = new THREE.Group();

  private readonly shackGroup: THREE.Group;
  private readonly shackBodyMesh: THREE.Mesh;
  private readonly shackRoofMesh: THREE.Mesh;
  private readonly emergFixtureMesh: THREE.Mesh;
  private readonly savedEmergencyLight = {
    saved: false,
    color: new THREE.Color(0xdc2626),
    position: new THREE.Vector3(2.1, 2.35, 0.6),
    distance: 18,
    intensity: 0.2,
    decay: 1.5,
  };
  private readonly savedUnderwaterLight = {
    saved: false,
    color: new THREE.Color(0x22d3ee),
    position: new THREE.Vector3(0, -1.4, -2),
    distance: 16,
    intensity: 5.5,
    decay: 1.5,
  };
  private waterStill = false;

  // Real forest trees (InstancedMesh) & pool house (casa_piscina) behind pool
  private readonly forestEnvGroup = new THREE.Group();
  private readonly titleObstructionGroup = new THREE.Group();
  private readonly houseWarmLightMats: THREE.MeshStandardMaterial[] = [];
  private readonly houseTvLightMats: THREE.MeshStandardMaterial[] = [];
  private readonly houseWindowMats: THREE.MeshStandardMaterial[] = [];
  private houseSceneRoot: THREE.Object3D | null = null;
  private readonly houseTitleMatPairs: Array<{
    mesh: THREE.Mesh;
    origMat: THREE.Material | THREE.Material[];
    titleMat: THREE.Material | THREE.Material[];
  }> = [];
  private readonly houseTitleTvMats: THREE.MeshStandardMaterial[] = [];
  private titleCoverMode = false;
  private forestAssetsLoaded = false;
  private forestAssetsPromise: Promise<void> | null = null;
  private introLoadProgress = 0;
  private introLoadLabel = 'Cargando entorno...';
  private readonly introLoadListeners = new Set<(progress: number, label: string) => void>();
  private windUniformRef: { value: number } | null = null;
  private readonly ownTextures: THREE.Texture[] = [];

  private readonly spores: THREE.Points;
  private readonly sporePositions: Float32Array;
  private readonly sporeCount = 260;

  private readonly waterUniforms: PoolWaterUniforms;
  private readonly wallCausticUniforms: PoolCausticsUniforms;
  private readonly floorCausticUniforms: PoolCausticsUniforms;
  private waterDarkness = 0;
  private avgLampFactor = 1.0;
  private daylightActive = false;

  private readonly _colorTealNight = new THREE.Color(0x0b4c6b);
  private readonly _colorTurquoiseDay = new THREE.Color(0x09b8d4);
  private readonly _colorTurquoiseEmissive = new THREE.Color(0x045d72);
  private readonly _colorAbyss = new THREE.Color(0x02040a);
  private readonly _colorWhite = new THREE.Color(0xffffff);
  private readonly _colorVoid = new THREE.Color(0x000000);
  private readonly _colorWallDark = new THREE.Color(0x162231);
  private readonly _colorWindowNightEmissive = new THREE.Color(0xffc878);

  // Animated intro demon (loaded via GLTFLoader + SkeletonUtils.clone + AnimationMixer)
  private demonSourceScene: THREE.Object3D | null = null;
  private demonSourceAnimations: THREE.AnimationClip[] = [];
  private demonModel: THREE.Object3D | null = null;
  private demonSkinnedMeshes: THREE.SkinnedMesh[] = [];
  private demonMixer: THREE.AnimationMixer | null = null;
  private demonActions: Partial<Record<IntroDemonClip, THREE.AnimationAction>> = {};
  private demonCurrentClip: IntroDemonClip | null = null;
  private demonPendingClip: IntroDemonClip = 'bajo_agua';
  private demonEyeMats: THREE.MeshStandardMaterial[] = [];
  private demonHeartMats: THREE.MeshStandardMaterial[] = [];
  private readonly _demonTempBox = new THREE.Box3();
  private readonly _demonMeshBox = new THREE.Box3();
  private readonly _colorTitleTvBlue = new THREE.Color(0x52a8ff);
  private readonly _colorTitleWallDark = new THREE.Color(0x040914);

  constructor(
    textures: ProceduralTextureSet,
    library: CharacterLibrary,
    initialCatId: CatModelId,
  ) {
    this.library = library;
    this.contactShadowTex = textures.contactShadow;
    this.catId = initialCatId;
    this.nightConcreteDeckTex = textures.concreteDeck;
    this.nightPoolTilesTex = textures.poolTiles;

    const aniso = Math.max(1, textures.concreteDeck.anisotropy || 4);
    this.dayConcreteDeckTex = createLightConcreteTexture(aniso);
    this.dayPoolTilesTex = createDayPoolTilesTexture(aniso);
    this.ownTextures.push(this.dayConcreteDeckTex, this.dayPoolTilesTex);

    // Ground surrounding the pool deck with a rectangular cutout for the deck & basin
    const lawnShape = new THREE.Shape();
    lawnShape.moveTo(-85, -85);
    lawnShape.lineTo(85, -85);
    lawnShape.lineTo(85, 85);
    lawnShape.lineTo(-85, 85);
    lawnShape.closePath();

    // Hole matches the 24x28 concrete deck (slightly inset by 0.2m so there is no hairline seam)
    const deckHole = new THREE.Path();
    deckHole.moveTo(-11.8, -13.8);
    deckHole.lineTo(-11.8, 13.8);
    deckHole.lineTo(11.8, 13.8);
    deckHole.lineTo(11.8, -13.8);
    deckHole.closePath();
    lawnShape.holes.push(deckHole);

    const lawnGeo = new THREE.ShapeGeometry(lawnShape);
    lawnGeo.rotateX(-Math.PI / 2);
    this.lawnMat = new THREE.MeshStandardMaterial({
      color: 0x0b141e,
      roughness: 0.94,
      metalness: 0.02,
    });
    const lawn = new THREE.Mesh(lawnGeo, this.lawnMat);
    lawn.position.y = -0.04;
    lawn.receiveShadow = true;
    this.group.add(lawn);

    // Concrete pool deck (4 strips framing the 10x16 pool basin cutout)
    this.deckMat = new THREE.MeshStandardMaterial({
      map: this.nightConcreteDeckTex,
      roughness: 0.55,
      metalness: 0.08,
    });
    const deckNorth = new THREE.Mesh(new THREE.BoxGeometry(24, 0.3, 6), this.deckMat);
    deckNorth.position.set(0, -0.15, -11);
    deckNorth.receiveShadow = true;
    const deckSouth = new THREE.Mesh(new THREE.BoxGeometry(24, 0.3, 6), this.deckMat);
    deckSouth.position.set(0, -0.15, 11);
    deckSouth.receiveShadow = true;
    const deckWest = new THREE.Mesh(new THREE.BoxGeometry(7, 0.3, 16), this.deckMat);
    deckWest.position.set(-8.5, -0.15, 0);
    deckWest.receiveShadow = true;
    const deckEast = new THREE.Mesh(new THREE.BoxGeometry(7, 0.3, 16), this.deckMat);
    deckEast.position.set(8.5, -0.15, 0);
    deckEast.receiveShadow = true;
    this.group.add(deckNorth, deckSouth, deckWest, deckEast);

    // Tiled pool basin walls & separate floor material (so the floor can turn into a pure black void)
    this.tileWallMat = new THREE.MeshStandardMaterial({
      map: this.nightPoolTilesTex,
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.1,
    });
    this.poolFloorMat = new THREE.MeshStandardMaterial({
      map: this.nightPoolTilesTex,
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.1,
    });

    this.wallCausticUniforms = enhancePoolCausticsMaterial(this.tileWallMat, 'umbral84_pool_wall_caustics_v1');
    this.floorCausticUniforms = enhancePoolCausticsMaterial(this.poolFloorMat, 'umbral84_pool_floor_caustics_v1');

    this.defaultPoolFloorGeo = new THREE.PlaneGeometry(10, 16);
    this.poolFloorMesh = new THREE.Mesh(this.defaultPoolFloorGeo, this.poolFloorMat);
    this.poolFloorMesh.rotation.x = -Math.PI / 2;
    this.poolFloorMesh.position.y = -2.4;
    this.poolFloorMesh.receiveShadow = true;
    const wallN = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), this.tileWallMat);
    wallN.position.set(0, -1.15, -8);
    wallN.receiveShadow = true;
    const wallS = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), this.tileWallMat);
    wallS.rotation.y = Math.PI;
    wallS.position.set(0, -1.15, 8);
    wallS.receiveShadow = true;
    const wallW = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.5), this.tileWallMat);
    wallW.rotation.y = Math.PI / 2;
    wallW.position.set(-5, -1.15, 0);
    wallW.receiveShadow = true;
    const wallE = new THREE.Mesh(new THREE.PlaneGeometry(16, 2.5), this.tileWallMat);
    wallE.rotation.y = -Math.PI / 2;
    wallE.position.set(5, -1.15, 0);
    wallE.receiveShadow = true;
    this.group.add(this.poolFloorMesh, wallN, wallS, wallW, wallE);

    // Unlit pure-black abyss box beneath the pool floor (10 x 16 m, y = -2.4 to y = -7.0)
    // Shown strictly when the pool floor is hidden so the sky color never leaks through the water
    const abyssMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      side: THREE.DoubleSide,
      fog: false,
    });
    const shaftH = 4.64; // y = -2.36 down to -7.0 (slight top overlap prevents any seam with walls)
    const shaftCenterY = -4.68;
    const abyssBottom = new THREE.Mesh(new THREE.PlaneGeometry(10.08, 16.08), abyssMat);
    abyssBottom.rotation.x = -Math.PI / 2;
    abyssBottom.position.set(0, -7.0, 0);
    const abyssN = new THREE.Mesh(new THREE.PlaneGeometry(10.08, shaftH), abyssMat);
    abyssN.position.set(0, shaftCenterY, -8.02);
    const abyssS = new THREE.Mesh(new THREE.PlaneGeometry(10.08, shaftH), abyssMat);
    abyssS.rotation.y = Math.PI;
    abyssS.position.set(0, shaftCenterY, 8.02);
    const abyssW = new THREE.Mesh(new THREE.PlaneGeometry(16.08, shaftH), abyssMat);
    abyssW.rotation.y = Math.PI / 2;
    abyssW.position.set(-5.02, shaftCenterY, 0);
    const abyssE = new THREE.Mesh(new THREE.PlaneGeometry(16.08, shaftH), abyssMat);
    abyssE.rotation.y = -Math.PI / 2;
    abyssE.position.set(5.02, shaftCenterY, 0);
    this.abyssBoxGroup.add(abyssBottom, abyssN, abyssS, abyssW, abyssE);
    this.abyssBoxGroup.visible = false;
    this.group.add(this.abyssBoxGroup);

    // Spreading black abyss stain/hole sitting just above pool floor (used in daytime intro Shots 2-5)
    const abyssTex = createAbyssStainTexture();
    this.ownTextures.push(abyssTex);
    this.abyssStainMat = new THREE.MeshBasicMaterial({
      map: abyssTex,
      color: 0x000000,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.abyssStainMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.abyssStainMat);
    this.abyssStainMesh.rotation.x = -Math.PI / 2;
    this.abyssStainMesh.position.set(0, -2.37, 0.2);
    this.abyssStainMesh.visible = false;
    this.group.add(this.abyssStainMesh);

    // Animated PBR water surface (DoubleSide so it is visible from below in the underwater shot)
    this.waterGeo = new THREE.PlaneGeometry(10, 16, 32, 42);
    this.waterGeo.rotateX(-Math.PI / 2);
    this.waterBasePositions = new Float32Array(this.waterGeo.attributes.position.array);
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x0b4c6b,
      roughness: 0.14,
      metalness: 0.25,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.waterUniforms = enhancePoolWaterMaterial(this.waterMat);
    this.waterMesh = new THREE.Mesh(this.waterGeo, this.waterMat);
    this.waterMesh.position.y = this.waterSurfaceY;
    this.waterMesh.receiveShadow = true;
    this.group.add(this.waterMesh);

    // Underwater pool lamp
    this.underWaterLight = new THREE.PointLight(0x22d3ee, 5.5, 16, 1.5);
    this.underWaterLight.position.set(0, -1.4, -2);
    this.group.add(this.underWaterLight);

    // Diving board (composite 4-part)
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.9 });
    const boardMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65, metalness: 0.05 });
    const divingGroup = new THREE.Group();
    divingGroup.position.set(0, 0, -9.2);
    const dBase = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, 1.1), chromeMat);
    dBase.position.y = 0.175;
    dBase.castShadow = true;
    dBase.receiveShadow = true;
    const dPlank = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.09, 2.8), boardMat);
    dPlank.position.set(0, 0.42, 0.9);
    dPlank.castShadow = true;
    dPlank.receiveShadow = true;
    const dRailL = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 8), chromeMat);
    dRailL.position.set(-0.34, 0.72, -0.2);
    dRailL.castShadow = true;
    const dRailR = dRailL.clone();
    dRailR.position.x = 0.34;
    divingGroup.add(dBase, dPlank, dRailL, dRailR);
    this.group.add(divingGroup);

    // Container for obstacles hidden ONLY on the title cover (ladder, light poles, shack)
    this.group.add(this.titleObstructionGroup);

    // Chrome ladder on west-north edge (x = -4.95, z = -4.6) — clear of all intro cameras
    const ladder = new THREE.Group();
    ladder.position.copy(this.ladderWorldPos);
    ladder.rotation.y = Math.PI;
    for (let s = -1; s <= 1; s += 2) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 8), chromeMat);
      rail.position.set(0.12, -0.2, s * 0.28);
      rail.castShadow = true;
      ladder.add(rail);
    }
    for (let r = 0; r < 4; r++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.56), chromeMat);
      step.position.set(0.08, -0.35 - r * 0.35, 0);
      ladder.add(step);
    }
    this.titleObstructionGroup.add(ladder);

    // 4 Flickering 1980s pool lamp poles pushed to outer deck corners so no intro shot is blocked
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.72 });
    const poleCoords: [number, number][] = [
      [-8.4, -8.8],
      [8.4, -8.8],
      [-8.6, 9.4],
      [8.6, 9.4],
    ];
    poleCoords.forEach(([px, pz]) => {
      const poleGroup = new THREE.Group();
      poleGroup.position.set(px, 0, pz);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 5.2, 8), poleMat);
      shaft.position.y = 2.6;
      shaft.castShadow = true;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.08), poleMat);
      arm.position.set(px < 0 ? 0.5 : -0.5, 5.1, 0);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.14, 0.36), poleMat);
      hood.position.set(px < 0 ? 0.95 : -0.95, 5.02, 0);
      const bulbMat = new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x7dd3fc,
        emissiveIntensity: 2.6,
        roughness: 0.2,
      });
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.26), bulbMat);
      bulb.position.set(px < 0 ? 0.95 : -0.95, 4.94, 0);
      const pLight = new THREE.PointLight(0x93c5fd, 7.5, 22, 1.6);
      pLight.position.set(px < 0 ? 0.95 : -0.95, 4.75, 0);
      poleGroup.add(shaft, arm, hood, bulb, pLight);
      this.titleObstructionGroup.add(poleGroup);
      this.poolLights.push(pLight);
      this.poolBulbMats.push(bulbMat);
    });

    // Lifeguard shack with red emergency lamp (keep shackGroup visible so emergencyLight never recompiles shaders)
    this.shackGroup = new THREE.Group();
    this.shackGroup.position.set(-9.5, 0, -2.5);
    this.shackWallMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.08 });
    this.shackRoofMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72, metalness: 0.25 });
    this.shackBodyMesh = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 4.2), this.shackWallMat);
    this.shackBodyMesh.position.y = 1.4;
    this.shackBodyMesh.castShadow = true;
    this.shackBodyMesh.receiveShadow = true;
    this.shackRoofMesh = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.28, 4.8), this.shackRoofMat);
    this.shackRoofMesh.position.y = 2.94;
    this.shackRoofMesh.castShadow = true;
    this.emergencyBulbMat = new THREE.MeshStandardMaterial({
      color: 0x450a0a,
      emissive: 0xdc2626,
      emissiveIntensity: 0.2,
      roughness: 0.2,
    });
    this.emergFixtureMesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), this.emergencyBulbMat);
    this.emergFixtureMesh.position.set(1.75, 2.35, 0.6);
    this.emergencyLight = new THREE.PointLight(0xdc2626, 0.2, 18, 1.5);
    this.emergencyLight.position.set(2.1, 2.35, 0.6);
    this.shackGroup.add(this.shackBodyMesh, this.shackRoofMesh, this.emergFixtureMesh, this.emergencyLight);
    this.titleObstructionGroup.add(this.shackGroup);

    // Container for forest trees (InstancedMesh) + pool house behind pool (loaded async via loadIntroAssets)
    this.group.add(this.forestEnvGroup);

    // Soft summer sky clouds (shown only during daytime intro, high above house & treeline)
    this.buildDayClouds();
    this.dayCloudsGroup.visible = false;
    this.group.add(this.dayCloudsGroup);

    // Daytime summer props (flotadores, toallas, pelota de playa, radio pequeña)
    const { beachBall, radioLedMat } = this.buildSummerProps();
    this.beachBall = beachBall;
    this.radioLedMat = radioLedMat;
    this.resetSummerProps();
    this.summerPropsGroup.visible = false;
    this.group.add(this.summerPropsGroup);

    // Intro cast container (2-5 cats; single-player defaults to 3 cats with selectedCatId captured)
    this.group.add(this.introActorsGroup);
    this.protagonist = this.library.createCatRig(initialCatId, textures.contactShadow, {
      withBat: false,
      showFlashlight: false,
    });
    this.protagonist.contactShadow.visible = false;
    this.swimContainer.add(this.protagonist.root);
    this.introActorsGroup.add(this.swimContainer);
    this.castByCatId.set(initialCatId, {
      catId: initialCatId,
      name: getCatProfile(initialCatId).name,
      isCaptured: true,
      container: this.swimContainer,
      rig: this.protagonist,
    });
    const initialCast = buildSinglePlayerIntroCast(initialCatId);
    this.setIntroCast(initialCast.catIds, initialCast.capturedCatId);

    // Animated dark-dimension demon container (strictly hidden until Shot 3)
    this.demonRoot.visible = false;
    this.group.add(this.demonRoot);

    // Rising dimensional ash / mist particles (clamped screen size + near-camera fade)
    const sporeCount = this.sporeCount;
    this.sporePositions = new Float32Array(sporeCount * 3);
    for (let i = 0; i < sporeCount; i++) {
      this.sporePositions[i * 3] = (Math.random() - 0.5) * 20;
      this.sporePositions[i * 3 + 1] = Math.random() * 6.5 - 0.4;
      this.sporePositions[i * 3 + 2] = (Math.random() - 0.5) * 24;
    }
    const sporeGeo = new THREE.BufferGeometry();
    sporeGeo.setAttribute('position', new THREE.BufferAttribute(this.sporePositions, 3));
    const sporeMat = createSoftSporeMaterial({
      map: textures.sporeParticle,
      color: 0xc2e7ff,
      size: 0.22,
      opacity: 0,
      maxPointSize: 14.0,
      nearFadeStart: 0.9,
      nearFadeEnd: 2.8,
      farFadeStart: 22.0,
      farFadeEnd: 38.0,
    });
    this.spores = new THREE.Points(sporeGeo, sporeMat);
    this.group.add(this.spores);

    this.reset();
  }

  private buildSummerProps(): { beachBall: THREE.Mesh; radioLedMat: THREE.MeshStandardMaterial } {
    // 1. Flotador principal (coral-rojo brillante) para que un gato flote encima
    const floatRingGeo = new THREE.TorusGeometry(0.56, 0.19, 12, 24);
    floatRingGeo.rotateX(Math.PI / 2);
    const coralFloatMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      roughness: 0.32,
      metalness: 0.04,
    });
    const whiteBandMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.35,
      metalness: 0.02,
    });
    const rideMain = new THREE.Mesh(floatRingGeo, coralFloatMat);
    rideMain.castShadow = true;
    rideMain.receiveShadow = true;
    const stripeGeo = new THREE.TorusGeometry(0.56, 0.195, 10, 6, Math.PI * 0.22);
    stripeGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const band = new THREE.Mesh(stripeGeo, whiteBandMat);
      band.rotation.y = (i * Math.PI) / 2;
      band.castShadow = true;
      band.receiveShadow = true;
      this.rideFloatie.add(band);
    }
    this.rideFloatie.add(rideMain);
    this.summerPropsGroup.add(this.rideFloatie);

    // 2. Segundo flotador amarillo sol descansando cerca del borde oeste
    const yellowFloatMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.34,
      metalness: 0.04,
    });
    const spareMain = new THREE.Mesh(floatRingGeo, yellowFloatMat);
    spareMain.scale.setScalar(0.88);
    spareMain.castShadow = true;
    spareMain.receiveShadow = true;
    this.spareFloatie.add(spareMain);
    this.summerPropsGroup.add(this.spareFloatie);

    // 3. Tres toallas retro con rayas sobre el concreto
    const towelGeo = new THREE.BoxGeometry(1.05, 0.024, 1.88);
    const towelSpecs: { x: number; z: number; rotY: number; a: string; b: string; accent: string }[] = [
      { x: 6.8, z: -1.4, rotY: 0.08, a: '#ef4444', b: '#fef3c7', accent: '#1d4ed8' },
      { x: 7.4, z: 3.4, rotY: -0.14, a: '#0ea5e9', b: '#f8fafc', accent: '#f59e0b' },
      { x: -6.7, z: 3.2, rotY: 0.22, a: '#f59e0b', b: '#ecfeff', accent: '#0f766e' },
    ];
    for (const spec of towelSpecs) {
      const tex = createTowelTexture(spec.a, spec.b, spec.accent);
      this.ownTextures.push(tex);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.92,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const towel = new THREE.Mesh(towelGeo, mat);
      towel.position.set(spec.x, 0.014, spec.z);
      towel.rotation.y = spec.rotY;
      towel.receiveShadow = true;
      this.summerPropsGroup.add(towel);
    }

    // 4. Pelota de playa clásica de 6 gajos flotando en el agua
    const ballTex = createBeachBallTexture();
    this.ownTextures.push(ballTex);
    const ballMat = new THREE.MeshStandardMaterial({
      map: ballTex,
      roughness: 0.28,
      metalness: 0.04,
    });
    const beachBall = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), ballMat);
    beachBall.castShadow = true;
    beachBall.receiveShadow = true;
    this.summerPropsGroup.add(beachBall);

    // 5. Radio portátil ochentera (geometría sencilla de 6 piezas) sobre el borde este junto a las toallas
    const radioBodyMat = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.62, metalness: 0.22 });
    const radioMetalMat = new THREE.MeshStandardMaterial({ color: 0xb8c2cc, roughness: 0.3, metalness: 0.8 });
    const speakerMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.85, metalness: 0.1 });
    const dialMat = new THREE.MeshStandardMaterial({ color: 0xd9e8dc, roughness: 0.38, metalness: 0.1 });
    const radioLedMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.75,
      roughness: 0.25,
    });

    const rBody = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.26, 0.18), radioBodyMat);
    rBody.position.y = 0.13;
    rBody.castShadow = true;
    rBody.receiveShadow = true;

    const rHandle = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.032, 0.032), radioMetalMat);
    rHandle.position.set(0, 0.31, 0);
    const rPostL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.03), radioMetalMat);
    rPostL.position.set(-0.195, 0.28, 0);
    const rPostR = rPostL.clone();
    rPostR.position.x = 0.195;

    const speakerGeo = new THREE.CylinderGeometry(0.082, 0.082, 0.018, 12);
    speakerGeo.rotateX(Math.PI / 2);
    const spkL = new THREE.Mesh(speakerGeo, speakerMat);
    spkL.position.set(-0.165, 0.125, 0.09);
    const spkR = new THREE.Mesh(speakerGeo, speakerMat);
    spkR.position.set(0.165, 0.125, 0.09);

    const dial = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.055, 0.012), dialMat);
    dial.position.set(0, 0.175, 0.09);

    const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), radioLedMat);
    led.position.set(0.055, 0.105, 0.092);

    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.007, 0.44, 6), radioMetalMat);
    antenna.position.set(-0.22, 0.43, -0.05);
    antenna.rotation.z = 0.32;

    this.radioProp.add(rBody, rHandle, rPostL, rPostR, spkL, spkR, dial, led, antenna);
    this.summerPropsGroup.add(this.radioProp);

    return { beachBall, radioLedMat };
  }

  private buildDayClouds(): void {
    const cloudTex = createSoftCloudTexture();
    this.ownTextures.push(cloudTex);
    const cloudMat = new THREE.MeshBasicMaterial({
      map: cloudTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
      fog: true,
      side: THREE.DoubleSide,
    });

    // High, soft summer clouds arcing across the sky well above casa_piscina & treeline
    const specs: { angle: number; dist: number; y: number; w: number; h: number }[] = [
      { angle: -Math.PI * 0.50, dist: 82, y: 27, w: 30, h: 14 },
      { angle: -Math.PI * 0.66, dist: 76, y: 24, w: 26, h: 12 },
      { angle: -Math.PI * 0.34, dist: 78, y: 25, w: 28, h: 13 },
      { angle: -Math.PI * 0.82, dist: 74, y: 23, w: 24, h: 11 },
      { angle: -Math.PI * 0.18, dist: 74, y: 24, w: 25, h: 12 },
      { angle: -Math.PI * 0.58, dist: 94, y: 34, w: 34, h: 15 },
      { angle: -Math.PI * 0.42, dist: 92, y: 32, w: 32, h: 14 },
      { angle: -Math.PI * 0.96, dist: 80, y: 25, w: 26, h: 12 },
      { angle: -Math.PI * 0.04, dist: 80, y: 26, w: 26, h: 12 },
      { angle: Math.PI * 0.16, dist: 82, y: 27, w: 24, h: 11 },
      { angle: Math.PI * 0.84, dist: 82, y: 26, w: 24, h: 11 },
      { angle: Math.PI * 0.42, dist: 86, y: 29, w: 28, h: 13 },
      { angle: Math.PI * 0.60, dist: 86, y: 28, w: 28, h: 13 },
    ];
    for (const s of specs) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), cloudMat);
      plane.position.set(Math.cos(s.angle) * s.dist, s.y, Math.sin(s.angle) * s.dist - 6);
      plane.lookAt(0, s.y - 4, -6);
      this.dayCloudsGroup.add(plane);
    }
  }

  public applyHouseLightingState(): void {
    if (this.daylightActive) {
      for (const m of this.houseWarmLightMats) {
        m.emissiveIntensity = 0;
      }
      for (const m of this.houseTvLightMats) {
        m.emissiveIntensity = 0;
      }
      for (const m of this.houseWindowMats) {
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      }
    } else {
      // Soft warm interior glow & softly lit windows for night title cover & character selector
      for (const m of this.houseWarmLightMats) {
        m.emissiveIntensity = 0.72;
      }
      for (const m of this.houseTvLightMats) {
        m.emissiveIntensity = 0.22;
      }
      for (const m of this.houseWindowMats) {
        m.emissive.copy(this._colorWindowNightEmissive);
        m.emissiveIntensity = 0.45;
      }
    }
  }

  /**
   * Softly illuminates ONLY the original casa_piscina interior materials (luz_sala, luz_cocina,
   * luz_cuartos, luz_tele) during the multiplayer prologue without triggering bloom (< 1.15)
   * and without ever touching the title-cover cloned material sets.
   */
  public setPrologueHouseLights(powered: boolean, multiplier = 1): void {
    const f = powered ? THREE.MathUtils.clamp(multiplier, 0, 1) : 0;
    for (const m of this.houseWarmLightMats) {
      m.emissiveIntensity = 0.62 * f;
    }
    for (const m of this.houseTvLightMats) {
      m.emissiveIntensity = 0.48 * f;
    }
  }

  public resetSummerProps(): void {
    this.fondoBajo.clear();
    this.rideFloatie.position.set(-2.35, this.waterSurfaceY + 0.05, 1.45);
    this.rideFloatie.rotation.set(0, 0.4, 0);
    this.spareFloatie.position.set(-6.15, 0.16, -5.1);
    this.spareFloatie.rotation.set(0, -0.6, 0);
    this.beachBall.position.set(1.75, this.waterSurfaceY + 0.18, -1.35);
    this.beachBall.rotation.set(0, 0, 0);
    this.radioProp.position.set(5.95, 0, -0.35);
    this.radioProp.rotation.set(0, -Math.PI * 0.42, 0);
    this.radioLedMat.emissiveIntensity = 0.75;
  }

  public setRadioLed(intensity: number): void {
    this.radioLedMat.emissiveIntensity = intensity;
  }

  public isIntroAssetsLoaded(): boolean {
    return this.forestAssetsLoaded;
  }

  private emitIntroLoadProgress(progress: number, label: string): void {
    this.introLoadProgress = THREE.MathUtils.clamp(progress, 0, 1);
    this.introLoadLabel = label;
    for (const cb of this.introLoadListeners) {
      cb(this.introLoadProgress, this.introLoadLabel);
    }
  }

  /**
   * Loads casa_ruina at (0, 0, -23) (no rotation), InstancedMesh forest trees
   * (pino_alto, pino_joven, roble_viejo), and the animated demonio GLB.
   * Safe to call multiple times (idempotent promise with shared progress listeners).
   */
  public loadIntroAssets(
    quality: QualityLevel,
    maxAnisotropy = 4,
    onProgress?: (progress: number, label: string) => void,
  ): Promise<void> {
    if (this.forestAssetsLoaded) {
      onProgress?.(1, 'Escena lista');
      return Promise.resolve();
    }
    if (onProgress) {
      this.introLoadListeners.add(onProgress);
      onProgress(Math.max(0.05, this.introLoadProgress), this.introLoadLabel);
    }
    if (this.forestAssetsPromise) {
      return this.forestAssetsPromise.finally(() => {
        if (onProgress) this.introLoadListeners.delete(onProgress);
      });
    }

    this.emitIntroLoadProgress(0.08, 'Cargando casa, árboles y criatura...');
    this.forestAssetsPromise = this.doLoadIntroAssets(quality, maxAnisotropy)
      .then(() => {
        this.forestAssetsLoaded = true;
        this.emitIntroLoadProgress(1, 'Escena lista');
      })
      .catch((err) => {
        this.forestAssetsPromise = null;
        console.warn('[Level1PoolScene] Error cargando casa_ruina/árboles/demonio:', err);
      })
      .finally(() => {
        this.introLoadListeners.clear();
      });
    return this.forestAssetsPromise;
  }

  private async doLoadIntroAssets(quality: QualityLevel, maxAnisotropy: number): Promise<void> {
    const loader = new GLTFLoader();
    const aniso = Math.max(1, Math.min(quality === 'high' ? 8 : quality === 'medium' ? 4 : 1, maxAnisotropy));

    const [{ getNaturalezaBuffer, prepararFollaje, VIENTO }, { getPropBuffer }] = await Promise.all([
      import('../assets/forest3d/naturaleza'),
      import('../assets/forest3d/forestProps'),
    ]);
    this.windUniformRef = VIENTO.tiempo;
    this.emitIntroLoadProgress(0.22, 'Descargando modelos de la piscina...');

    const foliageHooked = new Set<THREE.Material>();
    const configureMaterials = (root: THREE.Object3D): void => {
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        for (const mat of mats) {
          const std = mat as THREE.MeshStandardMaterial;
          for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.alphaMap]) {
            if (tex && tex.anisotropy !== aniso) {
              tex.anisotropy = aniso;
              tex.needsUpdate = true;
            }
          }
          if (mat.name === 'follaje' && !foliageHooked.has(mat)) {
            foliageHooked.add(mat);
            mat.side = THREE.DoubleSide;
            if (mat.alphaTest <= 0) mat.alphaTest = 0.45;
            prepararFollaje(mat);
          }
        }
      });
    };

    // 1. Load pool house (casa_piscina), forest nature pack, and intro demon GLB in parallel
    let doneCount = 0;
    const bumpBuf = (label: string) => {
      doneCount += 1;
      this.emitIntroLoadProgress(0.22 + (doneCount / 3) * 0.36, label);
    };
    const [houseBuf, natBuf, demonBuf] = await Promise.all([
      getPropBuffer('casa_piscina').then((b) => {
        bumpBuf('Descomprimiendo casa...');
        return b;
      }),
      getNaturalezaBuffer().then((b) => {
        bumpBuf('Descomprimiendo bosque...');
        return b;
      }),
      getMonsterBuffer('demonio').then((b) => {
        bumpBuf('Descomprimiendo criatura...');
        return b;
      }),
    ]);

    this.emitIntroLoadProgress(0.62, 'Construyendo entorno 3D...');
    const [houseGltf, natGltf, demonGltf] = await Promise.all([
      loader.parseAsync(houseBuf, ''),
      loader.parseAsync(natBuf, ''),
      loader.parseAsync(demonBuf, ''),
    ]);

    this.emitIntroLoadProgress(0.84, 'Preparando animaciones...');
    if (demonGltf?.scene) {
      this.demonSourceScene = demonGltf.scene;
      this.demonSourceAnimations = demonGltf.animations || [];
      this.setupIntroDemon(demonGltf.scene, demonGltf.animations, aniso);
    }

    if (houseGltf?.scene) {
      configureMaterials(houseGltf.scene);
      houseGltf.scene.position.set(0, 0, -23);
      houseGltf.scene.rotation.set(0, 0, 0);
      this.houseSceneRoot = houseGltf.scene;
      this.houseTitleMatPairs.length = 0;
      this.houseTitleTvMats.length = 0;
      const titleCloneCache = new Map<THREE.Material, THREE.Material>();
      const coolHouseTint = new THREE.Color(0.58, 0.72, 1.0);
      const getTitleClone = (mat: THREE.Material): THREE.Material => {
        const hit = titleCloneCache.get(mat);
        if (hit) return hit;
        const mName = (mat.name || '').toLowerCase();
        if (mat instanceof THREE.MeshStandardMaterial) {
          const cloned = mat.clone();
          if (mName === 'luz_tele') {
            cloned.color.setHex(0x1e4068);
            cloned.emissive.copy(this._colorTitleTvBlue);
            cloned.emissiveIntensity = 0.72;
            cloned.toneMapped = true;
            this.houseTitleTvMats.push(cloned);
          } else if (
            mName === 'luz_sala' ||
            mName === 'luz_cocina' ||
            mName === 'luz_cuartos' ||
            mName === 'vidrio'
          ) {
            cloned.emissive.setHex(0x000000);
            cloned.emissiveIntensity = 0;
            cloned.color.setHex(mName === 'vidrio' ? 0x040812 : 0x060910);
            cloned.roughness = 0.85;
          } else {
            // Darken ALL facade/roof/trim materials to 0.32x with cool night-blue tint
            cloned.color.multiplyScalar(0.32).multiply(coolHouseTint);
            cloned.emissive.setHex(0x000000);
            cloned.emissiveIntensity = 0;
            cloned.roughness = Math.max(0.72, cloned.roughness);
            cloned.metalness = Math.min(0.12, cloned.metalness);
          }
          titleCloneCache.set(mat, cloned);
          return cloned;
        }
        return mat;
      };

      const seenHouseMats = new Set<THREE.Material>();
      houseGltf.scene.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const mats = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
        let isGlass = false;
        for (const mat of mats) {
          const matName = (mat.name || '').toLowerCase();
          if (mat instanceof THREE.MeshStandardMaterial && !seenHouseMats.has(mat)) {
            seenHouseMats.add(mat);
            if (matName === 'luz_sala' || matName === 'luz_cocina' || matName === 'luz_cuartos') {
              this.houseWarmLightMats.push(mat);
            } else if (matName === 'luz_tele') {
              this.houseTvLightMats.push(mat);
            } else if (matName === 'vidrio') {
              this.houseWindowMats.push(mat);
              isGlass = true;
            }
          } else if (matName === 'vidrio') {
            isGlass = true;
          }
        }
        // Clone ALL mesh materials in title cover so original intro/prologue materials remain untouched
        if (child.material) {
          const titleMat = Array.isArray(child.material)
            ? child.material.map(getTitleClone)
            : getTitleClone(child.material);
          this.houseTitleMatPairs.push({ mesh: child, origMat: child.material, titleMat });
        }
        child.castShadow = !isGlass;
        child.receiveShadow = true;
      });
      this.applyHouseLightingState();
      this.applyTitleHouseMaterials();
      this.forestEnvGroup.add(houseGltf.scene);
    }

    // 2. Build InstancedMesh forest perimeter (3 rings including distant skyline) using pino_alto, pino_joven & roble_viejo
    if (natGltf?.scene) {
      configureMaterials(natGltf.scene);
      natGltf.scene.updateMatrixWorld(true);

      const templateParts = new Map<string, ReturnType<typeof extractTemplateParts>>();
      const wanted = new Set(['pino_alto', 'pino_joven', 'roble_viejo']);
      for (const child of natGltf.scene.children) {
        const name =
          typeof child.userData?.name === 'string' && child.userData.name.length > 0
            ? child.userData.name
            : child.name;
        if (wanted.has(name)) {
          templateParts.set(name, extractTemplateParts(child));
        }
      }

      type TreeSlot = { x: number; z: number; s: number; rotY: number };
      const nearBuckets: Record<'pino_alto' | 'pino_joven' | 'roble_viejo', TreeSlot[]> = {
        pino_alto: [],
        pino_joven: [],
        roble_viejo: [],
      };
      const farBuckets: Record<'pino_alto' | 'pino_joven' | 'roble_viejo', TreeSlot[]> = {
        pino_alto: [],
        pino_joven: [],
        roble_viejo: [],
      };

      // Deterministic natural grove around pool, flanking & behind casa_piscina (plus outer distant treeline)
      let seed = 198407;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      const rings: { count: number; minR: number; maxR: number; scaleMul: number; castShadow: boolean }[] = [
        { count: 32, minR: 18.5, maxR: 25.0, scaleMul: 1.0, castShadow: true },
        { count: 38, minR: 26.0, maxR: 38.0, scaleMul: 1.08, castShadow: false },
        { count: 56, minR: 39.5, maxR: 58.0, scaleMul: 1.26, castShadow: false },
      ];
      for (const ring of rings) {
        const targetBuckets = ring.castShadow ? nearBuckets : farBuckets;
        for (let i = 0; i < ring.count; i++) {
          const baseAngle = (i / ring.count) * Math.PI * 2 + (rand() - 0.5) * 0.14;
          const radius = ring.minR + rand() * (ring.maxR - ring.minR);
          const x = Math.cos(baseAngle) * radius;
          const z = Math.sin(baseAngle) * radius - 3.5;
          if (isForestTreeSpotBlocked(x, z)) continue;

          const r = rand();
          const kind: 'pino_alto' | 'pino_joven' | 'roble_viejo' =
            r < 0.44 ? 'pino_alto' : r < 0.76 ? 'pino_joven' : 'roble_viejo';
          const baseScale =
            kind === 'roble_viejo' ? 0.88 + rand() * 0.24 : 0.86 + rand() * 0.30;
          targetBuckets[kind].push({ x, z, s: baseScale * ring.scaleMul, rotY: rand() * Math.PI * 2 });
        }
      }

      const instMatrix = new THREE.Matrix4();
      const finalMatrix = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const scl = new THREE.Vector3();
      const yAxis = new THREE.Vector3(0, 1, 0);

      const groupsToBuild: {
        buckets: Record<'pino_alto' | 'pino_joven' | 'roble_viejo', TreeSlot[]>;
        castShadow: boolean;
      }[] = [
        { buckets: nearBuckets, castShadow: true },
        { buckets: farBuckets, castShadow: false },
      ];

      for (const grp of groupsToBuild) {
        for (const kind of ['pino_alto', 'pino_joven', 'roble_viejo'] as const) {
          const parts = templateParts.get(kind);
          const list = grp.buckets[kind];
          if (!parts || parts.length === 0 || list.length === 0) continue;

          for (const part of parts) {
            const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
            inst.castShadow = grp.castShadow;
            inst.receiveShadow = true;
            for (let j = 0; j < list.length; j++) {
              const slot = list[j];
              pos.set(slot.x, -0.04, slot.z);
              quat.setFromAxisAngle(yAxis, slot.rotY);
              scl.set(slot.s, slot.s, slot.s);
              instMatrix.compose(pos, quat, scl);
              finalMatrix.multiplyMatrices(instMatrix, part.localMatrix);
              inst.setMatrixAt(j, finalMatrix);
            }
            inst.instanceMatrix.needsUpdate = true;
            inst.computeBoundingSphere();
            this.forestEnvGroup.add(inst);
          }
        }
      }
    }
  }

  public isDaylight(): boolean {
    return this.daylightActive;
  }

  /**
   * Returns the heavy pool-area roots (casa_piscina, instanced pool trees, and intro demon)
   * whose GPU buffers/textures can be released safely while playing inside El Otro Lado or the control room.
   */
  public getPoolReleaseRoots(): THREE.Object3D[] {
    return [this.forestEnvGroup, this.demonRoot];
  }

  /**
   * Switches Level 1 pool between sunlit summer daylight (for the intro) and classic 1984 night
   * (used by the title cover and character select screen).
   */
  public setDaylight(activo: boolean): void {
    this.daylightActive = activo;

    if (activo) {
      this.lawnMat.color.setHex(0x4a7b3b);
      this.lawnMat.roughness = 0.92;

      this.deckMat.map = this.dayConcreteDeckTex;
      this.deckMat.color.setHex(0xf2ede4);
      this.deckMat.roughness = 0.78;
      this.deckMat.metalness = 0.02;
      this.deckMat.needsUpdate = true;

      this.tileWallMat.map = this.dayPoolTilesTex;
      this.tileWallMat.needsUpdate = true;
      this.poolFloorMat.map = this.dayPoolTilesTex;
      this.poolFloorMat.needsUpdate = true;

      this.shackWallMat.color.setHex(0x64748b);
      this.shackRoofMat.color.setHex(0x334155);

      this.waterUniforms.uDaylight.value = 1.0;
      this.wallCausticUniforms.uDaylight.value = 1.0;
      this.floorCausticUniforms.uDaylight.value = 1.0;
      this.waterMat.roughness = 0.1;
      this.waterMat.metalness = 0.08;
      this.waterMat.emissive.copy(this._colorTurquoiseEmissive);
      this.waterMat.emissiveIntensity = 0.24;

      // Turn off night poles, underwater pool lamp & emergency red lamp in daylight
      this.setAllLamps(0, 0.04);
      this.setUnderwaterLight(0);
      this.setEmergencyLight(0, 0.04);

      this.summerPropsGroup.visible = true;
      this.dayCloudsGroup.visible = true;
    } else {
      this.lawnMat.color.setHex(0x0b141e);
      this.lawnMat.roughness = 0.94;

      this.deckMat.map = this.nightConcreteDeckTex;
      this.deckMat.color.setHex(0xffffff);
      this.deckMat.roughness = 0.55;
      this.deckMat.metalness = 0.08;
      this.deckMat.needsUpdate = true;

      this.tileWallMat.map = this.nightPoolTilesTex;
      this.tileWallMat.needsUpdate = true;
      this.poolFloorMat.map = this.nightPoolTilesTex;
      this.poolFloorMat.needsUpdate = true;

      this.shackWallMat.color.setHex(0x1e293b);
      this.shackRoofMat.color.setHex(0x0f172a);

      this.waterUniforms.uDaylight.value = 0.0;
      this.wallCausticUniforms.uDaylight.value = 0.0;
      this.floorCausticUniforms.uDaylight.value = 0.0;
      this.waterMat.roughness = 0.14;
      this.waterMat.metalness = 0.25;
      this.waterMat.emissive.setHex(0x000000);
      this.waterMat.emissiveIntensity = 0;

      this.summerPropsGroup.visible = false;
      this.dayCloudsGroup.visible = false;
    }

    this.applyHouseLightingState();
    if (activo && this.titleCoverMode) {
      this.setTitleCoverMode(false);
    }

    for (const actor of this.introCast) {
      setCharacterRigCastShadow(actor.rig, activo);
    }

    this.setWaterDarkness(this.waterDarkness);
  }

  private applyTitleHouseMaterials(): void {
    const useTitle = this.titleCoverMode && !this.daylightActive;
    for (const pair of this.houseTitleMatPairs) {
      pair.mesh.material = useTitle ? pair.titleMat : pair.origMat;
    }
  }

  /** Returns whether the title-cover-only visual mode is currently active. */
  public isTitleCoverMode(): boolean {
    return this.titleCoverMode;
  }

  /** Returns the current pool water darkness value (0..1). */
  public getWaterDarkness(): number {
    return this.waterDarkness;
  }

  /**
   * Configures Level1PoolScene exclusively for the nocturnal title cover without altering
   * how the daytime intro, character selector, or gameplay look.
   */
  public setTitleCoverMode(active: boolean): void {
    this.titleCoverMode = active;
    this.titleObstructionGroup.visible = !active;
    this.waterUniforms.uTitleMode.value = active ? 1.0 : 0.0;
    this.applyTitleHouseMaterials();
    if (active) {
      this.setPoolFloorVisible(false);
      this.tileWallMat.color.copy(this._colorTitleWallDark);
      this.waterMat.color.setHex(0x020712);
      this.waterMat.roughness = 0.48;
      this.waterMat.metalness = 0.04;
      this.waterMat.emissive.setHex(0x000000);
      this.waterMat.emissiveIntensity = 0;
    } else {
      this.setPoolFloorVisible(true);
      this.tileWallMat.color.copy(this._colorWhite);
      this.waterMat.roughness = this.daylightActive ? 0.1 : 0.14;
      this.waterMat.metalness = this.daylightActive ? 0.08 : 0.25;
      this.waterUniforms.uTitleLampFactor.value = 1.0;
      this.setWaterDarkness(this.waterDarkness);
    }
    void this.houseSceneRoot;
  }

  /** Drives cover water highlight/tint intensity from the title flicker curve (0..1). */
  public setTitleCoverLampFactor(factor: number): void {
    this.waterUniforms.uTitleLampFactor.value = THREE.MathUtils.clamp(factor, 0, 1);
  }

  /** Drives the blue TV flicker on the title-cloned `luz_tele` material only. */
  public setTitleHouseTvGlow(intensity: number): void {
    const clamped = THREE.MathUtils.clamp(intensity, 0, 1.05);
    for (const mat of this.houseTitleTvMats) {
      mat.emissiveIntensity = clamped;
    }
  }

  /** Returns the already-loaded demonio GLTF source & clips so TitleScene reuses them without double loading. */
  public getLoadedDemonSource(): { scene: THREE.Object3D; animations: THREE.AnimationClip[] } | null {
    if (!this.demonSourceScene) return null;
    return { scene: this.demonSourceScene, animations: this.demonSourceAnimations };
  }

  /**
   * Controls the creeping black abyss stain/hole on the pool floor beneath the capturado.
   */
  public setAbyssStain(radius: number, opacity: number, centerX = 0, centerZ = 0.2): void {
    const clampedOp = THREE.MathUtils.clamp(opacity, 0, 1);
    const clampedR = Math.max(0.01, radius);
    this.abyssStainMesh.visible = clampedOp > 0.005 && radius > 0.05;
    this.abyssStainMesh.position.set(centerX, -2.37, centerZ);
    this.abyssStainMesh.scale.set(clampedR * 2, clampedR * 2, 1);
    this.abyssStainMat.opacity = clampedOp;
  }

  /**
   * Configures the intro cast for 2 to 5 cats and identifies which cat is captured.
   * Reuses rigs by catId so switching characters or replaying the intro never leaks memory.
   */
  public setIntroCast(
    catIds: CatModelId[],
    capturedCatId: CatModelId,
    customNames?: Partial<Record<CatModelId, string>>,
  ): IntroCatActor[] {
    const unique: CatModelId[] = [];
    const seen = new Set<CatModelId>();
    for (const id of catIds) {
      if (!seen.has(id) && unique.length < 5) {
        seen.add(id);
        unique.push(id);
      }
    }
    if (!seen.has(capturedCatId)) {
      if (unique.length >= 5) unique[0] = capturedCatId;
      else unique.unshift(capturedCatId);
      seen.add(capturedCatId);
    }
    if (unique.length < 2) {
      const ally = getAllyCatId(capturedCatId);
      if (!seen.has(ally)) {
        unique.push(ally);
        seen.add(ally);
      }
    }

    this.catId = capturedCatId;

    // Hide any cached actors not part of this cast
    for (const [id, actor] of this.castByCatId.entries()) {
      if (!seen.has(id)) {
        actor.container.visible = false;
      }
    }

    const activeCast: IntroCatActor[] = [];
    for (const id of unique) {
      let actor = this.castByCatId.get(id);
      if (!actor) {
        const rig = this.library.createCatRig(id, this.contactShadowTex, {
          withBat: false,
          showFlashlight: false,
        });
        rig.contactShadow.visible = false;
        const container = new THREE.Group();
        container.add(rig.root);
        this.introActorsGroup.add(container);
        actor = {
          catId: id,
          name: customNames?.[id] ?? getCatProfile(id).name,
          isCaptured: id === capturedCatId,
          container,
          rig,
        };
        this.castByCatId.set(id, actor);
      }
      actor.isCaptured = id === capturedCatId;
      actor.name = customNames?.[id] ?? getCatProfile(id).name;
      actor.container.visible = true;
      actor.rig.contactShadow.visible = false;
      setCharacterRigCastShadow(actor.rig, this.daylightActive);
      activeCast.push(actor);
    }

    this.introCast = activeCast;
    const capturedActor = activeCast.find((a) => a.isCaptured) ?? activeCast[0];
    if (capturedActor) {
      this.protagonist = capturedActor.rig;
    }

    // Dispose excess cached rigs only if somehow > 5 (there are 5 cats total in roster)
    if (this.castByCatId.size > 5) {
      for (const [id, actor] of this.castByCatId.entries()) {
        if (!seen.has(id)) {
          this.introActorsGroup.remove(actor.container);
          disposeCharacterRig(actor.rig);
          this.castByCatId.delete(id);
        }
      }
    }

    return this.introCast;
  }

  public getCapturedActor(): IntroCatActor {
    return this.introCast.find((a) => a.isCaptured) ?? this.introCast[0];
  }

  public getCompanionActors(): IntroCatActor[] {
    return this.introCast.filter((a) => !a.isCaptured);
  }

  public setCharacters(catId: CatModelId): void {
    const def = buildSinglePlayerIntroCast(catId);
    this.setIntroCast(def.catIds, def.capturedCatId);
  }

  private setupIntroDemon(
    sourceScene: THREE.Object3D,
    animations: THREE.AnimationClip[],
    aniso: number,
  ): void {
    if (this.demonModel) {
      this.demonRoot.remove(this.demonModel);
    }
    this.demonSkinnedMeshes = [];
    this.demonEyeMats = [];
    this.demonHeartMats = [];
    this.demonActions = {};
    this.demonCurrentClip = null;

    const cloned = SkeletonUtils.clone(sourceScene);
    const clonedMatCache = new Map<THREE.Material, THREE.Material>();

    const processMaterial = (mat: THREE.Material): THREE.Material => {
      const existing = clonedMatCache.get(mat);
      if (existing) return existing;

      const std = mat as THREE.MeshStandardMaterial;
      for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.emissiveMap]) {
        if (tex && tex.anisotropy !== aniso) {
          tex.anisotropy = aniso;
          tex.needsUpdate = true;
        }
      }

      if (mat.name === 'ojo' || mat.name === 'savia') {
        const clonedMat = mat.clone() as THREE.MeshStandardMaterial;
        if (clonedMat.emissive && clonedMat.emissive.r + clonedMat.emissive.g + clonedMat.emissive.b < 0.05) {
          clonedMat.emissive.setHex(mat.name === 'ojo' ? 0xff2a2a : 0xdc143c);
        }
        clonedMat.emissiveIntensity = 0;
        clonedMat.needsUpdate = true;
        clonedMatCache.set(mat, clonedMat);
        if (mat.name === 'ojo') {
          this.demonEyeMats.push(clonedMat);
        } else {
          this.demonHeartMats.push(clonedMat);
        }
        return clonedMat;
      }

      return mat;
    };

    cloned.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.frustumCulled = false;
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (obj instanceof THREE.SkinnedMesh) {
        this.demonSkinnedMeshes.push(obj);
      }
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => processMaterial(m));
      } else if (obj.material) {
        obj.material = processMaterial(obj.material);
      }
    });

    this.demonModel = cloned;
    this.demonRoot.add(cloned);
    this.demonMixer = new THREE.AnimationMixer(cloned);

    const clipNames: IntroDemonClip[] = ['bajo_agua', 'emerger', 'agarrar'];
    for (const clipName of clipNames) {
      const clip = THREE.AnimationClip.findByName(animations, clipName);
      if (!clip) continue;
      const action = this.demonMixer.clipAction(clip);
      if (clipName === 'bajo_agua') {
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.clampWhenFinished = false;
      } else {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.demonActions[clipName] = action;
    }

    // Measure real animated height (including horns) via Box3 across bajo_agua keyframes
    this.demonMaxLocalY = this.measureDemonAnimatedMaxLocalY();

    // Start in pending clip with eyes & heart at emissiveIntensity = 0 and fully submerged
    this.playDemonClip(this.demonPendingClip, 0, true);
    this.demonMixer.update(0);
    this.setDemonGlow(0, 0);
    this.positionDemonSubmerged();
  }

  private measureDemonAnimatedMaxLocalY(): number {
    if (!this.demonModel || !this.demonMixer) return 2.85;
    const savedPos = this.demonRoot.position.clone();
    const savedRot = this.demonRoot.rotation.clone();
    const savedVis = this.demonRoot.visible;

    this.demonRoot.position.set(0, 0, 0);
    this.demonRoot.rotation.set(0, 0, 0);
    this.demonRoot.visible = true;

    const bajoAgua = this.demonActions.bajo_agua;
    let maxY = 0;

    const sampleCurrentPose = () => {
      this.demonRoot.updateMatrixWorld(true);
      if (this.demonSkinnedMeshes.length > 0) {
        for (const skinned of this.demonSkinnedMeshes) {
          skinned.skeleton.update();
          skinned.computeBoundingBox();
          if (skinned.boundingBox) {
            this._demonMeshBox.copy(skinned.boundingBox).applyMatrix4(skinned.matrixWorld);
            if (Number.isFinite(this._demonMeshBox.max.y)) {
              maxY = Math.max(maxY, this._demonMeshBox.max.y);
            }
          }
        }
      } else {
        this._demonTempBox.setFromObject(this.demonModel!);
        if (Number.isFinite(this._demonTempBox.max.y)) {
          maxY = Math.max(maxY, this._demonTempBox.max.y);
        }
      }
    };

    if (bajoAgua) {
      this.demonMixer.stopAllAction();
      bajoAgua.reset();
      bajoAgua.enabled = true;
      bajoAgua.setEffectiveWeight(1);
      bajoAgua.play();
      const dur = bajoAgua.getClip().duration || 3.2;
      for (const frac of [0, 0.25, 0.5, 0.75]) {
        bajoAgua.time = dur * frac;
        this.demonMixer.update(0);
        sampleCurrentPose();
      }
      bajoAgua.time = 0;
      this.demonMixer.update(0);
    } else {
      sampleCurrentPose();
    }

    this.demonRoot.position.copy(savedPos);
    this.demonRoot.rotation.copy(savedRot);
    this.demonRoot.visible = savedVis;
    this.demonRoot.updateMatrixWorld(true);

    return maxY > 1.5 && Number.isFinite(maxY) ? maxY : 2.85;
  }

  public isDemonLoaded(): boolean {
    return this.demonModel !== null && this.demonMixer !== null;
  }

  /** Computes the current live animated Box3 max world Y of the demon (including horns). */
  public getDemonWorldMaxY(): number {
    if (!this.demonModel) return this.demonRoot.position.y + this.demonMaxLocalY;
    this.demonRoot.updateMatrixWorld(true);
    let maxY = -Infinity;
    if (this.demonSkinnedMeshes.length > 0) {
      for (const skinned of this.demonSkinnedMeshes) {
        skinned.skeleton.update();
        skinned.computeBoundingBox();
        if (skinned.boundingBox) {
          this._demonMeshBox.copy(skinned.boundingBox).applyMatrix4(skinned.matrixWorld);
          if (Number.isFinite(this._demonMeshBox.max.y)) {
            maxY = Math.max(maxY, this._demonMeshBox.max.y);
          }
        }
      }
    } else {
      this._demonTempBox.setFromObject(this.demonModel);
      maxY = this._demonTempBox.max.y;
    }
    return Number.isFinite(maxY) ? maxY : this.demonRoot.position.y + this.demonMaxLocalY;
  }

  public playDemonClip(name: IntroDemonClip, fadeSec = 0.2, restart = false): void {
    this.demonPendingClip = name;
    if (!this.demonMixer) return;
    const nextAction = this.demonActions[name];
    if (!nextAction) return;
    if (this.demonCurrentClip === name && !restart) return;

    const prevAction = this.demonCurrentClip ? this.demonActions[this.demonCurrentClip] : null;
    nextAction.reset();
    if (name === 'bajo_agua') {
      nextAction.setLoop(THREE.LoopRepeat, Infinity);
      nextAction.clampWhenFinished = false;
    } else {
      nextAction.setLoop(THREE.LoopOnce, 1);
      nextAction.clampWhenFinished = true;
    }
    nextAction.enabled = true;
    nextAction.setEffectiveTimeScale(1);
    nextAction.setEffectiveWeight(1);
    nextAction.play();

    if (prevAction && prevAction !== nextAction && fadeSec > 0) {
      prevAction.crossFadeTo(nextAction, fadeSec, false);
    } else if (prevAction && prevAction !== nextAction) {
      prevAction.stop();
    }
    this.demonCurrentClip = name;
  }

  public updateDemon(dt: number): void {
    if (!this.demonMixer) return;
    this.demonMixer.update(Math.max(0, Math.min(0.1, dt)));
  }

  public setDemonPose(x: number, y: number, z: number, rotY = 0, rotX = 0): void {
    this.demonRoot.position.set(x, y, z);
    this.demonRoot.rotation.set(rotX, rotY, 0);
  }

  /**
   * Positions the animated demon upright strictly below waterSurfaceY (-0.22)
   * using the real animated Box3 max local height so NO horn or vertex ever pokes out.
   */
  public positionDemonSubmerged(z = -1.25, x = 0, extraClearance = 0.34, rotY = 0): void {
    const safeY = this.waterSurfaceY - this.demonMaxLocalY - Math.max(0.18, extraClearance);
    this.demonRoot.position.set(x, safeY, z);
    this.demonRoot.rotation.set(0, rotY, 0);
  }

  public setCastVisible(visible: boolean): void {
    this.introActorsGroup.visible = visible;
    if (!visible) {
      this.demonRoot.visible = false;
    }
  }

  public setDemonVisible(visible: boolean): void {
    this.demonRoot.visible = visible;
  }

  public getTreadWaterY(rig: CharacterRig = this.protagonist): number {
    return this.waterSurfaceY - rig.height * 0.54;
  }

  private syncWaterLightingUniforms(): void {
    let sum = 0;
    for (let i = 0; i < this.poolLights.length; i++) {
      sum += this.poolLights[i].intensity;
    }
    this.avgLampFactor = THREE.MathUtils.clamp(sum / (this.poolLights.length * 6.0), 0, 1.4);
    this.waterUniforms.uLampFactor.value = this.avgLampFactor;
    this.waterUniforms.uWaterDarkness.value = this.waterDarkness;

    if (this.daylightActive) {
      const sunCaustics = (1 - this.waterDarkness * 0.85) * 0.68;
      this.wallCausticUniforms.uCausticsStrength.value = sunCaustics * 0.78;
      this.floorCausticUniforms.uCausticsStrength.value = sunCaustics;
    } else {
      const caustics = (1 - this.waterDarkness) * (0.25 + 0.75 * Math.min(1, this.avgLampFactor)) * 0.48;
      this.wallCausticUniforms.uCausticsStrength.value = caustics;
      this.floorCausticUniforms.uCausticsStrength.value = caustics * 0.92;
    }
  }

  public setLampState(index: number, intensity: number, bulbEmissive: number): void {
    if (index < 0 || index >= this.poolLights.length) return;
    this.poolLights[index].intensity = intensity;
    this.poolBulbMats[index].emissiveIntensity = bulbEmissive;
    this.syncWaterLightingUniforms();
  }

  public setAllLamps(intensity: number, bulbEmissive: number): void {
    for (let i = 0; i < this.poolLights.length; i++) {
      this.poolLights[i].intensity = intensity;
      this.poolBulbMats[i].emissiveIntensity = bulbEmissive;
    }
    this.syncWaterLightingUniforms();
  }

  public setUnderwaterLight(intensity: number): void {
    this.underWaterLight.intensity = intensity;
  }

  public setEmergencyLight(intensity: number, bulbEmissive: number): void {
    this.emergencyLight.intensity = intensity;
    this.emergencyBulbMat.emissiveIntensity = bulbEmissive;
    this.waterUniforms.uEmergencyIntensity.value = intensity;
  }

  /**
   * Hides/shows ONLY the old shack meshes while keeping shackGroup visible so
   * emergencyLight stays mounted in the scene graph (no shader recompilation).
   */
  public setOldShackMeshesVisible(visible: boolean): void {
    this.shackBodyMesh.visible = visible;
    this.shackRoofMesh.visible = visible;
    this.emergFixtureMesh.visible = visible;
  }

  /**
   * Reuses the existing emergencyLight as the warm interior bulb of caseta_bombas during the prologue.
   */
  public configureEmergencyLightForPrologue(bulbWorldPos: THREE.Vector3): void {
    if (!this.savedEmergencyLight.saved) {
      this.savedEmergencyLight.color.copy(this.emergencyLight.color);
      this.savedEmergencyLight.position.copy(this.emergencyLight.position);
      this.savedEmergencyLight.distance = this.emergencyLight.distance;
      this.savedEmergencyLight.intensity = this.emergencyLight.intensity;
      this.savedEmergencyLight.decay = this.emergencyLight.decay;
      this.savedEmergencyLight.saved = true;
    }
    this.shackGroup.updateMatrixWorld(true);
    const localPos = this.shackGroup.worldToLocal(bulbWorldPos.clone());
    this.emergencyLight.position.copy(localPos);
    this.emergencyLight.color.setHex(0xffd296);
    this.emergencyLight.distance = 4;
    this.emergencyLight.decay = 1.6;
    this.emergencyLight.intensity = 1.5;
    this.waterUniforms.uEmergencyIntensity.value = 0;
  }

  public setPrologueEmergencyIntensity(intensity: number): void {
    if (!this.savedEmergencyLight.saved) return;
    this.emergencyLight.intensity = Math.max(0, intensity);
    this.waterUniforms.uEmergencyIntensity.value = 0;
  }

  public restoreEmergencyLight(): void {
    if (!this.savedEmergencyLight.saved) return;
    this.emergencyLight.color.copy(this.savedEmergencyLight.color);
    this.emergencyLight.position.copy(this.savedEmergencyLight.position);
    this.emergencyLight.distance = this.savedEmergencyLight.distance;
    this.emergencyLight.intensity = this.savedEmergencyLight.intensity;
    this.emergencyLight.decay = this.savedEmergencyLight.decay;
    this.waterUniforms.uEmergencyIntensity.value = this.emergencyLight.intensity;
    this.savedEmergencyLight.saved = false;
  }

  /**
   * Reuses the existing underWaterLight as the prologue portal glow at (0, -1.9, 0.45)
   * without adding any new lights to the scene.
   */
  public configurePortalLightForPrologue(intensity: number): void {
    if (!this.savedUnderwaterLight.saved) {
      this.savedUnderwaterLight.color.copy(this.underWaterLight.color);
      this.savedUnderwaterLight.position.copy(this.underWaterLight.position);
      this.savedUnderwaterLight.distance = this.underWaterLight.distance;
      this.savedUnderwaterLight.intensity = this.underWaterLight.intensity;
      this.savedUnderwaterLight.decay = this.underWaterLight.decay;
      this.savedUnderwaterLight.saved = true;
    }
    this.underWaterLight.color.setHex(0x38bdf8);
    this.underWaterLight.position.set(0, -1.9, 0.45);
    this.underWaterLight.distance = 7;
    this.underWaterLight.decay = 1.5;
    this.underWaterLight.intensity = THREE.MathUtils.clamp(intensity, 0, 6);
  }

  public restoreUnderwaterLight(): void {
    if (!this.savedUnderwaterLight.saved) return;
    this.underWaterLight.color.copy(this.savedUnderwaterLight.color);
    this.underWaterLight.position.copy(this.savedUnderwaterLight.position);
    this.underWaterLight.distance = this.savedUnderwaterLight.distance;
    this.underWaterLight.intensity = this.savedUnderwaterLight.intensity;
    this.underWaterLight.decay = this.savedUnderwaterLight.decay;
    this.savedUnderwaterLight.saved = false;
  }

  private getOrCreateProloguePortalFloorGeo(): THREE.ShapeGeometry {
    if (this.prologuePoolFloorHoleGeo) {
      return this.prologuePoolFloorHoleGeo;
    }
    // Outer pool floor rectangle 10 x 16 (x: -5..5, yForma: -8..8 -> world z = -yForma)
    const shape = new THREE.Shape();
    shape.moveTo(-5, -8);
    shape.lineTo(5, -8);
    shape.lineTo(5, 8);
    shape.lineTo(-5, 8);
    shape.closePath();

    // 30-point organic portal opening centered at world (0, -2.4, 0.45) -> shape (x, -z)
    const hole = new THREE.Path();
    const segments = 30;
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const r =
        1.42 +
        0.16 * Math.sin(3 * a + 0.6) +
        0.11 * Math.sin(7 * a + 2) +
        0.05 * Math.sin(13 * a);
      const x = r * Math.cos(a);
      const z = 0.45 + r * Math.sin(a);
      const yForma = -z;
      if (i === 0) {
        hole.moveTo(x, yForma);
      } else {
        hole.lineTo(x, yForma);
      }
    }
    hole.closePath();
    shape.holes.push(hole);

    const geo = new THREE.ShapeGeometry(shape);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const yForma = pos.getY(i);
      uv.setXY(i, (x + 5) / 10, (yForma + 8) / 16);
    }
    uv.needsUpdate = true;
    geo.computeVertexNormals();
    this.prologuePoolFloorHoleGeo = geo;
    return geo;
  }

  /**
   * Swaps poolFloorMesh between its original PlaneGeometry and a cached ShapeGeometry with
   * the 30-point portal hole. Keeps abyssBoxGroup visible underneath while active so no sky leaks.
   */
  public setProloguePortalFloorHole(enabled: boolean): void {
    if (enabled === this.prologuePortalHoleActive) return;
    this.prologuePortalHoleActive = enabled;
    if (enabled) {
      this.poolFloorMesh.geometry = this.getOrCreateProloguePortalFloorGeo();
      this.poolFloorMesh.visible = true;
      this.abyssBoxGroup.visible = true;
    } else {
      this.poolFloorMesh.geometry = this.defaultPoolFloorGeo;
      this.abyssBoxGroup.visible = !this.poolFloorMesh.visible;
    }
  }

  private readonly fondoBajo = new Map<THREE.Object3D, number>();

  /** Los flotadores y la pelota bajan con el agua y terminan apoyados en el fondo. */
  public bajarFlotadores(waterY: number): void {
    const ray = new THREE.Raycaster();
    for (const [o, encima, radio] of [[this.rideFloatie, 0.05, 0.19], [this.spareFloatie, 0.05, 0.17], [this.beachBall, 0.18, 0.32]] as const) {
      // Lo que quedo en el borde no se mueve
      if (!this.fondoBajo.has(o)) {
        if (o.position.y > this.waterSurfaceY + 0.33) continue;
        ray.set(new THREE.Vector3(o.position.x, this.waterSurfaceY, o.position.z), new THREE.Vector3(0, -1, 0));
        this.poolFloorMesh.updateWorldMatrix(true, false);
        this.fondoBajo.set(o, ray.intersectObject(this.poolFloorMesh, false)[0]?.point.y ?? -2.4);
      }
      o.position.y = Math.max(waterY + encima, (this.fondoBajo.get(o) ?? -2.4) + radio);
    }
  }

  public setWaterLevel(y: number, visible = true): void {
    this.waterMesh.position.y = y;
    this.waterMesh.visible = visible;
    const enabled = visible ? 1.0 : 0.0;
    this.wallCausticUniforms.uWaterLevelY.value = y;
    this.floorCausticUniforms.uWaterLevelY.value = y;
    this.wallCausticUniforms.uWaterEnabled.value = enabled;
    this.floorCausticUniforms.uWaterEnabled.value = enabled;
  }

  /**
   * Opens or restores casa_piscina's front and back doors to their PROP_INFO reposo angles for the prologue.
   */
  public setHouseDoorsOpenForPrologue(open: boolean): void {
    if (!this.houseSceneRoot) return;
    const doorNames = new Set(['puerta_frente_a', 'puerta_frente_b', 'puerta_atras']);
    const reposoDegByName = new Map<string, number>();
    for (const art of PROP_INFO.casa_piscina.articulaciones) {
      if (doorNames.has(art.nodo)) {
        reposoDegByName.set(art.nodo, art.reposo);
      }
    }
    this.houseSceneRoot.traverse((obj) => {
      const name =
        typeof obj.userData?.name === 'string' && obj.userData.name.length > 0
          ? obj.userData.name
          : obj.name;
      if (!doorNames.has(name)) return;
      if (open) {
        const deg = reposoDegByName.get(name) ?? 0;
        // El modelo viene con las puertas abiertas: cerrada es 0, abierta es su angulo de reposo
        obj.rotation.set(0, THREE.MathUtils.degToRad(deg), 0);
      } else {
        obj.rotation.set(0, 0, 0);
      }
    });
  }

  /** Puertas de la casa en el prologo: empiezan cerradas y se abren solas cuando un gato se acerca. */
  public readonly puertasCasa: { nodo: string; o: THREE.Object3D; bisagra: THREE.Vector3; centro: THREE.Vector3; reposo: number; k: number; abierta: boolean }[] = [];

  public prepararPuertasCasa(): void {
    this.setHouseDoorsOpenForPrologue(false);
    this.puertasCasa.length = 0;
    const raiz = this.houseSceneRoot;
    if (!raiz) return;
    raiz.updateWorldMatrix(true, true);
    raiz.traverse((o) => {
      const n = typeof o.userData?.name === 'string' && o.userData.name.length > 0 ? o.userData.name : o.name;
      const art = PROP_INFO.casa_piscina.articulaciones.find((q) => q.nodo === n);
      if (!art || !n.startsWith('puerta_') || !art.bloqueo) return;
      this.puertasCasa.push({ nodo: n, o, bisagra: o.getWorldPosition(new THREE.Vector3()), centro: new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()), reposo: art.reposo, k: 0, abierta: false });
    });
  }

  /** Avanza las hojas. Devuelve las que acaban de empezar a abrirse, para que suenen. */
  public moverPuertasCasa(dt: number, gatos: { x: number; z: number }[], alAbrir: (p: { nodo: string; centro: THREE.Vector3 }) => void): void {
    for (const p of this.puertasCasa) {
      if (!p.abierta && gatos.some((g) => Math.hypot(g.x - p.centro.x, g.z - p.centro.z) < 2.3)) { p.abierta = true; alAbrir(p); }
      if (!p.abierta || p.k >= 1) continue;
      p.k = Math.min(1, p.k + dt / 0.55);
      p.o.rotation.set(0, THREE.MathUtils.degToRad(p.reposo) * (1 - (1 - p.k) ** 3), 0);
    }
  }

  public ponerReflejoAgua(mapa: THREE.Texture | null, fuerza: number): void {
    this.waterMat.envMap = mapa;
    if (mapa) this.waterMat.envMapIntensity = fuerza;
  }

  public setWaterStill(still: boolean): void {
    this.waterStill = still;
    if (still) {
      const pos = this.waterGeo.attributes.position as THREE.BufferAttribute;
      (pos.array as Float32Array).set(this.waterBasePositions);
      pos.needsUpdate = true;
      this.waterGeo.computeVertexNormals();
      this.waterUniforms.uChurn.value = 0;
    }
  }

  public setWaterDarkness(amount: number): void {
    const t = THREE.MathUtils.clamp(amount, 0, 1);
    this.waterDarkness = t;
    const baseColor = this.daylightActive ? this._colorTurquoiseDay : this._colorTealNight;
    const baseOpacity = this.daylightActive ? 0.62 : 0.82;
    const darkOpacity = this.daylightActive ? 0.78 : 0.9;
    this.waterMat.color.copy(baseColor).lerp(this._colorAbyss, t);
    this.waterMat.opacity = THREE.MathUtils.lerp(baseOpacity, darkOpacity, t);
    if (this.daylightActive) {
      this.waterMat.emissive.copy(this._colorTurquoiseEmissive).lerp(this._colorVoid, t);
      this.waterMat.emissiveIntensity = THREE.MathUtils.lerp(0.24, 0.0, t);
    }

    // Pool floor turns into a pure black abyss so the submerged demon never visibly clips tiles
    this.poolFloorMat.color.copy(this._colorWhite).lerp(this._colorVoid, t);
    this.poolFloorMat.roughness = THREE.MathUtils.lerp(0.35, 1.0, t);
    this.poolFloorMat.metalness = THREE.MathUtils.lerp(0.1, 0.0, t);

    // Basin walls darken realistically in tandem
    this.tileWallMat.color.copy(this._colorWhite).lerp(this._colorWallDark, t * (this.daylightActive ? 0.45 : 0.85));
    this.syncWaterLightingUniforms();
  }

  public setParticlePixelRatio(pixelRatio: number): void {
    setSoftSporePixelRatio(this.spores.material, pixelRatio);
  }

  public setParticleQualityScale(ratio: number): void {
    const count = Math.max(40, Math.round(this.sporeCount * THREE.MathUtils.clamp(ratio, 0.25, 1)));
    this.spores.geometry.setDrawRange(0, count);
  }

  public setDemonGlow(eyeIntensity: number, heartIntensity = eyeIntensity): void {
    for (let i = 0; i < this.demonEyeMats.length; i++) {
      this.demonEyeMats[i].emissiveIntensity = eyeIntensity;
    }
    for (let i = 0; i < this.demonHeartMats.length; i++) {
      this.demonHeartMats[i].emissiveIntensity = heartIntensity;
    }
  }

  /**
   * Places the animated demon safely submerged below waterSurfaceY (-0.22)
   * using its real Box3 height so no horn or body part protrudes before Shot 4.
   */
  public hideDemonInAbyss(_y?: number, z = -1.6): void {
    this.positionDemonSubmerged(z, 0, 0.52, 0);
  }

  public updateWater(elapsed: number, churn = 1): void {
    this.waterUniforms.uTime.value = this.waterStill ? 0 : elapsed;
    this.waterUniforms.uChurn.value = this.waterStill ? 0 : churn;
    this.wallCausticUniforms.uTime.value = elapsed;
    this.floorCausticUniforms.uTime.value = elapsed;
    if (this.windUniformRef) {
      this.windUniformRef.value = elapsed;
    }
    if (this.daylightActive) {
      this.dayCloudsGroup.rotation.y = Math.sin(elapsed * 0.015) * 0.08;
    }

    if (this.waterStill) {
      return;
    }

    const pos = this.waterGeo.attributes.position as THREE.BufferAttribute;
    const amp = this.titleCoverMode
      ? Math.max(0.015, churn * 0.06)
      : Math.max(this.daylightActive ? 0.22 : 0.08, churn) * (this.daylightActive ? 1.42 : 1.0);
    const speed = this.titleCoverMode ? 0.18 : Math.min(2.2, Math.max(0.75, churn));
    for (let i = 0; i < pos.count; i++) {
      const bx = this.waterBasePositions[i * 3];
      const bz = this.waterBasePositions[i * 3 + 2];
      let wave =
        Math.sin(bx * 1.45 + elapsed * 2.35 * speed) * 0.048 * amp +
        Math.cos(bz * 1.15 - elapsed * 1.85 * speed) * 0.042 * amp;
      if (this.daylightActive) {
        const dCenter = Math.hypot(bx - 0.3, bz - 0.35);
        wave += Math.sin(dCenter * 2.8 - elapsed * 3.4) * 0.022 * Math.min(1.5, amp) / (1 + dCenter * 0.25);
      }
      pos.setY(i, wave);
    }
    pos.needsUpdate = true;
    this.waterGeo.computeVertexNormals();
  }

  public updateSpores(dt: number, elapsed: number, opacity: number): void {
    setSoftSporeOpacity(this.spores.material, opacity);
    if (opacity > 0.01) {
      const spAttr = this.spores.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < spAttr.count; i++) {
        let y = this.sporePositions[i * 3 + 1] + dt * (0.24 + (i % 5) * 0.05);
        if (y > 6.5) y = -0.3;
        this.sporePositions[i * 3 + 1] = y;
        this.sporePositions[i * 3] += Math.sin(elapsed + i) * dt * 0.12;
      }
      spAttr.needsUpdate = true;
    }
  }

  public setPoolFloorVisible(visible: boolean): void {
    this.poolFloorMesh.visible = visible;
    this.abyssBoxGroup.visible = !visible;
  }

  public setWaterOpacity(opacity: number): void {
    this.waterMat.opacity = THREE.MathUtils.clamp(opacity, 0.1, 1.0);
  }

  public setUnderwaterLightPosition(x: number, y: number, z: number): void {
    this.underWaterLight.position.set(x, y, z);
  }

  /**
   * Stands the animated demon upright strictly below waterSurfaceY (-0.22),
   * facing +Z straight toward the underwater camera.
   */
  public positionDemonUprightSubmerged(y?: number, z = -1.25): void {
    const maxSafeY = this.waterSurfaceY - this.demonMaxLocalY - 0.24;
    const clampedY = y !== undefined ? Math.min(y, maxSafeY) : maxSafeY;
    this.demonRoot.position.set(0, clampedY, z);
    this.demonRoot.rotation.set(0, 0, 0);
  }

  public reset(): void {
    // Default back to classic night mode (title & character select stay at night)
    this.setTitleCoverMode(false);
    this.setDaylight(false);
    this.setAbyssStain(0, 0);
    this.resetSummerProps();

    // Restore prologue mutations if any remained active
    this.setOldShackMeshesVisible(true);
    this.restoreEmergencyLight();
    this.restoreUnderwaterLight();
    this.setProloguePortalFloorHole(false);
    this.setWaterLevel(this.waterSurfaceY, true);
    this.setHouseDoorsOpenForPrologue(false);
    this.setWaterStill(false);
    this.applyHouseLightingState();

    // Restore pool lights, underwater light position/intensity, and red emergency lamp
    this.setAllLamps(7.5, 2.6);
    this.setUnderwaterLightPosition(0, -1.4, -2);
    this.setUnderwaterLight(5.5);
    this.setEmergencyLight(0.2, 0.2);

    // Restore pool floor, water opacity, color, flat base wave positions, and spores
    this.setPoolFloorVisible(true);
    this.setWaterDarkness(0);
    this.setWaterOpacity(0.82);
    const pos = this.waterGeo.attributes.position as THREE.BufferAttribute;
    (pos.array as Float32Array).set(this.waterBasePositions);
    pos.needsUpdate = true;
    this.waterGeo.computeVertexNormals();
    setSoftSporeOpacity(this.spores.material, 0);

    // Restore all intro cast containers & full rest poses
    this.introActorsGroup.visible = true;
    for (let i = 0; i < this.introCast.length; i++) {
      const actor = this.introCast[i];
      actor.container.visible = true;
      actor.container.position.set((i - 1) * 1.8, this.getTreadWaterY(actor.rig), 2.2);
      actor.container.rotation.set(0, Math.PI, 0);
      actor.rig.root.position.set(0, 0, 0);
      actor.rig.root.rotation.set(0, 0, 0);
      actor.rig.contactShadow.visible = false;
      resetCharacterRigPose(actor.rig);
    }

    // Reset animated demon cleanly to bajo_agua, hidden until Shot 3, glow off
    this.demonRoot.visible = false;
    if (this.demonMixer) {
      this.demonMixer.stopAllAction();
      this.demonCurrentClip = null;
      this.playDemonClip('bajo_agua', 0, true);
      this.demonMixer.update(0);
    } else {
      this.demonPendingClip = 'bajo_agua';
    }
    this.positionDemonSubmerged();
    this.setDemonGlow(0, 0);
  }
}
