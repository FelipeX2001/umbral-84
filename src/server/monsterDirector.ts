// Umbral 84: comportamiento de los monstruos en multijugador. Corre SOLO en el servidor, uno por sala.
// No depende de three.js. Probado aparte con Node sobre el mapa real.
import { RUIDO_MAULLIDO, type Maullido } from '../shared/maullidos';
import { ENEMIGOS, MAPA, RUTA_DEMONIO_CASA, enAgua, terreno as terrenoBosque } from '../game/assets/forest3d/forestLayout';
import type { Vegetacion } from '../game/assets/forest3d/forestLayout';
import { POSTURAS } from '../game/assets/forest3d/worldCollision';
import type { Postura, WorldCollision } from '../game/assets/forest3d/worldCollision';
import { MONSTER_INFO } from '../game/assets/monsters3d/monsterData';
import type { MonsterModel } from '../game/assets/monsters3d/monsterData';
import { LUGARES_IMITADOR, MODELO_DE } from '../game/assets/monsters3d/monsterSpawns';
import type { CatModelId } from '../game/characters';
import { DISTANCIA_ENVIO, VIDA_MAXIMA } from '../shared/monsterShared';
import type { MonsterEvent, MonsterSnapshot } from '../shared/monsterShared';
import { ARMAS, TOLERANCIA_SIRENA, type ArmaId, type GustosSirena } from '../shared/armas';

export type DificultadMonstruos = 'normal' | 'hard' | 'nightmare';

/** Lo que cambia entre el bosque, el pueblo y el laboratorio. Sin este dato el director usa el bosque. */
export interface MundoMonstruos {
  /** y: altura del piso donde empieza, solo si hay varios pisos. nivel: 0 aparece siempre, 1 desde dificil, 2 solo en pesadilla */
  enemigos: { id: string; tipo: 'stalker' | 'runner' | 'phantom'; ruta: [number, number][]; y?: number; nivel?: 0 | 1 | 2 }[];
  lugaresImitador: { id: string; x: number; z: number; yaw: number }[];
  terreno: (x: number, z: number) => number;
  /** nadie persigue ahi: donde llegan y reaparecen los jugadores */
  zonaSegura: (x: number, z: number, y: number) => boolean;
  limites: { x0: number; x1: number; z0: number; z1: number };
  /** el edificio tiene luz: los monstruos ven el doble de lejos */
  conLuz?: () => boolean;
}

/** Lo que el director necesita saber de cada rescatador en cada tick. */
export interface JugadorVisto {
  id: string;
  x: number; y: number; z: number;
  postura: Postura;
  /** 0 a 1 */
  moveMag: number;
  corriendo: boolean;
  linterna: boolean;
  enfocada: boolean;
  /** true si esta dentro de un escondite */
  oculto: boolean;
  /** origen y direccion reales del haz */
  haz?: { o: [number, number, number]; d: [number, number, number] };
  /** el arma que esta usando ahora mismo, con carga */
  arma?: ArmaId | null;
  /** tiene las patas ocupadas en un acertijo: los monstruos le avisan antes de pegar */
  ocupado?: boolean;
}

/** Puerta que un demonio puede romper. No incluir muebles ni la puerta trasera con llave. */
export interface PuertaMonstruo { key: string; x: number; z: number; cerrada: boolean; conLlave: boolean }

interface Tipo {
  patrulla: number; caza: number; busca: number;
  alcance: number; dano: number;
  /** segundos de luz enfocada para aturdirlo, cuanto dura y cuanto resiste despues */
  aturde: number; dura: number; resiste: number;
  radio: number; alto: number;
  oido: number; vista: number;
  /** se aleja de su ruta hasta aqui */
  correa: number;
  descanso: number;
}
const TIPOS: Record<MonsterModel, Tipo> = {
  demonio: { patrulla: 1.1, caza: 3.7, busca: 1.9, alcance: 2.1, dano: 45, aturde: 1.0, dura: 4.5, resiste: 6, radio: 0.5, alto: 1.95, oido: 1, vista: 1, correa: 42, descanso: 1.4 },
  lobo: { patrulla: 1.6, caza: 5.2, busca: 2.8, alcance: 1.8, dano: 25, aturde: 0.5, dura: 4, resiste: 5, radio: 0.45, alto: 1.4, oido: 1.5, vista: 0.8, correa: 48, descanso: 1.1 },
  fantasma: { patrulla: 0.9, caza: 2.7, busca: 1.4, alcance: 1.9, dano: 18, aturde: 1.2, dura: 5, resiste: 6, radio: 0.4, alto: 1.6, oido: 0.4, vista: 1, correa: 34, descanso: 1.8 },
  imitador: { patrulla: 1, caza: 5, busca: 2.6, alcance: 1.9, dano: 35, aturde: 0.8, dura: 3, resiste: 99, radio: 0.45, alto: 1.4, oido: 1, vista: 1, correa: 40, descanso: 1.3 },
};
/** segundos que ronda a alguien ocupado antes de pegar */
const AVISO: Record<DificultadMonstruos, number> = { normal: 5, hard: 3.8, nightmare: 2.8 };
/** segundos seguidos de agua para que salga corriendo, y cuanto tarda en volver a molestar */
const MOJAR = 1.1;
const SUSTO: Record<DificultadMonstruos, number> = { normal: 14, hard: 9, nightmare: 5 };
/** calma: segundos en que ignora a todos despues de aturdido. respiro: pausa despues de acertar un golpe. */
interface Nivel { vel: number; dano: number; oido: number; calma: number; respiro: number }
const NIVEL: Record<DificultadMonstruos, Nivel> = {
  normal: { vel: 0.9, dano: 0.7, oido: 0.8, calma: 10, respiro: 2.6 },
  hard: { vel: 1, dano: 1, oido: 1, calma: 5, respiro: 1.4 },
  nightmare: { vel: 1.08, dano: 1.2, oido: 1.2, calma: 2, respiro: 0.7 },
};
/** Enemigos de forestLayout que participan en cada dificultad: 10, 14 y los 17. */
const EN_NORMAL = new Set([
  'demonio_cabana', 'demonio_aserradero', 'demonio_mina', 'guardian',
  'lobo_campamento_1', 'lobo_arroyo', 'lobo_torre_1', 'lobo_norte_1', 'fantasma_lago', 'fantasma_cementerio',
]);
const EN_DIFICIL = new Set([...EN_NORMAL, 'lobo_campamento_2', 'lobo_radio', 'demonio_lago', 'fantasma_mina']);

/** Radio en metros en que se oye cada cosa, antes del oido de cada monstruo. */
export const RUIDO = { correr: 14, caminar: 5.5, agachado: 1.6, acostado: 0.8, maullido: 20, puerta: 9, valvula_error: 24, reloj: 8, compuerta: 35, alarma: 45, telefono: 30 } as const;

/** La piscina y la casa de inicio: nadie entra persiguiendo, para que quien reaparece tenga respiro. */
export function zonaSegura(x: number, z: number): boolean { return Math.abs(x) < 17 && z > -21; }
const BOSQUE: MundoMonstruos = {
  enemigos: ENEMIGOS.map((e) => ({ ...e, nivel: EN_NORMAL.has(e.id) ? 0 : EN_DIFICIL.has(e.id) ? 1 : 2 })),
  lugaresImitador: LUGARES_IMITADOR, terreno: terrenoBosque, zonaSegura, limites: MAPA,
};

/**
 * Monstruos de mas para grupos grandes. Primero entran los que el mapa guarda para dificultades mas altas;
 * si ya salieron todos, llega una pareja que hace una ruta conocida empezando por otro punto. Nunca un demonio de mas.
 */
