import { crearBrillo } from './level2OtherSide';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { getSalaBuffer, HOJA_MESA, SALA_INFO, SALA_NODOS } from '../assets/control3d/salaControl';
import { WorldCollision } from '../assets/forest3d/worldCollision';
import {
  getOpenZones,
  hasAnyFragment,
  isHojaPointVisible,
  TornMapTextureManager,
} from '../assets/tornMapCanvas';
import type {
  CapturedSecrets,
  ClockId,
  EstadoPueblo,
  PublicPuzzleState,
  PublicTornMapState,
  Signo,
} from '../../shared/protocol';
import { CollisionWorldAdapter, WorldAdapter } from './worldAdapter';

export const CONTROL_ROOM_LIMITS = {
  MAX_REAL_LIGHTS: 3,
  MAX_SHADOW_LIGHTS: 1,
  MAX_TEXTURE_HZ: 8,
  MIN_TEXTURE_INTERVAL_SEC: 1 / 8,
  MAX_SCREEN_COLOR: 0.8,
  MAX_SCREEN_BYTE: 204, // Math.floor(0.8 * 255)
  MAX_LUZ_EMISSIVE: 0.72, // strictly below bloom threshold (1.15)
  CAMERA_MIN_Y: 0.18,
  CAMERA_MAX_Y: 3.22,
  CONSOLE_ZOOM_DURATION_SEC: 0.4,
  INTERACT_RADIUS: 1.6,
} as const;

export type ControlRoomStationKind = 'console' | 'clock' | 'mine_lever' | 'phone' | 'table' | 'cell_door' | 'offline';

export type ControlRoomActiveStation = 'console' | 'clock_1' | 'clock_2' | 'clock_3' | 'phone' | 'table' | null;

export interface ControlRoomInteractTarget {
  id: string;
  kind: ControlRoomStationKind;
  station: ControlRoomActiveStation;
  prompt: string;
  x: number;
  z: number;
  clockId?: ClockId;
  dist: number;
}

export interface ControlRoomCameraPose {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
}

export interface ControlRoomSyncState {
  puzzleState: PublicPuzzleState | null;
  tornMap: PublicTornMapState | null;
  capturedSecrets: CapturedSecrets | null;
  activeStation: ControlRoomActiveStation;
  remainingSec: number;
  isPueblo?: boolean;
  puebloState?: EstadoPueblo | null;
}

const CLOCK_ORDER: ReadonlyArray<{ n: 1 | 2 | 3; id: ClockId; label: string; station: ControlRoomActiveStation }> = [
  { n: 1, id: 'reloj_claro', label: 'Reloj del claro', station: 'clock_1' },
  { n: 2, id: 'reloj_guardabosques', label: 'Reloj del puesto de guardabosques', station: 'clock_2' },
  { n: 3, id: 'reloj_cabana', label: 'Reloj de la cabaña', station: 'clock_3' },
];

const SIGNO_LABEL: Record<Signo, string> = {
  pez: 'PEZ',
  luna: 'LUNA',
  hoja: 'HOJA',
};

const MINE_LEVER_ON_RAD = (-75 * Math.PI) / 180;
const PHONE_LIFT_M = 0.12;
const PHONE_DIAL_SPIN_SEC = 0.55;
const PHONE_VIBRATE_SEC = 2.6;
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);

function formatMMSS(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function formatHHMM(hora: number, minuto: number): string {
  return `${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}`;
}

/** Converts world (x, z) on the table sheet to normalized (u, v) in [0, 1]^2 using HOJA_MESA. */
export function worldToHojaUV(x: number, z: number): { u: number; v: number } | null {
  const u = (x - HOJA_MESA.x) / HOJA_MESA.ancho + 0.5;
  const v = (z - HOJA_MESA.z) / HOJA_MESA.alto + 0.5;
  if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
  const eps = 1e-6;
  if (u < -eps || u > 1 + eps || v < -eps || v > 1 + eps) return null;
  return {
    u: Math.max(0, Math.min(1, u)),
    v: Math.max(0, Math.min(1, v)),
  };
}

/** Converts normalized (u, v) to world position on the table sheet using HOJA_MESA. */
export function hojaUVToWorld(u: number, v: number): { x: number; y: number; z: number } {
  return {
    x: HOJA_MESA.x + (u - 0.5) * HOJA_MESA.ancho,
    y: HOJA_MESA.y,
    z: HOJA_MESA.z + (v - 0.5) * HOJA_MESA.alto,
  };
}

/** Clock hand angles in radians around local Z (negative clockwise, 0 at 12). */
export function computeClockHandAngles(hora: number, minuto: number): { hourZ: number; minuteZ: number } {
  const minuteZ = -(minuto / 60) * Math.PI * 2;
  const hourZ = -(((hora % 12) + minuto / 60) / 12) * Math.PI * 2;
  return { hourZ, minuteZ };
}

function drawSignoCanvas(ctx: CanvasRenderingContext2D, signo: Signo, cx: number, cy: number, r: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgb(108, 200, 146)';
  ctx.fillStyle = 'rgb(108, 200, 146)';
  ctx.lineWidth = Math.max(3, r * 0.14);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (signo === 'pez') {
    ctx.beginPath();
    ctx.moveTo(-r * 0.85, 0);
    ctx.quadraticCurveTo(-r * 0.25, -r * 0.65, r * 0.35, -r * 0.25);
    ctx.lineTo(r * 0.85, -r * 0.55);
    ctx.lineTo(r * 0.85, r * 0.55);
    ctx.lineTo(r * 0.35, r * 0.25);
    ctx.quadraticCurveTo(-r * 0.25, r * 0.65, -r * 0.85, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-r * 0.32, -r * 0.08, r * 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else if (signo === 'luna') {
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.68, Math.PI * 0.25, Math.PI * 1.55, false);
    ctx.quadraticCurveTo(-r * 0.05, 0, Math.cos(Math.PI * 0.25) * r * 0.68, Math.sin(Math.PI * 0.25) * r * 0.68);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-r * 0.68, r * 0.62);
    ctx.quadraticCurveTo(-r * 0.58, -r * 0.52, r * 0.68, -r * 0.62);
    ctx.quadraticCurveTo(r * 0.58, r * 0.52, -r * 0.68, r * 0.62);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.68, r * 0.62);
    ctx.lineTo(r * 0.28, -r * 0.24);
    ctx.stroke();
  }

  ctx.restore();
}

interface ClockRigEntry {
  n: 1 | 2 | 3;
  id: ClockId;
  label: string;
  station: ControlRoomActiveStation;
  hourNode: THREE.Object3D | null;
  minuteNode: THREE.Object3D | null;
  hourBaseQuat: THREE.Quaternion;
  minuteBaseQuat: THREE.Quaternion;
  curHourZ: number;
  curMinuteZ: number;
  offlineSpeedH: number;
  offlineSpeedM: number;
  center: THREE.Vector3;
  camPose: ControlRoomCameraPose;
}

interface StationAnchor {
  id: string;
  kind: ControlRoomStationKind;
  station: ControlRoomActiveStation;
  prompt: string;
  x: number;
  z: number;
  clockId?: ClockId;
}

/**
 * Loads the 3D Control Room for the `capturado` role with interactive stations.
 * - Uses dynamic `import()` of `salaControl.ts` only when needed.
 * - Owns its own `WorldCollision` + `CollisionWorldAdapter` with `puerta_celda` locked closed.
 * - Strictly caps real lights at 3 (only 1 casting shadows) and screen/luz_* luminance below bloom.
 * - Shares ONE static CanvasTexture across `pantalla_1..10`, updates `pantalla_tiempo` at 1 Hz,
 *   and throttles animated textures to <= 8 Hz strictly when visible inside the camera frustum.
 */
export class ControlRoomLevel {
  public readonly group = new THREE.Group();
  public readonly world: WorldAdapter;
  public readonly collision: WorldCollision;
  public isLoaded = false;

