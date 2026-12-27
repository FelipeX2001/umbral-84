// Vegetacion, rocas y raices con texturas de hojas, corteza y piedra.
// Un solo GLB: cada modelo es un nodo hijo de la escena con el nombre de su PropName.
// Los 5 arboles tienen ademas una version liviana para lejos: 'pino_alto_lejos', etc.
// Las texturas se comparten entre todos los modelos: no clonar los materiales.

type Parte = { PARTE: string };
const PARTES: (() => Promise<Parte>)[] = [
  () => import('./naturaleza_1'),
  () => import('./naturaleza_2'),
  () => import('./naturaleza_3'),
  () => import('./naturaleza_4'),
  () => import('./naturaleza_5'),
  () => import('./naturaleza_6'),
  () => import('./naturaleza_7'),
  () => import('./naturaleza_8'),
  () => import('./naturaleza_9'),
  () => import('./naturaleza_10'),
  () => import('./naturaleza_11'),
  () => import('./naturaleza_12'),
  () => import('./naturaleza_13'),
  () => import('./naturaleza_14'),
];

export const CON_VERSION_LEJOS = ['pino_alto', 'pino_joven', 'pino_muerto', 'roble_viejo', 'abedul'] as const;

/** GLB con todos los modelos naturales, listo para GLTFLoader.parseAsync(buffer, ''). Pedirlo una sola vez. */
export async function getNaturalezaBuffer(): Promise<ArrayBuffer> {
  const texto = (await Promise.all(PARTES.map((f) => f()))).map((p) => p.PARTE).join('');
  const bin = atob(texto);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

interface Sombreador { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string }
interface MaterialHoja {
  name: string;
  onBeforeCompile: (s: Sombreador, r: never) => void;
  customProgramCacheKey: () => string;
  needsUpdate: boolean;
}

/** Sumar el tiempo en segundos en cada cuadro. Con prefers-reduced-motion, dejarlo quieto. */
export const VIENTO: { tiempo: { value: number }; fuerza: { value: number } } = { tiempo: { value: 0 }, fuerza: { value: 1 } };

/**
 * Prepara el material 'follaje': las dos caras de cada hoja reciben la misma luz (si no, la mitad
 * se ve negra) y las ramas se mecen con el viento. Funciona con Mesh y con InstancedMesh.
 */
export function prepararFollaje(m: MaterialHoja): void {
  m.onBeforeCompile = (s) => {
    s.uniforms.uTiempo = VIENTO.tiempo;
    s.uniforms.uFuerza = VIENTO.fuerza;
    s.vertexShader = 'uniform float uTiempo;\nuniform float uFuerza;\n' + s.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        vec3 raizHoja = vec3(0.0);
        #ifdef USE_INSTANCING
          raizHoja = instanceMatrix[3].xyz;
        #endif
        float mece = uFuerza * min(1.0, length(position.xz) * 0.5 + 0.1) * clamp(position.y * 0.2, 0.0, 1.4);
        transformed.x += mece * 0.07 * sin(uTiempo * 1.3 + raizHoja.x * 0.6 + raizHoja.z * 0.4);
        transformed.z += mece * 0.07 * cos(uTiempo * 1.1 + raizHoja.z * 0.7);
        transformed.y += mece * 0.02 * sin(uTiempo * 2.1 + position.x * 3.0 + position.z * 2.0);
      }`,
    );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n  normal = normalize(vNormal);',
    );
  };
  m.customProgramCacheKey = () => 'follaje-umbral';
  m.needsUpdate = true;
}
