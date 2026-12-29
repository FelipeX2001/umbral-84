import React, { useEffect, useState } from 'react';
import { CAMARAS_LAB } from '../../game/assets/lab3d/labLayout';
import { NOTAS, type AccionLab, type EstadoLab } from '../../game/assets/lab3d/labMision';
import { Frasco, mayuscula } from './PiezasLab';
import { PlanoLab, nombreCamara, pisoCamara } from './PlanoLab';
import './lab.css';

const PISOS = ['Sótano', 'Piso 1', 'Piso 2', 'Piso 3'];
const NUCLEOS_TXT = ['', 'Pecho', 'Hombro izquierdo', 'Hombro derecho', 'Cadera'];

export interface PanelCapturadoLabProps {
  estado: EstadoLab;
  camara: string | null;
  onCamara: (id: string | null) => void;
  onAccion: (a: AccionLab) => void;
  /** ultimo laboratorio_aviso, o null */
  aviso?: string | null;
  tiempo: string;
  /** El marco por donde se ve la camara. El motor dibuja la escena justo ahi: ver encuadreCamaraLab.ts */
  marcoRef: React.RefObject<HTMLDivElement | null>;
  /** chat, voz y pausa: van a la derecha de la barra de arriba */
  extras?: React.ReactNode;
}

export const PanelCapturadoLab: React.FC<PanelCapturadoLabProps> = ({ estado: e, camara, onCamara, onAccion, aviso, tiempo, marcoRef, extras }) => {
  const [piso, setPiso] = useState(1);
  const [vista, setVista] = useState<'plano' | 'camara' | 'datos'>('datos');
  const c = e.capturado;

  // Al cambiar de etapa se muestra el piso donde esta pasando
  const destino = e.etapa === 'subestacion' || e.etapa === 'carne' ? 1 : e.etapa === 'sellos' ? (e.energia ? 2 : 0) : 0;
  useEffect(() => setPiso(destino), [destino]);
  // En celular solo se ve una pestana: al empezar la pelea, la de los botones
  useEffect(() => { if (e.etapa === 'pelea') setVista('datos'); }, [e.etapa]);
  if (!c) return null;

  const elegirCamara = (id: string): void => {
    onCamara(camara === id ? null : id);
    if (camara !== id) setVista('camara');
  };
  const enPiso = CAMARAS_LAB.filter((q) => pisoCamara(q.id) === piso);
  const saltar = (d: number): void => {
    if (!enPiso.length) return;
    const i = enPiso.findIndex((q) => q.id === camara);
    onCamara(enPiso[i < 0 ? 0 : (i + d + enPiso.length) % enPiso.length].id);
  };
  const apagado = e.pisosApagados.includes(piso);

  return (
    <div className="lab lab-panel" data-ui-control="true" data-vista={vista}>
      <header className="lab-arriba">
        <h1>Sala de control</h1>
        <p className="lab-objetivo">{e.objetivo}</p>
        <div className={`lab-bateria ${c.bateria < 25 ? 'baja' : ''}`} role="meter" aria-label="Batería" aria-valuemin={0} aria-valuemax={100} aria-valuenow={c.bateria}>
          <span>Batería</span><div><i style={{ transform: `scaleX(${c.bateria / 100})` }} /></div><b>{c.bateria}</b>
        </div>
        <time>{tiempo}</time>
        {extras}
      </header>

      <nav className="lab-pestanas" aria-label="Vistas">
        {([['datos', 'Datos'], ['plano', 'Plano'], ['camara', 'Cámara']] as const).map(([v, t]) => (
          <button key={v} type="button" aria-pressed={vista === v} onClick={() => setVista(v)}>{t}</button>
        ))}
      </nav>

      <section className="lab-zona-plano" aria-label="Plano">
        <div className="lab-pisos">
          {[3, 2, 1, 0].map((p) => (
            <button key={p} type="button" aria-pressed={piso === p} className={e.pisosApagados.includes(p) ? 'apagado' : ''} onClick={() => setPiso(p)}>{PISOS[p]}</button>
          ))}
        </div>
        <PlanoLab estado={e} piso={piso} camara={camara} onCamara={elegirCamara} onTelefono={(id) => onAccion({ accion: 'telefono', id })} onPuerta={(id) => onAccion({ accion: 'cerrar_puerta', id })} />
        <div className="lab-pie">
          {piso < 3 && (
            <button type="button" className="lab-boton" disabled={!e.energia || apagado || c.bateria < 30} onClick={() => onAccion({ accion: 'apagar_piso', piso })}>
              {apagado ? 'Luces apagadas' : 'Apagar este piso 20 s (30)'}
            </button>
          )}
          <p>{e.energia ? 'Un teléfono que suena se lleva a los monstruos. Con las luces apagadas les cuesta más verlos.' : 'Sin energía en el edificio solo sirven las cámaras y los teléfonos.'}</p>
        </div>
      </section>

      <section className="lab-zona-camara" aria-label="Cámara">
        <div className={`lab-monitor ${camara ? 'viva' : ''}`} ref={marcoRef}>
          {camara ? (
            <>
              <b className="lab-rec">REC</b>
              <span className="lab-camara-nombre">{nombreCamara(camara)}</span>
            </>
          ) : (
            <p>Elige una cámara en el plano</p>
          )}
        </div>
        <div className="lab-camara-botones">
          <button type="button" className="lab-boton" disabled={!enPiso.length} onClick={() => saltar(-1)}>Anterior</button>
          <button type="button" className="lab-boton" disabled={!enPiso.length} onClick={() => saltar(1)}>Siguiente</button>
          <button type="button" className="lab-boton" disabled={!camara} onClick={() => onCamara(null)}>Apagar</button>
        </div>
      </section>

      <section className="lab-zona-datos" aria-label="Datos para dictar">
        <Datos e={e} onAccion={onAccion} />
      </section>
      {aviso && <p className="lab-aviso" role="status">{aviso}</p>}
    </div>
  );
};

