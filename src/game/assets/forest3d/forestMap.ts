// Mapa rasgado del bosque de Umbral 84. Datos y funciones puras, sin three.js: el servidor
// las usa para sortear y validar, y los clientes para dibujar.
// Los lugares se comprobaron: todos se alcanzan a pie sin resolver ningun puzzle.
import type { InfoColision, WorldCollision } from './worldCollision';
import { terreno } from './forestLayout';

export type Zona = 'sur' | 'centro' | 'norte';
export const ZONAS: readonly Zona[] = ['sur', 'centro', 'norte'];
export type SignoMapa = 'huella' | 'campana' | 'corona' | 'vela' | 'rayo' | 'ojo';
export const SIGNOS_MAPA: readonly SignoMapa[] = ['huella', 'campana', 'corona', 'vela', 'rayo', 'ojo'];
/** Dibujo de cada signo para la interfaz: path de SVG, viewBox 0 0 100 100, fill-rule evenodd. */
export const SIGNO_SVG: Record<SignoMapa, string> = {
  huella: 'M50 48c14 0 27 14 27 27 0 9-7 13-14 13-5 0-8-3-13-3s-8 3-13 3c-7 0-14-4-14-13 0-13 13-27 27-27zM20 34c6-2 12 4 13 12s-3 13-8 13-11-5-12-12 2-12 7-13zM80 34c-6-2-12 4-13 12s3 13 8 13 11-5 12-12-2-12-7-13zM39 12c6 0 10 7 10 15s-4 14-9 14-10-6-10-14 3-15 9-15zM61 12c-6 0-10 7-10 15s4 14 9 14 10-6 10-14-3-15-9-15z',
  campana: 'M50 10a7 7 0 0 1 7 7c14 4 20 16 20 32 0 12 3 18 9 23H14c6-5 9-11 9-23 0-16 6-28 20-32a7 7 0 0 1 7-7zM39 79h22a11 11 0 0 1-22 0z',
  corona: 'M14 72V28l19 18L50 18l17 28 19-18v44zM14 78h72v9H14z',
  vela: 'M38 46h24v42H38zM50 8c9 11 11 16 11 21a11 11 0 0 1-22 0c0-5 2-10 11-21zM28 88h44v6H28z',
  rayo: 'M60 6L22 56h21l-7 38 42-54H55z',
  ojo: 'M5 50C22 22 78 22 95 50 78 78 22 78 5 50zM50 33a17 17 0 1 0 0 34 17 17 0 0 0 0-34zM50 42a8 8 0 1 1 0 16 8 8 0 0 1 0-16z',
};

