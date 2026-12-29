// Umbral 84: el Guardian, perro lobo de 3 m con cuatro nucleos de luz. Corre en el servidor, uno por sala. Sin three.js. Probado aparte con Node.
// Antes de la pelea no se le puede hacer dano: se evita, se distrae o se escapa. En el Pozo se vence entre todos, con las linternas.
import type { WorldCollision } from '../forest3d/worldCollision';
import { ANILLO, NIDO, NIVELES, enPozo, pisoDe, salaEn, zonaSeguraLab } from './labLayout';

export interface JugadorGuardian {
  id: string; x: number; y: number; z: number; postura: 'de_pie' | 'agachado' | 'acostado'; moveMag: number; corriendo: boolean; linterna: boolean; oculto: boolean;
  /** origen y direccion reales de la linterna */
  haz?: { o: [number, number, number]; d: [number, number, number] };
  /** el arma que esta usando ahora mismo */
  arma?: string | null;
}
export type EstadoDelGuardian = 'dormido' | 'aullar' | 'patrulla' | 'investigar' | 'caza' | 'zarpazo' | 'morder' | 'anuncia' | 'embestida' | 'pausa' | 'ciego' | 'aturdido' | 'arrastrado' | 'derrota' | 'trepando' | 'protegido';
export type ClipGuardian = 'reposo' | 'acechar' | 'caminar' | 'correr' | 'aullar' | 'zarpazo' | 'morder' | 'aturdido' | 'derrota';
export interface GuardianSnapshot {
  x: number; y: number; z: number; yaw: number; clip: ClipGuardian; /** segundos desde que empezo el clip */ t: number; /** velocidad real, para el timeScale al caminar y correr */ v: number; estado: EstadoDelGuardian;
  /** nucleos que hay que alumbrar ahora, de 1 a 4. Los demas se dibujan apagados */
  nucleos: number[]; /** los que alguien esta alumbrando */ alumbrados: number[];
  /** 0 a 1: al llegar a 1 cae */
  calor: number; ronda: number; rondas: number; visible: boolean;
  /** 1 nucleos, 2 protegido mientras hay portales, 3 gigante */
  fase: 1 | 2 | 3; /** 1 a 0 */ vida: number;
}
export type EventoGuardian =
  | { tipo: 'g_despierta' } | { tipo: 'g_aullido'; x: number; y: number; z: number } | { tipo: 'g_trepa'; piso: number }
  | { tipo: 'g_anuncia'; ataque: 'zarpazo' | 'morder' | 'embestida' } | { tipo: 'g_aturdido' } | { tipo: 'g_se_levanta' } | { tipo: 'g_arrastrado'; ronda: number } | { tipo: 'g_derrotado' } | { tipo: 'g_fase'; fase: 2 | 3 }
  /** solo para el servidor: pasarlo a MonsterDirector.danar(jugadorId, dano, 'guardian', x, y, z) */
  | { tipo: 'g_golpe'; jugadorId: string; dano: number; x: number; y: number; z: number };

