// Modelos 3D guardados como texto. No editar los archivos de datos.
import { demonio } from './demonio';
import { fantasma } from './fantasma';
import { gato_atigrado } from './gato_atigrado';
import { gato_blanco } from './gato_blanco';
import { gato_crema } from './gato_crema';
import { gato_gris } from './gato_gris';
import { gato_naranja } from './gato_naranja';
import { lobo } from './lobo';

const MODEL_DATA = {
  demonio,
  fantasma,
  gato_atigrado,
  gato_blanco,
  gato_crema,
  gato_gris,
  gato_naranja,
  lobo,
} as const;

export type ModelName = keyof typeof MODEL_DATA;

export const MODEL_NAMES = Object.keys(MODEL_DATA) as ModelName[];

/** Devuelve el GLB original, listo para GLTFLoader.parseAsync(buffer, ''). */
export async function getModelBuffer(name: ModelName): Promise<ArrayBuffer> {
  const binary = atob(MODEL_DATA[name]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}
