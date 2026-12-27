// Umbral 84: sala de control del capturado. Interior de 10 x 8 x 3,4 m, centro en el origen, en metros.
// Norte (-Z): pantallas y consolas. Sur (+Z): puerta y casillero. Este (+X): ventana al pasillo. Oeste (-X): buzon y relojes.
// SALA_INFO usa el formato de PROP_INFO del bosque y sirve para WorldCollision.agregar.
import type { InfoColision } from '../forest3d/worldCollision';

interface PuertaSala {
  nodo: string; tipo: 'gira' | 'desliza'; eje: 'x' | 'y' | 'z'; min: number; max: number; reposo: number;
  bloqueo: { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number };
}
export const SALA_INFO: Omit<InfoColision, 'articulaciones'> & { articulaciones: PuertaSala[]; puntos: Record<string, [number, number, number]> } = {
  colisiones: [
    { tipo: 'caja', x0: -5.3, x1: 5.3, z0: -4.3, z1: -4, y0: 0, y1: 3.4 },
    { tipo: 'caja', x0: -5.3, x1: -5, z0: -4, z1: 4, y0: 0, y1: 3.4 },
    { tipo: 'caja', x0: 5, x1: 5.3, z0: -4, z1: 4, y0: 0, y1: 3.4 },
    { tipo: 'caja', x0: -5.3, x1: 2.54, z0: 4, z1: 4.3, y0: 0, y1: 3.4 },
    { tipo: 'caja', x0: 4.06, x1: 5.3, z0: 4, z1: 4.3, y0: 0, y1: 3.4 },
    { tipo: 'caja', x0: -3.35, x1: 3.35, z0: -4, z1: -3.5, y0: 0, y1: 3 },
    { tipo: 'caja', x0: -1.5, x1: 1.5, z0: -1.95, z1: -1.1, y0: 0, y1: 1.05 },
    { tipo: 'caja', x0: -3.296, x1: -2.496, z0: -0.111, z1: 0.689, y0: 0, y1: 1.05 },
    { tipo: 'caja', x0: -3.073, x1: -2.273, z0: -0.531, z1: 0.269, y0: 0, y1: 1.05 },
    { tipo: 'caja', x0: -2.85, x1: -2.05, z0: -0.95, z1: -0.15, y0: 0, y1: 1.05 },
    { tipo: 'caja', x0: -2.627, x1: -1.827, z0: -1.369, z1: -0.569, y0: 0, y1: 1.05 },
    { tipo: 'caja', x0: -2.404, x1: -1.604, z0: -1.789, z1: -0.989, y0: 0, y1: 1.05 },
    { tipo: 'caja', x0: 1.604, x1: 2.404, z0: -1.789, z1: -0.989, y0: 0, y1: 1.05 },
    { tipo: 'caja', x0: 1.827, x1: 2.627, z0: -1.369, z1: -0.569, y0: 0, y1: 1.05 },
    { tipo: 'caja', x0: 2.05, x1: 2.85, z0: -0.95, z1: -0.15, y0: 0, y1: 1.05 },
    { tipo: 'caja', x0: 2.273, x1: 3.073, z0: -0.531, z1: 0.269, y0: 0, y1: 1.05 },
    { tipo: 'caja', x0: 2.496, x1: 3.296, z0: -0.111, z1: 0.689, y0: 0, y1: 1.05 },
    { tipo: 'caja', x0: -0.7, x1: 0.7, z0: 0.57, z1: 1.53, y0: 0.6, y1: 0.68 },
    { tipo: 'caja', x0: -4.96, x1: -4.36, z0: 2.15, z1: 2.95, y0: 0, y1: 1.6 },
    { tipo: 'caja', x0: -4.9, x1: -4.1, z0: -3.65, z1: -2.75, y0: 0, y1: 2.1 },
    { tipo: 'caja', x0: 4.1, x1: 4.9, z0: -3.65, z1: -2.75, y0: 0, y1: 2.1 },
    { tipo: 'caja', x0: 4.32, x1: 4.92, z0: 2.05, z1: 2.85, y0: 0, y1: 1 },
    { tipo: 'caja', x0: -1.55, x1: -0.55, z0: 3.92, z1: 3.98, y0: 0, y1: 2 },
    { tipo: 'caja', x0: -0.61, x1: -0.55, z0: 3.36, z1: 3.98, y0: 0, y1: 2 },
    { tipo: 'caja', x0: -1.55, x1: -1.49, z0: 3.36, z1: 3.98, y0: 0, y1: 2 },
    { tipo: 'caja', x0: -4.2, x1: -2.2, z0: 3.05, z1: 3.95, y0: 0.42, y1: 0.62 },
    { tipo: 'caja', x0: -4.2, x1: -2.2, z0: 3.05, z1: 3.95, y0: 1.3, y1: 1.5 },
    { tipo: 'caja', x0: 1.89, x1: 2.81, z0: 2.054, z1: 3.046, y0: 0, y1: 0.3 },
    { tipo: 'caja', x0: -0.2, x1: 0.3, z0: 3.34, z1: 3.98, y0: 0, y1: 1.35 },
    { tipo: 'caja', x0: 4.7, x1: 5, z0: 2.95, z1: 3.8, y0: 0, y1: 3 },
  ],
  pisos: [{ tipo: 'plano', x0: -5.3, x1: 5.3, z0: -4.3, z1: 4.3, y: 0 }],
  articulaciones: [
    // la hoja gira hacia afuera por su borde izquierdo
    { nodo: 'puerta_celda', tipo: 'gira', eje: 'y', min: -100, max: 0, reposo: 0, bloqueo: { x0: 2.54, x1: 4.06, z0: 3.95, z1: 4.12, y0: 0, y1: 2.3 } },
  ],
  puntos: {
    inicio: [-2.2, 0, 2.35],
    consola_centro: [0, 0, -0.55],
    consola_izquierda: [-1.65, 0, 0.15],
    consola_derecha: [1.65, 0, 0.15],
    mesa: [0, 0, 1.98],
    telefono: [-4.35, 0, 1.35],
    buzon: [-3.95, 0, 2.45],
    tubos: [4.15, 0, 3.35],
    escondite_1: [-1.05, 0.02, 3.66],
    frente_casillero: [-1.05, 0, 2.85],
    acostado_1: [-3.2, 0.02, 3.5],
    acostado_2: [0, 0.02, 1.05],
    puerta: [3.3, 0, 3.2],
    ventana: [4.4, 0, 0],
    guardian_pasa_a: [6.1, 0, -4],
    guardian_pasa_b: [6.1, 0, 4],
  },
};

