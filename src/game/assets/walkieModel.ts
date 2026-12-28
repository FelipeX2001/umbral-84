import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { getObjetosBuffer, ITEM_INFO } from './items3d/objetos';

/** Maximum emissive/screen channel luminance so the walkie screen never triggers bloom (threshold 1.15). */
export const WALKIE_MAX_SCREEN_GLOW = 0.72;
export const WALKIE_SIGNAL_DURATION_SEC = 3.5;

let cachedTemplate: THREE.Group | null = null;
let cachedPromise: Promise<THREE.Group | null> | null = null;
let cachedMaxDim = 0.22;

function clampMaterialNoBloom(mat: THREE.Material, nodeName: string): THREE.Material {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return mat;
  const mName = (mat.name || '').toLowerCase();
  const nName = nodeName.toLowerCase();
  const isScreenOrGlow =
    mName.includes('pantalla') ||
    mName.includes('luz') ||
    mName.includes('senal') ||
    mName.includes('led') ||
    nName.includes('pantalla') ||
    nName.includes('senal');
  if (isScreenOrGlow) {
    mat.color.r = Math.min(0.75, mat.color.r);
    mat.color.g = Math.min(0.75, mat.color.g);
    mat.color.b = Math.min(0.75, mat.color.b);
    mat.emissive.r = Math.min(WALKIE_MAX_SCREEN_GLOW, mat.emissive.r);
    mat.emissive.g = Math.min(WALKIE_MAX_SCREEN_GLOW, mat.emissive.g);
    mat.emissive.b = Math.min(WALKIE_MAX_SCREEN_GLOW, mat.emissive.b);
    mat.emissiveIntensity = Math.min(mat.emissiveIntensity, WALKIE_MAX_SCREEN_GLOW);
    mat.toneMapped = true;
  }
  return mat;
}

function disposeUnusedTree(obj: THREE.Object3D): void {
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

/**
 * Dynamically loads ONLY the `'walkie'` node from `items3d/objetos.ts` (keeps `objetosDatos.ts` lazy).
 * Disposes unused items (`bengala`, `frasco`, `raton_cuerda`, `botiquin`, `mochila`) immediately.
 */
export function loadWalkieTemplate(): Promise<THREE.Group | null> {
  if (cachedTemplate) return Promise.resolve(cachedTemplate);
  if (cachedPromise) return cachedPromise;

  cachedPromise = (async () => {
    try {
      const buffer = await getObjetosBuffer();
      const loader = new GLTFLoader();
      const gltf = await loader.parseAsync(buffer, '');
      const walkieNode = gltf.scene.getObjectByName('walkie');
      if (!walkieNode) {
        disposeUnusedTree(gltf.scene);
        return null;
      }

      // Detach walkie from scene, then dispose every other item we don't use yet
      walkieNode.parent?.remove(walkieNode);
      disposeUnusedTree(gltf.scene);

      const wrapper = new THREE.Group();
      wrapper.name = 'walkie_template';
      walkieNode.position.set(0, 0, 0);
      walkieNode.rotation.set(0, 0, 0);
      walkieNode.scale.set(1, 1, 1);

      walkieNode.traverse((child) => {
        if (child.name === 'walkie_senal') {
          child.visible = false;
        }
        if (!(child instanceof THREE.Mesh)) return;
        child.castShadow = false;
        child.receiveShadow = true;
        child.userData.sharedGeometry = true;
        if (Array.isArray(child.material)) {
          child.material = child.material.map((m) => clampMaterialNoBloom(m, child.name));
        } else if (child.material) {
          child.material = clampMaterialNoBloom(child.material, child.name);
        }
      });

      wrapper.add(walkieNode);
      wrapper.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(wrapper);
      const size = new THREE.Vector3();
      box.getSize(size);
      cachedMaxDim = Math.max(0.05, size.x, size.y, size.z);
      cachedTemplate = wrapper;
      return cachedTemplate;
    } catch (err) {
      console.warn('[Walkie] Error cargando modelo walkie desde items3d.', err);
      cachedPromise = null;
      return null;
    }
  })();

  return cachedPromise;
}

export function getCachedWalkieTemplate(): THREE.Group | null {
  return cachedTemplate;
}

/**
 * Instantiates a cloned walkie sharing geometries with the cached template.
 * - `targetMaxDim`: scales the walkie so its largest dimension matches the old ground pickup size.
 * - `held`: aligns `ITEM_INFO.walkie.agarre` at the attachment origin `(0, 0, 0)`.
 */
export function createWalkieInstance(options: { held?: boolean; targetMaxDim?: number } = {}): THREE.Group | null {
  if (!cachedTemplate) return null;
  const clone = cachedTemplate.clone(true);
  clone.name = options.held ? 'walkie_held' : 'walkie_ground';

  const walkieRoot = clone.getObjectByName('walkie') ?? clone;
  if (options.held) {
    const [ax, ay, az] = ITEM_INFO.walkie.agarre;
    walkieRoot.position.set(-ax, -ay, -az);
  }
  if (options.targetMaxDim && cachedMaxDim > 0.01) {
    clone.scale.setScalar(options.targetMaxDim / cachedMaxDim);
  }

  clone.traverse((child) => {
    if (child.name === 'walkie_senal') {
      child.visible = false;
    }
    if (child instanceof THREE.Mesh) {
      child.userData.sharedGeometry = true;
    }
  });
  return clone;
}

export function setWalkieSignalVisible(root: THREE.Object3D | null | undefined, visible: boolean): void {
  if (!root) return;
  const sig = root.getObjectByName('walkie_senal');
  if (sig) sig.visible = visible;
}
