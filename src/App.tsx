/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { GameHud } from './components/GameHud';
import { GameModals } from './components/GameModals';
import { TouchControls } from './components/TouchControls';
import {
  CharacterLibrary,
  preloadCharacterModels,
} from './game/assets/characterLibrary';
import {
  DEFAULT_PLAYER_CAT,
  getAllyCatId,
  getCatProfile,
} from './game/characters';
import { GameEngine } from './game/GameEngine';
import { GameHudState } from './game/types';

const DEFAULT_ALLY_CAT = getAllyCatId(DEFAULT_PLAYER_CAT);

const INITIAL_HUD: GameHudState = {
  screen: 'title',
  levelId: 'level1_pool',
  levelTitle: 'Capítulo 1 · La Piscina',
  objectiveText: 'Intro cinematográfica: La Piscina',
  playerCatId: DEFAULT_PLAYER_CAT,
  playerName: getCatProfile(DEFAULT_PLAYER_CAT).name,
  allyCatId: DEFAULT_ALLY_CAT,
  allyName: getCatProfile(DEFAULT_ALLY_CAT).name,
  health: 100,
  maxHealth: 100,
  stamina: 100,
  maxStamina: 100,
  exhausted: false,
  isCrouching: false,
  battery: 100,
  maxBattery: 100,
  flashlightOn: true,
  flashlightFocused: false,
  hasBat: false,
  batCooldownRatio: 0,
  allyDistractCooldown: 0,
  allyDistractMaxCooldown: 14,
  allyState: 'follow',
  activeCheckpointLabel: 'Guarida del Umbral',
  batteriesCollected: 0,
  totalBatteries: 5,
  enemiesStunnedCount: 0,
  portalDistance: 102,
  dangerLevel: 0,
  damageFlash: 0,
  subtitle: null,
  cinematicProgress: 0,
  cinematicPhaseLabel: 'La Piscina · Valdeluna, 1984',
  cinematicFade: 0,
  isTouchDevice: false,
  muted: false,
};

