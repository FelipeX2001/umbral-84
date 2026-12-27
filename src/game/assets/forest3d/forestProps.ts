// Umbral 84: catalogo del bosque y la casa de la piscina (68 modelos).
// 1 unidad = 1 m, Y arriba, frente hacia +Z, origen en el centro sobre el suelo.
// Este archivo es liviano. Cada grupo de modelos se descarga solo cuando se pide.

export const PROP_GROUPS = {
  arboles: ['pino_alto', 'pino_joven', 'pino_muerto', 'roble_viejo', 'abedul'],
  detalles: ['arbol_arco', 'arbol_gigante', 'tronco_caido', 'tronco_hueco', 'raiz_arco', 'raiz_muro', 'corazon_raiz', 'capullo', 'puente_troncos', 'portal_ruina', 'carpa', 'muelle', 'bote', 'pozo', 'columpio_llanta', 'letrero_sendero', 'cerca_rota', 'farol_camino', 'fogata', 'mina'],
  suelo: ['tocon', 'arbusto', 'helecho', 'pasto_alto', 'hongos', 'zarza', 'roca_grande', 'roca_media', 'risco'],
  lugares: ['cueva', 'cabana', 'caseta_radio', 'torre_vigia'],
  casa: ['casa_piscina', 'piscina_umbral', 'silla_piscina'],
  ruina: ['casa_ruina'],
  puzzles: ['torre_radio', 'pieza_plato', 'pieza_varilla', 'pieza_bobina', 'valvula', 'compuerta', 'plataforma_lago', 'reloj_pie', 'reloj_pared', 'reloj_estacion', 'cristal_giratorio', 'lampara_mina', 'receptor_luz', 'vagoneta', 'riel', 'marco_mina', 'camara_poste', 'alarma_poste', 'telefono_poste', 'casillero_envio', 'walkie', 'llave', 'aserradero', 'guardabosques', 'letrero_norte', 'tumba'],
} as const;

export type PropGroup = keyof typeof PROP_GROUPS;
export type PropName = (typeof PROP_GROUPS)[PropGroup][number];
export const PROP_NAMES = Object.values(PROP_GROUPS).flat() as PropName[];

export type Colision =
  | { tipo: 'caja'; x0: number; x1: number; z0: number; z1: number; y0: number; y1: number }
  | { tipo: 'circulo'; x: number; z: number; r: number; y0: number; y1: number };

export type Piso =
  | { tipo: 'plano'; x0: number; x1: number; z0: number; z1: number; y: number }
  | { tipo: 'rampa'; x0: number; x1: number; z0: number; z1: number; eje: 'z'; yEnZ0: number; yEnZ1: number }
  | { tipo: 'rampa'; x0: number; x1: number; z0: number; z1: number; eje: 'x'; yEnX0: number; yEnX1: number };

/** gira: grados. desliza: metros. El nodo viene en su posicion de reposo. */
export interface Articulacion { nodo: string; tipo: 'gira' | 'desliza'; eje: 'x' | 'y' | 'z'; min: number; max: number; reposo: number;
  /** puertas: caja que debe frenar el paso cuando esta cerrada (valor 0) */
  bloqueo?: { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number } }

export interface PropInfo {
  titulo: string;
  /** ancho (x), alto (y), fondo (z) en metros */
  tamano: number[];
  entrable: boolean;
  triangulos: number;
  colisiones: Colision[];
  pisos: Piso[];
  articulaciones: Articulacion[];
  /** nodos que brillan */
  luces: string[];
  /** En metros, espacio local. escondite_N: de pie. agachado_N: maximo 0,80 m de alto. acostado_N: maximo 0,33 m de alto. Tambien botin_N, ventana_N, aparicion_N, usar... */
  puntos: Record<string, number[]>;
  nota: string;
}

