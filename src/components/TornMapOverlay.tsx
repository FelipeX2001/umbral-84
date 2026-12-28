import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  cercaDe,
  MAPA_PROPORCION,
  mundoAHoja,
  SIGNO_SVG,
  zonaDe,
} from '../game/assets/forest3d/forestMap';
import {
  getOpenZones,
  getOpenZonesKey,
  isHojaPointVisible,
  loadTornMapImages,
  paintTornMapComposite,
  TORN_MAP_CANVAS_H,
  TORN_MAP_CANVAS_W,
} from '../game/assets/tornMapCanvas';
import { TornMapViewState } from '../game/types';

interface TornMapOverlayProps {
  view: TornMapViewState;
  showTouchControls: boolean;
  onClose: () => void;
}

export const TornMapOverlay: React.FC<TornMapOverlayProps> = ({
  view,
  showTouchControls,
  onClose,
}) => {
  const { tornMap, playerX, playerZ, difficulty } = view;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imagesReady, setImagesReady] = useState(false);

  const openZones = useMemo(() => getOpenZones(tornMap), [tornMap]);
  const openKey = useMemo(() => getOpenZonesKey(openZones), [openZones]);

  // Paint composite fragment image onto canvas ONLY when found fragments change
  useEffect(() => {
    let cancelled = false;
    loadTornMapImages()
      .then((imgs) => {
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (canvas) {
          paintTornMapComposite(canvas, imgs, openZones);
        }
        setImagesReady(true);
      })
      .catch((err) => {
        console.warn('[TornMapOverlay] Error cargando imágenes del mapa.', err);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey]);

  // Player position indicator by difficulty:
  // - normal: paw footprint on found fragments only
  // - hard (difícil): ONLY "Cerca de ..." text
  // - nightmare (pesadilla): NO player position shown
  const playerZone = zonaDe(playerZ);
  const showPawMarker =
    difficulty === 'normal' && openZones[playerZone];
  const pawPos = useMemo(
    () => (showPawMarker ? mundoAHoja(playerX, playerZ) : null),
    [showPawMarker, playerX, playerZ],
  );
  const nearLabel = useMemo(
    () => (difficulty === 'hard' ? `Cerca de ${cercaDe(playerX, playerZ)}` : null),
    [difficulty, playerX, playerZ],
  );

  // Hand-drawn red X for secret stash ONLY when all 3 fragments are found
  const stashPos = useMemo(() => {
    if (!tornMap.completo || !tornMap.alijo) return null;
    const p = mundoAHoja(tornMap.alijo.x, tornMap.alijo.z);
    if (p.u < 0 || p.u > 1 || p.v < 0 || p.v > 1) return null;
    return p;
  }, [tornMap.completo, tornMap.alijo]);

  // Single red circle mark placed by the capturado (only if on a found fragment)
  const capturedMark = useMemo(() => {
    const m = tornMap.marcaCapturado;
    if (!m) return null;
    if (!isHojaPointVisible(openZones, m.u, m.v)) return null;
    return m;
  }, [tornMap.marcaCapturado, openZones]);

  // Position sheet so it fits completely in desktop, mobile portrait, and mobile landscape
  // while leaving the left movement thumbstick completely unobstructed.
  const containerClasses = showTouchControls
    ? 'pointer-events-none fixed inset-0 z-30 flex items-start justify-center px-3 pt-12 pb-36 landscape:items-center landscape:pt-10 landscape:pb-4 landscape:px-36'
    : 'pointer-events-none fixed inset-0 z-30 flex items-center justify-center p-4 sm:p-6';

  return (
    <div className={containerClasses} aria-label="Mapa rasgado">
      <div
        className="relative flex flex-col items-center max-h-full max-w-full"
        style={{
          width: showTouchControls
            ? 'min(86vw, calc((100dvh - 12rem) * 0.8))'
            : 'min(88vw, 520px, calc((100dvh - 6.5rem) * 0.8))',
        }}
      >
        {/* Close button (top-right corner) */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Guardar mapa"
          className="pointer-events-auto absolute -right-2 -top-2 z-20 flex h-11 w-11 items-center justify-center rounded-full border border-amber-200/45 bg-[#12100d]/90 text-amber-100 shadow-lg transition hover:border-amber-200 hover:bg-[#1f1a14] focus:outline-none focus:ring-2 focus:ring-amber-300"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Sheet with exact MAPA_PROPORCION (0.8 = 4:5) */}
        <div
          className="relative w-full overflow-hidden rounded-sm border border-amber-900/50 bg-[#0d0c0a]/72 shadow-[0_18px_50px_rgba(0,0,0,0.82)]"
          style={{ aspectRatio: String(MAPA_PROPORCION) }}
        >
          <canvas
            ref={canvasRef}
            width={TORN_MAP_CANVAS_W}
            height={TORN_MAP_CANVAS_H}
            className={`block h-full w-full transition-opacity duration-200 ${
              imagesReady ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {/* Hand-drawn red X for secret stash (only when completo === true && alijo) */}
          {stashPos && (
            <svg
              viewBox="0 0 40 40"
              aria-label="Marca secreta"
              className="pointer-events-none absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]"
              style={{
                left: `${stashPos.u * 100}%`,
                top: `${stashPos.v * 100}%`,
              }}
            >
              <path
                d="M7 8 C14 15, 24 23, 33 32"
                stroke="#b91c1c"
                strokeWidth="4.5"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M32 7 C23 16, 15 24, 8 33"
                stroke="#dc2626"
                strokeWidth="4.2"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          )}

          {/* Capturado's single red circle mark */}
          {capturedMark && (
            <div
              aria-label="Marca del capturado"
              className="pointer-events-none absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-red-500 shadow-[0_0_12px_rgba(239,68,68,0.85)]"
              style={{
                left: `${capturedMark.u * 100}%`,
                top: `${capturedMark.v * 100}%`,
              }}
            />
          )}

          {/* Normal difficulty only: paw footprint at player position (only on found fragment) */}
          {pawPos &&
            pawPos.u >= 0 &&
            pawPos.u <= 1 &&
            pawPos.v >= 0 &&
            pawPos.v <= 1 && (
              <svg
                viewBox="0 0 100 100"
                aria-label="Tu posición"
                className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 fill-amber-200 drop-shadow-[0_0_5px_rgba(0,0,0,0.95)]"
                style={{
                  left: `${pawPos.u * 100}%`,
                  top: `${pawPos.v * 100}%`,
                }}
              >
                <path d={SIGNO_SVG.huella} fillRule="evenodd" />
              </svg>
            )}
        </div>

        {/* Hard difficulty only: text "Cerca de ..." */}
        {nearLabel && (
          <div className="mt-2 rounded bg-[#0c0e11]/88 px-3 py-1 text-center text-xs font-medium tracking-wide text-amber-100 shadow-md border border-amber-500/30">
            {nearLabel}
          </div>
        )}
      </div>
    </div>
  );
};
