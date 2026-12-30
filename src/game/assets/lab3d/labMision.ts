// Umbral 84: mision del laboratorio. Corre en el servidor, una por sala. Sin three.js. Probada aparte con Node.
// Los rescatadores tienen las manos y el capturado tiene la informacion. Todo lo puede resolver un solo rescatador.
import type { PistaDeGrupo } from '../../../shared/guia';
import type { WorldCollision } from '../forest3d/worldCollision';
import { Guardian, type EventoGuardian, type GuardianSnapshot, type JugadorGuardian } from './guardian';
import { GUSTO_BASE, type GustosSirena } from '../../../shared/armas';
import {
  ANILLO, BOCINAS, CAMPANA, LECTORES, LUGARES_CARNE, LUGARES_FRASCO, MONTACARGAS, PALANCAS, PARLANTES, PORTALES_POZO, PUERTAS, RAICES, SUBESTACION, TELEFONOS, TURBINAS,
  cerrarPuertaLab, enPozo, pisoDe, salaEn, type Punto3, NIDO,
} from './labLayout';

export type DificultadLab = 'normal' | 'hard' | 'nightmare';
export type EtapaLab = 'subestacion' | 'carne' | 'sellos' | 'pozo' | 'pelea' | 'reunion' | 'palancas' | 'ultimo' | 'fin';
export type AccionLab =
  // rescatadores
  | { accion: 'cuchilla'; n: number } | { accion: 'probar_carga' } | { accion: 'tomar_carne'; id: string } | { accion: 'usar_carne' }
  | { accion: 'girar_turbina'; n: number } | { accion: 'soltar_turbina' } | { accion: 'tomar_frasco'; id: string } | { accion: 'verter' }
  | { accion: 'maullar_bocina'; nota: number; larga: boolean } | { accion: 'montacargas'; piso: number } | { accion: 'palanca'; n: number }
  // capturado
  | { accion: 'cegar' } | { accion: 'anillo' } | { accion: 'telefono'; id: string } | { accion: 'apagar_piso'; piso: number } | { accion: 'cerrar_puerta'; id: string } | { accion: 'sirena'; id: string; tono: number };
export type EventoLab = EventoGuardian
  | { tipo: 'l_chispa' } | { tipo: 'l_entrada' } | { tipo: 'l_alarma'; id: string } | { tipo: 'l_escaleras' } | { tipo: 'l_turbina'; n: number; bien: boolean } | { tipo: 'l_energia' }
  | { tipo: 'l_humo' } | { tipo: 'l_vertido'; van: number } | { tipo: 'l_nota'; nota: number; larga: boolean; bien: boolean } | { tipo: 'l_eco'; nota: number } | { tipo: 'l_sello'; sello: 'energia' | 'quimico' | 'sonido' }
  | { tipo: 'l_pozo_abierto' } | { tipo: 'l_pelea' } | { tipo: 'l_control_abierto' } | { tipo: 'l_palancas' } | { tipo: 'l_palanca'; n: number; arriba: boolean } | { tipo: 'l_portal_inestable' } | { tipo: 'l_cruzo'; jugadorId: string } | { tipo: 'l_ultimo'; jugadorId: string }
  | { tipo: 'l_telefono'; id: string; x: number; y: number; z: number } | { tipo: 'l_raiz'; jugadorId: string } | { tipo: 'fin'; atrapado: string | null }
  | { tipo: 'l_sirena'; id: string; tono: number; x: number; y: number; z: number } | { tipo: 'l_portal_cerrado'; n: number } | { tipo: 'l_reflectores' }
  /** solo para el servidor */
  | { tipo: 'invocar'; id: string; m: 'lobo' | 'fantasma'; x: number; y: number; z: number } | { tipo: 'desterrar' }
  | { tipo: 'trasladar'; jugadorId: string; x: number; y: number; z: number } | { tipo: 'dano'; jugadorId: string; dano: number; x: number; y: number; z: number } | { tipo: 'ruido'; x: number; y: number; z: number; radio: number };

export const COLORES_FRASCO = ['rojo', 'azul', 'verde', 'ámbar', 'violeta', 'blanco'] as const;
export const NOTAS = ['grave', 'media', 'aguda', 'muy aguda'] as const;
const PELAJES = ['naranja', 'gris', 'negro', 'blanco'], OJOS = ['verdes', 'azules', 'amarillos'], SENAS = ['una oreja mordida', 'gafas', 'corbatín', 'una cicatriz'], NOMBRES = ['Ofelia', 'Hernán', 'Amparo', 'Ramiro', 'Consuelo', 'Édgar'];
export interface Carne { id: string; nombre: string; pelaje: string; ojos: string; sena: string }
/** Puertas que el capturado puede cerrar 10 s, ya con energia. */
export const PUERTAS_CAPTURADO = ['puerta_escalera_o_0', 'puerta_escalera_e_0', 'puerta_escalera_o_2', 'puerta_escalera_e_2', 'puerta_almacen', 'puerta_observacion', 'puerta_muelle', 'puerta_quimica', 'puerta_biologia', 'puerta_acustica', 'puerta_electronica', 'puerta_dormitorios', 'puerta_tableros', 'puerta_deposito'];

