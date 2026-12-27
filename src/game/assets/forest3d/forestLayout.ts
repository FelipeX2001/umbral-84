// Mapa del nivel 2 "El otro lado": casa de la piscina y bosque de 320 x 400 m.
// Datos y funciones puras, sin three.js. Probado con worldCollision.ts: no mover posiciones a mano.
// El jugador empieza al sur (z = 31) y avanza hacia el norte (z = -335).
import type { PropName } from './forestProps';
import { PROP_INFO } from './forestPropInfo';
import { WorldCollision, localAMundo } from './worldCollision';

export interface Colocado { id: string; prop: PropName; x: number; y: number; z: number; yaw: number }
export interface Arbol { prop: PropName; x: number; y: number; z: number; yaw: number; escala: number; radio: number }

export const MAPA = { x0: -160, x1: 160, z0: -355, z1: 45 } as const;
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
  { nombre: 'principal', ancho: 3.6, puntos: [[-2.6, -3], [-2, -20], [-8, -40], [4, -62], [10, -88], [2, -112], [3, -142], [3, -160], [-8, -184], [-6, -212], [8, -238], [2, -262], [0, -286], [0, -335]] },
  { nombre: 'campamento', ancho: 2.8, puntos: [[4, -62], [-20, -70], [-44, -64], [-68, -72]] },
  { nombre: 'lago', ancho: 2.6, puntos: [[-68, -72], [-80, -92], [-76, -112], [-71, -130], [-70, -146], [-71, -162]] },
  { nombre: 'lago_norte', ancho: 2.6, puntos: [[-71, -162], [-66, -186], [-52, -198], [-34, -200], [-6, -206]] },
  { nombre: 'mirador', ancho: 2.4, puntos: [[-66, -186], [-88, -204], [-108, -214]] },
  { nombre: 'aserradero', ancho: 2.8, puntos: [[-34, -200], [-48, -220], [-60, -232], [-58, -258], [-36, -272], [0, -280]] },
  { nombre: 'cabana', ancho: 2.8, puntos: [[4, -62], [28, -56], [52, -66], [72, -76], [88, -78]] },
  { nombre: 'radio', ancho: 2.4, puntos: [[10, -88], [30, -98], [50, -110], [60, -118]] },
  { nombre: 'guardabosques', ancho: 2.6, puntos: [[88, -78], [84, -96], [72, -112], [60, -118], [84, -126], [110, -140]] },
  { nombre: 'cueva', ancho: 2.6, puntos: [[110, -140], [120, -158], [120, -198], [118, -209], [113.5, -211.8]] },
  { nombre: 'mina', ancho: 2.8, puntos: [[113.5, -211.8], [98, -212], [94, -204], [88, -194], [60, -196], [30, -200], [-6, -206]] },
  { nombre: 'cementerio', ancho: 2.4, puntos: [[8, -238], [26, -248], [38, -262], [30, -276], [0, -280]] },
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
export const LAGO = { x: -112, z: -150, rx: 30, rz: 38, nivel: -0.22, nivelBajo: -1.3 } as const;
export const ARROYO = { x0: -86, x1: 160, ancho: 6.4, nivel: -0.2 } as const;
export const arroyoZ = (x: number): number => -150 + Math.sin(x * 0.035) * 6;
/** bajo = true cuando se abre la compuerta: deja pisar la calzada hundida. Cada partida tiene el suyo. */
export interface EstadoLago { bajo: boolean }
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
  [0, 24, 26], [0, 3, 13], [-70, -72, 10], [-78, -138, 8], [92, -78, 12], [106, -78, 9], [120, -170, 13], [98, -226, 27],
  [3, -150, 8], [-108, -216, 7], [-36, -206, 9], [-60, -240, 12], [60, -126, 10], [38, -101, 5], [0, -300, 6], [0, -320, 12], [-74, -150, 6], [4, -62, 6],
];
const lomas = (x: number, z: number): number =>
  Math.sin(x * 0.071 + z * 0.043) * 0.55 + Math.cos(x * 0.038 - z * 0.081) * 0.5 + Math.sin(x * 0.17 + z * 0.13) * 0.12;

