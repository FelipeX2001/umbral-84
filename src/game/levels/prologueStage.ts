import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  CERCA,
  colocados,
  getPrologoBuffer,
  PORTAL_FONDO,
  TELE,
} from '../assets/prologue3d/prologoLayout';
import type { EstadoPrologo } from '../assets/prologue3d/prologo';
import { getPropBuffer } from '../assets/forest3d/forestProps';
import { CatModelId } from '../characters';

const CAT_TV_SILHOUETTE_COLOR: Record<CatModelId, string> = {
  gato_naranja: '#b58458',
  gato_gris: '#7f8a98',
  gato_blanco: '#cdd4dc',
  gato_crema: '#c4b494',
  gato_atigrado: '#988770',
};

const DOOR_OPEN_ANGLE_RAD = THREE.MathUtils.degToRad(-105);
const DOOR_OPEN_DURATION_SEC = 0.8;
const LEVER_OFF_ANGLE_RAD = 2.6;
const LEVER_DURATION_SEC = 0.35;
const VALVE_FULL_ROTATION_RAD = 3 * Math.PI; // 1.5 turns
const NEEDLE_POWERED_RAD = 1.05;
const BULB_ON_EMISSIVE = 0.65;
const TV_CANVAS_W = 256;
const TV_CANVAS_H = 192;
const TV_UPDATE_INTERVAL_SEC = 1 / 8; // 8 FPS
const TV_MAX_DRAW_DIST = 15;
// Highest point of portal_borde above PORTAL_FONDO.y (-2.4) is +0.14 m -> world y = -2.26 m
const PORTAL_BORDE_REVEAL_WATER_Y = PORTAL_FONDO.y + 0.14;

// Up to 3 flickers over 1.0 s when power is cut (non-reduced-motion)
const BLACKOUT_FLICKER_DURATION_SEC = 1.0;

interface TemplateMeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  localMatrix: THREE.Matrix4;
}

function getNodeName(obj: THREE.Object3D): string {
  return typeof obj.userData?.name === 'string' && obj.userData.name.length > 0
    ? obj.userData.name
    : obj.name;
}

function findRootPiece(root: THREE.Object3D, name: string): THREE.Object3D | null {
  for (const child of root.children) {
    if (getNodeName(child) === name) {
      return child;
    }
  }
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (!found && getNodeName(obj) === name) {
      found = obj;
    }
  });
  return found;
}

function extractMeshParts(templateRoot: THREE.Object3D): TemplateMeshPart[] {
  templateRoot.updateMatrixWorld(true);
  const invRoot = templateRoot.matrixWorld.clone().invert();
  const parts: TemplateMeshPart[] = [];
  templateRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry || !obj.material) return;
    const localMatrix = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
    parts.push({
      geometry: obj.geometry,
      material: obj.material,
      localMatrix,
    });
  });
  return parts;
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

function evaluateBlackoutFlicker(elapsedSinceCut: number): number {
  if (elapsedSinceCut >= BLACKOUT_FLICKER_DURATION_SEC) return 0;
  // 3 distinct dips & recoveries in 1.0 s, ending dark
  if (elapsedSinceCut < 0.08) return 0.1;
  if (elapsedSinceCut < 0.22) return 0.9;
  if (elapsedSinceCut < 0.36) return 0.05;
  if (elapsedSinceCut < 0.56) return 0.72;
  if (elapsedSinceCut < 0.72) return 0.04;
  if (elapsedSinceCut < 0.86) return 0.45;
  return 0;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        // Pack remaining words on the last line with ellipsis if overflowing
        const rest = words.slice(i).join(' ');
        if (ctx.measureText(rest).width <= maxWidth) {
          lines.push(rest);
        } else {
          let trimmed = rest;
          while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
            trimmed = trimmed.slice(0, -1);
          }
          lines.push(`${trimmed.trimEnd()}…`);
        }
        return lines;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

/**
 * 3D stage mounted inside Level1PoolScene.group exclusively during the multiplayer 'prologo' phase:
 * pump shed (caseta_bombas), kitchen breaker box (tablero_corriente), pool steps (escalones_piscina),
 * submerged portal (portal_piscina), instanced garden fence (CERCA), floating house key (llave),
 * and CRT TV screen overlay (TELE).
 *
 * Loaded once from getPrologoBuffer() and reused across matches without re-parsing or per-frame allocations.
 */
