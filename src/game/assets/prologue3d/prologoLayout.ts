// Umbral 84: mapa del prologo, en las coordenadas de level1Pool.ts (centro de la piscina en 0, 0, 0).
// Sin three.js: lo usan el servidor y el cliente. Probado aparte con Node.
import { PROP_INFO } from '../forest3d/forestPropInfo';
import { WorldCollision, localAMundo } from '../forest3d/worldCollision';
import type { InfoColision, Lugar } from '../forest3d/worldCollision';

export type PiezaPrologo = 'caseta_bombas' | 'tablero_corriente' | 'escalones_piscina' | 'portal_piscina' | 'cerca_jardin';
export const PIEZA_INFO: Record<PiezaPrologo, InfoColision> = {
  caseta_bombas: {
    colisiones: [
      { tipo: 'caja', x0: -2.48, x1: -2.32, z0: -2.6, z1: 2.6, y0: 0, y1: 3 },
      { tipo: 'caja', x0: -2.4, x1: 2.4, z0: -2.68, z1: -2.52, y0: 0, y1: 3 },
      { tipo: 'caja', x0: -2.4, x1: 2.4, z0: 2.52, z1: 2.68, y0: 0, y1: 3 },
      { tipo: 'caja', x0: 2.32, x1: 2.48, z0: 0.6, z1: 2.6, y0: 0, y1: 3 },
      { tipo: 'caja', x0: 2.32, x1: 2.48, z0: -2.6, z1: -0.7, y0: 0, y1: 3 },
      { tipo: 'caja', x0: 2.32, x1: 2.48, z0: -0.7, z1: 0.6, y0: 2.15, y1: 3 },
      { tipo: 'caja', x0: -2.02, x1: -0.9, z0: -2.52, z1: -1.22, y0: 0, y1: 1.6 },
      { tipo: 'caja', x0: -0.9, x1: 0.6, z0: -2.4, z1: -1.58, y0: 0, y1: 0.75 },
      { tipo: 'circulo', x: -1.62, z: 1.95, r: 0.38, y0: 0, y1: 1.1 },
      { tipo: 'caja', x0: -2.32, x1: -1.86, z0: -1.35, z1: 1.3, y0: 0, y1: 1.5 },
      { tipo: 'caja', x0: -0.32, x1: 1.42, z0: 1.86, z1: 2.5, y0: 0, y1: 1.1 },
      { tipo: 'circulo', x: 1.55, z: -2.05, r: 0.3, y0: 0, y1: 0.26 },
    ],
    pisos: [{ tipo: 'plano', x0: -2.4, x1: 2.5, z0: -2.6, z1: 2.6, y: 0.02 }],
    articulaciones: [{ nodo: 'puerta_bombas', bloqueo: { x0: 2.35, x1: 2.45, z0: -0.7, z1: 0.6, y0: 0, y1: 2.1 } }],
  },
  escalones_piscina: {
    colisiones: [],
    pisos: [{ tipo: 'rampa', x0: -1.2, x1: 1.2, z0: -0.15, z1: 4.8, eje: 'z', yEnZ0: 0, yEnZ1: -2.4 }],
    articulaciones: [],
  },
  cerca_jardin: {
    colisiones: [
      { tipo: 'caja', x0: -1.25, x1: 1.25, z0: -0.1, z1: 0.06, y0: 0, y1: 2 },
    ],
    pisos: [],
    articulaciones: [],
  },
  tablero_corriente: {
    colisiones: [],
    pisos: [],
    articulaciones: [],
  },
  portal_piscina: {
    colisiones: [],
    pisos: [],
    articulaciones: [],
  },
};

/** Piscina: x -5 a 5, z -8 a 8, fondo en -2.4. */
export const PISCINA = { x0: -5, x1: 5, z0: -8, z1: 8, fondo: -2.4 } as const;
/** La cerca rodea todo. Ningun arbol puede quedar adentro. */
export const JARDIN = { x0: -15.6, x1: 15.6, z0: -36, z1: 16.8 } as const;
export const CASA: Lugar = { x: 0, y: 0, z: -23, yaw: 0 };
export const CASETA: Lugar = { x: -10.4, y: 0, z: -2.5, yaw: 0 };
/** Reemplaza cualquier escalera de la esquina noreste. */
export const ESCALONES: Lugar = { x: 3.7, y: 0, z: -8, yaw: 0 };
export const PORTAL_FONDO: Lugar = { x: 0, y: -2.4, z: 0.45, yaw: 0 };
const enCasa = (x: number, y: number, z: number): { x: number; y: number; z: number } => localAMundo(CASA, x, y, z);
/** En la pared de la cocina, mirando al este. */
export const TABLERO: Lugar = { ...enCasa(1.15, 1.42, 1.4), yaw: Math.PI / 2 };
/** Imagen del capturado: plano de 0,50 x 0,38 m un centimetro delante de la pantalla, mirando al este. */
export const TELE = { ...enCasa(-5.295, 0.94, 0.04), yaw: Math.PI / 2, ancho: 0.5, alto: 0.38 };

