export type CatModelId =
  | 'gato_naranja'
  | 'gato_gris'
  | 'gato_blanco'
  | 'gato_crema'
  | 'gato_atigrado';

export interface CatProfile {
  id: CatModelId;
  name: string;
  accentHex: string;
  tagline: string;
}

/**
 * Single source of truth for playable cat characters.
 * All 5 cats share identical gameplay statistics.
 */
export const CAT_ROSTER: readonly CatProfile[] = [
  {
    id: 'gato_naranja',
    name: 'Gato naranja',
    accentHex: '#f59e0b',
    tagline: 'Primero salta, después piensa.',
  },
  {
    id: 'gato_gris',
    name: 'Gato gris',
    accentHex: '#7aa2d6',
    tagline: 'No le teme a la oscuridad. Eso dice.',
  },
  {
    id: 'gato_blanco',
    name: 'Gato blanco',
    accentHex: '#f6c945',
    tagline: 'Escucha lo que los demás no oyen.',
  },
  {
    id: 'gato_crema',
    name: 'Gato crema',
    accentHex: '#2dd4bf',
    tagline: 'Nadie conoce mejor esa piscina.',
  },
  {
    id: 'gato_atigrado',
    name: 'Gato atigrado',
    accentHex: '#f2b81f',
    tagline: 'Siempre encuentra otro camino.',
  },
] as const;

export const DEFAULT_PLAYER_CAT: CatModelId = 'gato_naranja';

const CAT_ID_SET = new Set<string>(CAT_ROSTER.map((c) => c.id));

export function isCatModelId(value: unknown): value is CatModelId {
  return typeof value === 'string' && CAT_ID_SET.has(value);
}

export function getCatProfile(id: CatModelId): CatProfile {
  return CAT_ROSTER.find((c) => c.id === id) ?? CAT_ROSTER[0];
}

/**
 * La compañía es el gris, o el naranja si se eligió el gris.
 */
export function getAllyCatId(playerCatId: CatModelId): CatModelId {
  return playerCatId === 'gato_gris' ? 'gato_naranja' : 'gato_gris';
}
