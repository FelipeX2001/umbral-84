import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { NOMBRE_ZONA, comoTexto, encabezado, minutos, type TiemposPartida as Tiempos } from '../shared/tiempos';
import { PanelMenu } from './PanelMenu';

const Fila: React.FC<{ texto: string; seg: number; ayudas: number; falta?: boolean }> = ({ texto, seg, ayudas, falta }) => (
  <div className={falta ? 'pm-falta' : undefined}>
    <dt>{texto}{ayudas > 0 && <small>{ayudas === 1 ? 'Les llegó 1 ayuda' : `Les llegaron ${ayudas} ayudas`}</small>}</dt>
    <dd className="font-mono-tabular">{minutos(seg)}</dd>
  </div>
);

/** Boton y hoja con lo que tardo cada paso. Solo se le muestra al anfitrion. */
export const VerTiempos: React.FC<{ tiempos: Tiempos | null; className?: string; texto?: string }> = ({ tiempos: t, className, texto = 'Ver tiempos' }) => {
  const [abierto, setAbierto] = useState(false);
  const [copia, setCopia] = useState<'no' | 'si' | 'fallo'>('no');
  if (!t) return null;
  const copiar = async (): Promise<void> => {
    try { await navigator.clipboard.writeText(comoTexto(t)); setCopia('si'); } catch { setCopia('fallo'); }
  };
  const zonas = [...new Set([...t.pasos.map((p) => p.zona), ...(t.pendiente ? [t.pendiente.zona] : [])])];
  return (
    <>
      <button type="button" className={className} onClick={() => { setCopia('no'); setAbierto(true); }}>{texto}</button>
      {abierto && createPortal(
        <div className="pm-encima">
          <PanelMenu titulo="Tiempos" cerrar="Cerrar tiempos" onClose={() => setAbierto(false)}>
            <p className="pm-nota">{encabezado(t)}. Cada tiempo se cuenta desde el paso anterior.</p>
            {zonas.map((z) => (
              <section key={z} className="pm-zona">
                <h3>{NOMBRE_ZONA[z]}</h3>
                <dl className="pm-teclas pm-tiempos">
                  {t.pasos.filter((p) => p.zona === z).map((p, i) => <Fila key={i} texto={p.nombre} seg={p.seg} ayudas={p.ayudas} />)}
                  {t.pendiente?.zona === z && <Fila texto={t.pendiente.texto} seg={t.pendiente.seg} ayudas={t.pendiente.ayudas} falta />}
                </dl>
              </section>
            ))}
            <button type="button" className="pm-principal" onClick={() => void copiar()}>{copia === 'si' ? 'Copiado' : 'Copiar tiempos'}</button>
            {copia === 'fallo' && <p className="pm-nota" role="alert">El navegador no dejó copiar. Toma una captura de esta hoja.</p>}
          </PanelMenu>
        </div>,
        document.body,
      )}
    </>
  );
};
