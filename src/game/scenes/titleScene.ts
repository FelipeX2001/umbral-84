import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  CharacterLibrary,
  CharacterRig,
  disposeCharacterRig,
  resetCharacterRigPose,
} from '../assets/characterLibrary';
import { createVolumetricBeamMaterial, setBeamMaterialOpacity } from '../assets/fxShaders';
import { RetroSynthAudio } from '../audio/synthAudio';
import { CatModelId } from '../characters';
import { Level1PoolScene } from '../levels/level1Pool';

export interface TitleCameraTransform {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov: number;
  viewOffsetXRatio: number;
  viewOffsetYRatio: number;
}

function makeMaterialsDoubleSide(root: THREE.Object3D, darkenFactor = 1.0): void {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const mat of mats) {
      if (!mat) continue;
      mat.side = THREE.DoubleSide;
      if (darkenFactor < 1 && 'color' in mat && mat.color instanceof THREE.Color) {
        mat.color.multiplyScalar(darkenFactor);
      }
      mat.needsUpdate = true;
    }
    child.castShadow = false;
    child.receiveShadow = false;
  });
}

function createSoftMistTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  const puffs: [number, number, number, number][] = [
    [68, 72, 58, 0.34],
    [126, 62, 72, 0.42],
    [186, 74, 56, 0.32],
    [102, 78, 52, 0.28],
    [156, 76, 54, 0.28],
  ];
  for (const [cx, cy, r, a] of puffs) {
    const grad = ctx.createRadialGradient(cx, cy, r * 0.06, cx, cy, r);
    grad.addColorStop(0.0, `rgba(110, 145, 195, ${a})`);
    grad.addColorStop(0.55, `rgba(52, 82, 128, ${a * 0.45})`);
    grad.addColorStop(1.0, 'rgba(18, 34, 62, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface MistPlaneEntry {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  baseOpacity: number;
  baseX: number;
  baseY: number;
  driftAmp: number;
  driftSpeed: number;
  phase: number;
}

/**
 * 3D Cover Scene for Umbral 84 (reuses Level1PoolScene):
 * - Last selected cat stands on the tip of the diving board (0, 0.465, -7.0), facing +Z,
 *   flashlight dimmed and aimed slightly beside the reflection.
 * - Directly beneath the dark mirror water surface (y = -0.22), an inverted full-size reflection
 *   at feet y = -0.905 alternates during dark flicker troughs between the real `demonio` GLB (7 s,
 *   clip 'reposo', glowing eyes & pulsing heart) and the cat's own reflection (4 s).
 * - Never blocks launch: shows the cat reflection until `level1.getLoadedDemonSource()` is ready,
 *   then swaps to the demon on the next dark flicker trough.
 */
export class TitleScene {
  public readonly group = new THREE.Group();

  private readonly library: CharacterLibrary;
  private readonly contactShadowTex: THREE.Texture;
  private readonly isSoftwareGl: boolean;

  private catId: CatModelId;
  private catRig!: CharacterRig;
  private catReflectionRig!: CharacterRig;

  // Real inverted demonio GLB reflection (reused from level1Pool loadIntroAssets)
  private readonly demonReflectionHolder = new THREE.Group();
  private readonly catReflectionHolder = new THREE.Group();
  private demonModel: THREE.Object3D | null = null;
  private demonMixer: THREE.AnimationMixer | null = null;
  private demonEyeMats: THREE.MeshStandardMaterial[] = [];
  private demonHeartMats: THREE.MeshStandardMaterial[] = [];
  private demonReady = false;
  private demonCloneAttempted = false;

  // Soft slow-drifting mist planes (low over water & between trees/house, clear of the cat)
  private readonly mistPlanes: MistPlaneEntry[] = [];

  // Dedicated title lighting (always mounted in group; zero runtime add/remove, max 1 shadow light)
  private readonly catFlashlight: THREE.SpotLight;
  private readonly catFlashlightTarget = new THREE.Object3D();
  private readonly catBeamCone: THREE.Mesh;
  private readonly coldBackRim: THREE.SpotLight;
  private readonly coldBackRimTarget = new THREE.Object3D();
  private readonly reflectionFill: THREE.PointLight;
  private readonly demonRimLight: THREE.PointLight;
  private readonly porchLanternLight: THREE.PointLight;
  private readonly porchLanternBulbMat: THREE.MeshStandardMaterial;
  private warmDemonOverride = false;

  // Animation & flicker loop state
  private elapsed = 0;
  private cycleTime = 0;
  private showingDemon = false; // starts on cat reflection while demon loads
  private lightsFlickering = false;
  private currentLampFactor = 1.0;
  private activeFlickerWindow: 0 | 1 | 2 = 0;
  private activeFlickerKind: 'none' | 'to_demon' | 'to_cat' = 'none';
  private powerCutClickPlayed = false;
  private revealThumpPlayed = false;
  private startleTimer = 0;
  private lookDownTimer = 0;
  private lookDownWeight = 0;
  private flicker1Swapped = false;
  private flicker2Swapped = false;
  private waitingDemonSwapDone = false;

  // Mouse parallax (-1..1 normalized)
  private targetParallaxX = 0;
  private targetParallaxY = 0;
  private smoothParallaxX = 0;
  private smoothParallaxY = 0;

  // Current camera state (no setViewOffset — pure camera composition)
  public readonly currentCameraPos = new THREE.Vector3(0.95, 0.62, 5.5);
  public readonly currentCameraLook = new THREE.Vector3(-2.25, -0.78, -7.0);
  public currentFov = 38;
  public currentViewOffsetXRatio = 0;
  public currentViewOffsetYRatio = 0;

  private readonly _tipWorld = new THREE.Vector3();
  private readonly _beamGoal = new THREE.Vector3(0.88, -0.22, -5.85);

  // Cycle timing (once demon is ready):
  // 0.00 - 7.00 s  : Demon visible (7.0 s)
  // 7.00 - 8.60 s  : Flicker #1 (1.6 s; swap Demon -> Cat at 0.80 s in total darkness)
  // 8.60 - 12.60 s : Cat reflection visible (4.0 s)
  // 12.60 - 14.20 s: Flicker #2 (1.6 s; swap Cat -> Demon at 0.80 s in total darkness)
  private readonly demonDuration = 7.0;
  private readonly flickerDuration = 1.6;
  private readonly catDuration = 4.0;
  private readonly cycleTotal = 14.2;

  constructor(
    library: CharacterLibrary,
    contactShadowTex: THREE.Texture,
    initialCatId: CatModelId,
    isSoftwareGl: boolean,
  ) {
    this.library = library;
    this.contactShadowTex = contactShadowTex;
    this.isSoftwareGl = isSoftwareGl;
    this.catId = initialCatId;

    // 1. Real-scale inverted demon reflection holder at mirrored feet y = -0.905
    this.demonReflectionHolder.position.set(0, -0.905, -7.0);
    this.demonReflectionHolder.scale.set(1, -1, 1);
    this.demonReflectionHolder.visible = false;
    this.group.add(this.demonReflectionHolder);

    // 2. Inverted cat reflection holder at exact mirrored feet y = -0.905
    this.catReflectionHolder.position.set(0, -0.905, -7.0);
    this.catReflectionHolder.scale.set(1, -1, 1);
    this.group.add(this.catReflectionHolder);

    // 3. Build cat on diving board & its mirrored copy
    this.buildCatPair(initialCatId);

    // 4. Cold moonlight rim backlight carving the cat's silhouette from behind (sole shadow light in TitleScene)
    this.coldBackRim = new THREE.SpotLight(0x9bc4f2, 22, 16, Math.PI / 5.2, 0.68, 1.35);
    this.coldBackRim.position.set(1.6, 3.3, -10.8);
    this.coldBackRim.castShadow = !this.isSoftwareGl;
    this.coldBackRim.shadow.mapSize.set(512, 512);
    this.coldBackRim.shadow.bias = -0.0005;
    this.coldBackRimTarget.position.set(0, 0.95, -7.0);
    this.coldBackRim.target = this.coldBackRimTarget;
    this.group.add(this.coldBackRim, this.coldBackRimTarget);

    // 5. Cat's handheld flashlight: small, dim, aimed to the side of the reflection (zero blown-out water)
    this.catFlashlight = new THREE.SpotLight(0xbcd9fa, 3.0, 7.5, Math.PI / 10.5, 0.78, 1.9);
    this.catFlashlight.position.set(0.22, 0.92, -6.7);
    this.catFlashlightTarget.position.copy(this._beamGoal);
    this.catFlashlight.target = this.catFlashlightTarget;
    this.group.add(this.catFlashlight, this.catFlashlightTarget);

    const coneGeo = new THREE.ConeGeometry(0.28, 2.3, 12, 1, true);
    coneGeo.translate(0, -1.15, 0);
    coneGeo.rotateX(-Math.PI / 2);
    const coneMat = createVolumetricBeamMaterial({
      color: 0x8ec5ff,
      opacity: 0.06,
      waterClip: true,
      waterY: -0.22,
    });
    this.catBeamCone = new THREE.Mesh(coneGeo, coneMat);
    this.group.add(this.catBeamCone);

    // 6. Cold midnight-blue fill in front of the submerged reflection so horns & silhouette read clearly
    this.reflectionFill = new THREE.PointLight(0x3a72b0, 4.0, 9.5, 1.5);
    this.reflectionFill.position.set(0.85, -2.25, -4.55);
    this.group.add(this.reflectionFill);

    // 7. Non-shadow cool-blue rim light behind/above the demon's shoulders & horns (zero water glare in uTitleMode)
    this.demonRimLight = new THREE.PointLight(0x5fa8f0, 0, 8.5, 1.45);
    this.demonRimLight.position.set(1.05, -2.85, -7.82);
    this.demonRimLight.castShadow = false;
    this.group.add(this.demonRimLight);

    // 8. Warm porch lantern light & visible bulb beside casa_piscina front door (puerta_frente_a)
    // casa_piscina sits at (0, 0, -23); lantern local center is (-4.28, 1.99, 4.32) -> world (-4.28, 1.99, -18.68)
    this.porchLanternLight = new THREE.PointLight(0xffb45c, 4.2, 5.4, 2.0);
    this.porchLanternLight.position.set(-4.28, 1.98, -18.42);
    this.porchLanternLight.castShadow = false;
    this.group.add(this.porchLanternLight);

    this.porchLanternBulbMat = new THREE.MeshStandardMaterial({
      color: 0xffe6ba,
      emissive: 0xffb85c,
      emissiveIntensity: 1.05, // stays below 1.15 bloom threshold so no bloom blob appears
      roughness: 0.35,
      metalness: 0.0,
      toneMapped: true,
    });
    const bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), this.porchLanternBulbMat);
    bulbMesh.position.set(-4.28, 2.01, -18.66);
    bulbMesh.castShadow = false;
    bulbMesh.receiveShadow = false;
    this.group.add(bulbMesh);

    // 9. Four soft low mist planes over far water & between trees/house (never covering the cat)
    this.buildMistPlanes();

    this.group.visible = false;
    this.reset(false);
  }

  private buildMistPlanes(): void {
    const tex = createSoftMistTexture();
    const specs: Array<{ x: number; y: number; z: number; w: number; h: number; opacity: number; amp: number; speed: number; phase: number }> = [
      // Low wisp across far left water behind the menu side
      { x: -3.4, y: 0.14, z: -9.8, w: 9.5, h: 1.9, opacity: 0.12, amp: 0.85, speed: 0.14, phase: 0.4 },
      // Soft veil between pool and house facade (below cat's far sightline, flanking left/right)
      { x: -5.8, y: 1.15, z: -15.5, w: 12.0, h: 3.1, opacity: 0.11, amp: 1.1, speed: 0.11, phase: 1.8 },
      { x: 5.4, y: 1.25, z: -16.8, w: 11.5, h: 3.0, opacity: 0.1, amp: 0.95, speed: 0.12, phase: 3.1 },
      // Distant tree-line mist band behind the house flanks
      { x: -1.5, y: 2.2, z: -27.5, w: 22.0, h: 4.2, opacity: 0.09, amp: 1.4, speed: 0.08, phase: 4.5 },
    ];
    for (const spec of specs) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        color: 0x3b6396,
        transparent: true,
        opacity: spec.opacity,
        depthWrite: false,
        fog: true,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(spec.w, spec.h), mat);
      mesh.position.set(spec.x, spec.y, spec.z);
      this.group.add(mesh);
      this.mistPlanes.push({
        mesh,
        mat,
        baseOpacity: spec.opacity,
        baseX: spec.x,
        baseY: spec.y,
        driftAmp: spec.amp,
        driftSpeed: spec.speed,
        phase: spec.phase,
      });
    }
  }

  private tryAttachDemonFromLevel1(level1: Level1PoolScene): void {
    if (this.demonReady) return;
    const source = level1.getLoadedDemonSource();
    if (!source) return;
    if (this.demonCloneAttempted && this.demonModel) return;
    this.demonCloneAttempted = true;

    const cloned = SkeletonUtils.clone(source.scene);
    this.demonEyeMats = [];
    this.demonHeartMats = [];
    const matCache = new Map<THREE.Material, THREE.Material>();

    const prepareMat = (orig: THREE.Material): THREE.Material => {
      const cached = matCache.get(orig);
      if (cached) return cached;

      const mName = (orig.name || '').toLowerCase();
      const clonedMat = orig.clone();
      clonedMat.side = THREE.DoubleSide;

      if (clonedMat instanceof THREE.MeshStandardMaterial) {
        if (mName === 'ojo') {
          clonedMat.color.setHex(0xff3b3b);
          clonedMat.emissive.setHex(0xff1e1e);
          clonedMat.emissiveIntensity = 1.95;
          clonedMat.toneMapped = true;
          this.demonEyeMats.push(clonedMat);
        } else if (mName === 'savia') {
          clonedMat.color.setHex(0xc81d35);
          clonedMat.emissive.setHex(0xdc143c);
          clonedMat.emissiveIntensity = 1.55;
          clonedMat.toneMapped = true;
          this.demonHeartMats.push(clonedMat);
        } else {
          // Keep skull/bone/horns at 95% and body bark/claws/fur at 60% so the submerged silhouette clearly reads
          const keep =
            mName === 'craneo' || mName === 'hueso' || mName.includes('cuerno') ? 0.95 : 0.6;
          clonedMat.color.multiplyScalar(keep);
          clonedMat.roughness = Math.max(0.55, clonedMat.roughness);
          clonedMat.emissive.setHex(0x000000);
          clonedMat.emissiveIntensity = 0;
        }
      }

      matCache.set(orig, clonedMat);
      return clonedMat;
    };

    cloned.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.frustumCulled = false;
      obj.castShadow = false;
      obj.receiveShadow = false;
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map(prepareMat);
      } else if (obj.material) {
        obj.material = prepareMat(obj.material);
      }
    });

    this.demonModel = cloned;
    this.demonReflectionHolder.add(cloned);
    this.demonMixer = new THREE.AnimationMixer(cloned);

    const idleClip = THREE.AnimationClip.findByName(source.animations, 'reposo');
    if (idleClip) {
      const action = this.demonMixer.clipAction(idleClip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.enabled = true;
      action.play();
    }
    this.demonMixer.update(0);
    this.demonReady = true;
  }

  private buildCatPair(catId: CatModelId): void {
    // Diving-board hero cat at (0, 0.465, -7.0) facing +Z
    this.catRig = this.library.createCatRig(catId, this.contactShadowTex, {
      withBat: false,
      showFlashlight: true,
    });
    this.catRig.contactShadow.visible = false;
    this.catRig.root.position.set(0, 0.465, -7.0);
    this.catRig.root.rotation.set(0, 0, 0);
    if (this.catRig.flashlightPivot) this.catRig.flashlightPivot.visible = true;
    // Keep lens subtle so it doesn't trigger bloom
    if (this.catRig.flashlightLensMat) this.catRig.flashlightLensMat.emissiveIntensity = 0.85;
    this.group.add(this.catRig.root);

    // Mirrored cat copy at (0, -0.905, -7.0) with negative Y scale
    this.catReflectionRig = this.library.createCatRig(catId, this.contactShadowTex, {
      withBat: false,
      showFlashlight: true,
    });
    this.catReflectionRig.contactShadow.visible = false;
    this.catReflectionRig.root.position.set(0, 0, 0);
    this.catReflectionRig.root.rotation.set(0, 0, 0);
    if (this.catReflectionRig.flashlightPivot) this.catReflectionRig.flashlightPivot.visible = true;
    if (this.catReflectionRig.flashlightLensMat) {
      this.catReflectionRig.flashlightLensMat.emissiveIntensity = 0.5;
    }
    makeMaterialsDoubleSide(this.catReflectionRig.root, 0.72);
    this.catReflectionHolder.add(this.catReflectionRig.root);
  }

  public setCharacter(catId: CatModelId): void {
    if (catId === this.catId) return;
    this.catId = catId;

    this.group.remove(this.catRig.root);
    disposeCharacterRig(this.catRig);

    this.catReflectionHolder.remove(this.catReflectionRig.root);
    disposeCharacterRig(this.catReflectionRig);

    this.buildCatPair(catId);
    this.applyReflectionVisibility();
  }

  public setPointerNormalized(nx: number, ny: number): void {
    this.targetParallaxX = THREE.MathUtils.clamp(nx, -1, 1);
    this.targetParallaxY = THREE.MathUtils.clamp(ny, -1, 1);
  }

  public isShowingDemonReflection(): boolean {
    return this.showingDemon && this.demonReady;
  }

  public isLightsFlickering(): boolean {
    return this.lightsFlickering;
  }

  public getLampFactor(): number {
    return this.currentLampFactor;
  }

  public isLookingDownAtWater(): boolean {
    return this.lookDownTimer > 0 || this.lookDownWeight > 0.2;
  }

  public enter(level1: Level1PoolScene, reducedMotion: boolean): void {
    this.group.visible = true;
    level1.reset();
    level1.setCastVisible(false);
    level1.setDemonVisible(false);
    level1.setWaterDarkness(0.92);
    level1.setTitleCoverMode(true);
    level1.setTitleCoverLampFactor(1.0);
    level1.setAllLamps(0, 0);
    level1.setUnderwaterLight(0);
    level1.setEmergencyLight(0, 0);
    level1.setWaterOpacity(0.38);
    this.tryAttachDemonFromLevel1(level1);
    this.reset(reducedMotion);
  }

  /**
   * Forces the inverted demon reflection visible during background shader precompilation
   * without mutating the runtime flicker loop timers.
   */
  public forceWarmDemonVisible(active: boolean, level1?: Level1PoolScene): void {
    this.warmDemonOverride = active;
    if (active && level1 && !this.demonReady) {
      this.tryAttachDemonFromLevel1(level1);
    }
    if (active) {
      this.demonReflectionHolder.visible = this.demonReady;
      this.catReflectionHolder.visible = false;
      const eyeGlow = this.demonReady ? 1.95 : 0;
      const heartGlow = this.demonReady ? 1.55 : 0;
      for (let i = 0; i < this.demonEyeMats.length; i++) {
        this.demonEyeMats[i].emissiveIntensity = eyeGlow;
      }
      for (let i = 0; i < this.demonHeartMats.length; i++) {
        this.demonHeartMats[i].emissiveIntensity = heartGlow;
      }
      this.reflectionFill.intensity = 8.0;
      this.demonRimLight.intensity = this.demonReady ? 7.5 : 0;
      this.porchLanternLight.intensity = 4.2;
      this.porchLanternBulbMat.emissiveIntensity = 1.05;
    } else {
      this.applyReflectionVisibility();
    }
  }

  public getDemonReflectionRoot(): THREE.Object3D {
    return this.demonReflectionHolder;
  }

  public getCatRoots(): THREE.Object3D[] {
    return [this.catRig.root, this.catReflectionHolder];
  }

  public leave(level1: Level1PoolScene, camera: THREE.PerspectiveCamera, audio?: RetroSynthAudio): void {
    this.group.visible = false;
    this.lightsFlickering = false;
    this.currentLampFactor = 1.0;
    this.activeFlickerWindow = 0;
    this.activeFlickerKind = 'none';
    this.porchLanternLight.intensity = 4.2;
    this.porchLanternBulbMat.emissiveIntensity = 1.05;
    audio?.setTitleFlickerState(false, 1.0, false);
    camera.clearViewOffset();
    level1.setTitleCoverLampFactor(1.0);
    level1.setTitleCoverMode(false);
    level1.setWaterOpacity(0.82);
    level1.setUnderwaterLightPosition(0, -1.4, -2);
  }

  public reset(reducedMotion: boolean): void {
    this.elapsed = 0;
    this.cycleTime = this.demonReady ? 0 : 8.6;
    this.showingDemon = this.demonReady;
    this.lightsFlickering = false;
    this.currentLampFactor = 1.0;
    this.activeFlickerWindow = 0;
    this.activeFlickerKind = 'none';
    this.powerCutClickPlayed = false;
    this.revealThumpPlayed = false;
    this.startleTimer = 0;
    this.lookDownTimer = 0;
    this.lookDownWeight = 0;
    this.flicker1Swapped = false;
    this.flicker2Swapped = false;
    this.waitingDemonSwapDone = this.demonReady;
    this.porchLanternLight.intensity = 4.2;
    this.porchLanternBulbMat.emissiveIntensity = 1.05;
    this.targetParallaxX = 0;
    this.targetParallaxY = 0;
    this.smoothParallaxX = 0;
    this.smoothParallaxY = 0;

    resetCharacterRigPose(this.catRig);
    resetCharacterRigPose(this.catReflectionRig);
    if (reducedMotion && this.demonReady) {
      this.showingDemon = true;
    }
    this.applyReflectionVisibility();
  }

  private applyReflectionVisibility(): void {
    if (this.warmDemonOverride) {
      this.demonReflectionHolder.visible = this.demonReady;
      this.catReflectionHolder.visible = false;
      return;
    }
    const showDemon = this.showingDemon && this.demonReady;
    this.demonReflectionHolder.visible = showDemon;
    this.catReflectionHolder.visible = !showDemon;
  }

  /**
   * 1.6 s scene-wide flicker curve with ~0.04 s transitions, max 2 flashes/s (photosafe),
   * never exceeding 1.0, and a pitch-dark blackout trough spanning 0.70..1.08 s (swap at 0.80 s).
   */
  private evaluateFlickerEnvelope(localT: number): number {
    const seg = (t0: number, t1: number, v0: number, v1: number) => {
      const k = THREE.MathUtils.clamp((localT - t0) / (t1 - t0), 0, 1);
      return THREE.MathUtils.lerp(v0, v1, k * k * (3 - 2 * k));
    };
    if (localT < 0.04) return seg(0.0, 0.04, 1.0, 0.35);
    if (localT < 0.14) return 0.35;
    if (localT < 0.18) return seg(0.14, 0.18, 0.35, 0.9);
    if (localT < 0.34) return 0.9;
    if (localT < 0.38) return seg(0.34, 0.38, 0.9, 0.15);
    if (localT < 0.5) return 0.15;
    if (localT < 0.54) return seg(0.5, 0.54, 0.15, 0.7);
    if (localT < 0.66) return 0.7;
    if (localT < 0.7) return seg(0.66, 0.7, 0.7, 0.03);
    if (localT < 1.08) return 0.03; // Pitch-dark blackout trough: swap occurs at 0.80 s
    if (localT < 1.12) return seg(1.08, 1.12, 0.03, 0.5);
    if (localT < 1.2) return 0.5;
    if (localT < 1.24) return seg(1.2, 1.24, 0.5, 0.12);
    if (localT < 1.3) return 0.12;
    if (localT < 1.6) return seg(1.3, 1.6, 0.12, 1.0);
    return 1.0;
  }

  public update(
    dt: number,
    level1: Level1PoolScene,
    camera: THREE.PerspectiveCamera,
    audio: RetroSynthAudio,
    viewportWidth: number,
    viewportHeight: number,
    reducedMotion: boolean,
    allowCoverAutoRestore = true,
  ): void {
    this.elapsed += dt;

    // Backup guard: if title cover mode was accidentally turned off while actively showing the title
    // (never during shader warm-up or the transition to character_select), restore it immediately.
    if (allowCoverAutoRestore && !level1.isTitleCoverMode()) {
      level1.setWaterDarkness(0.92);
      level1.setTitleCoverMode(true);
      level1.setAllLamps(0, 0);
      level1.setUnderwaterLight(0);
      level1.setEmergencyLight(0, 0);
      level1.setWaterOpacity(0.38);
    }

    // Reuse intro-loaded demonio GLB as soon as it becomes ready (zero double load)
    if (!this.demonReady) {
      this.tryAttachDemonFromLevel1(level1);
    }

    // 1. Slow glassy mirror water & very faint drifting air mist
    level1.updateWater(this.elapsed, reducedMotion ? 0.08 : 0.14);
    level1.updateSpores(dt, this.elapsed, 0.2);
    level1.setWaterOpacity(0.38);

    // 2. Reflection swap & 1.6 s scene-wide flicker sequence
    let lampFactor = 1.0;
    let inFlicker = false;
    let localT = 0;
    let eyeOverride: number | null = null;
    let heartOverride: number | null = null;
    let bodyLitFactor = 1.0;
    this.lightsFlickering = false;

    if (reducedMotion) {
      this.showingDemon = this.demonReady;
      this.activeFlickerWindow = 0;
      this.activeFlickerKind = 'none';
      this.lookDownTimer = 0;
      this.startleTimer = 0;
      this.applyReflectionVisibility();
      audio.setTitleFlickerState(false, 1.0, false);
    } else {
      this.cycleTime += dt;
      if (this.cycleTime >= this.cycleTotal) {
        this.cycleTime -= this.cycleTotal;
        this.flicker1Swapped = false;
        this.flicker2Swapped = false;
        this.activeFlickerWindow = 0;
        this.activeFlickerKind = 'none';
      }

      const f1Start = this.demonDuration; // 7.0 s
      const f1End = f1Start + this.flickerDuration; // 8.6 s
      const f2Start = f1End + this.catDuration; // 12.6 s
      const f2End = this.cycleTotal; // 14.2 s

      const win: 0 | 1 | 2 =
        this.cycleTime >= f1Start && this.cycleTime < f1End
          ? 1
          : this.cycleTime >= f2Start && this.cycleTime < f2End
            ? 2
            : 0;

      if (win !== 0) {
        inFlicker = true;
        localT = this.cycleTime - (win === 1 ? f1Start : f2Start);
        if (this.activeFlickerWindow !== win) {
          this.activeFlickerWindow = win;
          this.powerCutClickPlayed = false;
          this.revealThumpPlayed = false;
          if (!this.demonReady) {
            this.activeFlickerKind = 'none';
          } else if (win === 1 && !this.waitingDemonSwapDone) {
            this.activeFlickerKind = 'to_demon';
          } else {
            this.activeFlickerKind = this.showingDemon ? 'to_cat' : 'to_demon';
          }
        }

        lampFactor = this.evaluateFlickerEnvelope(localT);
        this.lightsFlickering = lampFactor < 0.72;

        // Dry electrical snap right as power cuts out at 0.66 s
        if (!this.powerCutClickPlayed && localT >= 0.66) {
          this.powerCutClickPlayed = true;
          audio.playPowerCutClick();
        }

        // Exact reflection swap at 0.80 s in total blackout (never visible)
        const alreadySwapped = win === 1 ? this.flicker1Swapped : this.flicker2Swapped;
        if (!alreadySwapped && localT >= 0.8) {
          if (win === 1) this.flicker1Swapped = true;
          else this.flicker2Swapped = true;

          if (this.activeFlickerKind === 'to_demon') {
            this.waitingDemonSwapDone = true;
            this.showingDemon = true;
          } else if (this.activeFlickerKind === 'to_cat') {
            this.showingDemon = false;
          } else {
            this.showingDemon = false;
          }
          this.applyReflectionVisibility();
        }

        // Staggered eyes/heart reveal & hide around the blackout
        if (this.activeFlickerKind === 'to_demon') {
          if (localT < 0.8) {
            bodyLitFactor = lampFactor;
          } else if (localT < 0.86) {
            // Pitch dark right after swap: everything hidden
            bodyLitFactor = 0.0;
            eyeOverride = 0.0;
            heartOverride = 0.0;
          } else if (localT < 1.08) {
            // Still pitch dark: ONLY the two red eyes ignite (~0.2 s)
            bodyLitFactor = 0.0;
            eyeOverride = 1.95;
            heartOverride = 0.0;
          } else {
            // Light returns at 1.08 s -> body appears, soft low thump + cat startle!
            if (!this.revealThumpPlayed) {
              this.revealThumpPlayed = true;
              this.startleTimer = 0.44;
              this.lookDownTimer = 3.6;
              audio.playDemonRevealThump();
            }
            bodyLitFactor = lampFactor;
            eyeOverride = 1.95;
            // Heart ignites LAST (1.24 -> 1.55 s)
            heartOverride = THREE.MathUtils.clamp((localT - 1.24) / 0.31, 0, 1);
          }
        } else if (this.activeFlickerKind === 'to_cat') {
          if (localT < 0.8) {
            // Heart fades out FIRST (by 0.34 s)
            heartOverride = 1.0 - THREE.MathUtils.clamp((localT - 0.08) / 0.26, 0, 1);
            // Eyes stay lit as the VERY LAST element until 0.74 s
            eyeOverride = localT < 0.74 ? Math.max(0.75, 1.95 * (0.4 + 0.6 * lampFactor)) : 0.0;
            bodyLitFactor = lampFactor;
          } else {
            // Cat reflection visible (no reveal thump)
            bodyLitFactor = lampFactor;
          }
        }

        const inDarkness = localT >= 0.68 && localT < 1.08 && lampFactor <= 0.08;
        audio.setTitleFlickerState(true, lampFactor, inDarkness);
      } else {
        this.activeFlickerWindow = 0;
        this.activeFlickerKind = 'none';
        audio.setTitleFlickerState(false, 1.0, false);
      }
    }

    this.currentLampFactor = lampFactor;
    const demonActive = this.showingDemon && this.demonReady;
    audio.setTitleDemonVisible(demonActive);

    // Keep overhead pool lamps, underwater light, and shack lamp OFF in cover mode
    level1.setAllLamps(0, 0);
    level1.setUnderwaterLight(0);
    level1.setEmergencyLight(0, 0);
    level1.setTitleCoverLampFactor(lampFactor);

    // Subtle blue living-room TV flicker visible through casa_piscina window (follows lampFactor)
    const tvNoise = reducedMotion
      ? 0.62
      : 0.5 +
        Math.sin(this.elapsed * 4.3) * 0.14 +
        Math.sin(this.elapsed * 11.7) * 0.08 +
        Math.sin(this.elapsed * 23.1) * 0.06;
    level1.setTitleHouseTvGlow(Math.max(0.02, tvNoise * lampFactor));

    // Porch lantern: gentle < 5% tremble outside flickers, follows lampFactor during flickers
    const lanternTremble = reducedMotion
      ? 1.0
      : 1.0 - 0.042 * (0.5 + 0.5 * Math.sin(this.elapsed * 6.7) * Math.sin(this.elapsed * 16.3 + 0.4));
    this.porchLanternLight.intensity = 4.2 * lampFactor * lanternTremble;
    this.porchLanternBulbMat.emissiveIntensity = 1.05 * lampFactor * lanternTremble;

    // Scene-wide key/rim lights following the flicker curve (coldBackRim dips to 6% silhouette)
    this.coldBackRim.intensity = 22 * (0.06 + 0.94 * lampFactor);
    const fillScale = inFlicker && this.activeFlickerKind === 'to_demon' ? bodyLitFactor : lampFactor;
    this.reflectionFill.intensity = (demonActive ? 8.0 : 4.0) * fillScale;
    this.demonRimLight.intensity = demonActive ? 7.5 * fillScale : 0;

    // Demon reflection animation ('reposo') & controlled crimson heartbeat glow (avoids bloom blob)
    if (this.demonMixer && !reducedMotion) {
      this.demonMixer.update(Math.max(0, Math.min(0.08, dt)));
    }
    const heartPulse = reducedMotion
      ? 1.45
      : 1.22 + Math.pow(Math.max(0, Math.sin(this.elapsed * 2.1)), 3) * 0.8;
    const eyeGlow = !demonActive
      ? 0
      : eyeOverride !== null
        ? eyeOverride
        : 1.95 * lampFactor;
    const heartGlow = !demonActive
      ? 0
      : heartOverride !== null
        ? heartPulse * heartOverride * (localT >= 1.08 ? 1.0 : lampFactor)
        : heartPulse * lampFactor;
    for (let i = 0; i < this.demonEyeMats.length; i++) {
      this.demonEyeMats[i].emissiveIntensity = eyeGlow;
    }
    for (let i = 0; i < this.demonHeartMats.length; i++) {
      this.demonHeartMats[i].emissiveIntensity = heartGlow;
    }

    // 3. Slow drifting mist planes (opacity also follows scene lampFactor)
    const mistMul = 0.15 + 0.85 * lampFactor;
    for (const m of this.mistPlanes) {
      if (reducedMotion) {
        m.mesh.position.x = m.baseX;
      } else {
        m.mesh.position.x = m.baseX + Math.sin(this.elapsed * m.driftSpeed + m.phase) * m.driftAmp;
      }
      m.mesh.position.y = m.baseY;
      m.mat.opacity = m.baseOpacity * mistMul;
    }

    // 4. Animate diving-board cat (breathing, slow tail, startle jolt when demon returns, then look down)
    if (this.startleTimer > 0) {
      this.startleTimer = Math.max(0, this.startleTimer - dt);
    }
    const startleEnv =
      reducedMotion || this.startleTimer <= 0
        ? 0
        : Math.sin((this.startleTimer / 0.44) * Math.PI);

    if (this.lookDownTimer > 0) {
      this.lookDownTimer = Math.max(0, this.lookDownTimer - dt);
    }
    const targetLookDown = this.lookDownTimer > 0 && this.startleTimer < 0.18 ? 1 : 0;
    const lookSmooth = reducedMotion ? 1 : Math.min(1, dt * 4.2);
    this.lookDownWeight += (targetLookDown - this.lookDownWeight) * lookSmooth;

    const motion = reducedMotion ? 0.0 : 1.0;
    const t = this.elapsed;
    const rest = this.catRig.rest;

    const breathY = Math.sin(t * 1.85) * 0.014 * motion;
    const startleJumpY = startleEnv * 0.055;
    const tailY = Math.sin(t * 1.25) * 0.22 * motion * (1 - startleEnv * 0.8);
    // Tail shoots straight up during startle, then settles into attentive look-down
    const tailX =
      0.08 +
      Math.sin(t * 0.85) * 0.04 * motion +
      this.lookDownWeight * 0.22 +
      startleEnv * 0.68;
    const idleHeadYaw = (Math.sin(t * 0.65) * 0.16 + Math.sin(t * 1.38) * 0.05) * motion;
    const headYaw = idleHeadYaw * (1 - this.lookDownWeight * 0.85) * (1 - startleEnv * 0.9);
    // Ears (part of head mesh) perk/snap upright with crisp upward recoil before looking down
    const headPitch =
      -0.04 * (1 - this.lookDownWeight) +
      0.56 * this.lookDownWeight -
      startleEnv * 0.34;
    const bodyPitch = 0.04 + 0.12 * this.lookDownWeight - startleEnv * 0.16;
    const rightArmPitch = -0.82 - 0.14 * this.lookDownWeight + startleEnv * 0.22;

    this.catRig.body.position.y = rest.body.position.y + breathY + startleJumpY;
    this.catRig.body.rotation.set(rest.body.rotation.x + bodyPitch, rest.body.rotation.y, 0);
    this.catRig.head.rotation.set(rest.head.rotation.x + headPitch, rest.head.rotation.y + headYaw, 0);
    this.catRig.leftArm.rotation.set(rest.leftArm.rotation.x - 0.06, rest.leftArm.rotation.y, rest.leftArm.rotation.z + 0.06);
    this.catRig.rightArm.rotation.set(
      rest.rightArm.rotation.x + rightArmPitch,
      rest.rightArm.rotation.y,
      rest.rightArm.rotation.z - 0.05,
    );
    this.catRig.leftLeg.rotation.copy(rest.leftLeg.rotation);
    this.catRig.rightLeg.rotation.copy(rest.rightLeg.rotation);
    this.catRig.tail.rotation.set(rest.tail.rotation.x + tailX, rest.tail.rotation.y + tailY, 0);

    // Mirror exact pose onto inverted cat reflection
    const rRest = this.catReflectionRig.rest;
    this.catReflectionRig.body.position.y = rRest.body.position.y + breathY + startleJumpY;
    this.catReflectionRig.body.rotation.copy(this.catRig.body.rotation);
    this.catReflectionRig.head.rotation.copy(this.catRig.head.rotation);
    this.catReflectionRig.leftArm.rotation.copy(this.catRig.leftArm.rotation);
    this.catReflectionRig.rightArm.rotation.copy(this.catRig.rightArm.rotation);
    this.catReflectionRig.leftLeg.rotation.copy(this.catRig.leftLeg.rotation);
    this.catReflectionRig.rightLeg.rotation.copy(this.catRig.rightLeg.rotation);
    this.catReflectionRig.tail.rotation.copy(this.catRig.tail.rotation);

    // 5. Aim cat's dim flashlight slightly beside the reflection (follows lampFactor)
    this.catRig.root.updateMatrixWorld(true);
    if (this.catRig.flashlightTip) {
      this.catRig.flashlightTip.getWorldPosition(this._tipWorld);
    } else {
      this._tipWorld.set(0.22, 0.92, -6.7);
    }
    this._beamGoal.set(0.88, -0.22, -5.85);
    this.catFlashlight.position.copy(this._tipWorld);
    this.catFlashlightTarget.position.copy(this._beamGoal);
    this.catFlashlight.intensity = 2.8 * lampFactor;
    this.catBeamCone.position.copy(this._tipWorld);
    this.catBeamCone.lookAt(this._beamGoal);
    setBeamMaterialOpacity(this.catBeamCone.material, 0.055 * lampFactor);

    // 6. Pure camera composition (NO setViewOffset so house lines remain perfectly straight)
    const damp = 1 - Math.exp(-5.0 * dt);
    if (reducedMotion) {
      this.smoothParallaxX = 0;
      this.smoothParallaxY = 0;
    } else {
      this.smoothParallaxX += (this.targetParallaxX - this.smoothParallaxX) * damp;
      this.smoothParallaxY += (this.targetParallaxY - this.smoothParallaxY) * damp;
    }

    const aspect = viewportWidth / Math.max(1, viewportHeight);
    const isPortrait = aspect < 0.9;

    const swayX = reducedMotion ? 0 : Math.sin(t * 0.36) * 0.045;
    const swayY = reducedMotion ? 0 : Math.cos(t * 0.48) * 0.024;
    const parallaxX = this.smoothParallaxX * 0.14;
    const parallaxY = -this.smoothParallaxY * 0.07;

    const baseX = isPortrait ? 0.35 : 0.85;
    const baseY = isPortrait ? 0.65 : 0.58;
    const baseZ = isPortrait ? 3.7 : 3.0;
    const lookX = isPortrait ? 0.0 : -2.05;
    const lookY = isPortrait ? -1.85 : -0.58;
    const desiredFov = isPortrait ? 52 : 38;

    this.currentCameraPos.set(baseX + swayX + parallaxX, baseY + swayY + parallaxY, baseZ);
    this.currentCameraLook.set(lookX, lookY, -7.0);
    this.currentFov = desiredFov;
    this.currentViewOffsetXRatio = 0;
    this.currentViewOffsetYRatio = 0;

    if (Math.abs(camera.fov - desiredFov) > 0.01) {
      camera.fov = desiredFov;
    }
    camera.clearViewOffset();
    camera.position.copy(this.currentCameraPos);
    camera.lookAt(this.currentCameraLook);
  }

  public getCameraSnapshot(): TitleCameraTransform {
    return {
      position: this.currentCameraPos.clone(),
      lookAt: this.currentCameraLook.clone(),
      fov: this.currentFov,
      viewOffsetXRatio: 0,
      viewOffsetYRatio: 0,
    };
  }
}
