import React, { useState } from 'react';
import { CAT_ROSTER, type CatModelId } from '../game/characters';
import { MAULLIDOS, type Maullido } from '../shared/maullidos';
import { PanelMenu } from './PanelMenu';

export type OirGato = (gato: CatModelId, tono: Maullido) => void;

/** Diccionario para aprenderse las voces: un renglon por gato, un boton por maullido. */
export const VocesGatos: React.FC<{ onOir: OirGato }> = ({ onOir }) => (
  <>
    <p className="pm-nota">La voz te dice quién es. El ritmo te dice qué quiere decir. Tócalos para aprendértelos.</p>
    <table className="pm-voces">
      <thead>
        <tr><td />{MAULLIDOS.map((m) => <th key={m.id} scope="col">{m.nombre}<small>{m.ritmo}</small></th>)}</tr>
      </thead>
      <tbody>
        {CAT_ROSTER.map((c) => (
          <tr key={c.id}>
            <th scope="row"><i style={{ background: c.accentHex }} />{c.name}</th>
            {MAULLIDOS.map((m) => (
              <td key={m.id}>
                <button type="button" onClick={() => onOir(c.id, m.id)} aria-label={`Oír a ${c.name}: ${m.nombre}`}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.500v13l10.500-6.500z" /></svg>
                </button>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
    <p className="pm-nota">Los monstruos también oyen. «Ven» y «Peligro» suenan lejos; «Sí» y «No», poco. Y el Imitador copia la voz de cualquiera: escucha bien el final.</p>
  </>
);

export const BotonVoces: React.FC<{ onOir: OirGato; className?: string }> = ({ onOir, className }) => {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setAbierto(true)}>Oír los maullidos</button>
      {abierto && <PanelMenu titulo="Maullidos" cerrar="Cerrar maullidos" onClose={() => setAbierto(false)}><VocesGatos onOir={onOir} /></PanelMenu>}
    </>
  );
};
