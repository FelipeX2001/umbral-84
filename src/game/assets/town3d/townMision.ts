// Umbral 84: mision del pueblo. Corre en el servidor, una por sala. Sin three.js. Probado aparte con Node.
// Reunir fusibles escondidos, ponerlos en la planta, bajar la palanca y aguantar mientras abre el porton.
import { LUGARES_FUSIBLE, PLANO_PUEBLO, PUNTO_CAMPANA, PUNTO_PLANTA, SALIDA } from './townLayout';

export interface JugadorPueblo { id: string; x: number; y: number; z: number }
export type AccionPueblo = { accion: 'tomar_fusible'; id: string } | { accion: 'poner_fusible' } | { accion: 'bajar_palanca' } | { accion: 'tocar_campana' };
export type EventoPueblo =
  | { tipo: 'fusible_tomado'; jugadorId: string; id: string } | { tipo: 'fusible_caido'; id: string } | { tipo: 'fusible_puesto'; jugadorId: string; puestos: number }
  | { tipo: 'luz' } | { tipo: 'porton_abierto' } | { tipo: 'campana'; jugadorId: string } | { tipo: 'pista'; texto: string } | { tipo: 'fin' }
  /** solo para el servidor: pasarlo a MonsterDirector.ruido(x, z, radio) */
  | { tipo: 'ruido'; x: number; z: number; radio: number };

export interface EstadoPueblo {
  /** cuantos se necesitan y cuantos hay puestos */
  total: number; puestos: number;
  /** fusibles sueltos cerca de este jugador: nadie los ve desde lejos */
  sueltos: { id: string; x: number; y: number; z: number }[];
  /** cuantos lleva cada jugador */
  llevan: Record<string, number>;
  luz: boolean;
  /** 0 cerrado, 1 abierto */
  porton: number;
  /** segundos para volver a tocar la campana */
  campana: number;
  enSalida: number; faltan: number;
  objetivo: string;
  /** solo para el capturado */
  lugares?: string[];
}
/** Un fusible caido ya no esta en su edificio: el capturado debe ver donde quedo. */
function cercaDe(x: number, z: number): string {
  let mejor = '', d = Infinity;
  for (const p of PLANO_PUEBLO) {
    if (p.clase === 'calle' || /^(casa_\d+|bus_escolar|camion)$/.test(p.id)) continue;
    const q = Math.hypot(Math.max(0, Math.abs(x - p.x) - p.ancho / 2), Math.max(0, Math.abs(z - p.z) - p.fondo / 2));
    if (q < d) { d = q; mejor = p.titulo; }
  }
  return `En el suelo, cerca de: ${mejor}`;
}
const ALCANCE = 2.2, SEGUNDOS_PORTON = 35, ESPERA_CAMPANA = 75;
interface Fusible { id: string; x: number; y: number; z: number; de: string | null; puesto: boolean; lugar: string }

export class Pueblo {
  private fusibles: Fusible[] = [];
  private luz = false; private porton = 0; private campana = 0; private terminado = false;
  private quieto = 0; private pistas = 0; private enSalida = 0; private vivos = 0;
  private eventos: EventoPueblo[] = [];

