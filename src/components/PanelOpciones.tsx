import React from 'react';
import { Eye, Hand, Mic, Monitor, Volume2 } from 'lucide-react';
import type { GameSettings } from '../game/types';
import { Acordeon, GrupoMenu, PanelMenu } from './PanelMenu';

interface PanelOpcionesProps {
  settings: GameSettings;
  tactil: boolean;
  reducedMotion: boolean;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onClose: () => void;
}

const CALIDAD = [['auto', 'Automática'], ['low', 'Baja'], ['medium', 'Media'], ['high', 'Alta']] as const;
const VISTA = [['third_person', 'Tercera persona'], ['first_person', 'Primera persona']] as const;
const VOZ = [['ptt', 'Mantener para hablar'], ['open', 'Micrófono abierto']] as const;
const SI_NO = [['si', 'Sí'], ['no', 'No']] as const;

function Elegir<T extends string>({ nombre, detalle, valor, opciones, bloqueado, onElegir }: {
  nombre: string;
  detalle?: string;
  valor: T;
  opciones: readonly (readonly [T, string])[];
  bloqueado?: boolean;
  onElegir: (v: T) => void;
}): React.ReactElement {
  return (
    <div className="pm-campo">
      <div><span className="pm-nombre">{nombre}</span>{detalle && <small>{detalle}</small>}</div>
      <div className="pm-opciones" role="radiogroup" aria-label={nombre}>
        {opciones.map(([id, texto]) => (
          <button key={id} type="button" role="radio" className="pm-opcion" aria-checked={valor === id} disabled={bloqueado} onClick={() => onElegir(id)}>
            {texto}
          </button>
        ))}
      </div>
    </div>
  );
}

const Barra: React.FC<{ id: string; nombre: string; valor: number; min: number; max: number; onCambiar: (v: number) => void }> = ({ id, nombre, valor, min, max, onCambiar }) => (
  <div className="pm-campo">
    <div><label htmlFor={`opt-${id}`}>{nombre}</label><output className="font-mono-tabular">{Math.round(valor * 100)}%</output></div>
    <input id={`opt-${id}`} type="range" min={min} max={max} step={0.05} value={valor} onChange={(e) => onCambiar(Number(e.target.value))} />
  </div>
);

const nombreDe = (lista: readonly (readonly [string, string])[], v: string): string => lista.find(([id]) => id === v)?.[1] ?? '';
const pct = (v: number): string => `${Math.round(v * 100)}%`;

export const PanelOpciones: React.FC<PanelOpcionesProps> = ({ settings: s, tactil, reducedMotion, onUpdateSettings: poner, onClose }) => {
  const sacude = s.cameraShake && !reducedMotion;
  const grupos: GrupoMenu[] = [
    {
      id: 'imagen', titulo: 'Imagen', resumen: `Calidad ${nombreDe(CALIDAD, s.quality).toLowerCase()}${s.qualityAuto ? ' automática' : ''}`, Icono: Monitor,
      contenido: (
        <>
          <Elegir
            nombre="Calidad gráfica"
            detalle={s.qualityAuto ? `Ahora: ${nombreDe(CALIDAD, s.quality).toLowerCase()}` : 'Elegida por ti'}
            valor={s.qualityAuto ? 'auto' : s.quality}
            opciones={CALIDAD}
            onElegir={(q) => poner(q === 'auto' ? { qualityAuto: true } : { quality: q, qualityAuto: false })}
          />
          {tactil && <p className="pm-nota">Baja usa luces y materiales simples y va a 30 cuadros por segundo: calienta menos el celular.</p>}
          <Elegir nombre="Medidor de rendimiento" valor={s.medidor ? 'si' : 'no'} opciones={SI_NO} onElegir={(v) => poner({ medidor: v === 'si' })} />
        </>
      ),
    },
    {
      id: 'camara', titulo: 'Cámara', resumen: nombreDe(VISTA, s.cameraView), Icono: Eye,
      contenido: (
        <>
          <Elegir nombre="Vista" valor={s.cameraView} opciones={VISTA} onElegir={(cameraView) => poner({ cameraView })} />
          <Barra id="cam-sens" nombre="Sensibilidad al mirar" valor={s.cameraSensitivity} min={0.5} max={2} onCambiar={(cameraSensitivity) => poner({ cameraSensitivity })} />
          <Elegir nombre="Sacudida de cámara" valor={sacude ? 'si' : 'no'} opciones={SI_NO} bloqueado={reducedMotion} onElegir={(v) => poner({ cameraShake: v === 'si' })} />
          {reducedMotion && <p className="pm-nota">Tu aparato pide menos movimiento: la sacudida, los relámpagos y la distorsión de color quedan apagados.</p>}
        </>
      ),
    },
    {
      id: 'sonido', titulo: 'Sonido', resumen: `Música ${pct(s.musicVolume)}, efectos ${pct(s.sfxVolume)}`, Icono: Volume2,
      contenido: (
        <>
          <Barra id="music-vol" nombre="Música" valor={s.musicVolume} min={0} max={1} onCambiar={(musicVolume) => poner({ musicVolume })} />
          <Barra id="sfx-vol" nombre="Efectos" valor={s.sfxVolume} min={0} max={1} onCambiar={(sfxVolume) => poner({ sfxVolume })} />
        </>
      ),
    },
    {
      id: 'voz', titulo: 'Voz del grupo', resumen: nombreDe(VOZ, s.voiceMode), Icono: Mic,
      contenido: (
        <>
          <Elegir nombre="Cómo hablas" valor={s.voiceMode} opciones={VOZ} onElegir={(voiceMode) => poner({ voiceMode })} />
          <Barra id="voice-vol" nombre="Volumen de tus amigos" valor={s.voiceVolume} min={0} max={1} onCambiar={(voiceVolume) => poner({ voiceVolume })} />
        </>
      ),
    },
  ];
  if (tactil) {
    grupos.push({
      id: 'botones', titulo: 'Botones en pantalla', resumen: `Tamaño ${pct(s.controlSize)}${s.controlsLeftHanded ? ', para zurdos' : ''}`, Icono: Hand,
      contenido: (
        <>
          <Barra id="control-size" nombre="Tamaño" valor={s.controlSize} min={0.75} max={1.3} onCambiar={(controlSize) => poner({ controlSize })} />
          <Barra id="control-opacity" nombre="Opacidad" valor={s.controlOpacity} min={0.35} max={1} onCambiar={(controlOpacity) => poner({ controlOpacity })} />
          <Elegir nombre="Soy zurdo: palanca a la derecha" valor={s.controlsLeftHanded ? 'si' : 'no'} opciones={SI_NO} onElegir={(v) => poner({ controlsLeftHanded: v === 'si' })} />
        </>
      ),
    });
  }
  return (
    <PanelMenu titulo="Opciones" cerrar="Cerrar opciones" onClose={onClose}>
      <Acordeon grupos={grupos} />
    </PanelMenu>
  );
};
