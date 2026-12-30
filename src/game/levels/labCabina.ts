// No Maúlles: el cuarto del capturado en el laboratorio. Escena y camara propias. Todo se mira y se toca: corcho, monitor, plano, relojes, grabadora, telefono y palancas.
import { conLuzCompleta } from '../sombreadoLigero';
import * as THREE from 'three';
import { CAMARAS_LAB, PARLANTES, PUERTAS, TELEFONOS, pisoDe } from '../assets/lab3d/labLayout';
import { PUERTAS_CAPTURADO, type AccionLab, type EstadoLab } from '../assets/lab3d/labMision';
import { GUSTO_BASE } from '../../shared/armas';
import type { QualityLevel } from '../types';
import { SIGNOS_TXT, dibujarFrasco, dibujarGato, dibujarSigno, lienzo, type Lienzo } from './labDibujos';

export type ZonaCabina = 'corcho' | 'monitor' | 'plano' | 'relojes' | 'grabadora' | 'botones' | 'sirena' | 'gustos';
export interface SalidaCabina {
  accion: (a: AccionLab) => void;
  camara: (id: string) => void;
  sonido: (s: 'clic' | 'palanca' | 'cinta' | 'nada') => void;
  nota: (n: number, larga: boolean) => void;
  /** un pedacito del tono mientras se gira la perilla */
  tono: (t: number) => void;
}
interface Toque { malla: THREE.Object3D; zona: ZonaCabina | null; /** se puede usar sin acercarse */ directo: boolean; hacer: (uv: THREE.Vector2 | undefined) => void }
interface Zona { centro: THREE.Vector3; normal: THREE.Vector3; ancho: number; alto: number }

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const MANO = "'Patrick Hand', 'Segoe Print', 'Bradley Hand', 'Chalkboard SE', 'Comic Sans MS', cursive";
const TINTA = '#2b2320', ROTULO = "'Anton', sans-serif";
const OJO = V(0, 1.42, 1.15);
/** Hasta donde camina el capturado: de frente lo para el escritorio */
const PASEO = { x: 1.42, z0: -0.36, z1: 3.1 } as const;
const VEL = 1.5;
const DUR_CORTA = 0.34, DUR_LARGA = 1.05, PAUSA = 0.42;
const PISOS_TXT = ['Sótano', 'Piso 1', 'Piso 2', 'Piso 3'];
// Medidas con que se dibujaron los planos (planosLab.ts)
const PPM = 1400 / 82, SEN = Math.sin((58 * Math.PI) / 180);
const px = (x: number): number => 700 + x * PPM, pz = (z: number): number => 444 + (z * SEN + 4.33) * PPM;
/** Lo de afuera del edificio se pinta en el borde del plano. */
const borde = (v: number, max: number): number => Math.max(64, Math.min(max - 90, v));
const CAMARAS = CAMARAS_LAB.map((c) => ({ id: c.id, titulo: c.titulo, piso: c.piso, x: borde(px(c.x + Math.sin(c.yaw) * 1.7), 1400), y: borde(pz(c.z + Math.cos(c.yaw) * 1.7 + 0.6), 888), ang: Math.atan2(Math.cos(c.yaw) * SEN, Math.sin(c.yaw)) }));
const CERRABLES = PUERTAS.filter((p) => PUERTAS_CAPTURADO.includes(p.id)).map((p) => ({ id: p.id, piso: p.piso, x: px(p.x), y: pz(p.z) }));
const BOCINAS_P = PARLANTES.map((p) => ({ id: p.id, titulo: p.titulo, piso: p.piso, x: borde(px(p.x), 1400) + (p.radio > 40 ? 0 : 36), y: borde(pz(p.z), 888) + (p.radio > 40 ? 70 : 0) }));
const FONOS = TELEFONOS.map((t) => ({ id: t.id, piso: pisoDe(t.y), x: px(t.x), y: pz(t.z) }));
export const nombreCamara = (id: string): string => CAMARAS.find((c) => c.id === id)?.titulo ?? '';

const ZONAS: Record<ZonaCabina, Zona> = {
  corcho: { centro: V(-1.74, 1.5, -0.2), normal: V(1, 0, 0), ancho: 1.62, alto: 1.14 },
  monitor: { centro: V(0, 1.53, -1.42), normal: V(0, 0, 1), ancho: 1.42, alto: 0.96 },
  plano: { centro: V(1.74, 1.68, -0.18), normal: V(-1, 0, 0), ancho: 1.72, alto: 0.94 },
  relojes: { centro: V(1.74, 0.93, -0.3), normal: V(-1, 0, 0), ancho: 1.42, alto: 0.46 },
  grabadora: { centro: V(-0.72, 0.86, -1.0), normal: V(0, 0.8, 0.6), ancho: 0.62, alto: 0.46 },
  sirena: { centro: V(0, 0.87, -0.99), normal: V(0, 0.86, 0.51), ancho: 0.5, alto: 0.36 },
  gustos: { centro: V(-1.2, 1.66, -1.57), normal: V(0, 0, 1), ancho: 0.6, alto: 0.84 },
  botones: { centro: V(0.72, 0.9, -1.0), normal: V(0, 0.72, 0.69), ancho: 0.8, alto: 0.52 },
};
const VISTAS = [{ yaw: 1.2, pitch: 0.03 }, { yaw: 0, pitch: -0.03 }, { yaw: -1.2, pitch: -0.02 }] as const;

export class LabCabina {
  readonly escena = new THREE.Scene();
  readonly camara = new THREE.PerspectiveCamera(62, 1, 0.05, 12);
  /** Aqui se dibuja lo que ve la camara de seguridad. */
  readonly pantalla: THREE.WebGLRenderTarget;
  zona: ZonaCabina | null = null;
  private yaw = 0; private pitch = -0.03; private metaYaw = 0; private metaPitch = -0.03;
  /** donde esta parado cuando no mira nada de cerca */
  private pie = OJO.clone(); private paseo: [number, number] = [0, 0]; private zancada = 0;
  private pos = OJO.clone(); private quat = new THREE.Quaternion(); private _m = new THREE.Matrix4(); private _p = new THREE.Vector3(); private _q = new THREE.Quaternion(); private _e = new THREE.Euler(0, 0, 0, 'YXZ');
  private toques: Toque[] = []; private rayo = new THREE.Raycaster();
  private geos = new Set<THREE.BufferGeometry>(); private mats = new Set<THREE.Material>(); private lienzos: Lienzo[] = [];
  private estado: EstadoLab | null = null; private camaraId: string | null = null;
  private corcho: Lienzo; private plano: Lienzo; private guardian: Lienzo; private rotulo: Lienzo; private ruido: Lienzo; private caratulas: Lienzo[] = [];
  private mesaSirena = new THREE.Group(); private cartel!: THREE.Mesh;
  private haySirena(): boolean { return !!this.estado?.capturado?.haySirena; }
  private claves = { gustos: '', corcho: '', plano: '', guardian: '', rotulo: '', caratulas: '' };
  private imagenes: HTMLImageElement[] = []; private piso = 1; private dispuesto = false;
  private agujas: THREE.Group[] = []; private focos: THREE.MeshBasicMaterial[] = [];
  private tubo: THREE.MeshBasicMaterial; private rollos: THREE.Object3D[] = []; private nivel: THREE.MeshBasicMaterial[] = []; private casete: THREE.Object3D;
  private cinta = -1; private cintaDesde = 0; private cintaVa = -1; private tonoVivo = -1;
  private palancaAnillo = new THREE.Group(); private bajada = 0; private palancaLuz = new THREE.Group(); private bajadaLuz = 0; private boton: THREE.Mesh; private hundido = 0;
  private luzAnillo: THREE.MeshBasicMaterial; private luzBoton: THREE.MeshBasicMaterial; private luzPista: THREE.Mesh; private lampara: THREE.PointLight; private brillo: THREE.PointLight;
  private botonesPiso: THREE.MeshStandardMaterial[] = [];
  private etapa = '';
  private tono = 0.5; private parlante = 'parlante_norte'; private perillaSirena = new THREE.Group(); private osc: Lienzo; private tiraP: Lienzo; private hoja: Lienzo; private claveOsc = ''; private luzSirena: THREE.MeshBasicMaterial; private sigTono = 0; private hundidoS = 0; private botonS: THREE.Mesh;

