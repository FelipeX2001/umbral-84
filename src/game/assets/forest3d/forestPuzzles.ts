// Puzzles del bosque de Umbral 84. Datos y funciones puras, sin three.js: el servidor las usa
// para decidir y los clientes para dibujar. Con la misma semilla, todos ven la misma partida.
import { PROP_INFO } from './forestPropInfo';
import { OBJETOS, puntoDe, terreno } from './forestLayout';
import type { WorldCollision } from './worldCollision';

/** Mismos identificadores que DifficultyId en src/shared/protocol.ts. */
export type Dificultad = 'normal' | 'hard' | 'nightmare';
export const CORAZONES_NECESARIOS: Record<Dificultad, number> = { normal: 3, hard: 2, nightmare: 1 };

export type Pieza = 'plato' | 'varilla' | 'bobina';
export type Signo = 'pez' | 'luna' | 'hoja';
export type Reloj = 'reloj_claro' | 'reloj_guardabosques' | 'reloj_cabana';
export interface Hora { hora: number; minuto: 0 | 30 }

export interface Partida {
  semilla: number;
  /** Puzzle 1: donde aparece cada pieza de la antena */
  piezas: Record<Pieza, { x: number; y: number; z: number; lugar: string }>;
  /** Puzzle 2: simbolo de cada valvula y el orden correcto. El orden solo lo ve el capturado. */
  signos: Record<'valvula_1' | 'valvula_2' | 'valvula_3', Signo>;
  ordenValvulas: Signo[];
  /** Puzzle 3: hora correcta (solo la ve el capturado) y hora en que esta detenido cada reloj */
  horaCorrecta: Record<Reloj, Hora>;
  horaDetenida: Record<Reloj, Hora>;
  /** Puzzle 4: giro inicial de cada cristal, en pasos de 45 grados (0..7) */
  girosIniciales: [number, number, number];
}

const LUGARES_PIEZAS: { objeto: string; punto: string; texto: string }[] = [
  { objeto: 'guardabosques', punto: 'botin_2', texto: 'el puesto de guardabosques' },
  { objeto: 'radio', punto: 'usar_1', texto: 'el puesto de radio' },
  { objeto: 'cabana', punto: 'botin_2', texto: 'la cabaña' },
  { objeto: 'carpa_2', punto: 'agachado_1', texto: 'el campamento' },
  { objeto: 'gigante', punto: 'escondite_1', texto: 'el árbol gigante' },
  { objeto: 'aserradero', punto: 'secreto_1', texto: 'el aserradero' },
  { objeto: 'pozo', punto: 'usar_1', texto: 'el pozo' },
  { objeto: 'cueva', punto: 'agachado_2', texto: 'la cueva' },
  { objeto: 'torre', punto: 'vigia', texto: 'la torre de vigilancia' },
];

