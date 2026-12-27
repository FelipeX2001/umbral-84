// Umbral 84: que modelo usa cada enemigo del bosque y donde puede sentarse el Imitador.
// Las rutas de demonios, lobos y fantasmas ya estan en ENEMIGOS (forestLayout.ts). Lugares comprobados: se llega caminando y no estan en el agua.
import type { MonsterModel } from './monsterData';

/** ENEMIGOS[].tipo -> modelo */
export const MODELO_DE: Record<'stalker' | 'runner' | 'phantom', MonsterModel> = { stalker: 'demonio', runner: 'lobo', phantom: 'fantasma' };

export type ZonaBosque = 'sur' | 'centro' | 'norte';
export interface LugarImitador { id: string; zona: ZonaBosque; x: number; z: number; /** mira hacia el sendero: rotation.y */ yaw: number }
export const LUGARES_IMITADOR: LugarImitador[] = [
  { id: 'claro', zona: 'sur', x: -15, z: -62.5, yaw: 2.75 },
  { id: 'campamento', zona: 'sur', x: -73.5, z: -61.5, yaw: 2.75 },
  { id: 'tronco_oeste', zona: 'sur', x: -84, z: -100, yaw: 1.37 },
  { id: 'cabana', zona: 'sur', x: 74, z: -84, yaw: 0.2 },
  { id: 'radio', zona: 'centro', x: 46, z: -100.5, yaw: 3.73 },
  { id: 'guardabosques', zona: 'centro', x: 75, z: -117, yaw: 3.53 },
  { id: 'orilla', zona: 'centro', x: -64.5, z: -142, yaw: 4.71 },
  { id: 'cueva', zona: 'centro', x: 104.5, z: -159, yaw: 0.98 },
  { id: 'mina', zona: 'norte', x: 88, z: -214, yaw: 1.18 },
  { id: 'torre', zona: 'norte', x: -46.5, z: -205.5, yaw: 0.2 },
  { id: 'aserradero', zona: 'norte', x: -56, z: -266, yaw: 0.59 },
  { id: 'cementerio', zona: 'norte', x: 28.5, z: -267.5, yaw: 2.16 },
];

/**
 * Elige donde se sienta el Imitador. Nunca a menos de 25 m de un jugador ni en el lugar anterior.
 * Entre los validos prefiere uno de los 3 mas cercanos al grupo, para que lo oigan. azar: funcion de 0 a 1.
 * Devuelve null si ahora no hay lugar: volver a intentar en unos segundos.
 */
export function elegirLugarImitador(jugadores: { x: number; z: number }[], anterior: string | null, azar: () => number): LugarImitador | null {
  const cerca = (l: LugarImitador): number => jugadores.reduce((m, j) => Math.min(m, Math.hypot(j.x - l.x, j.z - l.z)), Infinity);
  const validos = LUGARES_IMITADOR.filter((l) => l.id !== anterior && cerca(l) >= 25).sort((a, b) => cerca(a) - cerca(b)).slice(0, 3);
  return validos.length ? validos[Math.min(validos.length - 1, Math.floor(azar() * validos.length))] : null;
}
