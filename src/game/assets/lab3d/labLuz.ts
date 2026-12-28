// Umbral 84: luz calculada del laboratorio. Tres canales que el juego sube o baja sin costo: lamparas, emergencia roja y portal.
// El edificio trae la luz en el atributo de vertice "_luz". Los props instanciados la reciben en el atributo de instancia "aLuz" (ObjetoLab.luz).
import * as THREE from 'three';

export const luzLab = {
  uLampara: { value: new THREE.Color(0.02, 0.022, 0.023) },
  uRoja: { value: new THREE.Color(0.3, 0.028, 0.018) },
  uPortal: { value: new THREE.Color(0.17, 0.022, 0.062) },
  /** ajuste general: subir o bajar segun la exposicion del juego */
  uFuerza: { value: 1 },
};
/** 0 = sin energia, 1 = planta encendida. Llamar cada cuadro durante la transicion. pulso: 0 a 1, latido lento de la emergencia y el portal. */
export function ponerEnergia(k: number, pulso = 0.5): void {
  const p = 0.85 + pulso * 0.3, r = p * (1 - 0.6 * k);
  luzLab.uLampara.value.setRGB(0.012 + 0.14 * k, 0.013 + 0.148 * k, 0.014 + 0.13 * k);
  luzLab.uRoja.value.setRGB(0.3 * r, 0.028 * r, 0.018 * r);
  luzLab.uPortal.value.setRGB(0.17 * p, 0.022 * p, 0.062 * p);
}
/** Una vez por material. "edificio": nodos de edificio.glb. "instancia": InstancedMesh de props con aLuz (InstancedBufferAttribute de 3 valores). */
export function prepararMaterialLab(m: THREE.MeshStandardMaterial, modo: 'edificio' | 'instancia'): void {
  if (m.userData.luzLab) return;
  m.userData.luzLab = modo;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, luzLab);
    const attr = modo === 'edificio' ? 'attribute vec3 _luz;' : 'attribute vec3 aLuz;';
    const pone = modo === 'edificio' ? 'vLuzLab = _luz * _luz * 4.0;' : 'vLuzLab = aLuz;';
    s.vertexShader = `${attr}\nvarying vec3 vLuzLab;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\n${pone}`);
    s.fragmentShader = `varying vec3 vLuzLab;\nuniform vec3 uLampara, uRoja, uPortal;\nuniform float uFuerza;\n${s.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (1.0 - metalnessFactor * 0.75) * (vLuzLab.x * uLampara + vLuzLab.y * uRoja + vLuzLab.z * uPortal) * uFuerza;',
    );
  };
  m.customProgramCacheKey = () => `lab-${modo}`;
  m.needsUpdate = true;
}
