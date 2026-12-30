/** Un bucle de musica por mapa. "dura" es la vuelta exacta, en segundos. */
export type Tema = 'casa' | 'bosque' | 'pueblo' | 'lab' | 'jefe' | 'sala';
export const TEMAS: Record<Tema, { dura: number; traer: () => Promise<{ DATOS: string }> }> = {
  casa: { dura: 24.0094, traer: () => import('./musica/casa') },
  bosque: { dura: 22, traer: () => import('./musica/bosque') },
  pueblo: { dura: 21, traer: () => import('./musica/pueblo') },
  lab: { dura: 22, traer: () => import('./musica/lab') },
  jefe: { dura: 17.4556, traer: () => import('./musica/jefe') },
  sala: { dura: 22, traer: () => import('./musica/sala') },
};
export const VOLUMEN_TEMA: Record<Tema, number> = { casa: 0.3, bosque: 0.34, pueblo: 0.32, lab: 0.32, jefe: 0.42, sala: 0.24 };

/** [inicio, duracion] en segundos dentro de monstruosDatos */
export const VOCES_MONSTRUO = {
  loboGrune: [0.12, 1.695], loboAulla: [1.935, 2.554], fantasmaGime: [4.609, 2.4], fantasmaGrita: [7.129, 0.882],
  demonioRespira: [8.132, 2.415], demonioRuge: [10.666, 1.811], herido: [12.598, 0.859], imitador: [13.577, 1.045],
  loboGolpe: [15, 0.95], loboHuye: [16.1, 0.95],
} as const satisfies Record<string, readonly [number, number]>;
export type VozMonstruo = keyof typeof VOCES_MONSTRUO;
