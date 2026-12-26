import { DEFAULT_PLAYER_CAT, isCatModelId } from './characters';
import { LevelId, SavedProgress } from './types';

const STORAGE_KEY = 'umbral84_progress_v1';

const DEFAULT_PROGRESS: SavedProgress = {
  levelId: 'level1_pool',
  checkpointId: null,
  hasBat: false,
  completedIntro: false,
  muted: false,
  selectedCat: DEFAULT_PLAYER_CAT,
};

export function loadProgress(): SavedProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    return {
      levelId: parsed.levelId ?? DEFAULT_PROGRESS.levelId,
      checkpointId: parsed.checkpointId ?? null,
      hasBat: Boolean(parsed.hasBat),
      completedIntro: Boolean(parsed.completedIntro),
      muted: Boolean(parsed.muted),
      selectedCat: isCatModelId(parsed.selectedCat)
        ? parsed.selectedCat
        : DEFAULT_PROGRESS.selectedCat,
    };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveProgress(patch: Partial<SavedProgress>): SavedProgress {
  const current = loadProgress();
  const next: SavedProgress = {
    ...current,
    ...patch,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in private contexts
  }
  return next;
}

export function clearCheckpointProgress(levelId: LevelId = 'level2_forest'): SavedProgress {
  return saveProgress({
    levelId,
    checkpointId: null,
    hasBat: false,
  });
}