  private rootModel: THREE.Object3D | null = null;
  private disposed = false;

  // Lighting (strictly max 3 real lights, max 1 with shadows)
  private ceilingLight: THREE.SpotLight | null = null;
  private deskLight: THREE.PointLight | null = null;
  private consoleGlowLight: THREE.PointLight | null = null;
  private ceilingBulbMat: THREE.MeshStandardMaterial | null = null;
  private deskBulbMat: THREE.MeshStandardMaterial | null = null;
  private energyLightMats: Array<{
    mat: THREE.MeshStandardMaterial;
    onEmissive: THREE.Color;
    onColor: THREE.Color;
    offColor: THREE.Color;
  }> = [];
  private flickerTimer = 0;
  private flickerActive = false;
  private flickerDuration = 0;
  private flickerFactor = 1;

  // Interactive station nodes & poses
  private stationAnchors: StationAnchor[] = [];
  private sideScreenMeshes: THREE.Mesh[] = [];
  private mainScreenMesh: THREE.Mesh | null = null;
  private clockScreenMesh: THREE.Mesh | null = null;
  private doorClosedMesh: THREE.Object3D | null = null;

  private clocks: ClockRigEntry[] = [];
  private mineLeverNode: THREE.Object3D | null = null;
  private mineLeverBaseQuat = new THREE.Quaternion();
  private mineLeverAngleX = 0;

  private phoneHandsetNode: THREE.Object3D | null = null;
  private phoneHandsetBasePos = new THREE.Vector3();
  private phoneHandsetBaseQuat = new THREE.Quaternion();
  private phoneLiftCur = 0;
  private phoneVibrateTimer = 0;

  private phoneDialNode: THREE.Object3D | null = null;
  private phoneDialBaseQuat = new THREE.Quaternion();
  private phoneDialSpinTimer = 0;

