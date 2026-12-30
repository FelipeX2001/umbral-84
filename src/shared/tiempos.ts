// No Maúlles: cuanto se demoro el grupo en cada paso. Herramienta de pruebas: solo le llega al anfitrion.
import type { DifficultyId, ZonaPartida } from './protocol';

export interface PasoTiempo {
  zona: ZonaPartida;
  nombre: string;
  /** segundos desde el paso anterior */
  seg: number;
  /** pistas que les llegaron en ese rato */
  ayudas: number;
}
export interface TiemposPartida {
  resultado: 'ganaron' | 'tiempo' | 'salieron';
  dificultad: DifficultyId;
  jugadores: number;
  /** segundos jugados, sin contar las pantallas de carga ni la piscina del comienzo */
  total: number;
  pasos: PasoTiempo[];
  /** en que iban cuando se acabo */
  pendiente?: { zona: ZonaPartida; texto: string; seg: number; ayudas: number };
  /** la pone el cliente al recibirlo */
  fecha?: number;
}

export const NOMBRE_ZONA: Record<ZonaPartida, string> = { bosque: 'Bosque', pueblo: 'Pueblo', laboratorio: 'Laboratorio' };
export const RESULTADO: Record<TiemposPartida['resultado'], string> = { ganaron: 'Ganaron', tiempo: 'Se acabó el tiempo', salieron: 'Terminó antes' };
const DIFICULTAD: Record<DifficultyId, string> = { normal: 'Normal', hard: 'Difícil', nightmare: 'Pesadilla' };

export const minutos = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const encabezado = (t: TiemposPartida): string => `${RESULTADO[t.resultado]}. ${DIFICULTAD[t.dificultad]}, ${t.jugadores} jugadores, ${minutos(t.total)} en total`;

/** Texto para copiar y pegar en un chat. */
export function comoTexto(t: TiemposPartida): string {
  const ayuda = (n: number): string => (n ? ` (${n} ${n === 1 ? 'ayuda' : 'ayudas'})` : '');
  const l = ['No Maúlles, tiempos de la partida', ...(t.fecha ? [new Date(t.fecha).toLocaleString('es-CO')] : []), encabezado(t)];
  let z: ZonaPartida | null = null;
  const titulo = (n: ZonaPartida): void => { if (n !== z) { z = n; l.push('', NOMBRE_ZONA[n]); } };
  for (const p of t.pasos) { titulo(p.zona); l.push(`${minutos(p.seg)}  ${p.nombre}${ayuda(p.ayudas)}`); }
  if (t.pendiente) { titulo(t.pendiente.zona); l.push(`${minutos(t.pendiente.seg)}  Sin terminar: ${t.pendiente.texto}${ayuda(t.pendiente.ayudas)}`); }
  return l.join('\n');
}

const CLAVE = 'nomaulles_tiempos';
export function guardarTiempos(t: TiemposPartida): TiemposPartida {
  const r = { ...t, fecha: Date.now() };
  try { window.localStorage.setItem(CLAVE, JSON.stringify(r)); } catch { /* sin almacenamiento */ }
  return r;
}
export function leerTiempos(): TiemposPartida | null {
  try {
    const r = JSON.parse(window.localStorage.getItem(CLAVE) ?? 'null') as TiemposPartida | null;
    return r && Array.isArray(r.pasos) && r.resultado in RESULTADO && r.dificultad in DIFICULTAD ? r : null;
  } catch { return null; }
}
