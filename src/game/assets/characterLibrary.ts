import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MODEL_SCALES, PHANTOM_BALANCE } from '../balance';
import { CatModelId } from '../characters';
import { EnemyArchetype, Postura } from '../types';
import { createBatGeometryGroup, createContactShadow } from './models';
import { mezclarPosturas, PoseGato } from './catPostures';
import type { ModelName } from './models3d/modelData';

export interface NodeRestPose {
  position: THREE.Vector3;
  rotation: THREE.Euler;
}

export interface CharacterRig {
  root: THREE.Group;
  modelClone: THREE.Group;
  modelRoot: THREE.Object3D;
  body: THREE.Object3D;
  head: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  tail: THREE.Object3D;
  leftEar?: THREE.Object3D;
  rightEar?: THREE.Object3D;
  legsUnderBody: boolean;
  armsUnderBody: boolean;
  rest: {
    body: NodeRestPose;
    head: NodeRestPose;
    leftArm: NodeRestPose;
    rightArm: NodeRestPose;
    leftLeg: NodeRestPose;
    rightLeg: NodeRestPose;
    tail: NodeRestPose;
    leftEar?: NodeRestPose;
    rightEar?: NodeRestPose;
  };
  flashlightPivot?: THREE.Object3D;
  flashlightTip?: THREE.Object3D;
  flashlightLensMat?: THREE.MeshStandardMaterial;
  eyeMat?: THREE.MeshStandardMaterial;
  bodyMat?: THREE.MeshStandardMaterial;
  batMesh?: THREE.Group;
  contactShadow: THREE.Mesh;
  height: number;
}

export interface FirstPersonHandRig {
  root: THREE.Group;
  pawPivot: THREE.Group;
  batPivot: THREE.Group;
  flashlightPivot?: THREE.Object3D;
  flashlightTip?: THREE.Object3D;
  flashlightLensMat?: THREE.MeshStandardMaterial;
}

export interface EnemyRig {
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  tail: THREE.Object3D;
  jaw: THREE.Object3D;
  rest: {
    torso: NodeRestPose;
    head: NodeRestPose;
    leftArm: NodeRestPose;
    rightArm: NodeRestPose;
    leftLeg: NodeRestPose;
    rightLeg: NodeRestPose;
    tail: NodeRestPose;
    jaw: NodeRestPose;
  };
  eyeCoreMat: THREE.MeshStandardMaterial;
  secondaryGlowMat?: THREE.MeshStandardMaterial;
  bodyMat: THREE.MeshStandardMaterial;
  allMaterials: THREE.MeshStandardMaterial[];
  contactShadow: THREE.Mesh;
  height: number;
}

export interface LoadProgressInfo {
  loaded: number;
  total: number;
  currentModel: string;
}

function captureRestPose(node: THREE.Object3D): NodeRestPose {
  return {
    position: node.position.clone(),
    rotation: node.rotation.clone(),
  };
}

function findNodeOrFallback(root: THREE.Object3D, name: string): THREE.Object3D {
  return root.getObjectByName(name) ?? new THREE.Group();
}

function isDescendantOf(child: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = child.parent;
  while (cur) {
    if (cur === ancestor) return true;
    cur = cur.parent;
  }
  return false;
}

function cloneSceneWithUniqueMaterials(template: THREE.Group): {
  clone: THREE.Group;
  byName: Map<string, THREE.MeshStandardMaterial>;
  allMaterials: THREE.MeshStandardMaterial[];
} {
  const clone = template.clone(true);
  const materialMap = new Map<THREE.Material, THREE.Material>();
  const byName = new Map<string, THREE.MeshStandardMaterial>();
  const allMaterials: THREE.MeshStandardMaterial[] = [];

  const cloneOne = (orig: THREE.Material): THREE.Material => {
    const existing = materialMap.get(orig);
    if (existing) return existing;
    const copied = orig.clone();
    if (copied instanceof THREE.MeshStandardMaterial) {
      if (copied.name === 'pelaje') {
        // Keep base color white so vertex colors render at true brightness,
        // enforce matte fur response, and soft-cap outgoing HDR luminance below
        // the selective bloom threshold so fur never blooms on any screen.
        copied.color.setHex(0xffffff);
        copied.roughness = Math.max(copied.roughness, 0.86);
        copied.metalness = Math.min(copied.metalness, 0.04);
        copied.emissiveIntensity = 0;
        copied.customProgramCacheKey = () => 'pelaje-hdr-softcap-v2';
        copied.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <tonemapping_fragment>',
            /* glsl */ `
            {
              float furLuma = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
              if (furLuma > 0.78) {
                float cappedLuma = 0.78 + 0.24 * (1.0 - exp(-(furLuma - 0.78) / 0.45));
                gl_FragColor.rgb *= cappedLuma / max(furLuma, 0.0001);
              }
            }
            #include <tonemapping_fragment>
            `,
          );
        };
      }
      if (copied.name && !byName.has(copied.name)) {
        byName.set(copied.name, copied);
      }
      allMaterials.push(copied);
    }
    materialMap.set(orig, copied);
    return copied;
  };

  clone.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      child.userData.sharedGeometry = true;
      if (Array.isArray(child.material)) {
        child.material = child.material.map(cloneOne);
      } else if (child.material) {
        child.material = cloneOne(child.material);
      }
    }
  });

  return { clone, byName, allMaterials };
}

