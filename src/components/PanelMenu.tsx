import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, type LucideIcon, X } from 'lucide-react';
import './panelMenu.css';

/** Marco comun de los menus. La X y el titulo quedan fijos; si algo no cabe, se desliza por dentro. */
export const PanelMenu: React.FC<{
  titulo: string;
  sobre?: string;
  cerrar: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ titulo, sobre, cerrar, onClose, children }) => {
  const id = useId();
  return (
    <div className="pm-fondo" data-ui-control="true" onClick={onClose}>
      <div className="pm-caja" role="dialog" aria-modal="true" aria-labelledby={id} onClick={(e) => e.stopPropagation()}>
        <div className="pm-cabeza">
          <div>
            {sobre && <p>{sobre}</p>}
            <h2 id={id}>{titulo}</h2>
          </div>
          <button type="button" className="pm-cerrar" onClick={onClose} aria-label={cerrar}>
            <X className="w-6 h-6" />
          </button>
        </div>
        <div className="pm-cuerpo">{children}</div>
      </div>
    </div>
  );
};

export interface GrupoMenu {
  id: string;
  titulo: string;
  resumen: string;
  Icono: LucideIcon;
  contenido: React.ReactNode;
}

/** Un grupo abierto a la vez. */
export const Acordeon: React.FC<{ grupos: GrupoMenu[]; inicial?: string }> = ({ grupos, inicial }) => {
  const [abierto, setAbierto] = useState<string | null>(inicial ?? null);
  const base = useId();
  const tapas = useRef<Record<string, HTMLButtonElement | null>>({});
  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) { primera.current = false; return; }
    if (abierto) tapas.current[abierto]?.scrollIntoView({ block: 'start' });
  }, [abierto]);
  return (
    <>
      {grupos.map(({ id, titulo, resumen, Icono, contenido }) => {
        const si = abierto === id;
        return (
          <div key={id} className="pm-grupo">
            <button
              ref={(el) => { tapas.current[id] = el; }}
              type="button"
              className="pm-tapa"
              aria-expanded={si}
              aria-controls={`${base}-${id}`}
              onClick={() => setAbierto(si ? null : id)}
            >
              <Icono aria-hidden="true" />
              <span><b>{titulo}</b><small>{resumen}</small></span>
              <ChevronDown className="pm-flecha" aria-hidden="true" />
            </button>
            {si && <div id={`${base}-${id}`} className="pm-dentro">{contenido}</div>}
          </div>
        );
      })}
    </>
  );
};
