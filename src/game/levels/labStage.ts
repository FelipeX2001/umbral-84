// No Maúlles: laboratorio Meridiano en three.js. Carga edificio, muebles, puertas, bosque y Guardián, y solo dibuja lo que se puede ver.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { getNaturalezaBuffer, prepararFollaje, VIENTO } from '../assets/forest3d/naturaleza';
import type { WorldCollision } from '../assets/forest3d/worldCollision';
import {
  ARBOLES_LAB, CAMARAS_LAB, LUGARES_CARNE, LUGARES_FRASCO, PALANCAS, PORTALES_POZO, TURBINAS, NIDO, OBJETOS_LAB, PLANTAS_LAB, PUERTAS, SALAS, cerrarPuertaLab, crearColisionesLab, pisoDe, salaEn, type PuertaLab,
} from '../assets/lab3d/labLayout';
import { ponerEnergia, prepararMaterialLab } from '../assets/lab3d/labLuz';
import { getLabBuffer } from '../assets/lab3d/labModelos';
import type { EstadoLab } from '../assets/lab3d/labMision';
import { ESCALA_MAX, type GuardianSnapshot } from '../assets/lab3d/guardian';
import type { QualityLevel } from '../types';
import { TableroCuchillas } from './labTablero';
import { CollisionWorldAdapter, type WorldAdapter } from './worldAdapter';

const nombre = (o: THREE.Object3D): string => (o.userData?.name as string) || o.name;
const Y = new THREE.Vector3(0, 1, 0);
const TINTA: Record<string, number> = { rojo: 0xe03a30, azul: 0x3b7be0, verde: 0x3fbf5a, 'ámbar': 0xf0a02a, violeta: 0x9a55d8, blanco: 0xeef2f4 };
interface Parte { geo: THREE.BufferGeometry; mat: THREE.Material; m: THREE.Matrix4 }
interface Hoja { mallas: { im: THREE.InstancedMesh; m: THREE.Matrix4 }[]; origen: THREE.Vector3; lado: number }
interface Puerta { info: PuertaLab | null; x: number; y: number; z: number; yaw: number; ancho: number; alto: number; prop: string; hojas: Hoja[]; k: number; meta: number; grupo: THREE.Group }

/** Todas las mallas de un nodo, con su posicion respecto a "raiz". */
function partes(nodo: THREE.Object3D, raiz: THREE.Object3D): Parte[] {
  raiz.updateMatrixWorld(true);
  const inv = raiz.matrixWorld.clone().invert(), out: Parte[] = [];
  nodo.traverse((o) => {
    if (o instanceof THREE.Mesh) out.push({ geo: o.geometry, mat: Array.isArray(o.material) ? o.material[0] : o.material, m: inv.clone().multiply(o.matrixWorld) });
  });
  return out;
}

