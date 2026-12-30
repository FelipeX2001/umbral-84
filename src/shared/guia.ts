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

// Cada nota trae dos renglones: que hacer y, debajo, para que sirve.
/** Nota de los exploradores en el bosque. */
export function notaBosque(p: PublicPuzzleState | null, x: number, z: number, portal: number, conMapa = true): string {
  if (!p) return 'Explora el bosque y ayuda a tu grupo';
  if (p.matchVictory) return '¡Escaparon de El Otro Lado!';
  if (p.mainBarrierDown) return portal < 10 ? 'Esperen a los demás en el portal\nSolo se abre si están todos' : 'Reúnanse en el portal del norte\nSe quemaron las raíces que lo tapaban: por ahí siguen buscando a su amigo';
  if (!p.keyCollected && p.backDoorLocked) return 'Busquen la llave dentro de la casa\nAbre la puerta de atrás, la única salida al bosque';
  if (p.backDoorLocked) return 'Abran la puerta de atrás de la casa\nAfuera, junto al columpio, está el primer pedazo del mapa';
  if (!conMapa) return 'Consigan el mapa: abran la caja junto al columpio, detrás de la casa\nSin mapa se van a perder en el bosque';
  if (!p.radioPowered) {
    const n = Object.values(p.pieces).filter((q) => q.placed).length;
    return n < 3 ? `Busquen las piezas de la antena y llévenlas a la torre de radio (${n}/3)\nBrillan en naranja. Con la torre, su amigo capturado podrá ayudarlos desde su consola` : 'Bajen la palanca de la torre de radio\nEso enciende la consola de su amigo capturado';
  }
  const c = hiloCerca(p, x, z);
  if (c && c.d < 32) {
    if (hiloListo(p, c.hilo)) return `${c.hilo === 'lago' ? 'El lago se vació' : c.hilo === 'cabana' ? 'Se abrió el paso junto a la cabaña' : 'La mina se abrió'}. Quemen el corazón con la linterna\nLos corazones alimentan las raíces que tapan la salida`;
    if (c.hilo === 'lago') return `Giren las tres válvulas del lago en orden (${p.turnedValves.length}/3)\nHay un corazón de raíz en el fondo. El capturado sabe el orden`;
    if (c.hilo === 'cabana') return 'Pongan en hora los tres relojes del bosque\nAsí se abre el paso a un corazón. El capturado sabe las horas';
    return p.mineLampOn ? 'Giren los cristales hasta que la luz llegue al fondo\nLa luz abre la pared que esconde un corazón de raíz' : 'La mina está a oscuras. Pídanle al capturado que prenda la lámpara\nSin esa luz los cristales no sirven';
  }
  const donde: Record<HiloBosque, string> = { lago: 'el lago', cabana: 'la cabaña', mina: 'la mina' }, van = p.burnedHearts.length;
  return `Quemen los corazones de raíz (${van}/${p.heartsRequired}). Busquen en ${lista(hilosAbiertos(p).map((h) => donde[h]))}\nSus raíces tapan el portal. Al quemarlos, la salida se abre`;
}
export const NOTA_PLANO = 'Abran el mapa de Valdeluna y ubíquense\nMuestra los edificios donde pueden estar los fusibles';