function computeLocalHandOffset(armNode: THREE.Object3D): THREE.Vector3 {
  armNode.updateMatrixWorld(true);
  const invArm = new THREE.Matrix4().copy(armNode.matrixWorld).invert();
  const localBox = new THREE.Box3();
  const tempPos = new THREE.Vector3();
  let foundMesh = false;

  armNode.traverse((child) => {
    if (child instanceof THREE.Mesh && child.geometry) {
      const geo = child.geometry as THREE.BufferGeometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      if (!geo.boundingBox) return;
      const toArm = new THREE.Matrix4().multiplyMatrices(invArm, child.matrixWorld);
      const min = geo.boundingBox.min;
      const max = geo.boundingBox.max;
      for (let ix = 0; ix < 2; ix++) {
        for (let iy = 0; iy < 2; iy++) {
          for (let iz = 0; iz < 2; iz++) {
            tempPos.set(ix ? max.x : min.x, iy ? max.y : min.y, iz ? max.z : min.z);
            tempPos.applyMatrix4(toArm);
            localBox.expandByPoint(tempPos);
            foundMesh = true;
          }
        }
      }
    }
  });

  if (!foundMesh || localBox.isEmpty()) {
    return new THREE.Vector3(0, -0.32, 0.05);
  }
  const center = localBox.getCenter(new THREE.Vector3());
  return new THREE.Vector3(center.x, localBox.min.y + 0.04, center.z + 0.03);
}

export class CharacterLibrary {
  private readonly templates = new Map<ModelName, THREE.Group>();

  constructor(templates: Map<ModelName, THREE.Group>) {
    this.templates = templates;
  }

  private getTemplate(name: ModelName): THREE.Group {
    const tmpl = this.templates.get(name);
    if (!tmpl) {
      throw new Error(`Modelo 3D no cargado: ${name}`);
    }
    return tmpl;
  }