/** Altura del suelo. Usarla para la malla, los arboles, los enemigos y el jugador. */
export function terreno(x: number, z: number): number {
  if (x > VASO.x0 && x < VASO.x1 && z > VASO.z0 && z < VASO.z1) return -2.75;
  let f = 1;
  for (const [cx, cz, r] of PLANOS) f = Math.min(f, suave(r, r + 9, Math.hypot(x - cx, z - cz)));
  const lago = enLago(x, z), rio = enArroyo(x, z);
  f *= (x < ARROYO.x0 ? 1 : suave(3, 10, Math.abs(z - arroyoZ(x)))) * suave(0, 0.3, -lago);
  const borde = Math.max(MAPA.x0 + 9 - x, x - MAPA.x1 + 9, MAPA.z0 + 9 - z, z - MAPA.z1 + 5, 0);
  return lomas(x, z) * f + borde * 0.22 - rio * 0.55 - suave(0, 0.22, lago) * 1.6;
}
/** Lago hondo y borde del mapa: no se puede pisar. */
export function prohibido(x: number, z: number, lago?: EstadoLago): boolean {
  return enLago(x, z) > (lago?.bajo ? 0.2 : 0.03) || x < MAPA.x0 + 2 || x > MAPA.x1 - 2 || z < MAPA.z0 + 2 || z > MAPA.z1 - 1.2;
}

// ---------- objetos con nombre ----------
const P = (id: string, prop: PropName, x: number, z: number, grados = 0): Colocado =>
  ({ id, prop, x, z, y: terreno(x, z), yaw: grados * G });

