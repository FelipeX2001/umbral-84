import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { GameHudState } from '../game/types';
import { TRAZO_ARMA } from './ArmaHud';
import { ARMAS } from '../shared/armas';
import { MAULLIDOS, type Maullido } from '../shared/maullidos';
import './touchControls.css';

/** Iconos propios, todos con el mismo trazo. */
const TRAZOS = {
  haz: <><path d="M9 9h6l-1 4v7h-4v-7z" /><path d="M12 6V2.5M7 6.5 4.8 4.3M17 6.5l2.2-2.2" /></>,
  linterna: <><path d="M8 3h8v3.5l-2 3V21h-4V9.500l-2-3z" /><path d="M8 6.500h8M12 13v2" /></>,
  saltar: <><path d="M12 16.5V4M6.5 9.5 12 4l5.5 5.5" /><path d="M5.5 20.500h13" strokeOpacity=".55" /></>,
  agacharse: <><circle cx="14.5" cy="7" r="2.2" /><path d="M13 10.3 9.2 13l3.6 3-1 5M9.2 13 7 18.5" /><path d="M20 4v6M17.8 8 20 10.2 22.2 8" /></>,
  acostarse: <><circle cx="18.5" cy="13.5" r="2.2" /><path d="M16 15.2 8.5 16 3 17.5" /><path d="M2.5 20.500h19" strokeOpacity=".5" /></>,
  maullar: <><path d="M3.5 19V8l3.5 3h4L14.5 8v11a0 0 0 0 1 0 0c-3 2.5-8 2.5-11 0z" /><path d="M7 14.500h.01M11 14.500h.01" strokeWidth="2.6" /><path d="M17.5 11c1.2 1.5 1.2 4 0 5.500M20 8.500c2.3 3 2.3 7.5 0 10.5" /></>,
  mapa: <path d="M3 6.5 9 4l6 2.500L21 4v13.500L15 20l-6-2.500L3 20zM9 4v13.500M15 6.500V20" />,
  microfono: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.500a6.5 6.5 0 0 0 13 0M12 18v3" /></>,
  mano: <path d="M8 12.500V5.700a1.5 1.5 0 0 1 3 0V11V4.200a1.5 1.5 0 0 1 3 0V11V5.700a1.5 1.5 0 0 1 3 0V13V8.700a1.5 1.5 0 0 1 3 0V15a6.5 6.5 0 0 1-6.5 6.500h-1c-2.3 0-3.8-1-5-2.800L4 13.800a1.6 1.6 0 0 1 2.6-1.800z" />,
  puerta: <><path d="M6 21V3.500h12V21M3 21h18" /><path d="M14.5 12.500h.01" strokeWidth="2.8" /></>,
  girar: <><path d="M19.5 12a7.5 7.5 0 1 1-2.5-5.6" /><path d="M20 3v4.500h-4.5" /></>,
} as const;
type IconoId = keyof typeof TRAZOS | 'agua';

const Icono: React.FC<{ id: IconoId }> = ({ id }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {id === 'agua' ? TRAZO_ARMA[id] : TRAZOS[id]}
  </svg>
);

const iconoDeAccion = (texto: string): IconoId => {
  if (/maull/i.test(texto)) return 'maullar';
  if (/gir|v[áa]lvula|turbina|sosten|mant[eé]n/i.test(texto)) return 'girar';
  if (/puerta|abrir|cerrar|entrar|salir|escond/i.test(texto)) return 'puerta';
  return 'mano';
};

const vibrar = (ms: number): void => {
  try { navigator.vibrate?.(ms); } catch { /* sin vibracion */ }
};

interface BotonProps {
  icono: IconoId;
  nombre: string;
  /** Lo que se lee debajo del icono la primera vez, si el nombre es largo */
  corto?: string;
  /** centro del boton, en px desde el borde del pulgar y desde abajo (o desde arriba si "arriba") */
  x: number;
  y: number;
  tam: number;
  arriba?: boolean;
  activo?: boolean;
  tono?: 'normal' | 'accion' | 'haz' | 'peligro' | 'arma';
  apagado?: boolean;
  detalle?: string;
  /** 0 a 100: anillo de carga */
  carga?: number;
  onPulsar?: () => void;
  /** Botones que se sostienen */
  onSostener?: (si: boolean) => void;
  /** Mientras se oprime, arrastrar el dedo tambien mueve la camara */
  onMirar?: (dx: number, dy: number) => void;
}

