import React from 'react';
import { tramos, type CierrePartida as Cierre } from '../shared/cierre';
import type { TiemposPartida } from '../shared/tiempos';
import { VerTiempos } from './TiemposPartida';
import './cierrePartida.css';

interface Props {
  cierre: Cierre;
  esAnfitrion: boolean;
  /** jugadores conectados, contando al anfitrion */
  conectados: number;
  /** los que ya dijeron que si, sin contar al anfitrion */
  listos: number;
  yoListo: boolean;
  tiempos: TiemposPartida | null;
  onOtraVez: () => void;
  onSala: () => void;
}

/** Hoja de papel al acabarse el tiempo: hasta donde llegaron, que falto y su mejor intento. */
export const CierrePartida: React.FC<Props> = ({ cierre, esAnfitrion, conectados, listos, yoListo, tiempos, onOtraVez, onSala }) => {
  const { avance, mejorAntes } = cierre;
  const record = mejorAntes !== null && mejorAntes !== undefined && avance > mejorAntes;
  const faltan = Math.max(0, conectados - 1 - listos);
  const puede = conectados >= 2 && faltan === 0;
  const boton = !esAnfitrion ? (yoListo ? 'Listo. Falta el anfitrión' : 'Jugar otra vez')
    : conectados < 2 ? 'Falta otro jugador' : faltan > 0 ? (faltan === 1 ? 'Falta que acepte uno' : `Falta que acepten ${faltan}`) : 'Jugar otra vez';
  return (
    <div className="cierre" role="dialog" aria-modal="true" aria-labelledby="cierre-titulo" data-ui-control="true">
      <section>
        <h2 id="cierre-titulo">{avance >= 75 ? '¡Tan cerca!' : 'Se acabó el tiempo'}</h2>
        <p>{cierre.falto}</p>
        <div className="cierre-ruta" role="img" aria-label={`Recorrieron el ${avance} % del camino a casa`}>
          <i style={{ width: `${avance}%` }} />
          {tramos(cierre.inicio).map((t) => <span key={t.nombre} style={{ left: `${t.en}%` }}>{t.nombre}</span>)}
          <span className="casa" style={{ left: '100%' }}>Casa</span>
          {mejorAntes !== null && mejorAntes !== undefined && !record && <em style={{ left: `${mejorAntes}%` }} />}
          <b style={{ left: `${avance}%` }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3l5 4h6l5-4v11a8 7 0 0 1-16 0z" /><circle cx="9" cy="13" r="1.5" /><circle cx="15" cy="13" r="1.5" /></svg>
          </b>
        </div>
        <p className="cierre-marca">
          {mejorAntes === null || mejorAntes === undefined ? avance < 5 ? 'Apenas iban empezando.' : `Llegaron al ${avance} % del camino a casa.`
            : record ? `¡Su mejor intento! ${avance} % del camino. Antes: ${mejorAntes} %.`
              : `Esta vez: ${avance} %. Su mejor intento: ${mejorAntes} %.`}
        </p>
        <div className="cierre-botones">
          <button type="button" className="si" disabled={esAnfitrion ? !puede : yoListo} onClick={onOtraVez}>{boton}</button>
          <button type="button" className="no" onClick={onSala}>Ir a la sala</button>
          {esAnfitrion && <VerTiempos tiempos={tiempos} className="no" />}
        </div>
      </section>
    </div>
  );
};
