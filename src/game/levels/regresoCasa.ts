// No Maúlles: el final. Un portal se abre en el patio de la casa, de dia, y los gatos salen por el. No es jugable.
import * as THREE from 'three';
import { animateCatRig, disposeCharacterRig, type CharacterRig } from '../assets/characterLibrary';

interface Gato { rig: CharacterRig; x: number; sale: number; paso: number; brinco: number }
const ZP = 13.2, ZF = 9.9;
const suave = (a: number, b: number, v: number): number => { const k = THREE.MathUtils.clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

export class RegresoCasa {
  readonly grupo = new THREE.Group();
  t = 0;
  /** ya se puede mostrar la despedida */
  get listo(): boolean { return this.t > 11.5; }
  private gatos: Gato[] = []; private portal = new THREE.Group(); private giro: THREE.Mesh; private luz = new THREE.PointLight(0xc68bff, 0, 9, 1.6);
  private cosas: { dispose(): void }[] = []; private _a = new THREE.Vector3(); private _b = new THREE.Vector3();

  constructor(rigs: CharacterRig[]) {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
    const f = g.createRadialGradient(128, 128, 4, 128, 128, 127); f.addColorStop(0, '#ffffff'); f.addColorStop(0.3, '#e0a6ff'); f.addColorStop(0.75, '#7a35c8'); f.addColorStop(1, '#3a1070'); g.fillStyle = f; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(255,240,255,.6)'; g.lineWidth = 8; for (let i = 0; i < 5; i++) { g.beginPath(); for (let r = 6; r < 126; r += 3) { const a = i * 1.257 + r * 0.045; g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } g.stroke(); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const gd = new THREE.CircleGeometry(1.35, 48), ga = new THREE.TorusGeometry(1.35, 0.09, 12, 56), md = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }), ma = new THREE.MeshStandardMaterial({ color: 0xd9a6ff, emissive: 0xa04cff, emissiveIntensity: 1.6 });
    this.cosas.push(tex, gd, ga, md, ma); this.giro = new THREE.Mesh(gd, md); this.portal.add(this.giro, new THREE.Mesh(ga, ma)); this.portal.position.set(0, 1.35, ZP); this.portal.rotation.y = Math.PI; this.luz.position.set(0, 1.4, ZP - 0.8);
    this.grupo.add(this.portal, this.luz);
    const n = rigs.length;
    rigs.forEach((rig, i) => { rig.root.visible = false; this.grupo.add(rig.root); this.gatos.push({ rig, x: (i - (n - 1) / 2) * 1.25, sale: 1.7 + i * 0.75, paso: 0, brinco: 0 }); });
  }

  update(dt: number, t: number, quieto: boolean, camara: THREE.PerspectiveCamera, sonido: (s: 'sale' | 'cierra' | 'maullido', i: number) => void): void {
    const antes = this.t; this.t += dt; const T = this.t, fin = 1.7 + this.gatos.length * 0.75 + 2.2, en = (v: number): boolean => antes < v && T >= v;
    const abre = suave(0.3, 1.4, T) * (1 - suave(fin, fin + 0.9, T)); this.portal.visible = abre > 0.01; this.portal.scale.setScalar(Math.max(0.01, abre)); this.luz.intensity = 5 * abre; if (!quieto) this.giro.rotation.z -= dt * 1.4;
    if (en(fin)) sonido('cierra', 0);
    this.gatos.forEach((q, i) => {
      if (en(q.sale)) sonido('sale', i);
      if (en(fin + 1.6 + i * 0.35)) sonido('maullido', i);
      const k = THREE.MathUtils.clamp((T - q.sale) / 2.1, 0, 1), anda = k > 0 && k < 1, r = q.rig.root; r.visible = T > q.sale;
      const s = suave(0, 1, k), x = q.x * suave(0.1, 1, k), z = THREE.MathUtils.lerp(ZP - 0.15, ZF + Math.abs(q.x) * 0.22, s);
      // Al salir caen con un brinquito; al final celebran
      const cae = k < 0.24 ? Math.sin((k / 0.24) * Math.PI) * 0.42 : 0, f = T - (fin + 1.6 + i * 0.35), feliz = !quieto && f > 0 && f < 2.6 ? Math.abs(Math.sin(f * 5.2)) * 0.26 * (1 - f / 2.6) : 0;
      const gira = anda ? Math.atan2(q.x * 0.6, -(ZP - ZF)) : Math.PI + Math.sin(t * 0.6 + i) * 0.12; r.position.set(x, cae + feliz, z); r.rotation.y += Math.atan2(Math.sin(gira - r.rotation.y), Math.cos(gira - r.rotation.y)) * Math.min(1, dt * 7);
      if (anda) q.paso += dt * 7.5;
      animateCatRig(q.rig, { dt, elapsed: t + i, animPhase: q.paso, moveMag: anda ? 0.8 : 0, isSprinting: false, postura: 'de_pie', crouchWeight: 0, proneWeight: 0, aplastado: 0, dangerLevel: 0, holdingFlashlight: false, flashlightOn: false, flashlightFocused: false, aimTwistYaw: 0, aimPitch: 0, walkBackward: false });
    });
    // Toma 1: de frente al portal, sobre el agua. Toma 2: detras de ellos, sube y se ve la casa.
    const corte = fin + 0.5, vert = camara.aspect < 0.8 ? 1.7 : 1;
    if (T < corte) { const k = quieto ? 0 : suave(0, corte, T); this._a.set(1.9 - k * 1.1, 1.25 + k * 0.25, ZF - 5.4 * vert + k * 0.7); this._b.set(0, 1.05, ZF + 1.4); }
    else { const k = quieto ? 1 : suave(corte, corte + 11, T); this._a.set(-1.7 + k * 1.2, 1.55 + k * 2.5, ZF + 4.6 * vert + k * 1.5); this._b.set(0, 1.35 - k * 0.1, ZF - 9 - k * 6); }
    camara.position.copy(this._a); camara.lookAt(this._b); camara.updateMatrixWorld(true);
  }
  dispose(): void { this.grupo.removeFromParent(); for (const q of this.gatos) disposeCharacterRig(q.rig); for (const c of this.cosas) c.dispose(); this.gatos = []; }
}
