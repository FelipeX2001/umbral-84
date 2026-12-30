import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AccionLab } from '../../game/assets/lab3d/labMision';
import type { LabHudState, VoiceMode } from '../../game/types';
import type { ChatMessage } from '../../shared/protocol';
import { NotaObjetivo, NotaPista } from '../NotaObjetivo';
import { capturadoLab } from '../../shared/guia';
import { RadioChat } from '../RadioChat';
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
  mensajes: ChatMessage[];
  miId: string | null;
  reducedMotion: boolean;
  microfono: boolean;
  modoVoz: VoiceMode;
  hablando: boolean;
  onAccion: (a: AccionLab) => void;
  onCabina: (o: { girar?: [number, number]; tocar?: [number, number]; voltear?: number; zona?: ZonaCabina | null }) => void;
  /** guarda que hacer cuando se toca el telefono del escritorio */
  onTelefono: (f: (() => void) | null) => void;
  onCerrarPanel: () => void;
  onChat: (texto: string) => void;
  onEscribiendo: (si: boolean) => void;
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
  const [chat, setChat] = useState(false);
  const [leidos, setLeidos] = useState(p.mensajes.length);
  const { onEscribiendo, onHablar, onCabina, onTelefono, pausado } = p;
  const dedo = useRef<{ id: number; x: number; y: number; x0: number; y0: number; movio: boolean } | null>(null);
  const zona = p.lab.cabina?.zona ?? null;
  const bateria = p.lab.estado.capturado?.bateria ?? 0;
  const sitios = p.lab.estado.capturado?.haySirena ? SITIOS : SITIOS.slice(0, 6);
  useEffect(() => { if (chat) setLeidos(p.mensajes.length); }, [chat, p.mensajes.length]);
  useEffect(() => { onEscribiendo(chat); return () => onEscribiendo(false); }, [chat, onEscribiendo]);
  useEffect(() => () => onHablar(false), [onHablar]);
  useEffect(() => { onTelefono(() => setChat(true)); return () => onTelefono(null); }, [onTelefono]);
  useEffect(() => {
    if (chat || pausado) return;
    const tecla = (ev: KeyboardEvent): void => {
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
      const n = '12345678'.indexOf(ev.key);
      if (ev.key && n >= 0) onCabina({ zona: SITIOS[n][0] });
      else if (ev.code === 'KeyA' || ev.code === 'ArrowLeft') onCabina({ voltear: -1 });
      else if (ev.code === 'KeyD' || ev.code === 'ArrowRight') onCabina({ voltear: 1 });
      else if (ev.code === 'KeyS' || ev.code === 'ArrowDown') onCabina({ zona: null });
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [chat, pausado, onCabina]);
  const nuevos = Math.max(0, p.mensajes.length - leidos);
  const cerrar = useCallback(() => setChat(false), []);
  const soltar = (ev: React.PointerEvent<HTMLDivElement>): void => {
    const d = dedo.current;
    if (!d || d.id !== ev.pointerId) return;
    dedo.current = null;
    if (d.movio || ev.type !== 'pointerup') return;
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
          dedo.current = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, movio: false };
          ev.currentTarget.setPointerCapture?.(ev.pointerId);
        }}
        onPointerMove={(ev) => {
          const d = dedo.current;
          if (!d || d.id !== ev.pointerId) return;
          if (Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) > 10) d.movio = true;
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
          <button type="button" className="lab-boton" aria-pressed={chat} onClick={() => setChat((v) => !v)}>
            Chat{nuevos > 0 && <b>{nuevos}</b>}
          </button>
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
        <button type="button" className="cabina-volver" onClick={() => onCabina({ zona: null })}>Alejarse</button>
      ) : (
        <>
          <button type="button" className="cabina-lado izq" aria-label="Mirar a la izquierda" onClick={() => onCabina({ voltear: -1 })}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5L8 12L15 19" /></svg></button>
          <button type="button" className="cabina-lado der" aria-label="Mirar a la derecha" onClick={() => onCabina({ voltear: 1 })}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5L16 12L9 19" /></svg></button>
        </>
      ))}
      {p.lab.aviso && <p className="cabina-aviso" role="status">{p.lab.aviso}</p>}
      <nav className="sr-only" aria-label="Acercarse a">
        {sitios.map(([z, t]) => <button key={z} type="button" tabIndex={-1} onClick={() => onCabina({ zona: z })}>{t}</button>)}
      </nav>
      <p className="sr-only" aria-live="polite">{p.lab.cabina?.texto}</p>
      {chat && (
        <RadioChat
          messages={p.mensajes}
          myPlayerId={p.miId}
          reducedMotion={p.reducedMotion}
          onSendChat={p.onChat}
          onClose={cerrar}
          closeLabel="Cerrar"
          title="Radio"
          autoFocusInput
          variant="side"
          className="fixed z-30 right-3 top-16 w-[min(340px,92vw)] max-h-[60dvh]"
        />
      )}
    </div>
  );
};

export default LabPantallas;
