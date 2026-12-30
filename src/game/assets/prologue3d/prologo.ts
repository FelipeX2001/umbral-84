// Umbral 84: pasos del prologo. Corre en el servidor, uno por sala. Sin three.js. Probado aparte con Node.
// Llave y corriente van en cualquier orden; despues las dos valvulas, el vaciado y el portal.
import { LUGARES_LLAVE, PISCINA, PORTAL_FONDO, PUNTO_PUERTA, PUNTO_TABLERO, PUNTO_TELE, PUNTO_VALVULA } from './prologoLayout';

export interface JugadorPrologo { id: string; x: number; y: number; z: number }
export type AccionPrologo =
  | { accion: 'recoger_llave' } | { accion: 'abrir_caseta' } | { accion: 'cortar_corriente' }
  /** mantener R: activo true al presionar y false al soltar */
  | { accion: 'girar'; valvula: 'a' | 'b'; activo: boolean };

export type EventoPrologo =
  | { tipo: 'llave'; jugadorId: string } | { tipo: 'caseta_abierta'; jugadorId: string } | { tipo: 'corriente_cortada'; jugadorId: string }
  | { tipo: 'valvula_lista'; valvula: 'a' | 'b' } | { tipo: 'vaciando' } | { tipo: 'piscina_seca' }
  | { tipo: 'cruzo'; jugadorId: string } | { tipo: 'pista'; texto: string } | { tipo: 'fin' };

/** Lo que recibe cada cliente. */
export interface EstadoPrologo {
  llave: boolean;
  /** solo se manda a quien ya esta cerca de la llave: nadie la ve desde lejos */
  llavePos: { x: number; y: number; z: number } | null;
  casetaAbierta: boolean; corriente: boolean;
  /** avance de cada valvula, 0 a 1 */
  a: number; b: number; girandoA: boolean; girandoB: boolean;
  /** 0 llena, 1 vacia */
  vaciado: number;
  portal: boolean;
  cruzaron: string[];
  /** segundos para que el portal se cierre, o null */
  cierre: number | null;
  objetivo: string;
  /** solo para el capturado */
  pistaCapturado?: string;
}

export const ALCANCE = 2.2;
/** Mas corto, para que no se giren a traves de la pared. */
export const ALCANCE_VALVULA = 1.3;
/** Cerca de la tele encendida se lee lo que escribe el capturado, y el lee a los que estan ahi. */
export const RADIO_TELE = 5;
const SEGUNDOS_GIRO = 4, SEGUNDOS_VACIADO = 12, SEGUNDOS_CIERRE = 45, SEGUNDOS_MAXIMO = 420, RADIO_PORTAL = 1.5;

export class Prologo {
  readonly llaveEn: (typeof LUGARES_LLAVE)[number];
  private llave = false; private caseta = false; private corriente = true;
  private giro = { a: 0, b: 0 };
  private manos = new Map<string, 'a' | 'b'>();
  private girando = { a: false, b: false };
  private vaciado = 0; private portal = false; private terminado = false;
  private cruzaron = new Set<string>();
  private cierre: number | null = null;
  private solo = false; private t = 0; private quieto = 0; private pistas = 0;
  private eventos: EventoPrologo[] = [];

  constructor(semilla: number) { this.llaveEn = LUGARES_LLAVE[(Math.imul(semilla ^ 0x5bd1e995, 0x9e3779b1) >>> 8) % LUGARES_LLAVE.length]; }

