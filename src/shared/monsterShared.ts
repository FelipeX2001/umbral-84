// Umbral 84: lo que servidor y cliente comparten sobre los monstruos. Sin three.js ni DOM.
import type { Maullido } from './maullidos';
import type { MonsterModel } from '../game/assets/monsters3d/monsterData';
import type { CatModelId } from '../game/characters';

/** Estado de un monstruo que viaja en world_snapshot. */
export interface MonsterSnapshot {
  id: string;
  m: MonsterModel;
  x: number; y: number; z: number;
  yaw: number;
  /** nombre del clip */
  c: string;
  /** cambia cada vez que un clip sin ciclo debe empezar de nuevo */
  n: number;
  /** velocidad real, m/s */
  v: number;
  /** 0 tranquilo, 1 sospecha, 2 caza, 3 aturdido */
  a: 0 | 1 | 2 | 3;
}

export type MonsterEvent =
  /** el monstruo noto algo: grunido o rugido */
  | { tipo: 'alerta'; id: string; m: MonsterModel; x: number; y: number; z: number }
  | { tipo: 'aullido'; id: string; x: number; y: number; z: number }
  /** maullido falso. El cliente lo reproduce igual que uno real, sin decir que es falso */
  | { tipo: 'maullido'; catId: CatModelId; tono: Maullido; x: number; y: number; z: number }
  | { tipo: 'revelado'; id: string; x: number; y: number; z: number }
  | { tipo: 'aturdido'; id: string; m: MonsterModel; x: number; y: number; z: number }
  | { tipo: 'golpe'; jugadorId: string; m: MonsterModel | 'guardian'; dano: number; vida: number; x: number; y: number; z: number }
  /** el Ahogado apaga la linterna de ese jugador durante unos segundos */
  | { tipo: 'apagar_linterna'; jugadorId: string; segundos: number }
  /** sin vida: vuelve al inicio del nivel */
  | { tipo: 'derribado'; jugadorId: string; m: MonsterModel | 'guardian' }
  /** el demonio saca a alguien de su escondite */
  | { tipo: 'descubierto'; jugadorId: string }
  /** ronda a alguien que esta ocupado: quedan unos segundos para distraerlo */
  | { tipo: 'acecha'; id: string; jugadorId: string; m: MonsterModel; segundos: number; x: number; y: number; z: number }
  /** un arma lo espanto */
  | { tipo: 'huye'; id: string; m: MonsterModel; quien: string; x: number; y: number; z: number }
  /** vencido: se deshace. Solo los de los portales, y todos cuando cae el Guardian */
  | { tipo: 'vencido'; id: string; m: MonsterModel; x: number; y: number; z: number }
  | { tipo: 'golpea_puerta'; key: string; x: number; y: number; z: number }
  | { tipo: 'rompe_puerta'; key: string };

export const VIDA_MAXIMA = 100;
/** Lo que un jugador recibe de un monstruo a mas de esta distancia no se envia. */
export const DISTANCIA_ENVIO = 75;