interface ModelLoadState {
  status: 'loading' | 'ready' | 'error';
  loaded: number;
  total: number;
  errorMessage: string;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [library, setLibrary] = useState<CharacterLibrary | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadState, setLoadState] = useState<ModelLoadState>({
    status: 'loading',
    loaded: 0,
    total: 7,
    errorMessage: '',
  });
  const [hud, setHud] = useState<GameHudState>(INITIAL_HUD);
  const [touchOverride, setTouchOverride] = useState<boolean | null>(null);

  // 1. Preload all 7 GLB models BEFORE constructing GameEngine
  useEffect(() => {
    let cancelled = false;
    let loadedLibrary: CharacterLibrary | null = null;

    setLoadState({
      status: 'loading',
      loaded: 0,
      total: 7,
      errorMessage: '',
    });

    preloadCharacterModels((info) => {
      if (cancelled) return;
      setLoadState((prev) => ({
        ...prev,
        status: 'loading',
        loaded: info.loaded,
        total: info.total,
      }));
    })
      .then((lib) => {
        if (cancelled) {
          lib.dispose();
          return;
        }
        loadedLibrary = lib;
        setLibrary(lib);
        setLoadState((prev) => ({
          ...prev,
          status: 'ready',
          loaded: prev.total,
        }));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'No se pudieron cargar los modelos 3D de los personajes.';
        setLoadState((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: message,
        }));
      });

    return () => {
      cancelled = true;
      if (loadedLibrary) {
        loadedLibrary.dispose();
      }
    };
  }, [loadAttempt]);

  // 2. Construct GameEngine once all 7 models are preloaded
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount || !library) return;

    const engine = new GameEngine(mount, library, (nextHud) => {
      setHud(nextHud);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [library]);

  const showTouchControls = touchOverride ?? hud.isTouchDevice;
  const loadPct = loadState.total > 0 ? Math.min(1, loadState.loaded / loadState.total) : 0;

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#050811]">
      {/* Dedicated isolated WebGL canvas container (never re-mounted on HUD updates) */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {/* Atmospheric horror vignette */}
      <div className="fixed inset-0 pointer-events-none z-10 horror-vignette" />

      {/* Preload Screen / Error Retry Overlay (before GameEngine initializes) */}
      {loadState.status !== 'ready' && (
        <div className="fixed inset-0 z-40 bg-[#04070f] flex items-center justify-center p-6">
          <div className="w-full max-w-sm bg-[#070d1b] border border-slate-800/90 rounded-xl p-6 space-y-5 text-center">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold tracking-widest text-red-400">
                VALDELUNA · 1984
              </p>
              <h1 className="font-display text-4xl font-bold tracking-tight text-slate-50">
                UMBRAL 84
              </h1>
            </div>

            {loadState.status === 'loading' ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-300">
                  Cargando modelos 3D ({loadState.loaded}/{loadState.total})...
                </p>
                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-400 transition-transform duration-200 origin-left"
                    style={{ transform: `scaleX(${loadPct})` }}
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-red-300 leading-relaxed">
                  {loadState.errorMessage}
                </p>
                <button
                  type="button"
                  onClick={() => setLoadAttempt((n) => n + 1)}
                  className="w-full py-3 px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reintentar</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Red edge flash when hit or in extreme danger */}
      {loadState.status === 'ready' &&
        (hud.damageFlash > 0.02 || (hud.screen === 'playing' && hud.dangerLevel > 0.65)) && (
          <div
            className="fixed inset-0 pointer-events-none z-10 damage-vignette"
            style={{
              opacity: Math.max(
                hud.damageFlash * 0.85,
                Math.max(0, hud.dangerLevel - 0.65) * 0.75,
              ),
            }}
          />
        )}

      {/* Cinematic black transition fade (Shot 4 -> Shot 5) below letterbox bars */}
      {loadState.status === 'ready' && hud.screen === 'cinematic_pool' && hud.cinematicFade > 0.005 && (
        <div
          className="fixed inset-0 pointer-events-none z-15 bg-black"
          style={{ opacity: hud.cinematicFade }}
        />
      )}

      {/* Gameplay & Cinematic HUD */}
      {loadState.status === 'ready' && (
        <GameHud
          hud={hud}
          showTouchControls={showTouchControls}
          onToggleTouchControls={() => setTouchOverride(!showTouchControls)}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onPause={() => engineRef.current?.setPaused(true)}
          onSkipIntro={() => engineRef.current?.skipIntro()}
          onAllyDistract={() => engineRef.current?.triggerAllyDistract()}
        />
      )}

      {/* Mobile-first Touch Controls */}
      {loadState.status === 'ready' && hud.screen === 'playing' && showTouchControls && (
        <TouchControls
          hud={hud}
          onMove={(x, y) => engineRef.current?.setVirtualMove(x, y)}
          onSprintChange={(sprinting) => engineRef.current?.setVirtualSprint(sprinting)}
          onLook={(dx, dy) => engineRef.current?.addLookDelta(dx, dy)}
          onFocusChange={(held) => engineRef.current?.setVirtualFocus(held)}
          onToggleFlashlight={() => engineRef.current?.triggerToggleFlashlight()}
          onToggleCrouch={() => engineRef.current?.triggerToggleCrouch()}
          onBatAttack={() => engineRef.current?.triggerBatAttack()}
          onAllyDistract={() => engineRef.current?.triggerAllyDistract()}
        />
      )}

      {/* Title, Character Select, Pause, Game Over, and Prototype Complete Modals */}
      {loadState.status === 'ready' && (
        <GameModals
          hud={hud}
          onStartStory={() => engineRef.current?.openCharacterSelect()}
          onSelectCat={(catId) => engineRef.current?.selectCat(catId)}
          onCycleCat={(delta) => engineRef.current?.cycleCat(delta)}
          onConfirmCharacterSelect={() => engineRef.current?.confirmCharacterAndStartStory()}
          onStartForestDirect={(fromCp) => engineRef.current?.startLevel2Direct(fromCp)}
          onResume={() => engineRef.current?.setPaused(false)}
          onRetryCheckpoint={() => engineRef.current?.retryFromCheckpoint()}
          onReturnToTitle={() => engineRef.current?.returnToTitle()}
          onToggleMute={() => engineRef.current?.toggleMute()}
        />
      )}
    </main>
  );
}
