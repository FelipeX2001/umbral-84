import React from 'react';
import './notaObjetivo.css';

/** El objetivo, como una notica de papel pegada con cinta. Al cambiar de texto llega una nota nueva. */
/** Cuando el grupo se traba: una nota del gato que paso por aqui antes, firmada con su huella. */
export const NotaPista: React.FC<{ texto: string; className?: string }> = ({ texto, className = '' }) => (
  <div className={`nota nota-pista ${className}`} role="status">
    <div key={texto} className="nota-papel">
      <span className="sr-only">Pista: </span>
      <p>
        {texto}
        <svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="16.5" rx="5.4" ry="4.4" /><ellipse cx="4.6" cy="10.6" rx="2" ry="2.7" /><ellipse cx="9.3" cy="6.4" rx="2.1" ry="2.9" /><ellipse cx="14.9" cy="6.4" rx="2.1" ry="2.9" /><ellipse cx="19.5" cy="10.6" rx="2" ry="2.7" /></svg>
      </p>
    </div>
  </div>
);

export const NotaObjetivo: React.FC<{ texto: string; className?: string }> = ({ texto, className = '' }) => (
  <div className={`nota ${className}`} role="status">
    <div key={texto} className="nota-papel">
      <span className="sr-only">Objetivo: </span>
      <p>
        {texto.split('\n')[0]}
        {texto.includes('\n') && <small>{texto.split('\n').slice(1).join(' ')}</small>}
      </p>
    </div>
  </div>
);