  /** fusibles: 3 en normal, 2 en dificil, 1 en pesadilla */
  constructor(semilla: number, fusibles: number) {
    let s = semilla >>> 0 || 1;
    const azar = (): number => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const l = [...LUGARES_FUSIBLE];
    for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(azar() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
    // repartidos: ninguno a menos de 30 m de otro
    for (const q of l) if (this.fusibles.length < fusibles && this.fusibles.every((f) => Math.hypot(f.x - q.x, f.z - q.z) > 30)) this.fusibles.push({ id: q.id, x: q.x, y: q.y, z: q.z, de: null, puesto: false, lugar: q.lugar });
  }

  /** null si se hizo, o el motivo para mostrarlo. */
  accion(j: JugadorPueblo, a: AccionPueblo): string | null {
    const cerca = (p: { x: number; y: number; z: number }): boolean => Math.hypot(j.x - p.x, j.z - p.z) <= ALCANCE && Math.abs(j.y - p.y) < 1.7;
    switch (a.accion) {
      case 'tomar_fusible': {
        const f = this.fusibles.find((q) => q.id === a.id && !q.puesto && q.de === null);
        if (!f || !cerca(f)) return 'Acércate más.';
        const cabe = Math.ceil(this.fusibles.length / Math.max(1, this.vivos));
        if (this.lleva(j.id) >= cabe) return 'No puedes cargar otro. Llévalo a la planta.';
        f.de = j.id; this.avanzo(); this.eventos.push({ tipo: 'fusible_tomado', jugadorId: j.id, id: f.id }); return null;
      }
      case 'poner_fusible': {
        if (!cerca(PUNTO_PLANTA)) return 'Acércate más.';
        const f = this.fusibles.find((q) => q.de === j.id);
        if (!f) return 'Necesitas un fusible.';
        f.de = null; f.puesto = true; this.avanzo(); this.eventos.push({ tipo: 'fusible_puesto', jugadorId: j.id, puestos: this.puestos() }); return null;
      }
      case 'bajar_palanca':
        if (this.luz) return null;
        if (!cerca(PUNTO_PLANTA)) return 'Acércate más.';
        if (this.puestos() < this.fusibles.length) return `Faltan fusibles: ${this.fusibles.length - this.puestos()}.`;
        this.luz = true; this.avanzo(); this.eventos.push({ tipo: 'luz' }, { tipo: 'ruido', x: PUNTO_PLANTA.x, z: PUNTO_PLANTA.z, radio: 50 }); return null;
      case 'tocar_campana':
        if (!cerca(PUNTO_CAMPANA)) return 'Acércate más.';
        if (this.campana > 0) return 'La campana todavía vibra.';
        this.campana = ESPERA_CAMPANA; this.eventos.push({ tipo: 'campana', jugadorId: j.id }, { tipo: 'ruido', x: PUNTO_CAMPANA.x, z: PUNTO_CAMPANA.z, radio: 90 }); return null;
    }
  }

  /** Llamar cuando un jugador cae, se va o pasa a ser el capturado: suelta lo que lleva donde estaba. */
  soltar(id: string, donde: { x: number; y: number; z: number }): void {
    for (const f of this.fusibles) if (f.de === id) { f.de = null; f.x = donde.x; f.y = donde.y + 0.4; f.z = donde.z; f.lugar = cercaDe(donde.x, donde.z); this.eventos.push({ tipo: 'fusible_caido', id: f.id }); }
  }

  /** jugadores: rescatadores conectados y cargados. */
  tick(dt: number, jugadores: JugadorPueblo[]): EventoPueblo[] {
    if (this.terminado) return this.salida();
    this.vivos = jugadores.length; this.quieto += dt; this.campana = Math.max(0, this.campana - dt);
    if (this.luz && this.porton < 1) {
      const antes = Math.floor(this.porton * 4);
      this.porton = Math.min(1, this.porton + dt / SEGUNDOS_PORTON);
      if (Math.floor(this.porton * 4) !== antes) this.eventos.push({ tipo: 'ruido', x: 0, z: -146, radio: 40 });
      if (this.porton >= 1) { this.avanzo(); this.eventos.push({ tipo: 'porton_abierto' }); }
    }
    this.enSalida = this.porton >= 1 ? jugadores.filter((j) => Math.hypot(j.x - SALIDA.x, j.z - SALIDA.z) < SALIDA.radio).length : 0;
    if (this.porton >= 1 && jugadores.length > 0 && this.enSalida === jugadores.length) { this.terminado = true; this.eventos.push({ tipo: 'fin' }); }
    const f = this.fusibles.find((q) => !q.puesto && q.de === null);
    if (f && this.quieto > 100 + this.pistas * 60 && this.pistas < 3) { this.pistas++; this.eventos.push({ tipo: 'pista', texto: `Un zumbido eléctrico: ${f.lugar.charAt(0).toLowerCase()}${f.lugar.slice(1)}.` }); }
    return this.salida();
  }
  /** Pasos ya cumplidos, para medir cuanto tarda el grupo en cada uno. */
  hechos(): [string, string][] {
    const h: [string, string][] = [];
    for (let i = 1; i <= this.puestos(); i++) h.push([`fusible${i}`, `Poner el fusible ${i} de ${this.fusibles.length}`]);
    if (this.luz) h.push(['palanca', 'Bajar la palanca de la planta']);
    if (this.porton >= 1) h.push(['porton', 'Aguantar mientras abre el portón']);
    return h;
  }
  /** Hasta donde llegaron, para la hoja del final. parte: 0 a 1 del pueblo. */
  resumen(): { parte: number; falto: string } {
    const n = this.fusibles.length, v = this.puestos(), f = n - v;
    if (this.porton >= 1) return { parte: 0.95, falto: 'El portón ya estaba abierto. Solo les faltaba salir del pueblo.' };
    if (this.luz) return { parte: 0.7 + this.porton * 0.2, falto: `El portón del pueblo iba abierto al ${Math.floor(this.porton * 100)} %.` };
    if (f === 0) return { parte: 0.65, falto: 'Ya tenían los fusibles puestos. Les faltó bajar la palanca de la planta.' };
    return { parte: (v / n) * 0.6, falto: f === 1 ? 'Les faltó un fusible para darle luz al pueblo.' : `Les faltaron ${f} fusibles para darle luz al pueblo.` };
  }
  haTerminado(): boolean { return this.terminado; }
  conLuz(): boolean { return this.luz; }

  estado(j: JugadorPueblo | null): EstadoPueblo {
    const llevan: Record<string, number> = {};
    for (const f of this.fusibles) if (f.de) llevan[f.de] = (llevan[f.de] ?? 0) + 1;
    return {
      total: this.fusibles.length, puestos: this.puestos(), llevan, luz: this.luz, porton: Math.round(this.porton * 100) / 100, campana: Math.ceil(this.campana),
      sueltos: j ? this.fusibles.filter((f) => !f.puesto && f.de === null && Math.hypot(j.x - f.x, j.z - f.z) < 9 && Math.abs(j.y - f.y) < 3).map(({ id, x, y, z }) => ({ id, x, y, z })) : [],
      enSalida: this.enSalida, faltan: Math.max(0, this.vivos - this.enSalida), objetivo: this.objetivo(j),
      ...(j === null ? { lugares: this.fusibles.filter((f) => !f.puesto).map((f) => (f.de ? 'Lo lleva un compañero' : f.lugar)) } : {}),
    };
  }
  private objetivo(j: JugadorPueblo | null): string {
    if (this.porton >= 1) return this.enSalida > 0 && this.enSalida < this.vivos ? 'Esperen a los demás en el portón del norte\nTienen que salir todos juntos' : 'Salgan por el portón del norte\nDetrás está el laboratorio donde tienen a su amigo';
    if (this.luz) return 'El portón se está abriendo. ¡Aguanten!\nTarda, y el ruido llama a los monstruos';
    if (this.puestos() === this.fusibles.length) return 'Bajen la palanca de la planta eléctrica\nCon luz se abre el portón del norte, la única salida';
    if (j && this.lleva(j.id)) return 'Lleva el fusible a la planta eléctrica, al norte\nSin todos los fusibles la planta no prende';
    return `Busquen los fusibles en los edificios (${this.puestos()}/${this.fusibles.length})\nPrenden la planta que abre el portón. El capturado ve dónde están`;
  }
  private lleva(id: string): number { return this.fusibles.filter((f) => f.de === id).length; }
  private puestos(): number { return this.fusibles.filter((f) => f.puesto).length; }
  private avanzo(): void { this.quieto = 0; }
  private salida(): EventoPueblo[] { const e = this.eventos; this.eventos = []; return e; }
}
