import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PropName } from './forest3d/forestProps';
import { QualityLevel } from '../types';

export interface ExtractedMeshPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  localMatrix: THREE.Matrix4;
  nodeName: string;
}

export interface LoadedForestAssets {
  naturalTemplates: Map<string, THREE.Object3D>;
  naturalParts: Map<string, ExtractedMeshPart[]>;
  propTemplates: Map<PropName, THREE.Group>;
  groundForestTex: THREE.Texture;
  groundDirtTex: THREE.Texture;
  foliageMaterials: THREE.Material[];
  setAnisotropy: (quality: QualityLevel, maxHardwareAnisotropy?: number) => void;
  dispose: () => void;
}

export interface ForestAssetLoadProgress {
  progress: number; // 0..1
  label: string;
}

/**
 * Finds the first descendant matching target by GLTF userData.name (preferred because
 * GLTFLoader appends _1, _2 suffixes to duplicate Object3D.name values) or Object3D.name.
 */
export function findNodeByOriginalName(
  root: THREE.Object3D,
  target: string,
): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found) return;
    const origName = typeof obj.userData?.name === 'string' ? obj.userData.name : undefined;
    if (origName === target || obj.name === target) {
      found = obj;
    }
  });
  return found;
}

/**
 * Finds all descendants matching target by GLTF userData.name or Object3D.name.
 */
export function findAllNodesByOriginalName(
  root: THREE.Object3D,
  target: string,
): THREE.Object3D[] {
  const matches: THREE.Object3D[] = [];
  root.traverse((obj) => {
    const origName = typeof obj.userData?.name === 'string' ? obj.userData.name : undefined;
    if (origName === target || obj.name === target) {
      matches.push(obj);
    }
  });
  return matches;
}

/**
 * Extracts renderable mesh parts (geometry + shared material + local matrix relative to the
 * template node) so nature assets can be rendered via InstancedMesh without cloning materials
 * or mutating shared geometries.
 */
export function extractTemplateParts(template: THREE.Object3D): ExtractedMeshPart[] {
  const parts: ExtractedMeshPart[] = [];
  template.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(template.matrixWorld).invert();

  template.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.geometry) return;
    const localMatrix = new THREE.Matrix4().multiplyMatrices(invRoot, child.matrixWorld);
    const nodeName =
      typeof child.userData?.name === 'string' ? child.userData.name : child.name;

    if (Array.isArray(child.material)) {
      const geo = child.geometry as THREE.BufferGeometry;
      if (geo.groups && geo.groups.length > 0) {
        // Preserve multi-material meshes as separate parts only if needed; otherwise primary material
        const primaryMat = child.material[0];
        if (primaryMat) {
          parts.push({ geometry: geo, material: primaryMat, localMatrix, nodeName });
        }
      } else if (child.material[0]) {
        parts.push({ geometry: geo, material: child.material[0], localMatrix, nodeName });
      }
    } else if (child.material) {
      parts.push({
        geometry: child.geometry as THREE.BufferGeometry,
        material: child.material,
        localMatrix,
        nodeName,
      });
    }
  });

  return parts;
}

function getAnisotropyForQuality(quality: QualityLevel, maxHardwareAnisotropy = 8): number {
  const desired = quality === 'high' ? 8 : quality === 'medium' ? 4 : 1;
  return Math.max(1, Math.min(desired, maxHardwareAnisotropy));
}

function configureGroundTexture(tex: THREE.Texture, anisotropy: number): THREE.Texture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Dynamically loads all 3D assets required by the new Level 2 map ("El otro lado"):
 * - Single natural GLB bundle (getNaturalezaBuffer) with foliage wind shader hook
 * - Ground textures (SUELO_BOSQUE, SUELO_TIERRA) in sRGB RepeatWrapping
 * - Only the non-natural prop GLBs actually referenced by the map layout
 *
 * Preserves all original materials and textures without cloning or overriding shading.
 */
