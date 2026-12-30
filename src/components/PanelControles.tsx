import React from 'react';
import { Gamepad2, Monitor, Smartphone } from 'lucide-react';
import { hayMando } from '../game/mando';
import { Acordeon, PanelMenu } from './PanelMenu';

type Fila = [accion: string, control: string];

const COMPUTADOR: Fila[] = [
  ['Moverse', 'W A S D'],
  ['Mirar', 'Mouse'],
  ['Correr', 'Shift'],
  ['Saltar', 'Espacio'],
  ['Agacharse', 'C'],
  ['Acostarse', 'X'],
  ['Usar, abrir, esconderse', 'R'],
  ['Encender la linterna', 'L'],
  ['Aturdir con la luz', 'Mantener clic o F'],
  ['Pistola de agua', 'Mantener clic derecho o E'],
  ['Maullar', 'M'],
  ['Ver el mapa', 'N'],
  ['Hablar por voz', 'Mantener G'],
  ['Escribir', 'Enter'],
  ['Cambiar la vista', 'V'],
  ['Mostrar las teclas', 'H'],
  ['Pausa', 'Esc'],
];
const CELULAR: Fila[] = [
  ['Moverse', 'Palanca izquierda'],
  ['Mirar', 'Arrastrar a la derecha'],
  ['Correr', 'Empujar la palanca arriba'],
  ['Saltar', 'Botón o dos toques en la palanca'],
  ['Agacharse', 'Botón Agacharse'],
  ['Acostarse', 'Agacharse y luego Acostarse'],
  ['Usar, abrir, esconderse', 'Botón que aparece al acercarse'],
  ['Encender la linterna', 'Botón Linterna'],
  ['Aturdir con la luz', 'Mantener Aturdir'],
  ['Pistola de agua', 'Mantener Agua'],
  ['Maullar', 'Botón Maullar'],
  ['Ver el mapa', 'Botón Mapa, arriba'],
  ['Hablar por voz', 'Mantener el micrófono'],
];
const MANDO: Fila[] = [
  ['Moverse', 'Palanca izquierda'],
  ['Mirar', 'Palanca derecha'],
  ['Correr', 'Mantener LT / L2'],
  ['Aturdir con la luz', 'Mantener RT / R2'],
  ['Pistola de agua', 'Mantener RB / R1'],
  ['Maullar', 'LB / L1'],
  ['Saltar', 'A / ✕'],
  ['Usar, abrir, esconderse', 'X / □'],
  ['Encender la linterna', 'Y / △'],
  ['Agacharse', 'B / ○'],
  ['Acostarse', 'Cruceta abajo'],
  ['Hablar por voz', 'Mantener cruceta arriba'],
  ['Cambiar la vista', 'Hundir palanca derecha'],
  ['Ver el mapa', 'View / Select'],
  ['Pausa', 'Menú / Start'],
];

const Lista: React.FC<{ filas: Fila[] }> = ({ filas }) => (
  <dl className="pm-teclas">
    {filas.map(([a, c]) => <div key={a}><dt>{a}</dt><dd>{c}</dd></div>)}
  </dl>
);

export const PanelControles: React.FC<{ tactil: boolean; onClose: () => void }> = ({ tactil, onClose }) => (
  <PanelMenu titulo="Controles" cerrar="Cerrar controles" onClose={onClose}>
    <Acordeon
      inicial={hayMando() ? 'mando' : tactil ? 'celular' : 'computador'}
      grupos={[
        {
          id: 'mando', titulo: 'Mando', resumen: 'Xbox, PlayStation y parecidos', Icono: Gamepad2,
          contenido: (
            <>
              <Lista filas={MANDO} />
              <p className="pm-nota">Conéctalo y oprime cualquier botón para que el juego lo reconozca. En los menús, la cruceta elige, A acepta y B vuelve.</p>
            </>
          ),
        },
        { id: 'computador', titulo: 'Computador', resumen: 'Teclado y mouse', Icono: Monitor, contenido: <Lista filas={COMPUTADOR} /> },
        {
          id: 'celular', titulo: 'Celular', resumen: 'Pantalla táctil', Icono: Smartphone,
          contenido: (
            <>
              <Lista filas={CELULAR} />
              <p className="pm-nota">El tamaño de los botones y el modo para zurdos están en Opciones.</p>
            </>
          ),
        },
      ]}
    />
  </PanelMenu>
);
