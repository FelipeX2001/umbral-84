export type CatModelId = 'gato_naranja' | 'gato_gris' | 'gato_blanco' | 'gato_crema';

export interface CatProfile {
  id: CatModelId;
  name: string;
  accentHex: string;
  coatSummary: string;
}

/**
 * Single source of truth for playable cat characters (provisional names).
 * All 4 cats share identical gameplay statistics.
 */
export const CAT_ROSTER: readonly CatProfile[] = [
  {
    id: 'gato_naranja',
    name: 'Mango',
    accentHex: '#f59e0b',
    coatSummary: 'Pelaje naranja',
  },
  {
    id: 'gato_gris',
    name: 'Humo',
    accentHex: '#94a3b8',
    coatSummary: 'Pelaje gris',
  },
  {
    id: 'gato_blanco',
    name: 'Coco',
    accentHex: '#e2e8f0',
    coatSummary: 'Pelaje blanco',
  },
  {
    id: 'gato_crema',
    name: 'Canela',
    accentHex: '#e7c697',
    coatSummary: 'Pelaje crema',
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
 * Ally is always Humo (gato_gris), or Mango (gato_naranja) if Humo was chosen.
 */
export function getAllyCatId(playerCatId: CatModelId): CatModelId {
  return playerCatId === 'gato_gris' ? 'gato_naranja' : 'gato_gris';
}
