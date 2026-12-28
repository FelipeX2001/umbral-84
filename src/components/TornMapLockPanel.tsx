import React, { useEffect, useState } from 'react';
import { Volume2, X, RotateCcw } from 'lucide-react';
import { SIGNO_SVG, SIGNOS_MAPA, SignoMapa } from '../game/assets/forest3d/forestMap';
import { TornMapPanelState } from '../game/types';
import { MapBoxActionPayload } from '../shared/protocol';

interface TornMapLockPanelProps {
  panel: TornMapPanelState;
  onAction: (payload: MapBoxActionPayload) => void;
  onPlayChime: (noteIndex: number) => void;
  onClose: () => void;
}

const ZONA_LABEL: Record<TornMapPanelState['zona'], string> = {
  sur: 'Sur',
  centro: 'Centro',
  norte: 'Norte',
};

const CHIME_STYLES: ReadonlyArray<{
  label: string;
  idle: string;
  active: string;
  dot: string;
}> = [
  {
    label: 'I',
    idle: 'border-sky-700/70 bg-sky-950/75 text-sky-200 hover:bg-sky-900/75',
    active: 'border-sky-300 bg-sky-400/90 text-slate-950 shadow-[0_0_20px_rgba(56,189,248,0.85)] scale-105',
    dot: 'bg-sky-400',
  },
  {
    label: 'II',
    idle: 'border-emerald-700/70 bg-emerald-950/75 text-emerald-200 hover:bg-emerald-900/75',
    active: 'border-emerald-300 bg-emerald-400/90 text-slate-950 shadow-[0_0_20px_rgba(52,211,153,0.85)] scale-105',
    dot: 'bg-emerald-400',
  },
  {
    label: 'III',
    idle: 'border-amber-700/70 bg-amber-950/75 text-amber-200 hover:bg-amber-900/75',
    active: 'border-amber-200 bg-amber-300/95 text-slate-950 shadow-[0_0_20px_rgba(251,191,36,0.9)] scale-105',
    dot: 'bg-amber-400',
  },
  {
    label: 'IV',
    idle: 'border-rose-700/70 bg-rose-950/75 text-rose-200 hover:bg-rose-900/75',
    active: 'border-rose-200 bg-rose-400/90 text-slate-950 shadow-[0_0_20px_rgba(251,113,133,0.9)] scale-105',
    dot: 'bg-rose-400',
  },
];