function refuerzos(todos: MundoMonstruos['enemigos'], salen: MundoMonstruos['enemigos'], cuantos: number): MundoMonstruos['enemigos'] {
  const suave = (e: { tipo: string }): boolean => e.tipo !== 'stalker';
  const reserva = todos.filter((e) => suave(e) && !salen.includes(e)).sort((a, b) => (a.nivel ?? 0) - (b.nivel ?? 0));
  const parejas = salen.filter(suave).map((e) => { const m = Math.ceil(e.ruta.length / 2); return { ...e, id: `${e.id}_par`, ruta: [...e.ruta.slice(m), ...e.ruta.slice(0, m)] }; });
  return [...reserva, ...parejas].slice(0, Math.max(0, cuantos));
}

const VISION_COS = Math.cos((72 * Math.PI) / 180);
const LUZ_ALCANCE = 14, LUZ_COS = Math.cos((15 * Math.PI) / 180);
const APAGON = 'demonio_casa';

type Estado = 'patrulla' | 'alerta' | 'caza' | 'buscar' | 'investigar' | 'golpear' | 'puerta' | 'aturdido' | 'aullar' | 'disfraz' | 'imitar' | 'revelar' | 'ido' | 'acechar' | 'llamado' | 'huir' | 'vencido';
interface Punto { x: number; z: number }

interface Monstruo {
  id: string; m: MonsterModel; t: Tipo;
  x: number; y: number; z: number; yaw: number;
  ruta: Punto[]; paso: number; centro: Punto;
  estado: Estado; reloj: number;
  presa: string | null; visto: Punto; perdido: number;
  luz: number; resiste: number;
  camino: Punto[] | null; sigRuta: number; trabado: number;
  clip: string; n: number; vel: number;
  golpeo: boolean; espera: number; sigAullido: number;
  puerta: string | null; girado: number;
  /** solo el Imitador */
  lugar: string | null; sigMaullido: number;
  y0: number | undefined;
  /** guion del apagon: recorre la casa una vez y se va */
  guion: boolean; edad: number;
  calma: number; acerto: boolean;
  /** 0 a 1: que tan mojado esta */
  efecto: number; quien: string | null;
  /** ya le aviso a esta persona, hasta que tiempo vale */
  aviso: string | null; avisoHasta: number;
  /** llamado por portales del Guardian: caen facil y no vuelven */
  invocado: boolean;
}

interface Vida { vida: number; invulnerable: number; sinDano: number }