const Datos: React.FC<{ e: EstadoLab; onAccion: (a: AccionLab) => void }> = ({ e, onAccion }) => {
  const c = e.capturado!;
  if (c.carga) {
    const suma = c.carga.aportan.reduce((s, v, i) => s + (e.cuchillas[i] ? v : 0), 0);
    return (
      <>
        <h2>Dicta las cuchillas</h2>
        <p className="lab-ayuda">Solo una combinación suma lo que pide la entrada.</p>
        <div className="lab-carga"><span>Pide <b>{c.carga.pide}</b></span><span>Llevan <b className={suma > c.carga.pide ? 'mal' : suma === c.carga.pide ? 'bien' : ''}>{suma}</b></span></div>
        <ol className="lab-aportan">{c.carga.aportan.map((v, i) => <li key={i} className={e.cuchillas[i] ? 'arriba' : ''}><small>{i + 1}</small><b>{v}</b></li>)}</ol>
      </>
    );
  }
  if (c.ficha) {
    return (
      <>
        <h2>Este carné abre la escalera</h2>
        <p className="lab-ayuda">Los demás se parecen. Hazles leer los tres datos.</p>
        <dl className="lab-ficha">
          <div><dt>Pelaje</dt><dd>{c.ficha.pelaje}</dd></div>
          <div><dt>Ojos</dt><dd>{c.ficha.ojos}</dd></div>
          <div><dt>Seña</dt><dd>{c.ficha.sena}</dd></div>
          <span>Empleado {c.ficha.numero}. Foto dañada</span>
        </dl>
      </>
    );
  }
  if (c.turbinas) {
    return (
      <>
        <h2>Diles cuándo soltar</h2>
        <p className="lab-ayuda">La aguja debe quedar en lo verde. Avisa un poquito antes.</p>
        <div className="lab-agujas">{c.turbinas.map((t, i) => <Aguja key={i} n={i + 1} {...t} />)}</div>
      </>
    );
  }
  if (c.formula || c.tonos) {
    return (
      <div className="lab-dos">
        {c.formula && (
          <div>
            <h2>Mezcla de Biología</h2>
            <ol className="lab-formula">
              {c.formula.map((f, i) => <li key={f} className={i < e.vertidos.length ? 'hecho' : i === e.vertidos.length ? 'sigue' : ''}><Frasco color={f} /><b>{mayuscula(f)}</b></li>)}
            </ol>
            <p className="lab-ayuda">{e.humo > 0 ? `Hay humo: esperen ${e.humo} s` : 'En ese orden. Hay frascos en Muestras, Biología y Vivero.'}</p>
          </div>
        )}
        {c.tonos && (
          <div>
            <h2>Maullidos de la Cámara acústica</h2>
            <ol className="lab-tonos">
              {c.tonos.map((t, i) => (
                <li key={i} className={i < e.notas ? 'hecho' : i === e.notas ? 'sigue' : ''}>
                  <i className={t.larga ? 'larga' : 'corta'} style={{ top: `${41 - t.nota * 11}px` }} />
                  <b>{mayuscula(NOTAS[t.nota])}</b><small>{t.larga ? 'larga' : 'corta'}</small>
                </li>
              ))}
            </ol>
            <p className="lab-ayuda">Un error y toca empezar de nuevo.</p>
          </div>
        )}
      </div>
    );
  }
  if (e.etapa === 'pelea') return <Pelea e={e} onAccion={onAccion} />;
  if (e.etapa === 'pozo') return (<><h2>El Pozo está abierto</h2><p className="lab-ayuda">Que bajen todos al sótano. Cuando estén adentro empieza la pelea, y desde aquí manejas los reflectores y el anillo.</p></>);
  return <p className="lab-ayuda">{e.objetivo}</p>;
};

