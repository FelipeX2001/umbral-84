import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  CERCA,
  colocados,
  getPrologoBuffer,
} from '../assets/prologue3d/prologoLayout';

const HIDDEN_PORTAL_NODES = new Set<string>([
  'portal_velo',
  'portal_raiz_1',
  'portal_raiz_2',
  'portal_raiz_3',
  'portal_raiz_4',
  'portal_raiz_5',
  'portal_raiz_6',
  'portal_raiz_7',
  'portal_raiz_8',
]);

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

/**
 * 3D stage mounted inside Level1PoolScene.group exclusively during the multiplayer 'prologo' phase:
 * pump shed (caseta_bombas), kitchen breaker box (tablero_corriente), pool steps (escalones_piscina),
 * submerged portal base (portal_piscina with roots & veil hidden in Part 1), and instanced garden fence (CERCA).
 *
 * Loaded once from getPrologoBuffer() and reused across matches without re-parsing or re-disposing.
 */
export class PrologueStage {
  public readonly group = new THREE.Group();

  private loaded = false;
  private loadPromise: Promise<void> | null = null;
  private pumpBulbNode: THREE.Object3D | null = null;
  private readonly ownedGeometries = new Set<THREE.BufferGeometry>();
  private readonly ownedMaterials = new Set<THREE.Material>();
  private readonly ownedTextures = new Set<THREE.Texture>();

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

  /**
   * Loads the prologue GLB once via GLTFLoader.parseAsync and populates this.group.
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
              // Keep "CUARTO DE BOMBAS" crisp & glare-free from 8 m under direct sunlight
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
              mat.emissiveIntensity = 0.65;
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

    // 1. Place each piece from colocados at its exact lugar
    for (const item of colocados) {
      const node = findRootPiece(gltf.scene, item.pieza);
      if (!node) continue;
      node.position.set(item.lugar.x, item.lugar.y, item.lugar.z);
      node.rotation.set(0, item.lugar.yaw, 0);
      this.group.add(node);

      if (item.pieza === 'portal_piscina') {
        node.traverse((child) => {
          const childName = getNodeName(child);
          if (HIDDEN_PORTAL_NODES.has(childName)) {
            child.visible = false;
          }
        });
      } else if (item.pieza === 'caseta_bombas') {
        node.traverse((child) => {
          if (!this.pumpBulbNode && getNodeName(child) === 'luz_bombas') {
            this.pumpBulbNode = child;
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
