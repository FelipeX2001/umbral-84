import React, { useEffect, useState } from 'react';
import type { Medidas } from '../game/rendimiento';

const CALIDAD = { low: 'Baja', medium: 'Media', high: 'Alta' } as const;
const FRENO = { ninguno: 'Va bien', grafica: 'Freno probable: gráficos', procesador: 'Freno probable: procesador' } as const;

/** Medidor de rendimiento. Se prende en Opciones, Imagen. */
export const Medidor: React.FC<{ leer: () => Medidas | null }> = ({ leer }) => {
  const [m, setM] = useState<Medidas | null>(null);
  useEffect(() => {
    const id = window.setInterval(() => setM(leer()), 500);
    return () => window.clearInterval(id);
  }, [leer]);
  if (!m) return null;
  return (
    <div
      className="fixed z-30 px-2.5 py-1 rounded-md pointer-events-none text-left text-[11px] leading-snug font-mono-tabular text-slate-100"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 46px)', left: '39%', maxWidth: '45%', background: 'rgba(4,8,18,.78)' }}
      data-medidor
    >
      <div><b className={m.fps >= 27 ? 'text-emerald-300' : 'text-amber-300'}>{m.fps} FPS</b>{m.tope ? ` de ${m.tope}` : ''} · {FRENO[m.freno]}</div>
      <div>{m.segundos} s: promedio {m.promedio}, peor {m.bajo} · código {m.cpuMs.toFixed(0)} ms</div>
      <div>{CALIDAD[m.calidad]}{m.auto ? ' automática' : ''} · {m.pantalla} · {m.dibujos} dibujos · {Math.round(m.triangulos / 1000)} mil tri · {m.luces} luces</div>
      {m.gpu && <div className="text-slate-400 truncate">{/(Adreno|Mali|PowerVR|Apple|Xclipse)[^,)]*(\) ?\d+)?/i.exec(m.gpu)?.[0] ?? m.gpu}</div>}
    </div>
  );
};
