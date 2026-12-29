// No Maúlles: la pistola de agua, la única arma. Espanta a cualquiera. Sin three.js: lo usan el servidor y el navegador.
import type { MonsterModel } from '../game/assets/monsters3d/monsterData';

export type ArmaId = 'agua';
export interface InfoArma {
  nombre: string;
  alcance: number;
  /** coseno del angulo en que acierta */
  cos: number;
  /** carga que gasta por segundo de uso, de 100 */
  gasto: number;
  /** carga que recupera sola por segundo sin usarla, y hasta donde */
  vuelve: number;
  tope: number;
  consejo: string;
}
export const ARMAS: Record<ArmaId, InfoArma> = {
  agua: { nombre: 'pistola de agua', alcance: 10, cos: Math.cos((13 * Math.PI) / 180), gasto: 14, vuelve: 3, tope: 40, consejo: 'Al que mojes, sale corriendo. Se llena en lavamanos e hidrantes.' },
};
export const esArma = (v: unknown): v is ArmaId => v === 'agua';

export interface ArmaSuelta { id: string; tipo: ArmaId; x: number; y: number; z: number }
export interface ArmasEstado {
  sueltas: ArmaSuelta[];
  /** la que lleva quien recibe el mensaje */
  mia: { tipo: ArmaId; carga: number } | null;
}
export type AccionArma = { accion: 'tomar'; id: string } | { accion: 'recargar' };
/** de que tan lejos se recoge o se llena, en metros. El navegador ofrece un poco menos. */
export const ALCANCE_ARMA = 2.2;

/** Que tono de sirena le gusta a cada monstruo, de 0 grave a 1 agudo. Cada partida los corre un poco. */
export const GUSTO_BASE: Record<MonsterModel, number> = { fantasma: 0.17, demonio: 0.38, imitador: 0.6, lobo: 0.83 };
export const TOLERANCIA_SIRENA = 0.065;
export type GustosSirena = Record<MonsterModel, number>;
