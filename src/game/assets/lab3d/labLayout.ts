// Umbral 84: mapa del laboratorio Meridiano, con colisiones. Sin three.js: lo usan el servidor y el navegador. Probado aparte con Node.
// 1 unidad = 1 m, Y arriba, el norte es -Z. Los rescatadores llegan por el sur; el capturado esta en la sala de control del piso 3.
import { WorldCollision, type InfoColision, type Lugar } from '../forest3d/worldCollision';
import type { ArmaSuelta } from '../../../shared/armas';
import { ALTURAS, ARBOLES_DATOS, CAJAS, INFO, OBJ, PISOS, PLANTAS_DATOS, PROPS_LAB, PUERTAS_DATOS, SALAS_DATOS, SALAS_ID } from './labMapa';

export type PiezaLab = (typeof PROPS_LAB)[number];
export type SalaLab = (typeof SALAS_ID)[number];
export type ClasePuerta = 'simple' | 'doble' | 'vidrio' | 'blindada' | 'porton' | 'ducto';
export interface ObjetoLab { id: string; prop: PiezaLab; x: number; y: number; z: number; yaw: number; sala: SalaLab; /** luz que recibe: lamparas, emergencia roja, portal */ luz: [number, number, number] }
export interface PuertaLab { id: string; clase: ClasePuerta; piso: number; x: number; y: number; z: number; eje: 'x' | 'z'; u0: number; u1: number; alto: number }
export interface Punto3 { x: number; y: number; z: number }

