// Umbral 84: monstruos con esqueleto y animaciones. Frente hacia +Z, origen en el suelo, en metros.
// Cada GLB trae un SkinnedMesh y clips con nombre. Para clonar usa SkeletonUtils.clone, NUNCA object.clone(),
// y un THREE.AnimationMixer por cada monstruo.
//   const gltf = await new GLTFLoader().parseAsync(await getMonsterBuffer('lobo'), '');
//   const cuerpo = SkeletonUtils.clone(gltf.scene); const mixer = new THREE.AnimationMixer(cuerpo);
//   mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, 'caminar')).play();

export type MonsterModel = 'demonio' | 'lobo' | 'fantasma' | 'imitador';
export interface MonsterClip {
  /** segundos */
  dura: number;
  /** false: LoopOnce y clampWhenFinished */
  ciclo: boolean;
  /** metros por segundo a los que las patas no patinan. timeScale = velocidad real / velocidad */
  velocidad?: number;
}
export interface MonsterInfo {
  titulo: string; alto: number; radio: number;
  /** instante del golpe dentro del clip 'atacar', de 0 a 1 */
  momentoGolpe: number;
  huesos: number; triangulos: number;
  clips: Record<string, MonsterClip>;
}
export const MONSTER_INFO: Record<MonsterModel, MonsterInfo> = {
  demonio: {
    titulo: 'Demonio', alto: 2.3, radio: 0.5, momentoGolpe: 0.47,
    huesos: 26, triangulos: 39276,
    clips: {
      reposo: { dura: 3.6, ciclo: true },
      acechar: { dura: 2, ciclo: true, velocidad: 0.48 },
      caminar: { dura: 1.35, ciclo: true, velocidad: 0.96 },
      correr: { dura: 0.7, ciclo: true, velocidad: 4.11 },
      rugir: { dura: 2, ciclo: false },
      atacar: { dura: 1.3, ciclo: false },
      aturdido: { dura: 2, ciclo: true },
      bajo_agua: { dura: 3.2, ciclo: true },
      emerger: { dura: 2.4, ciclo: false },
      agarrar: { dura: 1.4, ciclo: false },
    },
  },
  lobo: {
    titulo: 'Lobo', alto: 1.75, radio: 0.45, momentoGolpe: 0.42,
    huesos: 28, triangulos: 24127,
    clips: {
      reposo: { dura: 3.2, ciclo: true },
      olfatear: { dura: 4, ciclo: false },
      acechar: { dura: 1.6, ciclo: true, velocidad: 0.44 },
      caminar: { dura: 1.1, ciclo: true, velocidad: 0.90 },
      correr: { dura: 0.5, ciclo: true, velocidad: 6.05 },
      aullar: { dura: 3.4, ciclo: false },
      atacar: { dura: 0.95, ciclo: false },
      aturdido: { dura: 4, ciclo: false },
    },
  },
  fantasma: {
    titulo: 'El Ahogado', alto: 2.6, radio: 0.4, momentoGolpe: 0.5,
    huesos: 36, triangulos: 21590,
    clips: {
      flotar: { dura: 4, ciclo: true },
      avanzar: { dura: 2.2, ciclo: true },
      aparecer: { dura: 2.2, ciclo: false },
      atacar: { dura: 1.5, ciclo: false },
      aturdido: { dura: 2, ciclo: true },
      disolver: { dura: 1.8, ciclo: false },
    },
  },
  imitador: {
    titulo: 'El Imitador', alto: 2.6, radio: 0.45, momentoGolpe: 0.48,
    huesos: 29, triangulos: 28550,
    clips: {
      disfraz: { dura: 4, ciclo: true },
      imitar: { dura: 1.6, ciclo: false },
      revelar: { dura: 2.8, ciclo: false },
      reposo: { dura: 3.4, ciclo: true },
      acechar: { dura: 1.8, ciclo: true, velocidad: 0.59 },
      correr: { dura: 0.56, ciclo: true, velocidad: 6.51 },
      atacar: { dura: 1.25, ciclo: false },
      aturdido: { dura: 2, ciclo: true },
    },
  },
};

const ARCHIVOS: Record<MonsterModel, () => Promise<{ DATA: string }>> = {
  demonio: () => import('./demonio'),
  lobo: () => import('./lobo'),
  fantasma: () => import('./fantasma'),
  imitador: () => import('./imitador'),
};
/** GLB listo para GLTFLoader.parseAsync. Cada monstruo se descarga solo cuando se pide. */
export async function getMonsterBuffer(nombre: MonsterModel): Promise<ArrayBuffer> {
  return abrir((await ARCHIVOS[nombre]()).DATA);
}
async function abrir(texto: string): Promise<ArrayBuffer> {
  const binario = atob(texto);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
