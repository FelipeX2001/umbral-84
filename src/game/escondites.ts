// No Maúlles: donde esconderse en Valdeluna y en el laboratorio. Sin three.js: lo usan el servidor y el cliente.
// Los puntos ya vienen en cada modelo (escondite_N de pie, agachado_N y acostado_N debajo de algo).
import { localAMundo, type WorldCollision } from './assets/forest3d/worldCollision';
import { OBJETOS_LAB, infoLab } from './assets/lab3d/labLayout';
import { OBJETOS_PUEBLO, infoDe } from './assets/town3d/townLayout';

export type ClaseEscondite = 'escondite' | 'agachado' | 'acostado';
export interface Escondite {
  /** prefijo de la zona: el servidor y el bosque usan el mismo mapa de escondites */
  id: string;
  zona: 'pueblo' | 'laboratorio';
  objeto: string;
  clase: ClaseEscondite;
  /** casilleros y roperos: se mira por las rendijas */
  cerrado: boolean;
  x: number; y: number; z: number; yaw: number;
}

const POSTURA_DE = { escondite: 'de_pie', agachado: 'agachado', acostado: 'acostado' } as const;
export const posturaDe = (c: ClaseEscondite): (typeof POSTURA_DE)[ClaseEscondite] => POSTURA_DE[c];
export const textoEscondite = (c: ClaseEscondite): string => (c === 'escondite' ? 'Esconderse' : c === 'acostado' ? 'Meterse debajo' : 'Esconderse debajo');

const claseDe = (n: string): ClaseEscondite | null => (n.startsWith('escondite_') ? 'escondite' : n.startsWith('agachado_') ? 'agachado' : n.startsWith('acostado_') ? 'acostado' : null);

export const ESCONDITES: Escondite[] = [];
for (const o of OBJETOS_PUEBLO) {
  if (o.prop === 'fuente_leones') continue; // el agua no tapa a nadie
  for (const [n, q] of Object.entries(infoDe(o.prop).puntos)) {
    const clase = claseDe(n);
    if (clase) ESCONDITES.push({ id: `pueblo-${o.id}:${n}`, zona: 'pueblo', objeto: o.id, clase, cerrado: clase === 'escondite' && (o.prop === 'motel' ? Number(n.slice(10)) % 2 === 1 : o.prop === 'alcaldia' && /_[34]$/.test(n)), ...localAMundo(o, q[0], q[1], q[2]), yaw: o.yaw });
  }
}
for (const o of OBJETOS_LAB) {
  const info = infoLab(o.prop);
  for (const clase of ['escondite', 'agachado', 'acostado'] as const) {
    const q = info[clase];
    if (q && !(clase === 'agachado' && info.acostado)) ESCONDITES.push({ id: `lab-${o.id}:${clase}`, zona: 'laboratorio', objeto: o.id, clase, cerrado: o.prop === 'casillero', ...localAMundo(o, q[0], q[1], q[2]), yaw: o.yaw });
  }
}

/** Hacia donde queda mirando: la direccion mas despejada. */
export function salidaDe(e: Escondite, w: WorldCollision): number {
  let mejor = -1, yaw = e.yaw;
  for (let k = 0; k < 12; k++) {
    const a = e.yaw + (k / 12) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
    let p = 0;
    for (const [d, puntos] of [[0.8, 1], [1.15, 3], [1.8, 2]] as const) {
      const x = e.x + s * d, z = e.z + c * d, y = w.pisoEn(x, z, e.y + 0.25);
      if (Math.abs(y - e.y) > 0.65) break;
      if (w.cabe(x, z, y, 0.36, 1.4)) p += puntos;
      else if (w.cabe(x, z, y, 0.36, 0.8)) p += puntos / 2;
    }
    if (w.rayo(e.x, e.y + 0.5, e.z, s, 0, c, 1.5) < 0.7) p -= 1;
    if (p > mejor) { mejor = p; yaw = a; }
  }
  return yaw;
}