  public createCatRig(
    catId: CatModelId,
    contactShadowTex: THREE.Texture,
    options: { withBat?: boolean; showFlashlight?: boolean; castShadow?: boolean } = {},
  ): CharacterRig {
    const template = this.getTemplate(catId);
    const { clone, byName } = cloneSceneWithUniqueMaterials(template);

    if (options.castShadow === false) {
      clone.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = false;
        }
      });
    }

    const root = new THREE.Group();
    const scale = MODEL_SCALES.cat;
    clone.scale.setScalar(scale);
    const contactShadow = createContactShadow(contactShadowTex, 0.56);
    root.add(contactShadow);
    root.add(clone);

    const modelRoot = clone.getObjectByName('root') ?? clone;
    const body = findNodeOrFallback(clone, 'body');
    const head = findNodeOrFallback(clone, 'head');
    const leftArm = findNodeOrFallback(clone, 'leftArm');
    const rightArm = findNodeOrFallback(clone, 'rightArm');
    const leftLeg = findNodeOrFallback(clone, 'leftLeg');
    const rightLeg = findNodeOrFallback(clone, 'rightLeg');
    const tail = findNodeOrFallback(clone, 'tail');
    const leftEar = clone.getObjectByName('leftEar') ?? undefined;
    const rightEar = clone.getObjectByName('rightEar') ?? undefined;
    const legsUnderBody = isDescendantOf(leftLeg, body);
    const armsUnderBody = isDescendantOf(rightArm, body);

    const flashlightPivot = rightArm.getObjectByName('flashlight') ?? clone.getObjectByName('flashlight');
    const flashlightTip =
      flashlightPivot?.getObjectByName('flashlightTip') ?? clone.getObjectByName('flashlightTip');

    if (flashlightPivot && options.showFlashlight === false) {
      flashlightPivot.visible = false;
    }

    const flashlightLensMat = byName.get('luz_lente');
    const eyeMat = byName.get('luz_ojos');
    const bodyMat = byName.get('pelaje');

    // Keep cat eyes softly luminous without triggering a large green/yellow bloom halo
    if (eyeMat) {
      eyeMat.emissiveIntensity = 0.65;
    }

    // Measure height before attaching optional bat
    root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(clone);
    const height = Math.max(0.85, bounds.max.y - bounds.min.y);

    let batMesh: THREE.Group | undefined;
    if (options.withBat) {
      const handPos = computeLocalHandOffset(leftArm);
      batMesh = createBatGeometryGroup();
      // Proportional bat scale inside 1.3x cat leftArm
      batMesh.scale.setScalar(0.58);
      batMesh.position.copy(handPos);
      batMesh.rotation.set(Math.PI * 0.42, 0, 0.12);
      batMesh.visible = false;
      leftArm.add(batMesh);
    }

    return {
      root,
      modelClone: clone,
      modelRoot,
      body,
      head,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      tail,
      leftEar,
      rightEar,
      legsUnderBody,
      armsUnderBody,
      rest: {
        body: captureRestPose(body),
        head: captureRestPose(head),
        leftArm: captureRestPose(leftArm),
        rightArm: captureRestPose(rightArm),
        leftLeg: captureRestPose(leftLeg),
        rightLeg: captureRestPose(rightLeg),
        tail: captureRestPose(tail),
        leftEar: leftEar ? captureRestPose(leftEar) : undefined,
        rightEar: rightEar ? captureRestPose(rightEar) : undefined,
      },
      flashlightPivot: flashlightPivot ?? undefined,
      flashlightTip: flashlightTip ?? undefined,
      flashlightLensMat,
      eyeMat,
      bodyMat,
      batMesh,
      contactShadow,
      height,
    };
  }

  /**
   * Builds a first-person bottom-right viewmodel using the selected cat's actual 3D paw + flashlight
   * (preserving its exact vertex fur colors) plus an optional improvised bat for melee swings.
   */
  public createFirstPersonHandRig(catId: CatModelId): FirstPersonHandRig {
    const template = this.getTemplate(catId);
    const { clone, byName } = cloneSceneWithUniqueMaterials(template);

    const root = new THREE.Group();
    const pawPivot = new THREE.Group();
    const batPivot = new THREE.Group();

    const rightArm = clone.getObjectByName('rightArm');
    const flashlightPivot = rightArm?.getObjectByName('flashlight') ?? clone.getObjectByName('flashlight') ?? undefined;
    const flashlightTip =
      flashlightPivot?.getObjectByName('flashlightTip') ?? clone.getObjectByName('flashlightTip') ?? undefined;
    const flashlightLensMat = byName.get('luz_lente');

    if (rightArm) {
      rightArm.parent?.remove(rightArm);
      rightArm.position.set(0, 0, 0);
      rightArm.rotation.set(-1.52, 0, 0);
      rightArm.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = false;
          child.receiveShadow = false;
          child.frustumCulled = false;
        }
      });

      const holder = new THREE.Group();
      holder.rotation.set(0, Math.PI, 0);
      holder.scale.setScalar(0.85);
      holder.add(rightArm);
      pawPivot.add(holder);

      // Align the paw + flashlight cleanly to the bottom-right corner regardless of GLB shoulder pivot
      pawPivot.updateMatrixWorld(true);
      const tipPos = new THREE.Vector3();
      if (flashlightTip) {
        flashlightTip.getWorldPosition(tipPos);
      } else {
        const box = new THREE.Box3().setFromObject(holder);
        box.getCenter(tipPos);
      }
      holder.position.sub(tipPos);
      holder.position.add(new THREE.Vector3(0, 0, -0.04));
    }

    // Place the paw+flashlight at bottom-right aimed slightly inward toward screen center
    pawPivot.position.set(0.24, -0.21, -0.44);
    pawPivot.rotation.set(0.06, 0.14, -0.05);

    // Improvised bat viewmodel for bottom-right swings / carry when flashlight is off
    const batMesh = createBatGeometryGroup();
    batMesh.scale.setScalar(0.56);
    batMesh.rotation.set(-0.28, -0.2, 0.24);
    batMesh.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = false;
        child.receiveShadow = false;
        child.frustumCulled = false;
      }
    });
    batPivot.add(batMesh);
    batPivot.position.set(0.27, -0.34, -0.46);
    batPivot.visible = false;

    root.add(pawPivot, batPivot);
    root.visible = false;

    return {
      root,
      pawPivot,
      batPivot,
      flashlightPivot,
      flashlightTip,
      flashlightLensMat,
    };
  }

  public createEnemyRig(
    archetype: EnemyArchetype,
    contactShadowTex: THREE.Texture,
  ): EnemyRig {
    let modelName: ModelName;
    let scale: number;
    switch (archetype) {
      case 'fast_weak':
        modelName = 'lobo';
        scale = MODEL_SCALES.wolf;
        break;
      case 'phantom':
        modelName = 'fantasma';
        scale = MODEL_SCALES.phantom;
        break;
      case 'boss_portal':
        modelName = 'demonio';
        scale = MODEL_SCALES.bossDemon;
        break;
      case 'slow_heavy':
      default:
        modelName = 'demonio';
        scale = MODEL_SCALES.demon;
        break;
    }

    const template = this.getTemplate(modelName);
    const { clone, byName, allMaterials } = cloneSceneWithUniqueMaterials(template);

    const root = new THREE.Group();
    clone.scale.setScalar(scale);

    const shadowRadius =
      archetype === 'boss_portal' ? 1.15 : archetype === 'phantom' ? 0.65 : 0.82;
    const contactShadow = createContactShadow(contactShadowTex, shadowRadius);
    root.add(contactShadow);
    root.add(clone);

    const modelRoot = clone.getObjectByName('root') ?? clone;
    const torso = findNodeOrFallback(clone, 'body');
    const head = findNodeOrFallback(clone, 'head');
    const leftArm = findNodeOrFallback(clone, 'leftArm');
    const rightArm = findNodeOrFallback(clone, 'rightArm');
    const leftLeg = findNodeOrFallback(clone, 'leftLeg');
    const rightLeg = findNodeOrFallback(clone, 'rightLeg');
    const tail = findNodeOrFallback(clone, 'tail');
    const jaw = findNodeOrFallback(clone, 'jaw');

    const bodyMat =
      byName.get('pelaje') ??
      allMaterials[0] ??
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });

    // For demon, eyeCoreMat is luz_marca (and secondary glow is luz_ojos if present)
    const isDemon = modelName === 'demonio';
    const eyeCoreMat =
      (isDemon ? byName.get('luz_marca') : byName.get('luz_ojos')) ??
      byName.get('luz_ojos') ??
      byName.get('luz_marca') ??
      new THREE.MeshStandardMaterial({
        color: 0xff2233,
        emissive: 0xdc2626,
        emissiveIntensity: 2.5,
      });

    const secondaryGlowMat = isDemon ? byName.get('luz_ojos') : undefined;

    if (archetype === 'phantom') {
      for (const mat of allMaterials) {
        mat.transparent = true;
        mat.opacity = PHANTOM_BALANCE.darkOpacity;
        mat.depthWrite = false;
      }
      (contactShadow.material as THREE.MeshBasicMaterial).opacity = PHANTOM_BALANCE.darkOpacity * 0.45;
    }

    root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(clone);
    const height = Math.max(1.0, bounds.max.y - bounds.min.y);

    return {
      root,
      modelRoot,
      torso,
      head,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      tail,
      jaw,
      rest: {
        torso: captureRestPose(torso),
        head: captureRestPose(head),
        leftArm: captureRestPose(leftArm),
        rightArm: captureRestPose(rightArm),
        leftLeg: captureRestPose(leftLeg),
        rightLeg: captureRestPose(rightLeg),
        tail: captureRestPose(tail),
        jaw: captureRestPose(jaw),
      },
      eyeCoreMat,
      secondaryGlowMat,
      bodyMat,
      allMaterials,
      contactShadow,
      height,
    };
  }

  public dispose(): void {
    this.templates.forEach((scene) => {
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material?.dispose();
          }
        }
      });
    });
    this.templates.clear();
  }
}

