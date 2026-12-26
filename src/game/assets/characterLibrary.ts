import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MODEL_SCALES, PHANTOM_BALANCE } from '../balance';
import { CatModelId } from '../characters';
import { EnemyArchetype } from '../types';
import { createBatGeometryGroup, createContactShadow } from './models';
import type { ModelName } from './models3d/modelData';

export interface NodeRestPose {
  position: THREE.Vector3;
  rotation: THREE.Euler;
}

export interface CharacterRig {
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  body: THREE.Object3D;
  head: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  tail: THREE.Object3D;
  rest: {
    body: NodeRestPose;
    head: NodeRestPose;
    leftArm: NodeRestPose;
    rightArm: NodeRestPose;
    leftLeg: NodeRestPose;
    rightLeg: NodeRestPose;
    tail: NodeRestPose;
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
        // Keep base color white so vertex colors render at true brightness
        copied.color.setHex(0xffffff);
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

    const flashlightPivot = rightArm.getObjectByName('flashlight') ?? clone.getObjectByName('flashlight');
    const flashlightTip =
      flashlightPivot?.getObjectByName('flashlightTip') ?? clone.getObjectByName('flashlightTip');

    if (flashlightPivot && options.showFlashlight === false) {
      flashlightPivot.visible = false;
    }

    const flashlightLensMat = byName.get('luz_lente');
    const eyeMat = byName.get('luz_ojos');
    const bodyMat = byName.get('pelaje');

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
      modelRoot,
      body,
      head,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      tail,
      rest: {
        body: captureRestPose(body),
        head: captureRestPose(head),
        leftArm: captureRestPose(leftArm),
        rightArm: captureRestPose(rightArm),
        leftLeg: captureRestPose(leftLeg),
        rightLeg: captureRestPose(rightLeg),
        tail: captureRestPose(tail),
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

export function resetCharacterRigPose(rig: CharacterRig): void {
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
  rig.rightLeg.position.copy(rig.rest.rightLeg.position);
  rig.rightLeg.rotation.copy(rig.rest.rightLeg.rotation);
  rig.tail.position.copy(rig.rest.tail.position);
  rig.tail.rotation.copy(rig.rest.tail.rotation);
}

export interface CatAnimParams {
  dt: number;
  elapsed: number;
  animPhase: number;
  moveMag: number;
  isSprinting: boolean;
  isCrouching: boolean;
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
 * - Swaying tail that rises and bristles with danger
 * - Head smoothly tracking aim direction (or nearest threat when flashlight is off)
 * - Upper-body twist (torso, head, rightArm) toward flashlight aim up to 70 degrees
 * - Energetic vertical bounce when sprinting
 * - Low, tucked posture when crouching in stealth
 */
export function animateCatRig(rig: CharacterRig, params: CatAnimParams): void {
  const {
    dt,
    elapsed,
    animPhase,
    moveMag,
    isSprinting,
    isCrouching,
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

  const isMoving = moveMag > 0.04;
  const strideSign = walkBackward ? -1 : 1;
  const stride = isMoving ? (isCrouching ? 0.34 : isSprinting ? 0.78 : 0.56) * moveMag * strideSign : 0.02;

  // Legs swing relative to rest
  rig.leftLeg.rotation.x = rig.rest.leftLeg.rotation.x + Math.sin(animPhase) * stride;
  rig.rightLeg.rotation.x = rig.rest.rightLeg.rotation.x - Math.sin(animPhase) * stride;

  // Body vertical bounce on sprint & crouch tuck (relative to rest.body.position.y in local model space)
  const sprintBounce = isMoving && isSprinting
    ? Math.abs(Math.sin(animPhase)) * 0.06
    : isMoving
      ? Math.abs(Math.sin(animPhase)) * 0.02
      : Math.sin(elapsed * 2.1) * 0.008;
  const crouchDrop = isCrouching ? -0.075 : 0;
  const targetBodyY = rig.rest.body.position.y + crouchDrop + sprintBounce;
  rig.body.position.y += (targetBodyY - rig.body.position.y) * Math.min(1, dt * 13);

  const targetBodyPitch =
    rig.rest.body.rotation.x + (isCrouching ? 0.24 : isSprinting ? 0.14 : isMoving ? 0.05 : 0);
  rig.body.rotation.x += (targetBodyPitch - rig.body.rotation.x) * Math.min(1, dt * 11);

  // Upper-body twist toward flashlight aim (up to 70 deg)
  const maxTwist = THREE.MathUtils.degToRad(70);
  const clampedTwist = holdingFlashlight && flashlightOn
    ? THREE.MathUtils.clamp(aimTwistYaw, -maxTwist, maxTwist)
    : 0;
  const targetBodyYaw = rig.rest.body.rotation.y + clampedTwist * 0.58;
  rig.body.rotation.y += (targetBodyYaw - rig.body.rotation.y) * Math.min(1, dt * 13);

  // Tail (extends toward -Z): +X rotation raises tail upward; bristles & rises with danger
  const danger = THREE.MathUtils.clamp(dangerLevel, 0, 1);
  const tailSway = Math.sin(elapsed * (2.6 + danger * 5.2)) * (0.28 - danger * 0.1);
  const tailBristleQuiver = danger > 0.25 ? Math.sin(elapsed * 22) * 0.09 * danger : 0;
  const tailRaise = danger * 0.55 + (isSprinting ? 0.16 : 0) - (isCrouching ? 0.18 : 0);
  rig.tail.rotation.y = rig.rest.tail.rotation.y + tailSway + tailBristleQuiver;
  rig.tail.rotation.x = rig.rest.tail.rotation.x + tailRaise + Math.sin(elapsed * 1.5) * 0.05;

  // Head: aligns with remaining aim twist when flashlight is on; tracks nearest threat otherwise
  let targetHeadYaw = rig.rest.head.rotation.y + clampedTwist * 0.42;
  let targetHeadPitch = rig.rest.head.rotation.x - (isCrouching ? 0.14 : 0) + (holdingFlashlight && flashlightOn ? aimPitch * 0.28 : 0);

  if (!holdingFlashlight || !flashlightOn) {
    targetHeadYaw = rig.rest.head.rotation.y + Math.sin(elapsed * 1.3) * 0.06;
    if (lookTargetWorld) {
      _catLocalTarget.copy(lookTargetWorld);
      rig.root.worldToLocal(_catLocalTarget);
      const yawToThreat = Math.atan2(_catLocalTarget.x, _catLocalTarget.z);
      targetHeadYaw = rig.rest.head.rotation.y + THREE.MathUtils.clamp(yawToThreat, -0.72, 0.72);
      const horizDist = Math.hypot(_catLocalTarget.x, _catLocalTarget.z);
      if (horizDist > 0.2) {
        const pitchToThreat = Math.atan2(_catLocalTarget.y - rig.height * 0.75, horizDist);
        targetHeadPitch =
          rig.rest.head.rotation.x + THREE.MathUtils.clamp(-pitchToThreat * 0.45, -0.32, 0.28);
      }
    }
  }
  rig.head.rotation.y += (targetHeadYaw - rig.head.rotation.y) * Math.min(1, dt * 10);
  rig.head.rotation.x += (targetHeadPitch - rig.head.rotation.x) * Math.min(1, dt * 10);

  // Arms (relative to rest): rightArm holds flashlight extending along -Y, so -PI/2 aims straight +Z
  if (holdingFlashlight && flashlightOn) {
    const armAim = (flashlightFocused ? -1.55 : -1.42) + THREE.MathUtils.clamp(aimPitch * 0.45, -0.35, 0.42);
    const armSway = isMoving ? Math.sin(animPhase) * 0.04 : 0;
    rig.rightArm.rotation.x += (rig.rest.rightArm.rotation.x + armAim + armSway - rig.rightArm.rotation.x) * Math.min(1, dt * 15);
    const targetArmYaw = rig.rest.rightArm.rotation.y + clampedTwist * 0.42;
    rig.rightArm.rotation.y += (targetArmYaw - rig.rightArm.rotation.y) * Math.min(1, dt * 15);
  } else if (holdingFlashlight) {
    // Flashlight switched off: relaxed lowered arm
    const relaxedX = rig.rest.rightArm.rotation.x - 0.22 + Math.sin(animPhase) * stride * 0.45;
    rig.rightArm.rotation.x += (relaxedX - rig.rightArm.rotation.x) * Math.min(1, dt * 10);
    rig.rightArm.rotation.y += (rig.rest.rightArm.rotation.y - rig.rightArm.rotation.y) * Math.min(1, dt * 10);
  } else {
    rig.rightArm.rotation.x = rig.rest.rightArm.rotation.x + Math.sin(animPhase) * stride * 0.6;
    rig.rightArm.rotation.y = rig.rest.rightArm.rotation.y;
  }

  if (!skipLeftArm) {
    rig.leftArm.rotation.x = rig.rest.leftArm.rotation.x - Math.sin(animPhase) * stride * 0.65;
    rig.leftArm.rotation.z = rig.rest.leftArm.rotation.z;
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