  /** Devuelve null si se hizo, o el motivo para mostrarlo al jugador. */
  accion(j: JugadorPrologo, a: AccionPrologo): string | null {
    const cerca = (p: { x: number; y: number; z: number }, r = ALCANCE): boolean => Math.hypot(j.x - p.x, j.z - p.z) <= r && Math.abs(j.y - p.y) < 1.6;
    switch (a.accion) {
      case 'recoger_llave':
        if (this.llave) return null;
        if (!cerca(this.llaveEn)) return 'Acércate más.';
        this.llave = true; this.avanzo(); this.eventos.push({ tipo: 'llave', jugadorId: j.id }); return null;
      case 'abrir_caseta':
        if (this.caseta) return null;
        if (!cerca(PUNTO_PUERTA)) return 'Acércate más.';
        if (!this.llave) return 'Está con llave. Debe haber una en la casa.';
        this.caseta = true; this.avanzo(); this.eventos.push({ tipo: 'caseta_abierta', jugadorId: j.id }); return null;
      case 'cortar_corriente':
        if (!this.corriente) return null;
        if (!cerca(PUNTO_TABLERO)) return 'Acércate más.';
        this.corriente = false; this.avanzo(); this.eventos.push({ tipo: 'corriente_cortada', jugadorId: j.id }); return null;
      case 'girar':
        if (!a.activo) { this.manos.delete(j.id); return null; }
        if (this.vaciado > 0) return null;
        if (!this.caseta || !cerca(PUNTO_VALVULA[a.valvula], ALCANCE_VALVULA)) return 'Acércate más.';
        if (this.corriente) return 'La bomba está empujando el agua. Hay que cortar la corriente en la cocina.';
        if (this.giro[a.valvula] >= 1) return null;
        this.manos.set(j.id, a.valvula); return null;
    }
  }

  /** jugadores: rescatadores conectados y cargados, tambien los que ya cruzaron. */
  tick(dt: number, jugadores: JugadorPrologo[]): EventoPrologo[] {
    if (this.terminado) return this.salida();
    this.t += dt; this.quieto += dt;
    const vivos = jugadores.filter((j) => !this.cruzaron.has(j.id));
    this.solo = vivos.length < 2;
    this.girando = { a: false, b: false };
    for (const [id, v] of this.manos) {
      const j = vivos.find((q) => q.id === id), p = PUNTO_VALVULA[v];
      if (!j || Math.hypot(j.x - p.x, j.z - p.z) > ALCANCE_VALVULA) this.manos.delete(id); else this.girando[v] = true;
    }
    if (this.vaciado === 0 && this.caseta && !this.corriente) {
      // con dos o mas hay que girarlas a la vez; solo, una por una
      for (const v of ['a', 'b'] as const) {
        if (this.giro[v] >= 1) continue;
        const otra = v === 'a' ? 'b' : 'a';
        const mueve = this.girando[v] && (this.solo || this.girando[otra] || this.giro[otra] >= 1);
        this.giro[v] = mueve ? Math.min(1, this.giro[v] + dt / SEGUNDOS_GIRO) : Math.max(0, this.giro[v] - dt * 0.12);
        if (this.giro[v] >= 1) { this.avanzo(); this.eventos.push({ tipo: 'valvula_lista', valvula: v }); }
      }
      if (this.giro.a >= 1 && this.giro.b >= 1) { this.vaciado = 1e-4; this.manos.clear(); this.eventos.push({ tipo: 'vaciando' }); }
    }
    if (this.vaciado > 0 && this.vaciado < 1) {
      this.vaciado = Math.min(1, this.vaciado + dt / SEGUNDOS_VACIADO);
      if (this.vaciado >= 1) { this.portal = true; this.avanzo(); this.eventos.push({ tipo: 'piscina_seca' }); }
    }
    if (this.portal) {
      for (const j of vivos) if (Math.hypot(j.x - PORTAL_FONDO.x, j.z - PORTAL_FONDO.z) < RADIO_PORTAL && j.y < PISCINA.fondo + 0.6) {
        this.cruzaron.add(j.id); this.eventos.push({ tipo: 'cruzo', jugadorId: j.id });
        if (this.cierre === null) this.cierre = SEGUNDOS_CIERRE;
      }
      if (this.cierre !== null) this.cierre -= dt;
      if (this.cruzaron.size > 0 && (jugadores.every((j) => this.cruzaron.has(j.id)) || (this.cierre !== null && this.cierre <= 0))) this.acabar();
    }
    this.ayudar();
    if (this.t > SEGUNDOS_MAXIMO && !this.terminado) this.acabar();
    return this.salida();
  }