function azar(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Giros que resuelven el puzzle 4. No mostrar a los jugadores. */
export const SOLUCION_CRISTALES: [number, number, number] = [2, 4, 6];

export function crearPartida(semilla: number): Partida {
  const R = azar(semilla);
  const barajar = <T>(l: readonly T[]): T[] => {
    const a = [...l];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const lugares = barajar(LUGARES_PIEZAS), signos = barajar<Signo>(['pez', 'luna', 'hoja']);
  const pieza = (i: number): Partida['piezas'][Pieza] => ({ ...puntoDe(lugares[i].objeto, lugares[i].punto), lugar: lugares[i].texto });
  const hora = (): Hora => ({ hora: 1 + Math.floor(R() * 12), minuto: R() < 0.5 ? 0 : 30 });
  const par = (): [Hora, Hora] => {
    const a = hora();
    let b = hora();
    while (b.hora === a.hora && b.minuto === a.minuto) b = hora();
    return [a, b];
  };
  const h = [par(), par(), par()];
  const giros = SOLUCION_CRISTALES.map((s) => (s + 1 + Math.floor(R() * 7)) % 8) as [number, number, number];
  return {
    semilla,
    piezas: { plato: pieza(0), varilla: pieza(1), bobina: pieza(2) },
    signos: { valvula_1: signos[0], valvula_2: signos[1], valvula_3: signos[2] },
    ordenValvulas: barajar<Signo>(['pez', 'luna', 'hoja']),
    horaCorrecta: { reloj_claro: h[0][0], reloj_guardabosques: h[1][0], reloj_cabana: h[2][0] },
    horaDetenida: { reloj_claro: h[0][1], reloj_guardabosques: h[1][1], reloj_cabana: h[2][1] },
    girosIniciales: giros,
  };
}

/** Estado del puzzle 2 despues de girar una valvula. Si se equivocan, las tres vuelven a empezar. */
export function girarValvula(p: Partida, giradas: Signo[], signo: Signo): { giradas: Signo[]; error: boolean; abierto: boolean } {
  if (giradas.includes(signo)) return { giradas, error: false, abierto: giradas.length === 3 };
  if (p.ordenValvulas[giradas.length] !== signo) return { giradas: [], error: true, abierto: false };
  const g = [...giradas, signo];
  return { giradas: g, error: false, abierto: g.length === 3 };
}

/** Cada uso adelanta el reloj media hora. */
export function adelantar(h: Hora): Hora {
  return h.minuto === 0 ? { hora: h.hora, minuto: 30 } : { hora: (h.hora % 12) + 1, minuto: 0 };
}
export const mismaHora = (a: Hora, b: Hora): boolean => a.hora === b.hora && a.minuto === b.minuto;
/** rotation.z de las agujas, en radianes. En reposo (0) marcan las 12:00. */
export const agujas = (h: Hora): { horario: number; minutero: number } => ({
  horario: -((h.hora % 12) + h.minuto / 60) * (Math.PI / 6),
  minutero: -(h.minuto / 60) * Math.PI * 2,
});

export interface TramoLuz { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }
const IDS_CRISTALES = ['cristal_1', 'cristal_2', 'cristal_3'] as const;
/** rotation.y del nodo "cristal" para un giro de 0 a 7. */
export const giroCristal = (paso: number): number => (paso * Math.PI) / 4;

/**
 * Sigue el rayo desde la lampara de la mina. Devuelve los tramos para dibujarlos y si llego al
 * receptor. Un gato o un enemigo no lo tapan.
 */
export function trazarLuz(w: WorldCollision, giros: readonly number[]): { tramos: TramoLuz[]; resuelto: boolean } {
  const lampara = OBJETOS.find((o) => o.id === 'lampara_mina'), receptor = OBJETOS.find((o) => o.id === 'receptor');
  if (!lampara || !receptor) return { tramos: [], resuelto: false };
  const cristales = IDS_CRISTALES.map((id) => OBJETOS.find((o) => o.id === id) as (typeof OBJETOS)[number]);
  const alto = 1.04, tramos: TramoLuz[] = [], usados = new Set<number>();
  let x = lampara.x, z = lampara.z, dir = lampara.yaw;
  const y = lampara.y + alto;
  for (let salto = 0; salto < 5; salto++) {
    const dx = Math.sin(dir), dz = Math.cos(dir);
    let mejor = -1, dist = 40;
    const mirar = (i: number, ox: number, oz: number): void => {
      const t = (ox - x) * dx + (oz - z) * dz;
      if (t > 0.6 && t < dist && Math.abs((ox - x) * dz - (oz - z) * dx) < 0.35) { dist = t; mejor = i; }
    };
    cristales.forEach((c, i) => { if (!usados.has(i)) mirar(i, c.x, c.z); });
    mirar(9, receptor.x, receptor.z);
    const pared = 0.65 + w.rayo(x + dx * 0.65, y, z + dz * 0.65, dx, 0, dz, dist);
    if (mejor < 0 || pared < dist - 0.75) {
      const d = Math.min(pared, dist);
      tramos.push({ x0: x, y0: y, z0: z, x1: x + dx * d, y1: y, z1: z + dz * d });
      return { tramos, resuelto: false };
    }
    tramos.push({ x0: x, y0: y, z0: z, x1: x + dx * dist, y1: y, z1: z + dz * dist });
    if (mejor === 9) return { tramos, resuelto: true };
    usados.add(mejor);
    x = cristales[mejor].x; z = cristales[mejor].z;
    dir = cristales[mejor].yaw + giroCristal(giros[mejor]);
  }
  return { tramos, resuelto: false };
}

/** Lo que el capturado puede usar en el bosque, con el gasto de su energia (0 a 100) y el ruido que hace en el laboratorio. */
export const HERRAMIENTAS: { prefijo: string; accion: string; energia: number; recargaSegundos: number; ruido: number; alcance: number }[] = [
  { prefijo: 'camara_', accion: 'Ver por la cámara', energia: 0, recargaSegundos: 0, ruido: 0, alcance: 0 },
  { prefijo: 'farol_', accion: 'Encender farol', energia: 5, recargaSegundos: 2, ruido: 1, alcance: 0 },
  { prefijo: 'telefono_', accion: 'Hacer sonar el teléfono', energia: 15, recargaSegundos: 20, ruido: 2, alcance: 26 },
  { prefijo: 'alarma_', accion: 'Hacer sonar la alarma', energia: 30, recargaSegundos: 45, ruido: 5, alcance: 45 },
  { prefijo: 'casillero_', accion: 'Enviar un objeto', energia: 25, recargaSegundos: 60, ruido: 3, alcance: 0 },
];

/** Para comprobar que el mapa trae todo lo que los puzzles necesitan. */
export function revisarPuzzles(): string[] {
  const faltan: string[] = [];
  for (const id of ['torre_radio', 'valvula_1', 'valvula_2', 'valvula_3', 'compuerta', 'plataforma', 'barrera_relojes', 'reloj_claro', 'reloj_guardabosques', 'reloj_cabana', 'lampara_mina', 'receptor', ...IDS_CRISTALES]) {
    const o = OBJETOS.find((q) => q.id === id);
    if (!o || !PROP_INFO[o.prop] || !Number.isFinite(terreno(o.x, o.z))) faltan.push(id);
  }
  return faltan;
}
