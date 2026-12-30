import React, { useCallback, useEffect, useRef } from 'react';
import type { AccionLab } from '../../game/assets/lab3d/labMision';
import type { LabHudState, VoiceMode } from '../../game/types';
import { NotaObjetivo, NotaPista } from '../NotaObjetivo';
import { capturadoLab } from '../../shared/guia';
import { Palanca } from './Palanca';
import type { ZonaCabina } from '../../game/levels/labCabina';
import type { TiemposPartida } from '../../shared/tiempos';
import { FinalLab, HudLab, PanelMontacargasLab } from './PantallasLab';
import './lab.css';
import './cabina.css';
import './labPantallas.css';

export interface LabPantallasProps {
  lab: LabHudState;
  remainingSec: number;
  pausado: boolean;
  tactil: boolean;
  esperando: boolean;
  esAnfitrion: boolean;
  tiempos: TiemposPartida | null;
  nombres: string[];
  /** nota de ayuda si el grupo se traba */
  pista: string | null;
  reducedMotion: boolean;
  microfono: boolean;
  modoVoz: VoiceMode;
  hablando: boolean;
  onAccion: (a: AccionLab) => void;
  onCabina: (o: { girar?: [number, number]; tocar?: [number, number]; voltear?: number; zona?: ZonaCabina | null; caminar?: [number, number]; camara?: number }) => void;
  onCerrarPanel: () => void;
  onMicrofono: () => void;
  onHablar: (si: boolean) => void;
  onPausa: () => void;
  onVolver: () => void;
  onSalir: () => void;
}

const reloj = (s: number): string => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Todo lo que el laboratorio pone encima del juego. */
export const LabPantallas: React.FC<LabPantallasProps> = (p) => {
  const { lab } = p;
  if (lab.fin) {
    if (!lab.enCasa) return null;
    return <FinalLab tiempo={`Tiempo: ${reloj(lab.fin.elapsedSec)}`} nombres={p.nombres} tiempos={p.esAnfitrion ? p.tiempos : null} onVolver={p.esAnfitrion ? p.onVolver : undefined} onSalir={p.onSalir} />;
  }
  if (p.esperando) return null;
  if (lab.rol === 'capturado') return <Capturado {...p} />;
  return (
    <div className={`lab-en-juego ${p.tactil ? 'tactil' : ''}`}>
      <HudLab estado={lab.estado} rol="rescatador" />
      {lab.cruzo && <p className="lab lab-cruzo" role="status">Cruzaste el portal. Espera a los demás.</p>}
      {!p.pausado && lab.panel === 'montacargas' && <PanelMontacargasLab estado={lab.estado} piso={lab.piso} onAccion={p.onAccion} onCerrar={p.onCerrarPanel} />}
    </div>
  );
};

const SITIOS: [ZonaCabina, string][] = [['corcho', 'Corcho'], ['monitor', 'Monitor'], ['plano', 'Plano'], ['relojes', 'Relojes de presión'], ['grabadora', 'Grabadora'], ['botones', 'Palancas del Pozo'], ['sirena', 'Sirena'], ['gustos', 'Silbidos de los monstruos']];

