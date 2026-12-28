import React, { useEffect, useState } from 'react';
import { Camera, DoorClosed, DoorOpen, Phone } from 'lucide-react';
import { PUERTAS_CAPTURADO, type EstadoLab } from '../../game/assets/lab3d/labMision';
import { CAMARAS_LAB, PUERTAS, SALAS, TELEFONOS, pisoDe } from '../../game/assets/lab3d/labLayout';

/** Medidas y camara con que se dibujaron los planos (planosLab.ts). */
const ANCHO = 1400, ALTO = 888, PPM = 1400 / 82, SEN = Math.sin((58 * Math.PI) / 180);
const px = (x: number): string => `${((700 + x * PPM) / ANCHO) * 100}%`;
const pz = (z: number): string => `${((444 + (z * SEN + 4.33) * PPM) / ALTO) * 100}%`;
const titulo = (id: string): string => SALAS.find((s) => s.id === id)?.titulo ?? '';
export const nombreCamara = (id: string): string => { const c = CAMARAS_LAB.find((q) => q.id === id); return c ? titulo(c.sala) : ''; };

/** Las camaras estan en el techo: el piso sale del cuarto, no de su altura. */
export const pisoCamara = (id: string): number => { const c = CAMARAS_LAB.find((q) => q.id === id); return SALAS.find((s) => s.id === c?.sala)?.piso ?? 1; };
const CAMARAS = CAMARAS_LAB.map((c) => {
  // Se dibuja un poco adentro del cuarto, no en la esquina, para que no la tape la pared
  return { id: c.id, sala: c.sala, piso: pisoCamara(c.id), x: c.x + Math.sin(c.yaw) * 1.7, z: c.z + Math.cos(c.yaw) * 1.7 + 0.6, yaw: c.yaw };
});
const CERRABLES = PUERTAS.filter((p) => PUERTAS_CAPTURADO.includes(p.id));

export interface PlanoLabProps {
  estado: EstadoLab;
  piso: number;
  camara: string | null;
  onCamara: (id: string) => void;
  onTelefono: (id: string) => void;
  onPuerta: (id: string) => void;
}

export const PlanoLab: React.FC<PlanoLabProps> = ({ estado, piso, camara, onCamara, onTelefono, onPuerta }) => {
  const [planos, setPlanos] = useState<readonly string[] | null>(null);
  useEffect(() => {
    let vivo = true;
    void import('./planosLab').then((m) => { if (vivo) setPlanos(m.PLANOS_LAB); });
    return () => { vivo = false; };
  }, []);
  const bateria = estado.capturado?.bateria ?? 0;
  const apagado = estado.pisosApagados.includes(piso);
  return (
    <div className={`lab-plano ${apagado ? 'apagado' : ''}`}>
      {planos && <img src={planos[piso]} alt="" draggable={false} />}
      {CERRABLES.filter((p) => p.piso === piso).map((p) => {
        const cerrada = estado.cerradas.includes(p.id);
        const puede = estado.energia && !cerrada && bateria >= 25;
        return (
          <button key={p.id} type="button" className={`lab-marca puerta ${cerrada ? 'cerrada' : ''}`} style={{ left: px(p.x), top: pz(p.z) }} disabled={!puede}
            aria-label={cerrada ? 'Puerta cerrada' : 'Cerrar esta puerta 10 segundos'} onClick={() => onPuerta(p.id)}>
            {cerrada ? <DoorClosed /> : <DoorOpen />}
            <span>{cerrada ? 'Cerrada' : estado.energia ? 'Cerrar 10 s (25)' : 'Sin energía'}</span>
          </button>
        );
      })}
      {TELEFONOS.filter((t) => pisoDe(t.y) === piso).map((t) => (
        <button key={t.id} type="button" className="lab-marca telefono" style={{ left: px(t.x), top: pz(t.z) }} disabled={bateria < 20} aria-label="Hacer sonar el teléfono" onClick={() => onTelefono(t.id)}>
          <Phone /><span>Hacer sonar (20)</span>
        </button>
      ))}
      {CAMARAS.filter((c) => c.piso === piso).map((c) => (
        <button key={c.id} type="button" className={`lab-marca camara ${camara === c.id ? 'activa' : ''}`} style={{ left: px(c.x), top: pz(c.z) }} aria-pressed={camara === c.id} aria-label={`Cámara: ${titulo(c.sala)}`} onClick={() => onCamara(c.id)}>
          <svg className="lab-cono" viewBox="-60 -60 120 120" aria-hidden="true" style={{ transform: `rotate(${(Math.atan2(Math.cos(c.yaw) * SEN, Math.sin(c.yaw)) * 180) / Math.PI}deg)` }}><path d="M0 0L56 -26Q66 0 56 26Z" /></svg>
          <Camera /><span>{titulo(c.sala)}</span>
        </button>
      ))}
    </div>
  );
};