export async function loadForest3DAssets(
  requiredNonNaturalProps: PropName[],
  quality: QualityLevel,
  onProgress?: (info: ForestAssetLoadProgress) => void,
): Promise<LoadedForestAssets> {
  const loader = new GLTFLoader();
  const textureLoader = new THREE.TextureLoader();

  const uniqueProps = Array.from(new Set(requiredNonNaturalProps));
  const totalSteps = 3 + uniqueProps.length; // 1 naturaleza + 2 ground textures + N props
  let completedSteps = 0;

  const report = (label: string) => {
    onProgress?.({
      progress: Math.min(0.99, completedSteps / Math.max(1, totalSteps)),
      label,
    });
  };

  // 1. Load the single natural GLB bundle ONCE
  report('Cargando vegetación y rocas...');
  const { getNaturalezaBuffer, prepararFollaje } = await import('./forest3d/naturaleza');
  const { getPropBuffer } = await import('./forest3d/forestProps');

  const natBuffer = await getNaturalezaBuffer();
  const natGltf = await loader.parseAsync(natBuffer, '');
  if (!natGltf?.scene) {
    throw new Error('No se pudo cargar el paquete de vegetación (naturaleza).');
  }

  const foliageApplied = new Set<THREE.Material>();
  const foliageMaterials: THREE.Material[] = [];
  const trackedTextures = new Set<THREE.Texture>();
  const initialAniso = getAnisotropyForQuality(quality, 8);

  const registerMaterialTextures = (mat: THREE.Material): void => {
    const std = mat as THREE.MeshStandardMaterial;
    const candidates = [
      std.map,
      std.normalMap,
      std.roughnessMap,
      std.metalnessMap,
      std.emissiveMap,
      std.alphaMap,
      (mat as THREE.MeshBasicMaterial).map,
    ];
    for (const tex of candidates) {
      if (tex && !trackedTextures.has(tex)) {
        trackedTextures.add(tex);
        if (tex.anisotropy !== initialAniso) {
          tex.anisotropy = initialAniso;
          tex.needsUpdate = true;
        }
      }
    }
  };

  const applyFoliageHookIfNeeded = (root: THREE.Object3D): void => {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const mat of mats) {
        registerMaterialTextures(mat);
        if (mat.name === 'follaje' && !foliageApplied.has(mat)) {
          foliageApplied.add(mat);
          // Preserve alphaTest and DoubleSide on foliage before hooking wind shader
          mat.side = THREE.DoubleSide;
          if (mat.alphaTest <= 0) {
            mat.alphaTest = 0.45;
          }
          prepararFollaje(mat);
          foliageMaterials.push(mat);
        }
      }
    });
  };

  applyFoliageHookIfNeeded(natGltf.scene);

  const naturalTemplates = new Map<string, THREE.Object3D>();
  const naturalParts = new Map<string, ExtractedMeshPart[]>();
  natGltf.scene.updateMatrixWorld(true);

  for (const child of natGltf.scene.children) {
    const modelName =
      typeof child.userData?.name === 'string' && child.userData.name.length > 0
        ? child.userData.name
        : child.name;
    if (!modelName) continue;
    naturalTemplates.set(modelName, child);
    naturalParts.set(modelName, extractTemplateParts(child));
  }

  completedSteps += 1;
  report('Cargando texturas del suelo...');

  // 2. Load repeatable ground textures (SUELO_BOSQUE & SUELO_TIERRA) dynamically
  const suelosMod = await import('./forest3d/suelos');
  const groundForestTex = configureGroundTexture(
    await textureLoader.loadAsync(suelosMod.SUELO_BOSQUE),
    initialAniso,
  );
  trackedTextures.add(groundForestTex);
  completedSteps += 1;
  report('Cargando textura de senderos...');

  const groundDirtTex = configureGroundTexture(
    await textureLoader.loadAsync(suelosMod.SUELO_TIERRA),
    initialAniso,
  );
  trackedTextures.add(groundDirtTex);
  completedSteps += 1;

  // 3. Load only the non-natural props actually placed in OBJETOS
  const propTemplates = new Map<PropName, THREE.Group>();
  for (const propName of uniqueProps) {
    report(`Cargando ${propName.replace(/_/g, ' ')}...`);
    const buf = await getPropBuffer(propName);
    const gltf = await loader.parseAsync(buf, '');
    if (!gltf?.scene) {
      throw new Error(`El modelo "${propName}" no contiene una escena válida.`);
    }
    applyFoliageHookIfNeeded(gltf.scene);
    propTemplates.set(propName, gltf.scene);
    completedSteps += 1;
  }

  report('Construyendo el bosque...');

  const setAnisotropy = (q: QualityLevel, maxHardwareAnisotropy = 8): void => {
    const nextAniso = getAnisotropyForQuality(q, maxHardwareAnisotropy);
    for (const tex of trackedTextures) {
      if (tex.anisotropy !== nextAniso) {
        tex.anisotropy = nextAniso;
        tex.needsUpdate = true;
      }
    }
  };

  const dispose = (): void => {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTexs = new Set<THREE.Texture>();

    const disposeMat = (m: THREE.Material) => {
      if (disposedMats.has(m)) return;
      disposedMats.add(m);
      const std = m as THREE.MeshStandardMaterial;
      for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.emissiveMap, std.alphaMap]) {
        if (tex && !disposedTexs.has(tex)) {
          disposedTexs.add(tex);
          tex.dispose();
        }
      }
      m.dispose();
    };

    const disposeRoot = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        if (obj.geometry && !disposedGeos.has(obj.geometry)) {
          disposedGeos.add(obj.geometry);
          obj.geometry.dispose();
        }
        if (Array.isArray(obj.material)) {
          obj.material.forEach(disposeMat);
        } else if (obj.material) {
          disposeMat(obj.material);
        }
      });
    };

    naturalTemplates.forEach(disposeRoot);
    propTemplates.forEach(disposeRoot);
    groundForestTex.dispose();
    groundDirtTex.dispose();
    naturalTemplates.clear();
    naturalParts.clear();
    propTemplates.clear();
    trackedTextures.clear();
  };

  return {
    naturalTemplates,
    naturalParts,
    propTemplates,
    groundForestTex,
    groundDirtTex,
    foliageMaterials,
    setAnisotropy,
    dispose,
  };
}
