import React, { useEffect, useMemo, useState } from 'react';
import { Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { ORDERED_LEVELS } from '../game/levels/registry';
import { loadProgress } from '../game/storage';
import { GameHudState } from '../game/types';

interface GameModalsProps {
  hud: GameHudState;
  onStartStory: () => void;
  onStartForestDirect: (fromCheckpoint: boolean) => void;
  onResume: () => void;
  onRetryCheckpoint: () => void;
  onReturnToTitle: () => void;
  onToggleMute: () => void;
}

export const GameModals: React.FC<GameModalsProps> = ({
  hud,
  onStartStory,
  onStartForestDirect,
  onResume,
  onRetryCheckpoint,
  onReturnToTitle,
  onToggleMute,
}) => {
  const saved = useMemo(() => loadProgress(), [hud.screen]);
  const hasSavedCheckpoint = Boolean(saved.checkpointId);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  useEffect(() => {
    setConfirmResetOpen(false);
  }, [hud.screen]);

  const handleStartStoryClick = () => {
    if (hasSavedCheckpoint) {
      setConfirmResetOpen(true);
    } else {
      onStartStory();
    }
  };

  if (hud.screen === 'title') {
    return (
      <div className="fixed inset-0 z-30 bg-gradient-to-t from-[#04070f]/95 via-[#050a15]/78 to-[#04070f]/75 flex flex-col justify-between p-5 sm:p-8 overflow-y-auto">
        {/* Top utility row */}
        <div className="flex items-center justify-between gap-4 max-w-5xl w-full mx-auto">
          <div className="text-xs text-slate-400 flex items-center gap-2">
            <span>Valdeluna, 1984</span>
            <span aria-hidden="true">·</span>
            <span>Prototipo 3D · Niveles 1 y 2</span>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            className="px-3 py-2 rounded-lg bg-[#081020]/90 border border-slate-700/70 text-slate-200 hover:bg-slate-800 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            <span>{hud.muted ? 'Sonido desactivado' : 'Sintetizador activo'}</span>
          </button>
        </div>

        {/* Central Hero Title & Actions */}
        <div className="max-w-5xl w-full mx-auto my-auto py-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
          <div className="lg:col-span-7 space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-medium tracking-widest text-red-400">
                TERROR EN TERCERA PERSONA · MOBILE Y ESCRITORIO
              </p>
              <h1 className="font-display text-6xl sm:text-7xl md:text-8xl font-bold tracking-tight text-slate-50 leading-none">
                UMBRAL 84
              </h1>
            </div>

            <p className="text-sm sm:text-base text-slate-300 max-w-xl leading-relaxed">
              Una noche en la piscina municipal de Valdeluna, Clara es arrastrada hacia una
              dimensión oscura cubierta de niebla y ceniza. Junto a Tomás, deberá cruzar el Bosque
              Invertido usando su linterna para aturdir a las criaturas y llegar al portal.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleStartStoryClick}
                className="px-6 py-3.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Iniciar historia (Nivel 1)</span>
              </button>

              {hasSavedCheckpoint ? (
                <button
                  type="button"
                  onClick={() => onStartForestDirect(true)}
                  className="px-5 py-3.5 rounded-lg bg-[#0a1426]/95 border border-sky-400/70 hover:bg-slate-800 text-sky-100 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  Continuar punto de control
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onStartForestDirect(false)}
                  className="px-5 py-3.5 rounded-lg bg-[#0a1426]/95 border border-slate-600/80 hover:bg-slate-800 text-slate-100 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  Ir directo al Bosque (Nivel 2)
                </button>
              )}
            </div>
          </div>

          {/* Campaign Chapter Architecture Preview */}
          <div className="lg:col-span-5 bg-[#060b16]/90 border border-slate-800/90 rounded-xl p-4 sm:p-5 space-y-3">
            <h2 className="text-xs font-semibold tracking-wider text-slate-400">
              ESTRUCTURA DE CAMPAÑA
            </h2>
            <div className="divide-y divide-slate-800/80">
              {ORDERED_LEVELS.map((lvl) => (
                <div key={lvl.id} className="py-2.5 first:pt-0 last:pb-0 flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <p className={`text-sm font-medium truncate ${lvl.implemented ? 'text-slate-100' : 'text-slate-400'}`}>
                      {lvl.title}
                    </p>
                    <p className="text-xs text-slate-400 truncate">{lvl.subtitle}</p>
                  </div>
                  <span
                    className={`text-xs font-mono-tabular whitespace-nowrap shrink-0 ${
                      lvl.implemented ? 'text-sky-400' : 'text-slate-500'
                    }`}
                  >
                    {lvl.implemented ? 'Jugable' : 'Preparado'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Quiet footer controls hint */}
        <div className="max-w-5xl w-full mx-auto pt-3 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>Escritorio: WASD mover · Mouse apuntar / clic izq. aturdir · E distraer · Espacio bate</span>
          <span>Móvil: Joystick izquierdo · Arrastrar derecha cámara · Botones táctiles</span>
        </div>

        {/* Confirmation dialog before overwriting a saved checkpoint */}
        {confirmResetOpen && (
          <div className="fixed inset-0 z-40 bg-[#04070f]/86 flex items-center justify-center p-5">
            <div className="w-full max-w-sm bg-[#080f1e] border border-slate-700/80 rounded-xl p-6 space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold tracking-wider text-red-400">
                  PARTIDA GUARDADA
                </p>
                <h2 className="font-display text-3xl font-bold text-slate-50">
                  ¿Reiniciar historia?
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Tienes un punto de control guardado. Si empiezas desde el Nivel 1 se borrará tu
                  progreso actual.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmResetOpen(false);
                    onStartStory();
                  }}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  Borrar y empezar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="py-2.5 px-4 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 text-sm font-medium transition-colors whitespace-nowrap"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (hud.screen === 'paused') {
    return (
      <div className="fixed inset-0 z-30 bg-[#04070f]/86 flex items-center justify-center p-5">
        <div className="w-full max-w-sm bg-[#080f1e] border border-slate-700/80 rounded-xl p-6 space-y-5">
          <div>
            <p className="text-xs text-slate-400 mb-1">{hud.levelTitle}</p>
            <h2 className="font-display text-3xl font-bold text-slate-50">Juego en pausa</h2>
          </div>

          <div className="text-xs text-slate-300 space-y-1.5 border-y border-slate-800 py-3">
            <p>Último control: <strong className="text-slate-100">{hud.activeCheckpointLabel}</strong></p>
            <p>Objetivo: {hud.objectiveText}</p>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="w-full py-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-semibold transition-colors"
            >
              Continuar
            </button>
            <button
              type="button"
              onClick={onRetryCheckpoint}
              className="w-full py-2.5 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 text-sm font-medium transition-colors"
            >
              Reiniciar desde punto de control
            </button>
            <button
              type="button"
              onClick={onReturnToTitle}
              className="w-full py-2.5 rounded-lg text-slate-400 hover:text-slate-100 text-sm transition-colors"
            >
              Volver al menú principal
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hud.screen === 'gameover') {
    return (
      <div className="fixed inset-0 z-30 bg-[#120408]/90 flex items-center justify-center p-5">
        <div className="w-full max-w-md bg-[#0a060b] border border-red-900/80 rounded-xl p-6 space-y-5">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold tracking-wider text-red-400">DERROTA</p>
            <h2 className="font-display text-4xl font-bold text-slate-50">
              El Umbral te alcanzó
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              La oscuridad cerró el paso antes de alcanzar la grieta. Mantén el haz intenso sobre
              la criatura para paralizarla y pide a Tomás que la distraiga.
            </p>
          </div>

          <div className="text-xs text-slate-400 flex items-center gap-2 border-y border-red-950/80 py-3">
            <span>Punto de control: <strong className="text-slate-200">{hud.activeCheckpointLabel}</strong></span>
            <span aria-hidden="true">·</span>
            <span>Portal a <strong className="font-mono-tabular text-slate-200">{hud.portalDistance}m</strong></span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={onRetryCheckpoint}
              className="flex-1 py-3 px-4 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reintentar control</span>
            </button>
            <button
              type="button"
              onClick={() => onStartForestDirect(false)}
              className="py-3 px-4 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 text-sm font-medium transition-colors whitespace-nowrap"
            >
              Reiniciar nivel
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (hud.screen === 'prototype_complete') {
    return (
      <div className="fixed inset-0 z-30 bg-[#040914]/92 flex items-center justify-center p-5 overflow-y-auto">
        <div className="w-full max-w-lg bg-[#070e1c] border border-sky-800/70 rounded-xl p-6 space-y-5">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold tracking-wider text-sky-400">
              PROTOTIPO COMPLETADO · NIVELES 1 Y 2
            </p>
            <h2 className="font-display text-4xl font-bold text-slate-50">
              Saliste del Bosque Invertido
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Clara y Tomás cruzaron la primera grieta hacia el perímetro de Valdeluna. La base
              técnica ya está preparada para incorporar los siguientes capítulos.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 border-y border-slate-800 py-3 text-center">
            <div>
              <p className="text-xs text-slate-400">Pilas</p>
              <p className="font-mono-tabular text-lg font-semibold text-slate-100">
                {hud.batteriesCollected}/{hud.totalBatteries}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Aturdidos</p>
              <p className="font-mono-tabular text-lg font-semibold text-sky-300">
                {hud.enemiesStunnedCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Bate</p>
              <p className="text-lg font-semibold text-slate-100">
                {hud.hasBat ? 'Sí' : 'No'}
              </p>
            </div>
          </div>

          <div className="space-y-2 text-xs text-slate-300">
            <p className="font-semibold text-slate-200">Próximos capítulos en el registro modular:</p>
            <p className="text-slate-400">
              Capítulo 3 · Pueblo Abandonado (enemigos rápidos y lentos) · Capítulo 4 · El Laboratorio
              (portal de regreso y jefe final).
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => onStartForestDirect(false)}
              className="flex-1 py-3 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-semibold transition-colors whitespace-nowrap"
            >
              Volver a jugar Nivel 2
            </button>
            <button
              type="button"
              onClick={onReturnToTitle}
              className="py-3 px-4 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-slate-200 text-sm font-medium transition-colors whitespace-nowrap"
            >
              Menú principal
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