export class PrologueStage {
  public readonly group = new THREE.Group();

  private loaded = false;
  private loadPromise: Promise<void> | null = null;
  private pumpBulbNode: THREE.Object3D | null = null;

  // Animated 3D node references
  private doorNode: THREE.Object3D | null = null;
  private leverNode: THREE.Object3D | null = null;
  private valveANode: THREE.Object3D | null = null;
  private valveBNode: THREE.Object3D | null = null;
  private pressureNeedleNode: THREE.Object3D | null = null;
  private portalBordeNode: THREE.Object3D | null = null;
  private portalVeloNode: THREE.Object3D | null = null;
  private readonly portalRootNodes: Array<THREE.Object3D | null> = new Array(8).fill(null);

  // Emissive indicator materials
  private readonly boardLightMats: THREE.MeshStandardMaterial[] = [];
  private readonly warnLightMats: THREE.MeshStandardMaterial[] = [];
  private readonly pumpBulbMats: THREE.MeshStandardMaterial[] = [];

  // Key pickup (reuses El Otro Lado 'llave' prop)
  private keyNode: THREE.Object3D | null = null;
  private keyBaseY = 0;
  private keyVisible = false;

  // Living-room TV screen plane + 256x192 8 FPS CanvasTexture
  private tvMesh: THREE.Mesh | null = null;
  private tvCanvas: HTMLCanvasElement | null = null;
  private tvCtx: CanvasRenderingContext2D | null = null;
  private tvTexture: THREE.CanvasTexture | null = null;
  private tvMaterial: THREE.MeshBasicMaterial | null = null;
  private tvNoiseImageData: ImageData | null = null;
  private tvDrawAccum = 0;
  private tvFrameSeed = 1;

  // Authoritative targets & animated values
  private targetDoorOpen = false;
  private currentDoorAngle = 0;
  private targetPowered = true;
  private currentLeverAngle = 0;
  private targetValveA = 0;
  private targetValveB = 0;
  private currentValveA = 0;
  private currentValveB = 0;
  private currentNeedleAngle = NEEDLE_POWERED_RAD;
  private targetPortalOpen = false;

  // Power-cut flicker timer (-1 = inactive)
  private blackoutFlickerElapsed = -1;
  private currentPowerLightFactor = 1;

  private readonly ownedGeometries = new Set<THREE.BufferGeometry>();
  private readonly ownedMaterials = new Set<THREE.Material>();
  private readonly ownedTextures = new Set<THREE.Texture>();
  private readonly _tvWorldPos = new THREE.Vector3(TELE.x, TELE.y, TELE.z);

  constructor() {
    this.group.name = 'prologue_stage_group';
    this.group.visible = false;
  }

