import React, { useEffect } from 'react';
import type { AccionLab, EstadoLab } from '../../game/assets/lab3d/labMision';
import { Frasco, FotoGato, mayuscula } from './PiezasLab';
import './lab.css';
import type { TiemposPartida } from '../../shared/tiempos';
import { VerTiempos } from '../TiemposPartida';

const PISOS = ['Sótano', 'Piso 1', 'Piso 2', 'Piso 3'];

/** Lo que el rescatador ve encima del juego. No tapa clics ni pide foco. */
export const HudLab: React.FC<{ estado: EstadoLab; rol: 'rescatador' | 'capturado' }> = ({ estado: e, rol }) => {
  if (rol === 'capturado') return null;
  const g = e.guardian;
  return (
    <div className="lab lab-hud">
      <div className="lab-hud-izq">
        <p className="lab-objetivo">{e.objetivo}</p>
        {e.etapa === 'sellos' && (
          <ul className="lab-sellos">
            {([['energia', 'Energía'], ['quimico', 'Químico'], ['sonido', 'Sonido']] as const).map(([k, t]) => (
              <li key={k} className={e.sellos[k] ? 'abierto' : ''}>{t}</li>
            ))}
          </ul>
        )}
        {e.humo > 0 && <p className="lab-alerta">Humo en Biología: {e.humo} s</p>}
      </div>

      {e.etapa === 'pelea' && g.rondas > 0 && (
        <div className={`lab-jefe fase-${g.fase}`}>
          <span>{g.fase === 2 ? 'Guardián protegido' : g.fase === 3 ? 'Guardián desatado' : 'Guardián'}</span>
          <div className="lab-barra vida" role="meter" aria-label="Vida del Guardián" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(g.vida * 100)}>
            <i style={{ transform: `scaleX(${g.vida})` }} />
          </div>
          {g.fase !== 2 && (
            <div className="lab-barra calor" role="meter" aria-label="Calor de los núcleos" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(g.calor * 100)}>
              <i style={{ transform: `scaleX(${g.calor})` }} />
            </div>
          )}
        </div>
      )}

      {(e.carne || e.frascosMios) && (
        <div className="lab-manos">
          {e.carne && (
            <div className="lab-carne">
              <FotoGato carne={e.carne} />
              <div>
                <small>Laboratorio Meridiano</small>
                <strong>{e.carne.nombre}</strong>
                <span>Pelaje {e.carne.pelaje}</span>
                <span>Ojos {e.carne.ojos}</span>
                <span>{mayuscula(e.carne.sena)}</span>
              </div>
            </div>
          )}
          {e.frascosMios?.map((c, i) => (
            <div key={`${c}${i}`} className="lab-frasco-mio"><Frasco color={c} /><span>{mayuscula(c)}</span></div>
          ))}
        </div>
      )}
    </div>
  );
};


interface PanelProps { estado: EstadoLab; onAccion: (a: AccionLab) => void; onCerrar: () => void }

const Marco: React.FC<{ titulo: string; onCerrar: () => void; children: React.ReactNode }> = ({ titulo, onCerrar, children }) => {
  useEffect(() => {
    const tecla = (ev: KeyboardEvent): void => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      ev.stopPropagation();
      onCerrar();
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [onCerrar]);
  return (
    <div className="lab lab-modal" data-ui-control="true">
      <section role="dialog" aria-label={titulo} className="lab-caja">
        <header><h2>{titulo}</h2><button type="button" className="lab-cerrar" onClick={onCerrar}>Cerrar</button></header>
        {children}
      </section>
    </div>
  );
};

export const PanelMontacargasLab: React.FC<PanelProps & { piso: number }> = ({ estado, onAccion, onCerrar, piso }) => {
  const abierto3 = estado.etapa === 'reunion' || estado.etapa === 'palancas' || estado.etapa === 'ultimo';
  return (
    <Marco titulo="Montacargas" onCerrar={onCerrar}>
      <div className="lab-pisos-boton">
        {[3, 2, 1, 0].map((p) => {
          const nota = p === piso ? 'Estás aquí' : p === 3 && !abierto3 ? 'Sellado' : '';
          return (
            <button key={p} type="button" disabled={nota !== ''} onClick={() => { onAccion({ accion: 'montacargas', piso: p }); onCerrar(); }}>
              <b>{PISOS[p]}</b><span>{nota}</span>
            </button>
          );
        })}
      </div>
    </Marco>
  );
};

/** Despedida, como una nota de papel sobre el patio de la casa. */
export const FinalLab: React.FC<{ tiempo: string; nombres: string[]; tiempos: TiemposPartida | null; onVolver?: () => void; onSalir: () => void }> = ({ tiempo, nombres, tiempos, onVolver, onSalir }) => (
  <div className="lab lab-final" data-ui-control="true">
    <section>
      <h2>Volvieron a casa</h2>
      <p>{nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]} salieron juntos de Valdeluna.` : 'Salieron de Valdeluna.'}</p>
      <span>{tiempo}</span>
      <div>
        {onVolver && <button type="button" className="lab-boton grande" onClick={onVolver}>Volver a la sala</button>}
        <VerTiempos tiempos={tiempos} className="lab-cerrar" />
        <button type="button" className="lab-cerrar" onClick={onSalir}>Salir al menú</button>
      </div>
      {!onVolver && <small>Esperando a que el anfitrión vuelva a la sala</small>}
    </section>
  </div>
);