/** altura del piso: sotano, 1, 2 y 3 */
export const NIVELES = [-6, 0, 4.4, 8.8] as const;
export const pisoDe = (y: number): number => (y < -2 ? 0 : y < 3.4 ? 1 : y < 7.8 ? 2 : 3);
export const SALAS = SALAS_DATOS.map((s, i) => ({ id: SALAS_ID[i], piso: s.p, x0: s.b[0], x1: s.b[1], z0: s.b[2], z1: s.b[3], titulo: s.t }));
export function salaEn(x: number, y: number, z: number): SalaLab {
  const p = pisoDe(y);
  for (const s of SALAS) if (s.id !== 'exterior' && s.piso === p && x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return s.id;
  return 'exterior';
}
const veces = new Map<string, number>();
export const OBJETOS_LAB: ObjetoLab[] = OBJ.map((o) => {
  const prop = PROPS_LAB[o[0] as number], n = (veces.get(prop) ?? 0) + 1;
  veces.set(prop, n);
  return { id: (o[9] as string | undefined) ?? `${prop}_${n}`, prop, x: o[1] as number, y: o[2] as number, z: o[3] as number, yaw: o[4] as number, sala: SALAS_ID[o[5] as number], luz: [o[6] as number, o[7] as number, o[8] as number] };
});
export const PUERTAS: PuertaLab[] = PUERTAS_DATOS.map((d) => ({ id: d[0] as string, clase: d[1] as ClasePuerta, piso: d[2] as number, x: d[3] as number, y: d[4] as number, z: d[5] as number, eje: d[6] as 'x' | 'z', u0: d[7] as number, u1: d[8] as number, alto: d[9] as number }));
export const ARBOLES_LAB = ARBOLES_DATOS.map((a) => ({ prop: a[0] as string, x: a[1] as number, y: a[2] as number, z: a[3] as number, yaw: a[4] as number, s: a[5] as number }));
export const PLANTAS_LAB = PLANTAS_DATOS.map((a) => ({ prop: a[0] as string, x: a[1] as number, y: a[2] as number, z: a[3] as number, yaw: a[4] as number, s: a[5] as number }));
export const infoLab = (p: PiezaLab): { titulo: string; escondite: number[] | null; agachado: number[] | null; acostado: number[] | null } => INFO[p];

const buscar = (id: string): ObjetoLab => { const o = OBJETOS_LAB.find((q) => q.id === id); if (!o) throw new Error(`Falta ${id}`); return o; };
/** punto a "d" metros por el frente de un objeto (su +Z), corrido "l" hacia su derecha */
const frente = (id: string, d: number, l = 0): Punto3 => { const o = buscar(id), c = Math.cos(o.yaw), s = Math.sin(o.yaw); return { x: o.x + s * d + c * l, y: o.y, z: o.z + c * d - s * l }; };

// ---------- puntos del juego ----------
export const LLEGADA_LAB = { x: 0, y: 0, z: 118, yaw: Math.PI } as const;
/** un puesto por rescatador */
export const INICIOS_LAB = [[0, 118], [-1.6, 117], [1.6, 117], [-1.6, 120], [1.6, 120]].map(([x, z]) => ({ x, z, yaw: Math.PI }));
/** adentro, cuando la entrada ya esta abierta: aqui reaparecen los que caen */
export const REAPARECE_LAB = { x: 0, y: 0, z: 17.5, yaw: Math.PI } as const;
/** el capturado empieza aqui */
export const CONTROL = { x: 0, y: 8.8, z: 8.1, yaw: Math.PI } as const;
export const SUBESTACION = frente('tablero_10', 0.9);
/** El tablero que se usa. palancas: donde esta cada una a lo ancho (las cinco cuchillas y la palanca de la entrada). */
export const TABLERO_LAB = { ...(({ x, y, z, yaw }) => ({ x, y, z, yaw }))(buscar('tablero_10')), palancas: [-0.76, -0.38, 0, 0.38, 0.76, 1.3] };
export const LECTORES: (Punto3 & { id: string })[] = [{ id: 'lector_o', x: -13, y: 0, z: 6.65 }, { id: 'lector_e', x: 13, y: 0, z: 6.65 }];
export const LUGARES_CARNE: (Punto3 & { id: string })[] = [
  { id: 'archivo_1', ...frente('archivador_7', 0.8) }, { id: 'archivo_2', ...frente('archivador_10', 0.8) }, { id: 'archivo_escritorio', x: -28.4, y: 0, z: 17.9 },
  { id: 'seguridad_consola', x: 20.6, y: 0, z: 16.1 }, { id: 'seguridad_casillero', x: 20.5, y: 0, z: 9.3 }, { id: 'seguridad_puerta', x: 15.2, y: 0, z: 10.2 },
];
export const TURBINAS: Punto3[] = ['generador_1', 'generador_2', 'generador_3'].map((id) => frente(id, 3.75));
export const LUGARES_FRASCO: (Punto3 & { id: string; sala: string })[] = [
  { id: 'muestras_1', sala: 'Muestras', x: -34.3, y: 4.4, z: 3 }, { id: 'muestras_2', sala: 'Muestras', ...frente('nevera_6', 0.95) },
  { id: 'biologia_1', sala: 'Biología', x: -32.2, y: 4.4, z: -7.9 }, { id: 'biologia_2', sala: 'Biología', x: -32.2, y: 4.4, z: -10.8 },
  { id: 'vivero_1', sala: 'Vivero', x: -10.5, y: 4.4, z: 14 }, { id: 'vivero_2', sala: 'Vivero', x: 10.5, y: 4.4, z: 14 },
];
export const CAMPANA = frente('campana_1', 1);
/** en orden de nota: 0 grave, 1 media, 2 aguda, 3 muy aguda */
export const BOCINAS: Punto3[] = [1, 2, 3, 4].map((n) => frente(`bocina_${n}`, 1));
export const PALANCAS: Punto3[] = [1, 2, 3].map((n) => frente(`palanca_${n}`, 0.75));
export const TELEFONOS: (Punto3 & { id: string })[] = [1, 2, 3].map((n) => { const o = buscar(`telefono_${n}`); return { id: o.id, x: o.x + 0.9, y: NIVELES[n - 1], z: o.z }; });
const titulo = (s: string): string => SALAS.find((q) => q.id === s)?.titulo ?? '';
/** piso y titulo son los que ve el capturado. Las dos del patio son postes afuera del edificio. */
export const CAMARAS_LAB: { id: string; x: number; y: number; z: number; yaw: number; sala: SalaLab; piso: number; titulo: string }[] = [
  ...OBJETOS_LAB.filter((o) => o.prop === 'camara').map((o) => ({ id: o.id, x: o.x, y: o.y, z: o.z, yaw: o.yaw, sala: o.sala, piso: SALAS.find((s) => s.id === o.sala)?.piso ?? 1, titulo: titulo(o.sala) })),
  { id: 'camara_patio_oeste', x: -53, y: 4.6, z: 9.5, yaw: Math.atan2(-64 + 53, -2 - 9.5), sala: 'exterior', piso: 1, titulo: 'Subestación' },
  { id: 'camara_patio_este', x: 52, y: 4.6, z: 40, yaw: Math.atan2(46 - 52, 16 - 40), sala: 'exterior', piso: 1, titulo: 'Patio este' },
];
/** Un parlante de sirena por cada cuarto con camara, y tres afuera. */
export const PARLANTES: (Punto3 & { id: string; piso: number; titulo: string; radio: number })[] = [
  ...CAMARAS_LAB.filter((c) => c.sala !== 'exterior').map((c) => { const s = SALAS.find((q) => q.id === c.sala)!, d = c.sala === 'p1_muelle' || c.sala === 's_calderas' ? 5.5 : c.sala === 's_bombas' ? 4.5 : 4; return { id: `parlante_${c.sala}`, x: c.x + Math.sin(c.yaw) * d, y: NIVELES[s.piso], z: c.z + Math.cos(c.yaw) * d, piso: s.piso, titulo: s.titulo, radio: 32 }; }),
  { id: 'parlante_norte', x: -56, y: 0, z: 42, piso: 1, titulo: 'Patio oeste', radio: 70 },
  { id: 'parlante_sur', x: -48, y: 0, z: -34, piso: 1, titulo: 'Detrás de la torre', radio: 60 },
  { id: 'parlante_este', x: 46, y: 0, z: 30, piso: 1, titulo: 'Patio este', radio: 70 },
];
/** Fase 2 del Guardian */
export const PORTALES_POZO: Punto3[] = [{ x: -7.4, y: -6, z: -8.6 }, { x: 7.4, y: -6, z: -8.6 }, { x: 7.2, y: -6, z: 1.6 }];
/** Donde se reaparece durante la pelea, sin salir del Pozo */
export const REAPARECE_POZO = [[-7.2, 2], [-5.6, 2.4], [-7.4, 0.2], [-4, 2.4], [-7.4, -1.6]].map(([x, z]) => ({ x, y: -6, z, yaw: Math.atan2(-x, -6 - z) }));
export const ARMAS_LAB: ArmaSuelta[] = [
  { id: 'agua_1', tipo: 'agua', x: 2.6, y: 0, z: 108 },
  { id: 'agua_2', tipo: 'agua', x: -7, y: 0, z: 15 }, { id: 'agua_3', tipo: 'agua', x: 5, y: 0, z: -23 },
];
export const ARMAS_POZO: ArmaSuelta[] = [
  { id: 'agua_pozo', tipo: 'agua', x: -7.6, y: -6, z: -3.4 }, { id: 'agua_pozo_3', tipo: 'agua', x: 7.6, y: -6, z: -3.4 }, { id: 'agua_pozo_2', tipo: 'agua', x: 0, y: -6, z: 3 },
];
/** Aqui se llena la pistola de agua. */
export const LAVAMANOS: Punto3[] = OBJETOS_LAB.filter((o) => o.prop === 'lavamanos').map(({ x, y, z, yaw }) => ({ x: x + Math.sin(yaw) * 0.6, y, z: z + Math.cos(yaw) * 0.6 }));
export const RAICES = OBJETOS_LAB.filter((o) => o.prop === 'raices_piso').map((o) => ({ x: o.x, y: o.y, z: o.z }));
/** el montacargas se llama desde esta puerta en cada piso y deja al jugador en la misma puerta del piso elegido */
export const MONTACARGAS: Punto3[] = NIVELES.map((y) => ({ x: 12.9, y, z: -14 }));
/** plano del portal: se cruza caminando por el aro */
export const ANILLO = { x: 0, y: -6, z: -6.4, ancho: 2.6, fondo: 1.1 } as const;
export const POZO = { x0: -10, x1: 10, z0: -12, z1: 4 } as const;
export const enPozo = (p: Punto3): boolean => p.y < -4 && p.x > POZO.x0 && p.x < POZO.x1 && p.z > POZO.z0 && p.z < POZO.z1;
export const NIDO: Punto3 = { x: 0, y: -6, z: -22 };

// ---------- monstruos ----------
/** Mismo formato de MundoMonstruos.enemigos */
export const ENEMIGOS_LAB: { id: string; tipo: 'stalker' | 'runner' | 'phantom'; y: number; nivel: 0 | 1 | 2; ruta: [number, number][] }[] = [
  { id: 'lobo_patio_1', tipo: 'runner', y: 0, nivel: 0, ruta: [[-52, 30], [-52, -14], [-60, 20]] },
  { id: 'lobo_patio_2', tipo: 'runner', y: 0, nivel: 1, ruta: [[46, 34], [48, 6], [44, 22]] },
  { id: 'lobo_muelle', tipo: 'runner', y: 0, nivel: 0, ruta: [[-27, -20], [-20, -22], [-29, -18]] },
  { id: 'lobo_almacen', tipo: 'runner', y: 0, nivel: 0, ruta: [[22, -5], [27.4, -6], [22, -11]] },
  { id: 'lobo_piso2_1', tipo: 'runner', y: 4.4, nivel: 0, ruta: [[-12, 2], [-8, -14], [8, -14], [12, 2]] },
  { id: 'lobo_piso2_2', tipo: 'runner', y: 4.4, nivel: 1, ruta: [[12, 0], [8, -14], [-8, -14]] },
  { id: 'demonio_calderas', tipo: 'stalker', y: -6, nivel: 2, ruta: [[-18, -25], [-26, -18.5], [-18, -20]] },
  { id: 'fantasma_acustica', tipo: 'phantom', y: 4.4, nivel: 0, ruta: [[26, 11], [36, 14], [26, 18]] },
  { id: 'fantasma_dormitorios', tipo: 'phantom', y: 4.4, nivel: 1, ruta: [[-30, -22], [-18, -20], [-24, -22]] },
];
export const LUGARES_IMITADOR_LAB: { id: string; x: number; z: number; yaw: number }[] = [
  { id: 'camino', x: 6, z: 88, yaw: 0 }, { id: 'estacionamiento', x: -30, z: 40, yaw: 0.6 }, { id: 'patio_este', x: 44, z: 14, yaw: -1.2 },
];
/** Llegada y recepcion: ahi no persiguen a nadie. */
export const zonaSeguraLab = (x: number, z: number, y: number): boolean => z > 100 || (y > -1 && y < 3 && x > -13.6 && x < 13.6 && z > 8.4 && z < 20.5);
export const LIMITES_LAB = { x0: -112, x1: 77, z0: -62, z1: 202 } as const;

// ---------- colisiones ----------
const adentro = (x: number, z: number): boolean => x > -37.8 && x < 37.8 && z > -27.8 && z < 19.8;
export function terrenoLab(x: number, z: number): number {
  if (adentro(x, z)) return -50;
  const a = ALTURAS, i = Math.min(a.nx - 1, Math.max(0, Math.round((x - a.x0) / a.p))), j = Math.min(a.nz - 1, Math.max(0, Math.round((z - a.z0) / a.p)));
  return a.h[j * a.nx + i];
}
export const fueraDelLab = (x: number, z: number): boolean => adentro(x, z) || z > 200 || z < -60 || (z > 68.5 ? Math.abs(x) > 32 : x < -110 || x > 75);
const ORIGEN: Lugar = { x: 0, y: 0, z: 0, yaw: 0 };
const caja = (c: number[]): InfoColision['colisiones'][number] => ({ tipo: 'caja', x0: c[0], x1: c[1], z0: c[2], z1: c[3], y0: c[4], y1: c[5] });

/** Colisiones del nivel, unas por sala. Todas las puertas empiezan ABIERTAS: la mision cierra las suyas con cerrarPuertaLab. */
export function crearColisionesLab(): WorldCollision {
  const w = new WorldCollision(terrenoLab, fueraDelLab);
  w.agregar('edificio', { colisiones: CAJAS.map(caja), pisos: PISOS as InfoColision['pisos'], articulaciones: [] }, ORIGEN);
  for (const o of OBJETOS_LAB) if (INFO[o.prop].col.length) w.agregar(o.id, { colisiones: INFO[o.prop].col.map(caja), pisos: [], articulaciones: [] }, o);
  for (const a of ARBOLES_LAB) w.agregar('arboles', { colisiones: [{ tipo: 'circulo', x: 0, z: 0, r: 0.32 * a.s, y0: -1, y1: 6 }], pisos: [], articulaciones: [] }, { x: a.x, y: a.y, z: a.z, yaw: 0 });
  for (const p of PUERTAS) {
    const c = p.eje === 'x' ? [p.x - 0.13, p.x + 0.13, p.u0, p.u1] : [p.u0, p.u1, p.z - 0.13, p.z + 0.13];
    w.agregar(`paso:${p.id}`, { colisiones: [{ tipo: 'caja', x0: c[0], x1: c[1], z0: c[2], z1: c[3], y0: p.y, y1: p.y + p.alto }], pisos: [], articulaciones: [] }, ORIGEN);
    w.activar(`paso:${p.id}`, false);
  }
  return w;
}
export const cerrarPuertaLab = (w: WorldCollision, id: string, cerrada: boolean): void => w.activar(`paso:${id}`, cerrada);