  public get isLoaded(): boolean {
    return this.loaded;
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public getPowerLightFactor(): number {
    return this.currentPowerLightFactor;
  }

  /**
   * Loads the prologue GLB + 'llave' prop once via GLTFLoader.parseAsync and populates this.group.
   * Safe to call multiple times; throws on failure so callers can offer Retry.
   */
  public async load(maxAnisotropy = 8): Promise<void> {
    if (this.loaded) return;
    if (this.loadPromise) return this.loadPromise;

    this.loadPromise = this.doLoad(maxAnisotropy)
      .then(() => {
        this.loaded = true;
      })
      .catch((err) => {
        this.loadPromise = null;
        throw err;
      });
    return this.loadPromise;
  }

  private async doLoad(maxAnisotropy: number): Promise<void> {
    const buffer = await getPrologoBuffer();
    const loader = new GLTFLoader();
    const gltf = await loader.parseAsync(buffer, '');
    if (!gltf?.scene) {
      throw new Error('El archivo 3D del prólogo no contiene escena.');
    }

    const baseAniso = Math.max(1, Math.min(8, maxAnisotropy));
    const signAniso = Math.max(1, Math.min(16, maxAnisotropy));
    const configuredMats = new Set<THREE.Material>();

    const configureRoot = (root: THREE.Object3D): void => {
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        if (obj.geometry) {
          this.ownedGeometries.add(obj.geometry);
        }
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        let isGlassOrBulb = false;

        for (const mat of mats) {
          this.ownedMaterials.add(mat);
          const mName = (mat.name || '').toLowerCase();
          if (
            mName === 'cristal_c' ||
            mName === 'luz_bombas' ||
            mName === 'luz_aviso' ||
            mName === 'luz_tablero' ||
            mName === 'luz_velo'
          ) {
            isGlassOrBulb = true;
          }

          if (configuredMats.has(mat)) continue;
          configuredMats.add(mat);

          if (mat instanceof THREE.MeshStandardMaterial) {
            const targetAniso = mName === 'rotulos' ? signAniso : baseAniso;
            for (const tex of [
              mat.map,
              mat.normalMap,
              mat.roughnessMap,
              mat.metalnessMap,
              mat.emissiveMap,
              mat.alphaMap,
            ]) {
              if (tex) {
                this.ownedTextures.add(tex);
                tex.anisotropy = targetAniso;
                if (mName === 'rotulos') {
                  tex.minFilter = THREE.LinearMipmapLinearFilter;
                  tex.magFilter = THREE.LinearFilter;
                }
                tex.needsUpdate = true;
              }
            }

            // Calibrate bright outdoor materials so daylight sun never blows them out or triggers bloom (threshold 1.15)
            if (mName === 'fachada' || mName === 'yeso' || mName === 'mueble') {
              mat.color.multiplyScalar(0.74);
              mat.roughness = Math.max(mat.roughness, 0.82);
              if (!mat.metalnessMap) {
                mat.metalness = Math.min(mat.metalness, 0.04);
              }
              mat.envMapIntensity = 0.22;
            } else if (mName === 'rotulos') {
              mat.color.multiplyScalar(0.8);
              mat.roughness = Math.max(mat.roughness, 0.78);
              mat.metalness = 0;
              mat.envMapIntensity = 0.18;
            } else if (
              mName === 'concreto' ||
              mName === 'tejas' ||
              mName === 'lona' ||
              mName === 'azulejo'
            ) {
              mat.color.multiplyScalar(0.82);
              mat.roughness = Math.max(mat.roughness, 0.84);
              mat.envMapIntensity = 0.25;
            } else if (
              mName === 'luz_bombas' ||
              mName === 'luz_aviso' ||
              mName === 'luz_tablero'
            ) {
              mat.emissiveIntensity = BULB_ON_EMISSIVE;
              mat.toneMapped = true;
              if (mName === 'luz_tablero') this.boardLightMats.push(mat);
              if (mName === 'luz_aviso') this.warnLightMats.push(mat);
              if (mName === 'luz_bombas') this.pumpBulbMats.push(mat);
            } else if (mName === 'luz_velo') {
              mat.emissiveIntensity = 0.85;
              mat.toneMapped = true;
            } else if (
              mName === 'metal' ||
              mName === 'acero' ||
              mName === 'oxido' ||
              mName === 'laton' ||
              mName === 'pintura_r'
            ) {
              mat.envMapIntensity = 0.45;
            }

            mat.needsUpdate = true;
          }
        }

        obj.castShadow = !isGlassOrBulb;
        obj.receiveShadow = true;
      });
    };

    configureRoot(gltf.scene);

    // 1. Place each piece from colocados at its exact lugar & capture animated nodes
    for (const item of colocados) {
      const node = findRootPiece(gltf.scene, item.pieza);
      if (!node) continue;
      node.position.set(item.lugar.x, item.lugar.y, item.lugar.z);
      node.rotation.set(0, item.lugar.yaw, 0);
      this.group.add(node);

      if (item.pieza === 'portal_piscina') {
        node.traverse((child) => {
          const childName = getNodeName(child);
          if (childName === 'portal_borde') {
            this.portalBordeNode = child;
            child.visible = false;
          } else if (childName === 'portal_velo') {
            this.portalVeloNode = child;
            child.visible = false;
          } else if (childName.startsWith('portal_raiz_')) {
            const idx = Number(childName.slice('portal_raiz_'.length)) - 1;
            if (idx >= 0 && idx < 8) {
              this.portalRootNodes[idx] = child;
              child.visible = false;
              child.scale.setScalar(0.0001);
            }
          }
        });
      } else if (item.pieza === 'caseta_bombas') {
        node.traverse((child) => {
          const childName = getNodeName(child);
          if (childName === 'luz_bombas' && !this.pumpBulbNode) {
            this.pumpBulbNode = child;
          } else if (childName === 'puerta_bombas') {
            this.doorNode = child;
          } else if (childName === 'valvula_a') {
            this.valveANode = child;
          } else if (childName === 'valvula_b') {
            this.valveBNode = child;
          } else if (childName === 'aguja_presion') {
            this.pressureNeedleNode = child;
          }
        });
      } else if (item.pieza === 'tablero_corriente') {
        node.traverse((child) => {
          if (getNodeName(child) === 'palanca_corriente') {
            this.leverNode = child;
          }
        });
      }
    }

