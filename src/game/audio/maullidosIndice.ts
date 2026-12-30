import type { CatModelId } from '../characters';

export type SonidoGato = 'maullido' | 'grito' | 'dolor';
/** [inicio, duracion] en segundos dentro de maullidosDatos */
type Tramo = readonly [number, number];
const DURA: Record<SonidoGato, Tramo> = { maullido: [0, 1.176], grito: [2.373, 0.923], dolor: [3.356, 0.393] };
const EMPIEZA: Record<CatModelId, number> = { gato_gris: 0.1, gato_atigrado: 3.909, gato_naranja: 7.718, gato_crema: 11.527, gato_blanco: 15.337 };
export const tramoDe = (gato: CatModelId, s: SonidoGato): Tramo => [EMPIEZA[gato] + DURA[s][0], DURA[s][1]];