// ---------- las notas del capturado: el tiene las respuestas ----------
export function capturadoPrologo(e: EstadoPrologo | null | undefined): string {
  if (!e) return 'Ayuda a tus amigos con tu voz\nEllos no saben dónde estás. Tú ves lo que ellos no ven';
  if (e.portal) return 'Diles que bajen por los escalones y entren al portal\nEs el mismo por el que te trajeron: así llegan a tu lado';
  if (e.vaciado > 0) return 'La piscina se está vaciando\nEn el fondo está el portal por el que te llevaron';
  if (!e.llave) return `${e.pistaCapturado ?? 'Tú sabes dónde está la llave.'} Díselo a tus amigos\nAbre la caseta de bombas, para vaciar la piscina y encontrar el portal`;
  if (!e.casetaAbierta) return 'Ya tienen la llave. Que abran la caseta de bombas\nAdentro están las válvulas que vacían la piscina';
  return e.corriente ? 'Que corten la corriente en la cocina\nCon la bomba prendida, las válvulas no giran' : 'Que giren las dos válvulas a la vez\nAsí se vacía la piscina y aparece el portal';
}
export function capturadoBosque(p: PublicPuzzleState | null): string {
  if (!p || p.matchVictory) return 'Ayuda a tus amigos con tu voz\nTe oyen junto a un teléfono, o siempre que lleven el radio';
  if (p.mainBarrierDown) return 'Se abrió la salida. Mándalos al portal del norte\nTienen que cruzar todos juntos';
  if (!p.radioPowered) return 'Tu consola no tiene señal todavía\nVuelve cuando ellos armen la torre de radio. Mientras tanto, mira qué hay en la sala';
  const h = hilosAbiertos(p), sabe: string[] = [];
  if (h.includes('lago') && !p.lakeDrained) sabe.push('el orden de las válvulas');
  if (h.includes('cabana') && !p.clocksSolved) sabe.push('la hora de los relojes');
  const apagada = h.includes('mina') && !p.mineLampOn;
  const porque = '\nCada respuesta abre el paso a un corazón de raíz, y ellos no la pueden ver';
  if (sabe.length) return `Tu consola tiene ${lista(apagada ? [...sabe, 'la luz de la mina'] : sabe)}. Cuéntales${porque}`;
  if (apagada) return 'Prende la luz de la mina desde tu consola y cuéntales\nSin luz, los cristales no sirven';
  if (h.includes('mina') && !p.mineSolved) return 'Ya hay luz en la mina. Ellos giran los cristales\nCuando la luz llegue al fondo se abre la pared';
  return 'Que quemen los corazones que faltan\nSus raíces tapan el portal';
}
export function capturadoPueblo(e: EstadoPueblo | null | undefined): string {
  if (!e) return 'Ayuda a tus amigos con tu voz\nTe oyen siempre que lleven el radio';
  if (e.porton >= 1) return 'Mándalos al portón del norte\nDetrás está el laboratorio donde te tienen';
  if (e.luz) return 'El portón se está abriendo. Que aguanten\nTarda, y el ruido llama a los monstruos';
  if (e.puestos >= e.total) return 'Que bajen la palanca de la planta eléctrica, al norte\nCon luz se abre el portón';
  return 'Tu plano muestra dónde están los fusibles. Guíalos\nCon ellos prenden la planta que abre el portón del norte';
}
export function capturadoLab(e: EstadoLab): string {
  const c = e.capturado;
  switch (e.etapa) {
    case 'subestacion': return 'Ellos tienen las cuchillas. Tú tienes los números, en el corcho\nCon luz en la entrada podrán pasar';
    case 'carne': return 'Tú tienes la ficha de un gato. Cuéntales cuál carné buscar\nEse carné abre la escalera';
    case 'sellos':
      if (!e.energia) return 'Mira los relojes de presión. Diles cuándo soltar cada turbina\nLas turbinas dan energía a los sellos del Pozo';
      if (c?.formula && c.tonos) return 'Tú tienes la fórmula de los frascos y la cinta de los maullidos\nCada una abre un sello del Pozo';
      return c?.formula ? 'La fórmula de los frascos está en tu corcho. Díctala en orden\nAbre el sello de Biología' : 'Los maullidos están en tu grabadora. Repíteselos\nAbren el sello de la Cámara acústica';
    case 'pozo': return 'Mándalos al Pozo, en el sótano\nAhí está el portal a casa, y alguien lo cuida';
    case 'pelea':
      if (e.guardian.estado === 'aturdido') return '¡Está en el piso! Enciende el anillo\nEs lo único que le hace daño';
      return e.guardian.fase === 2 ? 'Tus reflectores aturden a lo que sale de los portales\nSin ellos, el Guardián pierde su escudo' : 'Ciégalo con los reflectores. Cuando caiga, enciende el anillo\nCiego no puede proteger sus núcleos';
    default: return e.objetivo;
  }
}