export function setCharacterRigCastShadow(rig: CharacterRig, castShadow: boolean): void {
  rig.modelRoot.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = castShadow;
    }
  });
}

function isMaterialTransparentOrEmissive(mat: THREE.Material): boolean {
  if (mat.transparent) return true;
  if (mat.name === 'luz_ojos' || mat.name === 'luz_lente') return true;
  if (mat instanceof THREE.MeshStandardMaterial) {
    if (mat.emissiveIntensity > 0.05 && mat.emissive.getHex() !== 0x000000) {
      return true;
    }
  }
  return false;
}

/**
 * Hides the cat body in first-person camera while keeping all meshes on layer 0 so Three.js
 * shadow maps continue rendering the cat's cast shadow reliably.
 * - Opaque body meshes stay visible with colorWrite = false & depthWrite = false (still cast shadows).
 * - Transparent or emissive meshes (eyes, flashlight lens) and held 3P props are hidden completely.
 * - Original flags are restored when hidden === false.
 */
export function setCharacterRigFirstPersonHidden(rig: CharacterRig, hidden: boolean): void {
  const prevState = Boolean(rig.root.userData.__fpHidden);
  if (prevState === hidden) return;
  rig.root.userData.__fpHidden = hidden;

  const isHeldProp = (obj: THREE.Object3D): boolean => {
    if (rig.flashlightPivot && (obj === rig.flashlightPivot || isDescendantOf(obj, rig.flashlightPivot))) {
      return true;
    }
    if (rig.batMesh && (obj === rig.batMesh || isDescendantOf(obj, rig.batMesh))) {
      return true;
    }
    return false;
  };

  rig.modelClone.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    // Always keep cat meshes on layer 0 so WebGLShadowMap never drops them
    child.layers.set(0);

    const mats = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
    const hideCompletely = isHeldProp(child) || mats.some(isMaterialTransparentOrEmissive);

    if (hidden) {
      if (hideCompletely) {
        if (child.userData.__fpOrigVisible === undefined) {
          child.userData.__fpOrigVisible = child.visible;
        }
        child.visible = false;
      } else {
        for (const mat of mats) {
          if (mat.userData.__fpOrigColorWrite === undefined) {
            mat.userData.__fpOrigColorWrite = mat.colorWrite;
          }
          if (mat.userData.__fpOrigDepthWrite === undefined) {
            mat.userData.__fpOrigDepthWrite = mat.depthWrite;
          }
          mat.colorWrite = false;
          mat.depthWrite = false;
        }
      }
    } else {
      if (child.userData.__fpOrigVisible !== undefined) {
        child.visible = Boolean(child.userData.__fpOrigVisible);
        delete child.userData.__fpOrigVisible;
      }
      for (const mat of mats) {
        if (mat.userData.__fpOrigColorWrite !== undefined) {
          mat.colorWrite = Boolean(mat.userData.__fpOrigColorWrite);
          delete mat.userData.__fpOrigColorWrite;
        }
        if (mat.userData.__fpOrigDepthWrite !== undefined) {
          mat.depthWrite = Boolean(mat.userData.__fpOrigDepthWrite);
          delete mat.userData.__fpOrigDepthWrite;
        }
      }
    }
  });
}

const _rigBox = new THREE.Box3();

/**
 * Measures the current world-space bounding height of the cat rig using THREE.Box3.
 */
export function measureRigWorldHeight(rig: CharacterRig): number {
  rig.root.updateMatrixWorld(true);
  _rigBox.setFromObject(rig.modelClone);
  if (_rigBox.isEmpty()) return rig.height;
  return Math.max(0, _rigBox.max.y - _rigBox.min.y);
}

/**
 * Releases cloned materials and non-shared geometries (contact shadow, bat) of a CharacterRig
 * without touching shared GLB template geometries (userData.sharedGeometry === true).
 */
