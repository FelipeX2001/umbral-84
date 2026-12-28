// Umbral 84: catalogo del pueblo de Valdeluna (98 modelos).
// 1 unidad = 1 m, Y arriba, frente hacia +Z, origen en el centro sobre el suelo.
// Este archivo es liviano. Cada grupo de modelos se descarga solo cuando se pide.

export const PROP_GROUPS = {
  exterior: ['banca', 'buzon', 'hidrante', 'caneca', 'bicicleta', 'columpio', 'cerca', 'barricada', 'letrero', 'contenedor', 'poste', 'semaforo', 'cabina', 'tanque', 'fuente', 'estatua_gato', 'quiosco', 'rodadero', 'cancha_aro', 'parada_bus', 'mesa_picnic', 'arbol_seco_plaza', 'invernadero', 'torre_radio', 'torre_vigia', 'muro_ladrillo', 'reja', 'porton', 'tumba_lapida', 'tumba_cruz', 'tumba_obelisco'],
  refugio: ['planta', 'refugio_base', 'generador', 'fogata', 'barril_fuego', 'mesa_trabajo', 'cama', 'cofre', 'estante', 'nevera', 'casillero', 'caja_madera', 'tablones', 'radio', 'reflector', 'recolector_agua', 'huerta', 'paca_paja', 'sacos_paja', 'monton_paja'],
  objetos: ['fusible', 'lata_comida', 'botella_agua', 'botiquin', 'bidon', 'madera', 'chatarra', 'bateria', 'linterna_suelta'],
  edificios: ['cine', 'tienda', 'casa', 'gasolinera', 'barberia', 'supermercado', 'iglesia', 'colegio', 'alcaldia', 'estacion_bomberos', 'biblioteca', 'granero', 'motel', 'clinica', 'taller', 'farmacia', 'panaderia', 'ferreteria', 'restaurante', 'videoclub', 'casa_baja', 'casa_angosta', 'casa_rodante'],
  vehiculos: ['sedan', 'camioneta', 'bus', 'taxi', 'ambulancia', 'camion', 'tractor', 'van'],
  calles: ['calle_recta', 'calle_curva', 'calle_t', 'calle_cruce', 'calle_final', 'calle_rota', 'puente'],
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
  exterior_1: () => import('./exterior_1'),
  exterior_2: () => import('./exterior_2'),
  refugio_1: () => import('./refugio_1'),
  refugio_2: () => import('./refugio_2'),
  objetos: () => import('./objetos'),
  edificios_1: () => import('./edificios_1'),
  edificios_2: () => import('./edificios_2'),
  edificios_3: () => import('./edificios_3'),
  edificios_4: () => import('./edificios_4'),
  edificios_5: () => import('./edificios_5'),
  edificios_6: () => import('./edificios_6'),
  edificios_7: () => import('./edificios_7'),
  vehiculos: () => import('./vehiculos'),
  calles: () => import('./calles'),
};
const FILE_OF: Record<PropName, string> = {
  banca: 'exterior_1',
  buzon: 'exterior_1',
  hidrante: 'exterior_1',
  caneca: 'exterior_1',
  bicicleta: 'exterior_1',
  columpio: 'exterior_1',
  cerca: 'exterior_1',
  barricada: 'exterior_1',
  letrero: 'exterior_1',
  contenedor: 'exterior_1',
  poste: 'exterior_1',
  semaforo: 'exterior_1',
  cabina: 'exterior_1',
  tanque: 'exterior_1',
  planta: 'refugio_1',
  fusible: 'objetos',
  cine: 'edificios_1',
  tienda: 'edificios_1',
  casa: 'edificios_1',
  gasolinera: 'edificios_1',
  sedan: 'vehiculos',
  camioneta: 'vehiculos',
  bus: 'vehiculos',
  calle_recta: 'calles',
  calle_curva: 'calles',
  calle_t: 'calles',
  calle_cruce: 'calles',
  calle_final: 'calles',
  calle_rota: 'calles',
  puente: 'calles',
  fuente: 'exterior_1',
  estatua_gato: 'exterior_1',
  quiosco: 'exterior_2',
  rodadero: 'exterior_2',
  cancha_aro: 'exterior_2',
  parada_bus: 'exterior_2',
  mesa_picnic: 'exterior_2',
  arbol_seco_plaza: 'exterior_2',
  invernadero: 'exterior_2',
  torre_radio: 'exterior_2',
  torre_vigia: 'exterior_2',
  muro_ladrillo: 'exterior_2',
  reja: 'exterior_2',
  porton: 'exterior_2',
  tumba_lapida: 'exterior_2',
  tumba_cruz: 'exterior_2',
  tumba_obelisco: 'exterior_2',
  taxi: 'vehiculos',
  ambulancia: 'vehiculos',
  camion: 'vehiculos',
  tractor: 'vehiculos',
  van: 'vehiculos',
  refugio_base: 'refugio_1',
  generador: 'refugio_1',
  fogata: 'refugio_1',
  barril_fuego: 'refugio_1',
  mesa_trabajo: 'refugio_1',
  cama: 'refugio_1',
  cofre: 'refugio_1',
  estante: 'refugio_1',
  nevera: 'refugio_1',
  casillero: 'refugio_1',
  caja_madera: 'refugio_1',
  tablones: 'refugio_2',
  radio: 'refugio_2',
  reflector: 'refugio_2',
  recolector_agua: 'refugio_2',
  huerta: 'refugio_2',
  lata_comida: 'objetos',
  botella_agua: 'objetos',
  botiquin: 'objetos',
  bidon: 'objetos',
  madera: 'objetos',
  chatarra: 'objetos',
  bateria: 'objetos',
  linterna_suelta: 'objetos',
  paca_paja: 'refugio_2',
  sacos_paja: 'refugio_2',
  monton_paja: 'refugio_2',
  barberia: 'edificios_1',
  supermercado: 'edificios_2',
  iglesia: 'edificios_2',
  colegio: 'edificios_3',
  alcaldia: 'edificios_4',
  estacion_bomberos: 'edificios_4',
  biblioteca: 'edificios_5',
  granero: 'edificios_5',
  motel: 'edificios_5',
  clinica: 'edificios_6',
  taller: 'edificios_6',
  farmacia: 'edificios_6',
  panaderia: 'edificios_6',
  ferreteria: 'edificios_6',
  restaurante: 'edificios_6',
  videoclub: 'edificios_7',
  casa_baja: 'edificios_7',
  casa_angosta: 'edificios_7',
  casa_rodante: 'edificios_7',
};

/** Devuelve el GLB, listo para GLTFLoader.parseAsync(buffer, ''). */
export async function getPropBuffer(name: PropName): Promise<ArrayBuffer> {
  const { DATA } = await FILES[FILE_OF[name]]();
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