const lim = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const giro = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class MonsterDirector {
  private monstruos: Monstruo[] = [];
  private vidas = new Map<string, Vida>();
  private eventos: MonsterEvent[] = [];
  private t = 0;
  private cuadro = 0;
  private rutasEsteTick = 0;
  private ultimoGato: CatModelId;
  private s: number;
  private pasto = new Set<number>();
  private jugadores: JugadorVisto[] = [];
  private escondidos = new Map<string, boolean>();
  private readonly nivel: Nivel;
  private readonly dificultad: DificultadMonstruos;
  private desterrados = false;
  private ultimoTono: Maullido | null = null;
  /** quien juega con que gato: la sala lo mantiene al dia */
  gatos: { id: string; catId: CatModelId }[] = [];

  /**
   * @param w colisiones de ESTA sala
   * @param extras uno por cada rescatador despues del primero
   * @param gatoInicial gato del capturado: el Imitador usa su voz hasta que alguien maulle
   */
  constructor(
    private readonly w: WorldCollision,
    vegetacion: Vegetacion,
    dificultad: DificultadMonstruos,
    semilla: number,
    gatoInicial: CatModelId,
    private readonly puertas: () => PuertaMonstruo[] = () => [],
    private readonly mundo: MundoMonstruos = BOSQUE,
    extras = 0,
  ) {
    this.dificultad = dificultad;
    this.nivel = NIVEL[dificultad];
    this.s = semilla >>> 0 || 1;
    this.ultimoGato = gatoInicial;
    for (const p of vegetacion.plantas) if (p.prop === 'pasto_alto') this.pasto.add(this.celda(p.x, p.z));
    const tope = dificultad === 'normal' ? 0 : dificultad === 'hard' ? 1 : 2;
    const salen = mundo.enemigos.filter((e) => (e.nivel ?? 0) <= tope);
    for (const e of [...salen, ...refuerzos(mundo.enemigos, salen, extras)]) this.crear(e.id, MODELO_DE[e.tipo], e.ruta.map(([x, z]) => ({ x, z })), e.y);
    const im = this.crear('imitador', 'imitador', [{ x: 0, z: -355 }]);
    this.pon(im, 'ido', 'disfraz');
    im.reloj = 20;
  }

  // ---------- lo que llama el servidor ----------

  /** Un ruido puntual: puertas, valvulas, telefonos, alarmas. Los monstruos que lo oyen van a mirar. */
  ruido(x: number, z: number, radio: number, y?: number): void {
    for (const e of this.monstruos) {
      if (y !== undefined && Math.abs(e.y - y) > 3) continue; // otro piso
      if (e.m === 'imitador' || e.m === 'fantasma' || !this.libre(e)) continue;
      if (Math.hypot(e.x - x, e.z - z) > radio * e.t.oido * this.nivel.oido) continue;
      if (this.lejosDeCasa(e, x, z)) continue;
      this.investigar(e, x, z);
    }
  }

  /** Un maullido real. El Imitador lo copia, y puede contestar. */
  maullido(catId: CatModelId, x: number, z: number, tono: Maullido, y?: number, quien?: string): void {
    const susurro = tono === 'si' || tono === 'no';
    this.ultimoGato = catId;
    this.ultimoTono = tono;
    // Quien maulla cerca se roba la atencion: asi se cubre a un companero
    if (quien && !susurro) for (const e of this.monstruos) {
      if (e.presa === null || e.presa === quien || (e.estado !== 'caza' && e.estado !== 'acechar' && e.estado !== 'alerta')) continue;
      if (Math.hypot(e.x - x, e.z - z) > 17 || Math.abs(e.y - (y ?? e.y)) > 3 || this.lejosDeCasa(e, x, z)) continue;
      e.presa = quien; e.visto = { x, z }; e.perdido = 0; e.camino = null; this.pon(e, 'caza');
    }
    this.ruido(x, z, RUIDO_MAULLIDO[tono], y);
    const im = this.monstruos.find((e) => e.m === 'imitador');
    if (im && im.estado === 'disfraz' && Math.hypot(im.x - x, im.z - z) < 45) im.sigMaullido = Math.min(im.sigMaullido, this.t + 1.8 + this.azar() * 1.8);
  }

  /**
   * Sirena del capturado. Si el tono es el que le gusta a un monstruo, se va para alla y olvida a quien perseguia.
   * Casi: solo voltea a mirar. Devuelve cuantos fueron y cuantos voltearon.
   */
  sirena(x: number, y: number, z: number, tono: number, radio: number, gustos: GustosSirena): { van: number; miran: number } {
    let van = 0, miran = 0;
    for (const e of this.monstruos) {
      if (e.estado === 'ido' || e.estado === 'vencido' || e.estado === 'huir' || e.invocado || Math.abs(e.y - y) > 3 || Math.hypot(e.x - x, e.z - z) > radio) continue;
      const falla = Math.abs(tono - gustos[e.m]);
      if (falla <= TOLERANCIA_SIRENA) { van++; e.presa = null; e.camino = null; e.luz = 0; e.visto = { x, z }; e.espera = 0; this.pon(e, 'llamado', e.m === 'fantasma' ? 'flotar' : 'reposo'); }
      else if (falla <= TOLERANCIA_SIRENA * 3) { miran++; if (this.libre(e)) { e.espera = Math.max(e.espera, 2); e.yaw = Math.atan2(x - e.x, z - e.z); } }
    }
    return { van, miran };
  }

  /** Los que salen de los portales en la pelea: persiguen de una y caen facil. */
  invocar(id: string, m: 'lobo' | 'fantasma', x: number, y: number, z: number): void {
    const e = this.crear(id, m, [{ x, z }], y), t = TIPOS[m];
    e.t = { ...t, dano: Math.round(t.dano * 0.4), caza: t.caza * 0.72, aturde: 0.7, resiste: 0, descanso: t.descanso * 1.8 };
    e.invocado = true;
    const j = [...this.jugadores].filter((q) => Math.abs(q.y - y) < 3).sort((a, b) => this.cazadores(a.id, e) - this.cazadores(b.id, e))[0];
    if (j) { e.presa = j.id; e.visto = { x: j.x, z: j.z }; this.pon(e, 'alerta', m === 'fantasma' ? 'aparecer' : 'reposo'); this.eventos.push({ tipo: 'alerta', id, m, x, y, z }); }
  }
  quedan(prefijo: string): number { return this.monstruos.filter((e) => e.id.startsWith(prefijo) && e.estado !== 'vencido' && e.estado !== 'ido').length; }
  /** Reflectores del Pozo: aturden a los invocados. */
  cegarInvocados(): void { for (const e of this.monstruos) if (e.invocado && e.estado !== 'vencido') { e.presa = null; this.pon(e, 'aturdido', 'aturdido'); } }
  /** Cayo el Guardian: se acaban todos. */
  desterrar(): void { this.desterrados = true; for (const e of this.monstruos) if (e.estado !== 'ido' && e.estado !== 'vencido') this.vencer(e); }

  /** Al recoger la llave: un demonio recorre la planta baja de la casa y se va. */
  apagon(): void {
    if (this.monstruos.some((e) => e.id === APAGON)) return;
    const ruta = RUTA_DEMONIO_CASA.map(([x, z]) => ({ x, z }));
    const e = this.crear(APAGON, 'demonio', ruta);
    e.guion = true;
    e.paso = 1;
    this.eventos.push({ tipo: 'alerta', id: e.id, m: e.m, x: e.x, y: e.y, z: e.z });
  }

  /** Dano que no viene de estos monstruos: el Guardian, el humo quimico. Los eventos salen en el siguiente tick. */
  danar(id: string, dano: number, m: MonsterModel | 'guardian', x: number, y: number, z: number): boolean {
    const v = this.vidas.get(id);
    if (!v || this.t < v.invulnerable) return false;
    const d = Math.round(dano * this.nivel.dano);
    v.vida = Math.max(0, v.vida - d); v.sinDano = 0;
    this.eventos.push({ tipo: 'golpe', jugadorId: id, m, dano: d, vida: Math.ceil(v.vida), x, y, z });
    if (v.vida <= 0) { this.eventos.push({ tipo: 'derribado', jugadorId: id, m }); this.reiniciarVida(id); for (const o of this.monstruos) if (o.presa === id) this.soltar(o); } else v.invulnerable = this.t + 1.1;
    return true;
  }

  vidaDe(id: string): number { return Math.ceil(this.vidas.get(id)?.vida ?? VIDA_MAXIMA); }

  /** Llamar cuando un jugador reaparece al inicio, entra tarde o se vuelve a conectar. */
  reiniciarVida(id: string): void { this.vidas.set(id, { vida: VIDA_MAXIMA, invulnerable: this.t + 8, sinDano: 0 }); }

  olvidar(id: string): void {
    this.vidas.delete(id); this.escondidos.delete(id);
    for (const e of this.monstruos) if (e.presa === id) this.soltar(e);
  }

  /** Solo los monstruos cercanos a ese punto. Sin punto, todos: sirve para las camaras del capturado. */
  snapshot(x?: number, z?: number): MonsterSnapshot[] {
    const r: MonsterSnapshot[] = [], q = (v: number): number => Math.round(v * 100) / 100;
    for (const e of this.monstruos) {
      if (e.estado === 'ido' || (e.estado === 'vencido' && e.reloj > 1.2)) continue;
      if (x !== undefined && z !== undefined && Math.hypot(e.x - x, e.z - z) > DISTANCIA_ENVIO) continue;
      const a = e.estado === 'aturdido' ? 3 : e.estado === 'vencido' ? 3 : e.estado === 'caza' || e.estado === 'golpear' || e.estado === 'puerta' || e.estado === 'acechar' ? 2 : e.estado === 'huir' || e.estado === 'llamado' || e.estado === 'alerta' || e.estado === 'buscar' || e.estado === 'investigar' ? 1 : 0;
      r.push({ id: e.id, m: e.m, x: q(e.x), y: q(e.y), z: q(e.z), yaw: q(e.yaw), c: e.clip, n: e.n, v: q(e.vel), a });
    }
    return r;
  }

  /** Avanza la simulacion. Llamar en cada tick del servidor. Devuelve lo que paso. */
  tick(dt: number, jugadores: JugadorVisto[]): MonsterEvent[] {
    this.eventos = this.eventos.length ? this.eventos : [];
    this.t += dt; this.cuadro++; this.rutasEsteTick = 0;
    this.jugadores = jugadores;
    for (const j of jugadores) {
      let v = this.vidas.get(j.id);
      if (!v) { v = { vida: VIDA_MAXIMA, invulnerable: this.t + 5, sinDano: 0 }; this.vidas.set(j.id, v); }
      v.sinDano += dt;
      if (v.sinDano > 10 && v.vida < VIDA_MAXIMA) v.vida = Math.min(VIDA_MAXIMA, v.vida + 4 * dt);
      // si entra al escondite con un monstruo mirandolo, ese monstruo lo sabe
      const antes = this.escondidos.get(j.id) ?? false;
      if (j.oculto && !antes) for (const e of this.monstruos) if (e.presa === j.id && (e.estado === 'caza' || e.estado === 'golpear') && e.perdido > 0.6) this.buscar(e);
      this.escondidos.set(j.id, j.oculto);
    }
    for (let i = this.monstruos.length - 1; i >= 0; i--) {
      const e = this.monstruos[i];
      let cerca = Infinity;
      for (const j of jugadores) cerca = Math.min(cerca, Math.hypot(j.x - e.x, j.z - e.z));
      // lejos de todos: se mueve cada 5 ticks y no busca a nadie
      if (cerca > 85 && this.libre(e) && e.estado !== 'ido') {
        if ((this.cuadro + i) % 5 === 0) this.patrullar(e, dt * 5);
        continue;
      }
      this.pensar(e, dt, i);
      if ((e.guion || e.invocado) && e.estado === 'ido') this.monstruos.splice(i, 1);
    }
    this.separar();
    const r = this.eventos;
    this.eventos = [];
    return r;
  }

  // ---------- interno ----------

  private azar(): number { // mulberry32
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  private celda(x: number, z: number): number { return Math.round(x / 1.5 + 500) * 4096 + Math.round(z / 1.5 + 500); }

  private crear(id: string, m: MonsterModel, ruta: Punto[], y0?: number): Monstruo {
    const p = ruta[0], c = ruta.reduce((a, q) => ({ x: a.x + q.x / ruta.length, z: a.z + q.z / ruta.length }), { x: 0, z: 0 });
    const e: Monstruo = {
      id, m, t: TIPOS[m], x: p.x, z: p.z, y: this.w.pisoEn(p.x, p.z, (y0 ?? this.mundo.terreno(p.x, p.z)) + 0.3), yaw: 0, ruta, paso: 0, centro: c,
      estado: 'patrulla', reloj: 0, presa: null, visto: { ...p }, perdido: 0, luz: 0, resiste: 0,
      camino: null, sigRuta: 0, trabado: 0, clip: m === 'fantasma' ? 'flotar' : 'reposo', n: 0, vel: 0, golpeo: false, espera: this.azar() * 3,
      sigAullido: 0, puerta: null, girado: 0, lugar: null, sigMaullido: 0, y0, guion: false, edad: 0, calma: 0, acerto: false, efecto: 0, quien: null, aviso: null, avisoHasta: 0, invocado: false,
    };
    this.monstruos.push(e);
    return e;
  }
  private pon(e: Monstruo, estado: Estado, clip?: string): void {
    e.estado = estado; e.reloj = 0;
    if (clip) this.anima(e, clip, true);
  }
  private anima(e: Monstruo, clip: string, reinicia = false): void {
    if (e.clip !== clip || (reinicia && !MONSTER_INFO[e.m].clips[clip].ciclo)) { e.clip = clip; e.n = (e.n + 1) % 1000; }
  }
  /** esta tranquilo y puede atender un ruido */
  private libre(e: Monstruo): boolean { return e.estado === 'patrulla' || e.estado === 'buscar' || e.estado === 'investigar'; }
  private lejosDeCasa(e: Monstruo, x: number, z: number): boolean {
    if (e.invocado) return false;
    if (e.guion) return !(Math.abs(x) < 7 && z > -5 && z < 14);
    return Math.hypot(x - e.centro.x, z - e.centro.z) > e.t.correa || this.mundo.zonaSegura(x, z, e.y);
  }
  private jugador(id: string | null): JugadorVisto | undefined { return id === null ? undefined : this.jugadores.find((j) => j.id === id); }
  private valido(j: JugadorVisto): boolean { return this.t >= (this.vidas.get(j.id)?.invulnerable ?? 0); }

  private despejado(e: Monstruo, j: JugadorVisto): boolean {
    return this.w.seVe(e.x, e.y + e.t.alto * 0.85, e.z, j.x, j.y + POSTURAS[j.postura].alto * 0.75, j.z);
  }
  /** Que tan lejos nota a un jugador con los ojos. */
  private alcanceVista(e: Monstruo, j: JugadorVisto): number {
    // El Ahogado casi no ve en la oscuridad: persigue la luz.
    if (e.m === 'fantasma') return j.enfocada ? 22 : j.linterna ? 17 : 3.6;
    if (j.enfocada) return 20 * e.t.vista;
    if (j.linterna) return 15.5 * e.t.vista;
    if (j.postura !== 'de_pie' && this.pasto.has(this.celda(j.x, j.z))) return 2.5;
    return (j.postura === 'de_pie' ? 6.8 : j.postura === 'agachado' ? 3.1 : 1.75) * (e.estado === 'caza' || this.mundo.conLuz?.() ? 2 : 1);
  }
  private ve(e: Monstruo, j: JugadorVisto): boolean {
    if (j.oculto || !this.valido(j) || Math.abs(j.y - e.y) > 1.8) return false;
    if (!e.guion && this.mundo.zonaSegura(j.x, j.z, j.y)) return false;
    const dx = j.x - e.x, dz = j.z - e.z, d = Math.hypot(dx, dz);
    if (d > this.alcanceVista(e, j)) return false;
    // en caza no hace falta que este de frente
    if (d > 2 && e.m !== 'fantasma' && e.estado !== 'caza' && (Math.sin(e.yaw) * dx + Math.cos(e.yaw) * dz) / d < VISION_COS) return false;
    return this.despejado(e, j);
  }
  private oye(e: Monstruo, j: JugadorVisto): boolean {
    if (j.oculto || j.moveMag < 0.15 || !this.valido(j)) return false;
    const base = j.postura === 'acostado' ? RUIDO.acostado : j.postura === 'agachado' ? RUIDO.agachado : j.corriendo ? RUIDO.correr : RUIDO.caminar;
    const agua = this.mundo === BOSQUE && enAgua(j.x, j.z, j.y) ? 2 : 1;
    return Math.hypot(j.x - e.x, j.z - e.z) < base * agua * e.t.oido * this.nivel.oido && Math.abs(j.y - e.y) < 2.4;
  }
  /** Maximo dos monstruos persiguen a la misma persona. */
  private cazadores(id: string, menos: Monstruo): number {
    return this.monstruos.reduce((n, e) => n + (e !== menos && e.presa === id && (e.estado === 'caza' || e.estado === 'golpear' || e.estado === 'alerta' || e.estado === 'acechar') ? 1 : 0), 0);
  }

  private pensar(e: Monstruo, dt: number, i: number): void {
    e.reloj += dt; e.edad += dt;
    if (e.estado === 'vencido') { e.vel = 0; if (e.reloj > 1.3) { this.pon(e, 'ido', e.m === 'imitador' ? 'disfraz' : e.m === 'fantasma' ? 'flotar' : 'reposo'); } return; }
    if (e.estado === 'ido' && (e.m !== 'imitador' || e.invocado || this.desterrados)) return;
    if (e.invocado) {
      // Los de los portales nunca se rinden ni se quedan atascados: la pelea depende de ellos
      if (e.edad > 50) { this.vencer(e); return; }
      if (this.libre(e) && e.reloj > 1.2) {
        const j = this.jugadores.filter((q) => Math.abs(q.y - e.y) < 3 && this.valido(q)).sort((p, q) => Math.hypot(p.x - e.x, p.z - e.z) - Math.hypot(q.x - e.x, q.z - e.z))[0];
        if (j) { e.presa = j.id; e.visto = { x: j.x, z: j.z }; e.perdido = 0; e.camino = null; this.pon(e, 'caza'); }
      }
    }
    if (this.recibirArma(e, dt)) return;
    if (e.estado === 'huir') { this.huir(e, dt); return; }
    // el del apagon nunca se queda a vivir en la casa
    if (e.guion && e.edad > 110 && this.libre(e)) { this.pon(e, 'ido'); return; }
    e.resiste = Math.max(0, e.resiste - dt);
    e.calma = Math.max(0, e.calma - dt);
    if (e.m === 'imitador') { if (this.pensarImitador(e, dt)) return; }
    this.recibirLuz(e, dt);
    switch (e.estado) {
      case 'llamado': {
        const d = this.ir(e, e.visto.x, e.visto.z, e.t.busca * 1.35, dt); this.andar(e);
        if (d < 1.6) { e.vel = 0; e.espera += dt; this.anima(e, e.m === 'fantasma' ? 'flotar' : e.m === 'lobo' ? 'olfatear' : 'reposo'); }
        if (e.espera > 9 || e.reloj > 26) { e.espera = 0; e.calma = 3; this.volver(e); }
        return;
      }
      case 'acechar': this.acechar(e, dt); return;
      case 'patrulla': case 'buscar': case 'investigar': {
        if ((this.cuadro + i) % 2 === 0 && this.percibir(e)) return;
        if (e.estado === 'patrulla') this.patrullar(e, dt); else this.rastrear(e, dt);
        return;
      }
      case 'alerta': {
        const j = this.jugador(e.presa);
        if (j) this.girar(e, Math.atan2(j.x - e.x, j.z - e.z), dt * 5);
        e.vel = 0;
        if (e.reloj < (e.m === 'demonio' ? 1.0 : 0.75)) return;
        if (e.m === 'lobo' && this.t > e.sigAullido && this.monstruos.some((o) => o !== e && o.m === 'lobo' && this.libre(o) && Math.hypot(o.x - e.x, o.z - e.z) < 40)) {
          e.sigAullido = this.t + 30; this.pon(e, 'aullar', 'aullar');
          this.eventos.push({ tipo: 'aullido', id: e.id, x: e.x, y: e.y, z: e.z });
          return;
        }
        this.pon(e, 'caza'); e.perdido = 0; return;
      }
      case 'aullar': {
        e.vel = 0;
        if (e.reloj < 1.5) return;
        for (const o of this.monstruos) if (o !== e && o.m === 'lobo' && this.libre(o) && Math.hypot(o.x - e.x, o.z - e.z) < 40 && !this.lejosDeCasa(o, e.visto.x, e.visto.z)) this.investigar(o, e.visto.x, e.visto.z);
        this.pon(e, 'caza'); e.perdido = 0; return;
      }
      case 'caza': this.cazar(e, dt); return;
      case 'golpear': this.golpear(e, dt); return;
      case 'puerta': this.romper(e); return;
      case 'aturdido': {
        e.vel = 0;
        if (e.reloj < e.t.dura) return;
        e.resiste = e.t.resiste; e.luz = 0; e.calma = this.nivel.calma;
        this.volver(e); return;
      }
      default: return;
    }
  }

  private percibir(e: Monstruo): boolean {
    if (e.calma > 0) return false;
    let mejor: JugadorVisto | null = null, dm = Infinity;
    for (const j of this.jugadores) {
      const d = Math.hypot(j.x - e.x, j.z - e.z);
      if (d < dm && !this.lejosDeCasa(e, j.x, j.z) && this.ve(e, j) && this.cazadores(j.id, e) < 2) { mejor = j; dm = d; }
    }
    if (mejor) {
      e.presa = mejor.id; e.visto = { x: mejor.x, z: mejor.z };
      this.pon(e, 'alerta', e.m === 'fantasma' ? 'aparecer' : e.m === 'demonio' ? 'rugir' : 'reposo');
      this.eventos.push({ tipo: 'alerta', id: e.id, m: e.m, x: e.x, y: e.y, z: e.z });
      return true;
    }
    if (e.m === 'fantasma') return false;
    for (const j of this.jugadores) {
      if (this.lejosDeCasa(e, j.x, j.z) || !this.oye(e, j)) continue;
      if (e.estado === 'investigar') { e.visto = { x: j.x, z: j.z }; e.reloj = Math.min(e.reloj, 1); continue; }
      this.investigar(e, j.x, j.z);
      return true;
    }
    return false;
  }
  private investigar(e: Monstruo, x: number, z: number): void {
    // no sabe el punto exacto
    const a = this.azar() * Math.PI * 2, r = this.azar() * 2.2;
    e.visto = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
    e.camino = null; e.presa = null; e.espera = 0;
    this.pon(e, 'investigar');
  }
  private buscar(e: Monstruo): void { e.presa = null; e.camino = null; e.espera = 0; this.pon(e, 'buscar'); }
  private soltar(e: Monstruo): void { e.presa = null; e.camino = null; if (e.estado === 'caza' || e.estado === 'alerta' || e.estado === 'golpear' || e.estado === 'puerta' || e.estado === 'acechar') this.buscar(e); }
  private volver(e: Monstruo): void {
    e.presa = null; e.camino = null; this.pon(e, 'patrulla');
    let d = Infinity;
    if (!e.guion) e.ruta.forEach((p, k) => { const q = Math.hypot(p.x - e.x, p.z - e.z); if (q < d) { d = q; e.paso = k; } });
  }

  private patrullar(e: Monstruo, dt: number): void {
    if (e.espera > 0) {
      e.espera -= dt; e.vel = 0;
      this.anima(e, e.m === 'fantasma' ? 'flotar' : e.m === 'lobo' && e.id.length % 2 === 0 ? 'olfatear' : 'reposo');
      return;
    }
    const p = e.ruta[e.paso];
    if (this.ir(e, p.x, p.z, e.guion ? 0.95 : e.t.patrulla, dt) < 0.9) {
      e.paso++;
      if (e.paso >= e.ruta.length) { if (e.guion) { this.pon(e, 'ido'); return; } e.paso = 0; }
      if (!e.guion || this.azar() < 0.25) e.espera = 1.5 + this.azar() * 3.5;
    }
    this.andar(e, e.guion);
  }
  /** Va al ultimo punto donde vio u oyo algo, mira alrededor y se rinde. */
  private rastrear(e: Monstruo, dt: number): void {
    const d = e.espera > 0 ? 0 : this.ir(e, e.visto.x, e.visto.z, e.t.busca * this.nivel.vel, dt);
    if (d >= 1.2 && e.reloj < 14) { this.andar(e, true); return; }
    if (e.espera <= 0) { e.espera = 0.01; e.girado = e.yaw; if (e.m === 'lobo') this.anima(e, 'olfatear', true); }
    e.espera += dt; e.vel = 0;
    if (e.m !== 'lobo') this.anima(e, e.m === 'fantasma' ? 'flotar' : 'reposo');
    this.girar(e, e.girado + Math.sin(e.espera * 1.3) * 1.5, dt * 2.4);
    if (e.espera > 4.5) { e.espera = 0; this.volver(e); }
  }

  private cazar(e: Monstruo, dt: number): void {
    const j = this.jugador(e.presa);
    if (!j || !this.valido(j)) { this.soltar(e); return; }
    if (this.lejosDeCasa(e, j.x, j.z) && Math.hypot(e.x - e.centro.x, e.z - e.centro.z) > e.t.correa * 0.7) { this.volver(e); return; }
    if (!e.guion && this.mundo.zonaSegura(j.x, j.z, j.y)) { this.volver(e); return; }
    const d = Math.hypot(j.x - e.x, j.z - e.z);
    if (j.oculto) {
      if (e.m === 'fantasma') { this.buscar(e); return; } // sin luz que seguir, lo pierde
      // lo vio entrar: va directo y lo saca
      if (d < e.t.alcance) { this.eventos.push({ tipo: 'descubierto', jugadorId: j.id }); this.pon(e, 'golpear', 'atacar'); e.golpeo = false; e.acerto = false; return; }
      this.ir(e, j.x, j.z, e.t.caza * this.nivel.vel * 0.8, dt); this.andar(e);
      if (e.reloj > 12) this.buscar(e);
      return;
    }
    if (this.ve(e, j)) { e.perdido = 0; e.visto = { x: j.x, z: j.z }; }
    else {
      e.perdido += dt;
      if (this.oye(e, j)) { e.visto = { x: j.x, z: j.z }; e.perdido = Math.min(e.perdido, 1.2); }
      if (e.perdido > (e.m === 'fantasma' ? 1.2 : 2.6)) { this.buscar(e); return; }
    }
    // Tiene las patas ocupadas: lo ronda unos segundos antes de pegarle
    if (j.ocupado && d < 4.6 && Math.abs(j.y - e.y) < 1.5 && !(e.aviso === j.id && this.t < e.avisoHasta)) {
      const seg = AVISO[this.dificultad];
      this.pon(e, 'acechar'); this.eventos.push({ tipo: 'acecha', id: e.id, jugadorId: j.id, m: e.m, segundos: seg, x: e.x, y: e.y, z: e.z }); return;
    }
    if (d < e.t.alcance && Math.abs(j.y - e.y) < 1.5 && this.despejado(e, j)) { this.pon(e, 'golpear', 'atacar'); e.golpeo = false; e.acerto = false; return; }
    let tx = e.visto.x, tz = e.visto.z;
    // el segundo lobo rodea en vez de seguir al primero
    if (e.m === 'lobo' && d > 4.5 && d < 18) {
      const o = this.monstruos.find((q) => q !== e && q.m === 'lobo' && q.presa === e.presa && q.estado === 'caza');
      if (o && o.id < e.id) {
        const ux = (j.x - o.x), uz = (j.z - o.z), l = Math.hypot(ux, uz) || 1;
        const lado = (e.x - o.x) * uz - (e.z - o.z) * ux > 0 ? 1 : -1;
        tx = j.x + (uz / l) * 4 * lado + (ux / l) * 1.5; tz = j.z - (ux / l) * 4 * lado + (uz / l) * 1.5;
        if (!this.w.cabe(tx, tz, j.y, e.t.radio, e.t.alto)) { tx = j.x; tz = j.z; }
      }
    }
    this.ir(e, tx, tz, e.t.caza * this.nivel.vel, dt);
    this.andar(e);
    if (e.m === 'demonio' && e.trabado > 1 && this.buscarPuerta(e, j)) return;
    if (e.trabado > 3.5) this.buscar(e);
  }

  /** Da vueltas alrededor de alguien ocupado. Si nadie lo distrae, ataca. */
  private acechar(e: Monstruo, dt: number): void {
    const j = this.jugador(e.presa);
    if (!j || !this.valido(j) || j.oculto) { this.soltar(e); if (e.estado === 'acechar') this.buscar(e); return; }
    if (e.reloj > AVISO[this.dificultad]) { e.aviso = j.id; e.avisoHasta = this.t + 14; e.visto = { x: j.x, z: j.z }; e.perdido = 0; this.pon(e, 'caza'); return; }
    const a = Math.atan2(e.x - j.x, e.z - j.z) + 0.5 * (e.id.length % 2 ? 1 : -1);
    if (e.m === 'lobo' || e.m === 'demonio') this.ir(e, j.x + Math.sin(a) * 4.2, j.z + Math.cos(a) * 4.2, 1.5, dt); else e.vel = 0;
    this.girar(e, Math.atan2(j.x - e.x, j.z - e.z), dt * 9);
    this.andar(e, true);
  }

  // ---------- la pistola de agua ----------
  /** true si ya resolvio este tick */
  private recibirArma(e: Monstruo, dt: number): boolean {
    if (e.estado === 'huir' || e.estado === 'ido' || e.estado === 'aullar' && e.reloj < 0.3) return false;
    const j = this.jugadores.find((q) => q.arma && this.apunta(e, q, q.arma));
    if (!j) { e.efecto = Math.max(0, e.efecto - dt * 0.55); return false; }
    e.efecto += dt / (MOJAR * (e.invocado ? 0.6 : 1)); e.quien = j.id;
    if (e.efecto < 1) return false;
    e.efecto = 0;
    if (e.invocado) { this.vencer(e); return true; } // solo los de los portales se deshacen
    this.eventos.push({ tipo: 'huye', id: e.id, m: e.m, quien: j.id, x: e.x, y: e.y, z: e.z });
    e.presa = null; e.camino = null; this.pon(e, 'huir', e.m === 'imitador' ? 'correr' : undefined);
    return true;
  }
  private apunta(e: Monstruo, j: JugadorVisto, a: ArmaId): boolean {
    if (!j.haz || j.oculto || Math.abs(j.y - e.y) > 3) return false;
    const i = ARMAS[a], [ox, oy, oz] = j.haz.o, [dx, , dz] = j.haz.d;
    // se compara solo a lo ancho: en celular apuntar arriba y abajo es dificil
    const vx = e.x - ox, vz = e.z - oz, d = Math.hypot(vx, vz), l = Math.hypot(dx, dz) || 1;
    if (d > i.alcance) return false;
    if (d > 1 && (vx * dx + vz * dz) / (d * l) < i.cos) return false;
    return this.w.seVe(ox, oy, oz, ox + vx * 0.95, e.y + e.t.alto * 0.7, oz + vz * 0.95);
  }
  private vencer(e: Monstruo): void {
    e.presa = null; e.camino = null;
    this.eventos.push({ tipo: 'vencido', id: e.id, m: e.m, x: e.x, y: e.y, z: e.z });
    this.pon(e, 'vencido', 'aturdido');
  }
  private huir(e: Monstruo, dt: number): void {
    const j = this.jugador(e.quien) ?? this.jugadores[0];
    const a = j ? Math.atan2(e.x - j.x, e.z - j.z) : e.yaw;
    const [x, z] = [0, 0.7, -0.7, 1.4, -1.4].map((q) => [e.x + Math.sin(a + q) * 5, e.z + Math.cos(a + q) * 5]).find(([px, pz]) => this.w.cabe(px, pz, this.w.pisoEn(px, pz, e.y), e.t.radio, e.t.alto)) ?? [e.centro.x, e.centro.z];
    this.ir(e, x, z, e.t.caza * 1.05, dt); this.andar(e);
    if (e.reloj > 5) { e.calma = SUSTO[this.dificultad]; e.aviso = null; this.volver(e); }
  }
  private golpear(e: Monstruo, dt: number): void {
    const info = MONSTER_INFO[e.m], dura = info.clips.atacar.dura, j = this.jugador(e.presa);
    e.vel = 0;
    if (j && !e.golpeo) this.girar(e, Math.atan2(j.x - e.x, j.z - e.z), dt * 3.2);
    if (!e.golpeo && e.reloj >= dura * info.momentoGolpe) {
      e.golpeo = true; e.acerto = false;
      if (j && this.valido(j)) {
        const dx = j.x - e.x, dz = j.z - e.z, d = Math.hypot(dx, dz);
        const frente = d < 0.8 || (Math.sin(e.yaw) * dx + Math.cos(e.yaw) * dz) / d > 0.4;
        if (d < e.t.alcance + 0.45 && frente && Math.abs(j.y - e.y) < 1.6 && (j.oculto || this.despejado(e, j))) this.herir(e, j);
      }
    }
    if (e.reloj < dura + e.t.descanso * 0.5 + (e.acerto ? this.nivel.respiro : 0)) { if (e.reloj > dura) this.anima(e, e.m === 'fantasma' ? 'flotar' : 'reposo'); return; }
    if (j && this.valido(j)) { this.pon(e, 'caza'); e.perdido = 0.5; } else this.buscar(e);
  }
  private herir(e: Monstruo, j: JugadorVisto): void {
    const v = this.vidas.get(j.id);
    if (!v) return;
    e.acerto = true;
    v.vida = Math.max(0, v.vida - Math.round(e.t.dano * this.nivel.dano)); v.sinDano = 0;
    this.eventos.push({ tipo: 'golpe', jugadorId: j.id, m: e.m, dano: Math.round(e.t.dano * this.nivel.dano), vida: Math.ceil(v.vida), x: e.x, y: e.y, z: e.z });
    if (v.vida <= 0) {
      this.eventos.push({ tipo: 'derribado', jugadorId: j.id, m: e.m });
      this.reiniciarVida(j.id);
      for (const o of this.monstruos) if (o.presa === j.id) { o.presa = null; if (o !== e) this.soltar(o); }
      return;
    }
    v.invulnerable = this.t + 1.1; // nadie lo golpea dos veces seguidas
    if (e.m === 'fantasma') this.eventos.push({ tipo: 'apagar_linterna', jugadorId: j.id, segundos: 4 });
  }

  /** Demonio frente a una puerta cerrada entre el y su presa. */
  private buscarPuerta(e: Monstruo, j: JugadorVisto): boolean {
    let m: PuertaMonstruo | null = null, dm = 3.2;
    for (const p of this.puertas()) {
      if (!p.cerrada || p.conLlave) continue;
      const d = Math.hypot(p.x - e.x, p.z - e.z);
      if (d < dm && Math.hypot(p.x - j.x, p.z - j.z) < 14) { m = p; dm = d; }
    }
    if (!m) return false;
    e.puerta = m.key; this.pon(e, 'puerta', 'atacar'); e.golpeo = false;
    this.girar(e, Math.atan2(m.x - e.x, m.z - e.z), 9);
    return true;
  }
  private romper(e: Monstruo): void {
    const p = this.puertas().find((q) => q.key === e.puerta), dura = MONSTER_INFO.demonio.clips.atacar.dura;
    e.vel = 0;
    if (!p || !p.cerrada) { e.trabado = 0; this.pon(e, 'caza'); return; }
    const fase = e.reloj % (dura + 0.25), golpes = Math.floor(e.reloj / (dura + 0.25));
    if (fase < 0.1) { if (e.golpeo) { this.anima(e, 'atacar', true); e.golpeo = false; } }
    if (!e.golpeo && fase >= dura * 0.47) {
      e.golpeo = true;
      if (golpes >= 2) {
        this.eventos.push({ tipo: 'rompe_puerta', key: p.key });
        e.trabado = 0; e.camino = null; e.perdido = 0; this.pon(e, 'caza', 'rugir');
      } else this.eventos.push({ tipo: 'golpea_puerta', key: p.key, x: p.x, y: e.y, z: p.z });
    }
  }

  private recibirLuz(e: Monstruo, dt: number): void {
    if (e.estado === 'aturdido' || e.estado === 'ido' || e.estado === 'llamado') return;
    let luces = 0;
    if (e.resiste <= 0) for (const j of this.jugadores) if (this.alumbra(e, j)) luces++;
    if (!luces) { e.luz = Math.max(0, e.luz - dt * 0.6); return; }
    e.luz += dt * (luces > 1 ? 1.5 : 1); // dos linternas ayudan, pero no suman infinito
    if (e.luz < e.t.aturde) return;
    e.luz = 0; e.presa = null; e.camino = null;
    if (e.invocado) { this.vencer(e); return; } // la luz basta con los de los portales
    this.eventos.push({ tipo: 'aturdido', id: e.id, m: e.m, x: e.x, y: e.y, z: e.z });
    this.pon(e, 'aturdido', 'aturdido');
  }
  private alumbra(e: Monstruo, j: JugadorVisto): boolean {
    if (!j.linterna || !j.enfocada || j.oculto || !j.haz) return false;
    const [ox, oy, oz] = j.haz.o, [dx, dy, dz] = j.haz.d;
    // al pecho y a la cabeza
    for (const h of [0.55, 0.9]) {
      const vx = e.x - ox, vy = e.y + e.t.alto * h - oy, vz = e.z - oz, d = Math.hypot(vx, vy, vz);
      if (d > LUZ_ALCANCE) return false;
      if (d < 0.6 || ((vx * dx + vy * dy + vz * dz) / d >= LUZ_COS && this.w.seVe(ox, oy, oz, ox + vx * 0.96, oy + vy * 0.96, oz + vz * 0.96))) return true;
    }
    return false;
  }

  // ---------- el Imitador ----------
  /** Nunca a menos de 25 m de un jugador ni en el lugar anterior; entre los 3 mas cercanos al grupo. */
  private lugarImitador(anterior: string | null): MundoMonstruos['lugaresImitador'][number] | null {
    const cerca = (l: Punto): number => this.jugadores.reduce((m, j) => Math.min(m, Math.hypot(j.x - l.x, j.z - l.z)), Infinity);
    const v = this.mundo.lugaresImitador.filter((l) => l.id !== anterior && cerca(l) >= 25).sort((a, b) => cerca(a) - cerca(b)).slice(0, 3);
    return v.length ? v[Math.min(v.length - 1, Math.floor(this.azar() * v.length))] : null;
  }
  /** true si ya resolvio este tick */
  /** Copia a cualquiera del grupo, menos al que tiene mas cerca: ese sabria que no fue el. Si llamaron, contesta. */
  private vozFalsa(oyente: string | null): { catId: CatModelId; tono: Maullido } {
    const otros = this.gatos.filter((g) => g.id !== oyente);
    const catId = otros.length ? otros[Math.floor(this.azar() * otros.length)].catId : this.ultimoGato;
    const a = this.azar(), contesta = this.ultimoTono === 'ven';
    this.ultimoTono = null;
    return { catId, tono: contesta ? (a < 0.55 ? 'si' : 'ven') : a < 0.6 ? 'ven' : a < 0.8 ? 'peligro' : a < 0.9 ? 'si' : 'no' };
  }

  private pensarImitador(e: Monstruo, dt: number): boolean {
    let cerca = Infinity, quien: JugadorVisto | null = null;
    for (const j of this.jugadores) { const d = Math.hypot(j.x - e.x, j.z - e.z); if (d < cerca) { cerca = d; quien = j; } }
    switch (e.estado) {
      case 'ido': {
        if (e.reloj < 40) return true;
        const l = this.lugarImitador(e.lugar);
        if (!l || !this.jugadores.length) { e.reloj = 34; return true; }
        e.lugar = l.id; e.x = l.x; e.z = l.z; e.y = this.w.pisoEn(l.x, l.z, this.mundo.terreno(l.x, l.z) + 0.3); e.yaw = l.yaw; e.centro = { x: l.x, z: l.z }; e.ruta = [{ x: l.x, z: l.z }];
        e.vel = 0; e.luz = 0; e.resiste = 0; e.sigMaullido = this.t + 4 + this.azar() * 8;
        this.pon(e, 'disfraz', 'disfraz');
        return true;
      }
      case 'disfraz': case 'imitar': {
        e.vel = 0;
        const luz = this.jugadores.some((j) => this.alumbra(e, j));
        if (luz) e.luz += dt; else e.luz = Math.max(0, e.luz - dt);
        // se destapa si te acercas o si lo alumbras medio segundo
        if ((quien && cerca < 4.8 && !quien.oculto && this.valido(quien) && this.despejado(e, quien)) || e.luz > 0.5) {
          const j = quien as JugadorVisto;
          e.presa = j.id; e.visto = { x: j.x, z: j.z }; e.luz = 0; e.resiste = 1.5;
          this.pon(e, 'revelar', 'revelar');
          this.eventos.push({ tipo: 'revelado', id: e.id, x: e.x, y: e.y, z: e.z });
          return true;
        }
        if (e.estado === 'imitar') { if (e.reloj > MONSTER_INFO.imitador.clips.imitar.dura) this.pon(e, 'disfraz', 'disfraz'); return true; }
        if (this.t > e.sigMaullido && cerca < 48) {
          e.sigMaullido = this.t + 13 + this.azar() * 12;
          this.pon(e, 'imitar', 'imitar');
          this.eventos.push({ tipo: 'maullido', ...this.vozFalsa(quien?.id ?? null), x: e.x, y: e.y, z: e.z });
        }
        // nadie cayo: prueba en otro lugar
        else if (e.reloj > 150 && cerca > 30) this.pon(e, 'ido', 'disfraz');
        return true;
      }
      case 'revelar': {
        e.vel = 0;
        const j = this.jugador(e.presa);
        if (j) this.girar(e, Math.atan2(j.x - e.x, j.z - e.z), dt * 2);
        if (e.reloj > MONSTER_INFO.imitador.clips.revelar.dura) { this.pon(e, 'caza'); e.perdido = 0; e.espera = 0; }
        return true;
      }
      case 'patrulla': case 'investigar': case 'buscar': {
        // perdio a su presa o quedo herido por la luz: huye y desaparece cuando nadie lo ve
        const lejos = quien ? Math.atan2(e.x - quien.x, e.z - quien.z) : 0;
        this.ir(e, e.x + Math.sin(lejos) * 6, e.z + Math.cos(lejos) * 6, 5.4, dt); this.andar(e);
        if (e.reloj > 1.5 && (cerca > 22 || !this.jugadores.some((j) => this.despejado(e, j)))) this.pon(e, 'ido', 'disfraz');
        else if (e.reloj > 9) this.pon(e, 'ido', 'disfraz');
        return true;
      }
      case 'llamado': case 'acechar': return false;
      case 'caza': if (e.espera + dt > 14) { e.espera = 0; this.buscar(e); return true; } e.espera += dt; return false;
      default: return false;
    }
  }

  // ---------- movimiento ----------
  private girar(e: Monstruo, a: number, max: number): void { e.yaw = giro(e.yaw + lim(giro(a - e.yaw), -max, max)); }

  /** Avanza hacia un punto y devuelve cuanto falta. */
  private ir(e: Monstruo, x: number, z: number, vel: number, dt: number): number {
    const d = Math.hypot(x - e.x, z - e.z);
    if (d < 0.05) { e.vel = 0; return d; }
    if (e.m === 'fantasma') { // atraviesa arboles, rocas y paredes
      const p = Math.min(d, vel * dt), nx = e.x + ((x - e.x) / d) * p, nz = e.z + ((z - e.z) / d) * p;
      if (nx > this.mundo.limites.x0 + 3 && nx < this.mundo.limites.x1 - 3 && nz > this.mundo.limites.z0 + 3 && nz < this.mundo.limites.z1 - 3) { e.x = nx; e.z = nz; }
      const suelo = this.w.pisoEn(e.x, e.z, e.y + 0.3);
      const piso = e.y > -2 ? Math.max(-0.2, suelo) : suelo; // el tope es para el agua del lago, no para el sótano
      e.y += lim(piso - e.y, -2 * dt, 2 * dt);
      this.girar(e, Math.atan2(x - e.x, z - e.z), dt * 3); e.vel = vel;
      return d - p;
    }
    let tx = x, tz = z;
    const recto = d < 1.2 || this.pasoLibre(e, x, z, Math.min(d, 7));
    if (recto) e.camino = null;
    else {
      const fin = e.camino && e.camino[e.camino.length - 1];
      if ((!fin || Math.hypot(fin.x - x, fin.z - z) > 2.5) && this.t >= e.sigRuta && this.rutasEsteTick < 1) {
        this.rutasEsteTick++; e.sigRuta = this.t + 0.7 + this.azar() * 0.3;
        // muy lejos: apunta a un tramo intermedio para no calcular todo el mapa
        const k = Math.min(1, 26 / d);
        e.camino = this.w.buscarRuta(e.x, e.z, e.y, e.x + (x - e.x) * k, e.z + (z - e.z) * k, e.t.radio, e.t.alto, 2000);
        if (!e.camino) e.sigRuta += 0.8;
      }
      if (e.camino) {
        while (e.camino.length > 1 && Math.hypot(e.camino[0].x - e.x, e.camino[0].z - e.z) < 0.55) e.camino.shift();
        if (e.camino.length) { tx = e.camino[0].x; tz = e.camino[0].z; if (e.camino.length === 1 && Math.hypot(tx - e.x, tz - e.z) < 0.55) e.camino = null; }
      }
    }
    const l = Math.hypot(tx - e.x, tz - e.z) || 1, p = Math.min(l, vel * dt);
    const a = this.w.mover(e.x, e.z, e.y, ((tx - e.x) / l) * p, ((tz - e.z) / l) * p, e.t.radio, e.t.alto);
    const hecho = Math.hypot(a.x - e.x, a.z - e.z);
    if (!e.guion && e.estado !== 'patrulla' && this.mundo.zonaSegura(a.x, a.z, a.y) && !this.mundo.zonaSegura(e.x, e.z, e.y)) { e.trabado += dt; e.vel = 0; return d; }
    this.girar(e, Math.atan2(tx - e.x, tz - e.z), dt * (e.m === 'demonio' ? 5 : 8));
    e.trabado = hecho < p * 0.35 ? e.trabado + dt : Math.max(0, e.trabado - dt * 2);
    e.vel += (hecho / dt - e.vel) * Math.min(1, dt * 10);
    e.x = a.x; e.z = a.z; e.y = a.y;
    // en patrulla y trabado: pasa al punto siguiente
    if (e.estado === 'patrulla' && e.trabado > 5) { e.trabado = 0; e.camino = null; if (!e.guion || e.paso < e.ruta.length - 1) e.paso = (e.paso + 1) % e.ruta.length; }
    return Math.hypot(x - e.x, z - e.z);
  }
  /** Prueba barata: cabe caminando en linea recta. */
  private pasoLibre(e: Monstruo, x: number, z: number, hasta: number): boolean {
    const d = Math.hypot(x - e.x, z - e.z), ux = (x - e.x) / d, uz = (z - e.z) / d;
    let y = e.y;
    for (let r = 0.4; r <= hasta; r += 0.4) {
      const px = e.x + ux * r, pz = e.z + uz * r, py = this.w.pisoEn(px, pz, y);
      if (Math.abs(py - y) > 0.45 || !this.w.cabe(px, pz, py, e.t.radio, e.t.alto)) return false;
      y = py;
    }
    return true;
  }
  /** Elige el clip segun la velocidad real. */
  private andar(e: Monstruo, sigilo = false): void {
    if (e.estado === 'ido' || e.estado === 'aturdido' || e.estado === 'golpear' || e.estado === 'puerta') return;
    if (e.m === 'fantasma') { this.anima(e, e.vel > 0.3 ? 'avanzar' : 'flotar'); return; }
    if (e.vel < 0.15) { if (e.clip !== 'rugir') this.anima(e, 'reposo'); return; }
    if (e.m === 'imitador') { this.anima(e, e.vel > 2.2 ? 'correr' : 'acechar'); return; }
    this.anima(e, e.vel > 2.4 ? 'correr' : sigilo || this.bajoTecho(e) ? 'acechar' : 'caminar');
  }
  /** Adentro el demonio se agacha: de pie no pasa por las puertas. */
  private bajoTecho(e: Monstruo): boolean { return e.m === 'demonio' && this.w.rayo(e.x, e.y + 1.9, e.z, 0, 1, 0, 1.6) < 1.5; }

  private separar(): void {
    for (let i = 0; i < this.monstruos.length; i++) for (let k = i + 1; k < this.monstruos.length; k++) {
      const a = this.monstruos[i], b = this.monstruos[k];
      if (a.m === 'fantasma' || b.m === 'fantasma' || a.estado === 'ido' || b.estado === 'ido') continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d >= 1.2 || d < 1e-4) continue;
      const f = (1.2 - d) * 0.25;
      for (const [e, s] of [[a, -1], [b, 1]] as const) {
        if (e.estado === 'disfraz' || e.estado === 'imitar') continue;
        const p = this.w.mover(e.x, e.z, e.y, (dx / d) * f * s, (dz / d) * f * s, e.t.radio, e.t.alto);
        e.x = p.x; e.z = p.z; e.y = p.y;
      }
    }
  }
}