export function disposeCharacterRig(rig: CharacterRig): void {
  const disposedMaterials = new Set<THREE.Material>();
  const disposedGeometries = new Set<THREE.BufferGeometry>();

  rig.root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry && !obj.userData?.sharedGeometry && !disposedGeometries.has(obj.geometry)) {
        disposedGeometries.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const m of mats) {
        if (!disposedMaterials.has(m)) {
          disposedMaterials.add(m);
          m.dispose();
        }
      }
    }
  });
}

export function disposeFirstPersonHandRig(fpRig: FirstPersonHandRig): void {
  const disposedMaterials = new Set<THREE.Material>();
  const disposedGeometries = new Set<THREE.BufferGeometry>();

  fpRig.root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry && !obj.userData?.sharedGeometry && !disposedGeometries.has(obj.geometry)) {
        disposedGeometries.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const m of mats) {
        if (!disposedMaterials.has(m)) {
          disposedMaterials.add(m);
          m.dispose();
        }
      }
    }
  });
}

/**
 * Smoothly fades a CharacterRig when near the camera (< 1.3 m) without allocating or leaking state.
 * Preserves original material transparency/opacity/depthWrite flags and supports an optional baseOpacity
 * multiplier (e.g. 0.4 for disconnected multiplayer ghost cats).
 */
export function setCharacterRigCameraFade(
  rig: CharacterRig,
  cameraOpacity: number,
  baseOpacity = 1.0,
): void {
  const effOpacity = THREE.MathUtils.clamp(cameraOpacity * baseOpacity, 0, 1);
  const prev = typeof rig.root.userData.__camFadeOpacity === 'number'
    ? (rig.root.userData.__camFadeOpacity as number)
    : 1;
  if (Math.abs(effOpacity - prev) < 0.006) return;
  rig.root.userData.__camFadeOpacity = effOpacity;

  const isFullyHidden = effOpacity <= 0.02;
  const isFaded = effOpacity < 0.99;
  rig.modelClone.visible = !isFullyHidden;
  rig.contactShadow.visible = !isFullyHidden;
  if (isFullyHidden) return;

  rig.modelClone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (!mat) continue;
      if (mat.userData.__origTransparent === undefined) {
        mat.userData.__origTransparent = mat.transparent;
        mat.userData.__origOpacity = mat.opacity;
        mat.userData.__origDepthWrite = mat.depthWrite;
      }
      const origTrans = Boolean(mat.userData.__origTransparent);
      const origOp = typeof mat.userData.__origOpacity === 'number' ? (mat.userData.__origOpacity as number) : 1;
      const origDepth = Boolean(mat.userData.__origDepthWrite);
      const nextTrans = isFaded || origTrans;
      const nextDepth = isFaded ? false : origDepth;
      if (mat.transparent !== nextTrans) {
        mat.transparent = nextTrans;
        mat.needsUpdate = true;
      }
      mat.opacity = isFaded ? origOp * effOpacity : origOp;
      if (!rig.root.userData.__fpHidden) {
        mat.depthWrite = nextDepth;
      }
    }
  });
}

export function resetCharacterRigPose(rig: CharacterRig): void {
  rig.modelClone.scale.setScalar(MODEL_SCALES.cat);
  rig.modelClone.position.set(0, 0, 0);
  rig.body.position.copy(rig.rest.body.position);
  rig.body.rotation.copy(rig.rest.body.rotation);
  rig.head.position.copy(rig.rest.head.position);
  rig.head.rotation.copy(rig.rest.head.rotation);
  rig.leftArm.position.copy(rig.rest.leftArm.position);
  rig.leftArm.rotation.copy(rig.rest.leftArm.rotation);
  rig.rightArm.position.copy(rig.rest.rightArm.position);
  rig.rightArm.rotation.copy(rig.rest.rightArm.rotation);
  rig.leftLeg.position.copy(rig.rest.leftLeg.position);
  rig.leftLeg.rotation.copy(rig.rest.leftLeg.rotation);
  rig.leftLeg.scale.setScalar(1);
  rig.rightLeg.position.copy(rig.rest.rightLeg.position);
  rig.rightLeg.rotation.copy(rig.rest.rightLeg.rotation);
  rig.rightLeg.scale.setScalar(1);
  rig.tail.position.copy(rig.rest.tail.position);
  rig.tail.rotation.copy(rig.rest.tail.rotation);
  if (rig.leftEar && rig.rest.leftEar) {
    rig.leftEar.rotation.copy(rig.rest.leftEar.rotation);
  }
  if (rig.rightEar && rig.rest.rightEar) {
    rig.rightEar.rotation.copy(rig.rest.rightEar.rotation);
  }
}

export interface CatAnimParams {
  dt: number;
  elapsed: number;
  animPhase: number;
  moveMag: number;
  isSprinting: boolean;
  postura: Postura;
  crouchWeight?: number; // 0..1 smooth blend into agachado
  proneWeight?: number; // 0..1 smooth blend into acostado
  aplastado?: number; // 0..1 vertical squeeze ONLY while prone under ceilings < 0.66 m (down to 0.33 m)
  dangerLevel: number;
  holdingFlashlight: boolean;
  flashlightFocused: boolean;
  flashlightOn?: boolean;
  aimTwistYaw?: number; // Radians (-70 deg .. +70 deg) from root forward to aim direction
  aimPitch?: number; // Camera pitch offset (positive = looking down)
  walkBackward?: boolean;
  lookTargetWorld?: THREE.Vector3 | null;
  skipLeftArm?: boolean;
}

