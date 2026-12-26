// Mapa del nivel 2 "El otro lado": casa de la piscina y bosque grande (190 x 230 m).
// Datos y funciones puras, sin three.js. Probado con worldCollision.ts: no mover posiciones a mano.
// El jugador empieza al sur (z = 31) y avanza hacia el norte (z = -170).
import type { PropName } from './forestProps';
import { PROP_INFO } from './forestPropInfo';
import { WorldCollision, localAMundo } from './worldCollision';

export interface Colocado { id: string; prop: PropName; x: number; y: number; z: number; yaw: number }
export interface Arbol { prop: PropName; x: number; y: number; z: number; yaw: number; escala: number; radio: number }

export const MAPA = { x0: -95, x1: 95, z0: -185, z1: 45 } as const;
const G = Math.PI / 180;

// ---------- azar con semilla: el mapa sale igual para todos ----------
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
const suave = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------- senderos ----------
export const SENDEROS: { nombre: string; ancho: number; puntos: [number, number][] }[] = [
  { nombre: 'principal', ancho: 3.4, puntos: [[-2.6, -3], [-2, -18], [-6, -34], [4, -52], [6, -68], [2, -78], [2, -94], [-4, -108], [-6, -124], [0, -138], [0, -170]] },
  { nombre: 'campamento', ancho: 2.6, puntos: [[4, -52], [-14, -56], [-32, -52], [-50, -51]] },
  { nombre: 'lago', ancho: 2.4, puntos: [[-50, -51], [-56, -66], [-51, -82], [-50, -98]] },
  { nombre: 'lago_norte', ancho: 2.4, puntos: [[-50, -98], [-38, -108], [-22, -107], [-4, -108]] },
  { nombre: 'cabana', ancho: 2.6, puntos: [[4, -52], [18, -47], [32, -54], [46, -58]] },
  { nombre: 'cueva', ancho: 2.4, puntos: [[46, -58], [50, -72], [60, -84], [62, -98], [62, -120], [44, -128], [20, -132], [0, -138]] },
];