/** Pose de reposo, en metros: punto y hacia donde mira. 1 pecho, 2 y 3 hombros, 4 cadera. */
export const NUCLEOS = [
  { id: 1, p: [0, 1.98, 1.56], n: [0, 1] }, { id: 2, p: [0.86, 2.45, 0.86], n: [1, 0.2] }, { id: 3, p: [-0.86, 2.45, 0.86], n: [-1, 0.2] }, { id: 4, p: [0, 3.02, -1.4], n: [0, -1] },
] as const;
export const DURA: Record<ClipGuardian, number> = { reposo: 4, acechar: 1.9, caminar: 1.4, correr: 0.62, aullar: 3.2, zarpazo: 1.2, morder: 1, aturdido: 3, derrota: 4 };
const RADIO = 0.9, ALTO = 2.3, HAZ_ALCANCE = 13, HAZ_COS = Math.cos((11 * Math.PI) / 180);
const NIVEL = { normal: { rondas: 2, vel: 4.1, pausa: 2.7, dano: 28 }, hard: { rondas: 2, vel: 4.6, pausa: 2.1, dano: 34 }, nightmare: { rondas: 2, vel: 5, pausa: 1.7, dano: 38 } } as const;
const RONDA: Record<'sotano' | 'piso', [number, number][]> = {
  sotano: [[0, -14], [-12, -13], [-12, 2], [-24, -4], [-12, 6], [0, 6], [12, 6], [12, -4], [12, -13]], piso: [[0, -14], [-12, -13], [-12, 2], [12, 2], [12, -13]],
};
/** cuanto crece en la tercera fase. Debe ser igual en labStage. */
export const ESCALA_MAX = 1.35;
const lim = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const giro = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class Guardian {
  x = NIDO.x; y = NIDO.y; z = NIDO.z; yaw = 0;
  private estado: EstadoDelGuardian = 'dormido'; private clip: ClipGuardian = 'reposo'; private reloj = 0; private tClip = 0; private vel = 0;
  private camino: { x: number; z: number }[] | null = null; private sigRuta = 0; private paso = 0; private meta = { x: 0, z: 0 };
  private presa: string | null = null; private sinVer = 0; private pego = false; private cargaDe = { x: 0, z: 1 }; private espera = 0; private subir = 40; private trabado = 0;
  private pelea = false; private retirado = false; private ronda = 0; private calor = 0; private activos: number[] = []; private lit: number[] = []; private fase: 1 | 2 | 3 = 1; private k = 1; private solo = 0; private ultimo: 'zarpazo' | 'morder' | 'embestida' = 'zarpazo';
  private t = 0; private s: number; private eventos: EventoGuardian[] = []; private js: JugadorGuardian[] = [];
  private readonly n: (typeof NIVEL)[keyof typeof NIVEL];

  constructor(private readonly w: WorldCollision, dificultad: keyof typeof NIVEL, semilla: number) { this.n = NIVEL[dificultad]; this.s = semilla >>> 0 || 1; }

  // ---------- lo que le pasa ----------
  /** Ruido cerca: lo despierta o lo atrae. Usar los mismos ruidos que oyen los monstruos. */
  ruido(x: number, y: number, z: number, radio: number): void {
    if (this.pelea || this.retirado || Math.abs(y - this.y) > 3) return;
    const d = Math.hypot(x - this.x, z - this.z);
    if (this.estado === 'dormido') { if (d < Math.min(radio, 24)) this.despertar(); return; }
    if ((this.estado === 'patrulla' || this.estado === 'investigar') && d < radio * 1.3) { this.meta = { x, z }; this.camino = null; this.pon('investigar', 'caminar'); }
  }
  despertar(): void { if (this.estado === 'dormido') { this.pon('aullar', 'aullar'); this.eventos.push({ tipo: 'g_despierta' }, { tipo: 'g_aullido', x: this.x, y: this.y, z: this.z }); } }
  estaDormido(): boolean { return this.estado === 'dormido'; }
  derrotado(): boolean { return this.estado === 'derrota'; }
  /** Con los sellos abiertos trepa por el Pozo y espera escondido a que lleguen todos. */
  retirarse(): void { if (!this.pelea) { this.retirado = true; this.presa = null; this.camino = null; this.pon('trepando', 'acechar'); } }
  /** Baja al Pozo y empieza la pelea. */
  empezarPelea(): void {
    if (this.pelea || this.derrotado()) return;
    this.pelea = true; this.ronda = 0; this.enPosicion(); this.pon('aullar', 'aullar'); this.eventos.push({ tipo: 'g_aullido', x: this.x, y: this.y, z: this.z });
  }
  enPelea(): boolean { return this.pelea && !this.derrotado(); }
  estaAturdido(): boolean { return this.estado === 'aturdido'; }
  /** El capturado baja los reflectores del Pozo. */
  cegar(): boolean {
    if (!this.enPelea() || ['aturdido', 'arrastrado', 'ciego', 'aullar', 'protegido'].includes(this.estado)) return false;
    this.pon('ciego', 'reposo'); return true;
  }
  /** El capturado enciende el anillo. Solo sirve mientras esta aturdido. */
  encenderAnillo(): boolean {
    if (this.estado !== 'aturdido') return false;
    this.ronda++; this.eventos.push({ tipo: 'g_arrastrado', ronda: this.ronda });
    if (this.fase === 3) { this.pon('derrota', 'derrota'); this.eventos.push({ tipo: 'g_derrotado' }); }
    else { if (this.ronda >= this.n.rondas) this.cambiar = true; this.pon('arrastrado', 'aturdido'); }
    return true;
  }
  private cambiar = false; private calorMax = 0;
  /** Se cerraron todos los portales: crece y vuelve a pelear. */
  empezarFinal(): void {
    if (this.fase !== 2) return;
    this.fase = 3; this.calorMax = 0; this.k = ESCALA_MAX; this.calor = 0; this.presa = null; this.pon('aullar', 'aullar');
    this.eventos.push({ tipo: 'g_fase', fase: 3 }, { tipo: 'g_aullido', x: this.x, y: this.y, z: this.z });
  }
  enFase(): 1 | 2 | 3 { return this.fase; }
  /** 1 a 0 */
  vidaRestante(): number { return this.derrotado() ? 0 : this.fase === 1 ? 1 - (0.5 * this.ronda) / this.n.rondas : this.fase === 2 ? 0.5 : 0.5 - 0.42 * this.calorMax; }

  // ---------- cada paso del servidor ----------
  /** energia: la planta ya esta encendida. oscuro(piso): el capturado apago ese piso. */
  tick(dt: number, jugadores: JugadorGuardian[], energia: boolean, oscuro: (piso: number) => boolean = () => false): EventoGuardian[] {
    this.t += dt; this.reloj += dt; this.tClip += dt; this.js = jugadores; this.vel = 0;
    if (this.pelea) this.tickPelea(dt); else this.tickRonda(dt, energia, energia && !oscuro(pisoDe(this.y)) ? 14 : 6);
    const e = this.eventos; this.eventos = []; return e;
  }

  private tickRonda(dt: number, energia: boolean, vista: number): void {
    if (this.retirado) return;
    switch (this.estado) {
      case 'dormido': {
        // pasar muy cerca sin agacharse lo despierta; correr, desde mas lejos
        for (const j of this.js) { const d = Math.hypot(j.x - this.x, j.z - this.z); if (Math.abs(j.y - this.y) < 2 && j.moveMag > 0.2 && d < (j.corriendo ? 9 : j.postura === 'de_pie' ? 4.5 : 2)) { this.despertar(); break; } }
        return;
      }
      case 'aullar': if (this.reloj > DURA.aullar) this.pon('patrulla', 'caminar'); return;
      case 'trepando':
        if (this.reloj > 2.5) { this.pon('aullar', 'aullar'); this.eventos.push({ tipo: 'g_aullido', x: this.x, y: this.y, z: this.z }); }
        return;
      case 'zarpazo': case 'morder': case 'anuncia': case 'embestida': case 'pausa': this.atacar(dt); return;
      default: break;
    }
    const v = this.ver(vista);
    if (v) { this.presa = v.id; this.sinVer = 0; if (this.estado !== 'caza') { this.pon('caza', 'correr'); this.eventos.push({ tipo: 'g_aullido', x: this.x, y: this.y, z: this.z }); } }
    if (this.estado === 'caza') {
      const j = this.js.find((q) => q.id === this.presa);
      this.sinVer = v ? 0 : this.sinVer + dt;
      if (!j || this.sinVer > 5 || Math.abs(j.y - this.y) > 3 || zonaSeguraLab(j.x, j.z, j.y)) { this.presa = null; this.meta = j && Math.abs(j.y - this.y) < 3 ? { x: j.x, z: j.z } : { x: this.x, z: this.z }; this.pon('investigar', 'caminar'); return; }
      if (this.sinVer < 1.5) this.meta = { x: j.x, z: j.z };
      if (this.elegirAtaque(j)) return;
      this.ir(this.meta.x, this.meta.z, this.n.vel, dt); this.pasoClip(); return;
    }
    if (this.estado === 'investigar') { if (this.ir(this.meta.x, this.meta.z, 2.2, dt) < 1.6 || this.reloj > 14) { if (this.espera > 3) { this.espera = 0; this.pon('patrulla', 'caminar'); } else this.espera += dt; } this.pasoClip(); return; }
    // patrulla
    this.subir -= dt;
    if (energia && this.subir <= 0) { this.subir = 45 + this.azar() * 25; if (this.trepar()) return; }
    const r = pisoDe(this.y) === 0 ? RONDA.sotano : RONDA.piso, p = r[this.paso % r.length];
    if (this.ir(p[0], p[1], 1.7, dt) < 1.4 || this.trabado > 4) { this.paso++; this.trabado = 0; this.camino = null; }
    this.pasoClip();
  }
  /** Sube por el Pozo y aparece en un piso donde haya alguien, lejos y sin que lo vean. */
  private trepar(): boolean {
    const pisos = [...new Set(this.js.filter((j) => !zonaSeguraLab(j.x, j.z, j.y) && salaEn(j.x, j.y, j.z) !== 'exterior').map((j) => pisoDe(j.y)))].filter((p) => p !== 3 && p !== pisoDe(this.y));
    if (!pisos.length) return false;
    const piso = pisos[Math.floor(this.azar() * pisos.length)], y = NIVELES[piso];
    const l = RONDA.piso.filter(([x, z]) => this.js.every((j) => Math.abs(j.y - y) > 2 || (Math.hypot(j.x - x, j.z - z) > 13 && !this.w.seVe(j.x, j.y + 1, j.z, x, y + 1.5, z))));
    if (!l.length) { this.subir = 6; return false; }
    const [x, z] = l[Math.floor(this.azar() * l.length)];
    this.x = x; this.z = z; this.y = this.w.pisoEn(x, z, y + 0.3); this.camino = null; this.paso = 0; this.pon('trepando', 'acechar'); this.eventos.push({ tipo: 'g_trepa', piso }); return true;
  }
  private ver(vista: number): JugadorGuardian | null {
    let m: JugadorGuardian | null = null, md = Infinity;
    for (const j of this.js) {
      if (j.oculto || Math.abs(j.y - this.y) > 2.5 || zonaSeguraLab(j.x, j.z, j.y)) continue;
      const d = Math.hypot(j.x - this.x, j.z - this.z), alcance = vista * (j.postura === 'de_pie' ? 1 : j.postura === 'agachado' ? 0.65 : 0.4) * (j.linterna ? 1.35 : 1) * (this.estado === 'caza' ? 1.6 : 1);
      if (d > alcance || d >= md) continue;
      if (d > 2.5 && Math.abs(giro(Math.atan2(j.x - this.x, j.z - this.z) - this.yaw)) > 1.25 && this.estado !== 'caza') continue;
      if (this.w.seVe(this.x, this.y + 2, this.z, j.x, j.y + 0.7, j.z)) { m = j; md = d; }
    }
    return m;
  }

  // ---------- ataques: cada uno se anuncia antes de pegar ----------
  private elegirAtaque(j: JugadorGuardian): boolean {
    const d = Math.hypot(j.x - this.x, j.z - this.z), a = Math.abs(giro(Math.atan2(j.x - this.x, j.z - this.z) - this.yaw));
    if (Math.abs(j.y - this.y) > 1.5) return false;
    if (d < 3.3 * this.k && a < 0.9) { const k = this.ultimo === 'zarpazo' ? 'morder' : 'zarpazo'; this.presa = j.id; this.pego = false; this.ultimo = k; this.pon(k, k); this.eventos.push({ tipo: 'g_anuncia', ataque: k }); return true; }
    if (this.pelea && d > 5 && d < 13 && a < 0.35 && this.ultimo !== 'embestida') { this.presa = j.id; this.ultimo = 'embestida'; this.pego = false; this.pon('anuncia', 'acechar'); this.eventos.push({ tipo: 'g_anuncia', ataque: 'embestida' }); return true; }
    return false;
  }
  private atacar(dt: number): void {
    const j = this.js.find((q) => q.id === this.presa);
    if (this.estado === 'pausa') { if (j) this.girar(Math.atan2(j.x - this.x, j.z - this.z), dt * 0.8); if (this.reloj > (this.pelea ? this.n.pausa : 1.4)) this.pon('caza', 'correr'); return; }
    if (this.estado === 'anuncia') {
      if (j && this.reloj < 0.8) { this.girar(Math.atan2(j.x - this.x, j.z - this.z), dt * 2.5); }
      if (this.reloj > 1.15) { this.cargaDe = { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }; this.pon('embestida', 'correr'); }
      return;
    }
    if (this.estado === 'embestida') {
      const ax = this.x, az = this.z; this.avanzar(this.cargaDe.x * 9.5 * dt, this.cargaDe.z * 9.5 * dt); this.vel = Math.hypot(this.x - ax, this.z - az) / dt;
      if (!this.pego) for (const q of this.js) if (Math.abs(q.y - this.y) < 1.5 && Math.hypot(q.x - this.x - this.cargaDe.x, q.z - this.z - this.cargaDe.z) < 1.5) { this.pegar(q, 1.35); this.pego = true; }
      if (this.reloj > 1.1 || (this.reloj > 0.15 && this.vel < 2)) this.pon('pausa', 'reposo');
      return;
    }
    const z = this.estado === 'zarpazo', golpe = z ? 0.62 : 0.55;
    if (j && this.reloj < golpe * 0.6) this.girar(Math.atan2(j.x - this.x, j.z - this.z), dt * 1.5);
    if (!this.pego && this.reloj >= golpe) {
      this.pego = true;
      for (const q of this.js) { const d = Math.hypot(q.x - this.x, q.z - this.z), a = Math.abs(giro(Math.atan2(q.x - this.x, q.z - this.z) - this.yaw)); if (Math.abs(q.y - this.y) < 1.5 && !q.oculto && d < (z ? 3.5 : 3.1) * this.k && a < (z ? 1.05 : 0.5) && (z || q.id === this.presa)) this.pegar(q, z ? 1 : 1.2); }
    }
    if (this.reloj > DURA[z ? 'zarpazo' : 'morder']) this.pon('pausa', 'reposo');
  }
  private pegar(j: JugadorGuardian, k: number): void { this.eventos.push({ tipo: 'g_golpe', jugadorId: j.id, dano: Math.round(this.n.dano * k), x: j.x, y: j.y + 0.7, z: j.z }); }

  // ---------- la pelea en el Pozo ----------
  private enPosicion(): void { this.x = 0; this.y = -6; this.z = -1.5; this.yaw = 0; this.camino = null; this.calor = 0; this.fase = 1; this.k = 1; this.cambiar = false; }
  private tickPelea(dt: number): void {
    const dentro = this.js.filter((j) => enPozo(j));
    // tantos nucleos como rescatadores conectados, de uno a cuatro
    const n = lim(this.js.length, 1, 4); this.activos = this.derrotado() ? [] : NUCLEOS.slice(0, n).map((q) => q.id);
    switch (this.estado) {
      case 'derrota': { const k = lim(this.reloj / 3.5, 0, 1); this.x += (ANILLO.x - this.x) * k * 0.12; this.z += (ANILLO.z - this.z) * k * 0.12; return; }
      case 'aturdido': if (this.reloj > 5) { this.calor = 0; this.pon('aullar', 'aullar'); this.eventos.push({ tipo: 'g_se_levanta' }); } return;
      case 'arrastrado': {
        const d = Math.hypot(this.x - ANILLO.x, this.z - (ANILLO.z + 3)); if (d > 0.1) this.avanzar(((ANILLO.x - this.x) / d) * Math.min(d, 2.4 * dt), ((ANILLO.z + 3 - this.z) / d) * Math.min(d, 2.4 * dt));
        if (this.reloj > 3 && this.cambiar) { this.cambiar = false; this.fase = 2; this.calor = 0; this.lit = []; this.pon('protegido', 'aullar'); this.eventos.push({ tipo: 'g_fase', fase: 2 }, { tipo: 'g_aullido', x: this.x, y: this.y, z: this.z }); return; }
        if (this.reloj > 3) { this.calor = 0; this.pon('aullar', 'aullar'); this.eventos.push({ tipo: 'g_se_levanta' }); } return;
      }
      // Encerrado en el anillo mientras los portales traen ayuda
      case 'protegido': {
        this.activos = []; this.lit = []; this.calor = 0;
        const d = Math.hypot(this.x - ANILLO.x, this.z - (ANILLO.z + 0.6)); if (d > 0.15) this.avanzar(((ANILLO.x - this.x) / d) * Math.min(d, 2.2 * dt), ((ANILLO.z + 0.6 - this.z) / d) * Math.min(d, 2.2 * dt));
        this.girar(0, dt); if (this.clip === 'aullar' && this.tClip > DURA.aullar) { this.clip = 'acechar'; this.tClip = 0; } return;
      }
      default: break;
    }
    // si nadie queda en el Pozo se calma y los espera
    if (!dentro.length) { this.solo += dt; this.calor = 0; this.lit = []; if (this.solo > 3 && this.estado !== 'patrulla') { this.pon('patrulla', 'caminar'); } if (this.estado === 'patrulla') { this.ir(0, -1.5, 1.7, dt); this.pasoClip(); } return; }
    this.solo = 0;
    this.alumbrar(dt, dentro);
    if (this.calor >= 1) { this.calor = 1; this.lit = []; this.pon('aturdido', 'aturdido'); this.eventos.push({ tipo: 'g_aturdido' }); return; }
    switch (this.estado) {
      case 'aullar': if (this.reloj > DURA.aullar * 0.7) this.pon('caza', 'correr'); return;
      case 'ciego': if (this.reloj > 4) this.pon('caza', 'correr'); return;
      case 'zarpazo': case 'morder': case 'anuncia': case 'embestida': case 'pausa': this.atacar(dt); return;
      default: break;
    }
    if (this.estado !== 'caza') this.pon('caza', 'correr');
    let j = dentro.find((q) => q.id === this.presa);
    if (!j || this.reloj > 5) { this.reloj = 0; j = dentro.reduce((a, b) => (Math.hypot(b.x - this.x, b.z - this.z) * (0.7 + this.azar() * 0.6) < Math.hypot(a.x - this.x, a.z - this.z) ? b : a)); this.presa = j.id; }
    if (this.elegirAtaque(j)) return;
    const d = Math.hypot(j.x - this.x, j.z - this.z);
    if (d > 2.6) this.ir(j.x, j.z, this.n.vel * 0.72, dt); else this.girar(Math.atan2(j.x - this.x, j.z - this.z), dt * 1.8);
    this.pasoClip();
  }
  /** Cada linterna sirve para un nucleo y hacen falta todas a la vez. */
  private alumbrar(dt: number, dentro: JugadorGuardian[]): void {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const ve = dentro.map((j) => this.activos.filter((id) => {
      if (!j.linterna || j.oculto || !j.haz) return false;
      const q = NUCLEOS[id - 1], x = this.x + (c * q.p[0] + s * q.p[2]) * this.k, z = this.z + (-s * q.p[0] + c * q.p[2]) * this.k, y = this.y + q.p[1] * this.k;
      const [ox, oy, oz] = j.haz.o, vx = x - ox, vy = y - oy, vz = z - oz, d = Math.hypot(vx, vy, vz);
      if (d > HAZ_ALCANCE || (d > 0.8 && (vx * j.haz.d[0] + vy * j.haz.d[1] + vz * j.haz.d[2]) / d < HAZ_COS)) return false;
      const nx = c * q.n[0] + s * q.n[1], nz = -s * q.n[0] + c * q.n[1];
      return (-vx * nx - vz * nz) / (Math.hypot(vx, vz) * Math.hypot(nx, nz) + 1e-6) > -0.1; // no se alumbra a traves del cuerpo
    }));
    const de = new Map<number, number>(); // nucleo -> linterna
    const asignar = (i: number, visto: Set<number>): boolean => { for (const id of ve[i]) { if (visto.has(id)) continue; visto.add(id); const o = de.get(id); if (o === undefined || asignar(o, visto)) { de.set(id, i); return true; } } return false; };
    for (let i = 0; i < dentro.length; i++) asignar(i, new Set());
    this.lit = [...de.keys()].sort();
    // En la ultima fase las armas de juguete ayudan: cada una lo debilita y no deja que se enfrie
    const armas = this.fase === 3 ? dentro.filter((j) => j.arma && j.haz && this.leDa(j)).length : 0;
    this.calor = this.lit.length === this.activos.length ? this.calor + dt / (this.fase === 3 ? 6 : 3.4) : Math.max(0, this.calor - (armas ? 0 : dt * (this.fase === 3 ? 0.5 : 1.2)));
    this.calor += (armas * dt) / 9; if (this.fase === 3) this.calorMax = Math.max(this.calorMax, Math.min(1, this.calor));
  }

  private leDa(j: JugadorGuardian): boolean {
    const [ox, , oz] = j.haz!.o, [dx, , dz] = j.haz!.d, vx = this.x - ox, vz = this.z - oz, d = Math.hypot(vx, vz);
    return d < 10 && (d < 2 || (vx * dx + vz * dz) / (d * (Math.hypot(dx, dz) || 1)) > 0.93);
  }

  // ---------- movimiento ----------
  private girar(a: number, max: number): void { this.yaw = giro(this.yaw + lim(giro(a - this.yaw), -max, max)); }
  private avanzar(dx: number, dz: number): void {
    const p = this.w.mover(this.x, this.z, this.y, dx, dz, RADIO, ALTO);
    if (this.pelea && (p.x < -8.6 || p.x > 8.6 || p.z < -10.6 || p.z > 2.6)) return;
    this.x = p.x; this.z = p.z; this.y = p.y;
  }
  private ir(x: number, z: number, v: number, dt: number): number {
    const d = Math.hypot(x - this.x, z - this.z); if (d < 0.1) return d;
    let tx = x, tz = z;
    if (this.recto(x, z, Math.min(d, 6))) this.camino = null;
    else {
      if (this.t >= this.sigRuta) { this.sigRuta = this.t + 0.8; const k = Math.min(1, 26 / d); this.camino = this.w.buscarRuta(this.x, this.z, this.y, this.x + (x - this.x) * k, this.z + (z - this.z) * k, RADIO, ALTO, 2500); }
      if (this.camino) { while (this.camino.length > 1 && Math.hypot(this.camino[0].x - this.x, this.camino[0].z - this.z) < 0.6) this.camino.shift(); if (this.camino.length) { tx = this.camino[0].x; tz = this.camino[0].z; } }
    }
    const l = Math.hypot(tx - this.x, tz - this.z) || 1, p = Math.min(l, v * dt), ax = this.x, az = this.z;
    this.girar(Math.atan2(tx - this.x, tz - this.z), dt * 3.2);
    this.avanzar(((tx - this.x) / l) * p, ((tz - this.z) / l) * p);
    this.vel = Math.hypot(this.x - ax, this.z - az) / dt; this.trabado = this.vel < v * 0.3 ? this.trabado + dt : Math.max(0, this.trabado - dt);
    return Math.hypot(x - this.x, z - this.z);
  }
  private recto(x: number, z: number, hasta: number): boolean {
    const d = Math.hypot(x - this.x, z - this.z), ux = (x - this.x) / d, uz = (z - this.z) / d; let y = this.y;
    for (let r = 0.5; r <= hasta; r += 0.5) { const px = this.x + ux * r, pz = this.z + uz * r, q = this.w.pisoEn(px, pz, y); if (Math.abs(q - y) > 0.45 || !this.w.cabe(px, pz, q, RADIO, ALTO)) return false; y = q; }
    return true;
  }
  private pasoClip(): void { const c: ClipGuardian = this.vel < 0.2 ? 'reposo' : this.vel < 2.6 ? 'caminar' : 'correr'; if (c !== this.clip) { this.clip = c; this.tClip = 0; } }
  private pon(e: EstadoDelGuardian, c: ClipGuardian): void { this.estado = e; this.reloj = 0; if (c !== this.clip || c === 'zarpazo' || c === 'morder' || c === 'aullar') { this.clip = c; this.tClip = 0; } }
  private azar(): number { this.s = (this.s * 1664525 + 1013904223) >>> 0; return this.s / 4294967296; }

  snapshot(): GuardianSnapshot {
    const r = (v: number): number => Math.round(v * 100) / 100;
    return { x: r(this.x), y: r(this.y), z: r(this.z), yaw: r(this.yaw), clip: this.clip, t: r(this.tClip), v: r(this.vel), estado: this.estado, nucleos: this.enPelea() ? this.activos : [], alumbrados: this.lit, calor: r(this.calor), ronda: this.ronda, rondas: this.n.rondas, fase: this.fase, vida: r(this.vidaRestante()), visible: this.estado !== 'trepando' && !(this.estado === 'derrota' && this.reloj > 4.5) };
  }
}
