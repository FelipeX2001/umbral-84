// No Maúlles: lo que se le agrega al tablero de la subestacion para usarlo con las patas: signos, bombillos, aguja y la palanca grande.
import * as THREE from 'three';
import { TABLERO_LAB } from '../assets/lab3d/labLayout';
import type { EstadoLab } from '../assets/lab3d/labMision';
import { dibujarSigno, lienzo, type Lienzo } from './labDibujos';

const BOMBILLOS = 20;

export class TableroCuchillas {
  readonly grupo = new THREE.Group();
  /** 0 abajo, 1 arriba. labStage las usa para girar las cuchillas del modelo. */
  readonly k = [0, 0, 0, 0, 0];
  private metas = [0, 0, 0, 0, 0];
  private carga = 0; private cargaVista = 0; private lista = false; private saltoHasta = 0; private antes = 0;
  private grande = new THREE.Group(); private kGrande = 0;
  private aguja = new THREE.Group();
  private bombillos: THREE.InstancedMesh;
  private signos: Lienzo | null = null; private claveSignos = '';
  private placas: THREE.MeshStandardMaterial[] = [];
  private aro: THREE.Mesh;
  private geos: THREE.BufferGeometry[] = []; private mats: THREE.Material[] = []; private texs: THREE.Texture[] = [];
  private color = new THREE.Color();