export class LabStage {
  readonly group = new THREE.Group();
  readonly collision: WorldCollision = crearColisionesLab();
  readonly world: WorldAdapter = new CollisionWorldAdapter(this.collision, () => false);
  /** animaciones del Guardián */
  readonly clips: string[] = [];
  isLoaded = false;
  private salas: { nodo: THREE.Object3D; piso: number; pozo: boolean; pasillo: boolean; techo: boolean }[] = [];
  private fachadas: THREE.Object3D[] = [];
  private cubierta: THREE.Object3D | null = null;
  private porPiso = [0, 1, 2, 3].map(() => new THREE.Group());
  private afuera = new THREE.Group();
  private bosque: { cerca: THREE.InstancedMesh[]; lejos: THREE.InstancedMesh[]; x: number; z: number }[] = [];
  private puertas: Puerta[] = [];
  private mezcla: THREE.AnimationMixer | null = null;
  private animaciones: THREE.AnimationClip[] = [];
  private guardian: THREE.Object3D | null = null;
  private k = 0;
  private meta = 0;
  private lamparas: THREE.MeshStandardMaterial[] = [];
  private calidad: QualityLevel = 'medium';
  private aniso = 4;
  private sombras = true;
  private disposed = false;
  private cerradas = '';
  private portal: THREE.Object3D[] = [];
  private objetos = new Map<string, THREE.Mesh>();
  private frascoGeo = new THREE.CylinderGeometry(0.06, 0.1, 0.26, 12);
  private carneGeo = new THREE.BoxGeometry(0.2, 0.13, 0.015);
  private tablero = new TableroCuchillas();
  /** piezas del modelo que giran: las cinco cuchillas del tablero y las palancas de la sala de control */
  private giran: { im: THREE.InstancedMesh; i: number; base: THREE.Matrix4; eje: THREE.Vector3; m: THREE.Matrix4; n: number; tablero: boolean }[] = [];
  private kPalancas = [0, 0, 0];
  private metaPalancas = [0, 0, 0];
  private portales: { g: THREE.Group; giro: THREE.Mesh; k: number; meta: number }[] = [];
  private escudo: THREE.Mesh | null = null;
  private fase = 1;
  private escala = 1;
  private marcaGeo = new THREE.SphereGeometry(0.09, 12, 8);
  private meta3 = new THREE.Vector3();
  private metaYaw = 0;
  private clipActual = '';
  private accion: THREE.AnimationAction | null = null;
  private nucleos: { malla: THREE.Mesh; mat: THREE.MeshStandardMaterial; n: number }[] = [];
  private conSnapshot = false;
  private aislado = new THREE.Matrix4();

  constructor() { this.group.add(...this.porPiso, this.afuera); }

  /** Llamar antes de load. */
  configurar(calidad: QualityLevel, anisotropiaMaxima: number, sombras: boolean): void {
    this.calidad = calidad;
    this.aniso = Math.min(anisotropiaMaxima, calidad === 'low' ? 2 : calidad === 'medium' ? 4 : 8);
    this.sombras = sombras && calidad !== 'low';
  }

  /** Con el juego andando: cambia las distancias de dibujo. */
  setCalidad(c: QualityLevel): void { this.calidad = c; }

  setVisible(v: boolean): void { this.group.visible = v; }