export const TornMapLockPanel: React.FC<TornMapLockPanelProps> = ({
  panel,
  onAction,
  onPlayChime,
  onClose,
}) => {
  const { zona, caja, melodiaFlashIndex, melodiaPlaying, errorNonce } = panel;
  const cierre = caja.cierre;

  // Signs dial indices (NO hints shown anywhere)
  const [dialIndices, setDialIndices] = useState<[number, number, number]>([0, 0, 0]);
  // Melody entered sequence
  const [melodiaInput, setMelodiaInput] = useState<number[]>([]);
  // Brief shake animation when server reports wrong attempt
  const [shaking, setShaking] = useState(false);

  // Reset local dial/melody inputs when switching to a different box
  useEffect(() => {
    setDialIndices([0, 0, 0]);
    setMelodiaInput([]);
  }, [zona]);

  // Shake briefly on failed server feedback
  useEffect(() => {
    if (errorNonce <= 0) return;
    setShaking(true);
    setMelodiaInput([]);
    const t = window.setTimeout(() => setShaking(false), 380);
    return () => window.clearTimeout(t);
  }, [errorNonce]);

  const cycleDial = (slot: 0 | 1 | 2, delta: number) => {
    setDialIndices((prev) => {
      const next: [number, number, number] = [prev[0], prev[1], prev[2]];
      const n = SIGNOS_MAPA.length;
      next[slot] = (next[slot] + delta + n) % n;
      return next;
    });
  };

  const submitSignos = () => {
    const intento: [SignoMapa, SignoMapa, SignoMapa] = [
      SIGNOS_MAPA[dialIndices[0]],
      SIGNOS_MAPA[dialIndices[1]],
      SIGNOS_MAPA[dialIndices[2]],
    ];
    onAction({ zona, action: 'try_signos', intento });
  };

  const handleChimePress = (noteIdx: number) => {
    if (cierre.tipo !== 'melodia' || melodiaPlaying) return;
    onPlayChime(noteIdx);
    const next = [...melodiaInput, noteIdx];
    setMelodiaInput(next);
    if (next.length >= cierre.longitud) {
      onAction({ zona, action: 'try_melodia', intento: next });
      window.setTimeout(() => {
        setMelodiaInput([]);
      }, 220);
    }
  };

  // Keyboard shortcuts while the lock panel is open (R / Escape handled by GameEngine)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (cierre.tipo === 'melodia') {
        if (e.code === 'Digit1' || e.code === 'Numpad1') handleChimePress(0);
        else if (e.code === 'Digit2' || e.code === 'Numpad2') handleChimePress(1);
        else if (e.code === 'Digit3' || e.code === 'Numpad3') handleChimePress(2);
        else if (e.code === 'Digit4' || e.code === 'Numpad4') handleChimePress(3);
        else if (e.code === 'KeyE') onAction({ zona, action: 'listen_melodia' });
      } else if (cierre.tipo === 'luces') {
        if (e.code === 'Digit1' || e.code === 'Numpad1') onAction({ zona, action: 'press_luz', index: 0 });
        else if (e.code === 'Digit2' || e.code === 'Numpad2') onAction({ zona, action: 'press_luz', index: 1 });
        else if (e.code === 'Digit3' || e.code === 'Numpad3') onAction({ zona, action: 'press_luz', index: 2 });
        else if (e.code === 'Digit4' || e.code === 'Numpad4') onAction({ zona, action: 'press_luz', index: 3 });
        else if (e.code === 'Digit5' || e.code === 'Numpad5') onAction({ zona, action: 'press_luz', index: 4 });
      } else if (cierre.tipo === 'signos' && e.code === 'Enter') {
        if (e.repeat || e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        submitSignos();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const lockTitle =
    cierre.tipo === 'signos'
      ? 'Cierre de signos'
      : cierre.tipo === 'melodia'
        ? 'Cierre de melodía'
        : 'Cierre de luces';

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-3 sm:bottom-7"
      role="dialog"
      aria-label={`${lockTitle} (${ZONA_LABEL[zona]})`}
    >
      <div
        className={`pointer-events-auto w-full max-w-md rounded-xl border border-amber-500/35 bg-[#0e1014]/92 px-4 py-3 text-stone-100 shadow-[0_14px_40px_rgba(0,0,0,0.72)] backdrop-blur-md transition-transform duration-150 ${
          shaking ? 'translate-x-2 border-rose-500/80' : 'translate-x-0'
        }`}
      >
        {/* Header */}
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-stone-700/60 pb-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-300/90">
              Caja · {ZONA_LABEL[zona]}
            </span>
            <span className="text-xs text-stone-400">{lockTitle}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-stone-700/80 bg-stone-900/80 text-stone-300 transition hover:border-stone-500 hover:text-white focus:outline-none focus:ring-2 focus:ring-amber-400/70"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* SIGNOS: 3 dials cycling SIGNOS_MAPA, zero hints */}
        {cierre.tipo === 'signos' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-center gap-3">
              {([0, 1, 2] as const).map((slot) => {
                const signo = SIGNOS_MAPA[dialIndices[slot]];
                return (
                  <div key={slot} className="flex flex-col items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => cycleDial(slot, 1)}
                      aria-label={`Siguiente signo en rueda ${slot + 1}`}
                      className="flex min-h-[44px] min-w-[56px] items-center justify-center rounded-lg border border-stone-700 bg-stone-900/80 text-lg text-stone-300 transition hover:border-amber-400/70 hover:text-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-400/70"
                    >
                      ▲
                    </button>
                    <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-amber-500/45 bg-stone-950/90 text-amber-200 shadow-inner">
                      <svg
                        viewBox="0 0 100 100"
                        className="h-11 w-11 fill-current"
                        aria-hidden="true"
                      >
                        <path d={SIGNO_SVG[signo]} fillRule="evenodd" />
                      </svg>
                    </div>
                    <button
                      type="button"
                      onClick={() => cycleDial(slot, -1)}
                      aria-label={`Signo anterior en rueda ${slot + 1}`}
                      className="flex min-h-[44px] min-w-[56px] items-center justify-center rounded-lg border border-stone-700 bg-stone-900/80 text-lg text-stone-300 transition hover:border-amber-400/70 hover:text-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-400/70"
                    >
                      ▼
                    </button>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={submitSignos}
              className="min-h-[44px] w-full rounded-lg border border-amber-400/60 bg-amber-500/20 px-4 text-sm font-semibold tracking-wide text-amber-100 transition hover:bg-amber-500/35 focus:outline-none focus:ring-2 focus:ring-amber-300"
            >
              Probar
            </button>
          </div>
        )}

        {/* MELODÍA: Listen button + 4 distinct colored chimes */}
        {cierre.tipo === 'melodia' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={melodiaPlaying}
                onClick={() => {
                  setMelodiaInput([]);
                  onAction({ zona, action: 'listen_melodia' });
                }}
                className="flex min-h-[44px] items-center gap-2 rounded-lg border border-amber-400/55 bg-amber-500/15 px-4 text-sm font-medium text-amber-100 transition hover:bg-amber-500/30 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-amber-300"
              >
                <Volume2 className="h-4 w-4" />
                {melodiaPlaying ? 'Sonando...' : 'Escuchar'}
              </button>
              <div className="flex items-center gap-1.5" aria-label={`Notas ingresadas: ${melodiaInput.length} de ${cierre.longitud}`}>
                {Array.from({ length: cierre.longitud }).map((_, i) => {
                  const note = melodiaInput[i];
                  return (
                    <span
                      key={i}
                      className={`h-3 w-3 rounded-full border border-stone-600 transition ${
                        note !== undefined ? CHIME_STYLES[note]?.dot ?? 'bg-amber-300' : 'bg-stone-800'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {CHIME_STYLES.map((style, idx) => {
                const isLit = melodiaFlashIndex === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={melodiaPlaying}
                    onClick={() => handleChimePress(idx)}
                    aria-label={`Campana ${idx + 1}`}
                    className={`flex min-h-[56px] min-w-[44px] flex-col items-center justify-center rounded-lg border font-semibold transition duration-100 focus:outline-none focus:ring-2 focus:ring-white/80 disabled:opacity-75 ${
                      isLit ? style.active : style.idle
                    }`}
                  >
                    <span className="text-base">{style.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* LUCES: 5 server-synced bulbs + server-decided Reset */}
        {cierre.tipo === 'luces' && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-5 gap-2">
              {([0, 1, 2, 3, 4] as const).map((idx) => {
                const isOn = Boolean(cierre.luces[idx]);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onAction({ zona, action: 'press_luz', index: idx })}
                    aria-pressed={isOn}
                    aria-label={`Bombilla ${idx + 1} ${isOn ? 'encendida' : 'apagada'}`}
                    className={`flex min-h-[56px] min-w-[44px] items-center justify-center rounded-lg border transition focus:outline-none focus:ring-2 focus:ring-amber-300 ${
                      isOn
                        ? 'border-amber-200 bg-amber-300/90 text-stone-950 shadow-[0_0_18px_rgba(251,191,36,0.75)]'
                        : 'border-stone-700 bg-stone-900/80 text-stone-400 hover:border-stone-500'
                    }`}
                  >
                    <span
                      className={`h-4 w-4 rounded-full border ${
                        isOn
                          ? 'border-amber-100 bg-white shadow-[0_0_10px_#fef08a]'
                          : 'border-stone-600 bg-stone-800'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => onAction({ zona, action: 'reset_luces' })}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-stone-600 bg-stone-800/80 px-4 text-sm font-medium text-stone-200 transition hover:border-amber-400/60 hover:text-white focus:outline-none focus:ring-2 focus:ring-amber-300"
            >
              <RotateCcw className="h-4 w-4" />
              Reiniciar
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