export interface EstadoLab {
  etapa: EtapaLab; objetivo: string; energia: boolean; sellos: { energia: boolean; quimico: boolean; sonido: boolean }; faltanSellos: number;
  /** puertas cerradas ahora; las demas estan abiertas */
  cerradas: string[]; pisosApagados: number[];
  /** signos: el dibujo de cada cuchilla. carga: cuantos bombillos llevan prendidos */
  cuchillas: boolean[]; signos: number[]; carga: number; carnes: string[]; frascos: { id: string; color: string }[]; turbinas: { lista: boolean; girando: boolean }[]; vertidos: string[]; notas: number; humo: number; bloqueoLector: number;
  /** fase 2 del Guardian: los portales que siguen abiertos */
  portales: number[];
  palancas: number[]; portal: number; ultimo: number; cruzaron: string[]; guardian: GuardianSnapshot; montacargas: boolean;
  /** solo para quien lo lleva */
  carne?: Carne; frascosMios?: string[];
  /** solo para el capturado */
  capturado?: {
    bateria: number; cegarEn: number; sirenaEn: number;
    /** la sirena llega cuando el equipo resuelve lo primero */
    haySirena: boolean; gustos: GustosSirena; carga?: { pide: number; aportan: number[] }; ficha?: { pelaje: string; ojos: string; sena: string; numero: number };
    turbinas?: { aguja: number; verde: [number, number]; girando: boolean; lista: boolean }[]; formula?: string[]; tonos?: { nota: number; larga: boolean }[];
  };
}
const ALCANCE = 2.1, PALANCA_AGUANTA = 9;
const REGLAS = { normal: { sellos: 3, sub: true, carne: true, verde: 0.27, vel: 0.26 }, hard: { sellos: 2, sub: false, carne: true, verde: 0.22, vel: 0.3 }, nightmare: { sellos: 1, sub: false, carne: false, verde: 0.18, vel: 0.34 } } as const;
const BLINDADAS_CONTROL = ['blindaje_o', 'blindaje_e', 'control_o', 'control_e'], NUCLEO = ['nucleo_sur', 'nucleo_norte', 'nucleo_oeste', 'nucleo_este'], ESCALERAS = ['puerta_escalera_o_1', 'puerta_escalera_e_1'], CON_ENERGIA = ['puerta_acustica', 'puerta_fria', 'puerta_fria_2'];

export class Laboratorio {
  readonly guardian: Guardian;
  private etapa: EtapaLab; private cerradas = new Set<string>(); private eventos: EventoLab[] = []; private s: number; private t = 0;
  private aportan: number[] = []; private pide = 0; private signos: number[] = []; private cuchillas = [false, false, false, false, false];
  private carnes: (Carne & { lugar: string })[] = []; private bueno = 0; private numero = 0; private carneDe = new Map<string, string>(); private bloqueo = 0;
  private energia = false; private turb = [0, 1, 2].map(() => ({ aguja: 0, dir: 1, verde: 0.5, de: null as string | null, lista: false }));
  private frascos: { id: string; color: string; de: string | null; usado: boolean }[] = []; private formula: string[] = []; private vertidos: string[] = []; private humo = 0; private relojHumo = 0; private quimico = false;
  private tonos: { nota: number; larga: boolean }[] = []; private van = 0; private sonido = false;
  private palancas = [0, 0, 0]; private portal = 0; private readonly ultimo = 0; private cruzaron = new Set<string>();
  private bateria = 100; private cegarEn = 0; private sirenaEn = 0; private gustos: GustosSirena; private ocupado = new Map<string, number>(); private portales: { faltan: number; en: number; abierto: boolean }[] = []; private invocados = 0; private apagados = new Map<number, number>(); private tempo = new Map<string, number>(); private raiz = new Map<string, number>(); private viajes: { id: string; piso: number; t: number }[] = [];
  private inicio: EtapaLab = 'subestacion'; private js: JugadorGuardian[] = []; private readonly r: (typeof REGLAS)[DificultadLab];

