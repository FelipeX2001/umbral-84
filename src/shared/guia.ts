// No Maúlles: lo que dicen las notas. La nota dice QUE hacer; el COMO lo sabe el capturado. De los monstruos no se avisa nada.
import type { PublicPuzzleState } from './protocol';
import type { EstadoPrologo } from '../game/assets/prologue3d/prologo';
import type { EstadoPueblo } from '../game/assets/town3d/townMision';
import type { EstadoLab } from '../game/assets/lab3d/labMision';

export type SonidoPista = 'metal' | 'gota' | 'reloj' | 'cristal' | 'latido' | 'chispa' | 'cajon' | 'turbina' | 'burbuja' | 'maullido' | 'respiro';
export interface Lugar3 { x: number; y: number; z: number }
export interface PistaDeGrupo {
  /** nivel 1: solo los exploradores. Un ruido y una frase */
  suena: { texto: string; sonido: SonidoPista; en: Lugar3 };
  /** nivel 2: una nota para cada lado */
  nota: string; capturado?: string;
}

/** Los tres corazones del bosque: cada uno tiene su acertijo. */
export type HiloBosque = 'lago' | 'cabana' | 'mina';
export const HILOS: HiloBosque[] = ['lago', 'cabana', 'mina'];
interface Lugar { x: number; z: number }
/** Donde esta cada cosa de cada hilo. Las valvulas y los relojes estan repartidos por el bosque. */
export const SITIOS_HILO: Record<HiloBosque, Record<string, Lugar>> = {
  lago: { valvula_1: { x: -76.5, z: -118 }, valvula_2: { x: 9, z: -143 }, valvula_3: { x: -70, z: -247 }, corazon_lago: { x: -84, z: -160 } },
  cabana: { reloj_claro: { x: -2.6, z: -59 }, reloj_guardabosques: { x: 0, z: 0 }, reloj_cabana: { x: 91.6, z: -76 }, corazon_cabana: { x: 113, z: -78 } },
  mina: { cristal_1: { x: 0, z: 0 }, cristal_2: { x: 0, z: 0 }, cristal_3: { x: 0, z: 0 }, corazon_mina: { x: 0, z: 0 } },
};
/** Los lugares exactos salen del mapa: se llaman una vez al cargar. */
export function ubicarHilos(objetos: readonly { id: string; x: number; z: number }[]): void {
  for (const h of HILOS) for (const id of Object.keys(SITIOS_HILO[h])) { const o = objetos.find((q) => q.id === id); if (o) SITIOS_HILO[h][id] = { x: o.x, z: o.z }; }
}
export const hiloListo = (p: PublicPuzzleState, h: HiloBosque): boolean => (h === 'lago' ? p.lakeDrained : h === 'cabana' ? p.clocksSolved : p.mineSolved);
export const hilosAbiertos = (p: PublicPuzzleState): HiloBosque[] => HILOS.filter((h) => !p.burnedHearts.includes(`corazon_${h}`));
/** El hilo abierto mas cercano, y a cuantos metros. Si ya se resolvio el acertijo solo cuenta el corazon. */
export function hiloCerca(p: PublicPuzzleState, x: number, z: number): { hilo: HiloBosque; d: number } | null {
  let r: { hilo: HiloBosque; d: number } | null = null;
  for (const h of hilosAbiertos(p)) for (const [id, l] of Object.entries(SITIOS_HILO[h])) {
    if (hiloListo(p, h) !== id.startsWith('corazon')) continue;
    const d = Math.hypot(l.x - x, l.z - z);
    if (!r || d < r.d) r = { hilo: h, d };
  }
  return r;
}
const lista = (l: string[]): string => (l.length < 2 ? (l[0] ?? '') : `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}`);