interface Lugar {
  id: string; texto: string; x: number; z: number; yaw: number;
  /** [x, z, rumbo de 0 a 11]: sitios libres alrededor para las estacas con pistas */
  estacas: [number, number, number][];
}
export const LUGARES_MAPA: Record<Zona, Lugar[]> = {
  sur: [
    { id: 'campamento', texto: 'el campamento', x: -69, z: -61.5, yaw: 0.39, estacas: [[-64, -61.5, 0], [-64.5, -59, 1], [-66.5, -57, 2], [-69, -56.5, 3], [-71.5, -57, 4], [-73.5, -59, 5], [-74, -61.5, 6], [-77, -65, 7], [-71, -66, 8], [-68.5, -66.5, 9], [-66.5, -67, 10], [-64.5, -64, 11]] },
    { id: 'gigante', texto: 'el árbol gigante', x: -25, z: -41, yaw: 0, estacas: [[-20, -41, 0], [-20.5, -38.5, 1], [-22.5, -36.5, 2], [-25, -36, 3], [-27.5, -36.5, 4], [-29.5, -38.5, 5], [-30, -41, 6], [-29.5, -43.5, 7], [-27.5, -45.5, 8], [-25, -46, 9], [-20.5, -48.5, 10], [-20.5, -43.5, 11]] },
    { id: 'tronco_hueco', texto: 'el tronco hueco del claro', x: -29, z: -79.5, yaw: 1.57, estacas: [[-24, -79.5, 0], [-23, -77, 1], [-26, -75.5, 2], [-29, -72.5, 3], [-31.5, -75, 4], [-33.5, -77, 5], [-34, -79.5, 6], [-33.5, -81.5, 7], [-31, -84.5, 8], [-29, -84.5, 9], [-26.5, -84, 10], [-24.5, -82, 11]] },
    { id: 'pozo', texto: 'el pozo', x: 15, z: -74, yaw: 1.18, estacas: [[20, -74, 0], [21.5, -70, 1], [17.5, -68.5, 2], [15, -69, 3], [12.5, -68, 4], [10.5, -71.5, 5], [10, -74, 6], [10.5, -76.5, 7], [12.5, -78.5, 8], [15, -79, 9], [17.5, -78.5, 10], [19.5, -76.5, 11]] },
    { id: 'cabana', texto: 'la cerca de la cabaña', x: 87.5, z: -91, yaw: 0.79, estacas: [[93.5, -90.5, 0], [91.5, -88, 1], [90.5, -86, 2], [88.5, -84.5, 3], [84, -86.5, 4], [83, -88.5, 5], [82.5, -91, 6], [82.5, -93, 7], [85, -97.5, 8], [87.5, -96, 9], [90, -95.5, 10], [92, -93.5, 11]] },
    { id: 'colina', texto: 'el tronco hueco del oeste', x: -91, z: -97, yaw: 0, estacas: [[-86, -97, 0], [-86, -94, 1], [-88.5, -92.5, 2], [-91, -92, 3], [-93.5, -92.5, 4], [-95.5, -94.5, 5], [-96, -97, 6], [-95.5, -99.5, 7], [-93.5, -101.5, 8], [-91, -102, 9], [-89, -102, 10], [-86, -99, 11]] },
    { id: 'columpio', texto: 'el columpio', x: 13.5, z: -16.5, yaw: 0, estacas: [[18.5, -16.5, 0], [18, -14, 1], [16, -12, 2], [13.5, -11.5, 3], [11, -12, 4], [8.5, -14.5, 5], [8.5, -16.5, 6], [9, -19, 7], [11, -21, 8], [13.5, -21.5, 9], [16.5, -20.5, 10], [18, -19, 11]] },
    { id: 'letrero', texto: 'el camino del este', x: 44, z: -54, yaw: 0, estacas: [[50, -54, 0], [48.5, -51.5, 1], [46.5, -49.5, 2], [44.5, -49, 3], [41.5, -49.5, 4], [39.5, -51.5, 5], [39, -54, 6], [39.5, -57.5, 7], [41.5, -58.5, 8], [44, -59, 9], [46.5, -58.5, 10], [48.5, -56.5, 11]] },
  ],
  centro: [
    { id: 'radio', texto: 'el camino del puesto de radio', x: 39.5, z: -121.5, yaw: 0, estacas: [[44.5, -122, 0], [48, -118, 1], [31, -118, 5], [34.5, -121.5, 6], [35, -124, 7], [36, -126, 8], [39.5, -127.5, 9], [43, -126.5, 10], [44, -124, 11]] },
    { id: 'guardabosques', texto: 'el puesto de guardabosques', x: 66, z: -131, yaw: 0, estacas: [[71, -131, 0], [70.5, -128.5, 1], [68.5, -126.5, 2], [66, -126, 3], [62, -122, 4], [55.5, -126.5, 5], [61, -131, 6], [61.5, -133.5, 7], [63.5, -135.5, 8], [66, -136.5, 9], [68.5, -135.5, 10], [70.5, -133, 11]] },
    { id: 'muelle', texto: 'el muelle', x: -79, z: -134, yaw: 0.39, estacas: [[-74, -134, 0], [-74.5, -131.5, 1], [-76.5, -129.5, 2], [-80, -126.5, 3], [-81.5, -129.5, 4], [-84.5, -131.5, 5], [-84, -134, 6], [-83.5, -136.5, 7], [-81, -138.5, 8], [-79, -139, 9], [-76.5, -138.5, 10], [-74.5, -136.5, 11]] },
    { id: 'bote', texto: 'el bote varado', x: -76, z: -121.5, yaw: 0.39, estacas: [[-71, -121.5, 0], [-71.5, -119.5, 1], [-73, -116.5, 2], [-77, -115, 3], [-78.5, -117, 4], [-80.5, -119, 5], [-81, -121.5, 6], [-80.5, -124, 7], [-79, -125.5, 8], [-75, -128, 9], [-74, -126, 10], [-71, -123.5, 11]] },
    { id: 'puente', texto: 'el puente', x: 9, z: -161, yaw: 0, estacas: [[14.5, -160.5, 0], [13.5, -158.5, 1], [11.5, -156.5, 2], [9, -156, 3], [6.5, -156.5, 4], [0.5, -157.5, 5], [0.5, -160, 6], [4.5, -163.5, 7], [6.5, -165.5, 8], [9, -166, 9], [12, -166, 10], [13.5, -163.5, 11]] },
    { id: 'cueva', texto: 'la boca de la cueva', x: 114, z: -161, yaw: 0, estacas: [[122, -161, 0], [118, -158, 1], [117, -157, 2], [114, -152, 3], [111.5, -156.5, 4], [109.5, -158.5, 5], [109, -161, 6], [108.5, -163.5, 7], [111.5, -165.5, 8], [114, -166, 9]] },
    { id: 'orilla', texto: 'la orilla norte del lago', x: -76, z: -178, yaw: 0, estacas: [[-71, -178, 0], [-71.5, -175.5, 1], [-73.5, -173.5, 2], [-77, -171.5, 3], [-78.5, -172.5, 4], [-81.5, -175.5, 5], [-81, -178, 6], [-80.5, -180.5, 7], [-78.5, -184, 8], [-76, -183, 9], [-73.5, -182.5, 10], [-71.5, -180.5, 11]] },
    { id: 'arco', texto: 'el árbol arqueado', x: -19, z: -186.5, yaw: 0.39, estacas: [[-14.5, -176.5, 2], [-19.5, -180.5, 3], [-21.5, -182, 4], [-25, -184, 5], [-24, -186.5, 6], [-23.5, -189, 7], [-22, -191.5, 8], [-19, -191.5, 9]] },
  ],
  norte: [
    { id: 'mirador', texto: 'el mirador', x: -113, z: -211, yaw: 0.39, estacas: [[-108, -211, 0], [-108.5, -208.5, 1], [-110.5, -206.5, 2], [-113, -205.5, 3], [-115.5, -206.5, 4], [-117.5, -208.5, 5], [-118, -211, 6], [-118, -213.5, 7], [-116, -215, 8], [-113, -216, 9], [-110.5, -217, 10], [-107, -215.5, 11]] },
    { id: 'aserradero', texto: 'el aserradero', x: -70, z: -250, yaw: 0.39, estacas: [[-65, -250, 0], [-65.5, -247.5, 1], [-67.5, -245.5, 2], [-70, -245, 3], [-72.5, -245.5, 4], [-74.5, -247.5, 5], [-75, -250, 6], [-74.5, -252.5, 7], [-72.5, -254.5, 8], [-70, -255, 9], [-67.5, -254.5, 10], [-65.5, -252.5, 11]] },
    { id: 'cementerio', texto: 'el cementerio', x: 46.5, z: -275.5, yaw: 0.39, estacas: [[57, -277, 0], [42, -273.5, 5], [41.5, -275.5, 6], [42, -278, 7], [44, -280, 8], [46.5, -280.5, 9], [49.5, -280.5, 10], [51, -278, 11]] },
    { id: 'mina', texto: 'la entrada de la mina', x: 107, z: -203, yaw: 0, estacas: [[112, -203.5, 0], [111.5, -200.5, 1], [109.5, -198.5, 2], [107, -198, 3], [104.5, -198, 4], [102.5, -200.5, 5], [102, -203, 6], [100, -206, 7], [104.5, -207.5, 8], [107, -208, 9], [109.5, -207.5, 10], [111.5, -206.5, 11]] },
    { id: 'torre', texto: 'la torre de radio', x: -39.5, z: -215, yaw: 0, estacas: [[-34.5, -215, 0], [-35, -212.5, 1], [-37, -210.5, 2], [-40.5, -206, 3], [-43.5, -210, 4], [-44.5, -211.5, 5], [-46, -214, 6], [-44, -217.5, 7], [-42, -219.5, 8], [-40, -220, 9], [-37, -219.5, 10], [-35, -217.5, 11]] },
    { id: 'gigante_norte', texto: 'el árbol gigante del norte', x: 28, z: -219, yaw: 0.39, estacas: [[33, -219, 0], [32.5, -216.5, 1], [30.5, -214.5, 2], [28, -212.5, 3], [25.5, -214.5, 4], [23.5, -216.5, 5], [23, -219, 6], [23.5, -221.5, 7], [25.5, -223.5, 8], [28, -224, 9], [30.5, -223.5, 10], [32.5, -221.5, 11]] },
    { id: 'capullo', texto: 'los capullos', x: 16, z: -261, yaw: 0, estacas: [[21, -261, 0], [20.5, -258.5, 1], [18.5, -256.5, 2], [16, -256, 3], [13.5, -256.5, 4], [11.5, -258.5, 5], [11, -261, 6], [11.5, -263.5, 7], [13.5, -265.5, 8], [16, -266, 9], [18.5, -265.5, 10], [20.5, -263.5, 11]] },
    { id: 'sendero_norte', texto: 'el sendero del aserradero', x: -44.5, z: -270.5, yaw: 0, estacas: [[-41, -265, 2], [-44.5, -264.5, 3], [-48, -262, 4], [-49, -268, 5], [-49.5, -270.5, 6], [-49, -273, 7]] },
  ],
};
const SECRETOS: { id: string; texto: string; x: number; z: number }[] = [
  { id: 'bajo_mirador', texto: 'detrás del mirador', x: -128, z: -226 },
  { id: 'isla_bosque', texto: 'el bosque profundo del oeste', x: -128, z: -60 },
  { id: 'este_profundo', texto: 'el bosque profundo del este', x: 132.5, z: -106.5 },
  { id: 'detras_cementerio', texto: 'detrás del cementerio', x: 74, z: -273.5 },
  { id: 'rincon_noroeste', texto: 'el rincón del noroeste', x: -121.5, z: -280 },
];

