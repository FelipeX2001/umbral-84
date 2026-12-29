import React from 'react';
import './notaObjetivo.css';

/** El objetivo, como una notica de papel pegada con cinta. Al cambiar de texto llega una nota nueva. */
export const NotaObjetivo: React.FC<{ texto: string; className?: string }> = ({ texto, className = '' }) => (
  <div className={`nota ${className}`} role="status">
    <div key={texto} className="nota-papel">
      <span className="sr-only">Objetivo: </span>
      <p>{texto}</p>
    </div>
  </div>
);
