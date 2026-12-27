import * as THREE from 'three';
import {
  CharacterLibrary,
  CharacterRig,
  disposeCharacterRig,
  EnemyRig,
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

/**
 * 3D Cover Scene for Umbral 84 (reuses Level1PoolScene):
 * - Last selected cat stands on the tip of the diving board (0, 0.465, -7.0), facing +Z,
 *   flashlight angled down toward the pool water.
 * - Directly beneath the water surface (y = -0.22), an inverted reflection at feet y = -0.905
 *   alternates during dark lamp-flicker troughs between the demon (4 s, glowing eyes) and
 *   the cat's own reflection (7 s). When the demon returns, the cat lowers its gaze to the water.
 */
export class TitleScene {
  public readonly group = new THREE.Group();

  private readonly library: CharacterLibrary;
  private readonly contactShadowTex: THREE.Texture;
  private readonly isSoftwareGl: boolean;

  private catId: CatModelId;
  private catRig!: CharacterRig;
  private catReflectionRig!: CharacterRig;
  private demonReflectionRig: EnemyRig;
  private readonly demonReflectionHolder = new THREE.Group();
  private readonly catReflectionHolder = new THREE.Group();

  // Dedicated title lighting (always mounted in group; zero runtime add/remove)
  private readonly catFlashlight: THREE.SpotLight;
  private readonly catFlashlightTarget = new THREE.Object3D();
  private readonly catBeamCone: THREE.Mesh;
  private readonly coldBackRim: THREE.SpotLight;
  private readonly coldBackRimTarget = new THREE.Object3D();
  private readonly reflectionFill: THREE.PointLight;

  // Animation & flicker loop state
  private elapsed = 0;
  private cycleTime = 0;
  private showingDemon = true;
  private lookDownTimer = 0;
  private lookDownWeight = 0;
  private flicker1Swapped = false;
  private flicker2Swapped = false;
  private flicker1BuzzPlayed = false;
  private flicker2BuzzPlayed = false;

  // Mouse parallax (-1..1 normalized)
  private targetParallaxX = 0;
  private targetParallaxY = 0;
  private smoothParallaxX = 0;
  private smoothParallaxY = 0;

  // Current camera state (read by GameEngine for smooth glide into character_select)
  public readonly currentCameraPos = new THREE.Vector3(1.4, 0.75, -1.2);
  public readonly currentCameraLook = new THREE.Vector3(0, -0.32, -7.0);
  public currentFov = 52;
  public currentViewOffsetXRatio = 0;
  public currentViewOffsetYRatio = 0;

  private readonly _tipWorld = new THREE.Vector3();
  private readonly _beamGoal = new THREE.Vector3(0, -0.22, -5.6);

  // Cycle timing:
  // 0.00 - 4.00 s : Demon visible (4 s)
  // 4.00 - 4.65 s : Flicker #1 (swap to Cat inside dark trough at 4.34 s)
  // 4.65 - 11.65 s: Cat reflection visible (7 s)
  // 11.65 - 12.30 s: Flicker #2 (swap back to Demon inside dark trough at 11.99 s, cat looks down)
  private readonly cycleTotal = 12.3;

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

    // 1. Inverted demon reflection scaled to cat height (~0.56x) with feet at y = -0.905
    this.demonReflectionRig = this.library.createEnemyRig('slow_heavy', contactShadowTex);
    this.demonReflectionRig.contactShadow.visible = false;
    makeMaterialsDoubleSide(this.demonReflectionRig.root, 0.85);
    this.demonReflectionRig.eyeCoreMat.emissiveIntensity = 5.0;
    if (this.demonReflectionRig.secondaryGlowMat) {
      this.demonReflectionRig.secondaryGlowMat.emissiveIntensity = 4.2;
    }
    this.demonReflectionHolder.position.set(0, -0.905, -7.0);
    this.demonReflectionHolder.add(this.demonReflectionRig.root);
    this.group.add(this.demonReflectionHolder);

    // 2. Inverted cat reflection holder at exact mirrored feet y = -0.905
    this.catReflectionHolder.position.set(0, -0.905, -7.0);
    this.catReflectionHolder.scale.set(1, -1, 1);
    this.group.add(this.catReflectionHolder);

    // 3. Build cat on diving board & its mirrored copy
    this.buildCatPair(initialCatId);

    // 4. Cold blue rim backlight carving the cat's silhouette from behind the diving board
    this.coldBackRim = new THREE.SpotLight(0x7dd3fc, 24, 18, Math.PI / 4.5, 0.72, 1.25);
    this.coldBackRim.position.set(-0.35, 3.25, -10.6);
    this.coldBackRim.castShadow = !this.isSoftwareGl;
    this.coldBackRim.shadow.mapSize.set(512, 512);
    this.coldBackRim.shadow.bias = -0.0005;
    this.coldBackRimTarget.position.set(0, 1.0, -7.0);
    this.coldBackRim.target = this.coldBackRimTarget;
    this.group.add(this.coldBackRim, this.coldBackRimTarget);

    // 5. Cat's handheld flashlight pointing down into the pool water
    this.catFlashlight = new THREE.SpotLight(0xdbeafe, 16, 16, Math.PI / 5.2, 0.62, 1.35);
    this.catFlashlight.position.set(0.18, 0.95, -6.7);
    this.catFlashlightTarget.position.set(0, -0.22, -5.6);
    this.catFlashlight.target = this.catFlashlightTarget;
    this.group.add(this.catFlashlight, this.catFlashlightTarget);

    const coneGeo = new THREE.ConeGeometry(0.68, 3.4, 14, 1, true);
    coneGeo.translate(0, -1.7, 0);
    coneGeo.rotateX(-Math.PI / 2);
    const coneMat = createVolumetricBeamMaterial({
      color: 0xbae6fd,
      opacity: 0.16,
      waterClip: true,
      waterY: -0.22,
    });
    this.catBeamCone = new THREE.Mesh(coneGeo, coneMat);
    this.group.add(this.catBeamCone);

    // 6. Subtle cool underwater fill right in front of the inverted reflection so it reads clearly
    this.reflectionFill = new THREE.PointLight(0x38bdf8, 4.4, 9.5, 1.6);
    this.reflectionFill.position.set(0.35, -1.55, -5.15);
    this.group.add(this.reflectionFill);

    this.group.visible = false;
    this.reset(false);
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
    if (this.catRig.flashlightLensMat) this.catRig.flashlightLensMat.emissiveIntensity = 3.6;
    this.group.add(this.catRig.root);

    // Scale demon reflection to match the cat's exact height (~0.56x) so it fits inside the pool
    const demonRatio = THREE.MathUtils.clamp(
      this.catRig.height / Math.max(0.5, this.demonReflectionRig.height),
      0.52,
      0.6,
    );
    this.demonReflectionHolder.scale.set(demonRatio, -demonRatio, demonRatio);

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
      this.catReflectionRig.flashlightLensMat.emissiveIntensity = 2.6;
    }
    makeMaterialsDoubleSide(this.catReflectionRig.root, 0.8);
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
    return this.showingDemon;
  }

  public isLookingDownAtWater(): boolean {
    return this.lookDownTimer > 0 || this.lookDownWeight > 0.2;
  }

  public enter(level1: Level1PoolScene, reducedMotion: boolean): void {
    this.group.visible = true;
    level1.reset();
    level1.setCastVisible(false);
    level1.setDemonVisible(false);
    level1.setPoolFloorVisible(true);
    level1.setWaterDarkness(0.18);
    level1.setWaterOpacity(0.5);
    level1.setAllLamps(5.4, 2.2);
    level1.setUnderwaterLightPosition(0, -1.55, -4.8);
    level1.setUnderwaterLight(4.0);
    level1.setEmergencyLight(3.2, 2.6);
    this.reset(reducedMotion);
  }

  public leave(level1: Level1PoolScene, camera: THREE.PerspectiveCamera): void {
    this.group.visible = false;
    camera.clearViewOffset();
    level1.setWaterOpacity(0.82);
    level1.setUnderwaterLightPosition(0, -1.4, -2);
  }

  public reset(reducedMotion: boolean): void {
    this.elapsed = 0;
    this.cycleTime = 0;
    this.showingDemon = true;
    this.lookDownTimer = 0;
    this.lookDownWeight = 0;
    this.flicker1Swapped = false;
    this.flicker2Swapped = false;
    this.flicker1BuzzPlayed = false;
    this.flicker2BuzzPlayed = false;
    this.targetParallaxX = 0;
    this.targetParallaxY = 0;
    this.smoothParallaxX = 0;
    this.smoothParallaxY = 0;

    resetCharacterRigPose(this.catRig);
    resetCharacterRigPose(this.catReflectionRig);
    if (reducedMotion) {
      this.showingDemon = true;
    }
    this.applyReflectionVisibility();
  }

  private applyReflectionVisibility(): void {
    this.demonReflectionHolder.visible = this.showingDemon;
    this.catReflectionHolder.visible = !this.showingDemon;
  }

  /**
   * Computes a flicker multiplier (0..1) inside a 0.65 s window with a guaranteed pitch-dark
   * blackout trough between localT = 0.28 and localT = 0.44 so reflection swaps happen unseen.
   */
  private evaluateFlickerEnvelope(localT: number): number {
    if (localT < 0.08) return 0.22;
    if (localT < 0.14) return 0.92;
    if (localT < 0.21) return 0.12;
    if (localT < 0.27) return 0.68;
    if (localT < 0.45) return 0.0; // Pitch-dark trough: reflection swaps at 0.34 s
    if (localT < 0.51) return 0.78;
    if (localT < 0.57) return 0.18;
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
  ): void {
    this.elapsed += dt;

    // 1. Water & subtle mist (very soft ripples so reflection stays legible)
    level1.updateWater(this.elapsed, reducedMotion ? 0.15 : 0.24);
    level1.updateSpores(dt, this.elapsed, 0.34);
    level1.setWaterOpacity(0.5);

    // 2. Reflection swap & lamp flicker sequence
    let lampFactor = 1.0;
    if (reducedMotion) {
      this.showingDemon = true;
      this.lookDownTimer = 0;
      this.applyReflectionVisibility();
    } else {
      this.cycleTime += dt;
      if (this.cycleTime >= this.cycleTotal) {
        this.cycleTime -= this.cycleTotal;
        this.flicker1Swapped = false;
        this.flicker2Swapped = false;
        this.flicker1BuzzPlayed = false;
        this.flicker2BuzzPlayed = false;
      }

      if (this.cycleTime >= 4.0 && this.cycleTime < 4.65) {
        const localT = this.cycleTime - 4.0;
        lampFactor = this.evaluateFlickerEnvelope(localT);
        if (!this.flicker1BuzzPlayed) {
          this.flicker1BuzzPlayed = true;
          audio.playFlickerBuzz(0.42);
        }
        // Swap from Demon -> Cat strictly during the pitch-dark trough (0.28..0.44 s)
        if (!this.flicker1Swapped && localT >= 0.34) {
          this.flicker1Swapped = true;
          this.showingDemon = false;
          this.applyReflectionVisibility();
        }
      } else if (this.cycleTime >= 11.65 && this.cycleTime < 12.3) {
        const localT = this.cycleTime - 11.65;
        lampFactor = this.evaluateFlickerEnvelope(localT);
        if (!this.flicker2BuzzPlayed) {
          this.flicker2BuzzPlayed = true;
          audio.playFlickerBuzz(0.5);
        }
        // Swap from Cat -> Demon strictly during the pitch-dark trough (0.28..0.44 s)
        if (!this.flicker2Swapped && localT >= 0.34) {
          this.flicker2Swapped = true;
          this.showingDemon = true;
          this.lookDownTimer = 3.1;
          this.applyReflectionVisibility();
        }
      }
    }

    // Silence night crickets while the demon reflection is visible in the water
    audio.setTitleDemonVisible(this.showingDemon);

    // Apply flicker intensity to pool lamps, underwater reflection glow & cold rim
    level1.setAllLamps(5.4 * lampFactor, 0.05 + 2.15 * lampFactor);
    level1.setUnderwaterLight(4.0 * lampFactor);
    this.coldBackRim.intensity = 24 * (0.25 + 0.75 * lampFactor);
    this.reflectionFill.intensity = 4.4 * lampFactor;

    // Distant red shack emergency light pulses calmly
    const redPulse = reducedMotion ? 3.1 : 2.9 + Math.sin(this.elapsed * 2.4) * 0.65;
    level1.setEmergencyLight(redPulse, 2.6);

    // Demon reflection eyes stay off during the exact blackout instant so the swap is never seen
    const eyeGlow = this.showingDemon ? 5.0 * lampFactor : 0;
    this.demonReflectionRig.eyeCoreMat.emissiveIntensity = eyeGlow;
    if (this.demonReflectionRig.secondaryGlowMat) {
      this.demonReflectionRig.secondaryGlowMat.emissiveIntensity = eyeGlow * 0.85;
    }

    // 3. Animate diving-board cat (breathing, slow tail, attentive head + look down at demon)
    if (this.lookDownTimer > 0) {
      this.lookDownTimer = Math.max(0, this.lookDownTimer - dt);
    }
    const targetLookDown = this.lookDownTimer > 0 ? 1 : 0;
    const lookSmooth = reducedMotion ? 1 : Math.min(1, dt * 4.5);
    this.lookDownWeight += (targetLookDown - this.lookDownWeight) * lookSmooth;

    const motion = reducedMotion ? 0.15 : 1.0;
    const t = this.elapsed;
    const rest = this.catRig.rest;

    const breathY = Math.sin(t * 1.9) * 0.015 * motion;
    const tailY = Math.sin(t * 1.35) * 0.24 * motion;
    const tailX = 0.08 + Math.sin(t * 0.9) * 0.04 * motion + this.lookDownWeight * 0.22;
    const idleHeadYaw = (Math.sin(t * 0.68) * 0.18 + Math.sin(t * 1.45) * 0.06) * motion;
    const headYaw = idleHeadYaw * (1 - this.lookDownWeight * 0.85);
    const headPitch = -0.04 * (1 - this.lookDownWeight) + 0.54 * this.lookDownWeight;
    const bodyPitch = 0.04 + 0.12 * this.lookDownWeight;
    const rightArmPitch = -0.82 - 0.14 * this.lookDownWeight;

    this.catRig.body.position.y = rest.body.position.y + breathY;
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
    this.catReflectionRig.body.position.y = rRest.body.position.y + breathY;
    this.catReflectionRig.body.rotation.copy(this.catRig.body.rotation);
    this.catReflectionRig.head.rotation.copy(this.catRig.head.rotation);
    this.catReflectionRig.leftArm.rotation.copy(this.catRig.leftArm.rotation);
    this.catReflectionRig.rightArm.rotation.copy(this.catRig.rightArm.rotation);
    this.catReflectionRig.leftLeg.rotation.copy(this.catRig.leftLeg.rotation);
    this.catReflectionRig.rightLeg.rotation.copy(this.catRig.rightLeg.rotation);
    this.catReflectionRig.tail.rotation.copy(this.catRig.tail.rotation);

    // Subtle breathing on demon reflection
    const dRest = this.demonReflectionRig.rest;
    this.demonReflectionRig.torso.position.y = dRest.torso.position.y + Math.sin(t * 1.4) * 0.02 * motion;
    this.demonReflectionRig.jaw.rotation.x = dRest.jaw.rotation.x + (0.08 + Math.sin(t * 1.1) * 0.04) * motion;
    this.demonReflectionRig.tail.rotation.y = dRest.tail.rotation.y + Math.sin(t * 1.1) * 0.16 * motion;

    // 4. Aim cat's handheld flashlight from flashlightTip down onto the pool water
    this.catRig.root.updateMatrixWorld(true);
    if (this.catRig.flashlightTip) {
      this.catRig.flashlightTip.getWorldPosition(this._tipWorld);
    } else {
      this._tipWorld.set(0.18, 0.95, -6.75);
    }
    this._beamGoal.set(0, -0.22, -5.55);
    this.catFlashlight.position.copy(this._tipWorld);
    this.catFlashlightTarget.position.copy(this._beamGoal);
    this.catFlashlight.intensity = 15 * (0.3 + 0.7 * lampFactor);
    this.catBeamCone.position.copy(this._tipWorld);
    this.catBeamCone.lookAt(this._beamGoal);
    setBeamMaterialOpacity(this.catBeamCone.material, 0.15 * (0.3 + 0.7 * lampFactor));

    // 5. Low camera skimming the water with gentle sway, subtle mouse parallax & responsive setViewOffset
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

    const swayX = reducedMotion ? 0 : Math.sin(t * 0.42) * 0.055;
    const swayY = reducedMotion ? 0 : Math.cos(t * 0.56) * 0.032;
    const parallaxX = this.smoothParallaxX * 0.16;
    const parallaxY = -this.smoothParallaxY * 0.08;

    const baseX = isPortrait ? 1.15 : 1.4;
    const baseY = isPortrait ? 0.82 : 0.75;
    const baseZ = isPortrait ? 0.45 : -1.2;
    const desiredFov = isPortrait ? 58 : 52;

    this.currentCameraPos.set(baseX + swayX + parallaxX, baseY + swayY + parallaxY, baseZ);
    this.currentCameraLook.set(0, -0.24, -7.0);
    this.currentFov = desiredFov;

    if (Math.abs(camera.fov - desiredFov) > 0.01) {
      camera.fov = desiredFov;
    }

    // Widescreen: shift viewport left so cat + reflection sit in the right third.
    // Portrait: shift viewport down so cat + reflection sit centered in the upper half.
    this.currentViewOffsetXRatio = isPortrait ? 0 : -0.19;
    this.currentViewOffsetYRatio = isPortrait ? 0.175 : 0;

    camera.setViewOffset(
      Math.max(1, viewportWidth),
      Math.max(1, viewportHeight),
      viewportWidth * this.currentViewOffsetXRatio,
      viewportHeight * this.currentViewOffsetYRatio,
      Math.max(1, viewportWidth),
      Math.max(1, viewportHeight),
    );

    camera.position.copy(this.currentCameraPos);
    camera.lookAt(this.currentCameraLook);
  }

  public getCameraSnapshot(): TitleCameraTransform {
    return {
      position: this.currentCameraPos.clone(),
      lookAt: this.currentCameraLook.clone(),
      fov: this.currentFov,
      viewOffsetXRatio: this.currentViewOffsetXRatio,
      viewOffsetYRatio: this.currentViewOffsetYRatio,
    };
  }
}
