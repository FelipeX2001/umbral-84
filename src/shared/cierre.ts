// No Maúlles: hasta donde llego el equipo cuando se acaba el tiempo. Lo calcula el servidor con datos reales: nunca se finge un "casi".
import type { DifficultyId, ZonaPartida } from './protocol';

export interface CierrePartida {
  zona: ZonaPartida;
  inicio: ZonaPartida;
  dificultad: DifficultyId;
  /** 0 a 100 desde donde empezaron hasta volver a casa */
  avance: number;
  falto: string;
  /** solo en el cliente: mejor avance anterior con la misma dificultad y el mismo inicio. null: primer intento */
  mejorAntes?: number | null;
}

/** Donde empieza cada mapa en el camino completo. */
const DESDE: Record<ZonaPartida, number> = { bosque: 0, pueblo: 35, laboratorio: 60 };
const HASTA: Record<ZonaPartida, number> = { bosque: 35, pueblo: 60, laboratorio: 100 };
const NOMBRE: Record<ZonaPartida, string> = { bosque: 'Bosque', pueblo: 'Pueblo', laboratorio: 'Laboratorio' };
const ORDEN: ZonaPartida[] = ['bosque', 'pueblo', 'laboratorio'];

const desdeInicio = (v: number, inicio: ZonaPartida): number => ((v - DESDE[inicio]) / (100 - DESDE[inicio])) * 100;
/** Mapas del recorrido, con el punto donde empieza cada uno. */
export function tramos(inicio: ZonaPartida): { nombre: string; en: number }[] {
  return ORDEN.slice(ORDEN.indexOf(inicio)).map((z) => ({ nombre: NOMBRE[z], en: desdeInicio(DESDE[z], inicio) }));
}
/** @param parte 0 a 1 dentro del mapa */
export function avanceTotal(zona: ZonaPartida, inicio: ZonaPartida, parte: number): number {
  const v = DESDE[zona] + (HASTA[zona] - DESDE[zona]) * Math.min(1, Math.max(0, parte));
  return Math.round(Math.min(99, Math.max(0, desdeInicio(v, inicio))));
}

const CLAVE = 'nomaulles_mejor_';
/** Lee el mejor intento guardado en este aparato y guarda el nuevo si lo supera. */
export function anotarIntento(c: CierrePartida): CierrePartida {
  const clave = `${CLAVE}${c.inicio}_${c.dificultad}`;
  let antes: number | null = null;
  try {
    const v = Number.parseInt(window.localStorage.getItem(clave) ?? '', 10);
    if (Number.isFinite(v)) antes = Math.min(99, Math.max(0, v));
    if (antes === null || c.avance > antes) window.localStorage.setItem(clave, String(c.avance));
  } catch { /* sin almacenamiento: se muestra como primer intento */ }
  return { ...c, mejorAntes: antes };
}
