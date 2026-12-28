import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { getSalaBuffer, SALA_INFO, SALA_NODOS } from '../assets/control3d/salaControl';
import { WorldCollision } from '../assets/forest3d/worldCollision';
import { CollisionWorldAdapter, WorldAdapter } from './worldAdapter';

export const CONTROL_ROOM_LIMITS = {
  MAX_REAL_LIGHTS: 3,
  MAX_SHADOW_LIGHTS: 1,
  MAX_TEXTURE_HZ: 8,
  MIN_TEXTURE_INTERVAL_SEC: 1 / 8,
  MAX_SCREEN_COLOR: 0.8,
  MAX_SCREEN_BYTE: 204, // Math.floor(0.8 * 255)
  CAMERA_MIN_Y: 0.18,
  CAMERA_MAX_Y: 3.22,
  CONSOLE_ZOOM_DURATION_SEC: 0.4,
  INTERACT_RADIUS: 2.05,
} as const;

export type ControlRoomInteractKind = 'main_console' | 'cell_door';

export interface ControlRoomInteractTarget {
  kind: ControlRoomInteractKind;
  prompt: string;
}

export interface ControlRoomCameraPose {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
}

function formatMMSS(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

/**
 * Loads the 3D Control Room for the `capturado` role.
 * - Uses dynamic `import()` of `salaControl.ts` only when needed.
 * - Owns its own `WorldCollision` + `CollisionWorldAdapter` with `puerta_celda` locked closed.
 * - Strictly caps real lights at 3 (only 1 casting shadows) and screen colors at <= 0.8.
 * - Shares ONE static CanvasTexture across `pantalla_1..10`, updates `pantalla_tiempo` at 1 Hz,
 *   and throttles all animated textures to <= 8 Hz strictly when visible inside the camera frustum.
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
  private flickerTimer = 0;
  private flickerActive = false;
  private flickerDuration = 0;
  private flickerFactor = 1;

  // Screen meshes & bounding spheres for frustum visibility gating
  private sideScreenMeshes: THREE.Mesh[] = [];
  private mainScreenMesh: THREE.Mesh | null = null;
  private clockScreenMesh: THREE.Mesh | null = null;
  private doorClosedMesh: THREE.Object3D | null = null;

  // Shared static CanvasTexture for pantalla_1..10
  private staticCanvas: HTMLCanvasElement;
  private staticCtx: CanvasRenderingContext2D | null;
  private staticImageData: ImageData | null = null;
  private staticTex: THREE.CanvasTexture;
  private staticAccum = 1; // draw immediately on first visible update

  // Main screen CanvasTexture (SIN SEÑAL / SEÑAL RECIBIDA / custom text)
  private mainCanvas: HTMLCanvasElement;
  private mainCtx: CanvasRenderingContext2D | null;
  private mainTex: THREE.CanvasTexture;
  private mainAccum = 1;
  private mainCustomText: string | null = null;
  private lastMainLabel = '';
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
  private readonly _mainBox = new THREE.Box3();
  private readonly _mainCenter = new THREE.Vector3();
  private readonly _mainSize = new THREE.Vector3();
  private readonly _mainNormal = new THREE.Vector3(0, 0, 1);
  private readonly _consoleCamPos = new THREE.Vector3(0, 1.56, -2.05);
  private readonly _consoleCamLook = new THREE.Vector3(0, 1.55, -3.55);

  private readonly ownedMaterials = new Set<THREE.Material>();
  private readonly ownedGeometries = new Set<THREE.BufferGeometry>();
  private readonly ownedTextures = new Set<THREE.Texture>();

  constructor(private readonly isSoftwareGl: boolean) {
    this.group.name = 'control_room_3d';
    this.group.visible = false;

    this.collision = new WorldCollision(
      () => 0,
      (x, z) => x < -5.25 || x > 5.25 || z < -4.25 || z > 4.25,
    );
    this.collision.agregar('sala', SALA_INFO, { x: 0, y: 0, z: 0, yaw: 0 });
    // Cell door starts and stays locked closed in this version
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
    this.paintMainScreen('SIN SEÑAL', true);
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
    const ceilingLightPos = new THREE.Vector3(0, 3.22, 0.25);
    const deskLightPos = new THREE.Vector3(0, 1.32, 1.05);
    let foundCeilingNode = false;
    let foundDeskNode = false;

    const trackAndClampMaterial = (mat: THREE.Material): THREE.Material => {
      const cloned = mat.clone();
      this.ownedMaterials.add(cloned);
      if (cloned instanceof THREE.MeshStandardMaterial) {
        if (cloned.map) this.ownedTextures.add(cloned.map);
        if (cloned.normalMap) this.ownedTextures.add(cloned.normalMap);
        if (cloned.roughnessMap) this.ownedTextures.add(cloned.roughnessMap);
        if (cloned.metalnessMap) this.ownedTextures.add(cloned.metalnessMap);
        if (cloned.emissiveMap) this.ownedTextures.add(cloned.emissiveMap);
      }
      return cloned;
    };

    const makeScreenMaterial = (tex: THREE.CanvasTexture, name: string): THREE.MeshBasicMaterial => {
      // MeshBasicMaterial with max channel 0.8 avoids blowing out or triggering bloom threshold (1.0)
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
      }

      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.geometry) this.ownedGeometries.add(obj.geometry);

      const nodeName = obj.name || obj.parent?.name || '';
      const origMats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const matNames = origMats.map((m) => m?.name || '');

      const isSideScreen =
        sideScreenSet.has(nodeName) || matNames.some((n) => sideScreenSet.has(n));
      const isMainScreen =
        nodeName === SALA_NODOS.principal || matNames.includes(SALA_NODOS.principal);
      const isClockScreen =
        nodeName === SALA_NODOS.tiempo || matNames.includes(SALA_NODOS.tiempo);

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

      const isCeilingLight = nodeName === 'luces_techo' || obj.parent?.name === 'luces_techo';
      const isDeskLight = nodeName === 'luz_mesa' || obj.parent?.name === 'luz_mesa';

      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => trackAndClampMaterial(m));
      } else if (obj.material) {
        const cloned = trackAndClampMaterial(obj.material);
        obj.material = cloned;
        if (isCeilingLight && cloned instanceof THREE.MeshStandardMaterial) {
          cloned.emissive.setRGB(0.62, 0.72, 0.74);
          cloned.emissiveIntensity = 0.72;
          this.ceilingBulbMat = cloned;
        } else if (isDeskLight && cloned instanceof THREE.MeshStandardMaterial) {
          cloned.emissive.setRGB(0.76, 0.56, 0.3);
          cloned.emissiveIntensity = 0.78;
          this.deskBulbMat = cloned;
        }
      }

      // Interior walls receive shadows; avoid shadow acne from thin ceiling fixture meshes
      obj.castShadow = !isCeilingLight && !isDeskLight && !this.isSoftwareGl;
      obj.receiveShadow = true;
    });

    this.group.add(root);
    root.updateMatrixWorld(true);

    // Precompute main console zoom camera pose from actual `pantalla_principal` bounds
    if (this.mainScreenMesh) {
      this._mainBox.setFromObject(this.mainScreenMesh);
      this._mainBox.getCenter(this._mainCenter);
      this._mainBox.getSize(this._mainSize);

      // Determine facing normal pointing into the room (+Z from north wall -Z)
      this._mainNormal.set(0, 0, 1);
      const dist = Math.max(1.05, Math.min(1.65, Math.max(this._mainSize.x, this._mainSize.y) * 1.12));
      this._consoleCamLook.copy(this._mainCenter);
      this._consoleCamPos
        .copy(this._mainCenter)
        .addScaledVector(this._mainNormal, dist);
      this._consoleCamPos.y = THREE.MathUtils.clamp(
        this._mainCenter.y + 0.04,
        CONTROL_ROOM_LIMITS.CAMERA_MIN_Y + 0.15,
        CONTROL_ROOM_LIMITS.CAMERA_MAX_Y - 0.15,
      );
      this._consoleCamPos.z = Math.min(-0.85, this._consoleCamPos.z);
    }

    // Build EXACTLY 3 real lights (only 1 casts shadows)
    // Light 1: Dim flickering fluorescent ceiling SpotLight (ONLY shadow-casting light)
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

    // Light 2: Warm desk lamp PointLight (no shadow)
    this.deskLight = new THREE.PointLight(0xffc682, 4.4, 5.8, 1.6);
    this.deskLight.position.set(
      foundDeskNode ? deskLightPos.x : 0,
      foundDeskNode ? deskLightPos.y : 1.35,
      foundDeskNode ? deskLightPos.z : 1.05,
    );
    this.deskLight.castShadow = false;
    this.group.add(this.deskLight);

    // Light 3: Soft green console phosphor glow near north wall (no shadow)
    this.consoleGlowLight = new THREE.PointLight(0x34d399, 3.8, 6.8, 1.5);
    this.consoleGlowLight.position.set(
      this._mainCenter.lengthSq() > 0.01 ? this._mainCenter.x : 0,
      this._mainCenter.lengthSq() > 0.01 ? Math.max(1.25, this._mainCenter.y) : 1.5,
      this._mainCenter.lengthSq() > 0.01 ? this._mainCenter.z + 0.85 : -2.6,
    );
    this.consoleGlowLight.castShadow = false;
    this.group.add(this.consoleGlowLight);

    // Ensure cell door starts closed in the GLB transform
    if (this.doorClosedMesh) {
      this.doorClosedMesh.rotation.y = 0;
    }

    this.flickerTimer = 4.2 + Math.random() * 5.0;
    this.isLoaded = true;
  }

  public getSpawnPoint(): { x: number; y: number; z: number; yaw: number } {
    const [x, y, z] = SALA_INFO.puntos.inicio;
    // Face slightly toward north screens/consoles (-Z -> yaw PI in cat model facing +Z)
    return { x, y, z, yaw: Math.PI * 0.86 };
  }

  public getMainConsoleCameraPose(): ControlRoomCameraPose {
    return {
      position: this._consoleCamPos.clone(),
      lookAt: this._consoleCamLook.clone(),
    };
  }

  /**
   * Returns the nearest interactive target (`consola_centro` or `puerta_celda`), or null.
   */
  public getInteractTarget(playerPos: THREE.Vector3): ControlRoomInteractTarget | null {
    const [cx, , cz] = SALA_INFO.puntos.consola_centro;
    const distConsole = Math.hypot(playerPos.x - cx, playerPos.z - cz);
    const [px, , pz] = SALA_INFO.puntos.puerta;
    const distDoor = Math.hypot(playerPos.x - px, playerPos.z - pz);

    const maxDist = CONTROL_ROOM_LIMITS.INTERACT_RADIUS;
    if (distConsole <= maxDist && distConsole <= distDoor) {
      return { kind: 'main_console', prompt: 'Usar consola' };
    }
    if (distDoor <= maxDist) {
      return { kind: 'cell_door', prompt: 'Probar puerta' };
    }
    return null;
  }

  /** Public helper for future prologue scenes to show custom text on `pantalla_principal`. */
  public setMainScreenText(text: string | null): void {
    this.mainCustomText = text;
    this.mainAccum = 1; // redraw on next visible tick
  }

  public update(
    dt: number,
    elapsed: number,
    camera: THREE.Camera,
    remainingSec: number,
    radioPowered: boolean,
    reducedMotion: boolean,
  ): void {
    if (!this.isLoaded || !this.group.visible) return;

    // 1. Occasional dim fluorescent ceiling flicker
    if (this.ceilingLight) {
      if (reducedMotion) {
        this.flickerFactor = 1;
      } else if (this.flickerActive) {
        this.flickerDuration -= dt;
        const pulse = Math.sin(elapsed * 44) > 0.15 ? 0.35 : 0.88;
        this.flickerFactor = pulse;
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
        this.ceilingBulbMat.emissiveIntensity = 0.72 * this.flickerFactor;
      }
    }

    // Subtle desk warmth breathing
    if (this.deskLight) {
      const dFactor = reducedMotion ? 1 : 0.96 + Math.sin(elapsed * 2.1) * 0.04;
      this.deskLight.intensity = 4.4 * dFactor;
      if (this.deskBulbMat) {
        this.deskBulbMat.emissiveIntensity = 0.78 * dFactor;
      }
    }

    // Subtle green console glow pulse
    if (this.consoleGlowLight) {
      const base = radioPowered ? 4.2 : 3.2;
      const pulse = reducedMotion ? 1 : 0.94 + Math.sin(elapsed * 3.1) * 0.06;
      this.consoleGlowLight.intensity = base * pulse;
    }

    // 2. Frustum check so offscreen animated textures never update
    this._projScreenMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._projScreenMat);

    const anySideVisible = this.sideScreenMeshes.some((m) => this.isMeshInFrustum(m));
    const mainVisible = this.mainScreenMesh ? this.isMeshInFrustum(this.mainScreenMesh) : false;
    const clockVisible = this.clockScreenMesh ? this.isMeshInFrustum(this.clockScreenMesh) : false;

    const minInterval = CONTROL_ROOM_LIMITS.MIN_TEXTURE_INTERVAL_SEC;

    // 3. Shared static on pantalla_1..10 (<= 8 Hz, only when visible)
    if (anySideVisible && !reducedMotion) {
      this.staticAccum += dt;
      if (this.staticAccum >= minInterval) {
        this.staticAccum = this.staticAccum % minInterval;
        this.paintSharedStatic();
      }
    }

    // 4. Main screen (`pantalla_principal`): <= 8 Hz when visible or text/state changed
    const targetLabel =
      this.mainCustomText !== null
        ? this.mainCustomText
        : radioPowered
          ? 'SEÑAL RECIBIDA'
          : 'SIN SEÑAL';
    const labelChanged = targetLabel !== this.lastMainLabel;
    if (mainVisible && (!reducedMotion || labelChanged || this.mainAccum >= 1)) {
      this.mainAccum += dt;
      if (labelChanged || this.mainAccum >= minInterval) {
        this.mainAccum = labelChanged ? 0 : this.mainAccum % minInterval;
        this.lastMainLabel = targetLabel;
        this.paintMainScreen(targetLabel, !radioPowered || this.mainCustomText !== null, reducedMotion);
      }
    }

    // 5. Clock screen (`pantalla_tiempo`): updated strictly once per second when visible
    const wholeSec = Math.max(0, Math.ceil(remainingSec));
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
    const cap = CONTROL_ROOM_LIMITS.MAX_SCREEN_BYTE; // 204 => 0.8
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
    // Faint horizontal scanline shading
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (let y = 0; y < this.staticCanvas.height; y += 3) {
      ctx.fillRect(0, y, this.staticCanvas.width, 1);
    }
    this.staticTex.needsUpdate = true;
  }

  private paintMainScreen(label: string, withStatic: boolean, reducedMotion = false): void {
    const ctx = this.mainCtx;
    if (!ctx) return;
    const w = this.mainCanvas.width;
    const h = this.mainCanvas.height;
    const cap = CONTROL_ROOM_LIMITS.MAX_SCREEN_BYTE; // 204 => 0.8

    ctx.fillStyle = '#031108';
    ctx.fillRect(0, 0, w, h);

    if (withStatic && this.mainNoiseCtx && this.mainNoiseImageData) {
      const nd = this.mainNoiseImageData.data;
      for (let i = 0; i < nd.length; i += 4) {
        const n = reducedMotion ? ((i / 4) % 7) / 7 : Math.random();
        const v = n > 0.85 ? 72 + Math.floor(n * 42) : Math.floor(n * 30);
        const c = Math.min(cap, v);
        nd[i] = Math.floor(c * 0.22);
        nd[i + 1] = c;
        nd[i + 2] = Math.floor(c * 0.38);
        nd[i + 3] = 255;
      }
      this.mainNoiseCtx.putImageData(this.mainNoiseImageData, 0, 0);
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.drawImage(this.mainNoiseCanvas, 0, 0, w, h);
      ctx.restore();
    }

    // Scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }

    // Inner bezel border (<= 0.8 green)
    ctx.strokeStyle = 'rgb(42, 165, 98)';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    // Header text
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgb(52, 178, 108)';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('TERMINAL 84 · ENLACE CENTRAL', w / 2, 72);

    // Main message (wrapped cleanly if custom prologue text is long)
    ctx.fillStyle = label === 'SEÑAL RECIBIDA' ? 'rgb(98, 200, 140)' : 'rgb(84, 194, 128)';
    ctx.font = label.length > 18 ? 'bold 30px monospace' : 'bold 44px monospace';
    const words = label.split(' ');
    const lines: string[] = [];
    let cur = '';
    for (const word of words) {
      const next = cur ? `${cur} ${word}` : word;
      if (ctx.measureText(next).width > w - 84 && cur) {
        lines.push(cur);
        cur = word;
      } else {
        cur = next;
      }
    }
    if (cur) lines.push(cur);
    const lineHeight = label.length > 18 ? 38 : 52;
    const startY = h / 2 + 12 - ((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, idx) => {
      ctx.fillText(line, w / 2, startY + idx * lineHeight);
    });

    // Subtle footer hint
    ctx.fillStyle = 'rgb(46, 152, 92)';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(
      this.mainCustomText !== null ? '' : withStatic ? 'TORRE DE RADIO OFFLINE' : 'CONSOLA ACTIVA · [R]',
      w / 2,
      h - 52,
    );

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

    for (const tex of this.ownedTextures) {
      tex.dispose();
    }
    this.ownedTextures.clear();

    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    this.ownedMaterials.clear();

    for (const geo of this.ownedGeometries) {
      geo.dispose();
    }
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

    this.sideScreenMeshes = [];
    this.mainScreenMesh = null;
    this.clockScreenMesh = null;
    this.doorClosedMesh = null;
    this.ceilingLight = null;
    this.deskLight = null;
    this.consoleGlowLight = null;
    this.ceilingBulbMat = null;
    this.deskBulbMat = null;
  }
}