  constructor(calidad: QualityLevel, private salida: SalidaCabina) {
    const E = this.escena, bajo = calidad === 'low';
    this.pantalla = new THREE.WebGLRenderTarget(bajo ? 512 : 896, bajo ? 288 : 504, { type: THREE.HalfFloatType, samples: bajo ? 0 : 2 });
    E.background = new THREE.Color(0x070a0a);
    const mat = (p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => { const m = new THREE.MeshStandardMaterial(p); if (!bajo) conLuzCompleta(m); this.mats.add(m); return m; };
    const plana = (p: THREE.MeshBasicMaterialParameters): THREE.MeshBasicMaterial => { const m = new THREE.MeshBasicMaterial(p); this.mats.add(m); return m; };
    const pon = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, en: THREE.Object3D = E): THREE.Mesh => { this.geos.add(geo); const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = !bajo; en.add(o); return o; };
    const caja = (w: number, h: number, d: number): THREE.BoxGeometry => new THREE.BoxGeometry(w, h, d);
    const lz = (w: number, h: number): Lienzo => { const l = lienzo(w, h, bajo ? 2 : 8); this.lienzos.push(l); return l; };
    let semilla = 7; const azar = (): number => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };
    const textura = (base: string, motas: string[], n: number, tam: number, rx: number, ry: number, extra?: (g: CanvasRenderingContext2D) => void): THREE.Texture => {
      const l = lz(256, 256), g = l.g; g.fillStyle = base; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < n; i++) { g.globalAlpha = 0.08 + azar() * 0.25; g.fillStyle = motas[Math.floor(azar() * motas.length)]; const s = 1 + azar() * tam; g.fillRect(azar() * 256, azar() * 256, s, s * (0.5 + azar())); }
      g.globalAlpha = 1; extra?.(g); l.tex.wrapS = l.tex.wrapT = THREE.RepeatWrapping; l.tex.repeat.set(rx, ry); l.listo(); return l.tex;
    };
    const pared = mat({ map: textura('#4f5d58', ['#3a4642', '#66756f', '#445049', '#6d6350'], 1500, 4, 2, 1.4, (g) => { g.fillStyle = '#39443f'; g.fillRect(0, 0, 256, 3); g.fillRect(0, 0, 3, 256); }), roughness: 0.92 });
    const piso = mat({ map: textura('#3a3f3c', ['#23282a', '#565c56', '#2d3231'], 1200, 6, 3, 3, (g) => { g.fillStyle = '#4b524d'; g.fillRect(0, 0, 128, 128); g.fillRect(128, 128, 128, 128); }), roughness: 0.8 });
    const madera = mat({ map: textura('#6d4a30', ['#4c3220', '#875f3f', '#3b2618'], 500, 4, 2, 1, (g) => { g.strokeStyle = 'rgba(45,27,16,.45)'; for (let i = 0; i < 26; i++) { g.lineWidth = 0.6 + azar() * 2; g.beginPath(); const y = azar() * 256; g.moveTo(0, y); g.bezierCurveTo(80, y + azar() * 14 - 7, 170, y + azar() * 14 - 7, 256, y); g.stroke(); } }), roughness: 0.7 });
    const metal = mat({ color: 0x4d5753, roughness: 0.55, metalness: 0.5 }), oscuro = mat({ color: 0x1b2120, roughness: 0.6 }), acero = mat({ color: 0xb3bab6, roughness: 0.32, metalness: 0.85 }), rojo = mat({ color: 0xbf2d24, roughness: 0.42 }), crema = mat({ color: 0xd9cdae, roughness: 0.7 }), goma = mat({ color: 0x101413, roughness: 0.9 });

    // ---------- cuarto ----------
    const tabla = (w: number, h: number, m: THREE.Material, x: number, y: number, z: number, ry: number, rx = 0): THREE.Mesh => { const o = pon(new THREE.PlaneGeometry(w, h), m, x, y, z); o.rotation.set(rx, ry, 0, 'YXZ'); o.castShadow = false; return o; };
    tabla(3.6, 2.7, pared, 0, 1.35, -1.6, 0); tabla(5.2, 2.7, pared, -1.8, 1.35, 1, Math.PI / 2); tabla(5.2, 2.7, pared, 1.8, 1.35, 1, -Math.PI / 2); tabla(3.6, 2.7, pared, 0, 1.35, 3.6, Math.PI);
    tabla(3.6, 5.2, piso, 0, 0, 1, 0, -Math.PI / 2); tabla(3.6, 5.2, oscuro, 0, 2.7, 1, 0, Math.PI / 2);
    // Al fondo: la puerta con llave, el colchon donde duerme y su plato
    pon(caja(1.12, 2.2, 0.06), oscuro, 0.75, 1.1, 3.57); pon(caja(0.96, 2.06, 0.06), metal, 0.75, 1.04, 3.54); pon(caja(0.34, 0.2, 0.02), plana({ color: 0x0b1110 }), 0.75, 1.62, 3.5);
    for (const x of [0.67, 0.75, 0.83]) pon(caja(0.014, 0.2, 0.014), metal, x, 1.62, 3.485);
    pon(new THREE.SphereGeometry(0.035, 12, 10), rojo, 1.12, 1.02, 3.48);
    pon(caja(0.86, 0.14, 1.5), mat({ map: textura('#8a8470', ['#6b6553', '#a39d86', '#544f40'], 600, 5, 1, 1), roughness: 0.95 }), -1.3, 0.07, 2.75); pon(caja(0.62, 0.1, 0.32), mat({ color: 0xb9b29a, roughness: 0.95 }), -1.3, 0.18, 3.28);
    pon(new THREE.CylinderGeometry(0.11, 0.08, 0.05, 18), mat({ color: 0xb3bab6, roughness: 0.4, metalness: 0.6 }), -0.62, 0.025, 2.3);
    for (const x of [-1.72, 1.42]) pon(new THREE.CylinderGeometry(0.045, 0.045, 2.7, 10), metal, x, 1.35, -1.54);
    pon(new THREE.CylinderGeometry(0.06, 0.06, 3.6, 10).rotateZ(Math.PI / 2), metal, 0, 2.5, -1.5); pon(caja(3.6, 0.12, 0.03), oscuro, 0, 0.06, -1.58);
    // Escritorio
    pon(caja(3.1, 0.06, 0.86), madera, 0, 0.75, -1.15); pon(caja(3.1, 0.12, 0.03), madera, 0, 0.67, -0.75);
    for (const x of [-1.45, 1.45]) pon(caja(0.08, 0.74, 0.74), metal, x, 0.37, -1.15);

    // ---------- monitor ----------
    pon(caja(1.5, 1.02, 0.3), oscuro, 0, 1.52, -1.44); pon(caja(0.6, 0.28, 0.3), metal, 0, 0.9, -1.42);
    pon(caja(1.38, 0.05, 0.05), metal, 0, 1.99, -1.28); pon(caja(1.38, 0.05, 0.05), metal, 0, 1.19, -1.28);
    this.tubo = plana({ color: 0xffffff });
    const vidrio = pon(new THREE.PlaneGeometry(1.33, 0.748), this.tubo, 0, 1.59, -1.285); vidrio.castShadow = false;
    this.ruido = lz(128, 72);
    const rayas = lz(4, 256); for (let i = 0; i < 256; i += 2) { rayas.g.fillStyle = 'rgba(0,0,0,.26)'; rayas.g.fillRect(0, i, 4, 1); } rayas.listo();
    const velo = pon(new THREE.PlaneGeometry(1.33, 0.748), plana({ map: rayas.tex, transparent: true, depthWrite: false }), 0, 1.59, -1.282); velo.castShadow = false;
    this.rotulo = lz(512, 72); const rot = pon(new THREE.PlaneGeometry(0.62, 0.087), plana({ map: this.rotulo.tex }), 0, 1.105, -1.286); rot.castShadow = false;
    const perilla = (x: number, d: number): void => {
      const c = lz(96, 96); c.g.fillStyle = '#efe6cd'; c.g.fillRect(0, 0, 96, 96); c.g.fillStyle = TINTA; c.g.fill(new Path2D(d > 0 ? 'M30 18L74 48L30 78Z' : 'M66 18L22 48L66 78Z')); c.listo();
      pon(caja(0.15, 0.13, 0.05), metal, x, 1.105, -1.27); pon(caja(0.13, 0.11, 0.04), mat({ map: c.tex, roughness: 0.5, emissive: 0xffffff, emissiveMap: c.tex, emissiveIntensity: 0.25 }), x, 1.105, -1.24);
      // Se toca una caja mas grande que el boton: con el dedo no se falla
      const toque = pon(caja(0.36, 0.2, 0.06), plana({ visible: false }), x, 1.1, -1.21); toque.castShadow = false;
      this.toques.push({ malla: toque, zona: 'monitor', directo: true, hacer: () => this.saltarCamara(d) });
    };
    perilla(-0.52, -1); perilla(0.52, 1);
    this.toques.push({ malla: vidrio, zona: 'monitor', directo: false, hacer: () => undefined });

    // ---------- pantallita del Guardian y los sellos ----------
    const chica = new THREE.Group(); chica.position.set(1.17, 1.32, -1.3); chica.rotation.y = -0.5; E.add(chica);
    pon(caja(0.46, 0.5, 0.34), crema, 0, 0, -0.18, chica); this.guardian = lz(320, 352);
    pon(new THREE.PlaneGeometry(0.38, 0.418), plana({ map: this.guardian.tex }), 0, 0, -0.005, chica).castShadow = false; pon(caja(0.3, 0.32, 0.26), metal, 1.17, 0.92, -1.36);

    // ---------- corcho ----------
    pon(caja(0.04, 1.16, 1.64), madera, -1.785, 1.5, -0.2);
    this.corcho = lz(bajo ? 1024 : 1536, bajo ? 716 : 1074);
    const tablero = tabla(1.56, 1.09, mat({ map: this.corcho.tex, roughness: 0.95 }), -1.76, 1.5, -0.2, Math.PI / 2);
    this.toques.push({ malla: tablero, zona: 'corcho', directo: false, hacer: () => undefined });
    // Una lamparita sobre el corcho
    pon(caja(0.16, 0.03, 0.5), metal, -1.7, 2.17, -0.2); pon(caja(0.1, 0.012, 0.44), plana({ color: 0xffe2ae }), -1.7, 2.15, -0.2).castShadow = false;

    // ---------- plano ----------
    pon(caja(0.04, 0.88, 1.34), metal, 1.785, 1.7, -0.32);
    this.plano = lz(1400, 888); const hoja = tabla(1.28, 0.812, mat({ map: this.plano.tex, roughness: 0.85, emissive: 0xffffff, emissiveMap: this.plano.tex, emissiveIntensity: 0.32 }), 1.76, 1.7, -0.32, -Math.PI / 2);
    this.toques.push({ malla: hoja, zona: 'plano', directo: false, hacer: (uv) => uv && this.tocarPlano(uv.x * 1400, (1 - uv.y) * 888) });
    [3, 2, 1, 0].forEach((p, i) => {
      const c = lz(192, 96); c.g.fillStyle = '#efe6cd'; c.g.fillRect(0, 0, 192, 96); c.g.fillStyle = TINTA; c.g.font = `50px ${ROTULO}`; c.g.textAlign = 'center'; c.g.fillText(p ? `PISO ${p}` : 'SÓTANO', 96, 67); c.listo();
      const m = mat({ map: c.tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: c.tex, emissiveIntensity: 0.2 }); this.botonesPiso[p] = m;
      pon(caja(0.05, 0.125, 0.25), metal, 1.78, 2.03 - i * 0.15, 0.5); const b = pon(caja(0.05, 0.1, 0.22), [m, m, metal, metal, metal, metal] as never, 1.765, 2.03 - i * 0.15, 0.5);
      this.toques.push({ malla: b, zona: 'plano', directo: false, hacer: () => { this.piso = p; this.salida.sonido('clic'); this.pintarPlano(); } });
    });
    // Palanca que apaga las luces del piso
    const pl = lz(192, 96); pl.g.fillStyle = '#e8b51f'; pl.g.fillRect(0, 0, 192, 96); pl.g.fillStyle = TINTA; pl.g.font = `38px ${ROTULO}`; pl.g.textAlign = 'center'; pl.g.fillText('APAGAR', 96, 42); pl.g.fillText('EL PISO', 96, 84); pl.listo();
    pon(caja(0.05, 0.27, 0.25), metal, 1.78, 1.385, 0.5); tabla(0.2, 0.1, mat({ map: pl.tex, roughness: 0.7 }), 1.752, 1.46, 0.5, -Math.PI / 2);
    this.palancaLuz.position.set(1.75, 1.35, 0.5); E.add(this.palancaLuz); pon(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 8).rotateZ(Math.PI / 2), acero, -0.06, 0, 0, this.palancaLuz); pon(new THREE.SphereGeometry(0.028, 12, 10), rojo, -0.13, 0, 0, this.palancaLuz);
    const zonaLuz = pon(caja(0.16, 0.24, 0.25), plana({ visible: false }), 1.7, 1.38, 0.5); this.toques.push({ malla: zonaLuz, zona: 'plano', directo: false, hacer: () => { this.bajadaLuz = 1; this.salida.sonido('palanca'); this.salida.accion({ accion: 'apagar_piso', piso: Math.min(2, this.piso) }); } });

    // ---------- relojes de presion ----------
    pon(caja(0.06, 0.46, 1.42), metal, 1.78, 0.93, -0.3);
    for (let i = 0; i < 3; i++) {
      const z = -0.76 + i * 0.46, l = lz(256, 256); this.caratulas.push(l);
      tabla(0.36, 0.36, mat({ map: l.tex, transparent: true, roughness: 0.6, emissive: 0xffffff, emissiveMap: l.tex, emissiveIntensity: 0.3 }), 1.745, 0.95, z, -Math.PI / 2);
      const ar = pon(new THREE.TorusGeometry(0.185, 0.014, 8, 36), acero, 1.742, 0.95, z); ar.rotation.y = -Math.PI / 2;
      const a = new THREE.Group(); a.position.set(1.736, 0.95, z); a.rotation.y = -Math.PI / 2; E.add(a); this.agujas.push(a);
      pon(caja(0.012, 0.15, 0.005), rojo, 0, 0.055, 0, a); pon(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 14).rotateX(Math.PI / 2), oscuro, 0, 0, 0.002, a);
      const f = plana({ color: 0x24302a }); this.focos.push(f); pon(new THREE.SphereGeometry(0.02, 12, 8), f, 1.742, 1.13, z + 0.17).castShadow = false;
    }
    const cajaRelojes = pon(caja(0.08, 0.46, 1.42), plana({ visible: false }), 1.75, 0.93, -0.3); this.toques.push({ malla: cajaRelojes, zona: 'relojes', directo: false, hacer: () => undefined });

    // ---------- grabadora de casete ----------
    const gr = new THREE.Group(); gr.position.set(-0.72, 0.78, -1.02); gr.rotation.y = 0.14; E.add(gr);
    pon(caja(0.5, 0.09, 0.32), oscuro, 0, 0.045, 0, gr); pon(caja(0.47, 0.012, 0.29), metal, 0, 0.094, 0, gr);
    const cas = lz(256, 160), k = cas.g; k.fillStyle = '#e9dfc4'; k.fillRect(0, 0, 256, 160); k.fillStyle = '#b4332f'; k.fillRect(0, 0, 256, 44); k.fillStyle = TINTA; k.font = `30px ${MANO}`; k.textAlign = 'center'; k.fillText('la acústica', 128, 74); k.fillStyle = '#3a2f2a'; k.beginPath(); k.roundRect(48, 88, 160, 54, 26); k.fill(); cas.listo();
    const c = pon(caja(0.25, 0.012, 0.156), mat({ map: cas.tex, roughness: 0.5 }), -0.04, 0.104, -0.045, gr); this.casete = c;
    for (const x of [-0.045, 0.045]) { const r = new THREE.Group(); r.position.set(x, 0.009, 0.032); c.add(r); this.rollos.push(r); pon(new THREE.CylinderGeometry(0.018, 0.018, 0.004, 6), crema, 0, 0, 0, r); pon(caja(0.006, 0.006, 0.032), oscuro, 0, 0.001, 0, r); }
    for (let i = 0; i < 4; i++) { const m = plana({ color: 0x1f2b22 }); this.nivel.push(m); pon(caja(0.022, 0.008, 0.022 + i * 0.026), m, 0.13 + i * 0.03, 0.104, 0.02 - (i * 0.026) / 2, gr).castShadow = false; }
    const tecla = lz(192, 96); tecla.g.fillStyle = '#efe6cd'; tecla.g.fillRect(0, 0, 192, 96); tecla.g.fillStyle = '#b4332f'; tecla.g.fill(new Path2D('M72 18L128 48L72 78Z')); tecla.listo();
    const tm = mat({ map: tecla.tex, roughness: 0.5, emissive: 0xffffff, emissiveMap: tecla.tex, emissiveIntensity: 0.2 });
    pon(caja(0.16, 0.035, 0.07), [crema, crema, tm, crema, crema, crema] as never, -0.04, 0.11, 0.1, gr); for (const x of [-0.17, 0.085]) pon(caja(0.07, 0.03, 0.07), goma, x, 0.108, 0.1, gr);
    const cajaGr = pon(caja(0.54, 0.16, 0.36), plana({ visible: false }), 0, 0.08, 0, gr); this.toques.push({ malla: cajaGr, zona: 'grabadora', directo: false, hacer: () => this.tocarCinta() });

    // ---------- palanca del anillo y boton de los reflectores ----------
    const pn = new THREE.Group(); pn.position.set(0.72, 0.78, -1.02); pn.rotation.y = -0.1; E.add(pn);
    pon(caja(0.68, 0.08, 0.34), metal, 0, 0.04, 0, pn);
    const letrero = (t: string, x: number): void => { const l = lz(256, 64); l.g.fillStyle = '#1b2120'; l.g.fillRect(0, 0, 256, 64); l.g.fillStyle = '#efe6cd'; l.g.font = `42px ${ROTULO}`; l.g.textAlign = 'center'; l.g.fillText(t, 128, 48); l.listo(); const o = pon(new THREE.PlaneGeometry(0.24, 0.06), mat({ map: l.tex, roughness: 0.7, emissive: 0xffffff, emissiveMap: l.tex, emissiveIntensity: 0.3 }), x, 0.082, 0.135, pn); o.rotation.x = -Math.PI / 2; };
    letrero('REFLECTORES', -0.19); letrero('ANILLO', 0.18);
    pon(new THREE.CylinderGeometry(0.085, 0.09, 0.03, 24), oscuro, -0.19, 0.09, -0.02, pn); this.boton = pon(new THREE.CylinderGeometry(0.066, 0.07, 0.05, 24), rojo, -0.19, 0.125, -0.02, pn);
    this.luzBoton = plana({ color: 0x3a1512 }); pon(new THREE.SphereGeometry(0.016, 10, 8), this.luzBoton, -0.07, 0.09, -0.12, pn);
    pon(caja(0.1, 0.03, 0.24), oscuro, 0.18, 0.09, -0.03, pn); this.palancaAnillo.position.set(0.18, 0.09, -0.03); pn.add(this.palancaAnillo);
    pon(new THREE.CylinderGeometry(0.017, 0.017, 0.24, 10), acero, 0, 0.12, 0, this.palancaAnillo); pon(new THREE.CapsuleGeometry(0.032, 0.1, 4, 12).rotateZ(Math.PI / 2), rojo, 0, 0.25, 0, this.palancaAnillo);
    this.luzAnillo = plana({ color: 0x3a1512 }); pon(new THREE.SphereGeometry(0.02, 10, 8), this.luzAnillo, 0.3, 0.095, -0.12, pn);
    const zb = pon(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 12), plana({ visible: false }), -0.19, 0.12, -0.02, pn), za = pon(caja(0.24, 0.42, 0.34), plana({ visible: false }), 0.18, 0.22, -0.03, pn);
    this.toques.push({ malla: zb, zona: 'botones', directo: true, hacer: () => { this.hundido = 1; this.salida.sonido('palanca'); this.salida.accion({ accion: 'cegar' }); } }, { malla: za, zona: 'botones', directo: true, hacer: () => { this.bajada = 1; this.salida.sonido('palanca'); this.salida.accion({ accion: 'anillo' }); } });

    // ---------- telefono y cosas del escritorio ----------
    const tf = new THREE.Group(); tf.position.set(-1.27, 0.78, -1.12); tf.rotation.y = 0.55; E.add(tf);
    pon(caja(0.24, 0.07, 0.22), rojo, 0, 0.035, 0, tf); pon(new THREE.CylinderGeometry(0.06, 0.07, 0.03, 20), crema, 0, 0.08, 0.03, tf); pon(new THREE.CylinderGeometry(0.02, 0.02, 0.034, 12), oscuro, 0, 0.082, 0.03, tf);
    pon(new THREE.CapsuleGeometry(0.024, 0.2, 4, 10).rotateZ(Math.PI / 2), rojo, 0, 0.115, -0.07, tf); for (const x of [-0.11, 0.11]) pon(new THREE.SphereGeometry(0.036, 12, 10), rojo, x, 0.1, -0.07, tf);
    pon(new THREE.CylinderGeometry(0.045, 0.038, 0.1, 18), crema, -0.36, 0.83, -0.83); const asa = pon(new THREE.TorusGeometry(0.028, 0.009, 8, 16), crema, -0.312, 0.83, -0.83); asa.rotation.y = 0.4;
    pon(new THREE.CylinderGeometry(0.039, 0.039, 0.004, 18), mat({ color: 0x3a2114, roughness: 0.3 }), -0.36, 0.884, -0.83);
    const hojas = lz(128, 160); hojas.g.fillStyle = '#e8ddc0'; hojas.g.fillRect(0, 0, 128, 160); hojas.g.strokeStyle = 'rgba(43,35,32,.4)'; for (let i = 0; i < 9; i++) { hojas.g.beginPath(); hojas.g.moveTo(14, 26 + i * 14); hojas.g.lineTo(90 + azar() * 26, 26 + i * 14); hojas.g.stroke(); } hojas.listo();
    const papel = pon(caja(0.2, 0.012, 0.26), mat({ map: hojas.tex, roughness: 0.9 }), 1.28, 0.787, -0.88); papel.rotation.y = -0.4;

    // ---------- sirena: osciloscopio, perilla, parlante y boton ----------
    const si = this.mesaSirena; si.visible = false; si.position.set(0, 0.78, -1.0); E.add(si);
    pon(caja(0.46, 0.09, 0.34), metal, 0, 0.045, 0, si); pon(caja(0.43, 0.01, 0.31), oscuro, 0, 0.094, 0, si);
    const plano2 = (w: number, h: number, l: Lienzo, x: number, z: number): THREE.Mesh => { const o = pon(new THREE.PlaneGeometry(w, h), plana({ map: l.tex }), x, 0.101, z, si); o.rotation.x = -Math.PI / 2; o.castShadow = false; return o; };
    this.osc = lz(384, 192); plano2(0.23, 0.115, this.osc, -0.085, -0.075); pon(new THREE.TorusGeometry(0.006, 0.004, 6, 8), acero, -0.205, 0.1, -0.135, si);
    this.perillaSirena.position.set(0.135, 0.1, -0.075); si.add(this.perillaSirena);
    pon(new THREE.CylinderGeometry(0.058, 0.064, 0.012, 28), acero, 0, 0, 0, this.perillaSirena); pon(new THREE.CylinderGeometry(0.044, 0.048, 0.04, 20), crema, 0, 0.024, 0, this.perillaSirena); pon(caja(0.009, 0.006, 0.036), rojo, 0, 0.046, -0.022, this.perillaSirena);
    this.tiraP = lz(512, 72); plano2(0.25, 0.035, this.tiraP, 0, 0.025);
    const flecha = (x: number, d: number): void => { const c2 = lz(96, 96); c2.g.fillStyle = '#efe6cd'; c2.g.fillRect(0, 0, 96, 96); c2.g.fillStyle = TINTA; c2.g.fill(new Path2D(d > 0 ? 'M30 18L74 48L30 78Z' : 'M66 18L22 48L66 78Z')); c2.listo(); const m = mat({ map: c2.tex, roughness: 0.5, emissive: 0xffffff, emissiveMap: c2.tex, emissiveIntensity: 0.25 }); const b = pon(caja(0.055, 0.02, 0.05), [crema, crema, m, crema, crema, crema] as never, x, 0.106, 0.025, si); this.toques.push({ malla: b, zona: 'sirena', directo: false, hacer: () => this.saltarParlante(d) }); };
    flecha(-0.17, -1); flecha(0.17, 1);
    const bs = lz(256, 80); bs.g.fillStyle = '#c23127'; bs.g.fillRect(0, 0, 256, 80); bs.g.fillStyle = '#fff3d6'; bs.g.font = `54px ${ROTULO}`; bs.g.textAlign = 'center'; bs.g.fillText('SIRENA', 128, 60); bs.listo();
    const bm = mat({ map: bs.tex, roughness: 0.45, emissive: 0xffffff, emissiveMap: bs.tex, emissiveIntensity: 0.25 }); this.botonS = pon(caja(0.24, 0.03, 0.075), [rojo, rojo, bm, rojo, rojo, rojo] as never, 0, 0.112, 0.105, si);
    this.toques.push({ malla: this.botonS, zona: 'sirena', directo: false, hacer: () => { this.hundidoS = 1; this.salida.sonido('palanca'); this.salida.accion({ accion: 'sirena', id: this.parlante, tono: this.tono }); } });
    this.luzSirena = plana({ color: 0x3a1512 }); pon(new THREE.SphereGeometry(0.012, 10, 8), this.luzSirena, 0.17, 0.104, 0.105, si);
    const cs = pon(caja(0.48, 0.12, 0.36), plana({ visible: false }), 0, 0.03, 0, si); this.toques.push({ malla: cs, zona: 'sirena', directo: false, hacer: () => undefined });
    // La hoja con lo que le gusta a cada monstruo
    this.hoja = lz(512, 720); const hg = tabla(0.54, 0.76, mat({ map: this.hoja.tex, roughness: 0.92 }), -1.2, 1.66, -1.585, 0); hg.rotation.z = 0.025; hg.visible = false; this.cartel = hg; this.toques.push({ malla: hg, zona: 'gustos', directo: false, hacer: () => undefined });

    // Luz que titila junto a lo que hay que mirar
    this.luzPista = pon(new THREE.SphereGeometry(0.03, 12, 8), plana({ color: 0xffc933 }), 0, 0, 0); this.luzPista.castShadow = false; this.luzPista.visible = false;

    // ---------- luces ----------
    E.add(new THREE.HemisphereLight(0x9fc0b8, 0x2a2018, 0.85));
    this.lampara = new THREE.PointLight(0xffd6a0, 5.2, 7, 1.7); this.lampara.position.set(-0.5, 2.3, 0.35); this.lampara.castShadow = !bajo; this.lampara.shadow.mapSize.set(512, 512); this.lampara.shadow.bias = -0.004; E.add(this.lampara);
    this.brillo = new THREE.PointLight(0x8fd8c8, 0.9, 3.2, 1.8); this.brillo.position.set(0, 1.5, -0.8); E.add(this.brillo);
    const lf = new THREE.PointLight(0xffd6a0, 2.6, 4.2, 1.6); lf.position.set(0.1, 2.35, 2.5); E.add(lf); pon(caja(0.5, 0.03, 0.12), plana({ color: 0xffe2ae }), 0.1, 2.67, 2.5).castShadow = false;
    const lc = new THREE.PointLight(0xffdca4, 1.5, 2.4, 1.6); lc.position.set(-1.35, 2.05, -0.2); E.add(lc);
    const ld = new THREE.PointLight(0xdfeee0, 1.1, 2.4, 1.6); ld.position.set(1.25, 1.9, -0.1); E.add(ld);
    void import('../../components/lab/planosLab').then((m) => { m.PLANOS_LAB.forEach((s, i) => { const im = new Image(); im.onload = () => { if (!this.dispuesto && i === this.piso) this.pintarPlano(); }; im.src = s; this.imagenes[i] = im; }); });
    this.pintarPlano(); this.pintarRotulo();
    // La letra a mano puede llegar un poco despues
    void document.fonts?.load("40px 'Patrick Hand'").then(() => { if (this.dispuesto) return; this.claves.corcho = this.claves.gustos = ''; if (this.estado?.capturado) this.pintarGustos(); if (this.estado?.capturado) this.pintarCorcho(); }).catch(() => undefined);
  }

  // ---------- estado ----------
  aplicarEstado(e: EstadoLab): void {
    const c = e.capturado; this.estado = e; if (!c) return;
    const etapa = `${e.etapa}${e.energia}`;
    if (etapa !== this.etapa) {
      this.etapa = etapa; this.piso = e.etapa === 'subestacion' || e.etapa === 'carne' ? 1 : e.etapa === 'sellos' && e.energia ? 2 : 0;
      if (e.etapa === 'pelea') { this.irA(null); this.mirarA(1); }
      if (e.etapa !== 'sellos') this.cinta = -1;
    }
    this.mesaSirena.visible = this.cartel.visible = c.haySirena;
    this.casete.visible = !!c.tonos; if (!c.tonos) this.cinta = -1;
    this.pintarCorcho(); this.pintarPlano(); this.pintarGuardian(); this.pintarGustos(); this.luzSirena.color.set(c.sirenaEn > 0 || c.bateria < 15 ? 0x3a1512 : 0x6fe07c);
    const kc = JSON.stringify(c.turbinas?.map((t) => [t.verde, t.lista]) ?? e.turbinas.map((t) => t.lista));
    if (kc !== this.claves.caratulas) { this.claves.caratulas = kc; this.caratulas.forEach((l, i) => this.pintarCaratula(l, i, c.turbinas?.[i].verde ?? null, e.turbinas[i].lista)); }
    this.focos.forEach((f, i) => f.color.set(e.turbinas[i].lista ? 0x6fe07c : e.turbinas[i].girando ? 0xffc933 : 0x24302a));
    this.botonesPiso.forEach((m, p) => { m.emissiveIntensity = p === this.piso ? 0.7 : 0.14; });
    // Donde esta la pista
    const donde: THREE.Vector3 | null = e.etapa === 'subestacion' || e.etapa === 'carne' || c.formula ? V(-1.73, 2.09, 0.55) : c.turbinas ? V(1.72, 1.19, 0.42) : c.tonos ? V(-0.42, 0.9, -0.92) : null;
    this.luzPista.visible = !!donde; if (donde) this.luzPista.position.copy(donde);
  }
  ponerCamara(id: string | null): void { this.camaraId = id; this.tubo.map = id ? this.pantalla.texture : this.ruido.tex; this.tubo.color.setScalar(id ? 1.15 : 0.5); this.tubo.needsUpdate = true; this.pintarRotulo(); this.pintarPlano(); }
  /** Un texto corto de lo que hay en la zona, para lectores de pantalla. */
  leer(): string {
    const e = this.estado, c = e?.capturado; if (!e || !c) return '';
    if (this.zona === 'corcho') {
      if (c.carga) return `La entrada pide ${c.carga.pide} bombillos. ${[...e.signos.keys()].map((i) => `${SIGNOS_TXT[e.signos[i]]}, ${c.carga!.aportan[i]}`).join('; ')}.`;
      if (c.ficha) return `Carné correcto: pelaje ${c.ficha.pelaje}, ojos ${c.ficha.ojos}, ${c.ficha.sena}.`;
      if (c.formula) return `Mezcla en orden: ${c.formula.join(', ')}.`;
    }
    if (this.zona === 'monitor') return this.camaraId ? `Cámara de ${nombreCamara(this.camaraId)}` : 'Monitor sin señal';
    if (this.zona === 'sirena') return `Sirena en ${BOCINAS_P.find((p) => p.id === this.parlante)?.titulo ?? ''}, tono ${Math.round(this.tono * 100)}`;
    if (this.zona === 'gustos' && c.gustos) return `Tonos: lobo ${Math.round(c.gustos.lobo * 100)}, fantasma ${Math.round(c.gustos.fantasma * 100)}, imitador ${Math.round(c.gustos.imitador * 100)}`;
    if (this.zona === 'plano') return `Plano del ${PISOS_TXT[this.piso]}`;
    return '';
  }

  // ---------- manejo ----------
  girar(dx: number, dy: number): void { if (this.zona === 'sirena') { this.ponerTono(this.tono + (dx - dy) * 0.55); return; } if (this.zona) return; this.metaYaw += dx; this.metaPitch = THREE.MathUtils.clamp(this.metaPitch + dy, -0.75, 0.55); }
  mirarA(i: number): void { this.zona = null; const v = VISTAS[THREE.MathUtils.clamp(i, 0, 2)]; this.metaYaw = v.yaw; this.metaPitch = v.pitch; }
  /** -1 izquierda, 1 derecha */
  voltear(d: number): void { if (this.zona === 'sirena') { this.ponerTono(this.tono + d * 0.025); return; } this.zona = null; this.metaYaw = (Math.round(this.metaYaw / 1.2) - d) * 1.2; this.metaPitch = -0.02; }
  /** Palanca o teclas, de -1 a 1. Caminar lo aleja de lo que este mirando. */
  caminar(x: number, y: number): void { this.paseo = [x, y]; if (this.zona && Math.hypot(x, y) > 0.3) this.irA(null); }
  caminando(): boolean { return Math.hypot(...this.paseo) > 0.12; }
  irA(z: ZonaCabina | null): void {
    if ((z === 'sirena' || z === 'gustos') && !this.haySirena()) return;
    this.zona = z; if (!z) return;
    const c = ZONAS[z].centro, o = this.pie; this.metaYaw = Math.atan2(-(c.x - o.x), -(c.z - o.z)); this.metaPitch = THREE.MathUtils.clamp(Math.atan2(c.y - o.y, Math.hypot(c.x - o.x, c.z - o.z)), -0.75, 0.55);
  }
  /** x, y entre -1 y 1. */
  tocar(x: number, y: number): void {
    this.rayo.setFromCamera(new THREE.Vector2(x, y), this.camara);
    const golpes = this.rayo.intersectObjects(this.toques.filter((t) => this.haySirena() || (t.zona !== 'sirena' && t.zona !== 'gustos')).map((t) => t.malla), false);
    for (const h of golpes) {
      const t = this.toques.find((q) => q.malla === h.object)!;
      if (t.directo || (t.zona && t.zona === this.zona)) { t.hacer(h.uv); return; }
      this.irA(t.zona); return;
    }
    if (this.zona) this.irA(null);
  }
  private ponerTono(t: number): void { this.tono = THREE.MathUtils.clamp(t, 0, 1); const a = performance.now(); if (a > this.sigTono) { this.sigTono = a + 260; this.salida.tono(this.tono); } }
  private saltarParlante(d: number): void { this.salida.sonido('clic'); const i = BOCINAS_P.findIndex((p) => p.id === this.parlante); const p = BOCINAS_P[(i + d + BOCINAS_P.length) % BOCINAS_P.length]; this.parlante = p.id; this.piso = p.piso; this.pintarPlano(); }
  /** -1 la camara anterior, 1 la siguiente */
  saltarCamara(d: number): void { this.salida.sonido('clic'); const i = CAMARAS.findIndex((c) => c.id === this.camaraId); this.salida.camara(CAMARAS[i < 0 ? 0 : (i + d + CAMARAS.length) % CAMARAS.length].id); }
  private tocarPlano(x: number, y: number): void {
    const e = this.estado; if (!e) return;
    let mejor: (() => void) | null = null, menor = 62;
    const prueba = (q: { piso: number; x: number; y: number }, hacer: () => void): void => { const d = Math.hypot(q.x - x, q.y - y); if (q.piso === this.piso && d < menor) { menor = d; mejor = hacer; } };
    for (const q of CAMARAS) prueba(q, () => { this.salida.camara(q.id); });
    if (this.haySirena()) for (const q of BOCINAS_P) prueba(q, () => { this.salida.sonido('clic'); this.parlante = q.id; this.pintarPlano(); });
    for (const q of FONOS) prueba(q, () => { this.salida.sonido('clic'); this.salida.accion({ accion: 'telefono', id: q.id }); });
    for (const q of CERRABLES) prueba(q, () => { this.salida.sonido('clic'); this.salida.accion({ accion: 'cerrar_puerta', id: q.id }); });
    (mejor as (() => void) | null)?.();
  }
  private tocarCinta(): void { this.salida.sonido('clic'); if (!this.estado?.capturado?.tonos) { this.salida.sonido('nada'); return; } if (this.cinta >= 0) { this.cinta = -1; return; } this.cinta = 0; this.cintaDesde = performance.now(); this.cintaVa = -1; this.salida.sonido('cinta'); }

  // ---------- cada cuadro ----------
  update(dt: number, t: number, quieto: boolean, aspecto: number): void {
    const cam = this.camara;
    if (Math.abs(cam.aspect - aspecto) > 0.001) { cam.aspect = aspecto; cam.fov = aspecto < 1 ? 74 : aspecto < 1.6 ? 66 : 58; cam.updateProjectionMatrix(); }
    const a = quieto ? 1 : 1 - Math.exp(-dt * 9);
    // Siempre gira por el lado corto
    while (this.metaYaw - this.yaw > Math.PI) this.yaw += Math.PI * 2;
    while (this.metaYaw - this.yaw < -Math.PI) this.yaw -= Math.PI * 2;
    this.andar(dt);
    this.yaw += (this.metaYaw - this.yaw) * a; this.pitch += (this.metaPitch - this.pitch) * a;
    if (this.zona) {
      const z = ZONAS[this.zona], tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), d = Math.max(z.alto / 2 / tan, z.ancho / 2 / (tan * cam.aspect)) * (cam.aspect > 1.2 ? 1.2 : 1.06);
      this._p.copy(z.centro).addScaledVector(z.normal, d); this._m.lookAt(this._p, z.centro, cam.up); this._q.setFromRotationMatrix(this._m);
    } else { this._p.copy(this.pie); if (!quieto) this._p.y += this.caminando() ? Math.sin(this.zancada * 7) * 0.014 : Math.sin(t * 1.3) * 0.004; this._q.setFromEuler(this._e.set(this.pitch, this.yaw, 0)); }
    this.pos.lerp(this._p, a); this.quat.slerp(this._q, a); cam.position.copy(this.pos); cam.quaternion.copy(this.quat);
    // Agujas de presion
    const e = this.estado, c = e?.capturado;
    this.agujas.forEach((g, i) => { const v = c?.turbinas?.[i].aguja ?? (e?.turbinas[i].lista ? 0.5 : 0); const m = THREE.MathUtils.degToRad(120 - v * 240); g.rotation.z += (m - g.rotation.z) * Math.min(1, dt * 14); });
    // Palancas y boton
    const vuelve = (k: number): number => Math.max(0, k - dt * 1.6), curva = (k: number): number => Math.min(1, k * 1.4);
    this.bajada = vuelve(this.bajada); this.bajadaLuz = vuelve(this.bajadaLuz); this.hundido = vuelve(this.hundido);
    this.hundidoS = vuelve(this.hundidoS); this.botonS.position.y = 0.112 - curva(this.hundidoS) * 0.014; this.perillaSirena.rotation.y = 2.3 - this.tono * 4.6;
    this.pintarOsc(quieto ? 0 : t);
    this.palancaAnillo.rotation.x = -0.6 + curva(this.bajada) * 1.25; this.palancaLuz.rotation.z = -0.5 + curva(this.bajadaLuz) * 1; this.boton.position.y = 0.125 - curva(this.hundido) * 0.026;
    const pulso = quieto ? 1 : 0.5 + 0.5 * Math.sin(t * 6), caido = e?.guardian.estado === 'aturdido' && e.etapa === 'pelea', listo = e?.etapa === 'pelea' && !caido && c?.cegarEn === 0;
    this.luzAnillo.color.set(0x3a1512).lerp(new THREE.Color(0xffc933), caido ? 0.35 + 0.65 * pulso : 0); this.luzBoton.color.set(listo ? 0x6fe07c : 0x3a1512);
    this.luzPista.scale.setScalar(quieto ? 1 : 0.75 + 0.35 * pulso);
    // Cinta
    const tonos = c?.tonos;
    if (this.cinta >= 0 && tonos) {
      // Con el reloj real: la melodia suena igual aunque el celular vaya lento
      this.cinta = (performance.now() - this.cintaDesde) / 1000; let ini = 0.6, viva = -1; const total = tonos.reduce((s, q) => s + (q.larga ? DUR_LARGA : DUR_CORTA) + PAUSA, 0.6);
      tonos.forEach((q, i) => { const d = q.larga ? DUR_LARGA : DUR_CORTA; if (this.cinta >= ini && i > this.cintaVa) { this.cintaVa = i; if (this.cinta < ini + d) this.salida.nota(q.nota, q.larga); } if (this.cinta >= ini && this.cinta < ini + d) viva = q.nota; ini += d + PAUSA; });
      this.tonoVivo = viva; if (this.cinta > total) { this.cinta = -1; this.salida.sonido('clic'); }
      if (!quieto) for (const r of this.rollos) r.rotation.y -= dt * 4;
    } else this.tonoVivo = -1;
    this.nivel.forEach((m, i) => m.color.set(i <= this.tonoVivo ? (i === 3 ? 0xff7a4d : 0x8ff08a) : 0x1f2b22));
    if (!this.camaraId && !quieto && Math.floor(t * 10) !== Math.floor((t - dt) * 10)) this.pintarRuido();
  }
  private andar(dt: number): void {
    if (this.zona || !this.caminando()) return;
    const [x, y] = this.paseo, s = Math.sin(this.yaw), c = Math.cos(this.yaw), v = VEL * dt, p = this.pie, a = p.x, b = p.z;
    p.x = THREE.MathUtils.clamp(p.x + (c * x - s * y) * v, -PASEO.x, PASEO.x);
    p.z = THREE.MathUtils.clamp(p.z + (-s * x - c * y) * v, PASEO.z0, PASEO.z1);
    this.zancada += Math.hypot(p.x - a, p.z - b);
  }
  private pintarRuido(): void { const { g } = this.ruido, d = g.createImageData(128, 72); for (let i = 0; i < d.data.length; i += 4) { const v = 20 + Math.random() * 90; d.data[i] = v * 0.8; d.data[i + 1] = v; d.data[i + 2] = v * 0.92; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); this.ruido.listo(); }

  // ---------- dibujos ----------
  /** La misma onda en el osciloscopio y en la hoja: mas picos, mas agudo. */
  private onda(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, tono: number, fase: number): void { const n = 1.5 + tono * 9; g.beginPath(); for (let i = 0; i <= 120; i++) { const u = i / 120, v = y - Math.sin(u * n * 6.283 + fase) * h * 0.5; if (i) g.lineTo(x + u * w, v); else g.moveTo(x, v); } g.stroke(); }
  private pintarOsc(t: number): void {
    const k = `${this.tono.toFixed(3)}${Math.floor(t * 12)}${this.parlante}`; if (k === this.claveOsc) return;
    if (!this.claveOsc.endsWith(this.parlante)) { const { g } = this.tiraP; g.fillStyle = '#0e1614'; g.fillRect(0, 0, 512, 72); g.fillStyle = '#ffc933'; g.font = `44px ${ROTULO}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((BOCINAS_P.find((p) => p.id === this.parlante)?.titulo ?? '').toUpperCase(), 256, 38, 490); this.tiraP.listo(); }
    this.claveOsc = k; const { g } = this.osc; g.fillStyle = '#06140e'; g.fillRect(0, 0, 384, 192); g.strokeStyle = 'rgba(110,230,160,.18)'; g.lineWidth = 2; for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(i * 48, 0); g.lineTo(i * 48, 192); g.stroke(); if (i < 4) { g.beginPath(); g.moveTo(0, i * 48); g.lineTo(384, i * 48); g.stroke(); } }
    g.strokeStyle = '#8dffb4'; g.lineWidth = 7; g.lineJoin = 'round'; this.onda(g, 10, 96, 364, 120, this.tono, -t * 3); this.osc.listo();
  }
  private pintarGustos(): void {
    const q = this.estado!.capturado!.gustos ?? GUSTO_BASE, k = JSON.stringify(q); if (k === this.claves.gustos) return; this.claves.gustos = k;
    const { g } = this.hoja; g.fillStyle = '#efe6cd'; g.fillRect(0, 0, 512, 720); g.fillStyle = 'rgba(232,214,160,1)'; g.fillRect(196, 0, 120, 34); g.fillStyle = TINTA; g.font = `46px ${MANO}`; g.textAlign = 'center'; g.fillText('El silbido que siguen', 256, 88);
    const lobo = 'M-46 20L-40 -40L-18 -16H18L40 -40L46 20L20 34L0 52L-20 34Z', fant = 'M-34 48V-6Q-34 -46 0 -46Q34 -46 34 -6V48L20 34L8 48L-8 48L-20 34Z', gato = 'M-40 46Q-48 -6 -34 -20L-38 -50L-14 -30H14L38 -50L34 -20Q48 -6 40 46Q0 58 -40 46Z';
    ([[lobo, q.lobo, 'lobo'], [fant, q.fantasma, 'fantasma'], [gato, q.imitador, 'imitador']] as [string, number, string][]).forEach(([d, t, n], i) => {
      const y = 210 + i * 196; g.save(); g.translate(92, y - 12); g.fillStyle = TINTA; g.fill(new Path2D(d)); g.fillStyle = '#efe6cd'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 15, n === 'fantasma' ? -8 : 4, 6, n === 'imitador' ? 12 : 8, 0, 0, 7); g.fill(); } if (n === 'imitador') { g.strokeStyle = '#efe6cd'; g.lineWidth = 5; g.beginPath(); g.moveTo(-20, 26); g.lineTo(-10, 34); g.lineTo(0, 26); g.lineTo(10, 34); g.lineTo(20, 26); g.stroke(); } g.restore();
      g.strokeStyle = '#a3242a'; g.lineWidth = 7; g.lineJoin = 'round'; this.onda(g, 176, y - 14, 296, 92, t, 0); g.fillStyle = '#6d5a4c'; g.font = `32px ${MANO}`; g.fillText(n, 92, y + 74);
      if (i < 2) { g.strokeStyle = 'rgba(43,35,32,.25)'; g.lineWidth = 3; g.beginPath(); g.moveTo(30, y + 92); g.lineTo(482, y + 92); g.stroke(); }
    });
    this.hoja.listo();
  }
  private pintarRotulo(): void {
    if (this.claves.rotulo === `${this.camaraId}`) return; this.claves.rotulo = `${this.camaraId}`; const { g } = this.rotulo;
    g.fillStyle = '#0e1614'; g.fillRect(0, 0, 512, 72); g.fillStyle = this.camaraId ? '#ffc933' : '#7d8a80'; g.font = `44px ${ROTULO}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(this.camaraId ? nombreCamara(this.camaraId).toUpperCase() : 'SIN SEÑAL', 256, 38, 480); this.rotulo.listo();
  }
  private pintarCaratula(l: Lienzo, i: number, verde: [number, number] | null, lista: boolean): void {
    const { g } = l, an = (v: number): number => Math.PI * (7 / 6 - (v * 4) / 3), linea = (v: number, r0: number, r1: number, w: number): void => { const a = an(v); g.lineWidth = w; g.beginPath(); g.moveTo(128 + Math.cos(a) * r0, 128 - Math.sin(a) * r0); g.lineTo(128 + Math.cos(a) * r1, 128 - Math.sin(a) * r1); g.stroke(); };
    g.clearRect(0, 0, 256, 256); g.fillStyle = lista ? '#cfe6bd' : '#efe6cd'; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill();
    if (verde) { g.strokeStyle = '#4c9c3f'; g.lineWidth = 26; g.beginPath(); g.arc(128, 128, 100, -an(Math.max(0, verde[0])), -an(Math.min(1, verde[1]))); g.stroke(); }
    g.strokeStyle = g.fillStyle = TINTA; for (let q = 0; q <= 10; q++) linea(q / 10, q % 5 ? 98 : 88, 112, q % 5 ? 3 : 7);
    g.font = `54px ${ROTULO}`; g.textAlign = 'center'; g.fillText(String(i + 1), 128, 212); l.listo();
  }
  private pintarPlano(): void {
    const e = this.estado, bat = e?.capturado?.bateria ?? 0, clave = JSON.stringify([this.piso, this.camaraId, !!this.imagenes[this.piso]?.complete, e?.energia, e?.cerradas, e?.pisosApagados, bat >= 25, bat >= 20, this.haySirena() && this.parlante]);
    if (clave === this.claves.plano) return; this.claves.plano = clave;
    this.botonesPiso.forEach((m, p) => { m.emissiveIntensity = p === this.piso ? 0.7 : 0.14; });
    const { g } = this.plano; g.fillStyle = '#d9cfae'; g.fillRect(0, 0, 1400, 888); const im = this.imagenes[this.piso]; if (im?.complete && im.naturalWidth) g.drawImage(im, 0, 0, 1400, 888);
    if (e?.pisosApagados.includes(this.piso)) { g.fillStyle = 'rgba(8,14,20,.6)'; g.fillRect(0, 0, 1400, 888); }
    const ficha = (x: number, y: number, r: number, fondo: string, d: string, tinta = '#fff', alfa = 1): void => { g.globalAlpha = alfa; g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(x + 3, y + 4, r, 0, 7); g.fill(); g.fillStyle = fondo; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = '#fff8e4'; g.lineWidth = 4; g.stroke(); g.save(); g.translate(x, y); g.scale(r / 30, r / 30); g.fillStyle = tinta; g.fill(new Path2D(d), 'evenodd'); g.restore(); g.globalAlpha = 1; };
    for (const q of CERRABLES) if (q.piso === this.piso) { const c = e?.cerradas.includes(q.id); ficha(q.x, q.y, 25, c ? '#c23127' : '#5b4a36', c ? 'M-11 -17H11V17H-11ZM4 -2H8V3H4Z' : 'M-12 -17H12V17H8V-13H-8V17H-12ZM-8 -13L3 -8V20L-8 17Z', '#fff', c || (e?.energia && bat >= 25) ? 1 : 0.5); }
    if (this.haySirena()) for (const q of BOCINAS_P) if (q.piso === this.piso) { const v = q.id === this.parlante; ficha(q.x, q.y, v ? 27 : 20, v ? '#c23127' : '#7a6a55', 'M-18 -7H-8L8 -18V18L-8 7H-18ZM13 -8Q20 0 13 8Z', '#fff', v ? 1 : 0.85); }
    for (const q of FONOS) if (q.piso === this.piso) ficha(q.x, q.y, 30, '#8a2f8f', 'M-15 -14L-7 -17L-2 -7L-7 -3Q-3 5 5 8L9 3L18 8L15 16Q9 20 0 14Q-14 5 -17 -8Z', '#fff', bat >= 20 ? 1 : 0.5);
    for (const q of CAMARAS) if (q.piso === this.piso) {
      const v = q.id === this.camaraId; g.save(); g.translate(q.x, q.y); g.rotate(q.ang); g.fillStyle = v ? 'rgba(255,201,51,.6)' : 'rgba(255,255,255,.34)'; g.fill(new Path2D('M0 0L92 -44Q108 0 92 44Z')); g.restore();
      ficha(q.x, q.y, 30, v ? '#ffc933' : '#1f5f6b', 'M-17 -10H7V10H-17ZM9 -4L18 -10V10L9 4Z', v ? TINTA : '#fff');
      g.font = '600 25px "DM Sans", sans-serif'; g.textAlign = 'center'; const w = g.measureText(q.titulo).width + 18; g.fillStyle = v ? '#ffc933' : 'rgba(20,28,30,.86)'; const lx = Math.max(w / 2 + 18, Math.min(1382 - w / 2, q.x)); g.fillRect(lx - w / 2, q.y + 35, w, 33); g.fillStyle = v ? TINTA : '#fff8e4'; g.fillText(q.titulo, lx, q.y + 60);
    }
    this.plano.listo();
  }
  private pintarGuardian(): void {
    const e = this.estado!, q = e.guardian, clave = JSON.stringify([e.etapa, q.nucleos, q.alumbrados, q.ronda, q.fase, Math.round(q.vida * 40), q.estado === 'aturdido', e.sellos, e.vertidos.length]); if (clave === this.claves.guardian) return; this.claves.guardian = clave;
    const { g } = this.guardian; g.fillStyle = '#081612'; g.fillRect(0, 0, 320, 352); g.strokeStyle = g.fillStyle = '#7fe6a4';
    if (e.etapa === 'pelea') {
      g.save(); g.translate(60, 26); g.lineWidth = 4; g.fillStyle = '#12382a'; const s = new Path2D('M100 8Q76 12 74 40Q46 62 46 96Q34 108 38 124L56 128Q62 140 78 146L84 176Q88 192 100 194Q112 192 116 176L122 146Q138 140 144 128L162 124Q166 108 154 96Q154 62 126 40Q124 12 100 8Z'); g.fill(s); g.stroke(s);
      for (const [n, x, y] of [[1, 100, 148], [2, 142, 104], [3, 58, 104], [4, 100, 36]]) { g.beginPath(); g.arc(x, y, 14, 0, 7); g.fillStyle = q.alumbrados.includes(n) ? '#ffffff' : q.nucleos.includes(n) ? '#ff5a4d' : '#0b241b'; g.fill(); g.stroke(); }
      g.restore(); g.textAlign = 'center'; g.font = `40px ${ROTULO}`; g.fillStyle = q.estado === 'aturdido' ? '#ffc933' : '#7fe6a4'; g.fillText(q.estado === 'aturdido' ? '¡EL ANILLO!' : q.fase === 2 ? 'PROTEGIDO' : 'ALÚMBRENLO', 160, 268);
      g.strokeRect(40, 292, 240, 32); g.fillStyle = q.fase === 3 ? '#ff5a4d' : '#7fe6a4'; g.fillRect(46, 298, 228 * q.vida, 20);
    } else {
      const filas: [string, boolean][] = [['M-18 4L4 -26L0 -4H18L-4 26L0 4Z', e.sellos.energia], ['M-8 -26H8V-8L22 20Q24 26 16 26H-16Q-24 26 -22 20L-8 -8Z', e.sellos.quimico], ['M-24 -9H-10L6 -24V24L-10 9H-24ZM12 -12Q22 0 12 12Z', e.sellos.sonido]];
      filas.forEach(([d, si], i) => { g.save(); g.translate(84, 72 + i * 104); g.scale(1.5, 1.5); g.fillStyle = si ? '#7fe6a4' : '#2d5544'; g.fill(new Path2D(d)); g.restore(); g.lineWidth = 6; g.strokeStyle = si ? '#7fe6a4' : '#2d5544'; g.strokeRect(188, 42 + i * 104, 60, 60); if (si) { g.lineWidth = 11; g.stroke(new Path2D(`M200 ${74 + i * 104}L214 ${88 + i * 104}L240 ${54 + i * 104}`)); } });
    }
    this.guardian.listo();
  }
  private pintarCorcho(): void {
    const e = this.estado!, c = e.capturado!, clave = JSON.stringify([c.carga && [c.carga, e.signos], c.ficha, c.formula && [c.formula, e.vertidos.length], !!c.tonos, !!c.turbinas, e.etapa]); if (clave === this.claves.corcho) return; this.claves.corcho = clave;
    const L = this.corcho, { g } = L; g.setTransform(L.ancho / 1536, 0, 0, L.ancho / 1536, 0, 0); g.textBaseline = 'alphabetic';
    let s = 11; const azar = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    g.fillStyle = '#a9794a'; g.fillRect(0, 0, 1536, 1074); for (let i = 0; i < 5200; i++) { g.globalAlpha = 0.2 + azar() * 0.35; g.fillStyle = ['#7d5530', '#c79a66', '#5f3f22', '#b98754'][Math.floor(azar() * 4)]; g.fillRect(azar() * 1536, azar() * 1074, 2 + azar() * 7, 2 + azar() * 5); } g.globalAlpha = 1;
    /** hoja clavada con chinche; dibuja adentro con el origen en su esquina */
    const hoja = (x: number, y: number, w: number, h: number, giro: number, color: string, que: () => void, chinche = '#c23127'): void => {
      g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(giro); g.translate(-w / 2, -h / 2); g.fillStyle = 'rgba(30,16,8,.4)'; g.fillRect(9, 12, w, h); g.fillStyle = color; g.fillRect(0, 0, w, h);
      g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.globalAlpha = 0.1; g.strokeStyle = '#7a4a1e'; g.lineWidth = 12; g.beginPath(); g.arc(w * 0.84, h * 0.86, 64, 0, 7); g.stroke(); g.globalAlpha = 1; g.restore();
      g.fillStyle = g.strokeStyle = TINTA; g.lineCap = g.lineJoin = 'round'; que(); g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.arc(w / 2 + 5, 27, 15, 0, 7); g.fill(); g.fillStyle = chinche; g.beginPath(); g.arc(w / 2, 21, 15, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(w / 2 - 5, 16, 5, 0, 7); g.fill(); g.restore();
    };
    const mano = (t: string, x: number, y: number, tam: number, alinea: CanvasTextAlign = 'left', color = TINTA): void => { g.font = `${tam}px ${MANO}`; g.textAlign = alinea; g.fillStyle = color; g.fillText(t, x, y); };
    const bombillo = (x: number, y: number, r: number): void => { g.fillStyle = '#f2b52c'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = TINTA; g.lineWidth = 3.5; g.stroke(); g.fillStyle = '#6d655c'; g.fillRect(x - r * 0.42, y + r * 0.86, r * 0.84, r * 0.55); g.strokeRect(x - r * 0.42, y + r * 0.86, r * 0.84, r * 0.55); };
    if (c.carga) {
      const { pide, aportan } = c.carga, orden = e.signos.map((q, i) => [q, aportan[i]]).sort((a, b) => a[0] - b[0]);
      hoja(56, 60, 880, 950, -0.012, '#efe6cd', () => {
        mano('Cuánto prende cada una', 440, 104, 52, 'center');
        orden.forEach(([q, n], i) => { const y = 214 + i * 156; g.fillStyle = TINTA; dibujarSigno(g, q, 118, y, 56, TINTA, '#efe6cd'); for (let b = 0; b < n; b++) bombillo(250 + b * 70 + (b > 4 ? 34 : 0), y - 6, 25); if (i < 4) { g.strokeStyle = 'rgba(43,35,32,.25)'; g.lineWidth = 3; g.beginPath(); g.moveTo(50, y + 78); g.lineTo(830, y + 78); g.stroke(); } });
      });
      hoja(1000, 96, 480, 500, 0.03, '#f4d98b', () => { mano('La entrada pide', 240, 100, 50, 'center'); for (let b = 0; b < pide; b++) bombillo(78 + (b % 5) * 80, 172 + Math.floor(b / 5) * 86, 25); }, '#2f6fb0');
      hoja(1020, 660, 440, 330, -0.035, '#e6dcc4', () => { mano('Justo eso.', 220, 116, 48, 'center'); mano('Si se pasan,', 220, 186, 48, 'center'); mano('salta todo', 220, 250, 48, 'center', '#a3242a'); });
    } else if (c.ficha) {
      const f = c.ficha;
      hoja(90, 60, 690, 900, -0.03, '#f7f2e6', () => { dibujarGato(g, 50, 60, 590, f); g.fillStyle = '#f7f2e6'; g.fill(new Path2D('M640 60V250L596 226L560 150L500 112L470 60Z')); g.strokeStyle = 'rgba(43,35,32,.35)'; g.lineWidth = 3; g.stroke(new Path2D('M640 250L596 226L560 150L500 112L470 60')); mano(`Empleado ${f.numero}`, 345, 742, 58, 'center'); mano(`ojos ${f.ojos}`, 345, 820, 46, 'center', '#6d5a4c'); });
      hoja(890, 120, 540, 420, 0.03, '#f4d98b', () => { mano('Su carné abre', 270, 130, 52, 'center'); mano('la escalera', 270, 200, 52, 'center'); mano('¡Hay parecidos!', 270, 320, 52, 'center', '#a3242a'); }, '#2f6fb0');
      hoja(930, 620, 460, 340, -0.03, '#e6dcc4', () => { mano('Archivo', 230, 140, 54, 'center'); mano('o Seguridad', 230, 220, 54, 'center'); });
    } else if (c.turbinas) {
      hoja(130, 130, 720, 740, -0.02, '#efe6cd', () => { mano('Turbinas', 360, 124, 64, 'center'); g.lineWidth = 10; g.strokeStyle = TINTA; g.beginPath(); g.arc(360, 420, 190, Math.PI, 0); g.stroke(); g.strokeStyle = '#4c9c3f'; g.lineWidth = 34; g.beginPath(); g.arc(360, 420, 190, -1.75, -1.05); g.stroke(); g.strokeStyle = '#b4332f'; g.lineWidth = 12; g.stroke(new Path2D('M360 420L404 252')); mano('En lo verde: ¡suelta!', 360, 560, 56, 'center'); mano('avisa un poquito antes', 360, 640, 44, 'center', '#6d5a4c'); });
      hoja(970, 260, 440, 420, 0.04, '#f4d98b', () => { mano('Los relojes', 220, 140, 54, 'center'); mano('están atrás', 220, 215, 54, 'center'); mano('de ti', 220, 290, 54, 'center'); }, '#2f6fb0');
    } else if (c.formula || c.tonos) {
      if (c.formula) hoja(60, 70, 940, 760, -0.015, '#efe6cd', () => {
        mano('Mezcla de Biología', 470, 116, 62, 'center');
        c.formula!.forEach((f, i) => { const x = 180 + i * 290; mano(`${i + 1}`, x, 226, 66, 'center'); dibujarFrasco(g, x, 256, 270, f); mano(f, x, 600, 52, 'center'); if (i < e.vertidos.length) { g.strokeStyle = '#4c9c3f'; g.lineWidth = 18; g.stroke(new Path2D(`M${x - 70} 400L${x - 14} 458L${x + 84} 310`)); } if (i < 2) { g.strokeStyle = TINTA; g.lineWidth = 8; g.stroke(new Path2D(`M${x + 124} 420H${x + 166}M${x + 150} 402L${x + 168} 420L${x + 150} 438`)); } });
        mano('en ese orden', 470, 696, 46, 'center', '#a3242a');
      });
      if (c.tonos) hoja(c.formula ? 1050 : 480, 300, 430, 470, 0.035, '#f4d98b', () => { mano('Los maullidos', 215, 130, 50, 'center'); mano('están en', 215, 200, 50, 'center'); mano('la grabadora', 215, 270, 50, 'center'); mano('¡Imítalos!', 215, 390, 58, 'center', '#a3242a'); }, '#2f6fb0');
    } else {
      hoja(200, 110, 640, 820, -0.02, '#efe6cd', () => { g.save(); g.translate(60, 100); g.scale(2.6, 2.6); g.lineWidth = 3; g.stroke(new Path2D('M100 8Q76 12 74 40Q46 62 46 96Q34 108 38 124L56 128Q62 140 78 146L84 176Q88 192 100 194Q112 192 116 176L122 146Q138 140 144 128L162 124Q166 108 154 96Q154 62 126 40Q124 12 100 8Z')); g.fillStyle = '#c23127'; for (const [x, y] of [[100, 148], [142, 104], [58, 104], [100, 36]]) { g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill(); } g.restore(); mano('luz en lo rojo,', 320, 690, 52, 'center'); mano('todos a la vez', 320, 756, 52, 'center'); });
      hoja(960, 230, 460, 480, 0.04, '#f4d98b', () => { mano('Si se cae:', 230, 140, 54, 'center'); mano('¡baja la palanca', 230, 230, 50, 'center', '#a3242a'); mano('del anillo!', 230, 300, 50, 'center', '#a3242a'); }, '#2f6fb0');
      hoja(980, 760, 420, 240, -0.03, '#e6dcc4', () => { mano('Los reflectores', 210, 110, 42, 'center'); mano('ciegan a todos', 210, 168, 42, 'center'); });
    }
    L.listo();
  }

  dispose(): void { this.dispuesto = true; this.pantalla.dispose(); this.lampara.shadow.map?.dispose(); for (const o of this.geos) o.dispose(); for (const o of this.mats) o.dispose(); for (const l of this.lienzos) l.tex.dispose(); this.escena.clear(); }
}