  /** Si se llama dispose() durante la carga, lanza un error con el mensaje 'cancelado'. */
  async load(avance: (p: number, que: string) => void): Promise<void> {
    const cargador = new GLTFLoader();
    avance(0.05, 'Levantando el edificio');
    const edificio = (await cargador.parseAsync(await getLabBuffer('edificio'), '')).scene;
    this.vivo();
    this.armarEdificio(edificio);
    avance(0.45, 'Acomodando laboratorios y oficinas');
    this.armarProps((await cargador.parseAsync(await getLabBuffer('props'), '')).scene);
    this.vivo();
    avance(0.65, 'Sembrando el bosque');
    this.armarBosque((await cargador.parseAsync(await getNaturalezaBuffer(), '')).scene);
    this.vivo();
    avance(0.88, 'Despertando al Guardián');
    const g = await cargador.parseAsync(await getLabBuffer('guardian'), '');
    this.vivo();
    this.guardian = g.scene;
    g.scene.position.set(NIDO.x, NIDO.y, NIDO.z);
    g.scene.traverse((o) => { if (o instanceof THREE.Mesh) o.frustumCulled = false; });
    this.group.add(g.scene);
    this.mezcla = new THREE.AnimationMixer(g.scene);
    this.animaciones = g.animations;
    this.clips.push(...g.animations.map((a) => a.name));
    g.scene.traverse((o) => {
      const n = /^nucleo_(\d)$/.exec(nombre(o)) ?? /^nucleo_(\d)$/.exec(o.parent ? nombre(o.parent) : '');
      if (n && o instanceof THREE.Mesh) { const mat = (o.material as THREE.MeshStandardMaterial).clone(); o.material = mat; this.nucleos.push({ malla: o, mat, n: +n[1] }); }
    });
    this.ponerClip('reposo');
    ponerEnergia(0);
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (!this.sombras) o.castShadow = o.receiveShadow = false;
      for (const v of Object.values(o.material as object)) if (v instanceof THREE.Texture) v.anisotropy = this.aniso;
    });
    this.isLoaded = true;
    avance(1, 'Listo');
  }

  private vivo(): void { if (this.disposed) throw new Error('cancelado'); }

  private armarEdificio(escena: THREE.Object3D): void {
    this.group.add(escena);
    for (const nodo of escena.children) {
      const n = nombre(nodo), id = n.replace('__techo', '');
      nodo.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.castShadow = o.receiveShadow = true;
        if (o.geometry.getAttribute('_luz')) prepararMaterialLab(o.material as THREE.MeshStandardMaterial, 'edificio');
      });
      const sala = SALAS.find((s) => s.id === id);
      if (sala && n !== 'terreno') this.salas.push({ nodo, piso: sala.piso, pozo: id.startsWith('pozo'), pasillo: /_cor_|p3_control/.test(id), techo: n !== id });
      else if (n === 'cubierta') this.cubierta = nodo;
      else if (n.startsWith('fachada')) this.fachadas.push(nodo);
    }
  }

  private armarProps(escena: THREE.Object3D): void {
    const modelos = new Map<string, THREE.Object3D>(escena.children.map((c: THREE.Object3D): [string, THREE.Object3D] => [nombre(c), c]));
    const listos = new Set<THREE.Material>();
    const material = (m: THREE.Material): THREE.Material => {
      if (!listos.has(m)) { listos.add(m); prepararMaterialLab(m as THREE.MeshStandardMaterial, 'instancia'); if (m.name === 'luz_blanca') this.lamparas.push(m as THREE.MeshStandardMaterial); }
      return m;
    };
    // una geometria por parte: aLuz va por instancia, asi que cada InstancedMesh lleva su propia copia liviana
    const instancias = (p: Parte, luces: number[][]): THREE.InstancedMesh => {
      const geo = new THREE.BufferGeometry();
      geo.setIndex(p.geo.index);
      for (const [k, a] of Object.entries(p.geo.attributes)) if (k !== '_luz') geo.setAttribute(k, a as THREE.BufferAttribute);
      geo.boundingSphere = p.geo.boundingSphere;
      geo.setAttribute('aLuz', new THREE.InstancedBufferAttribute(new Float32Array(luces.flat()), 3));
      const im = new THREE.InstancedMesh(geo, material(p.mat), luces.length);
      im.castShadow = im.receiveShadow = !p.mat.transparent;
      return im;
    };
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), uno = new THREE.Vector3(1, 1, 1);
    const grupos = new Map<string, typeof OBJETOS_LAB>();
    for (const o of OBJETOS_LAB) {
      const modelo = modelos.get(o.prop);
      if (!modelo) continue;
      const piso = o.sala === 'exterior' ? -1 : SALAS.find((s) => s.id === o.sala)?.piso ?? pisoDe(o.y);
      const hojas = modelo.children.filter((c) => nombre(c).includes('.hoja_'));
      if (hojas.length) {
        const info = PUERTAS.find((p) => p.id === o.id) ?? null, grupo = new THREE.Group();
        const d: Puerta = { info, x: o.x, y: o.y, z: o.z, yaw: o.yaw, ancho: info ? info.u1 - info.u0 : 5.6, alto: info?.alto ?? 3, prop: o.prop, hojas: [], k: -1, meta: 1, grupo };
        for (const h of hojas) {
          const mallas = partes(h, h).map((p) => { const im = instancias(p, [o.luz]); im.frustumCulled = false; grupo.add(im); return { im, m: p.m }; });
          d.hojas.push({ mallas, origen: h.position.clone(), lado: nombre(h).endsWith('_2') ? 1 : -1 });
        }
        this.puertas.push(d);
        (piso < 0 ? this.afuera : this.porPiso[piso]).add(grupo);
        if (hojas.length === modelo.children.length) continue;
      }
      const k = `${piso}|${o.prop}`;
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k)!.push(o);
    }
    for (const [k, lista] of grupos) {
      const [piso, prop] = k.split('|'), modelo = modelos.get(prop)!, destino = +piso < 0 ? this.afuera : this.porPiso[+piso];
      for (const c of modelo.children.length ? modelo.children : [modelo]) {
        if (nombre(c).includes('.hoja_')) continue;
        for (const p of partes(c, modelo)) {
          const im = instancias(p, lista.map((o) => o.luz));
          lista.forEach((o, i) => im.setMatrixAt(i, m.compose(v.set(o.x, o.y, o.z), q.setFromAxisAngle(Y, o.yaw), uno).multiply(p.m)));
          im.computeBoundingSphere();
          destino.add(im);
          const cu = /cuchilla_(\d)$/.exec(nombre(c)), pal = prop === 'palanca' && nombre(c).endsWith('.palanca');
          if (cu || pal) lista.forEach((o, i) => {
            const n = cu ? +cu[1] - 1 : +o.id.replace('palanca_', '') - 1;
            if (cu ? o.id !== 'tablero_10' : !(n >= 0 && n < 3)) return;
            im.frustumCulled = false;
            this.giran.push({ im, i, base: new THREE.Matrix4().compose(new THREE.Vector3(o.x, o.y, o.z), new THREE.Quaternion().setFromAxisAngle(Y, o.yaw), uno), eje: c.position.clone(), m: new THREE.Matrix4().makeTranslation(-c.position.x, -c.position.y, -c.position.z).multiply(p.m), n, tablero: !!cu });
          });
          if (nombre(c).endsWith('.superficie')) { im.visible = false; this.portal.push(im); }
        }
      }
    }
    this.moverPuertas(10);
    this.afuera.add(this.tablero.grupo);
    this.armarPelea();
    this.girarPiezas();
  }

  /** Los tres portales de la segunda fase y la burbuja que protege al Guardian. */
  private armarPelea(): void {
    const c = document.createElement('canvas'); c.width = c.height = 256; const q = c.getContext('2d')!;
    const f = q.createRadialGradient(128, 128, 6, 128, 128, 126); f.addColorStop(0, '#fff2ff'); f.addColorStop(0.25, '#d57bff'); f.addColorStop(0.7, '#5a1fa0'); f.addColorStop(1, 'rgba(30,5,60,0)'); q.fillStyle = f; q.fillRect(0, 0, 256, 256);
    q.strokeStyle = 'rgba(255,225,255,.55)'; q.lineWidth = 7; for (let i = 0; i < 5; i++) { q.beginPath(); for (let r = 8; r < 122; r += 3) { const a = i * 1.257 + r * 0.045; q.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } q.stroke(); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const disco = new THREE.CircleGeometry(1.15, 40), aro = new THREE.TorusGeometry(1.15, 0.07, 10, 48);
    const md = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false }), ma = new THREE.MeshStandardMaterial({ color: 0xc46bff, emissive: 0xa040ff, emissiveIntensity: 2.2 });
    for (const p of PORTALES_POZO) {
      const g = new THREE.Group(), giro = new THREE.Mesh(disco, md); g.add(giro, new THREE.Mesh(aro, ma)); g.position.set(p.x, p.y + 1.35, p.z); g.rotation.y = Math.atan2(-p.x, -4 - p.z); g.visible = false; this.group.add(g); this.portales.push({ g, giro, k: 0, meta: 0 });
    }
    this.escudo = new THREE.Mesh(new THREE.SphereGeometry(2.7, 28, 18), new THREE.MeshBasicMaterial({ color: 0xb478ff, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); this.escudo.visible = false; this.group.add(this.escudo);
  }
  private moverPelea(dt: number, t: number, quieto: boolean): void {
    for (const p of this.portales) { p.k += Math.sign(p.meta - p.k) * Math.min(Math.abs(p.meta - p.k), dt * 1.4); p.g.visible = p.k > 0.01; p.g.scale.setScalar(Math.max(0.01, p.k)); if (!quieto) p.giro.rotation.z -= dt * 1.6; }
    const meta = this.fase === 3 ? ESCALA_MAX : 1; this.escala += Math.sign(meta - this.escala) * Math.min(Math.abs(meta - this.escala), dt * 0.2);
    const g = this.guardian; if (!g) return; g.scale.setScalar(this.escala);
    if (this.escudo) { this.escudo.visible = this.fase === 2 && g.visible; if (this.escudo.visible) { this.escudo.position.set(g.position.x, g.position.y + 1.5, g.position.z); this.escudo.scale.setScalar(quieto ? 1 : 1 + Math.sin(t * 2.4) * 0.03); } }
  }

  /** Cuchillas del tablero y palancas del piso 3, segun su avance. */
  private girarPiezas(): void {
    const a = new THREE.Matrix4();
    for (const g of this.giran) {
      const ang = g.tablero ? THREE.MathUtils.lerp(0.95, -0.95, this.tablero.k[g.n]) : THREE.MathUtils.lerp(0.7, -0.7, this.kPalancas[g.n]);
      g.im.setMatrixAt(g.i, this.aislado.copy(g.base).multiply(a.makeTranslation(g.eje.x, g.eje.y, g.eje.z)).multiply(a.makeRotationX(ang)).multiply(g.m));
      g.im.instanceMatrix.needsUpdate = true;
    }
  }
  resaltarCuchilla(n: number | null): void { this.tablero.resaltar(n); }
  saltoCuchillas(t: number): void { this.tablero.salto(t); }

  private armarBosque(escena: THREE.Object3D): void {
    const modelos = new Map<string, THREE.Object3D>(escena.children.map((c: THREE.Object3D): [string, THREE.Object3D] => [nombre(c), c]));
    const hechos = new Set<THREE.Material>();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), e = new THREE.Vector3();
    const hacer = (prop: string, lista: { x: number; y: number; z: number; yaw: number; s: number }[]): THREE.InstancedMesh[] => {
      const modelo = modelos.get(prop);
      if (!modelo) return [];
      return partes(modelo, modelo).map((p) => {
        if (p.mat.name === 'follaje' && !hechos.has(p.mat)) {
          hechos.add(p.mat);
          p.mat.side = THREE.DoubleSide;
          if (p.mat.alphaTest <= 0) p.mat.alphaTest = 0.45;
          prepararFollaje(p.mat as never);
        }
        const im = new THREE.InstancedMesh(p.geo, p.mat, lista.length);
        lista.forEach((a, i) => im.setMatrixAt(i, m.compose(v.set(a.x, a.y, a.z), q.setFromAxisAngle(Y, a.yaw), e.setScalar(a.s)).multiply(p.m)));
        im.computeBoundingSphere();
        im.castShadow = this.sombras && !prop.endsWith('_lejos') && !/helecho|pasto/.test(prop);
        this.afuera.add(im);
        return im;
      });
    };
    const T = 42, bloques = new Map<string, { a: typeof ARBOLES_LAB; p: typeof PLANTAS_LAB; x: number; z: number }>();
    const bloque = (x: number, z: number) => {
      const i = Math.floor(x / T), j = Math.floor(z / T), k = `${i},${j}`;
      if (!bloques.has(k)) bloques.set(k, { a: [], p: [], x: (i + 0.5) * T, z: (j + 0.5) * T });
      return bloques.get(k)!;
    };
    for (const a of ARBOLES_LAB) bloque(a.x, a.z).a.push(a);
    for (const p of PLANTAS_LAB) bloque(p.x, p.z).p.push(p);
    for (const b of bloques.values()) {
      const cerca: THREE.InstancedMesh[] = [], lejos: THREE.InstancedMesh[] = [];
      for (const prop of new Set(b.a.map((a) => a.prop))) {
        const lista = b.a.filter((a) => a.prop === prop);
        cerca.push(...hacer(prop, lista));
        lejos.push(...hacer(`${prop}_lejos`, lista));
      }
      for (const prop of new Set(b.p.map((a) => a.prop))) cerca.push(...hacer(prop, b.p.filter((a) => a.prop === prop)));
      this.bosque.push({ cerca, lejos, x: b.x, z: b.z });
    }
  }

  /** Planta encendida o no. Cambia de a poco. */
  energia(encendida: boolean): void { this.meta = encendida ? 1 : 0; }

  puertaCerca(x: number, y: number, z: number): { titulo: string; abierta: boolean; alternar: () => void } | null {
    let mejor: Puerta | null = null, menor = 2.6;
    for (const p of this.puertas) { const d = Math.hypot(p.x - x, p.z - z); if (p.info && d < menor && Math.abs(p.y - y) < 1.5) { menor = d; mejor = p; } }
    if (!mejor) return null;
    const p = mejor, abierta = p.meta > 0.5;
    return { titulo: abierta ? 'Cerrar la puerta' : 'Abrir la puerta', abierta, alternar: () => { p.meta = abierta ? 0 : 1; cerrarPuertaLab(this.collision, p.info!.id, abierta); } };
  }

  private moverPuertas(dt: number): void {
    const base = new THREE.Matrix4(), hoja = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), uno = new THREE.Vector3(1, 1, 1);
    for (const p of this.puertas) {
      if (p.k === p.meta) continue;
      p.k = Math.max(0, p.k); p.k += Math.sign(p.meta - p.k) * Math.min(Math.abs(p.meta - p.k), dt * 1.8);
      const s = p.k * p.k * (3 - 2 * p.k);
      base.compose(v.set(p.x, p.y, p.z), q.setFromAxisAngle(Y, p.yaw), uno);
      for (const h of p.hojas) {
        v.copy(h.origen); q.identity();
        if (p.prop.startsWith('blindada')) v.x += s * p.ancho * 0.97;
        else if (p.prop === 'porton_carga' || p.prop === 'rejilla_ducto') v.y += s * p.alto * 0.95;
        else q.setFromAxisAngle(Y, h.lado * 1.52 * s);
        hoja.compose(v, q, uno).premultiply(base);
        for (const x of h.mallas) { x.im.setMatrixAt(0, this.aislado.copy(hoja).multiply(x.m)); x.im.instanceMatrix.needsUpdate = true; }
      }
    }
  }

  ponerClip(n: string): void {
    const c = this.animaciones.find((a) => a.name === n);
    if (!c || !this.mezcla || n === this.clipActual) return;
    const antes = this.accion, una = ['aullar', 'zarpazo', 'morder', 'derrota'].includes(n);
    this.clipActual = n;
    this.accion = this.mezcla.clipAction(c).reset();
    this.accion.setLoop(una ? THREE.LoopOnce : THREE.LoopRepeat, una ? 1 : Infinity);
    this.accion.clampWhenFinished = una;
    this.accion.play();
    if (antes) antes.crossFadeTo(this.accion, 0.18, false);
  }

  /** laboratorio_inicio y laboratorio_estado: luz, puertas (dibujo y colisiones), portal, frascos, carnes y luces de avance. */
  aplicarEstado(e: EstadoLab, deUnaVez = false): void {
    this.energia(e.energia);
    if (deUnaVez) this.k = this.meta;
    this.tablero.aplicar(e, deUnaVez);
    this.portales.forEach((p, n) => { p.meta = e.portales.includes(n) ? 1 : 0; });
    this.metaPalancas = e.palancas.map((q) => (q > 0 ? 1 : 0));
    if (deUnaVez) { this.kPalancas = [...this.metaPalancas]; this.girarPiezas(); }
    const clave = [...e.cerradas].sort().join();
    if (clave !== this.cerradas || deUnaVez) {
      this.cerradas = clave;
      for (const p of this.puertas) {
        if (!p.info) continue;
        const c = e.cerradas.includes(p.info.id);
        p.meta = c ? 0 : 1;
        cerrarPuertaLab(this.collision, p.info.id, c);
      }
      if (deUnaVez) this.moverPuertas(10);
    }
    for (const m of this.portal) m.visible = e.portal > 0 || e.ultimo > 0;
    const usados = new Set<string>();
    const poner = (id: string, geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number): void => {
      usados.add(id);
      let m = this.objetos.get(id);
      if (!m) { m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.3 })); this.objetos.set(id, m); this.group.add(m); }
      m.position.set(x, y, z);
    };
    for (const f of e.frascos) { const l = LUGARES_FRASCO.find((q) => q.id === f.id); if (l) poner(`f:${f.id}:${f.color}`, this.frascoGeo, TINTA[f.color] ?? 0xffffff, l.x, l.y + 1, l.z); }
    if (e.etapa === 'carne') for (const c of e.carnes) { const [id, lugar] = c.split('@'), l = LUGARES_CARNE.find((q) => q.id === lugar); if (l) poner(`c:${id}`, this.carneGeo, 0xf2e6c8, l.x, l.y + 1, l.z); }
    e.turbinas.forEach((t, n) => { if (t.lista) poner(`t:${n}`, this.marcaGeo, 0x4dff8a, TURBINAS[n].x, TURBINAS[n].y + 2.3, TURBINAS[n].z); });
    e.palancas.forEach((q, n) => { if (q > 0) poner(`p:${n}`, this.marcaGeo, 0xffb347, PALANCAS[n].x, PALANCAS[n].y + 2.1, PALANCAS[n].z); });
    for (const [id, m] of this.objetos) if (!usados.has(id)) { m.removeFromParent(); (m.material as THREE.Material).dispose(); this.objetos.delete(id); }
  }

  /** world_snapshot.guardian, cada vez que llegue. */
  ponerGuardian(g: GuardianSnapshot): void {
    if (!this.guardian) return;
    this.meta3.set(g.x, g.y, g.z);
    this.metaYaw = g.yaw;
    if (!this.conSnapshot || this.guardian.position.distanceTo(this.meta3) > 6) { this.guardian.position.copy(this.meta3); this.guardian.rotation.y = g.yaw; }
    this.conSnapshot = true;
    this.guardian.userData.visible = g.visible;
    this.fase = g.fase;
    // un ataque repetido usa el mismo clip: el tiempo vuelve a empezar
    if (g.clip === this.clipActual && this.accion && g.t + 0.6 < this.accion.time && this.accion.loop === THREE.LoopOnce) this.clipActual = '';
    this.ponerClip(g.clip);
    if (this.accion) this.accion.timeScale = g.clip === 'caminar' ? Math.max(0.5, g.v / 2.4) : g.clip === 'correr' ? Math.max(0.6, g.v / 6.5) : 1;
    for (const n of this.nucleos) { const activo = g.nucleos.includes(n.n), luz = g.alumbrados.includes(n.n); n.mat.emissiveIntensity = luz ? 3.2 : activo ? 1.3 : 0.06; }
  }

  /** Donde va la camara del juego para ver por una camara de seguridad. */
  vistaCamara(id: string): { pos: THREE.Vector3; mira: THREE.Vector3 } | null {
    const c = CAMARAS_LAB.find((q) => q.id === id);
    if (!c) return null;
    // Adelante del lente, para que el aparato no tape la imagen
    const pos = new THREE.Vector3(c.x + Math.sin(c.yaw) * 0.95, c.y - 0.3, c.z + Math.cos(c.yaw) * 0.95);
    return { pos, mira: new THREE.Vector3(pos.x + Math.sin(c.yaw) * 5, pos.y - 2.6, pos.z + Math.cos(c.yaw) * 5) };
  }

  dispose(): void {
    this.disposed = true;
    this.isLoaded = false;
    this.mezcla?.stopAllAction();
    this.tablero.dispose();
    const visto = new Set<{ dispose(): void }>();
    this.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      if (!(o instanceof THREE.Mesh)) return;
      visto.add(o.geometry);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        visto.add(m);
        for (const v of Object.values(m as object)) if (v instanceof THREE.Texture) visto.add(v);
      }
    });
    for (const g of [this.frascoGeo, this.carneGeo, this.marcaGeo]) visto.add(g);
    for (const d of visto) d.dispose();
    this.group.removeFromParent();
    this.group.clear();
    this.objetos.clear();
  }

  /** Cada cuadro. p: posicion del jugador, o de la camara de seguridad. Devuelve true si p esta dentro del edificio. todo: dibuja el edificio completo (vuelo libre). sinTechos: para verlo como maqueta. */
  update(dt: number, t: number, p: THREE.Vector3, quieto: boolean, todo = false, sinTechos = false): boolean {
    this.k += Math.sign(this.meta - this.k) * Math.min(Math.abs(this.meta - this.k), dt / 2.5);
    ponerEnergia(this.k, quieto ? 0.5 : 0.5 + 0.5 * Math.sin(t * 1.6));
    for (const m of this.lamparas) m.emissiveIntensity = 0.03 + 0.97 * this.k;
    VIENTO.fuerza.value = quieto ? 0 : 1;
    VIENTO.tiempo.value += dt;
    this.moverPuertas(dt);
    let gira = this.tablero.update(dt, t, quieto);
    this.kPalancas.forEach((q, i) => { const m = this.metaPalancas[i]; if (q !== m) { this.kPalancas[i] = q + Math.sign(m - q) * Math.min(Math.abs(m - q), dt * 5); gira = true; } });
    if (gira) this.girarPiezas();
    this.mezcla?.update(quieto ? 0 : dt);
    const sala = salaEn(p.x, p.y + 0.5, p.z), dentro = sala !== 'exterior', piso = pisoDe(p.y + 0.5);
    const vertical = /^(pozo|esc|mont)_|terraza/.test(sala);
    const alPozo = /^pozo|_cor_|p3_control/.test(sala);
    // Desde lejos, de noche, por las ventanas no se ve nada
    const cercaEdificio = Math.abs(p.x) < 72 && p.z > -62 && p.z < 66;
    const ver = [0, 1, 2, 3].map((n) => todo || (dentro ? n === piso || (vertical && Math.abs(n - piso) === 1) : n > 0 && cercaEdificio));
    for (const s of this.salas) s.nodo.visible = (ver[s.piso] || (dentro && s.pozo) || (alPozo && s.pasillo)) && !(sinTechos && s.techo);
    this.porPiso.forEach((g, n) => { g.visible = ver[n] && (todo || dentro || (n === 1 && Math.abs(p.x) < 60 && p.z > -50 && p.z < 45)); });
    if (this.cubierta) this.cubierta.visible = !sinTechos && (todo || !dentro || piso === 3);
    for (const [id, m] of this.objetos) if (!quieto && id[0] !== 't' && id[0] !== 'p') m.rotation.y = t * 1.2;
    const g = this.guardian;
    if (g) {
      if (this.conSnapshot) {
        const a = Math.min(1, dt * 9);
        g.position.lerp(this.meta3, a);
        g.rotation.y += Math.atan2(Math.sin(this.metaYaw - g.rotation.y), Math.cos(this.metaYaw - g.rotation.y)) * a;
      }
      g.visible = g.userData.visible !== false && (ver[pisoDe(g.position.y + 0.5)] || (dentro && alPozo));
    }
    this.moverPelea(dt, t, quieto);
    for (const b of this.bosque) {
      const d = Math.hypot(b.x - p.x, b.z - p.z), cerca = d < (this.calidad === 'low' ? 30 : this.calidad === 'medium' ? 44 : 62), visible = d < (this.calidad === 'low' ? 110 : 150) && !(dentro && piso === 0 && !todo);
      for (const m of b.cerca) m.visible = visible && cerca;
      for (const m of b.lejos) m.visible = visible && !cerca;
    }
    return dentro;
  }
}
