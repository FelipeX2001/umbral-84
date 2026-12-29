import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AccionLab } from '../../game/assets/lab3d/labMision';
import type { LabHudState, VoiceMode } from '../../game/types';
import type { ChatMessage } from '../../shared/protocol';
import { RadioChat } from '../RadioChat';
import { FinalLab, HudLab, PanelMontacargasLab, PanelSubestacionLab } from './PantallasLab';
import { PanelCapturadoLab } from './PanelCapturadoLab';
import './labPantallas.css';

export interface LabPantallasProps {
  lab: LabHudState;
  remainingSec: number;
  pausado: boolean;
  tactil: boolean;
  esperando: boolean;
  esAnfitrion: boolean;
  mensajes: ChatMessage[];
  miId: string | null;
  reducedMotion: boolean;
  microfono: boolean;
  modoVoz: VoiceMode;
  hablando: boolean;
  onAccion: (a: AccionLab) => void;
  onCamara: (id: string | null) => void;
  onMarco: (el: HTMLElement | null) => void;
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
    return (
      <div className="lab-fin-caja">
        <FinalLab atrapado={lab.fin.atrapado} tiempo={`Tiempo: ${reloj(lab.fin.elapsedSec)}`} onVolver={p.esAnfitrion ? p.onVolver : undefined} />
        <div className="lab lab-fin-pie" data-ui-control="true">
          {!p.esAnfitrion && <p>Esperando a que el anfitrión vuelva a la sala</p>}
          <button type="button" className="lab-cerrar" onClick={p.onSalir}>Salir al menú</button>
        </div>
      </div>
    );
  }
  if (p.esperando) return null;
  if (lab.rol === 'capturado') return <Capturado {...p} />;
  return (
    <div className={`lab-en-juego ${p.tactil ? 'tactil' : ''}`}>
      <HudLab estado={lab.estado} rol="rescatador" />
      {lab.cruzo && <p className="lab lab-cruzo" role="status">Cruzaste el portal. Espera a los demás.</p>}
      {!p.pausado && lab.panel === 'subestacion' && <PanelSubestacionLab estado={lab.estado} onAccion={p.onAccion} onCerrar={p.onCerrarPanel} />}
      {!p.pausado && lab.panel === 'montacargas' && <PanelMontacargasLab estado={lab.estado} piso={lab.piso} onAccion={p.onAccion} onCerrar={p.onCerrarPanel} />}
    </div>
  );
};

const Capturado: React.FC<LabPantallasProps> = (p) => {
  const marco = useRef<HTMLDivElement | null>(null);
  const [chat, setChat] = useState(false);
  const [leidos, setLeidos] = useState(p.mensajes.length);
  const { onMarco, onEscribiendo, onHablar } = p;
  useEffect(() => {
    onMarco(marco.current);
    return () => onMarco(null);
  }, [onMarco]);
  useEffect(() => { if (chat) setLeidos(p.mensajes.length); }, [chat, p.mensajes.length]);
  useEffect(() => { onEscribiendo(chat); return () => onEscribiendo(false); }, [chat, onEscribiendo]);
  useEffect(() => () => onHablar(false), [onHablar]);
  const nuevos = Math.max(0, p.mensajes.length - leidos);
  const cerrar = useCallback(() => setChat(false), []);
  return (
    <>
      <PanelCapturadoLab
        estado={p.lab.estado}
        camara={p.lab.camara}
        onCamara={p.onCamara}
        onAccion={p.onAccion}
        aviso={p.lab.aviso}
        tiempo={reloj(p.remainingSec)}
        marcoRef={marco}
        extras={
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
        }
      />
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
    </>
  );
};

export default LabPantallas;