  private mapSheetMesh: THREE.Mesh | null = null;
  private mapMarkTokenNode: THREE.Object3D | null = null;
  private readonly tornMapTexManager = new TornMapTextureManager();
  private readonly tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -HOJA_MESA.y);
  private readonly _planeHit = new THREE.Vector3();

  // Camera framing poses per zoomable station
  private readonly _consoleCamPos = new THREE.Vector3(0, 1.56, -2.05);
  private readonly _consoleCamLook = new THREE.Vector3(0, 1.55, -3.55);
  private readonly _tableCamPos = new THREE.Vector3(HOJA_MESA.x, HOJA_MESA.y + 1.12, HOJA_MESA.z + 0.06);
  private readonly _tableCamLook = new THREE.Vector3(HOJA_MESA.x, HOJA_MESA.y, HOJA_MESA.z);
  private readonly _phoneCamPos = new THREE.Vector3(-4.05, 1.38, 1.35);
  private readonly _phoneCamLook = new THREE.Vector3(-4.85, 1.15, 1.35);

  // Shared static CanvasTexture for pantalla_1..10
  private staticCanvas: HTMLCanvasElement;
  private staticCtx: CanvasRenderingContext2D | null;
  private staticImageData: ImageData | null = null;
  private staticTex: THREE.CanvasTexture;
  private staticAccum = 1;

  // Main screen CanvasTexture (valves + hearts / offline static / custom text)
  private mainCanvas: HTMLCanvasElement;
  private mainCtx: CanvasRenderingContext2D | null;
  private mainTex: THREE.CanvasTexture;
  private mainAccum = 1;
  private mainCustomText: string | null = null;
  private lastMainRenderKey = '';
  private mainNoiseCanvas: HTMLCanvasElement;
  private mainNoiseCtx: CanvasRenderingContext2D | null;
  private mainNoiseImageData: ImageData | null = null;

  // Match clock CanvasTexture (`pantalla_tiempo`) updated at 1 Hz
  private clockCanvas: HTMLCanvasElement;
  private clockCtx: CanvasRenderingContext2D | null;
  private clockTex: THREE.CanvasTexture;
  private lastClockSecond = -1;

  // Pre-allocated math temporaries (zero GC churn per frame)
  private readonly _frustum = new THREE.Frustum();
  private readonly _projScreenMat = new THREE.Matrix4();
  private readonly _tempBox = new THREE.Box3();
  private readonly _tempCenter = new THREE.Vector3();
  private readonly _tempSize = new THREE.Vector3();
  private readonly _tempQuat = new THREE.Quaternion();
  private readonly _tempWorldPos = new THREE.Vector3();

  private readonly ownedMaterials = new Set<THREE.Material>();
  private readonly ownedGeometries = new Set<THREE.BufferGeometry>();
  private readonly ownedTextures = new Set<THREE.Texture>();

  private lastEnergyPowered: boolean | null = null;

  constructor(private readonly isSoftwareGl: boolean) {
    this.group.name = 'control_room_3d';
    this.group.visible = false;

    this.collision = new WorldCollision(
      () => 0,
      (x, z) => x < -5.25 || x > 5.25 || z < -4.25 || z > 4.25,
    );
    this.collision.agregar('sala', SALA_INFO, { x: 0, y: 0, z: 0, yaw: 0 });
    // Cell door starts and stays locked closed
    this.collision.cerrarPuerta('sala', 'puerta_celda', true);

    this.world = new CollisionWorldAdapter(this.collision, () => false);

    // 1. Shared static texture for pantalla_1..10 (low-res CRT noise, max color <= 0.8)
    this.staticCanvas = document.createElement('canvas');
    this.staticCanvas.width = 96;
    this.staticCanvas.height = 64;
    this.staticCtx = this.staticCanvas.getContext('2d');
    if (this.staticCtx) {
      this.staticImageData = this.staticCtx.createImageData(96, 64);
    }
    this.staticTex = new THREE.CanvasTexture(this.staticCanvas);
    this.staticTex.colorSpace = THREE.SRGBColorSpace;
    this.staticTex.flipY = false;
    this.staticTex.minFilter = THREE.LinearFilter;
    this.staticTex.magFilter = THREE.LinearFilter;
    this.ownedTextures.add(this.staticTex);

    // 2. Main screen texture (`pantalla_principal`)
    this.mainCanvas = document.createElement('canvas');
    this.mainCanvas.width = 512;
    this.mainCanvas.height = 320;
    this.mainCtx = this.mainCanvas.getContext('2d');
    this.mainTex = new THREE.CanvasTexture(this.mainCanvas);
    this.mainTex.colorSpace = THREE.SRGBColorSpace;
    this.mainTex.flipY = false;
    this.mainTex.minFilter = THREE.LinearFilter;
    this.mainTex.magFilter = THREE.LinearFilter;
    this.ownedTextures.add(this.mainTex);

    this.mainNoiseCanvas = document.createElement('canvas');
    this.mainNoiseCanvas.width = 128;
    this.mainNoiseCanvas.height = 80;
    this.mainNoiseCtx = this.mainNoiseCanvas.getContext('2d');
    if (this.mainNoiseCtx) {
      this.mainNoiseImageData = this.mainNoiseCtx.createImageData(128, 80);
    }

    // 3. Match clock texture (`pantalla_tiempo`)
    this.clockCanvas = document.createElement('canvas');
    this.clockCanvas.width = 256;
    this.clockCanvas.height = 128;
    this.clockCtx = this.clockCanvas.getContext('2d');
    this.clockTex = new THREE.CanvasTexture(this.clockCanvas);
    this.clockTex.colorSpace = THREE.SRGBColorSpace;
    this.clockTex.flipY = false;
    this.clockTex.minFilter = THREE.LinearFilter;
    this.clockTex.magFilter = THREE.LinearFilter;
    this.ownedTextures.add(this.clockTex);

    this.paintSharedStatic();
    this.paintMainScreenOffline(false);
    this.paintClockScreen(0);
  }

  public async load(): Promise<void> {
    if (this.isLoaded || this.disposed) return;

    const buffer = await getSalaBuffer();
    if (this.disposed) return;

    const loader = new GLTFLoader();
    const gltf = await loader.parseAsync(buffer, '');
    if (this.disposed) {
      this.disposeObjectTree(gltf.scene);
      return;
    }

    const root = gltf.scene;
    root.name = 'sala_control_glb';
    this.rootModel = root;

    const sideScreenSet = new Set<string>(SALA_NODOS.pantallas);
    const energyNames = new Set<string>();
    for (let i = 1; i <= 12; i++) {
      energyNames.add(SALA_NODOS.energia(i));
      energyNames.add(`luz_energia_${i}`);
    }

    const ceilingLightPos = new THREE.Vector3(0, 3.22, 0.25);
    const deskLightPos = new THREE.Vector3(0, 1.32, 1.05);
    let foundCeilingNode = false;
    let foundDeskNode = false;

    const clampColorChannels = (color: THREE.Color, maxChannel: number): void => {
      color.r = Math.min(maxChannel, color.r);
      color.g = Math.min(maxChannel, color.g);
      color.b = Math.min(maxChannel, color.b);
    };

    const trackAndClampMaterial = (
      mat: THREE.Material,
      nodeName: string,
      parentName: string,
    ): THREE.Material => {
      const cloned = mat.clone();
      this.ownedMaterials.add(cloned);
      if (cloned instanceof THREE.MeshStandardMaterial) {
        if (cloned.map) this.ownedTextures.add(cloned.map);
        if (cloned.normalMap) this.ownedTextures.add(cloned.normalMap);
        if (cloned.roughnessMap) this.ownedTextures.add(cloned.roughnessMap);
        if (cloned.metalnessMap) this.ownedTextures.add(cloned.metalnessMap);
        if (cloned.emissiveMap) this.ownedTextures.add(cloned.emissiveMap);

        const mName = cloned.name || '';
        const isEnergy =
          /^luz_energia_([1-9]|1[0-2])$/.test(mName) ||
          energyNames.has(nodeName) ||
          energyNames.has(parentName);
        const isLuz =
          mName.startsWith('luz_') ||
          nodeName.startsWith('luz_') ||
          parentName.startsWith('luz_');

        if (isEnergy) {
          const onEmissive = cloned.emissive.clone();
          if (onEmissive.r + onEmissive.g + onEmissive.b < 0.05) {
            onEmissive.setRGB(0.22, 0.62, 0.36);
          }
          clampColorChannels(onEmissive, 0.55);
          const onColor = cloned.color.clone();
          clampColorChannels(onColor, 0.58);
          const offColor = new THREE.Color(0.06, 0.08, 0.07);
          cloned.color.copy(offColor);
          cloned.emissive.copy(onEmissive);
          cloned.emissiveIntensity = 0;
          cloned.toneMapped = true;
          this.energyLightMats.push({ mat: cloned, onEmissive, onColor, offColor });
        } else if (isLuz) {
          // PARTE F: keep all luz_* materials strictly below bloom threshold (1.15)
          clampColorChannels(cloned.color, 0.72);
          clampColorChannels(cloned.emissive, 0.72);
          cloned.emissiveIntensity = Math.min(cloned.emissiveIntensity, CONTROL_ROOM_LIMITS.MAX_LUZ_EMISSIVE);
          cloned.toneMapped = true;
        }
      }
      return cloned;
    };

    const makeScreenMaterial = (tex: THREE.CanvasTexture, name: string): THREE.MeshBasicMaterial => {
      const cap = CONTROL_ROOM_LIMITS.MAX_SCREEN_COLOR;
      const mat = new THREE.MeshBasicMaterial({
        name,
        map: tex,
        color: new THREE.Color(cap, cap, cap),
        toneMapped: true,
      });
      this.ownedMaterials.add(mat);
      return mat;
    };

    const sideScreenMat = makeScreenMaterial(this.staticTex, 'ctrl_side_static_shared');
    const mainScreenMat = makeScreenMaterial(this.mainTex, 'ctrl_main_screen');
    const clockScreenMat = makeScreenMaterial(this.clockTex, 'ctrl_clock_screen');

    const mapSheetMat = new THREE.MeshStandardMaterial({
      name: 'ctrl_hoja_mapa',
      map: this.tornMapTexManager.texture,
      color: new THREE.Color(0.8, 0.8, 0.8),
      roughness: 0.92,
      metalness: 0,
      transparent: true,
      alphaTest: 0.05,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.ownedMaterials.add(mapSheetMat);

    // First pass: capture animated/interactive node references & initial transforms
    const offlineNodeNames = new Set<string>([
      SALA_NODOS.giro,
      SALA_NODOS.aguja,
      ...SALA_NODOS.alarmas,
      ...SALA_NODOS.puertas,
    ]);
    for (let i = 1; i <= 6; i++) offlineNodeNames.add(SALA_NODOS.farol(i));
    for (let i = 1; i <= 10; i++) offlineNodeNames.add(SALA_NODOS.botonCamara(i));

    const offlineNodes: Array<{ name: string; obj: THREE.Object3D }> = [];

    root.traverse((obj) => {
      if (obj.name === 'luces_techo') {
        this._tempBox.setFromObject(obj);
        if (!this._tempBox.isEmpty()) {
          this._tempBox.getCenter(ceilingLightPos);
          ceilingLightPos.y = Math.min(3.22, ceilingLightPos.y - 0.08);
          foundCeilingNode = true;
        }
      } else if (obj.name === 'luz_mesa') {
        this._tempBox.setFromObject(obj);
        if (!this._tempBox.isEmpty()) {
          this._tempBox.getCenter(deskLightPos);
          deskLightPos.y = Math.max(0.95, deskLightPos.y + 0.05);
          foundDeskNode = true;
        }
      } else if (obj.name === 'puerta_celda') {
        this.doorClosedMesh = obj;
      } else if (obj.name === SALA_NODOS.mina) {
        this.mineLeverNode = obj;
        this.mineLeverBaseQuat.copy(obj.quaternion);
      } else if (obj.name === SALA_NODOS.auricular) {
        this.phoneHandsetNode = obj;
        this.phoneHandsetBasePos.copy(obj.position);
        this.phoneHandsetBaseQuat.copy(obj.quaternion);
      } else if (obj.name === SALA_NODOS.disco) {
        this.phoneDialNode = obj;
        this.phoneDialBaseQuat.copy(obj.quaternion);
      } else if (obj.name === SALA_NODOS.marca) {
        this.mapMarkTokenNode = obj;
        obj.visible = false;
      } else if (offlineNodeNames.has(obj.name)) {
        offlineNodes.push({ name: obj.name, obj });
      }

      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.geometry) this.ownedGeometries.add(obj.geometry);

      const nodeName = obj.name || obj.parent?.name || '';
      const parentName = obj.parent?.name || '';
      const origMats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const matNames = origMats.map((m) => m?.name || '');

      const isSideScreen =
        sideScreenSet.has(nodeName) || matNames.some((n) => sideScreenSet.has(n));
      const isMainScreen =
        nodeName === SALA_NODOS.principal || matNames.includes(SALA_NODOS.principal);
      const isClockScreen =
        nodeName === SALA_NODOS.tiempo || matNames.includes(SALA_NODOS.tiempo);
      const isMapSheet =
        nodeName === SALA_NODOS.mapa || matNames.includes(SALA_NODOS.mapa);

      if (isMainScreen) {
        obj.material = mainScreenMat;
        obj.castShadow = false;
        obj.receiveShadow = false;
        this.mainScreenMesh = obj;
        return;
      }
      if (isClockScreen) {
        obj.material = clockScreenMat;
        obj.castShadow = false;
        obj.receiveShadow = false;
        this.clockScreenMesh = obj;
        return;
      }
      if (isSideScreen) {
        obj.material = sideScreenMat;
        obj.castShadow = false;
        obj.receiveShadow = false;
        this.sideScreenMeshes.push(obj);
        return;
      }
      if (isMapSheet) {
        obj.material = mapSheetMat;
        obj.castShadow = false;
        obj.receiveShadow = true;
        this.mapSheetMesh = obj;
        return;
      }

      const isCeilingLight = nodeName === 'luces_techo' || parentName === 'luces_techo';
      const isDeskLight = nodeName === 'luz_mesa' || parentName === 'luz_mesa';

      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => trackAndClampMaterial(m, nodeName, parentName));
      } else if (obj.material) {
        const cloned = trackAndClampMaterial(obj.material, nodeName, parentName);
        obj.material = cloned;
        if (isCeilingLight && cloned instanceof THREE.MeshStandardMaterial) {
          cloned.emissive.setRGB(0.56, 0.66, 0.68);
          cloned.emissiveIntensity = 0.68;
          this.ceilingBulbMat = cloned;
        } else if (isDeskLight && cloned instanceof THREE.MeshStandardMaterial) {
          cloned.emissive.setRGB(0.68, 0.5, 0.28);
          cloned.emissiveIntensity = 0.7;
          this.deskBulbMat = cloned;
        }
      }

      obj.castShadow = !isCeilingLight && !isDeskLight && !this.isSoftwareGl;
      obj.receiveShadow = true;
    });

    this.group.add(root);
    root.updateMatrixWorld(true);

    // Build clocks rig from actual GLB nodes (preserving initial tilt quaternions)
    this.clocks = CLOCK_ORDER.map((meta, idx) => {
      const hourNode = root.getObjectByName(SALA_NODOS.hora(meta.n)) ?? null;
      const minuteNode = root.getObjectByName(SALA_NODOS.minuto(meta.n)) ?? null;
      const hourBaseQuat = hourNode ? hourNode.quaternion.clone() : new THREE.Quaternion();
      const minuteBaseQuat = minuteNode ? minuteNode.quaternion.clone() : new THREE.Quaternion();

      const center = new THREE.Vector3(-4.92, 1.85, -1.6 + idx * 1.15);
      const refNode = hourNode ?? minuteNode;
      if (refNode) {
        refNode.getWorldPosition(center);
      }

      // Frame the wall clock straight-on from the interior (+X looking toward -X west wall)
      const camPos = new THREE.Vector3(
        Math.min(-3.65, center.x + 1.15),
        THREE.MathUtils.clamp(center.y, CONTROL_ROOM_LIMITS.CAMERA_MIN_Y + 0.2, CONTROL_ROOM_LIMITS.CAMERA_MAX_Y - 0.2),
        center.z,
      );
      const camLook = center.clone();

      return {
        n: meta.n,
        id: meta.id,
        label: meta.label,
        station: meta.station,
        hourNode,
        minuteNode,
        hourBaseQuat,
        minuteBaseQuat,
        curHourZ: 0,
        curMinuteZ: 0,
        offlineSpeedH: 0.14 + idx * 0.09,
        offlineSpeedM: 0.58 + idx * 0.24,
        center,
        camPose: { position: camPos, lookAt: camLook },
      };
    });

    // Precompute main console zoom camera pose from actual `pantalla_principal` bounds
    if (this.mainScreenMesh) {
      this._tempBox.setFromObject(this.mainScreenMesh);
      this._tempBox.getCenter(this._tempCenter);
      this._tempBox.getSize(this._tempSize);
      const dist = Math.max(1.05, Math.min(1.65, Math.max(this._tempSize.x, this._tempSize.y) * 1.18));
      this._consoleCamLook.copy(this._tempCenter);
      this._consoleCamPos.set(this._tempCenter.x, this._tempCenter.y + 0.04, this._tempCenter.z + dist);
      this._consoleCamPos.y = THREE.MathUtils.clamp(
        this._consoleCamPos.y,
        CONTROL_ROOM_LIMITS.CAMERA_MIN_Y + 0.15,
        CONTROL_ROOM_LIMITS.CAMERA_MAX_Y - 0.15,
      );
      this._consoleCamPos.z = Math.min(-0.85, this._consoleCamPos.z);
    }

    // Precompute phone camera pose from actual handset/dial position if present
    const phoneRef = this.phoneHandsetNode ?? this.phoneDialNode;
    if (phoneRef) {
      phoneRef.getWorldPosition(this._tempCenter);
      this._phoneCamLook.copy(this._tempCenter);
      this._phoneCamPos.set(
        THREE.MathUtils.clamp(this._tempCenter.x + 0.85, -4.75, 4.75),
        THREE.MathUtils.clamp(this._tempCenter.y + 0.28, CONTROL_ROOM_LIMITS.CAMERA_MIN_Y + 0.2, CONTROL_ROOM_LIMITS.CAMERA_MAX_Y - 0.2),
        THREE.MathUtils.clamp(this._tempCenter.z + 0.35, -3.75, 3.75),
      );
    }

    // Build unified station anchor list (closest < 1.3 m wins!)
    this.stationAnchors = [];
    const [cx, , cz] = SALA_INFO.puntos.consola_centro;
    this.stationAnchors.push({ id: 'consola_centro', kind: 'console', station: 'console', prompt: 'Ver consola', x: cx, z: cz });

    const [mx, , mz] = SALA_INFO.puntos.mesa;
    this.stationAnchors.push({ id: 'mesa', kind: 'table', station: 'table', prompt: 'Ver mapa', x: mx, z: mz });

    const [tx, , tz] = SALA_INFO.puntos.telefono;
    this.stationAnchors.push({ id: 'telefono', kind: 'phone', station: 'phone', prompt: 'Usar teléfono', x: tx, z: tz });

    const [px, , pz] = SALA_INFO.puntos.puerta;
    this.stationAnchors.push({ id: 'puerta', kind: 'cell_door', station: null, prompt: 'Probar puerta', x: px, z: pz });

    if (this.mineLeverNode) {
      this.mineLeverNode.getWorldPosition(this._tempCenter);
      this.stationAnchors.push({
        id: 'palanca_mina',
        kind: 'mine_lever',
        station: null,
        prompt: 'Palanca de la mina',
        x: this._tempCenter.x,
        z: this._tempCenter.z,
      });
    }

    for (const clk of this.clocks) {
      this.stationAnchors.push({
        id: `reloj_${clk.n}`,
        kind: 'clock',
        station: clk.station,
        prompt: clk.label,
        x: clk.center.x,
        z: clk.center.z,
        clockId: clk.id,
      });
    }

    // Unconnected stations ("Sin conexión")
    const [lx, , lz] = SALA_INFO.puntos.consola_izquierda;
    this.stationAnchors.push({ id: 'consola_izquierda', kind: 'offline', station: null, prompt: 'Sin conexión', x: lx, z: lz });
    const [rx, , rz] = SALA_INFO.puntos.consola_derecha;
    this.stationAnchors.push({ id: 'consola_derecha', kind: 'offline', station: null, prompt: 'Sin conexión', x: rx, z: rz });
    const [bx, , bz] = SALA_INFO.puntos.buzon;
    this.stationAnchors.push({ id: 'buzon', kind: 'offline', station: null, prompt: 'Sin conexión', x: bx, z: bz });

    for (const entry of offlineNodes) {
      entry.obj.getWorldPosition(this._tempCenter);
      this.stationAnchors.push({
        id: entry.name,
        kind: 'offline',
        station: null,
        prompt: 'Sin conexión',
        x: this._tempCenter.x,
        z: this._tempCenter.z,
      });
    }

    // Build EXACTLY 3 real lights (only 1 casts shadows)
    this.ceilingLight = new THREE.SpotLight(0xd2e4e8, 12.5, 13.5, Math.PI * 0.48, 0.78, 1.35);
    this.ceilingLight.position.set(
      foundCeilingNode ? ceilingLightPos.x : 0,
      foundCeilingNode ? ceilingLightPos.y : 3.22,
      foundCeilingNode ? ceilingLightPos.z : 0.25,
    );
    this.ceilingLight.target.position.set(0, 0, 0.25);
    this.ceilingLight.castShadow = !this.isSoftwareGl;
    this.ceilingLight.shadow.mapSize.set(512, 512);
    this.ceilingLight.shadow.bias = -0.0012;
    this.ceilingLight.shadow.normalBias = 0.03;
    this.ceilingLight.shadow.camera.near = 0.4;
    this.ceilingLight.shadow.camera.far = 11.5;
    this.group.add(this.ceilingLight, this.ceilingLight.target);

    this.deskLight = new THREE.PointLight(0xffc682, 4.4, 5.8, 1.6);
    this.deskLight.position.set(
      foundDeskNode ? deskLightPos.x : 0,
      foundDeskNode ? deskLightPos.y : 1.35,
      foundDeskNode ? deskLightPos.z : 1.05,
    );
    this.deskLight.castShadow = false;
    this.group.add(this.deskLight);

    this.consoleGlowLight = new THREE.PointLight(0x34d399, 3.8, 6.8, 1.5);
    this.consoleGlowLight.position.set(
      this._consoleCamLook.x,
      Math.max(1.25, this._consoleCamLook.y),
      this._consoleCamLook.z + 0.85,
    );
    this.consoleGlowLight.castShadow = false;
    this.group.add(this.consoleGlowLight);

    if (this.doorClosedMesh) {
      this.doorClosedMesh.rotation.y = 0;
    }

    this.flickerTimer = 4.2 + Math.random() * 5.0;
    this.isLoaded = true;
  }

  private marcaPaso: THREE.Group | null = null;
  /** Pone una luz sobre la estacion que toca aprender. null la quita. */
  public senalar(id: string | null): void {
    const a = id ? this.stationAnchors.find((q) => q.id === id) : null;
    if (!a) { if (this.marcaPaso) this.marcaPaso.visible = false; return; }
    if (!this.marcaPaso) { this.marcaPaso = crearBrillo(0x8dffb4, 1.25); this.group.add(this.marcaPaso); }
    this.marcaPaso.visible = true;
    this.marcaPaso.position.set(a.x, 0.12, a.z);
  }

  public getSpawnPoint(): { x: number; y: number; z: number; yaw: number } {
    const [x, y, z] = SALA_INFO.puntos.inicio;
    return { x, y, z, yaw: Math.PI * 0.86 };
  }

  public getMainConsoleCameraPose(): ControlRoomCameraPose {
    return {
      position: this._consoleCamPos.clone(),
      lookAt: this._consoleCamLook.clone(),
    };
  }

  public getStationCameraPose(station: ControlRoomActiveStation, aspect = 1.6): ControlRoomCameraPose {
    if (station === 'table') {
      // Pull up slightly on narrow portrait screens so the full sheet stays framed
      const extraY = aspect < 1 ? (1 - aspect) * 0.65 + 0.22 : 0;
      return {
        position: new THREE.Vector3(
          this._tableCamPos.x,
          Math.min(CONTROL_ROOM_LIMITS.CAMERA_MAX_Y - 0.1, this._tableCamPos.y + extraY),
          this._tableCamPos.z,
        ),
        lookAt: this._tableCamLook.clone(),
      };
    }
    if (station === 'phone') {
      return {
        position: this._phoneCamPos.clone(),
        lookAt: this._phoneCamLook.clone(),
      };
    }
    if (station === 'clock_1' || station === 'clock_2' || station === 'clock_3') {
      const idx = station === 'clock_1' ? 0 : station === 'clock_2' ? 1 : 2;
      const clk = this.clocks[idx];
      if (clk) {
        return {
          position: clk.camPose.position.clone(),
          lookAt: clk.camPose.lookAt.clone(),
        };
      }
    }
    return this.getMainConsoleCameraPose();
  }

  /**
   * Returns the closest interactive station strictly within < 1.3 m horizontally, or null.
   */
  public getInteractTarget(
    playerPos: THREE.Vector3,
    radioPowered = false,
    isPueblo = false,
  ): ControlRoomInteractTarget | null {
    let best: ControlRoomInteractTarget | null = null;
    const maxDist = CONTROL_ROOM_LIMITS.INTERACT_RADIUS;

    for (const anchor of this.stationAnchors) {
      const dist = Math.hypot(playerPos.x - anchor.x, playerPos.z - anchor.z);
      if (dist >= maxDist) continue;
      const disabledInPueblo =
        isPueblo &&
        (anchor.kind === 'clock' || anchor.kind === 'mine_lever');
      const effectiveKind = disabledInPueblo ? 'offline' : anchor.kind;
      const anchorActive = effectiveKind !== 'offline';
      const bestActive = best ? best.kind !== 'offline' : false;
      const wins =
        !best ||
        (anchorActive && !bestActive) ||
        (anchorActive === bestActive && dist < best.dist);
      if (wins) {
        let prompt = disabledInPueblo ? 'Sin conexión' : anchor.prompt;
        if (isPueblo && anchor.kind === 'table') {
          prompt = 'Ver mapa de Valdeluna';
        } else if (!disabledInPueblo && anchor.kind === 'mine_lever' && !radioPowered) {
          prompt = 'No responde';
        }
        best = {
          id: anchor.id,
          kind: effectiveKind,
          station: disabledInPueblo ? null : anchor.station,
          prompt,
          x: anchor.x,
          z: anchor.z,
          clockId: disabledInPueblo ? undefined : anchor.clockId,
          dist,
        };
      }
    }
    return best;
  }

  /** Public helper for prologue/scripted scenes: overrides `pantalla_principal` text when non-null. */
  public setMainScreenText(text: string | null): void {
    this.mainCustomText = text;
    this.mainAccum = 1;
    this.lastMainRenderKey = '__dirty__';
  }

  /** Triggers one full turn (360° on local Y axis) on `disco_telefono` when sending a chat message. */
  public triggerPhoneDialSpin(): void {
    this.phoneDialSpinTimer = PHONE_DIAL_SPIN_SEC;
  }

  /** Triggers handset vibration when an incoming message arrives while the phone is not in use. */
  public triggerPhoneIncoming(): void {
    this.phoneVibrateTimer = PHONE_VIBRATE_SEC;
  }

  /** Raycasts onto `hoja_mapa` / the `HOJA_MESA` plane and returns normalized (u, v) in [0, 1]^2. */
  public raycastMapSheet(raycaster: THREE.Raycaster): { u: number; v: number } | null {
    if (!this.isLoaded) return null;
    if (this.mapSheetMesh) {
      const hits = raycaster.intersectObject(this.mapSheetMesh, false);
      if (hits.length > 0) {
        const uv = worldToHojaUV(hits[0].point.x, hits[0].point.z);
        if (uv) return uv;
      }
    }
    if (raycaster.ray.intersectPlane(this.tablePlane, this._planeHit)) {
      return worldToHojaUV(this._planeHit.x, this._planeHit.z);
    }
    return null;
  }

  /** Returns clock metadata for HUD headers while zoomed into a clock. */
  public getClockInfo(station: ControlRoomActiveStation): { label: string; id: ClockId } | null {
    const idx = station === 'clock_1' ? 0 : station === 'clock_2' ? 1 : station === 'clock_3' ? 2 : -1;
    const clk = this.clocks[idx];
    return clk ? { label: clk.label, id: clk.id } : null;
  }

  public update(
    dt: number,
    elapsed: number,
    camera: THREE.Camera,
    sync: ControlRoomSyncState,
    reducedMotion: boolean,
  ): void {
    if (!this.isLoaded || !this.group.visible) return;

    const isPueblo = Boolean(sync.isPueblo);
    const radioPowered = isPueblo ? false : Boolean(sync.puzzleState?.radioPowered);
    const secrets = radioPowered ? sync.capturedSecrets : null;
    const mineLampOn = isPueblo ? false : Boolean(sync.puzzleState?.mineLampOn);

    // 1. Occasional dim fluorescent ceiling flicker
    if (this.ceilingLight) {
      if (reducedMotion) {
        this.flickerFactor = 1;
      } else if (this.flickerActive) {
        this.flickerDuration -= dt;
        this.flickerFactor = Math.sin(elapsed * 44) > 0.15 ? 0.35 : 0.88;
        if (this.flickerDuration <= 0) {
          this.flickerActive = false;
          this.flickerFactor = 1;
          this.flickerTimer = 4.5 + Math.random() * 8.5;
        }
      } else {
        this.flickerTimer -= dt;
        this.flickerFactor = 0.94 + Math.sin(elapsed * 5.2) * 0.04;
        if (this.flickerTimer <= 0) {
          this.flickerActive = true;
          this.flickerDuration = 0.16 + Math.random() * 0.34;
        }
      }
      this.ceilingLight.intensity = 12.5 * this.flickerFactor;
      if (this.ceilingBulbMat) {
        this.ceilingBulbMat.emissiveIntensity = 0.68 * this.flickerFactor;
      }
    }

    if (this.deskLight) {
      const dFactor = reducedMotion ? 1 : 0.96 + Math.sin(elapsed * 2.1) * 0.04;
      this.deskLight.intensity = 4.4 * dFactor;
      if (this.deskBulbMat) {
        this.deskBulbMat.emissiveIntensity = 0.7 * dFactor;
      }
    }

    if (this.consoleGlowLight) {
      const base = radioPowered ? 4.0 : 3.0;
      const pulse = reducedMotion ? 1 : 0.94 + Math.sin(elapsed * 3.1) * 0.06;
      this.consoleGlowLight.intensity = base * pulse;
    }

    // PARTE F: `luz_energia_1..12` off without signal, dim with signal
    if (this.lastEnergyPowered !== radioPowered) {
      this.lastEnergyPowered = radioPowered;
      for (const entry of this.energyLightMats) {
        if (radioPowered) {
          entry.mat.color.copy(entry.onColor);
          entry.mat.emissive.copy(entry.onEmissive);
          entry.mat.emissiveIntensity = 0.36;
        } else {
          entry.mat.color.copy(entry.offColor);
          entry.mat.emissiveIntensity = 0;
        }
      }
    }

    // 2. Clocks: hands spin slowly/aimlessly offline; point to exact target hours with signal
    for (const clk of this.clocks) {
      if (secrets) {
        const target = secrets.horaCorrecta[clk.id];
        const { hourZ, minuteZ } = computeClockHandAngles(target.hora, target.minuto);
        const lerpRate = reducedMotion ? 1 : Math.min(1, dt * 6.5);
        clk.curHourZ += (hourZ - clk.curHourZ) * lerpRate;
        clk.curMinuteZ += (minuteZ - clk.curMinuteZ) * lerpRate;
      } else if (!reducedMotion) {
        clk.curHourZ -= clk.offlineSpeedH * dt;
        clk.curMinuteZ -= clk.offlineSpeedM * dt;
      }

      if (clk.hourNode) {
        this._tempQuat.setFromAxisAngle(_axisZ, clk.curHourZ);
        clk.hourNode.quaternion.copy(clk.hourBaseQuat).multiply(this._tempQuat);
      }
      if (clk.minuteNode) {
        this._tempQuat.setFromAxisAngle(_axisZ, clk.curMinuteZ);
        clk.minuteNode.quaternion.copy(clk.minuteBaseQuat).multiply(this._tempQuat);
      }
    }

    // 3. Mine lever (`palanca_mina`): rotates on local X from 0 (off) to -75 deg (on)
    if (this.mineLeverNode) {
      const targetAngleX = mineLampOn ? MINE_LEVER_ON_RAD : 0;
      const step = reducedMotion ? 1 : Math.min(1, dt * 9);
      this.mineLeverAngleX += (targetAngleX - this.mineLeverAngleX) * step;
      this._tempQuat.setFromAxisAngle(_axisX, this.mineLeverAngleX);
      this.mineLeverNode.quaternion.copy(this.mineLeverBaseQuat).multiply(this._tempQuat);
    }

    // 4. Telephone handset (`auricular`): lifts +0.12 m when active; vibrates on incoming msg
    const phoneInUse = sync.activeStation === 'phone';
    if (phoneInUse) {
      this.phoneVibrateTimer = 0;
    } else if (this.phoneVibrateTimer > 0) {
      this.phoneVibrateTimer = Math.max(0, this.phoneVibrateTimer - dt);
    }
    if (this.phoneHandsetNode) {
      const targetLift = phoneInUse ? PHONE_LIFT_M : 0;
      const liftLerp = reducedMotion ? 1 : Math.min(1, dt * 10);
      this.phoneLiftCur += (targetLift - this.phoneLiftCur) * liftLerp;
      const vibOffset =
        !reducedMotion && this.phoneVibrateTimer > 0 ? Math.sin(elapsed * 58) * 0.008 : 0;
      const vibRot =
        !reducedMotion && this.phoneVibrateTimer > 0 ? Math.sin(elapsed * 52) * 0.06 : 0;
      this.phoneHandsetNode.position.set(
        this.phoneHandsetBasePos.x,
        this.phoneHandsetBasePos.y + this.phoneLiftCur + Math.abs(vibOffset),
        this.phoneHandsetBasePos.z + vibOffset,
      );
      this._tempQuat.setFromAxisAngle(_axisZ, vibRot);
      this.phoneHandsetNode.quaternion.copy(this.phoneHandsetBaseQuat).multiply(this._tempQuat);
    }

    // 5. Rotary dial (`disco_telefono`): one full turn around local Y on send
    if (this.phoneDialNode) {
      let dialAngleY = 0;
      if (this.phoneDialSpinTimer > 0) {
        this.phoneDialSpinTimer = Math.max(0, this.phoneDialSpinTimer - dt);
        const progress = 1 - this.phoneDialSpinTimer / PHONE_DIAL_SPIN_SEC;
        dialAngleY = -progress * Math.PI * 2;
      }
      this._tempQuat.setFromAxisAngle(_axisY, dialAngleY);
      this.phoneDialNode.quaternion.copy(this.phoneDialBaseQuat).multiply(this._tempQuat);
    }

    // 6. Table torn map (`hoja_mapa`) and mark token (`ficha_marca`)
    const effectiveTornMap = isPueblo ? null : sync.tornMap;
    this.tornMapTexManager.sync(effectiveTornMap);
    if (this.mapMarkTokenNode) {
      const openZones = getOpenZones(effectiveTornMap);
      const mark = effectiveTornMap?.marcaCapturado ?? null;
      const showMark = Boolean(
        mark && hasAnyFragment(effectiveTornMap) && isHojaPointVisible(openZones, mark.u, mark.v),
      );
      this.mapMarkTokenNode.visible = showMark;
      if (showMark && mark) {
        const wp = hojaUVToWorld(mark.u, mark.v);
        this._tempWorldPos.set(wp.x, wp.y + 0.006, wp.z);
        if (this.mapMarkTokenNode.parent) {
          this.mapMarkTokenNode.parent.worldToLocal(this._tempWorldPos);
        }
        this.mapMarkTokenNode.position.copy(this._tempWorldPos);
      }
    }

    // 7. Frustum check so offscreen animated textures never update
    this._projScreenMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._projScreenMat);

    const anySideVisible = this.sideScreenMeshes.some((m) => this.isMeshInFrustum(m));
    const mainVisible = this.mainScreenMesh ? this.isMeshInFrustum(this.mainScreenMesh) : false;
    const clockVisible = this.clockScreenMesh ? this.isMeshInFrustum(this.clockScreenMesh) : false;

    const minInterval = CONTROL_ROOM_LIMITS.MIN_TEXTURE_INTERVAL_SEC;

    if (anySideVisible && !reducedMotion) {
      this.staticAccum += dt;
      if (this.staticAccum >= minInterval) {
        this.staticAccum = this.staticAccum % minInterval;
        this.paintSharedStatic();
      }
    }

    // Main screen (`pantalla_principal`): <= 8 Hz when visible or state changed
    const burnedCount = sync.puzzleState?.burnedHearts.length ?? 0;
    const heartsReq = sync.puzzleState?.heartsRequired ?? 3;
    const turnedCount = sync.puzzleState?.turnedValves.length ?? 0;
    const lakeDrained = Boolean(sync.puzzleState?.lakeDrained);
    const valvesKey = secrets ? secrets.ordenValvulas.join(',') : 'none';
    const puebloState = isPueblo ? (sync.puebloState ?? null) : null;
    const effectiveCustomText = this.mainCustomText;
    const renderKey =
      effectiveCustomText !== null
        ? `custom:${effectiveCustomText}`
        : isPueblo
          ? `pueblo:${puebloState ? `${puebloState.puestos}/${puebloState.total}:${puebloState.luz ? 1 : 0}:${Math.round(puebloState.porton * 100)}:${puebloState.objetivo}` : 'wait'}`
          : !radioPowered || !secrets
            ? 'offline'
            : `online:${valvesKey}:${turnedCount}:${lakeDrained ? 1 : 0}:${burnedCount}/${heartsReq}`;
    const stateChanged = renderKey !== this.lastMainRenderKey;

    if (mainVisible) {
      const animatingStatic = effectiveCustomText !== null || (!isPueblo && (!radioPowered || !secrets));
      this.mainAccum += dt;
      if (stateChanged || (animatingStatic && !reducedMotion && this.mainAccum >= minInterval)) {
        this.mainAccum = stateChanged ? 0 : this.mainAccum % minInterval;
        this.lastMainRenderKey = renderKey;
        if (effectiveCustomText !== null) {
          this.paintMainScreenCustom(effectiveCustomText, reducedMotion);
        } else if (isPueblo) {
          this.paintMainScreenPueblo(puebloState, reducedMotion);
        } else if (!radioPowered || !secrets) {
          this.paintMainScreenOffline(reducedMotion);
        } else {
          this.paintMainScreenOnline(secrets.ordenValvulas, turnedCount, lakeDrained, burnedCount, heartsReq);
        }
      }
    }

    // Match clock (`pantalla_tiempo`): updated strictly once per second when visible
    const wholeSec = Math.max(0, Math.ceil(sync.remainingSec));
    if (clockVisible && wholeSec !== this.lastClockSecond) {
      this.lastClockSecond = wholeSec;
      this.paintClockScreen(wholeSec);
    }
  }

  private isMeshInFrustum(mesh: THREE.Mesh): boolean {
    if (!mesh.visible) return false;
    this._tempBox.setFromObject(mesh);
    if (this._tempBox.isEmpty()) return false;
    return this._frustum.intersectsBox(this._tempBox);
  }

  private paintSharedStatic(): void {
    const ctx = this.staticCtx;
    const img = this.staticImageData;
    if (!ctx || !img) return;
    const cap = CONTROL_ROOM_LIMITS.MAX_SCREEN_BYTE;
    const data = img.data;
    for (let i = 0; i < data.length; i += 4) {
      const r = Math.random();
      const luma = r > 0.84 ? 95 + Math.floor(Math.random() * 85) : 14 + Math.floor(r * 52);
      const clamped = Math.min(cap, luma);
      data[i] = Math.floor(clamped * 0.24);
      data[i + 1] = clamped;
      data[i + 2] = Math.floor(clamped * 0.36);
      data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (let y = 0; y < this.staticCanvas.height; y += 3) {
      ctx.fillRect(0, y, this.staticCanvas.width, 1);
    }
    this.staticTex.needsUpdate = true;
  }

  private drawMainStaticBg(ctx: CanvasRenderingContext2D, w: number, h: number, reducedMotion: boolean): void {
    const cap = CONTROL_ROOM_LIMITS.MAX_SCREEN_BYTE;
    if (this.mainNoiseCtx && this.mainNoiseImageData) {
      const nd = this.mainNoiseImageData.data;
      for (let i = 0; i < nd.length; i += 4) {
        const n = reducedMotion ? ((i / 4) % 7) / 7 : Math.random();
        const v = n > 0.85 ? 68 + Math.floor(n * 42) : Math.floor(n * 28);
        const c = Math.min(cap, v);
        nd[i] = Math.floor(c * 0.22);
        nd[i + 1] = c;
        nd[i + 2] = Math.floor(c * 0.38);
        nd[i + 3] = 255;
      }
      this.mainNoiseCtx.putImageData(this.mainNoiseImageData, 0, 0);
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.drawImage(this.mainNoiseCanvas, 0, 0, w, h);
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
  }

  private drawWrappedText(
    ctx: CanvasRenderingContext2D,
    text: string,
    cx: number,
    cy: number,
    maxWidth: number,
    lineHeight: number,
  ): void {
    const words = text.split(' ');
    const lines: string[] = [];
    let cur = '';
    for (const word of words) {
      const next = cur ? `${cur} ${word}` : word;
      if (ctx.measureText(next).width > maxWidth && cur) {
        lines.push(cur);
        cur = word;
      } else {
        cur = next;
      }
    }
    if (cur) lines.push(cur);
    const startY = cy - ((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, idx) => ctx.fillText(line, cx, startY + idx * lineHeight));
  }

  private paintMainScreenCustom(text: string, reducedMotion: boolean): void {
    const ctx = this.mainCtx;
    if (!ctx) return;
    const w = this.mainCanvas.width;
    const h = this.mainCanvas.height;
    ctx.fillStyle = '#031108';
    ctx.fillRect(0, 0, w, h);
    this.drawMainStaticBg(ctx, w, h, reducedMotion);
    ctx.strokeStyle = 'rgb(42, 165, 98)';
    ctx.lineWidth = 4;
    ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgb(88, 196, 132)';
    ctx.font = text.length > 18 ? 'bold 30px monospace' : 'bold 42px monospace';
    this.drawWrappedText(ctx, text, w / 2, h / 2, w - 80, 42);
    this.mainTex.needsUpdate = true;
  }

  private paintMainScreenPueblo(estado: EstadoPueblo | null, reducedMotion: boolean): void {
    const ctx = this.mainCtx;
    if (!ctx) return;
    const w = this.mainCanvas.width;
    const h = this.mainCanvas.height;
    ctx.fillStyle = '#031108';
    ctx.fillRect(0, 0, w, h);
    if (!estado) {
      this.drawMainStaticBg(ctx, w, h, reducedMotion);
    } else {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
      for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
    }

    ctx.strokeStyle = 'rgb(42, 165, 98)';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgb(62, 182, 114)';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('VALDELUNA · SEÑAL ACTIVA', w / 2, 46);

    ctx.strokeStyle = 'rgba(42, 165, 98, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(32, 68);
    ctx.lineTo(w - 32, 68);
    ctx.stroke();

    const objetivo = estado?.objetivo ?? 'Esperando señal de Valdeluna...';
    ctx.fillStyle = 'rgb(122, 204, 152)';
    ctx.font = 'bold 22px monospace';
    this.drawWrappedText(ctx, objetivo, w / 2, 124, w - 68, 28);

    if (estado) {
      // Fuse panel slots
      const total = Math.max(1, estado.total);
      const puestos = Math.max(0, Math.min(total, estado.puestos));
      ctx.fillStyle = 'rgb(88, 196, 132)';
      ctx.font = 'bold 22px monospace';
      ctx.fillText(`FUSIBLES PUESTOS: ${puestos} / ${total}`, w / 2, 200);

      const slotW = 74;
      const slotH = 26;
      const gap = 16;
      const rowW = total * slotW + (total - 1) * gap;
      const startX = (w - rowW) / 2;
      for (let i = 0; i < total; i++) {
        const filled = i < puestos;
        const sx = startX + i * (slotW + gap);
        ctx.fillStyle = filled ? 'rgb(52, 196, 120)' : 'rgba(20, 62, 36, 0.75)';
        ctx.fillRect(sx, 224, slotW, slotH);
        ctx.strokeStyle = filled ? 'rgb(134, 204, 160)' : 'rgb(42, 130, 82)';
        ctx.lineWidth = 2;
        ctx.strokeRect(sx, 224, slotW, slotH);
      }

      // Gate / Power status
      ctx.fillStyle = estado.porton >= 1 ? 'rgb(134, 204, 160)' : 'rgb(88, 196, 132)';
      ctx.font = 'bold 20px monospace';
      const statusText =
        estado.porton >= 1
          ? 'PORTÓN NORTE ABIERTO'
          : estado.porton > 0
            ? `PORTÓN ABRIENDO: ${Math.round(estado.porton * 100)}%`
            : estado.luz
              ? 'ENERGÍA RESTAURADA'
              : 'REVISA LA MESA PARA VER EL MAPA';
      ctx.fillText(statusText, w / 2, 290);
    }

    this.mainTex.needsUpdate = true;
  }

  private paintMainScreenOffline(reducedMotion: boolean): void {
    const ctx = this.mainCtx;
    if (!ctx) return;
    const w = this.mainCanvas.width;
    const h = this.mainCanvas.height;
    ctx.fillStyle = '#031108';
    ctx.fillRect(0, 0, w, h);
    this.drawMainStaticBg(ctx, w, h, reducedMotion);
    ctx.strokeStyle = 'rgb(42, 165, 98)';
    ctx.lineWidth = 4;
    ctx.strokeRect(16, 16, w - 32, h - 32);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgb(64, 178, 114)';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('SIN SEÑAL', w / 2, 66);

    ctx.fillStyle = 'rgb(96, 198, 138)';
    ctx.font = 'bold 28px monospace';
    this.drawWrappedText(ctx, 'Tus amigos deben encender la torre de radio', w / 2, h / 2 + 12, w - 76, 38);
    this.mainTex.needsUpdate = true;
  }

  private paintMainScreenOnline(
    valves: Signo[],
    turnedCount: number,
    lakeDrained: boolean,
    burnedHearts: number,
    heartsRequired: number,
  ): void {
    const ctx = this.mainCtx;
    if (!ctx) return;
    const w = this.mainCanvas.width;
    const h = this.mainCanvas.height;

    ctx.fillStyle = '#031108';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgb(48, 170, 102)';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    // Header
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgb(88, 196, 134)';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(lakeDrained ? 'VÁLVULAS · LAGO DRENADO' : 'ORDEN DE LAS VÁLVULAS', w / 2, 46);

    // Large, legible valve symbol cards
    const cardW = 140;
    const cardH = 146;
    const gap = 16;
    const totalW = cardW * 3 + gap * 2;
    const startX = (w - totalW) / 2;
    const cardY = 74;

    valves.slice(0, 3).forEach((signo, idx) => {
      const done = lakeDrained || turnedCount > idx;
      const x = startX + idx * (cardW + gap);
      ctx.fillStyle = done ? 'rgba(26, 92, 56, 0.85)' : 'rgba(6, 28, 14, 0.92)';
      ctx.fillRect(x, cardY, cardW, cardH);
      ctx.strokeStyle = done ? 'rgb(98, 200, 142)' : 'rgb(46, 152, 92)';
      ctx.lineWidth = done ? 4 : 3;
      ctx.strokeRect(x, cardY, cardW, cardH);

      ctx.fillStyle = 'rgb(76, 184, 122)';
      ctx.font = 'bold 16px monospace';
      ctx.fillText(`${idx + 1}`, x + cardW / 2, cardY + 22);

      drawSignoCanvas(ctx, signo, x + cardW / 2, cardY + 72, 34);

      ctx.fillStyle = done ? 'rgb(122, 204, 156)' : 'rgb(96, 198, 138)';
      ctx.font = 'bold 22px monospace';
      ctx.fillText(SIGNO_LABEL[signo], x + cardW / 2, cardY + 124);
    });

    // Burned hearts bar at the bottom
    ctx.fillStyle = 'rgba(8, 30, 16, 0.92)';
    ctx.fillRect(30, 240, w - 60, 52);
    ctx.strokeStyle = burnedHearts >= heartsRequired ? 'rgb(98, 200, 142)' : 'rgb(180, 122, 52)';
    ctx.lineWidth = 3;
    ctx.strokeRect(30, 240, w - 60, 52);

    ctx.fillStyle = burnedHearts >= heartsRequired ? 'rgb(112, 204, 148)' : 'rgb(198, 144, 72)';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(`CORAZONES: ${burnedHearts} / ${heartsRequired}`, w / 2, 267);

    // Subtle scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);

    this.mainTex.needsUpdate = true;
  }

  private paintClockScreen(wholeSec: number): void {
    const ctx = this.clockCtx;
    if (!ctx) return;
    const w = this.clockCanvas.width;
    const h = this.clockCanvas.height;

    ctx.fillStyle = '#04120a';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = wholeSec <= 120 ? 'rgb(185, 62, 62)' : 'rgb(48, 165, 102)';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = wholeSec <= 120 ? 'rgb(200, 82, 82)' : 'rgb(92, 198, 134)';
    ctx.font = 'bold 64px monospace';
    ctx.fillText(formatMMSS(wholeSec), w / 2, h / 2 + 4);

    this.clockTex.needsUpdate = true;
  }

  public getRealLightStats(): { total: number; shadowCasting: number } {
    let total = 0;
    let shadowCasting = 0;
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Light) {
        total += 1;
        if (obj.castShadow) shadowCasting += 1;
      }
    });
    return { total, shadowCasting };
  }

  public getClockTargetLabel(station: ControlRoomActiveStation, secrets: CapturedSecrets | null, radioPowered: boolean): string | null {
    const info = this.getClockInfo(station);
    if (!info) return null;
    if (!radioPowered || !secrets) return `${info.label} · Sin señal`;
    const target = secrets.horaCorrecta[info.id];
    return `${info.label} · ${formatHHMM(target.hora, target.minuto)}`;
  }

  private disposeObjectTree(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry?.dispose();
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (!m) continue;
          if (m instanceof THREE.MeshStandardMaterial) {
            m.map?.dispose();
            m.normalMap?.dispose();
            m.roughnessMap?.dispose();
            m.metalnessMap?.dispose();
            m.emissiveMap?.dispose();
          }
          m.dispose();
        }
      }
    });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.isLoaded = false;

    this.tornMapTexManager.dispose();

    for (const tex of this.ownedTextures) tex.dispose();
    this.ownedTextures.clear();

    for (const mat of this.ownedMaterials) mat.dispose();
    this.ownedMaterials.clear();

    for (const geo of this.ownedGeometries) geo.dispose();
    this.ownedGeometries.clear();

    if (this.ceilingLight) {
      this.ceilingLight.shadow.map?.dispose();
      this.ceilingLight.shadow.map = null;
    }

    if (this.rootModel) {
      this.group.remove(this.rootModel);
      this.rootModel = null;
    }
    this.group.clear();
    this.group.parent?.remove(this.group);

    this.stationAnchors = [];
    this.clocks = [];
    this.energyLightMats = [];
    this.sideScreenMeshes = [];
    this.mainScreenMesh = null;
    this.clockScreenMesh = null;
    this.doorClosedMesh = null;
    this.mineLeverNode = null;
    this.phoneHandsetNode = null;
    this.phoneDialNode = null;
    this.mapSheetMesh = null;
    this.mapMarkTokenNode = null;
    this.ceilingLight = null;
    this.deskLight = null;
    this.consoleGlowLight = null;
    this.ceilingBulbMat = null;
    this.deskBulbMat = null;
  }
}
