import React, { useEffect } from 'react';
import type { AccionLab, EstadoLab } from '../../game/assets/lab3d/labMision';
import { Frasco, FotoGato, mayuscula } from './PiezasLab';
import './lab.css';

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
        <div className="lab-jefe">
          <span>Guardián</span>
          <div className="lab-barra" role="meter" aria-label="Calor de los núcleos" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(g.calor * 100)}>
            <i style={{ transform: `scaleX(${g.calor})` }} />
          </div>
          <ol aria-label={`Van ${g.ronda} de ${g.rondas} caídas`}>
            {Array.from({ length: g.rondas }, (_, i) => <li key={i} className={i < g.ronda ? 'lista' : ''} />)}
          </ol>
        </div>
      )}
      {e.etapa === 'palancas' && e.portal > 0 && <Cuenta titulo="El portal se cierra" seg={e.portal} grave={e.portal <= 15} />}
      {e.etapa === 'ultimo' && <Cuenta titulo="Corre al portal" seg={e.ultimo} grave />}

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

const Cuenta: React.FC<{ titulo: string; seg: number; grave?: boolean }> = ({ titulo, seg, grave }) => (
  <div className={`lab-cuenta ${grave ? 'grave' : ''}`} role="timer"><span>{titulo}</span><b>{seg}</b></div>
);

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

/** Las cinco cuchillas. El rescatador no ve los amperios: se los tienen que dictar. */
export const PanelSubestacionLab: React.FC<PanelProps> = ({ estado, onAccion, onCerrar }) => (
  <Marco titulo="Subestación" onCerrar={onCerrar}>
    <p className="lab-ayuda">Pregunta por el radio cuáles se suben. Si te equivocas, saltan todas y el ruido se oye lejos.</p>
    <div className="lab-cuchillas">
      {estado.cuchillas.map((arriba, n) => (
        <button key={n} type="button" aria-pressed={arriba} aria-label={`Cuchilla ${n + 1}, ${arriba ? 'arriba' : 'abajo'}`} className={arriba ? 'arriba' : ''} onClick={() => onAccion({ accion: 'cuchilla', n })}>
          <i><u /></i><b>{n + 1}</b>
        </button>
      ))}
    </div>
    <button type="button" className="lab-boton grande" disabled={!estado.cuchillas.some(Boolean)} onClick={() => onAccion({ accion: 'probar_carga' })}>Dar la carga</button>
  </Marco>
);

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

/** Pantalla final. Los nombres los pone quien la usa. */
export const FinalLab: React.FC<{ atrapado: string | null; tiempo: string; onVolver?: () => void }> = ({ atrapado, tiempo, onVolver }) => (
  <div className={`lab lab-final ${atrapado ? 'malo' : ''}`} data-ui-control="true">
    <p>{atrapado ? 'El portal se cerró' : 'Todos cruzaron'}</p>
    <h2>{atrapado ? `${atrapado} se quedó adentro` : 'Salieron de Valdeluna'}</h2>
    <span>{tiempo}</span>
    {onVolver && <button type="button" className="lab-boton grande" onClick={onVolver}>Volver a la sala</button>}
  </div>
);
