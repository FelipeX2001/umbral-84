import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MODEL_SCALES, PHANTOM_BALANCE, PLAYER_BALANCE } from '../balance';
import { CatModelId } from '../characters';
import { EnemyArchetype, Postura } from '../types';
import { createBatGeometryGroup, createContactShadow } from './models';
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
  aplastado?: number; // 0..1 vertical squeeze when crawling under low ceilings (<= 0.33 m verified via Box3)
  dangerLevel: number;
  holdingFlashlight: boolean;
  flashlightFocused: boolean;
  flashlightOn?: boolean;
  aimTwistYaw?: number; // Radians (-70 deg .. +70 deg) from root forward to aim direction
  aimPitch?: number; // Camera pitch offset so flashlight arm aims cleanly
  walkBackward?: boolean;
  lookTargetWorld?: THREE.Vector3 | null;
  skipLeftArm?: boolean;
}

const _catLocalTarget = new THREE.Vector3();

/**
 * Shared feline procedural animation (relative to each node's initial rest pose):
 * - Three postures: de_pie (standing), agachado (low & forward-tilted stealth), acostado (belly-down crawl)
 * - Optional 'aplastado' (0..1) vertical squeeze verified via THREE.Box3 to fit <= 0.33 m under low ceilings
 * - Swaying tail that lowers in crouch, tucks flat in prone, and bristles with danger when standing
 * - Upper-body twist (torso, head, rightArm) toward flashlight aim up to 70 degrees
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
  const standW = Math.max(0, 1 - cW - pW);
  const squish = THREE.MathUtils.clamp(aplastado, 0, 1);

  const isMoving = moveMag > 0.04;
  const strideSign = walkBackward ? -1 : 1;
  const baseStrideAmp =
    (isSprinting ? 0.78 : 0.56) * standW + 0.28 * cW + 0.22 * pW;
  const stride = isMoving ? baseStrideAmp * moveMag * strideSign : 0.02 * standW;

  // Legs: normal stride when standing, short tucked steps in crouch, stretched back crawling in prone
  const legProneStretch = rig.legsUnderBody ? 0.2 : 1.42;
  const legCrouchBend = 0.28 * cW;
  const crawlLegKick = isMoving ? Math.sin(animPhase) * 0.24 * moveMag : 0;
  const legBaseLeft =
    rig.rest.leftLeg.rotation.x +
    Math.sin(animPhase) * stride * (1 - pW) +
    legCrouchBend +
    (legProneStretch + crawlLegKick) * pW;
  const legBaseRight =
    rig.rest.rightLeg.rotation.x -
    Math.sin(animPhase) * stride * (1 - pW) +
    legCrouchBend +
    (legProneStretch - crawlLegKick) * pW;
  rig.leftLeg.rotation.x += (legBaseLeft - rig.leftLeg.rotation.x) * Math.min(1, dt * 16);
  rig.rightLeg.rotation.x += (legBaseRight - rig.rightLeg.rotation.x) * Math.min(1, dt * 16);

  // Slight outward splay of legs when prone crawling + knee-tuck compression when crouching
  rig.leftLeg.rotation.z +=
    (rig.rest.leftLeg.rotation.z - 0.14 * pW - rig.leftLeg.rotation.z) * Math.min(1, dt * 14);
  rig.rightLeg.rotation.z +=
    (rig.rest.rightLeg.rotation.z + 0.14 * pW - rig.rightLeg.rotation.z) * Math.min(1, dt * 14);
  const legSquatScaleY = 1 - 0.44 * cW;
  rig.leftLeg.scale.y += (legSquatScaleY - rig.leftLeg.scale.y) * Math.min(1, dt * 14);
  rig.rightLeg.scale.y += (legSquatScaleY - rig.rightLeg.scale.y) * Math.min(1, dt * 14);

  // Body vertical drop & forward inclination (crouch = low tilted; prone = belly to floor)
  const sprintBounce = isMoving && isSprinting
    ? Math.abs(Math.sin(animPhase)) * 0.06 * standW
    : isMoving
      ? Math.abs(Math.sin(animPhase)) * (0.02 * standW + 0.008 * cW)
      : Math.sin(elapsed * 2.1) * (0.008 * standW + 0.004 * cW + 0.002 * pW);
  const postureDrop = -0.17 * cW - 0.24 * pW;
  const targetBodyY = rig.rest.body.position.y + postureDrop + sprintBounce;
  rig.body.position.y += (targetBodyY - rig.body.position.y) * Math.min(1, dt * 14);

  // When legs are siblings of body, move hip pivots together with body so legs never detach
  if (!rig.legsUnderBody) {
    const legHipOffsetY = postureDrop + sprintBounce * 0.4;
    const legHipOffsetZ = -0.045 * pW;
    rig.leftLeg.position.y +=
      (rig.rest.leftLeg.position.y + legHipOffsetY - rig.leftLeg.position.y) * Math.min(1, dt * 14);
    rig.rightLeg.position.y +=
      (rig.rest.rightLeg.position.y + legHipOffsetY - rig.rightLeg.position.y) * Math.min(1, dt * 14);
    rig.leftLeg.position.z +=
      (rig.rest.leftLeg.position.z + legHipOffsetZ - rig.leftLeg.position.z) * Math.min(1, dt * 14);
    rig.rightLeg.position.z +=
      (rig.rest.rightLeg.position.z + legHipOffsetZ - rig.rightLeg.position.z) * Math.min(1, dt * 14);
  }

  const standPitch = isSprinting ? 0.14 : isMoving ? 0.05 : 0;
  const targetBodyPitch =
    rig.rest.body.rotation.x + standPitch * standW + 0.68 * cW + 1.44 * pW;
  rig.body.rotation.x += (targetBodyPitch - rig.body.rotation.x) * Math.min(1, dt * 14);

  // Slight belly-crawl side wiggle when moving prone
  const crawlRoll = isMoving && pW > 0.05 ? Math.sin(animPhase) * 0.075 * moveMag * pW : 0;
  rig.body.rotation.z +=
    (rig.rest.body.rotation.z + crawlRoll - rig.body.rotation.z) * Math.min(1, dt * 14);

  // Upper-body twist toward flashlight aim (up to 70 deg; slightly moderated when belly-down)
  const maxTwist = THREE.MathUtils.degToRad(70);
  const clampedTwist = holdingFlashlight && flashlightOn
    ? THREE.MathUtils.clamp(aimTwistYaw, -maxTwist, maxTwist)
    : 0;
  const bodyTwistShare = THREE.MathUtils.lerp(0.58, 0.28, pW);
  const targetBodyYaw = rig.rest.body.rotation.y + clampedTwist * bodyTwistShare;
  rig.body.rotation.y += (targetBodyYaw - rig.body.rotation.y) * Math.min(1, dt * 13);

  // Tail: rises/bristles with danger when standing, drops low in crouch, lays flat behind in prone
  const danger = THREE.MathUtils.clamp(dangerLevel, 0, 1);
  const tailSwayAmp = (0.28 - danger * 0.1) * standW + 0.14 * cW + 0.04 * pW;
  const tailSway = Math.sin(elapsed * (2.6 + danger * 5.2)) * tailSwayAmp;
  const tailBristleQuiver = danger > 0.25 ? Math.sin(elapsed * 22) * 0.09 * danger * (1 - pW) : 0;
  const tailRaise =
    (danger * 0.55 + (isSprinting ? 0.16 : 0)) * standW - 0.85 * cW - 2.75 * pW;
  rig.tail.rotation.y = rig.rest.tail.rotation.y + tailSway + tailBristleQuiver;
  rig.tail.rotation.x +=
    (rig.rest.tail.rotation.x + tailRaise + Math.sin(elapsed * 1.5) * 0.04 * (1 - pW) - rig.tail.rotation.x) *
    Math.min(1, dt * 14);

  // Optional ear nodes tuck flat when prone
  if (rig.leftEar && rig.rest.leftEar) {
    rig.leftEar.rotation.x +=
      (rig.rest.leftEar.rotation.x - 0.55 * pW - rig.leftEar.rotation.x) * Math.min(1, dt * 14);
  }
  if (rig.rightEar && rig.rest.rightEar) {
    rig.rightEar.rotation.x +=
      (rig.rest.rightEar.rotation.x - 0.55 * pW - rig.rightEar.rotation.x) * Math.min(1, dt * 14);
  }

  // Head: looks forward in crouch & prone (counter-pitching torso inclination), tracks flashlight aim
  const headTwistShare = 1 - bodyTwistShare;
  let targetHeadYaw = rig.rest.head.rotation.y + clampedTwist * headTwistShare;
  const postureHeadCounterPitch = -0.46 * cW - 1.05 * pW;
  let targetHeadPitch =
    rig.rest.head.rotation.x +
    postureHeadCounterPitch +
    (holdingFlashlight && flashlightOn ? aimPitch * 0.28 : 0);

  if (!holdingFlashlight || !flashlightOn) {
    targetHeadYaw = rig.rest.head.rotation.y + Math.sin(elapsed * 1.3) * 0.06 * (1 - pW * 0.6);
    if (lookTargetWorld) {
      _catLocalTarget.copy(lookTargetWorld);
      rig.root.worldToLocal(_catLocalTarget);
      const yawToThreat = Math.atan2(_catLocalTarget.x, _catLocalTarget.z);
      targetHeadYaw = rig.rest.head.rotation.y + THREE.MathUtils.clamp(yawToThreat, -0.72, 0.72);
      const horizDist = Math.hypot(_catLocalTarget.x, _catLocalTarget.z);
      if (horizDist > 0.2) {
        const pitchToThreat = Math.atan2(_catLocalTarget.y - rig.height * 0.75, horizDist);
        targetHeadPitch =
          rig.rest.head.rotation.x +
          postureHeadCounterPitch +
          THREE.MathUtils.clamp(-pitchToThreat * 0.45, -0.32, 0.28);
      }
    }
  }
  rig.head.rotation.y += (targetHeadYaw - rig.head.rotation.y) * Math.min(1, dt * 12);
  rig.head.rotation.x += (targetHeadPitch - rig.head.rotation.x) * Math.min(1, dt * 12);

  // Arms: rightArm aims flashlight forward (compensating torso pitch when arms are children of body)
  const armBodyPitchComp = rig.armsUnderBody ? -(0.56 * cW + 1.38 * pW) : 0;
  const armTwistShare = 1 - bodyTwistShare;
  if (holdingFlashlight && flashlightOn) {
    const armAim =
      (flashlightFocused ? -1.55 : -1.42) +
      armBodyPitchComp +
      THREE.MathUtils.clamp(aimPitch * 0.45, -0.35, 0.42);
    const armSway = isMoving ? Math.sin(animPhase) * (0.04 * (1 - pW) + 0.09 * pW) : 0;
    rig.rightArm.rotation.x +=
      (rig.rest.rightArm.rotation.x + armAim + armSway - rig.rightArm.rotation.x) * Math.min(1, dt * 15);
    const targetArmYaw = rig.rest.rightArm.rotation.y + clampedTwist * armTwistShare;
    rig.rightArm.rotation.y += (targetArmYaw - rig.rightArm.rotation.y) * Math.min(1, dt * 15);
  } else if (holdingFlashlight) {
    const proneRightCrawl =
      (-1.45 + armBodyPitchComp + (isMoving ? -Math.sin(animPhase) * 0.36 * moveMag : 0)) * pW;
    const relaxedX =
      rig.rest.rightArm.rotation.x +
      (-0.22 + Math.sin(animPhase) * stride * 0.45) * (1 - pW) +
      proneRightCrawl;
    rig.rightArm.rotation.x += (relaxedX - rig.rightArm.rotation.x) * Math.min(1, dt * 12);
    rig.rightArm.rotation.y += (rig.rest.rightArm.rotation.y - rig.rightArm.rotation.y) * Math.min(1, dt * 12);
  } else {
    rig.rightArm.rotation.x = rig.rest.rightArm.rotation.x + Math.sin(animPhase) * stride * 0.6;
    rig.rightArm.rotation.y = rig.rest.rightArm.rotation.y;
  }

  if (!skipLeftArm) {
    const proneLeftCrawl =
      (-1.45 + armBodyPitchComp + (isMoving ? Math.sin(animPhase) * 0.42 * moveMag : 0)) * pW;
    const targetLeftArmX =
      rig.rest.leftArm.rotation.x +
      (-Math.sin(animPhase) * stride * 0.65) * (1 - pW) +
      proneLeftCrawl;
    rig.leftArm.rotation.x += (targetLeftArmX - rig.leftArm.rotation.x) * Math.min(1, dt * 14);
    rig.leftArm.rotation.z +=
      (rig.rest.leftArm.rotation.z + 0.16 * pW - rig.leftArm.rotation.z) * Math.min(1, dt * 14);
  }

  // Ground contact alignment & Box3-verified posture heights:
  // - agachado <= 0.80 m
  // - acostado (open air, aplastado = 0) <= 0.66 m
  // - acostado (under low ceiling, aplastado = 1) <= 0.33 m
  rig.modelClone.scale.setScalar(MODEL_SCALES.cat);
  rig.modelClone.position.set(0, 0, 0);

  if (pW > 0.01 || cW > 0.01 || squish > 0.001) {
    rig.root.updateMatrixWorld(true);
    _rigBox.setFromObject(rig.modelClone);
    if (!_rigBox.isEmpty()) {
      const groundY = rig.root.position.y;
      const rawHeight = _rigBox.max.y - _rigBox.min.y;
      const maxCrouchHeight = PLAYER_BALANCE.postureMaxHeight.agachado; // 0.80 m
      const maxProneOpenHeight = 0.66;
      const maxProneSquishHeight = PLAYER_BALANCE.postureMaxHeight.acostado; // 0.33 m

      const crouchTargetH = maxCrouchHeight - 0.01;
      const proneTargetH = THREE.MathUtils.lerp(maxProneOpenHeight - 0.015, maxProneSquishHeight - 0.005, squish);

      const crouchRatioY = rawHeight > crouchTargetH ? crouchTargetH / rawHeight : 1.0;
      const proneRatioY = rawHeight > proneTargetH ? proneTargetH / rawHeight : 1.0;

      const scaleYFactor = standW * 1.0 + cW * crouchRatioY + pW * proneRatioY;
      const scaleXZFactor = 1.0 + 0.07 * cW + 0.09 * pW + 0.08 * squish * pW;

      rig.modelClone.scale.set(
        MODEL_SCALES.cat * scaleXZFactor,
        MODEL_SCALES.cat * scaleYFactor,
        MODEL_SCALES.cat * scaleXZFactor,
      );

      // Re-ground so paws/belly sit flush on terrain without floating or sinking
      rig.root.updateMatrixWorld(true);
      _rigBox.setFromObject(rig.modelClone);
      if (!_rigBox.isEmpty()) {
        rig.modelClone.position.y -= (_rigBox.min.y - groundY) * Math.max(cW, pW, squish);

        // Final Box3 safety verification against hard posture height limits
        const verifiedHeight = _rigBox.max.y - _rigBox.min.y;
        const activeHardLimit =
          pW >= 0.99
            ? THREE.MathUtils.lerp(maxProneOpenHeight, maxProneSquishHeight, squish)
            : cW >= 0.99
              ? maxCrouchHeight
              : Infinity;

        if (verifiedHeight > activeHardLimit) {
          rig.modelClone.scale.y *= (activeHardLimit / verifiedHeight) * 0.994;
          rig.root.updateMatrixWorld(true);
          _rigBox.setFromObject(rig.modelClone);
          rig.modelClone.position.y -= _rigBox.min.y - groundY;
        }
      }
    }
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