const lugares: Colocado[] = [
  // Zona A: la casa. Unica salida: la puerta de atras, con la llave del estudio.
  { id: 'piscina', prop: 'piscina_umbral', x: 0, y: 0, z: 26, yaw: 0 },
  P('casa', 'casa_piscina', 0, 3),
  P('silla_1', 'silla_piscina', -8.6, 24, 90), P('silla_2', 'silla_piscina', -8.6, 27, 90), P('silla_3', 'silla_piscina', 8.8, 30, -70),
  P('columpio', 'columpio_llanta', 11, -14, 20), P('arco_1', 'arbol_arco', -8, -32, 0), P('gigante', 'arbol_gigante', -22, -46, 60),
  // El claro
  P('letrero_1', 'letrero_sendero', 8.6, -57, 0), P('reloj_claro', 'reloj_estacion', -2.6, -59, 25), P('pozo', 'pozo', 12, -70, -40),
  P('telefono_claro', 'telefono_poste', 9, -66.5, -50), P('hueco_a', 'tronco_hueco', -28, -76, 80), P('tronco_a', 'tronco_caido', 22, -72, 25),
  // Oeste: campamento
  P('carpa_1', 'carpa', -76, -76, 40), P('carpa_2', 'carpa', -64, -78, -25), P('carpa_3', 'carpa', -74, -65.5, 130), P('fogata', 'fogata', -70, -68),
  P('telefono_campamento', 'telefono_poste', -61, -70, -90), P('hueco_b', 'tronco_hueco', -88, -100, 30), P('capullo_1', 'capullo', -62, -104),
  // Lago: tres valvulas abren la compuerta, el agua baja y deja ver la calzada
  { id: 'muelle', prop: 'muelle', x: -86.4, y: 0, z: -138, yaw: -90 * G }, P('bote', 'bote', -77.5, -127, 55),
  { id: 'plataforma', prop: 'plataforma_lago', x: -91, y: -1.02, z: -161, yaw: 90 * G },
  P('compuerta', 'compuerta', -76, arroyoZ(-76), 90), P('telefono_lago', 'telefono_poste', -67, -140, -90),
  P('valvula_1', 'valvula', -76.5, -118, 60), P('valvula_2', 'valvula', 9, -143, -90), P('valvula_3', 'valvula', -70, -247, 90),
  // Este: cabana, guardabosques y puesto de radio
  P('cabana', 'cabana', 97, -78, -90), P('cerca_1', 'cerca_rota', 88, -87, 15), P('cerca_2', 'cerca_rota', 87.5, -69, -12), P('telefono_cabana', 'telefono_poste', 86, -73, 90),
  P('barrera_relojes', 'raiz_muro', 106.5, -78, 90), P('radio', 'caseta_radio', 40, -101, -70), P('guardabosques', 'guardabosques', 60, -127, 0),
  P('cueva', 'cueva', 120, -170, 0),
  // Centro y norte
  P('puente', 'puente_troncos', 3, arroyoZ(3), 0), P('torre_radio', 'torre_radio', -36, -207, 0), P('torre', 'torre_vigia', -110, -218, 0),
  P('letrero_2', 'letrero_norte', -1.5, -202, 0), P('arco_2', 'arbol_arco', -14, -190, 80), P('gigante_2', 'arbol_gigante', 24, -226, -100),
  P('mina', 'mina', 98, -226, 0), P('marco_1', 'marco_mina', 98, -211.2, 0), P('marco_2', 'marco_mina', 115, -227, 90), P('marco_3', 'marco_mina', 98, -219.5, 0),
  P('riel_1', 'riel', 98, -205.5, 90), P('riel_2', 'riel', 98, -216, 90), P('vagoneta_1', 'vagoneta', 101.6, -206, 70), P('vagoneta_2', 'vagoneta', 92.6, -224, 25),
  P('telefono_mina', 'telefono_poste', 91.5, -207, 0),
  P('aserradero', 'aserradero', -60, -243, 0), P('telefono_aserradero', 'telefono_poste', -49, -236, -60),
  P('raices_1', 'raiz_arco', 5, -226, 25), P('raices_2', 'raiz_arco', 0, -292, 0), P('capullo_2', 'capullo', 14, -256), P('capullo_3', 'capullo', -12, -270), P('capullo_4', 'capullo', 44, -240),
  P('telefono_norte', 'telefono_poste', 6.5, -288, -40),
  P('barrera', 'raiz_muro', 0, -300, 0), P('ruina_portal', 'portal_ruina', 0, -322, 0),
];
// Cementerio
for (let i = 0; i < 12; i++) lugares.push(P(`tumba_${i + 1}`, 'tumba', 44 + (i % 4) * 3.4 + (i % 3) * 0.3, -256 - Math.floor(i / 4) * 5, -90 + ((i * 37) % 23) - 11));

const objeto = (id: string): Colocado => {
  const o = lugares.find((l) => l.id === id);
  if (!o) throw new Error('No existe el objeto ' + id);
  return o;
};
const enPunto = (id: string, prop: PropName, donde: string, punto: string, grados = 0): Colocado => {
  const base = objeto(donde), [x, y, z] = PROP_INFO[base.prop].puntos[punto];
  return { id, prop, yaw: base.yaw + grados * G, ...localAMundo(base, x, y, z) };
};
lugares.push(
  P('receptor', 'receptor_luz', 98 - 2.6, -242, 90),
  enPunto('corazon_lago', 'corazon_raiz', 'plataforma', 'corazon_1'),
  P('corazon_cabana', 'corazon_raiz', 113, -78, 0),
  enPunto('lampara_mina', 'lampara_mina', 'mina', 'lampara_1', 180),
  enPunto('cristal_1', 'cristal_giratorio', 'mina', 'cristal_1'), enPunto('cristal_2', 'cristal_giratorio', 'mina', 'cristal_2'), enPunto('cristal_3', 'cristal_giratorio', 'mina', 'cristal_3'),
  enPunto('reloj_guardabosques', 'reloj_pared', 'guardabosques', 'pared_1'),
  P('reloj_cabana', 'reloj_pie', 91.62, -76.05, -90),
);
/** El corazon de la mina esta dentro del receptor: solo se puede quemar con los petalos abiertos. */
lugares.push(enPunto('corazon_mina', 'corazon_raiz', 'receptor', 'corazon_1'));

