// No Maúlles: dibuja las pistolas de agua: las que estan en el piso, las que lleva cada gato y lo que sale de ellas.
import * as THREE from 'three';
import type { ArmaId, ArmaSuelta } from '../../shared/armas';

interface Portador { tipo: ArmaId; modelo: THREE.Group; usando: boolean; boca: THREE.Vector3; dir: THREE.Vector3; debe: number; visto: number }
interface Gota { p: THREE.Vector3; v: THREE.Vector3; vida: number; de: number; clase: 0 | 2; tam: number }
const MAX = 260;
const COLOR_AGUA = new THREE.Color(0x8fdcff);
const Y = new THREE.Vector3(0, 1, 0);

export class ArmasVista {
  readonly grupo = new THREE.Group();
  private sueltas = new Map<string, { tipo: ArmaId; m: THREE.Group; aro: THREE.Mesh; y: number }>();
  private portadores = new Map<string, Portador>();
  private gotas: Gota[] = [];
  private malla: THREE.InstancedMesh;
  private geos = new Set<THREE.BufferGeometry>(); private mats = new Map<string, THREE.Material>();
  private cuadro = 0;
  private _m = new THREE.Matrix4(); private _q = new THREE.Quaternion(); private _s = new THREE.Vector3(); private _v = new THREE.Vector3(); private _c = new THREE.Color(); private _z = new THREE.Vector3(0, 0, 1);

