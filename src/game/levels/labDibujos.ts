// No Maúlles: dibujos en lienzo que comparten el tablero de cuchillas y el cuarto del capturado.
import * as THREE from 'three';

/** Lo que va pintado sobre cada cuchilla. El orden es el mismo de EstadoLab.signos. */
export const SIGNOS_TXT = ['el pez', 'la luna', 'la campana', 'la llave', 'la estrella', 'el hueso', 'el ojo', 'la taza'] as const;
type G = CanvasRenderingContext2D;
export const TINTA_HEX: Record<string, string> = { rojo: '#d5382f', azul: '#3e78c9', verde: '#5fa84b', 'ámbar': '#e2a126', violeta: '#8657b5', blanco: '#f3eee2' };
const PELAJE: Record<string, [string, string]> = { naranja: ['#d98236', '#b0611d'], gris: ['#8b9298', '#666d73'], negro: ['#33313a', '#1d1c22'], blanco: ['#efe9dc', '#cfc6b3'] };
const OJOS: Record<string, string> = { verdes: '#6fb84a', azules: '#4f9bd6', amarillos: '#f0c22e' };

/** Signo relleno, centrado en x, y; r es la mitad de su ancho. */
export function dibujarSigno(g: G, n: number, x: number, y: number, r: number, color: string, fondo: string): void {
  g.save(); g.translate(x, y); g.scale(r / 50, r / 50); g.fillStyle = g.strokeStyle = color; g.lineJoin = g.lineCap = 'round'; g.lineWidth = 11;
  const p = (d: string): void => g.fill(new Path2D(d)), l = (d: string): void => g.stroke(new Path2D(d));
  const c = (cx: number, cy: number, q: number, f = color): void => { g.fillStyle = f; g.beginPath(); g.arc(cx, cy, q, 0, 7); g.fill(); g.fillStyle = color; };
  if (n === 0) { p('M-48 0Q-14 -40 22 0L46 -26V26L22 0Q-14 40 -48 0Z'); c(-24, -6, 5, fondo); }
  else if (n === 1) p('M20 -42A46 46 0 1 0 20 42A48 48 0 0 1 20 -42Z');
  else if (n === 2) { p('M-42 26Q-26 14 -26 -10Q-26 -40 0 -42Q26 -40 26 -10Q26 14 42 26Z'); c(0, 37, 9); }
  else if (n === 3) { l('M-28 0m-14 0a14 14 0 1 0 28 0a14 14 0 1 0 -28 0M-14 0H44V18M24 0V16'); }
  else if (n === 4) p('M0 -48L13 -15L48 -14L20 8L30 42L0 22L-30 42L-20 8L-48 -14L-13 -15Z');
  else if (n === 5) { g.lineWidth = 17; l('M-26 0H26'); c(-34, -11, 13); c(-34, 11, 13); c(34, -11, 13); c(34, 11, 13); }
  else if (n === 6) { p('M-48 0Q0 -48 48 0Q0 48 -48 0Z'); c(0, 0, 17, fondo); c(0, 0, 9); }
  else { p('M-38 -22H22V14Q22 36 0 36H-16Q-38 36 -38 14Z'); g.lineWidth = 9; l('M22 -10H32Q42 -10 42 2Q42 16 24 16'); l('M-22 -34V-44M-6 -34V-46M10 -34V-44'); }
  g.restore();
}

/** Foto del gato del carne, en un cuadro de 120 x 120 desde x, y. */
export function dibujarGato(g: G, x: number, y: number, lado: number, f: { pelaje: string; ojos: string; sena: string }): void {
  const [a, b] = PELAJE[f.pelaje] ?? PELAJE.gris, ojo = OJOS[f.ojos] ?? '#ccc', t = '#241a1c';
  g.save(); g.translate(x, y); g.scale(lado / 120, lado / 120); g.beginPath(); g.rect(0, 0, 120, 120); g.clip(); g.lineJoin = g.lineCap = 'round';
  const p = (d: string, rell: string | null, borde: string | null = t, ancho = 3): void => { const q = new Path2D(d); if (rell) { g.fillStyle = rell; g.fill(q); } if (borde) { g.strokeStyle = borde; g.lineWidth = ancho; g.stroke(q); } };
  const e = (cx: number, cy: number, rx: number, ry: number, rell: string, ancho = 0): void => { g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, 7); g.fillStyle = rell; g.fill(); if (ancho) { g.strokeStyle = t; g.lineWidth = ancho; g.stroke(); } };
  g.fillStyle = '#7fa3a0'; g.fillRect(0, 0, 120, 120);
  p('M22 120Q24 92 60 92T98 120Z', '#e9e4d6');
  p(`M28 52L30 16L52 32M92 52L${f.sena === 'una oreja mordida' ? '91 34L82 33L84 22' : '90 16'}L68 32`, a);
  p('M36 34L36 25L45 32M84 38L83 35L76 32', '#d99a92', null);
  e(60, 62, 38, 34, a, 3); p('M60 30V42M50 32L52 42M70 32L68 42', null, b, 4); e(60, 78, 17, 12, '#f4ecdc');
  for (const o of [44, 76]) { e(o, 60, 9, 10, ojo, 2.5); e(o, 60, 2.6, 8, t); }
  p('M56 72H64L60 77ZM60 77Q58 84 52 82M60 77Q62 84 68 82', null, t, 2.5); p('M40 76L20 72M40 80L20 82M80 76L100 72M80 80L100 82', null, t, 1.6);
  if (f.sena === 'gafas') { p('M57 58Q60 55 63 58', null, '#8a2420', 4); for (const o of [44, 76]) { g.beginPath(); g.arc(o, 60, 13, 0, 7); g.stroke(); } }
  if (f.sena === 'corbatín') p('M60 104L42 95V113ZM60 104L78 95V113Z', '#b4332f');
  if (f.sena === 'una cicatriz') p('M72 42L88 78M71 52L79 48M75 62L84 58M80 72L88 68', null, '#a3242a', 3.5);
  g.restore();
}

export function dibujarFrasco(g: G, x: number, y: number, alto: number, color: string): void {
  g.save(); g.translate(x - (alto * 22) / 54, y); g.scale(alto / 54, alto / 54);
  g.fillStyle = TINTA_HEX[color] ?? '#999'; g.fill(new Path2D('M14 30L8 42Q5 49 12 49H32Q39 49 36 42L30 30Z'));
  g.strokeStyle = '#241a1c'; g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.stroke(new Path2D('M16 6H28M18 6V22L6 42Q2 51 11 51H33Q42 51 38 42L26 22V6')); g.restore();
}

export interface Lienzo { g: G; tex: THREE.CanvasTexture; ancho: number; alto: number; listo: () => void }
export function lienzo(ancho: number, alto: number, aniso = 4): Lienzo {
  const c = document.createElement('canvas'); c.width = ancho; c.height = alto;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso;
  return { g: c.getContext('2d')!, tex, ancho, alto, listo: () => { tex.needsUpdate = true; } };
}