function distanciaTramo(x: number, z: number, a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
/** Metros hasta el borde del sendero mas cercano. Negativo si esta encima. */
export function distanciaSendero(x: number, z: number): number {
  let d = Infinity;
  for (const s of SENDEROS) for (let i = 1; i < s.puntos.length; i++) {
    d = Math.min(d, distanciaTramo(x, z, s.puntos[i - 1], s.puntos[i]) - s.ancho / 2);
  }
  return d;
}

// ---------- agua ----------
export const LAGO = { x: -74, z: -98, rx: 19, rz: 25, nivel: -0.22 } as const;
export const ARROYO = { x0: -57, x1: 95, ancho: 6.4, nivel: -0.2 } as const;
export const arroyoZ = (x: number): number => -86 + Math.sin(x * 0.05) * 3.5;
/** 1 en el centro del lago, 0 en la orilla. */
const enLago = (x: number, z: number): number => 1 - Math.hypot((x - LAGO.x) / LAGO.rx, (z - LAGO.z) / LAGO.rz);
const enArroyo = (x: number, z: number): number => (x < ARROYO.x0 ? 0 : 1 - suave(0.9, ARROYO.ancho / 2, Math.abs(z - arroyoZ(x))));
/** true si el actor pisa agua del arroyo: anda a 60 % y hace el doble de ruido (en el puente no). */
export function enAgua(x: number, z: number, pies: number): boolean {
  return pies < -0.24 && z < -60 && terreno(x, z) < -0.24;
}

// ---------- terreno ----------
/** Hueco del terreno para la piscina. La malla del suelo no se dibuja aqui; el modelo pone borde y vaso. */
export const HUECO_PISCINA = { x0: -11.9, x1: 11.9, z0: 12.1, z1: 39.9 } as const;
const VASO = { x0: -5, x1: 5, z0: 18, z1: 34 } as const;
/** Zonas planas (y = 0): x, z, radio. Afuera el suelo vuelve a ondular poco a poco. */
const PLANOS: [number, number, number][] = [
  [0, 24, 26], [0, 3, 13], [-50, -51, 9], [-58, -98, 9], [55, -58, 11], [62, -108, 13], [2, -86, 8],
  [-22, -112, 7], [0, -158, 10], [0, -146, 5], [24, -74, 5],
];
const lomas = (x: number, z: number): number =>
  Math.sin(x * 0.071 + z * 0.043) * 0.55 + Math.cos(x * 0.038 - z * 0.081) * 0.5 + Math.sin(x * 0.17 + z * 0.13) * 0.12;

/** Altura del suelo. Usarla para la malla, los arboles, los enemigos y el jugador. */
export function terreno(x: number, z: number): number {
  if (x > VASO.x0 && x < VASO.x1 && z > VASO.z0 && z < VASO.z1) return -2.75;
  let f = 1;
  for (const [cx, cz, r] of PLANOS) f = Math.min(f, suave(r, r + 9, Math.hypot(x - cx, z - cz)));
  const lago = enLago(x, z), rio = enArroyo(x, z);
  f *= suave(3, 10, Math.abs(z - arroyoZ(x))) * suave(-0.3, 0, -lago - 0.0001 > 0 ? -lago - 0.3 : -0.3);
  const borde = Math.max(MAPA.x0 + 9 - x, x - MAPA.x1 + 9, MAPA.z0 + 9 - z, z - MAPA.z1 + 5, 0);
  return lomas(x, z) * f + borde * 0.22 - rio * 0.55 - suave(0, 0.22, lago) * 1.6;
}
/** Lago hondo y borde del mapa: no se puede pisar. */
export function prohibido(x: number, z: number): boolean {
  return enLago(x, z) > 0.03 || x < MAPA.x0 + 2 || x > MAPA.x1 - 2 || z < MAPA.z0 + 2 || z > MAPA.z1 - 1.2;
}

// ---------- objetos con nombre ----------
const P = (id: string, prop: PropName, x: number, z: number, grados = 0): Colocado =>
  ({ id, prop, x, z, y: terreno(x, z), yaw: grados * G });

const lugares: Colocado[] = [
  // Zona A: la casa. Unica salida: la puerta de atras, con la llave del estudio.
  { id: 'piscina', prop: 'piscina_umbral', x: 0, y: 0, z: 26, yaw: 0 },
  P('casa', 'casa_piscina', 0, 3),
  P('silla_1', 'silla_piscina', -8.6, 24, 90), P('silla_2', 'silla_piscina', -8.6, 27, 90), P('silla_3', 'silla_piscina', 8.8, 30, -70),
  P('farol_casa', 'farol_camino', 2.2, -17, 90),
  P('columpio', 'columpio_llanta', 10, -10, 20),
  // Centro
  P('letrero_1', 'letrero_sendero', 7.4, -49, 0), P('farol_claro', 'farol_camino', 0.6, -47, 60),
  P('gigante', 'arbol_gigante', -13, -40, 60), P('arco_1', 'arbol_arco', -9, -27, 0),
  P('pozo', 'pozo', 11, -58, -40), P('radio', 'caseta_radio', 24, -74, -70),
  P('tronco_a', 'tronco_caido', 19, -62, 25), P('hueco_a', 'tronco_hueco', -20, -47, 80),
  // Oeste: campamento y lago
  P('carpa_1', 'carpa', -54, -55, 40), P('carpa_2', 'carpa', -47, -57, -25), P('fogata', 'fogata', -50.5, -50),
  { id: 'muelle', prop: 'muelle', x: -58.2, y: 0, z: -98, yaw: -90 * G }, P('bote', 'bote', -51.5, -103.5, 55), P('farol_lago', 'farol_camino', -51.4, -94.6, 120),
  P('capullo_1', 'capullo', -44, -70), P('hueco_b', 'tronco_hueco', -44, -90, 30),
  // Este: cabana y cueva
  P('cabana', 'cabana', 55, -58, -90), P('farol_cabana', 'farol_camino', 44, -55, 0), P('cerca_1', 'cerca_rota', 47, -66, 15), P('cerca_2', 'cerca_rota', 47.5, -49.5, -12),
  P('corazon_cabana', 'corazon_raiz', 68, -57, 0),
  P('cueva', 'cueva', 62, -108, 0),
  // Norte
  P('puente', 'puente_troncos', 2, arroyoZ(2), 0), P('torre', 'torre_vigia', -22, -114, 0),
  P('raices_1', 'raiz_arco', -5, -118, 0), P('raices_2', 'raiz_arco', 0, -140, 0), P('arco_2', 'arbol_arco', 30, -131, 80),
  P('capullo_2', 'capullo', 6, -128), P('capullo_3', 'capullo', -8, -133),
  P('barrera', 'raiz_muro', 0, -146, 0),
  P('ruina_portal', 'portal_ruina', 0, -160, 0),
];
const muelle = lugares.find((l) => l.id === 'muelle') as Colocado;
const cueva = lugares.find((l) => l.id === 'cueva') as Colocado;
const enPunto = (id: string, base: Colocado, punto: string): Colocado => {
  const [x, y, z] = PROP_INFO[base.prop].puntos[punto];
  return { id, prop: 'corazon_raiz', yaw: base.yaw, ...localAMundo(base, x, y, z) };
};
lugares.push(enPunto('corazon_lago', muelle, 'corazon_1'), enPunto('corazon_cueva', cueva, 'corazon_1'));

// ---------- muros naturales ----------
const muros: Colocado[] = [];
/** Cierra una linea con modulos repetidos, sin dejar huecos. */
function cerrar(prop: 'risco' | 'zarza', a: [number, number], b: [number, number], voltear = false): void {
  const paso = prop === 'risco' ? 7.9 : 2.9;
  const largo = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(largo / paso));
  const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]) + (voltear ? Math.PI : 0);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    muros.push({ id: `${prop}_${muros.length}`, prop, x, z, y: Math.min(terreno(x, z), 0.6), yaw });
  }
}
// Jardin de la piscina: zarzas desde la casa hasta rodear el borde.
cerrar('zarza', [6.3, 2], [15, 6]); cerrar('zarza', [15, 5.6], [15, 42]); cerrar('zarza', [15.4, 42], [-15.4, 42]);
cerrar('zarza', [-15, 42], [-15, 5.6]); cerrar('zarza', [-15, 6], [-6.3, 2]);
// Borde del mapa.
cerrar('risco', [-91, -181], [91, -181]); cerrar('risco', [91, 41], [15.5, 41]); cerrar('risco', [-15.5, 41], [-91, 41]);
cerrar('risco', [-91, 41], [-91, -181]); cerrar('risco', [91, -181], [91, 41]);
// Muralla del norte: solo se pasa por la barrera de raices.
cerrar('risco', [-91, -146], [-1.7, -146]); cerrar('risco', [1.7, -146], [91, -146]);
// Cresta del este: para ir al norte por ese lado hay que cruzar la cueva.
cerrar('risco', [30, -106], [59.2, -106]); cerrar('risco', [67.6, -106], [91, -106]);
cerrar('risco', [30, -106], [24, -97]);