    // 2. Build InstancedMesh for the perimeter garden fence (CERCA)
    const fenceNode = findRootPiece(gltf.scene, 'cerca_jardin');
    if (fenceNode && CERCA.length > 0) {
      const parts = extractMeshParts(fenceNode);
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const scl = new THREE.Vector3(1, 1, 1);
      const yAxis = new THREE.Vector3(0, 1, 0);
      const instMatrix = new THREE.Matrix4();
      const finalMatrix = new THREE.Matrix4();

      for (const part of parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, CERCA.length);
        inst.name = 'cerca_jardin_instanced';
        inst.castShadow = true;
        inst.receiveShadow = true;

        for (let i = 0; i < CERCA.length; i++) {
          const slot = CERCA[i];
          pos.set(slot.x, slot.y, slot.z);
          quat.setFromAxisAngle(yAxis, slot.yaw);
          instMatrix.compose(pos, quat, scl);
          finalMatrix.multiplyMatrices(instMatrix, part.localMatrix);
          inst.setMatrixAt(i, finalMatrix);
        }

        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        this.group.add(inst);
      }
    }

    // 3. Load 'llave' prop (same model, scale 1.35, float & warm glow as El Otro Lado)
    try {
      const keyBuf = await getPropBuffer('llave');
      const keyGltf = await loader.parseAsync(keyBuf, '');
      if (keyGltf?.scene) {
        const keyRoot = keyGltf.scene;
        keyRoot.name = 'prologue_llave_pickup';
        keyRoot.scale.setScalar(1.35);
        keyRoot.visible = false;
        keyRoot.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          if (obj.geometry) this.ownedGeometries.add(obj.geometry);
          obj.castShadow = false;
          obj.receiveShadow = true;
          const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
          for (const mat of mats) {
            this.ownedMaterials.add(mat);
            if (mat instanceof THREE.MeshStandardMaterial) {
              for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.emissiveMap]) {
                if (tex) this.ownedTextures.add(tex);
              }
              if (mat.emissive.getHex() === 0) {
                mat.emissive.setHex(0xd4a442);
              }
              mat.emissiveIntensity = Math.max(mat.emissiveIntensity, 0.55);
              mat.toneMapped = true;
              mat.needsUpdate = true;
            }
          }
        });
        this.keyNode = keyRoot;
        this.group.add(keyRoot);
      }
    } catch {
      // Non-fatal: interaction still works even if key GLB fails
    }

    // 4. Build living-room CRT TV plane (TELE.ancho x TELE.alto) with 256x192 8 FPS CanvasTexture
    this.buildTvScreen();

    this.reset();
  }

  private buildTvScreen(): void {
    const geo = new THREE.PlaneGeometry(TELE.ancho, TELE.alto);
    this.ownedGeometries.add(geo);

    let tex: THREE.CanvasTexture | null = null;
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = TV_CANVAS_W;
      canvas.height = TV_CANVAS_H;
      const ctx = canvas.getContext('2d');
      this.tvCanvas = canvas;
      this.tvCtx = ctx;
      if (ctx) {
        this.tvNoiseImageData = ctx.createImageData(TV_CANVAS_W, TV_CANVAS_H);
      }
      tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      this.tvTexture = tex;
      this.ownedTextures.add(tex);
    }

    // Keep color slightly below 1.0 linear so toneMapped MeshBasicMaterial never triggers bloom (threshold 1.15)
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color: 0xc8ccd0,
      toneMapped: true,
    });
    this.tvMaterial = mat;
    this.ownedMaterials.add(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'prologue_tv_screen';
    mesh.position.set(TELE.x, TELE.y, TELE.z);
    mesh.rotation.set(0, TELE.yaw, 0);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.visible = true;
    this.tvMesh = mesh;
    this.group.add(mesh);
  }

  /**
   * Resets every animated object, light material, portal piece, key, and TV screen to initial state.
   */
  public reset(): void {
    this.targetDoorOpen = false;
    this.currentDoorAngle = 0;
    this.targetPowered = true;
    this.currentLeverAngle = 0;
    this.targetValveA = 0;
    this.targetValveB = 0;
    this.currentValveA = 0;
    this.currentValveB = 0;
    this.currentNeedleAngle = NEEDLE_POWERED_RAD;
    this.targetPortalOpen = false;
    this.blackoutFlickerElapsed = -1;
    this.currentPowerLightFactor = 1;
    this.keyVisible = false;
    this.tvDrawAccum = TV_UPDATE_INTERVAL_SEC; // draw immediately on first visible frame

    if (this.doorNode) this.doorNode.rotation.y = 0;
    if (this.leverNode) this.leverNode.rotation.x = 0;
    if (this.valveANode) this.valveANode.rotation.x = 0;
    if (this.valveBNode) this.valveBNode.rotation.x = 0;
    if (this.pressureNeedleNode) this.pressureNeedleNode.rotation.x = NEEDLE_POWERED_RAD;
    if (this.keyNode) this.keyNode.visible = false;
    if (this.portalBordeNode) this.portalBordeNode.visible = false;
    if (this.portalVeloNode) {
      this.portalVeloNode.visible = false;
      this.portalVeloNode.rotation.y = 0;
    }
    for (const root of this.portalRootNodes) {
      if (root) {
        root.visible = false;
        root.scale.setScalar(0.0001);
      }
    }
    if (this.tvMesh) this.tvMesh.visible = true;
    if (this.tvMaterial) this.tvMaterial.color.setHex(0xc8ccd0);
    this.applyBulbFactor(1);
  }

  private applyBulbFactor(factor: number): void {
    const clamped = THREE.MathUtils.clamp(factor, 0, 1);
    const ei = BULB_ON_EMISSIVE * clamped;
    for (const m of this.boardLightMats) m.emissiveIntensity = ei;
    for (const m of this.warnLightMats) m.emissiveIntensity = ei;
    for (const m of this.pumpBulbMats) m.emissiveIntensity = ei;
  }

  /**
   * Starts the 1.0 s power-cut flicker (up to 3 flickers), or snaps off immediately with reducedMotion.
   */
  public triggerBlackoutFlicker(reducedMotion: boolean): void {
    this.targetPowered = false;
    if (reducedMotion) {
      this.blackoutFlickerElapsed = -1;
      this.currentPowerLightFactor = 0;
      this.applyBulbFactor(0);
      if (this.tvMesh) this.tvMesh.visible = false;
    } else {
      this.blackoutFlickerElapsed = 0;
    }
  }

  /**
   * Syncs target visual state from the authoritative server EstadoPrologo.
   * When instant === true (initial entry or reconnect), snaps animations immediately without replaying.
   */
  public syncFromEstado(estado: EstadoPrologo, instant = false): void {
    this.targetDoorOpen = estado.casetaAbierta;
    this.targetPowered = estado.corriente;
    this.targetValveA = THREE.MathUtils.clamp(estado.a, 0, 1);
    this.targetValveB = THREE.MathUtils.clamp(estado.b, 0, 1);
    this.targetPortalOpen = estado.portal;

    if (estado.llavePos && !estado.llave) {
      this.keyVisible = true;
      this.keyBaseY = estado.llavePos.y + 0.08;
      if (this.keyNode) {
        this.keyNode.visible = true;
        this.keyNode.position.set(estado.llavePos.x, this.keyBaseY, estado.llavePos.z);
      }
    } else {
      this.keyVisible = false;
      if (this.keyNode) {
        this.keyNode.visible = false;
      }
    }

    if (instant) {
      this.currentDoorAngle = this.targetDoorOpen ? DOOR_OPEN_ANGLE_RAD : 0;
      if (this.doorNode) this.doorNode.rotation.y = this.currentDoorAngle;

      this.currentLeverAngle = this.targetPowered ? 0 : LEVER_OFF_ANGLE_RAD;
      if (this.leverNode) this.leverNode.rotation.x = this.currentLeverAngle;

      this.currentValveA = this.targetValveA;
      this.currentValveB = this.targetValveB;
      if (this.valveANode) this.valveANode.rotation.x = this.currentValveA * VALVE_FULL_ROTATION_RAD;
      if (this.valveBNode) this.valveBNode.rotation.x = this.currentValveB * VALVE_FULL_ROTATION_RAD;

      this.currentNeedleAngle = this.targetPowered ? NEEDLE_POWERED_RAD : 0;
      if (this.pressureNeedleNode) this.pressureNeedleNode.rotation.x = this.currentNeedleAngle;

      this.blackoutFlickerElapsed = -1;
      this.currentPowerLightFactor = this.targetPowered ? 1 : 0;
      this.applyBulbFactor(this.currentPowerLightFactor);
      if (this.tvMesh) this.tvMesh.visible = this.targetPowered;
    }
  }

  /**
   * Advances smooth visual animations each frame based on authoritative targets & interpolated drain level.
   */
  public update(
    dt: number,
    elapsed: number,
    waterSurfaceY: number,
    interpVaciado: number,
    viewerPos: THREE.Vector3,
    capturedCatId: CatModelId,
    latestCapturedMsg: string | null,
    reducedMotion: boolean,
  ): void {
    // 1. Pump shed door: 0 -> -105 deg in 0.8 s
    const doorTarget = this.targetDoorOpen ? DOOR_OPEN_ANGLE_RAD : 0;
    if (reducedMotion) {
      this.currentDoorAngle = doorTarget;
    } else {
      const doorSpeed = Math.abs(DOOR_OPEN_ANGLE_RAD) / DOOR_OPEN_DURATION_SEC;
      this.currentDoorAngle = moveToward(this.currentDoorAngle, doorTarget, doorSpeed * dt);
    }
    if (this.doorNode) {
      this.doorNode.rotation.y = this.currentDoorAngle;
    }

    // 2. Breaker lever: 0 -> 2.6 rad in 0.35 s
    const leverTarget = this.targetPowered ? 0 : LEVER_OFF_ANGLE_RAD;
    if (reducedMotion) {
      this.currentLeverAngle = leverTarget;
    } else {
      const leverSpeed = LEVER_OFF_ANGLE_RAD / LEVER_DURATION_SEC;
      this.currentLeverAngle = moveToward(this.currentLeverAngle, leverTarget, leverSpeed * dt);
    }
    if (this.leverNode) {
      this.leverNode.rotation.x = this.currentLeverAngle;
    }

    // 3. Valves: 1.5 turns (3 * PI) smoothly tracking progress (reverses if progress drops)
    const valveFollow = 1 - Math.exp(-12 * dt);
    this.currentValveA += (this.targetValveA - this.currentValveA) * valveFollow;
    this.currentValveB += (this.targetValveB - this.currentValveB) * valveFollow;
    if (Math.abs(this.targetValveA - this.currentValveA) < 0.0005) this.currentValveA = this.targetValveA;
    if (Math.abs(this.targetValveB - this.currentValveB) < 0.0005) this.currentValveB = this.targetValveB;
    if (this.valveANode) {
      this.valveANode.rotation.x = this.currentValveA * VALVE_FULL_ROTATION_RAD;
    }
    if (this.valveBNode) {
      this.valveBNode.rotation.x = this.currentValveB * VALVE_FULL_ROTATION_RAD;
    }

    // 4. Pressure needle: trembles while powered, drops smoothly to 0 when cut
    if (this.targetPowered) {
      const tremble = reducedMotion
        ? 0
        : Math.sin(elapsed * 29.0) * 0.045 + Math.sin(elapsed * 47.3) * 0.025;
      const needleTarget = NEEDLE_POWERED_RAD + tremble;
      this.currentNeedleAngle += (needleTarget - this.currentNeedleAngle) * (1 - Math.exp(-18 * dt));
    } else {
      this.currentNeedleAngle += (0 - this.currentNeedleAngle) * (1 - Math.exp(-5.5 * dt));
      if (Math.abs(this.currentNeedleAngle) < 0.001) this.currentNeedleAngle = 0;
    }
    if (this.pressureNeedleNode) {
      this.pressureNeedleNode.rotation.x = this.currentNeedleAngle;
    }

    // 5. Power cut flicker & indicator bulbs
    if (this.targetPowered) {
      this.blackoutFlickerElapsed = -1;
      this.currentPowerLightFactor = 1;
    } else if (this.blackoutFlickerElapsed >= 0) {
      this.blackoutFlickerElapsed += dt;
      if (this.blackoutFlickerElapsed >= BLACKOUT_FLICKER_DURATION_SEC) {
        this.blackoutFlickerElapsed = -1;
        this.currentPowerLightFactor = 0;
      } else {
        this.currentPowerLightFactor = evaluateBlackoutFlicker(this.blackoutFlickerElapsed);
      }
    } else {
      this.currentPowerLightFactor = 0;
    }
    this.applyBulbFactor(this.currentPowerLightFactor);

    // 6. Floating key pickup (same hover & spin as El Otro Lado)
    if (this.keyNode && this.keyVisible) {
      if (reducedMotion) {
        this.keyNode.position.y = this.keyBaseY;
      } else {
        this.keyNode.position.y = this.keyBaseY + Math.sin(elapsed * 2.6) * 0.045;
        this.keyNode.rotation.y = elapsed * 1.1;
      }
    }

    // 7. Submerged portal reveal: portal_borde ONLY visible once water has dropped below its rim
    const waterPastRim = waterSurfaceY <= PORTAL_BORDE_REVEAL_WATER_Y || interpVaciado >= 0.995;
    if (this.portalBordeNode) {
      this.portalBordeNode.visible = waterPastRim;
    }

    // 8. portal_raiz_1..8 grow sequentially from 0 to 1 as vaciado goes 0.6 -> 1.0
    for (let i = 0; i < this.portalRootNodes.length; i++) {
      const root = this.portalRootNodes[i];
      if (!root) continue;
      const start = 0.6 + i * 0.042;
      const span = 0.106; // i=0: 0.600..0.706 ... i=7: 0.894..1.000
      const raw = THREE.MathUtils.clamp((interpVaciado - start) / span, 0, 1);
      // Smoothstep growth from each root's own origin
      const s = raw * raw * (3 - 2 * raw);
      if (s <= 0.001) {
        root.visible = false;
        root.scale.setScalar(0.0001);
      } else {
        root.visible = true;
        root.scale.setScalar(s);
      }
    }

    // 9. portal_velo visible & slowly rotating once portal === true
    if (this.portalVeloNode) {
      this.portalVeloNode.visible = this.targetPortalOpen;
      if (this.targetPortalOpen && !reducedMotion) {
        this.portalVeloNode.rotation.y = elapsed * 0.42;
      }
    }

    // 10. Living-room CRT TV screen (8 FPS, skipped when unpowered or > 15 m away)
    if (this.tvMesh) {
      const tvLit = this.currentPowerLightFactor > 0.02;
      this.tvMesh.visible = tvLit;
      if (tvLit && this.tvMaterial) {
        const lum = Math.round(200 * this.currentPowerLightFactor);
        this.tvMaterial.color.setRGB(lum / 255, (lum + 4) / 255, (lum + 8) / 255);
      }
      if (tvLit && viewerPos.distanceTo(this._tvWorldPos) <= TV_MAX_DRAW_DIST) {
        this.tvDrawAccum += dt;
        if (this.tvDrawAccum >= TV_UPDATE_INTERVAL_SEC) {
          this.tvDrawAccum = this.tvDrawAccum % TV_UPDATE_INTERVAL_SEC;
          this.drawTvFrame(capturedCatId, latestCapturedMsg, reducedMotion);
        }
      }
    }
  }

  private drawTvFrame(
    capturedCatId: CatModelId,
    latestCapturedMsg: string | null,
    reducedMotion: boolean,
  ): void {
    const ctx = this.tvCtx;
    const tex = this.tvTexture;
    const imgData = this.tvNoiseImageData;
    if (!ctx || !tex || !imgData) return;

    // 1. B&W static snow (fast integer LCG, zero allocations)
    const data = imgData.data;
    let seed = (this.tvFrameSeed = (Math.imul(this.tvFrameSeed, 1664525) + 1013904223) | 0);
    for (let i = 0; i < data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      const v = 22 + ((seed >>> 24) % 92);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v + 4;
      data[i + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);

    // Subtle dark vignette for CRT depth
    const grad = ctx.createRadialGradient(
      TV_CANVAS_W * 0.5,
      TV_CANVAS_H * 0.45,
      26,
      TV_CANVAS_W * 0.5,
      TV_CANVAS_H * 0.5,
      TV_CANVAS_W * 0.65,
    );
    grad.addColorStop(0, 'rgba(8, 12, 16, 0.15)');
    grad.addColorStop(1, 'rgba(2, 4, 8, 0.72)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, TV_CANVAS_W, TV_CANVAS_H);

    // 2. Captured cat head silhouette tinted with captured cat's fur color
    const catTint = CAT_TV_SILHOUETTE_COLOR[capturedCatId] ?? '#9aa4b0';
    const jitterX = reducedMotion ? 0 : ((seed & 7) - 3) * 0.5;
    const jitterY = reducedMotion ? 0 : (((seed >>> 3) & 7) - 3) * 0.35;
    const cx = TV_CANVAS_W * 0.5 + jitterX;
    const cy = 62 + jitterY;

    ctx.save();
    ctx.fillStyle = catTint;
    ctx.strokeStyle = 'rgba(240, 248, 255, 0.32)';
    ctx.lineWidth = 2;

    // Shoulders
    ctx.beginPath();
    ctx.ellipse(cx, cy + 44, 44, 22, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // Left & right pointed ears
    ctx.beginPath();
    ctx.moveTo(cx - 28, cy - 8);
    ctx.lineTo(cx - 34, cy - 40);
    ctx.lineTo(cx - 8, cy - 24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx + 28, cy - 8);
    ctx.lineTo(cx + 34, cy - 40);
    ctx.lineTo(cx + 8, cy - 24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rounded cat head
    ctx.beginPath();
    ctx.ellipse(cx, cy, 32, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Soft dark shading over fur so silhouette feels like a dim CRT camera feed
    ctx.fillStyle = 'rgba(6, 10, 14, 0.36)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, 32, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pale reflective cat eyes
    ctx.fillStyle = 'rgba(232, 244, 255, 0.88)';
    ctx.beginPath();
    ctx.ellipse(cx - 11, cy - 2, 4.2, 3.2, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 11, cy - 2, 4.2, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3. Message bar underneath (large legible text, up to 3 lines)
    const msgText =
      latestCapturedMsg && latestCapturedMsg.trim().length > 0
        ? latestCapturedMsg.trim()
        : '¿...me escuchan?';

    ctx.fillStyle = 'rgba(4, 7, 11, 0.82)';
    ctx.fillRect(6, 110, TV_CANVAS_W - 12, 76);
    ctx.strokeStyle = 'rgba(210, 224, 238, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(6.5, 110.5, TV_CANVAS_W - 13, 75);

    ctx.font = 'bold 17px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const lines = wrapTextLines(ctx, msgText, TV_CANVAS_W - 24, 3);
    const lineHeight = 22;
    const totalTextH = lines.length * lineHeight;
    const startY = 110 + Math.max(6, (76 - totalTextH) * 0.5);

    ctx.fillStyle = '#e8f1fa';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], TV_CANVAS_W * 0.5, startY + i * lineHeight, TV_CANVAS_W - 22);
    }

    // 4. Old CRT horizontal scanlines + subtle rolling bar
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    for (let y = 0; y < TV_CANVAS_H; y += 3) {
      ctx.fillRect(0, y, TV_CANVAS_W, 1);
    }
    if (!reducedMotion) {
      const barY = ((this.tvFrameSeed >>> 16) % TV_CANVAS_H);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(0, barY, TV_CANVAS_W, 10);
    }

    tex.needsUpdate = true;
  }

  /**
   * Computes the world position of the pump shed's luz_bombas node so Level1PoolScene
   * can reposition its existing emergencyLight there without adding new scene lights.
   */
  public getPumpBulbWorldPos(out: THREE.Vector3): boolean {
    if (!this.pumpBulbNode) return false;
    this.group.updateMatrixWorld(true);
    this.pumpBulbNode.getWorldPosition(out);
    return true;
  }

  public dispose(): void {
    this.group.clear();
    this.pumpBulbNode = null;
    this.doorNode = null;
    this.leverNode = null;
    this.valveANode = null;
    this.valveBNode = null;
    this.pressureNeedleNode = null;
    this.portalBordeNode = null;
    this.portalVeloNode = null;
    this.portalRootNodes.fill(null);
    this.boardLightMats.length = 0;
    this.warnLightMats.length = 0;
    this.pumpBulbMats.length = 0;
    this.keyNode = null;
    this.tvMesh = null;
    this.tvCanvas = null;
    this.tvCtx = null;
    this.tvTexture = null;
    this.tvMaterial = null;
    this.tvNoiseImageData = null;

    for (const geo of this.ownedGeometries) {
      geo.dispose();
    }
    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    for (const tex of this.ownedTextures) {
      tex.dispose();
    }
    this.ownedGeometries.clear();
    this.ownedMaterials.clear();
    this.ownedTextures.clear();
    this.loaded = false;
    this.loadPromise = null;
  }
}