export type Cierre =
  | { tipo: 'signos'; clave: SignoMapa[]; estacas: { x: number; y: number; z: number; yaw: number; signo: SignoMapa; orden: 1 | 2 | 3 }[] }
  /** clave: campanas de 0 (grave) a 3 (aguda) */
  | { tipo: 'melodia'; clave: number[] }
  /** cada boton cambia su bombillo y los vecinos. Se abre con los cinco encendidos */
  | { tipo: 'luces'; inicio: boolean[] };
export interface CajaMapa { zona: Zona; lugar: string; texto: string; x: number; y: number; z: number; yaw: number; cierre: Cierre }
export interface MapaPartida { cajas: CajaMapa[]; secreto: { id: string; texto: string; x: number; y: number; z: number; yaw: number } }

/** Choque de la caja cerrada o abierta. Agregar con w.agregar(`mapa_${zona}`, CAJA_INFO, caja). */
export const CAJA_INFO: InfoColision = {
  colisiones: [{ tipo: 'caja', x0: -0.32, x1: 0.32, z0: -0.23, z1: 0.23, y0: 0, y1: 0.62 }], pisos: [], articulaciones: [],
};
export const ALIJO_INFO: InfoColision = {
  colisiones: [{ tipo: 'caja', x0: -0.36, x1: 0.36, z0: -0.22, z1: 0.22, y0: 0, y1: 0.46 }], pisos: [], articulaciones: [],
};
/** Lo que trae el alijo secreto */
export const ALIJO_PILAS = 3;
/** Radio en metros del ruido que hace un intento equivocado */
export const RUIDO_ERROR = 18;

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
function mezclar<T>(lista: readonly T[], R: () => number): T[] {
  const o = [...lista];
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
}

