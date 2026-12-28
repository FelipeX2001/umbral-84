import React from 'react';
import type { Carne } from '../../game/assets/lab3d/labMision';

/** Dibujos que comparten las pantallas del laboratorio. */
export const TINTA_FRASCO: Record<string, string> = {
  rojo: '#d5382f', azul: '#3e78c9', verde: '#5fa84b', 'ámbar': '#e2a126', violeta: '#8657b5', blanco: '#f3eee2',
};

export const Frasco: React.FC<{ color?: string; hueco?: boolean }> = ({ color = 'blanco', hueco = false }) => (
  <svg viewBox="0 0 44 54" className="lab-frasco" role="img" aria-label={hueco ? 'Vacío' : `Frasco ${color}`}>
    {!hueco && <path d="M14 30L8 42Q5 49 12 49H32Q39 49 36 42L30 30Z" fill={TINTA_FRASCO[color] ?? '#999'} />}
    <path d="M16 6H28M18 6V22L6 42Q2 51 11 51H33Q42 51 38 42L26 22V6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={hueco ? '4 5' : undefined} />
  </svg>
);

const PELAJE: Record<string, [string, string]> = {
  naranja: ['#d98236', '#b0611d'], gris: ['#8b9298', '#666d73'], negro: ['#33313a', '#1d1c22'], blanco: ['#efe9dc', '#cfc6b3'],
};
const OJOS: Record<string, string> = { verdes: '#6fb84a', azules: '#4f9bd6', amarillos: '#f0c22e' };

export const FotoGato: React.FC<{ carne: Pick<Carne, 'pelaje' | 'ojos' | 'sena'> }> = ({ carne }) => {
  const [a, b] = PELAJE[carne.pelaje] ?? PELAJE.gris;
  const ojo = OJOS[carne.ojos] ?? '#ccc';
  const tinta = '#241a1c';
  const mordida = carne.sena === 'una oreja mordida';
  return (
    <svg viewBox="0 0 120 120" className="lab-foto" role="img" aria-label={`Gato ${carne.pelaje}, ojos ${carne.ojos}, ${carne.sena}`}>
      <rect width="120" height="120" fill="#7fa3a0" />
      <path d="M22 120Q24 92 60 92T98 120Z" fill="#e9e4d6" stroke={tinta} strokeWidth="3" />
      <path d={`M28 52L30 16L52 32M92 52L${mordida ? '91 34L82 33L84 22' : '90 16'}L68 32`} fill={a} stroke={tinta} strokeWidth="3" strokeLinejoin="round" />
      <path d="M36 34L36 25L45 32M84 38L83 35L76 32" fill="#d99a92" />
      <ellipse cx="60" cy="62" rx="38" ry="34" fill={a} stroke={tinta} strokeWidth="3" />
      <path d="M60 30V42M50 32L52 42M70 32L68 42" stroke={b} strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="60" cy="78" rx="17" ry="12" fill="#f4ecdc" />
      {[44, 76].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="60" rx="9" ry="10" fill={ojo} stroke={tinta} strokeWidth="2.5" />
          <ellipse cx={x} cy="60" rx="2.6" ry="8" fill={tinta} />
        </g>
      ))}
      <path d="M56 72H64L60 77ZM60 77Q58 84 52 82M60 77Q62 84 68 82" fill={tinta} stroke={tinta} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M40 76L20 72M40 80L20 82M80 76L100 72M80 80L100 82" stroke={tinta} strokeWidth="1.6" />
      {carne.sena === 'gafas' && <path d="M31 60A13 13 0 1 0 57 60A13 13 0 1 0 31 60M63 60A13 13 0 1 0 89 60A13 13 0 1 0 63 60M57 58Q60 55 63 58" fill="none" stroke="#8a2420" strokeWidth="4" />}
      {carne.sena === 'corbatín' && <path d="M60 104L42 95V113ZM60 104L78 95V113Z" fill="#b4332f" stroke={tinta} strokeWidth="3" strokeLinejoin="round" />}
      {carne.sena === 'una cicatriz' && <path d="M72 42L88 78M71 52L79 48M75 62L84 58M80 72L88 68" stroke="#a3242a" strokeWidth="3.5" strokeLinecap="round" />}
    </svg>
  );
};

/** La seña ya viene con su articulo o sin el; asi se lee bien en una lista. */
export const mayuscula = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