/** El capturado juega en un cuarto 3D (labCabina.ts). Aqui solo van los toques, la bateria, el tiempo y la voz. */
const Capturado: React.FC<LabPantallasProps> = (p) => {
  const { onHablar, onCabina, pausado } = p;
  const dedo = useRef<{ id: number; x: number; y: number; x0: number; y0: number; desde: number; movio: boolean } | null>(null);
  const zona = p.lab.cabina?.zona ?? null;
  const zonaRef = useRef(zona);
  zonaRef.current = zona;
  const bateria = p.lab.estado.capturado?.bateria ?? 0;
  const sitios = p.lab.estado.capturado?.haySirena ? SITIOS : SITIOS.slice(0, 6);
  useEffect(() => () => onHablar(false), [onHablar]);
  useEffect(() => {
    if (pausado) return;
    const teclas = new Set<string>();
    const caminar = (): void => {
      const v = (a: string, b: string): number => (teclas.has(a) ? 1 : 0) - (teclas.has(b) ? 1 : 0);
      onCabina({ caminar: [v('KeyD', 'KeyA'), v('KeyW', 'KeyS')] });
    };
    const tecla = (ev: KeyboardEvent): void => {
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
      const n = '12345678'.indexOf(ev.key);
      if (ev.key && n >= 0) onCabina({ zona: SITIOS[n][0] });
      else if (/^Key[WASD]$/.test(ev.code)) { if (!ev.repeat) { teclas.add(ev.code); caminar(); } }
      else if (ev.code === 'ArrowLeft') onCabina(zonaRef.current === 'monitor' ? { camara: -1 } : { voltear: -1 });
      else if (ev.code === 'ArrowRight') onCabina(zonaRef.current === 'monitor' ? { camara: 1 } : { voltear: 1 });
      else if (ev.code === 'ArrowDown') onCabina({ zona: null });
    };
    const suelta = (ev: KeyboardEvent): void => { if (teclas.delete(ev.code)) caminar(); };
    const nada = (): void => { teclas.clear(); onCabina({ caminar: [0, 0] }); };
    window.addEventListener('keydown', tecla);
    window.addEventListener('keyup', suelta);
    window.addEventListener('blur', nada);
    return () => {
      window.removeEventListener('keydown', tecla);
      window.removeEventListener('keyup', suelta);
      window.removeEventListener('blur', nada);
      nada();
    };
  }, [pausado, onCabina]);
  const mover = useCallback((x: number, y: number) => onCabina({ caminar: [x, y] }), [onCabina]);
  const soltar = (ev: React.PointerEvent<HTMLDivElement>): void => {
    const d = dedo.current;
    if (!d || d.id !== ev.pointerId) return;
    dedo.current = null;
    // Un toque corto con el dedo siempre se corre un poco: sigue siendo un toque
    const corrido = Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0);
    if (ev.type !== 'pointerup' || (d.movio && (corrido > 30 || performance.now() - d.desde > 350))) return;
    const r = ev.currentTarget.getBoundingClientRect();
    onCabina({ tocar: [((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2] });
  };
  return (
    <div className="lab cabina" data-ui-control="true">
      <div
        className={`cabina-vista ${zona ? 'cerca' : ''}`}
        aria-hidden="true"
        onPointerDown={(ev) => {
          if (dedo.current) return;
          dedo.current = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, desde: performance.now(), movio: false };
          ev.currentTarget.setPointerCapture?.(ev.pointerId);
        }}
        onPointerMove={(ev) => {
          const d = dedo.current;
          if (!d || d.id !== ev.pointerId) return;
          if (Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) > (ev.pointerType === 'mouse' ? 8 : 16)) d.movio = true;
          if (d.movio) onCabina({ girar: [(ev.clientX - d.x) * 0.0046, (ev.clientY - d.y) * 0.0036] });
          d.x = ev.clientX;
          d.y = ev.clientY;
        }}
        onPointerUp={soltar}
        onPointerCancel={soltar}
      />
      <header className="cabina-arriba">
        <div className={`lab-bateria ${bateria < 25 ? 'baja' : ''}`} role="meter" aria-label="Batería" aria-valuemin={0} aria-valuemax={100} aria-valuenow={bateria}>
          <div><i style={{ transform: `scaleX(${bateria / 100})` }} /></div>
        </div>
        <time>{reloj(p.remainingSec)}</time>
        <div className="lab-extras">
          {p.microfono && p.modoVoz === 'ptt' ? (
            <button
              type="button"
              className={`lab-boton ${p.hablando ? 'vivo' : ''}`}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); p.onHablar(true); }}
              onPointerUp={() => p.onHablar(false)}
              onPointerCancel={() => p.onHablar(false)}
            >
              Mantén para hablar
            </button>
          ) : (
            <button type="button" className={`lab-boton ${p.hablando ? 'vivo' : ''}`} aria-pressed={p.microfono} onClick={p.onMicrofono}>
              {p.microfono ? 'Micrófono activo' : 'Activar micrófono'}
            </button>
          )}
          <button type="button" className="lab-boton" onClick={p.onPausa}>Pausa</button>
        </div>
      </header>
      {!zona && (
        <div className="cabina-objetivo">
          {p.pista ? <NotaPista texto={p.pista} /> : <NotaObjetivo texto={capturadoLab(p.lab.estado)} />}
        </div>
      )}
      {!pausado && (zona ? (
        <>
          <button type="button" className="cabina-volver" onClick={() => onCabina({ zona: null })}>Alejarse</button>
          {zona === 'monitor' && (
            <div className="cabina-camaras" role="group" aria-label="Cambiar de cámara">
              <button type="button" aria-label="Cámara anterior" onClick={() => onCabina({ camara: -1 })}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5L8 12L15 19" /></svg></button>
              <button type="button" aria-label="Cámara siguiente" onClick={() => onCabina({ camara: 1 })}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5L16 12L9 19" /></svg></button>
            </div>
          )}
        </>
      ) : (
        <>
          {p.tactil && <Palanca onMover={mover} />}
          <button type="button" className="cabina-lado izq" aria-label="Mirar a la izquierda" onClick={() => onCabina({ voltear: -1 })}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5L8 12L15 19" /></svg></button>
          <button type="button" className="cabina-lado der" aria-label="Mirar a la derecha" onClick={() => onCabina({ voltear: 1 })}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5L16 12L9 19" /></svg></button>
        </>
      ))}
      {p.lab.aviso && <p className="cabina-aviso" role="status">{p.lab.aviso}</p>}
      <nav className="sr-only" aria-label="Acercarse a">
        {sitios.map(([z, t]) => <button key={z} type="button" tabIndex={-1} onClick={() => onCabina({ zona: z })}>{t}</button>)}
      </nav>
      <p className="sr-only" aria-live="polite">{p.lab.cabina?.texto}</p>
    </div>
  );
};

export default LabPantallas;