/** Todos los objetos con colision propia, menos los arboles. */
export const OBJETOS: Colocado[] = [...lugares, ...muros];

// ---------- vegetacion y rocas ----------
const RADIO: Partial<Record<PropName, number>> = {};
for (const n of ['pino_alto', 'pino_joven', 'pino_muerto', 'roble_viejo', 'abedul', 'roca_grande', 'roca_media', 'tocon'] as PropName[]) {
  RADIO[n] = Math.max(...PROP_INFO[n].colisiones.map((c) => (c.tipo === 'circulo' ? Math.hypot(c.x, c.z) + c.r : Math.hypot(Math.max(-c.x0, c.x1), Math.max(-c.z0, c.z1)))), 0.3);
}
function lejosDeObjetos(x: number, z: number, margen: number): boolean {
  if (x > -17 && x < 17 && z > -15 && z < 43) return false;
  for (const o of OBJETOS) {
    const t = PROP_INFO[o.prop].tamano;
    const r = o.prop === 'risco' ? 3.2 : o.prop === 'zarza' ? 1.6 : Math.hypot(t[0], t[2]) / 2;
    if (Math.hypot(x - o.x, z - o.z) < r + margen) return false;
  }
  return true;
}

export interface Vegetacion { arboles: Arbol[]; rocas: Arbol[]; plantas: Arbol[] }
/** Genera la vegetacion. Llamar una sola vez y guardar el resultado. */
export function generarVegetacion(): Vegetacion {
  const R = azar(1984), arboles: Arbol[] = [], rocas: Arbol[] = [], plantas: Arbol[] = [];
  const celdas = new Map<string, Arbol[]>();
  const libre = (x: number, z: number, sep: number): boolean => {
    const i = Math.floor(x / 6), j = Math.floor(z / 6);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++)
      for (const t of celdas.get(`${i + a},${j + b}`) ?? []) if (Math.hypot(t.x - x, t.z - z) < sep + t.radio) return false;
    return true;
  };
  const poner = (lista: Arbol[], prop: PropName, x: number, z: number, escala: number, radio: number, ocupa: boolean): void => {
    const t: Arbol = { prop, x, z, y: terreno(x, z) - 0.04, yaw: R() * Math.PI * 2, escala, radio };
    lista.push(t);
    if (ocupa) { const k = `${Math.floor(x / 6)},${Math.floor(z / 6)}`; const c = celdas.get(k); if (c) c.push(t); else celdas.set(k, [t]); }
  };
  const punto = (): [number, number] => [MAPA.x0 + 5 + R() * 180, MAPA.z0 + 5 + R() * 220];
  const seco = (x: number, z: number, m: number): boolean => enLago(x, z) < -0.07 && (x < ARROYO.x0 || Math.abs(z - arroyoZ(x)) > ARROYO.ancho / 2 + m);

  for (let k = 0; k < 90000 && rocas.length < 130; k++) {
    const [x, z] = punto(), prop: PropName = R() < 0.35 ? 'roca_grande' : R() < 0.75 ? 'roca_media' : 'tocon';
    const e = 0.85 + R() * 0.4, r = (RADIO[prop] as number) * e;
    if (distanciaSendero(x, z) < r + 0.9 || !seco(x, z, r) || !lejosDeObjetos(x, z, r + 1) || !libre(x, z, r + 1.2)) continue;
    poner(rocas, prop, x, z, e, r, true);
  }
  for (let k = 0; k < 200000 && arboles.length < 1050; k++) {
    const [x, z] = punto(), d = distanciaSendero(x, z);
    // Mas denso lejos del sendero, con claros naturales.
    const claro = Math.sin(x * 0.09 + 1.3) * Math.cos(z * 0.083);
    if (d < 1.1 || R() > 0.35 + suave(1, 12, d) * 0.65 || (claro > 0.72 && R() < 0.85)) continue;
    const norte = suave(-60, -150, z), agua = !seco(x, z, 9), q = R();
    const prop: PropName = agua && q < 0.55 ? 'abedul' : q < 0.12 + norte * 0.4 ? 'pino_muerto' : q < 0.62 + norte * 0.16 ? 'pino_alto' : q < 0.86 ? 'pino_joven' : 'roble_viejo';
    const e = 0.82 + R() * 0.5, r = (RADIO[prop] as number) * e;
    const sep = prop === 'roble_viejo' ? 3 : 1.75;
    if (!seco(x, z, 0.8) || !lejosDeObjetos(x, z, 0.9) || !libre(x, z, sep)) continue;
    poner(arboles, prop, x, z, e, r, true);
  }
  for (let k = 0; k < 90000 && plantas.length < 1500; k++) {
    const [x, z] = punto(), d = distanciaSendero(x, z), q = R();
    if (d < 0.2 || (d > 14 && R() < 0.6) || !seco(x, z, 0.2) || !lejosDeObjetos(x, z, 0.5)) continue;
    const norte = suave(-60, -150, z);
    const prop: PropName = q < 0.42 ? 'helecho' : q < 0.68 ? 'pasto_alto' : q < 0.88 - norte * 0.12 ? 'arbusto' : 'hongos';
    if (!libre(x, z, 0.5)) continue;
    poner(plantas, prop, x, z, 0.8 + R() * 0.5, 0, false);
  }
  return { arboles, rocas, plantas };
}