/** Convierte el estado que ya guarda el servidor en lo que ven los monstruos. */
export function aJugadorVisto(
  id: string,
  s: { x: number; y: number; z: number; postura: Postura; moveMag: number; isSprinting: boolean; flashlightOn: boolean; flashlightFocused: boolean; yaw: number; pitch: number; oculto?: boolean; beamOrigin?: [number, number, number]; beamDir?: [number, number, number] },
  escondido: boolean,
): JugadorVisto {
  const alto = s.y + POSTURAS[s.postura].alto * 0.78;
  let o: [number, number, number] = [s.x, alto, s.z];
  // no acepta un haz que salga lejos del jugador
  if (s.beamOrigin && Math.hypot(s.beamOrigin[0] - s.x, s.beamOrigin[1] - alto, s.beamOrigin[2] - s.z) < 1.8) o = s.beamOrigin;
  let d: [number, number, number] = [Math.sin(s.yaw) * Math.cos(s.pitch), Math.sin(s.pitch), Math.cos(s.yaw) * Math.cos(s.pitch)];
  if (s.beamDir) { const l = Math.hypot(...s.beamDir); if (l > 0.001) d = [s.beamDir[0] / l, s.beamDir[1] / l, s.beamDir[2] / l]; }
  return {
    id, x: s.x, y: s.y, z: s.z, postura: s.postura, moveMag: s.moveMag, corriendo: s.isSprinting && s.moveMag > 0.5,
    linterna: s.flashlightOn, enfocada: s.flashlightOn && s.flashlightFocused, oculto: escondido, haz: { o, d },
  };
}