const _catLocalTarget = new THREE.Vector3();

// Reusable standing pose struct (zero per-frame allocations)
const _dePiePose: PoseGato = {
  body: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
  head: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
  tail: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
  leftArm: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
  rightArm: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
  leftLeg: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
  rightLeg: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
};

function smoothNodeTransform(
  node: THREE.Object3D,
  target: { x: number; y: number; z: number; rx: number; ry: number; rz: number },
  alpha: number,
): void {
  node.position.x += (target.x - node.position.x) * alpha;
  node.position.y += (target.y - node.position.y) * alpha;
  node.position.z += (target.z - node.position.z) * alpha;
  node.rotation.order = 'XYZ';
  node.rotation.x += (target.rx - node.rotation.x) * alpha;
  node.rotation.y += (target.ry - node.rotation.y) * alpha;
  node.rotation.z += (target.rz - node.rotation.z) * alpha;
}

/**
 * Shared feline procedural animation using mezclarPosturas() from catPostures.ts:
 * - Computes pure standing pose ("dePie") without crouch/prone terms
 * - Blends smoothly into four-legged agachado (<= 0.80 m) and belly-crawl acostado (<= 0.66 m)
 * - Smoothly damps BOTH position and rotation on all 7 bones (no body/leg posture scaling, no Box3 loop)
 * - Applies vertical 'aplastado' squeeze ONLY while prone under low ceilings (< 0.66 m -> 0.33 m)
 * - Hides flashlight when off & crouched/prone (cW + pW > 0.4) so all four paws walk cleanly
 */
