// No Maúlles: ayuda para grupos trabados. Primero algo suena en el lugar correcto; si siguen igual, llega una nota mas directa.
import type { PublicPuzzleState } from '../shared/protocol';
import { SOLUCION_CRISTALES, mismaHora, type Partida } from '../game/assets/forest3d/forestPuzzles';
import { SITIOS_HILO, hiloCerca, hiloListo, hilosAbiertos } from '../shared/guia';

export type SonidoPista = 'metal' | 'gota' | 'reloj' | 'cristal' | 'latido' | 'chispa' | 'cajon' | 'turbina' | 'burbuja' | 'maullido' | 'respiro';
export interface Lugar3 { x: number; y: number; z: number }
export interface PistaDeGrupo {
  /** nivel 1: solo los exploradores. Un ruido y una frase */
  suena: { texto: string; sonido: SonidoPista; en: Lugar3 };
  /** nivel 2: una nota para cada lado */
  nota: string; capturado?: string;
}
type Dificultad = 'normal' | 'hard' | 'nightmare';
const RITMO: Record<Dificultad, number> = { normal: 1, hard: 1.25, nightmare: 1.5 };

/** Cuenta cuanto llevan sin avanzar. Equivocarse no reinicia la cuenta: solo un avance nuevo. */
export class RelojDePistas {
  private quieto = 0; private mejor = -Infinity; private nivel = 0;
  constructor(private readonly primera: number, private readonly segunda: number, private readonly dificultad: Dificultad) {}
  /** 0: nada. 1: que suene. 2: que llegue la nota. */
  tick(dt: number, avance: number): 0 | 1 | 2 {
    if (avance > this.mejor) { this.mejor = avance; this.quieto = 0; this.nivel = 0; return 0; }
    this.quieto += dt / RITMO[this.dificultad];
    if (this.nivel === 0 && this.quieto >= this.primera) { this.nivel = 1; return 1; }
    if (this.nivel >= 1 && this.quieto >= this.primera + this.segunda * this.nivel) { this.nivel += 2; return 2; }
    return 0;
  }
}

export function avanceBosque(p: PublicPuzzleState, partida: Partida): number {
  const n = (b: boolean): number => (b ? 1 : 0), piezas = Object.values(p.pieces);
  const horas = (Object.keys(p.clocks) as (keyof typeof p.clocks)[]).filter((id) => mismaHora(p.clocks[id], partida.horaCorrecta[id])).length;
  const giros = p.mineLampOn ? p.crystalSteps.filter((s, i) => s === SOLUCION_CRISTALES[i]).length : 0;
  return n(p.keyCollected) + n(!p.backDoorLocked) + piezas.reduce((q, r) => q + (r.placed ? 2 : r.holderId ? 1 : 0), 0) + n(p.radioPowered)
    + (p.lakeDrained ? 4 : p.turnedValves.length) + (p.clocksSolved ? 4 : horas) + n(p.mineLampOn) + (p.mineSolved ? 4 : giros) + p.burnedHearts.length * 10;
}

const VALVULA_EN: Record<string, string> = { valvula_1: 'a la orilla del lago', valvula_2: 'junto al arroyo, al este del lago', valvula_3: 'cerca del aserradero' };
const RELOJ_EN: Record<string, string> = { reloj_claro: 'en el claro', reloj_guardabosques: 'en el puesto de guardabosques', reloj_cabana: 'en la cabaña' };