const Boton: React.FC<BotonProps> = ({ icono, nombre, corto, x, y, tam, arriba, activo, tono = 'normal', apagado, detalle, carga, onPulsar, onSostener, onMirar }) => {
  const dedo = useRef<number | null>(null);
  const ultimo = useRef({ x: 0, y: 0 });
  const [oprimido, setOprimido] = useState(false);
  const soltarRef = useRef(onSostener);
  soltarRef.current = onSostener;
  // Si el boton desaparece con el dedo encima, no puede quedar oprimido
  useEffect(() => () => { if (dedo.current !== null) soltarRef.current?.(false); }, []);
  const soltar = (e: React.PointerEvent<HTMLButtonElement>): void => {
    e.stopPropagation();
    if (e.pointerId !== dedo.current) return;
    dedo.current = null;
    setOprimido(false);
    onSostener?.(false);
  };
  return (
    <button
      type="button"
      aria-label={nombre}
      aria-pressed={activo}
      aria-disabled={apagado}
      className={`tc-boton tc-${tono} ${activo ? 'activo' : ''} ${oprimido ? 'oprimido' : ''} ${apagado ? 'apagado' : ''} ${arriba ? 'tc-arriba' : ''}`}
      style={{ '--x': x, '--y': y, '--t': tam } as React.CSSProperties}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (dedo.current !== null) return;
        dedo.current = e.pointerId;
        ultimo.current = { x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setOprimido(true);
        if (apagado) return;
        onPulsar?.();
        onSostener?.(true);
      }}
      onPointerMove={(e) => {
        if (!onMirar || e.pointerId !== dedo.current) return;
        onMirar(e.clientX - ultimo.current.x, e.clientY - ultimo.current.y);
        ultimo.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={soltar}
      onPointerCancel={soltar}
      onLostPointerCapture={soltar}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Icono id={icono} />
      {carga !== undefined && <span className="tc-carga" style={{ '--c': `${carga * 3.6}deg` } as React.CSSProperties} />}
      {detalle && <span className="tc-detalle">{detalle}</span>}
      <span className="tc-nombre" aria-hidden="true">{corto ?? nombre}</span>
    </button>
  );
};

/**
 * Tocar abre los cuatro maullidos y otro toque escoge. Tambien sirve deslizar sin soltar:
 * con miedo es mas rapido que tocar dos veces.
 */
const BotonMaullar: React.FC<{ onMeow: (t: Maullido) => void }> = ({ onMeow }) => {
  const [abierto, setAbierto] = useState(false);
  const [encima, setEncima] = useState<Maullido | null>(null);
  const dedo = useRef<{ id: number; x: number; y: number; estaba: boolean } | null>(null);
  const fichas = useRef<Partial<Record<Maullido, HTMLButtonElement | null>>>({});
  useEffect(() => {
    if (!abierto) return;
    const id = window.setTimeout(() => { if (!dedo.current) setAbierto(false); }, 3500);
    return () => window.clearTimeout(id);
  }, [abierto, encima]);
  const cual = (x: number, y: number): Maullido | null => {
    const d = dedo.current;
    if (!d || Math.hypot(x - d.x, y - d.y) < 22) return null;
    for (const m of MAULLIDOS) {
      const r = fichas.current[m.id]?.getBoundingClientRect();
      if (r && x > r.left - 4 && x < r.right + 4 && y > r.top - 34 && y < r.bottom + 34) return m.id;
    }
    return null;
  };
  const mandar = (t: Maullido): void => { vibrar(10); onMeow(t); setAbierto(false); setEncima(null); };
  return (
    <>
      {abierto && MAULLIDOS.map((m, i) => (
        <button
          key={m.id}
          ref={(el) => { fichas.current[m.id] = el; }}
          type="button"
          className={`tc-boton tc-maullido ${encima === m.id ? 'activo' : ''} ${m.id === 'peligro' ? 'tc-peligro' : ''}`}
          style={{ '--x': 98 + i * 58, '--y': 218, '--t': 54 } as React.CSSProperties}
          onPointerDown={(e) => { e.stopPropagation(); mandar(m.id); }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {m.nombre}
        </button>
      ))}
      <button
        type="button"
        aria-label="Maullar"
        aria-expanded={abierto}
        className={`tc-boton ${abierto ? 'activo' : ''}`}
        style={{ '--x': 40, '--y': 218, '--t': 46 } as React.CSSProperties}
        onPointerDown={(e) => {
          e.stopPropagation();
          if (dedo.current) return;
          dedo.current = { id: e.pointerId, x: e.clientX, y: e.clientY, estaba: abierto };
          e.currentTarget.setPointerCapture?.(e.pointerId);
          setAbierto(true);
        }}
        onPointerMove={(e) => { if (e.pointerId === dedo.current?.id) setEncima(cual(e.clientX, e.clientY)); }}
        onPointerUp={(e) => {
          e.stopPropagation();
          if (e.pointerId !== dedo.current?.id) return;
          const t = cual(e.clientX, e.clientY), estaba = dedo.current.estaba;
          dedo.current = null;
          if (t) mandar(t); else { setEncima(null); if (estaba) setAbierto(false); }
        }}
        onPointerCancel={() => { dedo.current = null; setEncima(null); setAbierto(false); }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <Icono id="maullar" />
        <span className="tc-nombre" aria-hidden="true">Maullar</span>
      </button>
    </>
  );
};

interface TouchControlsProps {
  hud: GameHudState;
  onMove: (x: number, y: number) => void;
  onSprintChange: (sprinting: boolean) => void;
  onLook: (dx: number, dy: number) => void;
  onFocusChange: (held: boolean) => void;
  onJump: () => void;
  onToggleFlashlight: () => void;
  onToggleCrouch: () => void;
  onToggleProne: () => void;
  onArma: (usar: boolean) => void;
  onInteract: () => void;
  onInteractHoldChange?: (held: boolean) => void;
  onMeow: (tono: Maullido) => void;
  onToggleMap?: () => void;
  onVoiceHoldChange?: (held: boolean) => void;
}

/** Radio de la palanca y distancia a la que queda fijado el correr. */
const RADIO = 46;
const FIJAR = 104;
const VISTOS = 'nm_controles_vistos_v1';

/**
 * Controles de celular.
 * Izquierda: la palanca aparece donde se apoya el pulgar. Empujar arriba hasta el borde corre; seguir hasta el
 * candado deja corriendo sin el dedo. Dos toques seguidos saltan. Derecha: deslizar gira la camara.
 */
export const TouchControls: React.FC<TouchControlsProps> = (p) => {
  const { hud, onMove, onSprintChange, onLook } = p;
  const dedo = useRef<number | null>(null);
  const inicio = useRef({ x: 0, y: 0 });
  const centro = useRef({ x: 0, y: 0 });
  const bajo = useRef({ t: 0, movio: false });
  const toqueAntes = useRef(0);
  const corriendo = useRef(false);
  const fijo = useRef(false);
  const mirando = useRef<{ id: number; x: number; y: number } | null>(null);
  const [palanca, setPalanca] = useState<{ cx: number; cy: number; x: number; y: number } | null>(null);
  const [corre, setCorre] = useState<'no' | 'si' | 'candado' | 'fijo'>('no');
  const [escala, setEscala] = useState(1);
  const [nombres, setNombres] = useState(false);
  // El tamano elegido nunca deja que el arco se monte sobre la barra de arriba ni sobre la palanca
  const { controlSize, controlsLeftHanded } = hud.settings;
  useEffect(() => {
    const medir = (): void => setEscala(Math.min(controlSize, (window.innerHeight - (controlsLeftHanded ? 158 : 116)) / 238, window.innerWidth / 372));
    medir();
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, [controlSize, controlsLeftHanded]);

  const ponerCorrer = useCallback((si: boolean) => {
    if (corriendo.current === si) return;
    corriendo.current = si;
    onSprintChange(si);
  }, [onSprintChange]);

  const quieto = useCallback(() => {
    fijo.current = false;
    onMove(0, 0);
    ponerCorrer(false);
    setCorre('no');
  }, [onMove, ponerCorrer]);

  // Al desaparecer los controles (pausa, panel, mapa) nadie se queda caminando solo
  const quietoRef = useRef(quieto);
  quietoRef.current = quieto;
  useEffect(() => () => quietoRef.current(), []);

  const moverPalanca = (x: number, y: number): void => {
    const dx = x - inicio.current.x;
    const dy = y - inicio.current.y;
    const d = Math.hypot(dx, dy);
    if (d > 13) bajo.current.movio = true;
    const k = d > RADIO ? RADIO / d : 1;
    setPalanca({ cx: centro.current.x, cy: centro.current.y, x: dx * k, y: dy * k });
    const muerta = d < 6 ? 0 : 1;
    onMove(((dx * k) / RADIO) * muerta, ((-dy * k) / RADIO) * muerta);
    const haciaArriba = -dy > d * 0.42;
    const candado = haciaArriba && d >= FIJAR;
    // Agachado o acostado, el borde no levanta al gato: solo el candado, que es a proposito
    const correr = candado || (haciaArriba && d >= RADIO * 0.94 && hud.postura === 'de_pie');
    ponerCorrer(correr);
    setCorre((antes) => {
      const ahora = candado ? 'candado' : correr ? 'si' : 'no';
      if (ahora === 'candado' && antes !== 'candado') vibrar(12);
      return ahora;
    });
  };

  const bajarPalanca = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.stopPropagation();
    if (dedo.current !== null) return;
    dedo.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const ahora = e.timeStamp; // hora real del toque, aunque el celular vaya lento
    if (ahora - toqueAntes.current < 320) {
      toqueAntes.current = 0;
      vibrar(8);
      p.onJump();
    }
    bajo.current = { t: ahora, movio: false };
    inicio.current = { x: e.clientX, y: e.clientY };
    // El dibujo queda bajo el dedo, sin salirse de la pantalla
    centro.current = {
      x: Math.min(Math.max(e.clientX, RADIO + 8), window.innerWidth - RADIO - 8),
      y: Math.min(e.clientY, window.innerHeight - RADIO - 8),
    };
    if (fijo.current) quieto();
    moverPalanca(e.clientX, e.clientY);
  };

  const soltarPalanca = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.stopPropagation();
    if (e.pointerId !== dedo.current) return;
    dedo.current = null;
    setPalanca(null);
    const ahora = e.timeStamp; // hora real del toque, aunque el celular vaya lento
    toqueAntes.current = !bajo.current.movio && ahora - bajo.current.t < 230 ? ahora : 0;
    if (corre === 'candado' && e.type === 'pointerup') {
      fijo.current = true;
      setCorre('fijo');
      onMove(0, 1);
      ponerCorrer(true);
      return;
    }
    quieto();
  };

  const mirar = useCallback((dx: number, dy: number) => onLook(dx * 0.0062, dy * 0.0046), [onLook]);
  const bajarMirada = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (mirando.current) return;
    mirando.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const moverMirada = (e: React.PointerEvent<HTMLDivElement>): void => {
    const m = mirando.current;
    if (!m || e.pointerId !== m.id) return;
    mirar(e.clientX - m.x, e.clientY - m.y);
    m.x = e.clientX;
    m.y = e.clientY;
  };
  const soltarMirada = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (mirando.current?.id === e.pointerId) mirando.current = null;
  };

  const mp = hud.multiplayer;
  const sinHerramientas = Boolean(mp?.controlRoomActive) || Boolean(mp?.isPrologo);
  const enSala = Boolean(mp?.controlRoomActive);

  // Los nombres salen solos unos segundos, una vez en el prologo y otra cuando ya hay linterna
  const vistos = `${VISTOS}_${sinHerramientas ? 'prologo' : 'juego'}`;
  useEffect(() => {
    try { if (window.localStorage.getItem(vistos) === '1') return; } catch { /* sin almacenamiento */ }
    setNombres(true);
    const id = window.setTimeout(() => {
      setNombres(false);
      try { window.localStorage.setItem(vistos, '1'); } catch { /* sin almacenamiento */ }
    }, 9000);
    return () => { window.clearTimeout(id); setNombres(false); };
  }, [vistos]);
  const sostener = Boolean(mp?.prologoInteractIsHold);
  const hayMapa = Boolean(mp && p.onToggleMap && !mp.isLab && (hud.tornMapView?.hasAnyFragment || hud.townMapView));
  const mapaAbierto = Boolean(hud.tornMapView?.open || hud.townMapView?.open);
  const cansado = hud.exhausted;

  return (
    <div
      className={`tc ${hud.settings.controlsLeftHanded ? 'tc-zurdo' : ''} ${nombres ? 'tc-con-nombres' : ''}`}
      style={{ '--k': escala, '--o': hud.settings.controlOpacity } as React.CSSProperties}
    >
      <div
        className="tc-mirar"
        onPointerDown={bajarMirada}
        onPointerMove={moverMirada}
        onPointerUp={soltarMirada}
        onPointerCancel={soltarMirada}
        onLostPointerCapture={soltarMirada}
        aria-label="Girar cámara"
      />
      <div
        className="tc-mover"
        data-ui-control="true"
        onPointerDown={bajarPalanca}
        onPointerMove={(e) => {
          e.stopPropagation();
          if (e.pointerId === dedo.current) moverPalanca(e.clientX, e.clientY);
        }}
        onPointerUp={soltarPalanca}
        onPointerCancel={soltarPalanca}
        onLostPointerCapture={soltarPalanca}
        aria-label={`Mover a ${hud.playerName}. Dos toques para saltar`}
      />

      <div
        className={`tc-palanca ${palanca ? 'viva' : ''} ${corre !== 'no' && !cansado ? 'corre' : ''} ${cansado ? 'cansada' : ''}`}
        style={palanca ? { left: palanca.cx, top: palanca.cy, right: 'auto', bottom: 'auto' } : undefined}
        aria-hidden="true"
      >
        <i style={palanca ? { transform: `translate(${palanca.x}px, ${palanca.y}px)` } : corre === 'fijo' ? { transform: `translate(0, -${RADIO}px)` } : undefined} />
        {(corre === 'si' || corre === 'candado' || corre === 'fijo') && (
          <span className={`tc-candado ${corre !== 'si' ? 'listo' : ''}`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m6 11 6-6 6 6M6 18l6-6 6 6" />
            </svg>
          </span>
        )}
      </div>
      {nombres && <p className="tc-ayuda">Empuja arriba para correr.{enSala ? '' : ' Dos toques para saltar.'}</p>}

      <div data-ui-control="true">
        {hud.interactPrompt && (
          <>
            <Boton
              key={sostener ? 'sostener' : 'tocar'}
              icono={iconoDeAccion(hud.interactPrompt)}
              nombre={hud.interactPrompt}
              x={150}
              y={128}
              tam={66}
              tono="accion"
              activo={Boolean(mp?.prologoValveTurning)}
              onPulsar={sostener ? undefined : p.onInteract}
              onSostener={sostener ? p.onInteractHoldChange : undefined}
            />
            <p className="tc-pista" style={{ '--x': 150, '--y': 128 } as React.CSSProperties}>{hud.interactPrompt}</p>
          </>
        )}

        {!enSala && <Boton icono="saltar" nombre="Saltar" x={44} y={160} tam={54} onPulsar={p.onJump} onMirar={mirar} />}
        {!sinHerramientas && (
          <Boton icono="haz" nombre="Aturdir" x={62} y={74} tam={84} tono="haz" activo={hud.flashlightFocused} onSostener={p.onFocusChange} onMirar={mirar} />
        )}
        <Boton icono="agacharse" nombre="Agacharse" x={sinHerramientas ? 52 : 146} y={sinHerramientas ? 60 : 48} tam={52} activo={hud.postura === 'agachado'} onPulsar={p.onToggleCrouch} />
        {hud.postura !== 'de_pie' && <Boton icono="acostarse" nombre="Acostarse" x={sinHerramientas ? 112 : 204} y={sinHerramientas ? 60 : 42} tam={46} activo={hud.postura === 'acostado'} onPulsar={p.onToggleProne} />}

        {!enSala && <BotonMaullar onMeow={p.onMeow} />}
        {!sinHerramientas && (
          <>
            <Boton icono="linterna" nombre="Linterna" x={100} y={200} tam={46} activo={hud.flashlightOn} onPulsar={p.onToggleFlashlight} />
            {hud.arma && hud.postura !== 'acostado' && (
              <Boton key={hud.arma.tipo} icono={hud.arma.tipo} nombre={ARMAS[hud.arma.tipo].nombre} corto="Agua" x={158} y={196} tam={56} tono="arma" activo={hud.arma.usando} apagado={hud.arma.carga < 1} carga={hud.arma.carga} onSostener={p.onArma} onMirar={mirar} />
            )}
            {hayMapa && <Boton icono="mapa" nombre={mapaAbierto ? 'Guardar mapa' : 'Mapa'} arriba x={30} y={82} tam={42} activo={mapaAbierto} onPulsar={p.onToggleMap} />}
          </>
        )}
        {mp?.voiceMicActive && hud.settings.voiceMode === 'ptt' && (
          <Boton icono="microfono" nombre="Hablar" arriba x={126} y={82} tam={42} activo={mp.voiceTransmitting} onSostener={p.onVoiceHoldChange} />
        )}
      </div>
    </div>
  );
};