/** Nota de los exploradores en el bosque. */
export function notaBosque(p: PublicPuzzleState | null, x: number, z: number, portal: number): string {
  if (!p) return 'Explora el bosque y ayuda a tu grupo';
  if (p.matchVictory) return '¡Escaparon de El Otro Lado!';
  if (p.mainBarrierDown) return portal < 10 ? 'Esperen a los demás en el portal' : 'Se abrió la salida. Reúnanse en el portal del norte';
  if (!p.keyCollected && p.backDoorLocked) return 'Busquen la llave dentro de la casa';
  if (p.backDoorLocked) return 'Abran la puerta de atrás de la casa';
  if (!p.radioPowered) {
    const n = Object.values(p.pieces).filter((q) => q.placed).length;
    return n < 3 ? `Reúnan las piezas de la antena y llévenlas a la torre de radio (${n}/3)` : 'Bajen la palanca de la torre de radio';
  }
  const c = hiloCerca(p, x, z);
  if (c && c.d < 32) {
    if (hiloListo(p, c.hilo)) return c.hilo === 'lago' ? 'El lago se vació. Quemen el corazón con la linterna' : c.hilo === 'cabana' ? 'Se abrió el paso junto a la cabaña. Quemen el corazón con la linterna' : 'La mina se abrió. Quemen el corazón con la linterna';
    if (c.hilo === 'lago') return `Vacíen el lago: giren sus tres válvulas en orden (${p.turnedValves.length}/3)`;
    if (c.hilo === 'cabana') return 'Pongan en hora los tres relojes del bosque';
    return p.mineLampOn ? 'Giren los cristales hasta que la luz llegue al fondo de la mina' : 'La mina está a oscuras. Alguien tiene que prender su lámpara';
  }
  const donde: Record<HiloBosque, string> = { lago: 'el lago', cabana: 'la cabaña', mina: 'la mina' }, van = p.burnedHearts.length;
  return `Quemen los corazones de raíz (${van}/${p.heartsRequired}). Busquen en ${lista(hilosAbiertos(p).map((h) => donde[h]))}`;
}

// ---------- las notas del capturado: el tiene las respuestas ----------
export function capturadoPrologo(e: EstadoPrologo | null | undefined): string {
  if (!e) return 'Ayuda a tus amigos por el teléfono';
  if (e.portal) return 'Que bajen por los escalones y entren al portal';
  if (e.vaciado > 0) return 'La piscina se está vaciando';
  if (!e.llave) return 'Tú sabes dónde está la llave. Díselo por el teléfono';
  if (!e.casetaAbierta) return 'Ya tienen la llave. Que abran la caseta de bombas';
  return e.corriente ? 'Que corten la corriente en la cocina' : 'Que giren las dos válvulas a la vez';
}
export function capturadoBosque(p: PublicPuzzleState | null): string {
  if (!p || p.matchVictory) return 'Ayuda a tus amigos por el teléfono';
  if (p.mainBarrierDown) return 'Se abrió la salida. Mándalos al portal del norte';
  if (!p.radioPowered) return 'Tu consola no tiene señal. Vuelve cuando armen la torre de radio';
  const h = hilosAbiertos(p), sabe: string[] = [];
  if (h.includes('lago') && !p.lakeDrained) sabe.push('el orden de las válvulas');
  if (h.includes('cabana') && !p.clocksSolved) sabe.push('la hora de los relojes');
  const apagada = h.includes('mina') && !p.mineLampOn;
  if (sabe.length) return `Tu consola tiene ${lista(apagada ? [...sabe, 'la luz de la mina'] : sabe)}. Cuéntales`;
  if (apagada) return 'Prende la luz de la mina desde tu consola y cuéntales';
  if (h.includes('mina') && !p.mineSolved) return 'Ya hay luz en la mina. Ellos giran los cristales';
  return 'Que quemen los corazones que faltan';
}
export function capturadoPueblo(e: EstadoPueblo | null | undefined): string {
  if (!e) return 'Ayuda a tus amigos por el teléfono';
  if (e.porton >= 1) return 'Mándalos al portón del norte';
  if (e.luz) return 'El portón se está abriendo. Que aguanten';
  if (e.puestos >= e.total) return 'Que bajen la palanca de la planta eléctrica, al norte';
  return 'Tu plano muestra dónde están los fusibles. Guíalos';
}
export function capturadoLab(e: EstadoLab): string {
  const c = e.capturado;
  switch (e.etapa) {
    case 'subestacion': return 'Ellos tienen las cuchillas. Tú tienes los números, en el corcho';
    case 'carne': return 'Tú tienes la ficha de un gato. Cuéntales cuál carné buscar';
    case 'sellos':
      if (!e.energia) return 'Mira los relojes de presión. Diles cuándo soltar cada turbina';
      if (c?.formula && c.tonos) return 'Tú tienes la fórmula de los frascos y la cinta de los maullidos';
      return c?.formula ? 'La fórmula de los frascos está en tu corcho. Díctala en orden' : 'Los maullidos están en tu grabadora. Repíteselos';
    case 'pozo': return 'Mándalos al Pozo, en el sótano';
    case 'pelea':
      if (e.guardian.estado === 'aturdido') return '¡Está en el piso! Enciende el anillo';
      return e.guardian.fase === 2 ? 'Tus reflectores aturden a lo que sale de los portales' : 'Ciégalo con los reflectores. Cuando caiga, enciende el anillo';
    default: return e.objetivo;
  }
}
