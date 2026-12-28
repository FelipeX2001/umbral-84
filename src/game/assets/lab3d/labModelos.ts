// Umbral 84: modelos del laboratorio. GLB listo para GLTFLoader.parseAsync(buffer, ''). Se descargan solo al pedirlos.
//   edificio: un nodo por sala con el mismo id de SALAS, mas "<sala>__techo", fachada_*, cubierta y terreno. Atributo _luz: ver labLuz.ts
//   props: por pieza, "<pieza>__fijo" es la parte quieta y "<pieza>.<parte>" cada parte que se mueve, con su origen en la bisagra
//   guardian: SkinnedMesh con clips reposo, acechar, caminar, correr, aullar, zarpazo, morder, aturdido, derrota y nodos nucleo_1 a nucleo_4. Clonar con SkeletonUtils
export type ModeloLab = 'edificio' | 'props' | 'guardian';
const PARTES: Record<ModeloLab, (() => Promise<{ DATA: string }>)[]> = {
  edificio: [() => import('./edificio_1'), () => import('./edificio_2'), () => import('./edificio_3'), () => import('./edificio_4'), () => import('./edificio_5')],
  props: [() => import('./props_1'), () => import('./props_2')],
  guardian: [() => import('./guardian_1'), () => import('./guardian_2')],
};
export async function getLabBuffer(modelo: ModeloLab): Promise<ArrayBuffer> {
  const partes = await Promise.all(PARTES[modelo].map((p) => p()));
  const binario = atob(partes.map((p) => p.DATA).join(''));
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