/** Pulsa un boton del cierre de luces. Devuelve un arreglo nuevo. */
export function pulsarLuz(luces: readonly boolean[], i: number): boolean[] {
  return luces.map((v, k) => (Math.abs(k - i) <= 1 ? !v : v));
}

/**
 * Sortea la partida. evitar: ids de la partida anterior de la misma sala (usar idsDe),
 * para que ningun fragmento ni el secreto salgan dos veces seguidas en el mismo lugar.
 */
export function crearMapa(semilla: number, evitar: readonly string[] = []): MapaPartida {
  const R = azar(semilla ^ 0x5a17c3), tipos = mezclar(['signos', 'melodia', 'luces'] as const, R);
  const elegir = <T extends { id: string }>(l: T[]): T => {
    const o = l.filter((q) => !evitar.includes(q.id));
    return (o.length ? o : l)[Math.floor(R() * (o.length || l.length))];
  };
  const cajas = ZONAS.map((zona, i): CajaMapa => {
    // El primer pedazo siempre esta detras de la casa: el mapa es lo primero que se consigue
    const l = zona === 'sur' ? LUGARES_MAPA.sur.find((q) => q.id === 'columpio')! : elegir(LUGARES_MAPA[zona]);
    return { zona, lugar: l.id, texto: l.texto, x: l.x, y: terreno(l.x, l.z), z: l.z, yaw: l.yaw, cierre: crearCierre(tipos[i], l, R) };
  });
  const s = elegir(SECRETOS);
  return { cajas, secreto: { ...s, y: terreno(s.x, s.z), yaw: R() * Math.PI * 2 } };
}
export const idsDe = (m: MapaPartida): string[] => [...m.cajas.map((c) => c.lugar), m.secreto.id];