  /** Para saltarlo por votacion. */
  saltar(): void { this.acabar(); }
  haTerminado(): boolean { return this.terminado; }
  teleEncendida(): boolean { return this.corriente; }
  juntoALaTele(j: JugadorPrologo): boolean { return this.corriente && Math.abs(j.y - PUNTO_TELE.y) < 1.5 && Math.hypot(j.x - PUNTO_TELE.x, j.z - PUNTO_TELE.z) < RADIO_TELE; }

  estado(j: JugadorPrologo | null): EstadoPrologo {
    const l = this.llaveEn, verla = j !== null && !this.llave && Math.hypot(j.x - l.x, j.z - l.z) < 7 && Math.abs(j.y - l.y) < 2;
    const r = (v: number): number => Math.round(v * 100) / 100;
    return {
      llave: this.llave, llavePos: verla ? { x: l.x, y: l.y, z: l.z } : null, casetaAbierta: this.caseta, corriente: this.corriente,
      a: r(this.giro.a), b: r(this.giro.b), girandoA: this.girando.a, girandoB: this.girando.b,
      vaciado: r(this.vaciado), portal: this.portal, cruzaron: [...this.cruzaron], cierre: this.cierre === null ? null : Math.max(0, Math.ceil(this.cierre)),
      objetivo: this.objetivo(),
      ...(j === null ? { pistaCapturado: this.llave ? 'Ya tienen la llave de la caseta.' : `La llave de la caseta está aquí: ${l.pista}.` } : {}),
    };
  }

  private objetivo(): string {
    if (this.portal) return 'Bajen por los escalones y entren al portal\nPor ahí se llevaron a su amigo';
    if (this.vaciado > 0) return 'La piscina se está vaciando\nMiren el fondo: algo hay debajo del agua';
    if (this.caseta && !this.corriente) return `${this.solo ? 'Gira las dos válvulas' : 'Giren las dos válvulas a la vez'}\nVacían la piscina: a su amigo se lo llevaron por el fondo`;
    if (this.t < 25 && !this.llave && this.corriente) return 'Se oye una voz en la casa. Busca la tele\nEs tu amigo: algo se lo llevó por la piscina y quiere decirte cómo seguirlo';
    const f: string[] = [];
    if (!this.llave) f.push('busca la llave de la caseta'); else if (!this.caseta) f.push('abre la caseta de bombas');
    if (this.corriente) f.push('corta la corriente en la cocina');
    const s = f.join(' y ');
    const porque = this.caseta ? 'Con la bomba prendida, las válvulas no giran' : 'En la caseta están las válvulas que vacían la piscina, por donde se lo llevaron';
    return `${s.charAt(0).toUpperCase()}${s.slice(1)}\n${porque}`;
  }
  /** Si nadie avanza, da la pista que tendria que dar el capturado. */
  private ayudar(): void {
    if (this.llave || this.pistas > 1) return;
    if (this.quieto > 75 && this.pistas === 0) { this.pistas = 1; this.eventos.push({ tipo: 'pista', texto: this.llaveEn.y > 3 ? 'Algo metálico sonó en el segundo piso.' : 'Algo metálico sonó en el primer piso.' }); }
    else if (this.quieto > 130) { this.pistas = 2; this.eventos.push({ tipo: 'pista', texto: `La llave: ${this.llaveEn.pista.charAt(0).toLowerCase()}${this.llaveEn.pista.slice(1)}.` }); }
  }
  private avanzo(): void { this.quieto = 0; }
  private acabar(): void { if (!this.terminado) { this.terminado = true; this.eventos.push({ tipo: 'fin' }); } }
  private salida(): EventoPrologo[] { const e = this.eventos; this.eventos = []; return e; }
}