/** Lo que se mueve o cambia. eje y rango en grados; los nodos ya vienen inclinados: gira sobre su propio eje. */
export const SALA_NODOS = {
  /** material 'pantalla_N' y 'pantalla_principal': reciben la textura de cada camara */
  pantallas: ['pantalla_1', 'pantalla_2', 'pantalla_3', 'pantalla_4', 'pantalla_5', 'pantalla_6', 'pantalla_7', 'pantalla_8', 'pantalla_9', 'pantalla_10'],
  principal: 'pantalla_principal',
  /** material 'pantalla_tiempo': reloj de la partida */
  tiempo: 'pantalla_tiempo',
  /** boton_camara_1 a 10: bajan 0,01 m en su eje y */
  botonCamara: (n: number): string => `boton_camara_${n}`,
  /** palanca_giro: eje z, de -25 a 25. Gira la camara elegida */
  giro: 'palanca_giro',
  /** interruptor_farol_1 a 6: eje x, de -25 apagado a 25 encendido */
  farol: (n: number): string => `interruptor_farol_${n}`,
  /** disco_telefono: eje y, una vuelta al marcar */
  disco: 'disco_telefono',
  alarmas: ['boton_alarma_1', 'boton_alarma_2'],
  puertas: ['boton_puerta_1', 'boton_puerta_2', 'boton_puerta_3'],
  /** palanca_mina: eje x, de 0 apagada a -75 encendida */
  mina: 'palanca_mina',
  /** aguja_energia: eje y, de 60 vacia a -60 llena. energia_1 a 12: visibles segun la carga */
  aguja: 'aguja_energia',
  energia: (n: number): string => `energia_${n}`,
  /** reloj_1 a 3: _hora y _minuto. Eje z, negativo en el sentido del reloj, 0 a las 12 */
  hora: (n: number): string => `reloj_${n}_hora`,
  minuto: (n: number): string => `reloj_${n}_minuto`,
  /** tubo_golpe_1 a 3: vibran al golpearlos, antes de que haya senal */
  tubo: (n: number): string => `tubo_golpe_${n}`,
  /** tapa_buzon: sube 0,4 m */
  buzon: 'tapa_buzon',
  auricular: 'auricular',
  /** material 'hoja_mapa': recibe el mapa. ficha_marca se mueve sobre la hoja */
  mapa: 'hoja_mapa',
  marca: 'ficha_marca',
  casillero: 'puerta_casillero',
  luces: ['luces_techo', 'luz_mesa'],
} as const;

/** Hoja del mapa sobre la mesa, en metros. Para poner la ficha: x = x + (u - 0.5) * ancho, z = z + (v - 0.5) * alto */
export const HOJA_MESA = { x: -0.22, y: 0.674, z: 1.05, ancho: 0.66, alto: 0.825 };

/** GLB listo para GLTFLoader.parseAsync. */
export async function getSalaBuffer(): Promise<ArrayBuffer> {
  return abrir((await import('./salaDatos')).DATA);
}
async function abrir(texto: string): Promise<ArrayBuffer> {
  const binario = atob(texto);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