function crearCierre(tipo: Cierre['tipo'], l: Lugar, R: () => number): Cierre {
  if (tipo === 'melodia') {
    const clave: number[] = [];
    while (clave.length < 4) { const n = Math.floor(R() * 4); if (n !== clave[clave.length - 1]) clave.push(n); }
    return { tipo, clave };
  }
  if (tipo === 'luces') {
    let inicio = [true, true, true, true, true];
    while (inicio.filter(Boolean).length > 3) for (let i = 0; i < 5; i++) if (R() < 0.5) inicio = pulsarLuz(inicio, i);
    return { tipo, inicio };
  }
  const clave = mezclar(SIGNOS_MAPA, R).slice(0, 3), sitios: Lugar['estacas'] = [];
  // Tres estacas repartidas alrededor: separadas al menos 60 grados si el terreno lo permite.
  for (const paso of [3, 2, 1]) for (const e of mezclar(l.estacas, R)) {
    if (sitios.length < 3 && sitios.every((q) => Math.min(Math.abs(q[2] - e[2]), 12 - Math.abs(q[2] - e[2])) >= paso)) sitios.push(e);
  }
  return {
    tipo, clave,
    estacas: sitios.map(([x, z], i) => ({ x, z, y: terreno(x, z), yaw: Math.atan2(l.x - x, l.z - z) + (R() - 0.5) * 0.7, signo: clave[i], orden: (i + 1) as 1 | 2 | 3 })),
  };
}

/** Revisa un intento completo. Para 'luces' se manda el estado actual de los bombillos. */
export function abreCierre(c: Cierre, intento: readonly (string | number | boolean)[]): boolean {
  if (c.tipo === 'luces') return intento.length === 5 && intento.every((v) => v === true);
  return intento.length === c.clave.length && c.clave.every((v, i) => v === intento[i]);
}

/** Ancho entre alto de la hoja completa */
export const MAPA_PROPORCION = 0.8;
/** Franja vertical que ocupa cada fragmento en la hoja (0 arriba, 1 abajo). Ancho completo. */
export const FRANJA: Record<Zona, { v: number; alto: number }> = {
  norte: { v: 0.00438, alto: 0.42312 },
  centro: { v: 0.40063, alto: 0.225 },
  sur: { v: 0.59937, alto: 0.39625 },
};
/** Posicion del mundo en la hoja, de 0 a 1. u: izquierda a derecha. v: arriba a abajo. El norte (-z) queda arriba. */
export function mundoAHoja(x: number, z: number): { u: number; v: number } {
  return { u: (640 + x * 3.72) / 1280, v: (1398.6 + z * 3.72) / 1600 };
}
/** Fragmento al que pertenece un punto del mundo. Sirve para no dibujar nada sobre un pedazo que falta. */
export const zonaDe = (z: number): Zona => (z < -198 ? 'norte' : z < -112 ? 'centro' : 'sur');
/** Lugares con nombre, para el modo Dificil: "cerca de..." */
export const NOMBRES: { texto: string; x: number; z: number }[] = [
  ['la casa', 0, 0], ['el campamento', -70, -70], ['el claro', 4, -62], ['la cabaña', 97, -78], ['el puesto de radio', 40, -101], ['el guardabosques', 60, -127],
  ['el lago', -80, -140], ['el puente', 3, -150], ['la cueva', 120, -170], ['el mirador', -110, -218], ['la torre de radio', -36, -207], ['la mina', 98, -214],
  ['el aserradero', -60, -243], ['el cementerio', 50, -262], ['la barrera de raíces', 0, -300], ['el portal', 0, -322],
].map(([texto, x, z]) => ({ texto, x, z }) as { texto: string; x: number; z: number });
export function cercaDe(x: number, z: number): string {
  return NOMBRES.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a)).texto;
}

/** Revisa que cada lugar este libre en el mundo real de la partida. Vacio si todo esta bien. */
export function revisarMapa(w: WorldCollision): string[] {
  const malos: string[] = [];
  const libre = (id: string, x: number, z: number): void => { if (!w.cabe(x, z, terreno(x, z), 0.42, 1.4)) malos.push(`Lugar ocupado: ${id} (${x}, ${z})`); };
  for (const zona of ZONAS) for (const l of LUGARES_MAPA[zona]) {
    libre(l.id, l.x, l.z);
    for (const e of l.estacas) libre(`estaca de ${l.id}`, e[0], e[1]);
    if (zonaDe(l.z) !== zona) malos.push(`${l.id} no esta en ${zona}`);
  }
  for (const s of SECRETOS) libre(s.id, s.x, s.z);
  return malos;
}
