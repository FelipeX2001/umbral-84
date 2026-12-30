// No Maúlles: el idioma de los gatos. La voz dice quien es; el ritmo dice que quiere decir.
export type Maullido = 'ven' | 'si' | 'no' | 'peligro';

export interface InfoMaullido { id: Maullido; nombre: string; ritmo: string; /** metros a los que lo oye un monstruo */ ruido: number }
export const MAULLIDOS: readonly InfoMaullido[] = [
  { id: 'ven', nombre: 'Ven', ritmo: 'Uno largo', ruido: 20 },
  { id: 'si', nombre: 'Sí', ritmo: 'Dos cortos', ruido: 9 },
  { id: 'no', nombre: 'No', ritmo: 'Uno corto que baja', ruido: 9 },
  { id: 'peligro', nombre: 'Peligro', ritmo: 'Tres rápidos', ruido: 24 },
];
export const RUIDO_MAULLIDO = Object.fromEntries(MAULLIDOS.map((m) => [m.id, m.ruido])) as Record<Maullido, number>;
export const esMaullido = (v: unknown): v is Maullido => MAULLIDOS.some((m) => m.id === v);
/** segundos entre un maullido y el siguiente */
export const PAUSA_MAULLIDO = 0.85;
