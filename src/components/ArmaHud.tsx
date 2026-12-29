import React from 'react';
import { ARMAS, type ArmaId } from '../shared/armas';
import type { GameHudState } from '../game/types';
import './armaHud.css';

/** Icono de la pistola de agua, con el mismo trazo de los controles. */
export const TRAZO_ARMA: Record<ArmaId, React.ReactNode> = {
  agua: <><path d="M3 11h11.500a2 2 0 0 0 2-2V8H20v5h-3.500M7 11V8.500a3 3 0 0 1 6 0V11M6.5 11l-1.5 8h4l1.5-6" /><path d="M22 7.500h.01M22 10.500h.01M22 13.500h.01" strokeWidth="2.2" /></>,
};

export const ArmaHud: React.FC<{ arma: NonNullable<GameHudState['arma']> }> = ({ arma }) => (
  <div className={`arma-hud ${arma.usando ? 'usando' : ''} ${arma.carga < 12 ? 'seca' : ''}`}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{TRAZO_ARMA[arma.tipo]}</svg>
    {ARMAS[arma.tipo].gasto > 0 && (
      <div role="meter" aria-label={`Carga de la ${ARMAS[arma.tipo].nombre}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={arma.carga}><i style={{ transform: `scaleX(${arma.carga / 100})` }} /></div>
    )}
    <kbd>E</kbd>
  </div>
);

export const AvisoAcecho: React.FC<{ acecho: NonNullable<GameHudState['acecho']>; tactil: boolean }> = ({ acecho, tactil }) => (
  <p className={`acecho ${acecho.mio ? 'mio' : ''} ${tactil ? 'tactil' : ''}`} role="alert">{acecho.texto}</p>
);
