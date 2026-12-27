// Umbral 84: objetos para usar. Un solo GLB con un nodo raiz por objeto. En metros, frente hacia +Z.
// Agarre: punto por donde lo sostiene la pata, en el espacio del objeto.
export type ItemName = 'walkie' | 'bengala' | 'frasco' | 'raton_cuerda' | 'botiquin' | 'mochila';
export interface ItemInfo { titulo: string; agarre: [number, number, number]; nota: string }
export const ITEM_INFO: Record<ItemName, ItemInfo> = {
  walkie: { titulo: 'Walkie-talkie', agarre: [0, 0.06, 0], nota: 'walkie_boton: position.x +0.003 al hablar. walkie_senal: visible cuando alguien habla.' },
  bengala: { titulo: 'Bengala de mano', agarre: [0, 0.07, 0], nota: 'Apagada: bengala_llama oculta. Encendida: bengala_tapa oculta y bengala_llama visible, girando y cambiando de escala.' },
  frasco: { titulo: 'Frasco de luciérnagas', agarre: [0, 0.08, 0.06], nota: 'luciernaga_1 a luciernaga_9 flotan dentro. Al soltarlas, frasco_tapa se oculta y suben.' },
  raton_cuerda: { titulo: 'Ratón de cuerda', agarre: [0, 0.03, 0], nota: 'Avanza hacia +Z. raton_llave gira en y; raton_rueda_1 a 4 en x (radio 0.0125 m); raton_cola oscila en y.' },
  botiquin: { titulo: 'Botiquín', agarre: [0, 0.045, 0.12], nota: 'botiquin_tapa: rotation.x de 0 cerrada a -1.85 abierta.' },
  mochila: { titulo: 'Mochila', agarre: [0, 0.2, -0.1], nota: 'El lado -Z va contra el lomo. mochila_tapa: rotation.x de 0 a -1.9.' },
};
/** GLB listo para GLTFLoader.parseAsync. */
export async function getObjetosBuffer(): Promise<ArrayBuffer> {
  return abrir((await import('./objetosDatos')).DATA);
}
async function abrir(texto: string): Promise<ArrayBuffer> {
  const binario = atob(texto);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
