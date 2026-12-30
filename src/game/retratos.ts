import * as THREE from 'three';
import type { CatModelId } from './characters';
import { conLuzCompleta } from './sombreadoLigero';
import { animateCatRig, resetCharacterRigPose, type CharacterLibrary, type CharacterRig } from './assets/characterLibrary';

// Fotos del modelo 3D de cada gato: para escogerlo en la sala y para los iconos de las posturas.
export type PoseRetrato = 'frente' | 'cara' | 'de_pie' | 'agachado' | 'acostado' | 'salto';

const LADO = 224;
const guardados = new Map<string, string>();
let sacar: ((gato: CatModelId, pose: PoseRetrato) => string) | null = null;

/** Imagen lista para un <img>, o null si el juego todavia no ha cargado los modelos. */
export function retrato(gato: CatModelId, pose: PoseRetrato): string | null {
  const k = `${gato}:${pose}`, ya = guardados.get(k);
  if (ya) return ya;
  if (!sacar) return null;
  try {
    const url = sacar(gato, pose);
    guardados.set(k, url);
    return url;
  } catch { return null; }
}

function posar(rig: CharacterRig, pose: PoseRetrato): void {
  resetCharacterRigPose(rig);
  const postura = pose === 'agachado' ? 'agachado' : pose === 'acostado' ? 'acostado' : 'de_pie';
  animateCatRig(rig, {
    dt: 1, elapsed: 0.4, animPhase: postura === 'agachado' ? 0.9 : 0.5, moveMag: postura === 'agachado' ? 0.7 : 0, isSprinting: false, postura,
    dangerLevel: 0, holdingFlashlight: false, flashlightOn: false, flashlightFocused: false,
  });
  if (pose === 'salto') {
    rig.leftArm.rotation.x -= 2.5; rig.rightArm.rotation.x -= 2.1;
    rig.leftLeg.rotation.x -= 0.75; rig.rightLeg.rotation.x += 0.7;
    rig.tail.rotation.x -= 0.5;
    rig.root.rotation.x = 0.16;
  }
}

/** El motor lo llama una vez, cuando ya hay renderizador y modelos. */
export function prepararRetratos(renderer: THREE.WebGLRenderer, library: CharacterLibrary, sombra: THREE.Texture): () => void {
  const escena = new THREE.Scene(), camara = new THREE.PerspectiveCamera(26, 1, 0.1, 30);
  const sol = new THREE.DirectionalLight(0xfff2dc, 3.4), borde = new THREE.DirectionalLight(0x9fd0ff, 3.2);
  sol.position.set(2.5, 4, 4); borde.position.set(-3, 2.5, -3.5);
  escena.add(sol, borde, new THREE.HemisphereLight(0xeaf2ff, 0x6b5a48, 2.1));
  const blanco = new THREE.WebGLRenderTarget(LADO, LADO, { samples: 4 });
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = LADO;
  const g = lienzo.getContext('2d')!;
  const datos = new Uint8Array(LADO * LADO * 4), foto = g.createImageData(LADO, LADO);
  const caja = new THREE.Box3(), centro = new THREE.Vector3(), tam = new THREE.Vector3(), antesColor = new THREE.Color();
  let rig: CharacterRig | null = null, de: CatModelId | null = null;

  sacar = (gato, pose) => {
    if (!rig || de !== gato) {
      if (rig) escena.remove(rig.root);
      rig = library.createCatRig(gato, sombra, { showFlashlight: false, castShadow: false });
      if (rig.contactShadow) rig.contactShadow.visible = false;
      rig.modelClone.traverse((o) => { if (o instanceof THREE.Mesh) for (const m of [o.material].flat() as THREE.Material[]) conLuzCompleta(m); });
      de = gato;
      escena.add(rig.root);
    }
    rig.root.rotation.set(0, 0, 0);
    posar(rig, pose);
    // De frente para escoger; de lado para que la postura se entienda en pequeno
    rig.root.rotation.y = pose === 'frente' ? 0.35 : pose === 'cara' ? 0.3 : 0.95;
    rig.root.updateMatrixWorld(true);
    caja.setFromObject(pose === 'cara' ? rig.head : rig.modelClone);
    caja.getCenter(centro); caja.getSize(tam);
    const d = (Math.max(tam.x, tam.y) * 0.54) / Math.tan(THREE.MathUtils.degToRad(13));
    camara.position.set(centro.x, centro.y + d * 0.1, centro.z + d + tam.z / 2);
    camara.lookAt(centro);
    camara.updateMatrixWorld(true);

    const rt = renderer.getRenderTarget(), alfa = renderer.getClearAlpha(), limpia = renderer.autoClear;
    renderer.getClearColor(antesColor);
    renderer.setRenderTarget(blanco);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;
    renderer.render(escena, camara);
    renderer.readRenderTargetPixels(blanco, 0, 0, LADO, LADO, datos);
    renderer.setRenderTarget(rt);
    renderer.setClearColor(antesColor, alfa);
    renderer.autoClear = limpia;
    for (let y = 0; y < LADO; y++) for (let x = 0; x < LADO; x++) {
      const a = ((LADO - 1 - y) * LADO + x) * 4, b = (y * LADO + x) * 4, al = datos[a + 3];
      for (let c = 0; c < 3; c++) {
        const v = al ? Math.min(1, datos[a + c] / al) : 0;
        foto.data[b + c] = 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
      }
      foto.data[b + 3] = al;
    }
    g.putImageData(foto, 0, 0);
    return lienzo.toDataURL('image/png');
  };
  return () => { sacar = null; blanco.dispose(); };
}
