/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { GameModals } from './components/GameModals';
import { TouchControls } from './components/TouchControls';
import { GameEngine } from './game/GameEngine';
import { GameHudState } from './game/types';

const INITIAL_HUD: GameHudState = {
  screen: 'title',
  levelId: 'level1_pool',
  levelTitle: 'Capítulo 1 · La Piscina',
  objectiveText: 'Intro cinematográfica: La Piscina',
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
  cinematicPhaseLabel: 'La Piscina · 23:18',
  isTouchDevice: false,
  muted: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [hud, setHud] = useState<GameHudState>(INITIAL_HUD);
  const [touchOverride, setTouchOverride] = useState<boolean | null>(null);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new GameEngine(mount, (nextHud) => {
      setHud(nextHud);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const showTouchControls = touchOverride ?? hud.isTouchDevice;

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#050811]">
      {/* Dedicated isolated WebGL canvas container (never re-mounted on HUD updates) */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {/* Atmospheric horror vignette */}
      <div className="fixed inset-0 pointer-events-none z-10 horror-vignette" />

      {/* Red edge flash when hit or in extreme danger */}
      {(hud.damageFlash > 0.02 || (hud.screen === 'playing' && hud.dangerLevel > 0.65)) && (
        <div
          className="fixed inset-0 pointer-events-none z-10 damage-vignette"
          style={{
            opacity: Math.max(hud.damageFlash * 0.85, Math.max(0, hud.dangerLevel - 0.65) * 0.75),
          }}
        />
      )}

      {/* Gameplay & Cinematic HUD */}
      <GameHud
        hud={hud}
        showTouchControls={showTouchControls}
        onToggleTouchControls={() => setTouchOverride(!showTouchControls)}
        onToggleMute={() => engineRef.current?.toggleMute()}
        onPause={() => engineRef.current?.setPaused(true)}
        onSkipIntro={() => engineRef.current?.skipIntro()}
        onAllyDistract={() => engineRef.current?.triggerAllyDistract()}
      />

      {/* Mobile-first Touch Controls */}
      {hud.screen === 'playing' && showTouchControls && (
        <TouchControls
          hud={hud}
          onMove={(x, y) => engineRef.current?.setVirtualMove(x, y)}
          onLook={(dx, dy) => engineRef.current?.addLookDelta(dx, dy)}
          onFocusChange={(held) => engineRef.current?.setVirtualFocus(held)}
          onToggleFlashlight={() => engineRef.current?.triggerToggleFlashlight()}
          onToggleCrouch={() => engineRef.current?.triggerToggleCrouch()}
          onBatAttack={() => engineRef.current?.triggerBatAttack()}
          onAllyDistract={() => engineRef.current?.triggerAllyDistract()}
        />
      )}

      {/* Title, Pause, Game Over, and Prototype Complete Modals */}
      <GameModals
        hud={hud}
        onStartStory={() => engineRef.current?.startNewCampaign()}
        onStartForestDirect={(fromCp) => engineRef.current?.startLevel2Direct(fromCp)}
        onResume={() => engineRef.current?.setPaused(false)}
        onRetryCheckpoint={() => engineRef.current?.retryFromCheckpoint()}
        onReturnToTitle={() => engineRef.current?.returnToTitle()}
        onToggleMute={() => engineRef.current?.toggleMute()}
      />
    </main>
  );
}