  constructor(private readonly w: WorldCollision, dificultad: DificultadLab, semilla: number) {
    this.r = REGLAS[dificultad]; this.s = semilla >>> 0 || 1; this.guardian = new Guardian(w, dificultad, semilla + 7);
    this.inicio = this.etapa = this.r.sub ? 'subestacion' : this.r.carne ? 'carne' : 'sellos';
    // carga: una sola combinacion da la suma pedida
    for (;;) {
      this.aportan = this.mezcla([1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 5);
      const sumas = new Map<number, number>(); for (let m = 1; m < 31; m++) { let q = 0, b = 0; for (let i = 0; i < 5; i++) if (m & (1 << i)) { q += this.aportan[i]; b++; } sumas.set(q, (sumas.get(q) ?? 0) + (b === 3 ? 1 : 100)); }
      const u = [...sumas].filter(([q, k]) => k === 1 && q >= 8 && q <= 20); if (u.length) { this.pide = u[Math.floor(this.azar() * u.length)][0]; break; }
    }
    const corre = (this.azar() - 0.5) * 0.12; this.gustos = { fantasma: GUSTO_BASE.fantasma + corre, demonio: GUSTO_BASE.demonio + corre, imitador: GUSTO_BASE.imitador + corre, lobo: GUSTO_BASE.lobo + corre };
    this.signos = this.mezcla([0, 1, 2, 3, 4, 5, 6, 7]).slice(0, 5);
    // seis carnes que comparten rasgos de a dos, ninguno repetido
    const p = this.mezcla(PELAJES), o = this.mezcla(OJOS), e = this.mezcla(SENAS), n = this.mezcla(NOMBRES), l = this.mezcla([...LUGARES_CARNE]);
    [[0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0], [1, 1, 0], [0, 1, 1]].forEach(([a, b, c], i) => this.carnes.push({ id: `carne_${i + 1}`, nombre: n[i], pelaje: p[a], ojos: o[b], sena: e[c], lugar: l[i].id }));
    this.bueno = Math.floor(this.azar() * 6); this.numero = 1000 + Math.floor(this.azar() * 9000);
    for (const q of this.turb) { q.verde = 0.3 + this.azar() * 0.45; q.aguja = this.azar() * 0.2; }
    const c = this.mezcla([...COLORES_FRASCO]); LUGARES_FRASCO.forEach((q, i) => this.frascos.push({ id: q.id, color: c[i], de: null, usado: false }));
    // un frasco de cada sala
    this.formula = this.mezcla([0, 2, 4].map((i) => c[i + Math.floor(this.azar() * 2)]));
    const notas = this.mezcla([0, 1, 2, 3]); this.tonos = notas.map((nota) => ({ nota, larga: this.azar() < 0.5 })); if (this.tonos.every((q) => q.larga === this.tonos[0].larga)) this.tonos[2].larga = !this.tonos[2].larga;
    for (const q of PUERTAS) if (q.id.startsWith('montacargas') || q.id === 'porton_muelle') this.cerrar(q.id, true); // nunca se abren
    for (const id of [...BLINDADAS_CONTROL, ...NUCLEO, ...CON_ENERGIA]) this.cerrar(id, true);
    if (this.r.sub) this.cerrar('entrada', true);
    if (this.r.carne) for (const id of ESCALERAS) this.cerrar(id, true);
  }

  // ---------- acciones ----------
  /** null si se hizo, o el motivo para mostrarlo. */
  accion(j: Punto3 & { id: string }, a: AccionLab): string | null {
    const cerca = (p: Punto3, r = ALCANCE): boolean => Math.hypot(j.x - p.x, j.z - p.z) <= r && Math.abs(j.y - p.y) < 1.7;
    const lejos = 'Acércate más.';
    if (this.cruzaron.has(j.id)) return 'Ya cruzaste.';
    if (a.accion !== 'montacargas') this.ocupado.set(j.id, this.t + 5);
    switch (a.accion) {
      case 'cuchilla':
        if (this.etapa !== 'subestacion' || !(a.n >= 0 && a.n < 5)) return 'Ya no hace falta.';
        if (!cerca(SUBESTACION, 2.7)) return lejos;
        this.cuchillas[a.n] = !this.cuchillas[a.n]; return this.carga() > this.pide ? this.saltar('Se pasaron de carga. Saltaron las cuchillas.') : null;
      case 'probar_carga': {
        if (this.etapa !== 'subestacion') return 'Ya no hace falta.';
        if (!cerca(SUBESTACION, 2.7)) return lejos;
        if (this.carga() !== this.pide) return this.saltar('Falta carga. Saltaron las cuchillas.');
        this.cerrar('entrada', false); this.etapa = this.r.carne ? 'carne' : 'sellos'; this.eventos.push({ tipo: 'l_entrada' }); return null;
      }
      case 'tomar_carne': {
        const c = this.carnes.find((q) => q.id === a.id), l = c && LUGARES_CARNE.find((q) => q.id === c.lugar);
        if (!c || !l || this.etapa !== 'carne' || [...this.carneDe.values()].includes(c.id)) return 'Ese carné no está aquí.';
        if (!cerca(l)) return lejos;
        this.carneDe.set(j.id, c.id); return null; // si llevaba otro, ese vuelve a su lugar
      }
      case 'usar_carne': {
        if (this.etapa !== 'carne') return 'La escalera ya está abierta.';
        const l = LECTORES.find((q) => cerca(q)); if (!l) return lejos;
        if (this.bloqueo > 0) return `Lector bloqueado: ${Math.ceil(this.bloqueo)} s.`;
        const c = this.carneDe.get(j.id); if (!c) return 'Necesitas un carné.';
        if (c !== this.carnes[this.bueno].id) { this.bloqueo = 10; this.carneDe.delete(j.id); this.eventos.push({ tipo: 'l_alarma', id: l.id }); this.ruido(l, 45); return 'Carné rechazado.'; }
        for (const id of ESCALERAS) this.cerrar(id, false); this.carneDe.clear(); this.etapa = 'sellos'; this.eventos.push({ tipo: 'l_escaleras' }); return null;
      }
      case 'girar_turbina': {
        const q = this.turb[a.n]; if (!q || q.lista) return 'Esa turbina ya está lista.';
        if (!cerca(TURBINAS[a.n])) return lejos; if (q.de && q.de !== j.id) return 'La tiene un compañero.';
        for (const o of this.turb) if (o.de === j.id) o.de = null; q.de = j.id; return null;
      }
      case 'soltar_turbina': {
        const n = this.turb.findIndex((q) => q.de === j.id); if (n < 0) return null; const q = this.turb[n]; q.de = null;
        const bien = Math.abs(q.aguja - q.verde) <= this.r.verde / 2; this.eventos.push({ tipo: 'l_turbina', n, bien });
        if (!bien) { this.ruido(TURBINAS[n], 30); this.guardian.despertar(); this.guardian.ruido(TURBINAS[n].x, -6, TURBINAS[n].z, 60); return 'La soltaste fuera de la zona verde.'; }
        q.lista = true; this.ruido(TURBINAS[n], 14);
        if (this.turb.every((o) => o.lista)) { this.energia = true; for (const id of CON_ENERGIA) this.cerrar(id, false); this.eventos.push({ tipo: 'l_energia' }, { tipo: 'l_sello', sello: 'energia' }); this.guardian.despertar(); this.revisarSellos(); }
        return null;
      }
      case 'tomar_frasco': {
        const f = this.frascos.find((q) => q.id === a.id && !q.de && !q.usado), l = LUGARES_FRASCO.find((q) => q.id === a.id);
        if (!f || !l || this.quimico) return 'Ya no está.'; if (!cerca(l)) return lejos;
        if (this.frascos.filter((q) => q.de === j.id).length >= (this.js.length > 1 ? 2 : 3)) return 'No puedes cargar otro frasco.';
        f.de = j.id; return null;
      }
      case 'verter': {
        if (this.quimico) return 'La mezcla ya está lista.'; if (!cerca(CAMPANA)) return lejos; if (this.humo > 0) return 'Hay que esperar a que salga el humo.';
        const mios = this.frascos.filter((q) => q.de === j.id); if (!mios.length) return 'No llevas frascos.';
        const f = mios.find((q) => q.color === this.formula[this.vertidos.length]) ?? mios[0];
        return this.verter(f);
      }
      case 'maullar_bocina': {
        if (this.sonido) return 'Ese sello ya está abierto.'; const p = BOCINAS[a.nota]; if (!p || !cerca(p)) return lejos;
        const q = this.tonos[this.van], bien = q.nota === a.nota && q.larga === a.larga; this.eventos.push({ tipo: 'l_nota', nota: a.nota, larga: a.larga, bien }); this.ruido(p, a.larga ? 16 : 10);
        if (!bien) { this.van = 0; const n = (a.nota + 2) % 4; this.eventos.push({ tipo: 'l_eco', nota: n }); this.ruido(BOCINAS[n], 30); return 'No era así. Algo respondió.'; }
        if (++this.van === this.tonos.length) { this.sonido = true; this.eventos.push({ tipo: 'l_sello', sello: 'sonido' }); this.revisarSellos(); } return null;
      }
      case 'montacargas': {
        if (!this.energia) return 'El montacargas no tiene energía.'; const de = pisoDe(j.y); if (!cerca(MONTACARGAS[de])) return lejos;
        if (!(a.piso >= 0 && a.piso < 4) || a.piso === de || this.viajes.some((v) => v.id === j.id)) return 'Elige otro piso.';
        if (a.piso === 3 && !this.controlAbierto()) return 'El piso 3 está sellado.';
        this.viajes.push({ id: j.id, piso: a.piso, t: 2.5 }); this.ruido(MONTACARGAS[de], 14); return null;
      }
      case 'palanca':
        if (this.etapa !== 'palancas') return 'Todavía no.'; if (!PALANCAS[a.n] || !cerca(PALANCAS[a.n])) return lejos;
        this.palancas[a.n] = PALANCA_AGUANTA; this.eventos.push({ tipo: 'l_palanca', n: a.n, arriba: true }); return null;
      // ---------- capturado ----------
      case 'cegar':
        if (this.etapa !== 'pelea') return 'Los reflectores solo sirven en la pelea.'; if (this.cegarEn > 0) return `Reflectores calientes: ${Math.ceil(this.cegarEn)} s.`;
        if (this.guardian.enFase() !== 2 && !this.guardian.cegar()) return 'Ahora no.'; this.cegarEn = 18; this.eventos.push({ tipo: 'l_reflectores' }); return null;
      case 'anillo': return this.etapa === 'pelea' && this.guardian.encenderAnillo() ? null : 'El anillo solo sirve cuando el Guardián está en el piso.';
      case 'sirena': {
        if (!this.haySirena()) return 'Todavía no hay sirena.';
        const q = PARLANTES.find((o) => o.id === a.id); if (!q || !(a.tono >= 0 && a.tono <= 1)) return 'No existe.';
        if (this.sirenaEn > 0) return `La sirena se está enfriando: ${Math.ceil(this.sirenaEn)} s.`; if (!this.gastar(15)) return 'Falta batería.';
        this.sirenaEn = 5; this.eventos.push({ tipo: 'l_sirena', id: q.id, tono: a.tono, x: q.x, y: q.y, z: q.z }); this.guardian.ruido(q.x, q.y, q.z, 26); return null;
      }
      case 'telefono': {
        const q = TELEFONOS.find((o) => o.id === a.id); if (!q) return 'No existe.'; if (!this.gastar(20)) return 'Falta batería.';
        this.eventos.push({ tipo: 'l_telefono', id: q.id, x: q.x, y: q.y + 1.4, z: q.z }); this.ruido(q, 26); return null;
      }
      case 'apagar_piso': if (!this.energia) return 'El edificio no tiene energía.'; if (!(a.piso >= 0 && a.piso < 3)) return 'No se puede.'; if (!this.gastar(30)) return 'Falta batería.'; this.apagados.set(a.piso, 20); return null;
      case 'cerrar_puerta': {
        if (!this.energia) return 'El edificio no tiene energía.'; const q = PUERTAS.find((o) => o.id === a.id); if (!q || !PUERTAS_CAPTURADO.includes(a.id) || this.cerradas.has(a.id)) return 'No se puede.';
        if (this.js.some((o) => Math.abs(o.y - q.y) < 2 && Math.hypot(o.x - q.x, o.z - q.z) < 1.6)) return 'Hay alguien en la puerta.'; if (!this.gastar(25)) return 'Falta batería.';
        this.cerrar(a.id, true); this.tempo.set(a.id, 10); this.ruido(q, 12); return null;
      }
    }
  }
  /** El capturado empieza solo con los acertijos: la sirena llega despues del primero. */
  private haySirena(): boolean { return this.etapa !== this.inicio || this.energia || this.quimico || this.sonido; }
  private carga(): number { return this.aportan.reduce((q, v, i) => q + (this.cuchillas[i] ? v : 0), 0); }
  private saltar(motivo: string): string { this.cuchillas.fill(false); this.eventos.push({ tipo: 'l_chispa' }); this.ruido(SUBESTACION, 45); return motivo; }
  private verter(f: { color: string; de: string | null; usado: boolean }): string | null {
    f.de = null; f.usado = true;
    if (f.color !== this.formula[this.vertidos.length]) { this.vertidos = []; for (const q of this.frascos) { q.usado = false; q.de = null; } this.humo = 20; this.eventos.push({ tipo: 'l_humo' }); this.ruido(CAMPANA, 18); return 'Mezcla equivocada. ¡Salgan de Biología!'; }
    this.vertidos.push(f.color); this.eventos.push({ tipo: 'l_vertido', van: this.vertidos.length });
    if (this.vertidos.length === 3) { this.quimico = true; this.eventos.push({ tipo: 'l_sello', sello: 'quimico' }); this.revisarSellos(); } return null;
  }

  // ---------- cada paso del servidor ----------
  /** jugadores: rescatadores conectados y cargados. Desde la etapa "reunion", tambien el capturado, que ya camina. */
  /** vivos(n): cuantos monstruos del portal n siguen en pie */
  tick(dt: number, jugadores: JugadorGuardian[], vivos: (n: number) => number = () => 0): EventoLab[] {
    if (this.etapa === 'fin') return this.salida();
    this.t += dt; this.js = jugadores.filter((j) => !this.cruzaron.has(j.id));
    this.bloqueo = Math.max(0, this.bloqueo - dt); this.cegarEn = Math.max(0, this.cegarEn - dt); this.sirenaEn = Math.max(0, this.sirenaEn - dt); this.bateria = Math.min(100, this.bateria + dt * (this.energia ? 2.5 : 1));
    for (const [p, v] of this.apagados) if (v <= dt) this.apagados.delete(p); else this.apagados.set(p, v - dt);
    for (const [id, v] of this.tempo) if (v <= dt) { this.tempo.delete(id); this.cerrar(id, false); } else this.tempo.set(id, v - dt);
    this.turb.forEach((q, i) => {
      if (!q.de || q.lista) return; const j = this.js.find((o) => o.id === q.de), p = TURBINAS[i];
      if (!j || Math.hypot(j.x - p.x, j.z - p.z) > ALCANCE + 0.6 || Math.abs(j.y - p.y) > 2) { q.de = null; return; } // se alejo: no cuenta como error
      q.aguja += q.dir * this.r.vel * dt; if (q.aguja > 1) { q.aguja = 2 - q.aguja; q.dir = -1; } else if (q.aguja < 0) { q.aguja = -q.aguja; q.dir = 1; }
    });
    if (this.humo > 0) {
      this.humo = Math.max(0, this.humo - dt); this.relojHumo += dt;
      if (this.relojHumo >= 1) { this.relojHumo = 0; for (const j of this.js) if (salaEn(j.x, j.y, j.z) === 'p2_biologia') this.eventos.push({ tipo: 'dano', jugadorId: j.id, dano: 9, x: j.x, y: j.y + 0.8, z: j.z }); }
    }
    for (const j of this.js) {
      if (j.moveMag < 0.2 || (this.raiz.get(j.id) ?? 0) > this.t) continue;
      const q = RAICES.find((o) => Math.abs(o.y - j.y) < 1 && Math.hypot(o.x - j.x, o.z - j.z) < 1.2);
      if (q && !enPozo(j)) { this.raiz.set(j.id, this.t + 5); this.eventos.push({ tipo: 'l_raiz', jugadorId: j.id }); this.guardian.ruido(q.x, q.y, q.z, 22); }
    }
    this.viajes = this.viajes.filter((v) => { v.t -= dt; const j = this.js.find((o) => o.id === v.id); if (!j) return false; if (v.t > 0) return true; const p = MONTACARGAS[v.piso]; this.eventos.push({ tipo: 'trasladar', jugadorId: v.id, ...p }); return false; });
    if (!this.guardian.derrotado() || this.etapa === 'pelea') for (const e of this.guardian.tick(dt, this.js, this.energia, (p) => this.apagados.has(p))) { this.eventos.push(e); if (e.tipo === 'g_fase' && e.fase === 2) this.portales = PORTALES_POZO.map((_, i) => ({ faltan: 2 + Math.floor(this.js.length / 2), en: 1.5 + i * 2.2, abierto: true })); if (e.tipo === 'g_derrotado') { this.etapa = 'reunion'; this.portal = 1; for (const id of BLINDADAS_CONTROL) this.cerrar(id, false); this.puertasPozo(true); this.eventos.push({ tipo: 'l_control_abierto' }, { tipo: 'desterrar' }); } }
    else this.guardian.tick(dt, [], this.energia);
    if (this.etapa === 'pozo' && this.js.length && this.js.every((j) => enPozo(j))) { this.etapa = 'pelea'; this.guardian.empezarPelea(); this.eventos.push({ tipo: 'l_pelea' }); }
    if (this.etapa === 'pelea') this.tickPortales(dt, vivos);
    if (this.etapa === 'reunion') this.tickRegreso();
    return this.salida();
  }
  /** Fase 2: cada portal trae unos pocos monstruos, y se cierra cuando caen los suyos. */
  private tickPortales(dt: number, vivos: (n: number) => number): void {
    if (this.guardian.enFase() !== 2 || !this.portales.length || dt <= 0) return;
    const enPie = this.portales.reduce((q, _, n) => q + vivos(n), 0), tope = 1 + this.js.length;
    let pie = enPie;
    this.portales.forEach((p, n) => {
      if (!p.abierto) return;
      p.en -= dt;
      if (p.faltan > 0) {
        if (p.en > 0 || pie >= tope || !this.js.some((j) => enPozo(j))) return;
        const l = PORTALES_POZO[n]; p.faltan--; p.en = 4; pie++;
        this.eventos.push({ tipo: 'invocar', id: `portal${n}_${++this.invocados}`, m: (n + p.faltan) % 3 === 2 ? 'fantasma' : 'lobo', x: l.x, y: l.y, z: l.z });
      } else if (p.en < 2.5 && !vivos(n)) { p.abierto = false; this.eventos.push({ tipo: 'l_portal_cerrado', n }); }
    });
    if (this.portales.every((p) => !p.abierto)) { this.portales = []; this.guardian.empezarFinal(); }
  }
  /** Cayo el Guardian: el anillo queda abierto y todos vuelven a casa por ahi. */
  private tickRegreso(): void {
    for (const j of this.js) if (Math.abs(j.y - ANILLO.y) < 1.2 && Math.abs(j.x - ANILLO.x) < ANILLO.ancho && Math.abs(j.z - ANILLO.z) < ANILLO.fondo) { this.cruzaron.add(j.id); this.eventos.push({ tipo: 'l_cruzo', jugadorId: j.id }); }
    this.js = this.js.filter((j) => !this.cruzaron.has(j.id));
    if (!this.js.length && this.cruzaron.size) this.fin(null);
  }
  /** Tiene las patas metidas en un acertijo: los monstruos le dan aviso. */
  estaOcupado(j: Punto3 & { id: string; moveMag: number }): boolean {
    if (j.moveMag > 0.6) return false;
    if (this.turb.some((q) => q.de === j.id) || (this.ocupado.get(j.id) ?? 0) > this.t) return true;
    return this.etapa === 'subestacion' && Math.hypot(j.x - SUBESTACION.x, j.z - SUBESTACION.z) < 2.7 && Math.abs(j.y - SUBESTACION.y) < 1.7;
  }
  enPelea(): boolean { return this.etapa === 'pelea'; }
  gustosSirena(): GustosSirena { return this.gustos; }
  private fin(atrapado: string | null): void { this.etapa = 'fin'; this.eventos.push({ tipo: 'fin', atrapado }); }
  /** Ya paso por el portal: no se mueve ni lo atacan. */
  yaCruzo(id: string): boolean { return this.cruzaron.has(id); }
  haTerminado(): boolean { return this.etapa === 'fin'; }
  /** Desde aqui el capturado deja el panel y camina: aparece en CONTROL. */
  controlAbierto(): boolean { return this.etapa === 'reunion' || this.etapa === 'palancas' || this.etapa === 'ultimo' || this.etapa === 'fin'; }
  conEnergia(): boolean { return this.energia; }
  /** Ya se puede reaparecer adentro. */
  entradaAbierta(): boolean { return !this.cerradas.has('entrada'); }
  /** Llamar cuando un jugador cae, se va o pasa a ser el capturado: lo que lleva vuelve a su lugar. */
  soltar(id: string): void { this.carneDe.delete(id); for (const f of this.frascos) if (f.de === id) f.de = null; for (const q of this.turb) if (q.de === id) q.de = null; this.viajes = this.viajes.filter((v) => v.id !== id); }
  /** Todo ruido que oigan los monstruos tambien debe llegar aqui: maullidos, voz, pasos fuertes. */
  oir(x: number, y: number, z: number, radio: number): void { this.guardian.ruido(x, y, z, radio); }

  // ---------- estado para cada jugador ----------
  estado(id: string | null): EstadoLab {
    const sellos = { energia: this.energia, quimico: this.quimico, sonido: this.sonido }, c = id === null ? undefined : this.carnes.find((q) => q.id === this.carneDe.get(id)), r2 = (v: number): number => Math.round(v * 100) / 100;
    const e: EstadoLab = {
      etapa: this.etapa, objetivo: this.objetivo(), energia: this.energia, sellos, faltanSellos: this.faltan(), cerradas: [...this.cerradas], pisosApagados: [...this.apagados.keys()], cuchillas: [...this.cuchillas], signos: [...this.signos], carga: this.carga(),
      carnes: this.etapa === 'carne' ? this.carnes.filter((q) => ![...this.carneDe.values()].includes(q.id)).map((q) => `${q.id}@${q.lugar}`) : [], frascos: this.quimico ? [] : this.frascos.filter((q) => !q.de && !q.usado).map(({ id: i, color }) => ({ id: i, color })),
      turbinas: this.turb.map((q) => ({ lista: q.lista, girando: q.de !== null })), vertidos: [...this.vertidos], notas: this.van, humo: Math.ceil(this.humo), bloqueoLector: Math.ceil(this.bloqueo), portales: this.portales.flatMap((p, n) => (p.abierto ? [n] : [])), palancas: this.palancas.map((v) => Math.ceil(v)), portal: Math.ceil(this.portal), ultimo: Math.max(0, Math.ceil(this.ultimo)), cruzaron: [...this.cruzaron], guardian: this.guardian.snapshot(), montacargas: this.energia,
    };
    if (c) e.carne = { id: c.id, nombre: c.nombre, pelaje: c.pelaje, ojos: c.ojos, sena: c.sena };
    if (id !== null) { const m = this.frascos.filter((q) => q.de === id).map((q) => q.color); if (m.length) e.frascosMios = m; return e; }
    const b = this.carnes[this.bueno];
    e.capturado = { bateria: Math.floor(this.bateria), cegarEn: Math.ceil(this.cegarEn), sirenaEn: Math.ceil(this.sirenaEn), haySirena: this.haySirena(), gustos: this.gustos };
    if (this.etapa === 'subestacion') e.capturado.carga = { pide: this.pide, aportan: [...this.aportan] };
    if (this.etapa === 'carne') e.capturado.ficha = { pelaje: b.pelaje, ojos: b.ojos, sena: b.sena, numero: this.numero };
    if (this.etapa === 'sellos') {
      if (!this.energia) e.capturado.turbinas = this.turb.map((q) => ({ aguja: r2(q.aguja), verde: [r2(q.verde - this.r.verde / 2), r2(q.verde + this.r.verde / 2)], girando: q.de !== null, lista: q.lista }));
      else { if (!this.quimico) e.capturado.formula = [...this.formula]; if (!this.sonido) e.capturado.tonos = this.tonos.map((q) => ({ ...q })); }
    }
    return e;
  }
  // ---------- ayuda si se traban ----------
  avance(): number {
    const n = (b: boolean, v = 1): number => (b ? v : 0);
    return ['subestacion', 'carne', 'sellos', 'pozo', 'pelea', 'reunion', 'palancas', 'ultimo', 'fin'].indexOf(this.etapa) * 30 + (this.etapa === 'carne' ? n(this.carneDe.size > 0) : 0)
      + n(this.energia, 5) + (this.energia ? 0 : this.turb.filter((q) => q.lista).length) + n(this.quimico, 6) + (this.quimico ? 0 : this.vertidos.length) + n(this.sonido, 6) + (this.etapa === 'pelea' ? Math.floor((1 - this.guardian.vidaRestante()) * 8) + this.guardian.enFase() : 0);
  }
  /** Pasos ya cumplidos, para medir cuanto tarda el grupo en cada uno. */
  hechos(): [string, string][] {
    const van = ['subestacion', 'carne', 'sellos', 'pozo', 'pelea', 'reunion', 'palancas', 'ultimo', 'fin'].indexOf(this.etapa), h: [string, string][] = [];
    if (this.r.sub && van > 0) h.push(['entrada', 'Dar luz a la entrada']);
    if (this.r.carne && van > 1) h.push(['carne', 'Encontrar el carné']);
    if (this.energia) h.push(['turbinas', 'Sincronizar las turbinas']);
    if (this.quimico) h.push(['quimico', 'Sello químico']);
    if (this.sonido) h.push(['sonido', 'Sello de sonido']);
    if (van > 3) h.push(['pozo', 'Bajar todos al Pozo']);
    if (van > 4) h.push(['guardian', 'Vencer al Guardián']);
    return h;
  }
  /** Que suena y que dice la nota segun lo que tengan pendiente. null: no hace falta ayuda. */
  pista(): PistaDeGrupo | null {
    const j = this.js[0]; if (!j) return null;
    switch (this.etapa) {
      case 'subestacion': return { suena: { texto: 'Algo echa chispas al oeste del edificio.', sonido: 'chispa', en: SUBESTACION }, nota: 'Cada cuchilla vale distinto. El capturado sabe cuánto suma cada una', capturado: 'Sumen los números de tu corcho hasta llegar a lo que pide el tablero' };
      case 'carne': {
        const l = LUGARES_CARNE.find((q) => q.id === this.carnes[this.bueno]?.lugar) ?? LUGARES_CARNE[0];
        return { suena: { texto: 'Se cayó un cajón adentro.', sonido: 'cajon', en: l }, nota: 'Cada carné tiene un gato distinto. Pregúntenle al capturado cómo es el que buscan', capturado: 'Diles el pelaje, los ojos y la seña del gato de tu ficha' };
      }
      case 'sellos': {
        if (!this.energia) return { suena: { texto: 'Una turbina zumba en el sótano.', sonido: 'turbina', en: TURBINAS[Math.max(0, this.turb.findIndex((q) => !q.lista))] }, nota: 'Uno sostiene la turbina y la suelta cuando el capturado diga «ya»', capturado: 'Di «ya» cuando la aguja entre en lo verde' };
        const d = (p: Punto3): number => Math.min(...this.js.map((q) => Math.hypot(q.x - p.x, q.z - p.z) + Math.abs(q.y - p.y) * 4));
        if (!this.quimico && (this.sonido || d(CAMPANA) <= d(BOCINAS[0]))) return { suena: { texto: 'Algo burbujea en Biología.', sonido: 'burbuja', en: CAMPANA }, nota: 'Son tres frascos y el orden importa. El capturado tiene la fórmula', capturado: 'Dicta los tres colores, del primero al último' };
        return { suena: { texto: 'Una bocina maúlla sola en el piso 2.', sonido: 'maullido', en: BOCINAS[0] }, nota: 'Son cuatro maullidos: unos cortos y otros largos. El capturado tiene la cinta', capturado: 'Repite la cinta y diles cuáles son largos' };
      }
      case 'pozo': return { suena: { texto: 'Algo respira en el sótano.', sonido: 'respiro', en: NIDO }, nota: 'Tienen que bajar todos al Pozo, en el sótano', capturado: 'Pregunta quién falta por bajar al Pozo' };
      case 'pelea': return this.guardian.enFase() === 2
        ? { suena: { texto: 'Los portales siguen abiertos.', sonido: 'latido', en: PORTALES_POZO[Math.max(0, this.portales.findIndex((p) => p.abierto))] }, nota: 'Lo que sale de los portales se deshace con luz o con agua', capturado: 'Usa los reflectores cuando los tengan encima' }
        : { suena: { texto: 'Los núcleos brillan al mismo tiempo.', sonido: 'latido', en: ANILLO }, nota: 'Repártanse los núcleos y alúmbrenlos a la vez', capturado: 'Ciégalo para que puedan apuntar. En el piso, enciende el anillo' };
      default: return null;
    }
  }
  /** Hasta donde llegaron, para la hoja del final. parte: 0 a 1 del laboratorio. */
  resumen(): { parte: number; falto: string } {
    switch (this.etapa) {
      case 'subestacion': return { parte: 0, falto: 'Les faltó darle luz a la entrada del laboratorio.' };
      case 'carne': return { parte: 0.1, falto: 'Ya estaban adentro. Les faltó el carné que abre la escalera.' };
      case 'sellos': {
        const f = Math.max(this.faltan(), this.energia ? 0 : 1);
        return { parte: 0.2 + 0.4 * (1 - f / this.r.sellos), falto: f === 1 ? 'Les faltó un solo sello para abrir el Pozo.' : `Les faltaron ${f} sellos para abrir el Pozo.` };
      }
      case 'pozo': return { parte: 0.6, falto: 'El Pozo ya estaba abierto. Les faltó bajar y enfrentar al Guardián.' };
      case 'pelea': { const v = this.guardian.vidaRestante(); return { parte: 0.65 + 0.3 * (1 - v), falto: v > 0.99 ? 'Llegaron hasta el Guardián, pero le quedaba toda la vida.' : `Al Guardián le quedaba el ${Math.max(1, Math.round(v * 100))} % de la vida.` }; }
      default: return { parte: 0.97, falto: 'El portal a casa ya estaba abierto. Solo les faltaba cruzar.' };
    }
  }
  private objetivo(): string {
    switch (this.etapa) {
      case 'subestacion': return 'Den luz a la entrada desde la subestación, al oeste\nEl plano y los números los tiene el capturado: pídanle que los guíe';
      case 'carne': return 'Busquen el carné que abre la escalera, en Archivo o en Seguridad\nHay varios. El capturado sabe de quién es el bueno';
      case 'sellos': return !this.energia ? 'Bajen al sótano y sincronicen las tres turbinas\nDan energía a los sellos que cierran el Pozo' : this.r.sellos === 2 ? 'Abran un sello en el piso 2: Biología o la Cámara acústica\nLos sellos cierran el Pozo, donde está el portal a casa' : !this.quimico && !this.sonido ? 'Abran los dos sellos del piso 2: Biología y la Cámara acústica\nLos sellos cierran el Pozo, donde está el portal a casa' : !this.quimico ? 'Falta el sello químico, en Biología\nEl capturado tiene la fórmula' : 'Falta el sello de sonido, en la Cámara acústica\nEl capturado tiene la melodía';
      case 'pozo': return 'El Pozo está abierto. Bajen todos al sótano\nAhí está el portal a casa, pero alguien lo cuida';
      case 'pelea': return this.guardian.enFase() === 2 ? 'El Guardián se protegió. Acaben con lo que sale de los portales\nEso le quita el escudo' : this.guardian.enFase() === 3 ? 'Está desatado: luz a los núcleos y agua encima\nCuando caiga, el capturado enciende el anillo' : 'Alumbren todos los núcleos del Guardián a la vez\nAsí cae, y el capturado puede encender el anillo';
      case 'reunion': return this.cruzaron.size ? 'Crucen todos el portal del Pozo' : 'El portal a casa está abierto. Reúnanse en el Pozo y crucen todos\nNadie se queda: su amigo cruza con ustedes';
      case 'palancas': return this.portal > 0 ? 'Uno sostiene las palancas. Los demás, al portal del sótano\nSi las suelta, el portal se cierra' : 'Suban las tres palancas\nLe dan energía al portal a casa';
      case 'ultimo': return '¡Suelta todo y corre al portal!';
      default: return '';
    }
  }
  private faltan(): number { return Math.max(0, this.r.sellos - [this.energia, this.quimico, this.sonido].filter(Boolean).length); }
  private revisarSellos(): void { if (this.etapa === 'sellos' && this.energia && this.faltan() === 0) { this.etapa = 'pozo'; this.puertasPozo(true); this.guardian.retirarse(); this.eventos.push({ tipo: 'l_pozo_abierto' }); } }
  private puertasPozo(abiertas: boolean): void { for (const id of NUCLEO) this.cerrar(id, !abiertas); }
  private cerrar(id: string, si: boolean): void { if (this.cerradas.has(id) === si) return; if (si) this.cerradas.add(id); else this.cerradas.delete(id); cerrarPuertaLab(this.w, id, si); }
  private gastar(n: number): boolean { if (this.bateria < n) return false; this.bateria -= n; return true; }
  private ruido(p: Punto3, radio: number): void { this.eventos.push({ tipo: 'ruido', x: p.x, y: p.y, z: p.z, radio }); this.guardian.ruido(p.x, p.y, p.z, radio); }
  private azar(): number { this.s = (this.s * 1664525 + 1013904223) >>> 0; return this.s / 4294967296; }
  private mezcla<T>(l: readonly T[]): T[] { const r = [...l]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(this.azar() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; }
  private salida(): EventoLab[] { const e = this.eventos; this.eventos = []; return e; }
}