// Herramientas del capturado: camaras, alarmas y casilleros. x, z, giro.
([[-14, -60, 120], [-60, -66, -100], [-73, -150, -110], [92, -70, 160], [54, -118, 20], [94, -209, 200], [-52, -232, 130], [-10, -200, 60], [6, -294, 0], [112, -146, 40]] as [number, number, number][])
  .forEach(([x, z, g], i) => lugares.push(P(`camara_${i + 1}`, 'camara_poste', x, z, g)));
([[12, -80], [-84, -84], [-62, -152], [78, -84], [70, -134], [84, -200], [-46, -250], [14, -270]] as [number, number][])
  .forEach(([x, z], i) => lugares.push(P(`alarma_${i + 1}`, 'alarma_poste', x, z, i * 47)));
([[0.5, -67.5, 180], [-66, -65.5, 180], [84, -83, 90], [-44, -208, -90], [102.8, -209.6, 0], [-5.5, -283, 90]] as [number, number, number][])
  .forEach(([x, z, g], i) => lugares.push(P(`casillero_${i + 1}`, 'casillero_envio', x, z, g)));

// Faroles cada 34 m a un lado de los senderos. El capturado los puede encender.
{
  let n = 0;
  for (const s of SENDEROS) {
    let falta = 17;
    for (let i = 1; i < s.puntos.length; i++) {
      const [ax, az] = s.puntos[i - 1], [bx, bz] = s.puntos[i], largo = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / largo, uz = (bz - az) / largo;
      for (; falta < largo; falta += 34) {
        const lado = n % 2 ? 1 : -1, d = s.ancho / 2 + 0.7, x = ax + ux * falta - uz * d * lado, z = az + uz * falta + ux * d * lado;
        const choca = lugares.some((o) => { const t = PROP_INFO[o.prop].tamano; return Math.hypot(o.x - x, o.z - z) < Math.hypot(t[0], t[2]) / 2 + 1; });
        if (choca || z < -300 || (x > -90 && Math.abs(z - arroyoZ(x)) < 4.5)) continue;
        lugares.push({ id: `farol_${++n}`, prop: 'farol_camino', x, z, y: terreno(x, z), yaw: Math.atan2(ux * lado, uz * lado) });
      }
      falta -= largo;
    }
  }
}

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
cerrar('risco', [-156, -351], [156, -351]); cerrar('risco', [156, 41], [15.5, 41]); cerrar('risco', [-15.5, 41], [-156, 41]);
cerrar('risco', [-156, 41], [-156, -351]); cerrar('risco', [156, -351], [156, 41]);
// Muralla del norte: solo se pasa por la barrera de raices.
cerrar('risco', [-156, -300], [-1.7, -300]); cerrar('risco', [1.7, -300], [156, -300]);
// Cresta del este: desde el sureste se llega a la mina cruzando la cueva.
cerrar('risco', [44, -170], [117.2, -170]); cerrar('risco', [125.6, -170], [156, -170]); cerrar('risco', [44, -170], [34, -160]);
// Arboleda cerrada detras de la cabana: la abre el puzzle de los relojes.
cerrar('zarza', [106.5, -80], [107, -86]); cerrar('zarza', [107, -86], [119, -86]); cerrar('zarza', [119, -86], [119, -70]); cerrar('zarza', [119, -70], [107, -70]); cerrar('zarza', [107, -70], [106.5, -76]);

/** Todos los objetos con colision propia, menos los arboles. */
export const OBJETOS: Colocado[] = [...lugares, ...muros];