// ---------- mision ----------
/** Punto con nombre de un objeto, ya en coordenadas del mundo. */
export function puntoDe(id: string, punto: string): { x: number; y: number; z: number } {
  const o = OBJETOS.find((q) => q.id === id);
  if (!o) throw new Error('No existe el objeto ' + id);
  const p = PROP_INFO[o.prop].puntos[punto];
  if (!p) throw new Error(`${id} no tiene el punto ${punto}`);
  return localAMundo(o, p[0], p[1], p[2]);
}
export const INICIO = { ...puntoDe('piscina', 'inicio_1'), yaw: Math.PI };
export const PORTAL = puntoDe('ruina_portal', 'portal_1');
export const LLAVE = puntoDe('casa', 'llave_1');
export const CORAZONES = ['corazon_lago', 'corazon_cabana', 'corazon_cueva'] as const;

/** Donde se recogen las pilas y el bate. */
export const RECOGIBLES: { id: string; kind: 'battery' | 'bat'; x: number; y: number; z: number }[] = [
  { id: 'pila_casa_1', kind: 'battery', ...puntoDe('casa', 'botin_2') },
  { id: 'pila_casa_2', kind: 'battery', ...puntoDe('casa', 'botin_5') },
  { id: 'pila_gigante', kind: 'battery', ...puntoDe('gigante', 'botin_1') },
  { id: 'pila_carpa', kind: 'battery', ...puntoDe('carpa_1', 'botin_1') },
  { id: 'pila_radio', kind: 'battery', ...puntoDe('radio', 'botin_1') },
  { id: 'pila_cabana_1', kind: 'battery', ...puntoDe('cabana', 'botin_1') },
  { id: 'pila_cabana_2', kind: 'battery', ...puntoDe('cabana', 'botin_3') },
  { id: 'pila_cueva', kind: 'battery', ...puntoDe('cueva', 'secreto_1') },
  { id: 'pila_torre', kind: 'battery', ...puntoDe('torre', 'vigia') },
  ...([[-7, -36], [-34, -50], [-52, -84], [3, -70], [52, -76], [-6, -120], [22, -131]] as [number, number][])
    .map(([x, z], i) => ({ id: `pila_sendero_${i + 1}`, kind: 'battery' as const, x, y: terreno(x, z), z })),
  { id: 'arma_bate', kind: 'bat', ...puntoDe('cabana', 'bate_1') },
];