export const colocados: { pieza: PiezaPrologo; id: string; lugar: Lugar }[] = [
  { pieza: 'caseta_bombas', id: 'caseta', lugar: CASETA },
  { pieza: 'tablero_corriente', id: 'tablero', lugar: TABLERO },
  { pieza: 'escalones_piscina', id: 'escalones', lugar: ESCALONES },
  { pieza: 'portal_piscina', id: 'portal', lugar: PORTAL_FONDO },
];
/** Paneles de cerca de 2,4 m. Dibujarlos con InstancedMesh. */
export const CERCA: Lugar[] = [];
for (let i = 0; i < 13; i++) {
  const x = JARDIN.x0 + 1.2 + i * 2.4;
  CERCA.push({ x, y: 0, z: JARDIN.z0, yaw: 0 }, { x, y: 0, z: JARDIN.z1, yaw: Math.PI });
}
for (let i = 0; i < 22; i++) {
  const z = JARDIN.z0 + 1.2 + i * 2.4;
  CERCA.push({ x: JARDIN.x0, y: 0, z, yaw: Math.PI / 2 }, { x: JARDIN.x1, y: 0, z, yaw: -Math.PI / 2 });
}

/** Donde quedan los rescatadores al terminar la toma 4, en orden. */
export const INICIOS: { x: number; y: number; z: number; yaw: number }[] = [
  { x: 6.2, y: 0, z: 0.75 }, { x: -6.2, y: 0, z: 1.6 }, { x: 3.1, y: 0, z: 9.2 }, { x: -2.9, y: 0, z: 9.2 },
].map((p) => ({ ...p, yaw: Math.atan2(-p.x, 0.45 - p.z) }));

/** Lugares donde puede estar la llave. pista: lo que lee el capturado. */
export const LUGARES_LLAVE: { id: string; x: number; y: number; z: number; pista: string }[] = [
  { id: 'cocina', ...enCasa(5.6, 1.06, 2.2), pista: 'Sobre el mesón de la cocina' },
  { id: 'bano', ...enCasa(5.6, 0.97, -1.6), pista: 'En el baño del primer piso' },
  { id: 'cuarto_atras', ...enCasa(3.85, 4.23, -1.5), pista: 'Arriba, en el escritorio del cuarto de atrás' },
  { id: 'cuarto_grande', ...enCasa(-5, 4.14, 3.8), pista: 'Arriba, en el cuarto grande, junto a la ventana del frente' },
  { id: 'cuarto_frente', ...enCasa(3.45, 4.23, 3.5), pista: 'Arriba, en el escritorio del cuarto de adelante' },
];

export const PUNTO_PUERTA = localAMundo(CASETA, 2.95, 0, -0.05);
export const PUNTO_TABLERO = enCasa(1.75, 0.15, 1.4);
export const PUNTO_VALVULA = { a: localAMundo(CASETA, -1.36, 0.02, -1.0), b: localAMundo(CASETA, -1.36, 0.02, 1.02) };
export const PUNTO_TELE = enCasa(-3.6, 0.15, 0);

const dentro = (x: number, z: number): boolean => x > PISCINA.x0 && x < PISCINA.x1 && z > PISCINA.z0 && z < PISCINA.z1;
export function terrenoPrologo(x: number, z: number): number { return dentro(x, z) ? PISCINA.fondo : 0; }

/** Colisiones del prologo, una por sala. El agua cierra el paso hasta llamar a vaciar(w). */
export function crearColisionesPrologo(): WorldCollision {
  const w = new WorldCollision(terrenoPrologo, (x, z) => x < JARDIN.x0 || x > JARDIN.x1 || z < JARDIN.z0 || z > JARDIN.z1);
  w.agregar('casa', PROP_INFO.casa_piscina, CASA);
  for (const c of colocados) w.agregar(c.id, PIEZA_INFO[c.pieza], c.lugar);
  CERCA.forEach((l) => w.agregar('cerca', PIEZA_INFO.cerca_jardin, l));
  const cero: Lugar = { x: 0, y: 0, z: 0, yaw: 0 };
  // el agua negra empuja hacia afuera
  w.agregar('agua', { colisiones: [{ tipo: 'caja', x0: -4.95, x1: 4.95, z0: -7.95, z1: 7.95, y0: -3, y1: 1.2 }], pisos: [], articulaciones: [] }, cero);
  w.agregar('patio', {
    colisiones: [
      { tipo: 'caja', x0: -0.45, x1: 0.45, z0: -9.75, z1: -6.95, y0: 0, y1: 1.1 },
      ...([[-8.4, -8.8], [8.4, -8.8], [-8.6, 9.4], [8.6, 9.4]] as const).map(([x, z]) => ({ tipo: 'circulo' as const, x, z, r: 0.12, y0: 0, y1: 5.2 })),
    ], pisos: [], articulaciones: [],
  }, cero);
  w.cerrarPuerta('caseta', 'puerta_bombas', true);
  return w;
}
export function vaciar(w: WorldCollision): void { w.activar('agua', false); }

async function abrir(texto: string): Promise<ArrayBuffer> {
  const binario = atob(texto);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
/** GLB con un nodo raiz por pieza. Listo para GLTFLoader.parseAsync. */
export async function getPrologoBuffer(): Promise<ArrayBuffer> { return abrir((await import('./prologoDatos')).DATA); }