  constructor() {
    const g = this.grupo; g.position.set(TABLERO_LAB.x, TABLERO_LAB.y, TABLERO_LAB.z); g.rotation.y = TABLERO_LAB.yaw;
    const mat = (p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => { const m = new THREE.MeshStandardMaterial(p); this.mats.push(m); return m; };
    const pon = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, en: THREE.Object3D = g): THREE.Mesh => { this.geos.push(geo); const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); en.add(o); return o; };
    const metal = mat({ color: 0x59635f, roughness: 0.62, metalness: 0.45 }), oscuro = mat({ color: 0x1d2322, roughness: 0.7 }), rojo = mat({ color: 0xc23127, roughness: 0.45 }), acero = mat({ color: 0xaab0ad, roughness: 0.35, metalness: 0.8 });
    // Remate con la aguja y los bombillos
    pon(new THREE.BoxGeometry(2, 0.78, 0.3), metal, 0, 2.7, 0.02);
    pon(new THREE.BoxGeometry(1.88, 0.66, 0.02), oscuro, 0, 2.7, 0.175);
    const cara = lienzo(256, 256), c = cara.g; this.texs.push(cara.tex);
    c.fillStyle = '#efe6cd'; c.beginPath(); c.arc(128, 128, 126, 0, 7); c.fill(); c.strokeStyle = c.fillStyle = '#241a1c'; c.lineWidth = 7;
    for (let i = 0; i <= 10; i++) { const a = Math.PI * (1.2 - (i / 10) * 1.4), r = i % 5 ? 92 : 82; c.lineWidth = i % 5 ? 4 : 8; c.beginPath(); c.moveTo(128 + Math.cos(a) * 110, 128 - Math.sin(a) * 110); c.lineTo(128 + Math.cos(a) * r, 128 - Math.sin(a) * r); c.stroke(); }
    c.font = "46px 'Anton', sans-serif"; c.textAlign = 'center'; c.fillText('CARGA', 128, 212); cara.listo();
    pon(new THREE.CircleGeometry(0.28, 32), mat({ map: cara.tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: cara.tex, emissiveIntensity: 0.28 }), -0.62, 2.7, 0.19);
    pon(new THREE.TorusGeometry(0.285, 0.022, 8, 36), acero, -0.62, 2.7, 0.19);
    this.aguja.position.set(-0.62, 2.7, 0.2); g.add(this.aguja);
    pon(new THREE.BoxGeometry(0.016, 0.24, 0.008), rojo, 0, 0.09, 0, this.aguja); pon(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 14).rotateX(Math.PI / 2), oscuro, 0, 0, 0.004, this.aguja);
    const bola = new THREE.SphereGeometry(0.042, 12, 8), bm = new THREE.MeshBasicMaterial({ color: 0xffffff }); this.geos.push(bola); this.mats.push(bm);
    this.bombillos = new THREE.InstancedMesh(bola, bm, BOMBILLOS); this.bombillos.frustumCulled = false;
    const m = new THREE.Matrix4();
    for (let i = 0; i < BOMBILLOS; i++) { const col = i % 10; this.bombillos.setMatrixAt(i, m.makeTranslation(-0.2 + col * 0.108 + (col > 4 ? 0.07 : 0), 2.82 - Math.floor(i / 10) * 0.24, 0.205)); this.bombillos.setColorAt(i, this.color.set(0x2a2318)); }
    g.add(this.bombillos);
    // Placas de los signos
    for (let i = 0; i < 5; i++) { const q = mat({ color: 0xffffff, roughness: 0.75, emissive: 0xffffff, emissiveIntensity: 0.3 }); this.placas.push(q); const geo = new THREE.PlaneGeometry(0.32, 0.32), uv = geo.getAttribute('uv'); for (let j = 0; j < 4; j++) uv.setX(j, (uv.getX(j) + i) / 5); pon(geo, q, TABLERO_LAB.palancas[i], 1.63, 0.232); }
    // La palanca grande, al lado
    const x = TABLERO_LAB.palancas[5];
    pon(new THREE.BoxGeometry(0.42, 1.5, 0.3), metal, x, 1.05, 0.02); pon(new THREE.BoxGeometry(0.1, 0.66, 0.02), oscuro, x, 1.15, 0.175);
    const banda = lienzo(256, 96), b = banda.g; this.texs.push(banda.tex);
    b.fillStyle = '#e8b51f'; b.fillRect(0, 0, 256, 96); b.fillStyle = '#241a1c'; for (let i = -1; i < 9; i++) { b.beginPath(); b.moveTo(i * 36, 0); b.lineTo(i * 36 + 18, 0); b.lineTo(i * 36 - 6, 18); b.lineTo(i * 36 - 24, 18); b.fill(); }
    b.font = "56px 'Anton', sans-serif"; b.textAlign = 'center'; b.fillText('ENTRADA', 128, 82); banda.listo();
    pon(new THREE.PlaneGeometry(0.38, 0.143), mat({ map: banda.tex, roughness: 0.7, emissive: 0xffffff, emissiveMap: banda.tex, emissiveIntensity: 0.25 }), x, 1.66, 0.178);
    this.grande.position.set(x, 1.15, 0.17); g.add(this.grande);
    pon(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 10).rotateX(Math.PI / 2), acero, 0, 0, 0.21, this.grande); pon(new THREE.CapsuleGeometry(0.055, 0.22, 4, 12).rotateZ(Math.PI / 2), rojo, 0, 0, 0.44, this.grande);
    // Aro de la pieza que se va a usar
    const am = new THREE.MeshBasicMaterial({ color: 0xffc933 }); this.mats.push(am); this.aro = pon(new THREE.TorusGeometry(0.17, 0.013, 8, 32), am, 0, 0, 0.3); this.aro.visible = false;
    this.poner(1);
  }

  /** La luz de emergencia no llega hasta alla: el tablero trae la suya, muy suave. */
  aplicar(e: EstadoLab, deUnaVez: boolean): void {
    this.lista = e.etapa !== 'subestacion';
    this.metas = e.cuchillas.map((q) => (q ? 1 : 0)); this.carga = e.carga;
    const clave = e.signos.join();
    if (clave !== this.claveSignos) {
      this.claveSignos = clave;
      this.signos ??= lienzo(1280, 256); const { g } = this.signos;
      e.signos.forEach((s, i) => { g.fillStyle = '#1c1512'; g.fillRect(i * 256, 0, 256, 256); g.fillStyle = '#efe6cd'; g.fillRect(i * 256 + 14, 14, 228, 228); dibujarSigno(g, s, i * 256 + 128, 128, 84, '#241a1c', '#efe6cd'); });
      this.signos.listo(); for (const q of this.placas) { q.map = q.emissiveMap = this.signos.tex; q.needsUpdate = true; }
    }
    if (deUnaVez) { this.metas.forEach((q, i) => { this.k[i] = q; }); this.cargaVista = this.carga; this.kGrande = this.lista ? 1 : 0; this.poner(1); }
  }
  /** Saltaron las cuchillas: chispas cortas y todo apagado. */
  salto(t: number): void { this.saltoHasta = t + 0.7; }
  resaltar(n: number | null): void { this.aro.visible = n !== null; if (n !== null) this.aro.position.set(TABLERO_LAB.palancas[n], n < 5 ? 1.08 : 1.15, n < 5 ? 0.34 : 0.46); }

  /** true si algo se movio y hay que girar las cuchillas del modelo. */
  update(dt: number, t: number, quieto: boolean): boolean {
    let cambio = false;
    this.k.forEach((q, i) => { if (q === this.metas[i]) return; this.k[i] = q + Math.sign(this.metas[i] - q) * Math.min(Math.abs(this.metas[i] - q), dt * 6); cambio = true; });
    const g = this.lista ? 1 : 0; this.kGrande += Math.sign(g - this.kGrande) * Math.min(Math.abs(g - this.kGrande), dt * 4);
    this.cargaVista += (this.carga - this.cargaVista) * Math.min(1, dt * 7);
    this.poner(t < this.saltoHasta ? (quieto ? 0 : Math.floor(t * 5) % 2 ? 0 : 1) : 1, t < this.saltoHasta);
    return cambio;
  }
  private poner(brillo: number, salto = false): void {
    this.grande.rotation.x = THREE.MathUtils.lerp(-0.75, 0.75, this.kGrande);
    this.aguja.rotation.z = THREE.MathUtils.degToRad(126 - (Math.min(this.cargaVista, BOMBILLOS) / BOMBILLOS) * 252);
    const clave = salto ? -1 - brillo : this.lista ? 100 : this.carga;
    if (clave === this.antes) return; this.antes = clave;
    for (let i = 0; i < BOMBILLOS; i++) this.bombillos.setColorAt(i, this.color.set(salto ? (brillo ? 0xd3382f : 0x2a1512) : i < this.carga ? (this.lista ? 0x7bd66a : 0xffd27a) : 0x2a2318));
    this.bombillos.instanceColor!.needsUpdate = true;
  }
  dispose(): void { this.grupo.removeFromParent(); this.bombillos.dispose(); for (const o of [...this.geos, ...this.mats, ...this.texs]) o.dispose(); this.signos?.tex.dispose(); }
}