export function pistaBosque(p: PublicPuzzleState, partida: Partida, gente: { x: number; z: number }[], sitio: (id: string) => Lugar3, llave: Lugar3, portal: Lugar3): PistaDeGrupo | null {
  if (!gente.length || p.matchVictory) return null;
  const cerca = <T extends { x: number; z: number }>(l: T[]): T => { const d = (q: T): number => Math.min(...gente.map((g) => Math.hypot(g.x - q.x, g.z - q.z))); return [...l].sort((a, b) => d(a) - d(b))[0]; };
  if (p.mainBarrierDown) return { suena: { texto: 'El portal ruge al norte.', sonido: 'latido', en: portal }, nota: 'Tienen que estar todos juntos en el portal', capturado: 'Falta alguien en el portal. Pregunta quién' };
  if (!p.keyCollected && p.backDoorLocked) return { suena: { texto: 'Algo tintineó dentro de la casa.', sonido: 'metal', en: llave }, nota: `La llave está en el ${llave.y > 3 ? 'segundo' : 'primer'} piso de la casa` };
  if (p.backDoorLocked) return { suena: { texto: 'El viento golpea la puerta de atrás.', sonido: 'cajon', en: sitio('casa') }, nota: 'La llave abre la puerta de atrás de la casa' };
  if (!p.radioPowered) {
    const ids = Object.keys(p.pieces) as (keyof typeof p.pieces)[], sueltas = ids.filter((id) => !p.pieces[id].placed && !p.pieces[id].holderId);
    if (!sueltas.length) { const lista = ids.every((id) => p.pieces[id].placed); return { suena: { texto: 'La torre de radio cruje con el viento.', sonido: 'metal', en: sitio('torre_radio') }, nota: lista ? 'La palanca está al pie de la torre de radio' : 'La pieza que llevan va en la torre de radio' }; }
    const q = cerca(sueltas.map((id) => ({ ...p.pieces[id], id }))), o = partida.piezas[q.id], movida = Math.hypot(o.x - q.x, o.z - q.z) > 3;
    return { suena: { texto: 'Un pedazo de metal suena con el viento.', sonido: 'metal', en: q }, nota: movida ? 'Alguien dejó caer una pieza de la antena. Vuelvan por ella' : `Hay una pieza de la antena en ${o.lugar}` };
  }
  const abiertos = hilosAbiertos(p); if (!abiertos.length) return null;
  const h = cerca(gente.map((g) => ({ ...g, c: hiloCerca(p, g.x, g.z) })).sort((a, b) => (a.c?.d ?? 1e9) - (b.c?.d ?? 1e9)).slice(0, 1)).c?.hilo ?? abiertos[0];
  if (hiloListo(p, h)) return { suena: { texto: 'Algo late entre las raíces.', sonido: 'latido', en: sitio(`corazon_${h}`) }, nota: 'Enfoquen la linterna en el corazón y no la quiten', capturado: 'Diles que enfoquen la linterna en el corazón, sin quitarla' };
  if (h === 'lago') {
    const signo = partida.ordenValvulas[p.turnedValves.length], id = (Object.keys(partida.signos) as (keyof typeof partida.signos)[]).find((v) => partida.signos[v] === signo) ?? 'valvula_1';
    return { suena: { texto: 'Un tubo gotea en alguna parte.', sonido: 'gota', en: sitio(id) }, nota: `Cada válvula tiene un signo. Hay una ${VALVULA_EN[id]}. El capturado sabe el orden`, capturado: 'Diles los tres signos en orden. Si fallan uno, vuelven a empezar' };
  }
  if (h === 'cabana') {
    const mal = (Object.keys(p.clocks) as (keyof typeof p.clocks)[]).filter((id) => !mismaHora(p.clocks[id], partida.horaCorrecta[id]));
    const id = mal.length ? cerca(mal.map((q) => ({ id: q, ...SITIOS_HILO.cabana[q] }))).id : 'reloj_cabana';
    return { suena: { texto: 'Un reloj suena a destiempo.', sonido: 'reloj', en: sitio(id) }, nota: `Falta poner en hora el reloj que está ${RELOJ_EN[id]}. El capturado sabe cuál es`, capturado: 'Diles la hora de cada reloj, uno por uno' };
  }
  if (!p.mineLampOn) return { suena: { texto: 'Un cable zumba en la mina, sin luz.', sonido: 'chispa', en: sitio('cristal_1') }, nota: 'Pídanle al capturado que prenda la lámpara de la mina', capturado: 'Prende la lámpara de la mina desde tu consola' };
  const i = Math.max(0, p.crystalSteps.findIndex((s, k) => s !== SOLUCION_CRISTALES[k]));
  return { suena: { texto: 'Un cristal vibra en la mina.', sonido: 'cristal', en: sitio(`cristal_${i + 1}`) }, nota: `La luz va de un cristal al otro. Revisen el ${['primero', 'segundo', 'tercero'][i]}`, capturado: 'Pregúntales hasta cuál cristal llega la luz' };
}