type Grupo = { DATA: Record<string, string> };
const FILES: Record<string, () => Promise<Grupo>> = {
  detalles: () => import('./detalles'),
  lugares: () => import('./lugares'),
  casa: () => import('./casa'),
  ruina: () => import('./ruina'),
  puzzles_1: () => import('./puzzles_1'),
  puzzles_2: () => import('./puzzles_2'),
};
const FILE_OF: Partial<Record<PropName, string>> = {
  casa_piscina: 'casa',
  casa_ruina: 'ruina',
  piscina_umbral: 'casa',
  cabana: 'lugares',
  puente_troncos: 'detalles',
  portal_ruina: 'detalles',
  carpa: 'detalles',
  muelle: 'detalles',
  bote: 'detalles',
  pozo: 'detalles',
  caseta_radio: 'lugares',
  columpio_llanta: 'detalles',
  letrero_sendero: 'detalles',
  cerca_rota: 'detalles',
  silla_piscina: 'casa',
  farol_camino: 'detalles',
  torre_radio: 'puzzles_1',
  pieza_plato: 'puzzles_1',
  pieza_varilla: 'puzzles_1',
  pieza_bobina: 'puzzles_1',
  valvula: 'puzzles_1',
  compuerta: 'puzzles_1',
  plataforma_lago: 'puzzles_1',
  reloj_pie: 'puzzles_1',
  reloj_pared: 'puzzles_1',
  reloj_estacion: 'puzzles_1',
  cristal_giratorio: 'puzzles_1',
  lampara_mina: 'puzzles_1',
  receptor_luz: 'puzzles_1',
  vagoneta: 'puzzles_1',
  riel: 'puzzles_1',
  marco_mina: 'puzzles_1',
  camara_poste: 'puzzles_1',
  alarma_poste: 'puzzles_1',
  telefono_poste: 'puzzles_1',
  casillero_envio: 'puzzles_1',
  walkie: 'puzzles_1',
  llave: 'puzzles_1',
  aserradero: 'puzzles_1',
  guardabosques: 'puzzles_1',
  letrero_norte: 'puzzles_2',
  tumba: 'puzzles_2',
  torre_vigia: 'lugares',
  fogata: 'detalles',
};

/** Modelos con texturas naturales: no salen de aqui, sino de naturaleza.ts. */
export const NATURALES = ['pino_alto', 'pino_joven', 'pino_muerto', 'roble_viejo', 'abedul', 'arbol_arco', 'arbol_gigante', 'tronco_caido', 'tronco_hueco', 'tocon', 'arbusto', 'helecho', 'pasto_alto', 'hongos', 'zarza', 'raiz_arco', 'raiz_muro', 'corazon_raiz', 'capullo', 'roca_grande', 'roca_media', 'risco', 'cueva', 'mina'] as const satisfies readonly PropName[];

/** Devuelve el GLB, listo para GLTFLoader.parseAsync(buffer, ''). No sirve para los NATURALES. */
export async function getPropBuffer(name: PropName): Promise<ArrayBuffer> {
  const archivo = FILE_OF[name];
  if (!archivo) throw new Error(name + ' es un modelo natural: usar getNaturalezaBuffer() de naturaleza.ts');
  const { DATA } = await FILES[archivo]();
  const bin = atob(DATA[name]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

interface NodoMovil {
  rotation: { set(x: number, y: number, z: number): unknown };
  position: { x: number; y: number; z: number };
  userData: Record<string, unknown>;
}

/** Mueve una puerta, tapa o palanca a un valor absoluto (grados o metros), dentro de sus limites. */
export function moverArticulacion(nodo: NodoMovil, art: Articulacion, valor: number): void {
  const v = Math.min(art.max, Math.max(art.min, valor));
  if (art.tipo === 'gira') {
    const a = (v * Math.PI) / 180;
    nodo.rotation.set(art.eje === 'x' ? a : 0, art.eje === 'y' ? a : 0, art.eje === 'z' ? a : 0);
    return;
  }
  if (typeof nodo.userData.cero !== 'number') nodo.userData.cero = nodo.position[art.eje] - art.reposo;
  nodo.position[art.eje] = (nodo.userData.cero as number) + v;
}
