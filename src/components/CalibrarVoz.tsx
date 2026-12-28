import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Mic } from 'lucide-react';
import type { MedidaVoz, ResultadoCalibracion } from '../game/net/voiceChat';

type FaseCalibracion = 'idle' | 'silencio' | 'habla' | 'prueba' | 'poca_voz' | 'sin_microfono';

export interface CalibrarVozProps {
  calibrada: boolean;
  onCalibrar: (alMedir: (m: MedidaVoz) => void) => Promise<ResultadoCalibracion>;
  onProbar: (alMedir: (m: MedidaVoz) => void) => Promise<ResultadoCalibracion>;
  onCancelar: () => void;
  compact?: boolean;
}

const ZONE_IDLE_BG = 'rgba(15, 23, 42, 0.75)';
const ZONE_IDLE_BORDER = 'rgba(51, 65, 85, 0.9)';
const ZONE_IDLE_COLOR = 'rgb(100, 116, 139)';

export const CalibrarVoz: React.FC<CalibrarVozProps> = ({
  calibrada,
  onCalibrar,
  onProbar,
  onCancelar,
  compact = false,
}) => {
  const [fase, setFase] = useState<FaseCalibracion>('idle');
  const mountedRef = useRef(true);
  const runIdRef = useRef(0);
  const lastPasoRef = useRef<MedidaVoz['paso'] | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const zone1Ref = useRef<HTMLDivElement | null>(null);
  const zone2Ref = useRef<HTMLDivElement | null>(null);
  const zone3Ref = useRef<HTMLDivElement | null>(null);

  // Keep latest callbacks in refs so unmount cleanup runs only once on actual unmount.
  const onCalibrarRef = useRef(onCalibrar);
  const onProbarRef = useRef(onProbar);
  const onCancelarRef = useRef(onCancelar);
  onCalibrarRef.current = onCalibrar;
  onProbarRef.current = onProbar;
  onCancelarRef.current = onCancelar;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runIdRef.current += 1;
      onCancelarRef.current();
    };
  }, []);

  const paintZones = useCallback((nivel: 0 | 1 | 2 | 3) => {
    const z1 = zone1Ref.current;
    const z2 = zone2Ref.current;
    const z3 = zone3Ref.current;
    if (z1) {
      const on = nivel === 1;
      z1.style.backgroundColor = on ? 'rgba(14, 165, 233, 0.32)' : ZONE_IDLE_BG;
      z1.style.borderColor = on ? 'rgba(56, 189, 248, 0.95)' : ZONE_IDLE_BORDER;
      z1.style.color = on ? 'rgb(224, 242, 254)' : ZONE_IDLE_COLOR;
    }
    if (z2) {
      const on = nivel === 2;
      z2.style.backgroundColor = on ? 'rgba(245, 158, 11, 0.32)' : ZONE_IDLE_BG;
      z2.style.borderColor = on ? 'rgba(251, 191, 36, 0.95)' : ZONE_IDLE_BORDER;
      z2.style.color = on ? 'rgb(254, 243, 199)' : ZONE_IDLE_COLOR;
    }
    if (z3) {
      const on = nivel === 3;
      z3.style.backgroundColor = on ? 'rgba(239, 68, 68, 0.36)' : ZONE_IDLE_BG;
      z3.style.borderColor = on ? 'rgba(248, 113, 113, 0.95)' : ZONE_IDLE_BORDER;
      z3.style.color = on ? 'rgb(254, 226, 226)' : ZONE_IDLE_COLOR;
    }
  }, []);

  const cancelar = useCallback(() => {
    runIdRef.current += 1;
    lastPasoRef.current = null;
    onCancelarRef.current();
    if (mountedRef.current) {
      setFase('idle');
    }
  }, []);

  const handleMedida = useCallback(
    (runId: number, m: MedidaVoz) => {
      if (!mountedRef.current || runId !== runIdRef.current) return;
      if (m.paso !== lastPasoRef.current) {
        lastPasoRef.current = m.paso;
        setFase(m.paso);
      }
      if (m.paso === 'silencio' || m.paso === 'habla') {
        if (progressBarRef.current) {
          const clamped = Math.max(0, Math.min(1, m.avance));
          progressBarRef.current.style.transform = `scaleX(${clamped})`;
        }
      } else if (m.paso === 'prueba') {
        paintZones(m.nivel);
      }
    },
    [paintZones],
  );

  const iniciarCalibracion = useCallback(async () => {
    const runId = ++runIdRef.current;
    lastPasoRef.current = 'silencio';
    if (progressBarRef.current) {
      progressBarRef.current.style.transform = 'scaleX(0)';
    }
    setFase('silencio');

    let resultado: ResultadoCalibracion;
    try {
      resultado = await onCalibrarRef.current((m) => handleMedida(runId, m));
    } catch {
      if (!mountedRef.current || runId !== runIdRef.current) return;
      setFase('sin_microfono');
      return;
    }

    if (!mountedRef.current || runId !== runIdRef.current) return;

    if (resultado === 'cancelada') {
      lastPasoRef.current = null;
      setFase('idle');
      return;
    }
    if (resultado === 'poca_voz') {
      lastPasoRef.current = null;
      setFase('poca_voz');
      return;
    }
    if (resultado === 'sin_microfono') {
      lastPasoRef.current = null;
      setFase('sin_microfono');
      return;
    }

    // resultado === 'ok' -> switch straight into live voice test
    lastPasoRef.current = 'prueba';
    setFase('prueba');
    paintZones(0);

    try {
      const testRes = await onProbarRef.current((m) => handleMedida(runId, m));
      if (!mountedRef.current || runId !== runIdRef.current) return;
      if (testRes === 'sin_microfono') {
        lastPasoRef.current = null;
        setFase('sin_microfono');
      }
    } catch {
      if (!mountedRef.current || runId !== runIdRef.current) return;
      lastPasoRef.current = null;
      setFase('sin_microfono');
    }
  }, [handleMedida, paintZones]);

  const isActive = fase === 'silencio' || fase === 'habla' || fase === 'prueba';

  return (
    <div className="pt-2 border-t border-slate-800/80 space-y-2">
      {!isActive && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void iniciarCalibracion()}
            className={`inline-flex items-center gap-1.5 rounded-lg border font-medium transition-colors ${
              compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-1.5 text-xs'
            } ${
              calibrada
                ? 'bg-emerald-950/45 border-emerald-500/45 text-emerald-200 hover:bg-emerald-900/50'
                : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-sky-400/70 hover:bg-slate-800'
            }`}
          >
            {calibrada ? (
              <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            ) : (
              <Mic className="w-3.5 h-3.5 text-slate-300 shrink-0" />
            )}
            <span>{calibrada ? 'Calibrar de nuevo' : 'Calibrar mi voz'}</span>
          </button>
        </div>
      )}

      {fase === 'poca_voz' && (
        <p role="alert" className="text-[11px] text-amber-300 leading-snug">
          Casi no te oímos. Acércate al micrófono y repite.
        </p>
      )}

      {fase === 'sin_microfono' && (
        <p role="alert" className="text-[11px] text-amber-300 leading-snug">
          No pudimos usar el micrófono.
        </p>
      )}

      {(fase === 'silencio' || fase === 'habla') && (
        <div className="rounded-lg bg-slate-900/90 border border-slate-700/80 p-3 space-y-2.5">
          {fase === 'silencio' ? (
            <p className="text-sm font-semibold text-slate-100">No hables</p>
          ) : (
            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-wider text-sky-300 font-medium">
                Lee en voz normal:
              </p>
              <p className="text-base sm:text-lg font-bold text-slate-50 leading-snug">
                En Valdeluna nadie habla después de las nueve
              </p>
              <p className="text-[11px] text-slate-400">
                Repite la frase si terminas antes.
              </p>
            </div>
          )}

          <div className="h-2 w-full rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
            <div
              ref={progressBarRef}
              className={`h-full w-full origin-left ${
                fase === 'silencio' ? 'bg-slate-400' : 'bg-sky-400'
              }`}
              style={{ transform: 'scaleX(0)' }}
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={cancelar}
              className="px-3 py-1 rounded-md border border-slate-700 bg-slate-950 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {fase === 'prueba' && (
        <div className="rounded-lg bg-slate-900/90 border border-slate-700/80 p-3 space-y-2.5">
          <p className="text-xs font-semibold text-slate-100">
            Prueba a susurrar y a gritar
          </p>

          <div className="grid grid-cols-3 gap-1.5" aria-label="Medidor de nivel de voz">
            <div
              ref={zone1Ref}
              className="rounded-md border px-2 py-2 text-center text-[11px] font-semibold"
              style={{
                backgroundColor: ZONE_IDLE_BG,
                borderColor: ZONE_IDLE_BORDER,
                color: ZONE_IDLE_COLOR,
              }}
            >
              Susurro
            </div>
            <div
              ref={zone2Ref}
              className="rounded-md border px-2 py-2 text-center text-[11px] font-semibold"
              style={{
                backgroundColor: ZONE_IDLE_BG,
                borderColor: ZONE_IDLE_BORDER,
                color: ZONE_IDLE_COLOR,
              }}
            >
              Normal
            </div>
            <div
              ref={zone3Ref}
              className="rounded-md border px-2 py-2 text-center text-[11px] font-semibold"
              style={{
                backgroundColor: ZONE_IDLE_BG,
                borderColor: ZONE_IDLE_BORDER,
                color: ZONE_IDLE_COLOR,
              }}
            >
              Grito
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={cancelar}
              className="px-3 py-1 rounded-md border border-slate-700 bg-slate-950 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={cancelar}
              className="px-3 py-1 rounded-md border border-emerald-500/70 bg-emerald-950/75 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/75 transition-colors"
            >
              Listo
            </button>
          </div>
        </div>
      )}

      <p className="text-[11px] text-slate-500">
        Con audífonos el juego no se oye a sí mismo.
      </p>
    </div>
  );
};