export const PUNTOS_CONTROL: { id: string; titulo: string; x: number; z: number; radio: number }[] = [
  { id: 'cp_piscina', titulo: 'La piscina vacía', x: 0, z: 30, radio: 0 },
  { id: 'cp_jardin', titulo: 'Fuera de la casa', x: -2, z: -17, radio: 4 },
  { id: 'cp_claro', titulo: 'El claro', x: 4, z: -52, radio: 5 },
  { id: 'cp_lago', titulo: 'El lago', x: -50, z: -96, radio: 4 },
  { id: 'cp_cabana', titulo: 'La cabaña', x: 46, z: -58, radio: 4 },
  { id: 'cp_puente', titulo: 'Al otro lado del arroyo', x: 0, z: -98, radio: 5 },
  { id: 'cp_barrera', titulo: 'La barrera de raíces', x: 0, z: -138, radio: 5 },
];

/** Enemigos del bosque. ruta: puntos de patrulla. */
export const ENEMIGOS: { id: string; tipo: 'stalker' | 'runner' | 'phantom'; ruta: [number, number][] }[] = [
  { id: 'lobo_campamento_1', tipo: 'runner', ruta: [[-36, -58], [-44, -48], [-34, -44]] },
  { id: 'lobo_campamento_2', tipo: 'runner', ruta: [[-40, -62], [-54, -66], [-44, -48]] },
  { id: 'fantasma_lago', tipo: 'phantom', ruta: [[-50, -84], [-46, -100], [-44, -110]] },
  { id: 'demonio_cabana', tipo: 'stalker', ruta: [[46, -48], [44, -64], [60, -68], [66, -52]] },
  { id: 'lobo_arroyo', tipo: 'runner', ruta: [[10, -76], [26, -80], [14, -66]] },
  { id: 'fantasma_cueva', tipo: 'phantom', ruta: [[62, -92], [62, -122]] },
  { id: 'demonio_torre', tipo: 'stalker', ruta: [[-16, -108], [-28, -108], [-12, -120]] },
  { id: 'lobo_norte_1', tipo: 'runner', ruta: [[10, -131], [24, -133], [6, -134]] },
  { id: 'lobo_norte_2', tipo: 'runner', ruta: [[-12, -126], [-26, -130], [-8, -136]] },
  { id: 'guardian', tipo: 'stalker', ruta: [[-5, -153], [5, -153], [5, -168], [-5, -168]] },
];
/** Recorrido del demonio que entra a la casa durante el apagon (planta baja) y sale por la puerta de la piscina. */
export const RUTA_DEMONIO_CASA: [number, number][] = [
  [-2.8, 13], [-2.8, 8.4], [-2.8, 5.6], [-4.7, 4], [-1.3, 4.6], [-1.3, 0.4], [0.1, 0.25], [2.4, 0.25], [4.6, 1.4], [2.4, 0.25], [0.1, 0.25], [-1.3, 0.4], [-1.3, 4.6], [-2.8, 5.6], [-2.8, 8.4], [-2.8, 13],
];

// ---------- mundo ----------
export function crearColisiones(v: Vegetacion): WorldCollision {
  const w = new WorldCollision(terreno, prohibido);
  for (const o of OBJETOS) w.agregar(o.id, PROP_INFO[o.prop], o);
  let i = 0;
  for (const t of [...v.arboles, ...v.rocas]) {
    const info = PROP_INFO[t.prop];
    w.agregar(`veg_${i++}`, {
      pisos: [], articulaciones: [],
      colisiones: info.colisiones.map((c) => c.tipo === 'circulo'
        ? { ...c, x: c.x * t.escala, z: c.z * t.escala, r: c.r * t.escala, y1: c.y1 * t.escala }
        : { ...c, x0: c.x0 * t.escala, x1: c.x1 * t.escala, z0: c.z0 * t.escala, z1: c.z1 * t.escala, y1: c.y1 * t.escala }),
    }, t);
  }
  w.cerrarPuerta('casa', 'puerta_atras', true);
  return w;
}