// ---------- vegetacion y rocas ----------
const RADIO: Partial<Record<PropName, number>> = {};
for (const n of ['pino_alto', 'pino_joven', 'pino_muerto', 'roble_viejo', 'abedul', 'roca_grande', 'roca_media', 'tocon'] as PropName[]) {
  RADIO[n] = Math.max(...PROP_INFO[n].colisiones.map((c) => (c.tipo === 'circulo' ? Math.hypot(c.x, c.z) + c.r : Math.hypot(Math.max(-c.x0, c.x1), Math.max(-c.z0, c.z1)))), 0.3);
}
const CERCA = new Map<number, Colocado[]>();
function lejosDeObjetos(x: number, z: number, margen: number): boolean {
  if (x > -17 && x < 17 && z > -15 && z < 43) return false;
  if (x > 74 && x < 118 && z > -250 && z < -208) return false; // la mina
  if (CERCA.size === 0) for (const o of OBJETOS) {
    const i = Math.floor(o.x / 16), j = Math.floor(o.z / 16);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const k = (i + a) * 1000 + j + b, l = CERCA.get(k);
      if (l) l.push(o); else CERCA.set(k, [o]);
    }
  }
  for (const o of CERCA.get(Math.floor(x / 16) * 1000 + Math.floor(z / 16)) ?? []) {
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
  const punto = (): [number, number] => [MAPA.x0 + 5 + R() * 310, MAPA.z0 + 5 + R() * 390];
  const seco = (x: number, z: number, m: number): boolean => enLago(x, z) < -0.07 && (x < ARROYO.x0 || Math.abs(z - arroyoZ(x)) > ARROYO.ancho / 2 + m);

  for (let k = 0; k < 150000 && rocas.length < 330; k++) {
    const [x, z] = punto(), prop: PropName = R() < 0.35 ? 'roca_grande' : R() < 0.75 ? 'roca_media' : 'tocon';
    const e = 0.85 + R() * 0.4, r = (RADIO[prop] as number) * e;
    if (distanciaSendero(x, z) < r + 0.9 || !seco(x, z, r) || !lejosDeObjetos(x, z, r + 1) || !libre(x, z, r + 1.2)) continue;
    poner(rocas, prop, x, z, e, r, true);
  }
  for (let k = 0; k < 400000 && arboles.length < 2900; k++) {
    const [x, z] = punto(), d = distanciaSendero(x, z);
    // Mas denso lejos del sendero, con claros naturales.
    const claro = Math.sin(x * 0.09 + 1.3) * Math.cos(z * 0.083);
    if (d < 1.1 || R() > 0.35 + suave(1, 12, d) * 0.65 || (claro > 0.72 && R() < 0.85)) continue;
    const norte = suave(-120, -290, z), agua = !seco(x, z, 9), q = R();
    const prop: PropName = agua && q < 0.55 ? 'abedul' : q < 0.12 + norte * 0.4 ? 'pino_muerto' : q < 0.62 + norte * 0.16 ? 'pino_alto' : q < 0.86 ? 'pino_joven' : 'roble_viejo';
    const e = 0.82 + R() * 0.5, r = (RADIO[prop] as number) * e;
    const sep = prop === 'roble_viejo' ? 3 : 1.75;
    if (!seco(x, z, 0.8) || !lejosDeObjetos(x, z, 0.9) || !libre(x, z, sep)) continue;
    poner(arboles, prop, x, z, e, r, true);
  }
  for (let k = 0; k < 200000 && plantas.length < 4200; k++) {
    const [x, z] = punto(), d = distanciaSendero(x, z), q = R();
    if (d < 0.2 || (d > 14 && R() < 0.6) || !seco(x, z, 0.2) || !lejosDeObjetos(x, z, 0.5)) continue;
    const norte = suave(-120, -290, z);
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
const suelo = (x: number, z: number): { x: number; y: number; z: number } => ({ x, y: terreno(x, z), z });

export const INICIO = { ...puntoDe('piscina', 'inicio_1'), yaw: Math.PI };
export const PORTAL = puntoDe('ruina_portal', 'portal_1');
export const LLAVE = puntoDe('casa', 'llave_1');
export const CORAZONES = ['corazon_lago', 'corazon_cabana', 'corazon_mina'] as const;

/** Donde se recogen las pilas y el bate. */
export const RECOGIBLES: { id: string; kind: 'battery' | 'bat'; x: number; y: number; z: number }[] = [
  ...([['casa', 'botin_2'], ['casa', 'botin_5'], ['gigante', 'botin_1'], ['gigante_2', 'botin_1'], ['carpa_1', 'botin_1'], ['carpa_3', 'botin_1'], ['radio', 'botin_1'],
    ['cabana', 'botin_1'], ['cabana', 'botin_3'], ['guardabosques', 'botin_1'], ['aserradero', 'botin_1'], ['aserradero', 'botin_2'], ['cueva', 'secreto_1'], ['torre', 'vigia'], ['mina', 'botin_1'], ['mina', 'botin_3']] as [string, string][])
    .map(([o, p], i) => ({ id: `pila_${i + 1}`, kind: 'battery' as const, ...puntoDe(o, p) })),
  ...([[-10, -38], [-46, -68], [-74, -108], [6, -100], [80, -104], [118, -194], [-60, -194], [-34, -266], [34, -270], [20, -201]] as [number, number][])
    .map(([x, z], i) => ({ id: `pila_sendero_${i + 1}`, kind: 'battery' as const, ...suelo(x, z) })),
  { id: 'arma_bate', kind: 'bat', ...puntoDe('cabana', 'bate_1') },
];
export const WALKIE = puntoDe('carpa_2', 'botin_1');

export const PUNTOS_CONTROL: { id: string; titulo: string; x: number; z: number; radio: number }[] = [
  { id: 'cp_piscina', titulo: 'La piscina vacía', x: 0, z: 30, radio: 0 },
  { id: 'cp_jardin', titulo: 'Fuera de la casa', x: -2, z: -19, radio: 4 },
  { id: 'cp_claro', titulo: 'El claro', x: 4, z: -62, radio: 5 },
  { id: 'cp_lago', titulo: 'El lago', x: -71, z: -132, radio: 4 },
  { id: 'cp_cabana', titulo: 'La cabaña', x: 85, z: -78, radio: 4 },
  { id: 'cp_puente', titulo: 'Al otro lado del arroyo', x: 2, z: -164, radio: 5 },
  { id: 'cp_mina', titulo: 'La mina', x: 96, z: -207, radio: 4 },
  { id: 'cp_barrera', titulo: 'La barrera de raíces', x: 0, z: -288, radio: 5 },
];

/** Enemigos del bosque. ruta: puntos de patrulla. */
export const ENEMIGOS: { id: string; tipo: 'stalker' | 'runner' | 'phantom'; ruta: [number, number][] }[] = [
  { id: 'lobo_campamento_1', tipo: 'runner', ruta: [[-52, -58], [-60, -84], [-46, -74]] },
  { id: 'lobo_campamento_2', tipo: 'runner', ruta: [[-84, -70], [-86, -88], [-74, -86]] },
  { id: 'fantasma_lago', tipo: 'phantom', ruta: [[-68, -120], [-66, -150], [-68, -176]] },
  { id: 'demonio_lago', tipo: 'stalker', ruta: [[-60, -196], [-72, -180], [-84, -200]] },
  { id: 'demonio_cabana', tipo: 'stalker', ruta: [[86, -66], [84, -90], [98, -89], [100, -68]] },
  { id: 'lobo_radio', tipo: 'runner', ruta: [[30, -92], [46, -96], [48, -112]] },
  { id: 'lobo_arroyo', tipo: 'runner', ruta: [[12, -125], [-7, -128], [8, -116]] },
  { id: 'fantasma_cueva', tipo: 'phantom', ruta: [[120, -150], [120, -190]] },
  { id: 'demonio_mina', tipo: 'stalker', ruta: [[87, -202], [109, -206], [98, -201]] },
  { id: 'fantasma_mina', tipo: 'phantom', ruta: [[91, -230], [105, -224], [102, -238]] },
  { id: 'lobo_torre_1', tipo: 'runner', ruta: [[-24, -196], [-46, -196], [-30, -214]] },
  { id: 'lobo_torre_2', tipo: 'runner', ruta: [[-16, -206], [-26, -222], [-14, -216]] },
  { id: 'demonio_aserradero', tipo: 'stalker', ruta: [[-60, -234], [-69, -237], [-60, -252], [-48, -242]] },
  { id: 'fantasma_cementerio', tipo: 'phantom', ruta: [[40, -254], [59, -262], [44, -272]] },
  { id: 'lobo_norte_1', tipo: 'runner', ruta: [[14, -248], [22, -262], [6, -256]] },
  { id: 'lobo_norte_2', tipo: 'runner', ruta: [[-20, -276], [-30, -262], [-12, -260]] },
  { id: 'guardian', tipo: 'stalker', ruta: [[-6, -314], [6, -314], [6, -333], [-6, -333]] },
];
/** Recorrido del demonio que entra a la casa durante el apagon (planta baja) y sale por la puerta de la piscina. */
export const RUTA_DEMONIO_CASA: [number, number][] = [
  [-2.8, 13], [-2.8, 8.4], [-2.8, 5.6], [-4.7, 4], [-1.3, 4.6], [-1.3, 0.4], [0.1, 0.25], [2.4, 0.25], [4.6, 1.4], [2.4, 0.25], [0.1, 0.25], [-1.3, 0.4], [-1.3, 4.6], [-2.8, 5.6], [-2.8, 8.4], [-2.8, 13],
];

/** Lugares para saltar en las pruebas. yaw es cameraYaw (0 mira al norte, -z). */
export const PUNTOS_PRUEBA: { tecla: number; titulo: string; x: number; y: number; z: number; cameraYaw: number }[] = [
  { tecla: 1, titulo: 'Piscina vacía', x: INICIO.x, y: INICIO.y, z: INICIO.z, cameraYaw: 0 },
  { tecla: 2, titulo: 'Segundo piso', ...puntoDe('casa', 'segundo_piso_1'), cameraYaw: 0 },
  { tecla: 3, titulo: 'El claro', ...suelo(4, -56), cameraYaw: 0 },
  { tecla: 4, titulo: 'Campamento', ...suelo(-60, -73), cameraYaw: Math.PI / 2 },
  { tecla: 5, titulo: 'Lago', ...suelo(-70, -138), cameraYaw: Math.PI / 2 },
  { tecla: 6, titulo: 'Cabaña', ...suelo(84, -78), cameraYaw: -Math.PI / 2 },
  { tecla: 7, titulo: 'Mina', ...suelo(96, -204), cameraYaw: 0 },
  { tecla: 8, titulo: 'Torre de radio', ...suelo(-33, -201), cameraYaw: 0 },
  { tecla: 9, titulo: 'Barrera y portal', ...suelo(0, -290), cameraYaw: 0 },
];

// ---------- mundo ----------
/**
 * Crea las colisiones de UNA partida. En el servidor, cada sala necesita su propio objeto "lago":
 * al poner lago.bajo = true cambia solo esa partida.
 */
export function crearColisiones(v: Vegetacion, lago: EstadoLago = { bajo: false }): WorldCollision {
  const w = new WorldCollision(terreno, (x, z) => prohibido(x, z, lago));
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
  w.activar('corazon_mina', false); // esta dentro del receptor, que ya tiene colision
  return w;
}