const Aguja: React.FC<{ n: number; aguja: number; verde: [number, number]; girando: boolean; lista: boolean }> = ({ n, aguja, verde, girando, lista }) => {
  const p = (v: number, r: number): string => { const a = Math.PI * (1 - v); return `${(80 + Math.cos(a) * r).toFixed(1)} ${(82 - Math.sin(a) * r).toFixed(1)}`; };
  const dentro = girando && aguja > verde[0] && aguja < verde[1];
  return (
    <div className={`lab-aguja ${lista ? 'lista' : dentro ? 'ya' : girando ? 'gira' : ''}`}>
      <svg viewBox="0 0 160 96" role="img" aria-label={`Turbina ${n}`}>
        <path d={`M${p(0, 64)}A64 64 0 0 1 ${p(1, 64)}`} className="arco" />
        <path d={`M${p(Math.max(0, verde[0]), 64)}A64 64 0 0 1 ${p(Math.min(1, verde[1]), 64)}`} className="verde" />
        {Array.from({ length: 11 }, (_, i) => <path key={i} d={`M${p(i / 10, 50)}L${p(i / 10, 44)}`} className="raya" />)}
        <g className="indice" style={{ transform: `rotate(${aguja * 180}deg)` }}><path d="M22 82L80 78V86Z" /></g>
        <circle cx="80" cy="82" r="8" />
      </svg>
      <b>Turbina {n}</b><span>{lista ? 'Lista' : dentro ? '¡Ya!' : girando ? 'Girando' : 'Quieta'}</span>
    </div>
  );
};

const Pelea: React.FC<{ e: EstadoLab; onAccion: (a: AccionLab) => void }> = ({ e, onAccion }) => {
  const g = e.guardian, c = e.capturado!;
  const caido = g.estado === 'aturdido';
  const punto: Record<number, [number, number]> = { 1: [100, 148], 2: [142, 104], 3: [58, 104], 4: [100, 36] };
  return (
    <div className="lab-pelea">
      <svg viewBox="0 0 200 200" role="img" aria-label={`Núcleos encendidos: ${g.nucleos.map((q) => NUCLEOS_TXT[q]).join(', ')}`}>
        <path className="cuerpo" d="M100 8Q76 12 74 40Q46 62 46 96Q34 108 38 124L56 128Q62 140 78 146L84 176Q88 192 100 194Q112 192 116 176L122 146Q138 140 144 128L162 124Q166 108 154 96Q154 62 126 40Q124 12 100 8Z" />
        <path className="orejas" d="M84 160L72 172L86 176M116 160L128 172L114 176" />
        {[1, 2, 3, 4].map((q) => <circle key={q} cx={punto[q][0]} cy={punto[q][1]} r="13" className={g.alumbrados.includes(q) ? 'luz' : g.nucleos.includes(q) ? 'activo' : ''} />)}
      </svg>
      <div>
        <h2>{caido ? '¡Está en el piso!' : 'Alumbren todos a la vez'}</h2>
        <ul>{g.nucleos.map((q) => <li key={q} className={g.alumbrados.includes(q) ? 'luz' : ''}>{NUCLEOS_TXT[q]}</li>)}</ul>
        <p className="lab-ayuda">{caido ? 'Enciende el anillo ya, antes de que se levante.' : `Caídas: ${g.ronda} de ${g.rondas}. Los hombros son los de él, no los de ustedes.`}</p>
        <div className="lab-pelea-botones">
          <button type="button" className="lab-boton grande" disabled={c.cegarEn > 0 || caido} onClick={() => onAccion({ accion: 'cegar' })}>{c.cegarEn > 0 ? `Reflectores: ${c.cegarEn} s` : 'Cegarlo'}</button>
          <button type="button" className={`lab-boton grande ${caido ? 'urgente' : ''}`} disabled={!caido} onClick={() => onAccion({ accion: 'anillo' })}>Encender el anillo</button>
        </div>
      </div>
    </div>
  );
};