  constructor() {
    this.grupo.name = 'armas_juguete';
    const g = new THREE.IcosahedronGeometry(1, 0); this.geos.add(g);
    const m = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false }); this.mats.set('gota', m);
    this.malla = new THREE.InstancedMesh(g, m, MAX); this.malla.frustumCulled = false; this.malla.count = 0; this.malla.setColorAt(0, COLOR_AGUA); this.grupo.add(this.malla);
  }

  private mat(color: number, p: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
    const k = `${color}${JSON.stringify(p)}`; let m = this.mats.get(k) as THREE.MeshStandardMaterial | undefined;
    if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.42, emissive: color, emissiveIntensity: 0.12, ...p }); this.mats.set(k, m); }
    return m;
  }
  /** Juguetes gordos y de colores. El frente mira a +Z. */
  private modelo(): THREE.Group {
    const g = new THREE.Group();
    const pon = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, rz = 0): THREE.Mesh => { this.geos.add(geo); const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); g.add(o); return o; };
    const naranja = this.mat(0xff7a2f), verde = this.mat(0x37c98b), amarillo = this.mat(0xffd23f), agua = this.mat(0x58c4f5, { transparent: true, opacity: 0.72, roughness: 0.12 });
    pon(new THREE.CapsuleGeometry(0.075, 0.24, 5, 14), naranja, 0, 0, 0.02, Math.PI / 2); // cuerpo
    pon(new THREE.SphereGeometry(0.115, 18, 14), agua, 0, 0.135, -0.02); pon(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 12), amarillo, 0, 0.255, -0.02); // tanque y tapa
    pon(new THREE.CylinderGeometry(0.045, 0.06, 0.09, 14), verde, 0, 0, 0.25, Math.PI / 2); pon(new THREE.TorusGeometry(0.043, 0.016, 8, 18), amarillo, 0, 0, 0.3);
    pon(new THREE.CapsuleGeometry(0.042, 0.1, 4, 10), verde, 0, -0.13, -0.08, 0.3);
    for (const x of [-1, 1]) pon(new THREE.SphereGeometry(0.022, 10, 8), amarillo, x * 0.072, 0.02, 0.1);
    g.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
    return g;
  }

  ponerSueltas(l: ArmaSuelta[]): void {
    const vivas = new Set(l.map((a) => a.id));
    for (const [id, s] of this.sueltas) if (!vivas.has(id)) { s.m.removeFromParent(); s.aro.removeFromParent(); this.sueltas.delete(id); }
    for (const a of l) {
      let s = this.sueltas.get(a.id);
      if (!s) {
        const geo = new THREE.TorusGeometry(0.42, 0.022, 6, 36); this.geos.add(geo); geo.rotateX(Math.PI / 2);
        const aro = new THREE.Mesh(geo, this.mat(0xffc933, { emissiveIntensity: 1.4 })); s = { tipo: a.tipo, m: this.modelo(), aro, y: a.y }; s.m.scale.setScalar(1.5); this.grupo.add(s.m, aro); this.sueltas.set(a.id, s);
      }
      s.y = a.y; s.m.position.set(a.x, a.y + 0.7, a.z); s.aro.position.set(a.x, a.y + 0.05, a.z);
    }
  }

  /** Cada cuadro, por cada gato que lleva algo. mano: donde va el juguete. */
  portar(id: string, tipo: ArmaId, usando: boolean, mano: THREE.Vector3, dir: THREE.Vector3, visible = true): void {
    let p = this.portadores.get(id);
    if (p && p.tipo !== tipo) { this.quitar(id); p = undefined; }
    if (!p) { p = { tipo, modelo: this.modelo(), usando, boca: new THREE.Vector3(), dir: new THREE.Vector3(), debe: 0, visto: 0 }; this.grupo.add(p.modelo); this.portadores.set(id, p); }
    p.usando = usando; p.visto = this.cuadro; p.dir.copy(dir).normalize();
    p.modelo.visible = visible; p.modelo.position.copy(mano); p.modelo.quaternion.setFromUnitVectors(this._z, p.dir);
    // sin ladearse: solo gira a lo ancho y sube o baja
    p.modelo.quaternion.setFromEuler(new THREE.Euler(-Math.asin(THREE.MathUtils.clamp(p.dir.y, -1, 1)), Math.atan2(p.dir.x, p.dir.z), 0, 'YXZ'));
    p.boca.copy(mano).addScaledVector(p.dir, 0.32);
  }
  private quitar(id: string): void { this.portadores.get(id)?.modelo.removeFromParent(); this.portadores.delete(id); }

  /** Explosion suave de motas: un monstruo se deshizo.  */
  nube(x: number, y: number, z: number, color: number): void {
    for (let i = 0; i < 46; i++) { const a = Math.random() * 6.283, r = Math.random() * 0.6; this.gotas.push({ p: new THREE.Vector3(x + Math.cos(a) * r, y + 0.3 + Math.random() * 1.2, z + Math.sin(a) * r), v: new THREE.Vector3(Math.cos(a) * 1.3, 0.6 + Math.random() * 1.6, Math.sin(a) * 1.3), vida: 1.1, de: 1.1, clase: 2, tam: 0.05 + Math.random() * 0.09 }); }
    this.colorNube.set(color);
  }
  private colorNube = new THREE.Color(0x6b5a86);

  update(dt: number, t: number, quieto: boolean): void {
    for (const s of this.sueltas.values()) { s.m.rotation.y = quieto ? 0.6 : t * 1.1; s.m.position.y = s.y + 0.7 + (quieto ? 0 : Math.sin(t * 2) * 0.05); }
    for (const [id, p] of this.portadores) {
      if (p.visto < this.cuadro) { this.quitar(id); continue; }
      if (!p.usando) continue;
      p.debe += dt * 95;
      while (p.debe >= 1) {
        p.debe--; if (this.gotas.length > MAX - 4) this.gotas.shift();
        const ruido = (k: number): number => (Math.random() - 0.5) * k;
        this.gotas.push({ p: p.boca.clone(), v: p.dir.clone().multiplyScalar(11.5).add(this._v.set(ruido(1), ruido(1) + 2.1, ruido(1))), vida: 0.95, de: 0.95, clase: 0, tam: 0.045 + Math.random() * 0.04 });
      }
    }
    this.cuadro++;
    let n = 0;
    for (let i = this.gotas.length - 1; i >= 0; i--) {
      const g = this.gotas[i]; g.vida -= dt; if (g.vida <= 0) { this.gotas.splice(i, 1); continue; }
      g.v.y -= (g.clase === 0 ? 6 : 1.4) * dt; if (g.clase === 2) g.v.multiplyScalar(1 - dt * 1.6);
      g.p.addScaledVector(g.v, dt);
      if (n >= MAX) continue;
      const f = g.vida / g.de, s = g.tam * (g.clase === 2 ? 0.4 + f : 1);
      if (g.clase === 0) { this._q.setFromUnitVectors(Y, this._v.copy(g.v).normalize()); this._s.set(s, s * 2.6, s); } else { this._q.identity(); this._s.setScalar(s); }
      this.malla.setMatrixAt(n, this._m.compose(g.p, this._q, this._s));
      this.malla.setColorAt(n, this._c.copy(g.clase === 0 ? COLOR_AGUA : this.colorNube)); n++;
    }
    this.malla.count = n; this.malla.instanceMatrix.needsUpdate = true; if (this.malla.instanceColor) this.malla.instanceColor.needsUpdate = true;
  }

  limpiar(): void { this.ponerSueltas([]); for (const id of [...this.portadores.keys()]) this.quitar(id); this.gotas.length = 0; this.malla.count = 0; }
  dispose(): void { this.limpiar(); this.grupo.removeFromParent(); this.malla.dispose(); for (const g of this.geos) g.dispose(); for (const m of this.mats.values()) m.dispose(); }
}
