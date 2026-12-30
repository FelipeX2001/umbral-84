import type { CatModelId } from '../characters';
import type { Maullido } from '../../shared/maullidos';

export type SonidoGato = Maullido | 'dolor';
/** [inicio, duracion] en segundos dentro de maullidosDatos */
type Tramo = readonly [number, number];
const DURA: Record<SonidoGato, Tramo> = { ven: [0, 1.176], si: [1.236, 0.517], no: [1.813, 0.5], peligro: [2.373, 0.923], dolor: [3.356, 0.393] };
const EMPIEZA: Record<CatModelId, number> = { gato_gris: 0.1, gato_atigrado: 3.909, gato_naranja: 7.718, gato_crema: 11.527, gato_blanco: 15.337 };
export const tramoDe = (gato: CatModelId, s: SonidoGato): Tramo => [EMPIEZA[gato] + DURA[s][0], DURA[s][1]];