export function animateCatRig(rig: CharacterRig, params: CatAnimParams): void {
  const {
    dt,
    elapsed,
    animPhase,
    moveMag,
    isSprinting,
    postura,
    crouchWeight,
    proneWeight,
    aplastado = 0,
    dangerLevel,
    holdingFlashlight,
    flashlightFocused,
    flashlightOn = false,
    aimTwistYaw = 0,
    aimPitch = 0,
    walkBackward = false,
    lookTargetWorld,
    skipLeftArm,
  } = params;

  const cW = THREE.MathUtils.clamp(crouchWeight ?? (postura === 'agachado' ? 1 : 0), 0, 1);
  const pW = THREE.MathUtils.clamp(proneWeight ?? (postura === 'acostado' ? 1 : 0), 0, 1);
  const squish = THREE.MathUtils.clamp(aplastado, 0, 1);
  const lowWeight = cW + pW;

  const isMoving = moveMag > 0.04;
  const sentido: 1 | -1 = walkBackward ? -1 : 1;
  const clampedMove = THREE.MathUtils.clamp(moveMag, 0, 1);
  const linternaActiva = holdingFlashlight && flashlightOn;

  // Upper-body twist toward flashlight aim (up to 70 deg)
  const maxTwist = THREE.MathUtils.degToRad(70);
  const clampedTwist = linternaActiva
    ? THREE.MathUtils.clamp(aimTwistYaw, -maxTwist, maxTwist)
    : 0;

  // --- 1. Pure standing pose (dePie), with ZERO crouchWeight or proneWeight terms ---
  // La pata mide 0,27: con este angulo y la fase por metro del motor, el pie apoyado no resbala
  const LARGO_PATA = 0.27;
  const strideAmp = isSprinting ? 0.95 : 0.74;
  const stride = isMoving ? strideAmp * clampedMove * sentido : 0.02;

  const paso = Math.sin(animPhase);
  // Con las patas abiertas el cuerpo baja; con las patas juntas sube. Al reves parece que flota
  const standBounce = isMoving
    ? -LARGO_PATA * (1 - Math.cos(paso * stride)) + (isSprinting ? 0.02 * (1 - Math.abs(paso)) : 0)
    : Math.sin(elapsed * 2.1) * 0.008;
  const alza = isMoving ? (isSprinting ? 0.11 : 0.075) * clampedMove : 0;
  const alzaIzq = alza * Math.max(0, -Math.cos(animPhase));
  const alzaDer = alza * Math.max(0, Math.cos(animPhase));

  const standPitch = isSprinting ? 0.14 : isMoving ? 0.05 : 0;
  const bodyTwistShare = 0.58;

  // Body
  _dePiePose.body.x = rig.rest.body.position.x;
  _dePiePose.body.y = rig.rest.body.position.y + standBounce;
  _dePiePose.body.z = rig.rest.body.position.z;
  _dePiePose.body.rx = rig.rest.body.rotation.x + standPitch;
  _dePiePose.body.ry = rig.rest.body.rotation.y + clampedTwist * bodyTwistShare + (isMoving ? paso * 0.07 * clampedMove : 0);
  _dePiePose.body.rz = rig.rest.body.rotation.z + (isMoving ? Math.cos(animPhase) * 0.05 * clampedMove : 0);

  // Legs (standing stride, scale stays 1)
  _dePiePose.leftLeg.x = rig.rest.leftLeg.position.x;
  _dePiePose.leftLeg.y = rig.rest.leftLeg.position.y + (rig.legsUnderBody || !isMoving ? 0 : standBounce) + alzaIzq;
  _dePiePose.leftLeg.z = rig.rest.leftLeg.position.z;
  _dePiePose.leftLeg.rx = rig.rest.leftLeg.rotation.x + Math.sin(animPhase) * stride;
  _dePiePose.leftLeg.ry = rig.rest.leftLeg.rotation.y;
  _dePiePose.leftLeg.rz = rig.rest.leftLeg.rotation.z;

  _dePiePose.rightLeg.x = rig.rest.rightLeg.position.x;
  _dePiePose.rightLeg.y = rig.rest.rightLeg.position.y + (rig.legsUnderBody || !isMoving ? 0 : standBounce) + alzaDer;
  _dePiePose.rightLeg.z = rig.rest.rightLeg.position.z;
  _dePiePose.rightLeg.rx = rig.rest.rightLeg.rotation.x - Math.sin(animPhase) * stride;
  _dePiePose.rightLeg.ry = rig.rest.rightLeg.rotation.y;
  _dePiePose.rightLeg.rz = rig.rest.rightLeg.rotation.z;

  // Tail (sways and bristles with danger when standing)
  const danger = THREE.MathUtils.clamp(dangerLevel, 0, 1);
  const tailSway = Math.sin(elapsed * (2.6 + danger * 5.2)) * (0.28 - danger * 0.1);
  const tailBristleQuiver = danger > 0.25 ? Math.sin(elapsed * 22) * 0.09 * danger : 0;
  const tailRaise = danger * 0.55 + (isSprinting ? 0.16 : 0) + Math.sin(elapsed * 1.5) * 0.04;

  _dePiePose.tail.x = rig.rest.tail.position.x;
  _dePiePose.tail.y = rig.rest.tail.position.y;
  _dePiePose.tail.z = rig.rest.tail.position.z;
  _dePiePose.tail.rx = rig.rest.tail.rotation.x + tailRaise;
  _dePiePose.tail.ry = rig.rest.tail.rotation.y + tailSway + tailBristleQuiver;
  _dePiePose.tail.rz = rig.rest.tail.rotation.z;

  // Head
  const headTwistShare = 1 - bodyTwistShare;
  let standHeadYaw = rig.rest.head.rotation.y + clampedTwist * headTwistShare;
  let standHeadPitch = rig.rest.head.rotation.x + (linternaActiva ? aimPitch * 0.28 : 0);

  if (!linternaActiva) {
    standHeadYaw = rig.rest.head.rotation.y + Math.sin(elapsed * 1.3) * 0.06;
    if (lookTargetWorld) {
      _catLocalTarget.copy(lookTargetWorld);
      rig.root.worldToLocal(_catLocalTarget);
      const yawToThreat = Math.atan2(_catLocalTarget.x, _catLocalTarget.z);
      standHeadYaw = rig.rest.head.rotation.y + THREE.MathUtils.clamp(yawToThreat, -0.72, 0.72);
      const horizDist = Math.hypot(_catLocalTarget.x, _catLocalTarget.z);
      if (horizDist > 0.2) {
        const pitchToThreat = Math.atan2(_catLocalTarget.y - rig.height * 0.75, horizDist);
        standHeadPitch =
          rig.rest.head.rotation.x + THREE.MathUtils.clamp(-pitchToThreat * 0.45, -0.32, 0.28);
      }
    }
  }

  _dePiePose.head.x = rig.rest.head.position.x;
  _dePiePose.head.y = rig.rest.head.position.y;
  _dePiePose.head.z = rig.rest.head.position.z;
  _dePiePose.head.rx = standHeadPitch;
  _dePiePose.head.ry = standHeadYaw;
  _dePiePose.head.rz = rig.rest.head.rotation.z;

  // Right arm (aims flashlight when active, relaxed swing otherwise)
  const armTwistShare = 1 - bodyTwistShare;
  _dePiePose.rightArm.x = rig.rest.rightArm.position.x;
  _dePiePose.rightArm.y = rig.rest.rightArm.position.y;
  _dePiePose.rightArm.z = rig.rest.rightArm.position.z;
  if (linternaActiva) {
    const armAim =
      (flashlightFocused ? -1.55 : -1.42) + THREE.MathUtils.clamp(aimPitch * 0.45, -0.35, 0.42);
    const armSway = isMoving ? Math.sin(animPhase) * 0.04 : 0;
    _dePiePose.rightArm.rx = rig.rest.rightArm.rotation.x + armAim + armSway;
    _dePiePose.rightArm.ry = rig.rest.rightArm.rotation.y + clampedTwist * armTwistShare;
    _dePiePose.rightArm.rz = rig.rest.rightArm.rotation.z;
  } else if (holdingFlashlight) {
    _dePiePose.rightArm.rx = rig.rest.rightArm.rotation.x - 0.22 + Math.sin(animPhase) * stride * 0.45;
    _dePiePose.rightArm.ry = rig.rest.rightArm.rotation.y;
    _dePiePose.rightArm.rz = rig.rest.rightArm.rotation.z;
  } else {
    _dePiePose.rightArm.rx = rig.rest.rightArm.rotation.x + Math.sin(animPhase) * stride * 0.6;
    _dePiePose.rightArm.ry = rig.rest.rightArm.rotation.y;
    _dePiePose.rightArm.rz = rig.rest.rightArm.rotation.z;
  }

  // Left arm
  _dePiePose.leftArm.x = rig.rest.leftArm.position.x;
  _dePiePose.leftArm.y = rig.rest.leftArm.position.y;
  _dePiePose.leftArm.z = rig.rest.leftArm.position.z;
  _dePiePose.leftArm.rx = rig.rest.leftArm.rotation.x - Math.sin(animPhase) * stride * 0.65;
  _dePiePose.leftArm.ry = rig.rest.leftArm.rotation.y;
  _dePiePose.leftArm.rz = rig.rest.leftArm.rotation.z;

  // --- 2. Blend standing pose with four-legged agachado & acostado via mezclarPosturas() ---
  const finalPose = mezclarPosturas(_dePiePose, {
    crouchWeight: cW,
    proneWeight: pW,
    fase: animPhase,
    mover: clampedMove,
    sentido,
    tiempo: elapsed,
    giroLinterna: clampedTwist,
    inclinacion: aimPitch,
    linterna: linternaActiva,
  });

  // Smooth both position and rotation on all 7 bones
  // Suave al cambiar de postura; casi directo al caminar, o el vaiven se pierde
  const smoothBody = Math.min(1, dt * (isMoving ? 32 : 14));
  const smoothLimbs = Math.min(1, dt * (isMoving ? 45 : 15));
  const smoothHead = Math.min(1, dt * 13);

  smoothNodeTransform(rig.body, finalPose.body, smoothBody);
  smoothNodeTransform(rig.head, finalPose.head, smoothHead);
  smoothNodeTransform(rig.tail, finalPose.tail, smoothBody);
  smoothNodeTransform(rig.rightArm, finalPose.rightArm, smoothLimbs);
  if (!skipLeftArm) {
    smoothNodeTransform(rig.leftArm, finalPose.leftArm, smoothLimbs);
  }
  smoothNodeTransform(rig.leftLeg, finalPose.leftLeg, smoothLimbs);
  smoothNodeTransform(rig.rightLeg, finalPose.rightLeg, smoothLimbs);

  // Legs always stay at scale 1 (zero posture leg squashing)
  rig.leftLeg.scale.setScalar(1);
  rig.rightLeg.scale.setScalar(1);

  // Optional ear nodes tuck flat when prone
  if (rig.leftEar && rig.rest.leftEar) {
    rig.leftEar.rotation.x +=
      (rig.rest.leftEar.rotation.x - 0.55 * pW - rig.leftEar.rotation.x) * smoothBody;
  }
  if (rig.rightEar && rig.rest.rightEar) {
    rig.rightEar.rotation.x +=
      (rig.rest.rightEar.rotation.x - 0.55 * pW - rig.rightEar.rotation.x) * smoothBody;
  }

  // Hide flashlight when off and crouched/prone (cW + pW > 0.4) so the cat walks cleanly on four paws
  if (rig.flashlightPivot && holdingFlashlight) {
    const showFlashlightNode = flashlightOn || lowWeight <= 0.4;
    if (rig.root.userData.__fpHidden) {
      rig.flashlightPivot.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.userData.__fpOrigVisible = showFlashlightNode;
          child.visible = false;
        }
      });
    } else {
      rig.flashlightPivot.visible = showFlashlightNode;
    }
  }

  // Hide bat whenever crouched or prone
  if (rig.batMesh && lowWeight > 0.25) {
    rig.batMesh.visible = false;
  }

  // --- 3. Model scale: ONLY vertical 'aplastado' squeeze while prone under low ceilings (< 0.66 m -> 0.33 m) ---
  rig.modelClone.position.set(0, 0, 0);
  if (pW > 0.01 && squish > 0.001) {
    // Prone height at scale 1.3 is ~0.66-0.67 m; scaling Y to 0.488 reaches <= 0.33 m across all 4 cats
    const aplastadoFactorY = THREE.MathUtils.lerp(1.0, 0.488, squish * pW);
    rig.modelClone.scale.set(
      MODEL_SCALES.cat,
      MODEL_SCALES.cat * aplastadoFactorY,
      MODEL_SCALES.cat,
    );
  } else {
    rig.modelClone.scale.setScalar(MODEL_SCALES.cat);
  }
}

/**
 * Dynamically imports ./models3d/modelData and parses all 7 GLB buffers via GLTFLoader.parseAsync.
 */
export async function preloadCharacterModels(
  onProgress?: (info: LoadProgressInfo) => void,
): Promise<CharacterLibrary> {
  const { MODEL_NAMES, getModelBuffer } = await import('./models3d/modelData');
  const loader = new GLTFLoader();
  const templates = new Map<ModelName, THREE.Group>();
  const total = MODEL_NAMES.length;

  for (let i = 0; i < total; i++) {
    const name = MODEL_NAMES[i];
    onProgress?.({ loaded: i, total, currentModel: name });
    const buffer = await getModelBuffer(name);
    const gltf = await loader.parseAsync(buffer, '');
    if (!gltf?.scene) {
      throw new Error(`El modelo "${name}" no contiene una escena válida.`);
    }
    templates.set(name, gltf.scene);
    onProgress?.({ loaded: i + 1, total, currentModel: name });
  }

  return new CharacterLibrary(templates);
}
