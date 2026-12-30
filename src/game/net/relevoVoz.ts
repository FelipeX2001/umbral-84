// Plan B de la voz: cuando dos celulares no logran conectarse directo, el audio pasa por el servidor del juego.
// 16 kHz mono en ley mu, en pedazos de 60 ms. Solo se manda mientras alguien habla.

export const HZ_RELEVO = 16000;
const POR_CUADRO = 960;
const ESPERA = 0.14;
const ATRASO_MAX = 0.7;

export function aMu(v: number): number {
  const s = Math.max(-1, Math.min(1, v)), m = Math.log1p(255 * Math.abs(s)) / Math.log(256);
  return (s < 0 ? 0 : 128) | Math.round(m * 127);
}
const TABLA = new Float32Array(256);
for (let i = 0; i < 256; i++) TABLA[i] = (i & 128 ? 1 : -1) * ((Math.pow(256, (i & 127) / 127) - 1) / 255);
export const deMu = (b: number): number => TABLA[b];

/** Baja la frecuencia promediando y entrega cuadros completos ya codificados. */
export class Empacador {
  private acumulado = 0; private n = 0; private fase = 0; private lleno = 0; private cuadro = new Uint8Array(POR_CUADRO);
  constructor(private readonly hz: number, private readonly entregar: (c: Uint8Array<ArrayBuffer>) => void) {}
  meter(muestras: Float32Array): void {
    const paso = HZ_RELEVO / this.hz;
    for (let i = 0; i < muestras.length; i++) {
      this.acumulado += muestras[i]; this.n++; this.fase += paso;
      if (this.fase < 1) continue;
      this.fase -= 1;
      this.cuadro[this.lleno++] = aMu(this.acumulado / this.n);
      this.acumulado = 0; this.n = 0;
      if (this.lleno === POR_CUADRO) { this.entregar(this.cuadro.slice()); this.lleno = 0; }
    }
  }
}

/** Decide que pedazos vale la pena mandar. Aprende el ruido de fondo de cada microfono: uno que suena bajito tambien pasa. */
export class Compuerta {
  private piso = 0.004; private hasta = 0;
  pasa(mu: Uint8Array, ahora: number): boolean {
    let s = 0;
    for (let i = 0; i < mu.length; i++) s += TABLA[mu[i]] * TABLA[mu[i]];
    const nivel = Math.sqrt(s / Math.max(1, mu.length));
    // Baja rapido con el silencio y sube muy despacio mientras alguien habla
    this.piso = nivel < this.piso ? this.piso + (nivel - this.piso) * 0.3 : Math.min(0.02, this.piso * 1.004 + 1e-6);
    if (nivel > Math.max(0.0015, this.piso * 1.9)) this.hasta = ahora + 900;
    return ahora < this.hasta;
  }
}

const CODIGO = `registerProcessor('no-maulles-voz',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(1024);this.n=0}
process(e){const c=e[0]&&e[0][0];if(c)for(let i=0;i<c.length;i++){this.b[this.n++]=c[i];if(this.n===1024){this.port.postMessage(this.b.slice());this.n=0}}return true}});`;
const cargados = new WeakMap<AudioContext, Promise<boolean>>();

/** Toma el sonido de un nodo. Con AudioWorklet si hay; si no, con el procesador viejo. Devuelve como soltarlo. */
export function capturar(ctx: AudioContext, fuente: AudioNode, alLlegar: (c: Uint8Array<ArrayBuffer>) => void): () => void {
  const empacador = new Empacador(ctx.sampleRate, alLlegar);
  let nodo: AudioNode | null = null, fuera = false;
  // Los nodos solo trabajan si terminan en la salida: van a un volumen en cero
  const mudo = ctx.createGain();
  mudo.gain.value = 0;
  mudo.connect(ctx.destination);
  const conectar = (n: AudioNode): void => { nodo = n; fuente.connect(n); n.connect(mudo); };
  const viejo = (): void => {
    if (fuera) return;
    const p = ctx.createScriptProcessor(2048, 1, 1);
    p.onaudioprocess = (e) => empacador.meter(e.inputBuffer.getChannelData(0));
    conectar(p);
  };
  if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
    let lista = cargados.get(ctx);
    if (!lista) {
      const url = URL.createObjectURL(new Blob([CODIGO], { type: 'application/javascript' }));
      lista = ctx.audioWorklet.addModule(url).then(() => true, () => false).finally(() => URL.revokeObjectURL(url));
      cargados.set(ctx, lista);
    }
    void lista.then((ok) => {
      if (fuera) return;
      if (!ok) { viejo(); return; }
      const w = new AudioWorkletNode(ctx, 'no-maulles-voz', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
      w.port.onmessage = (e) => empacador.meter(e.data as Float32Array);
      conectar(w);
    });
  } else viejo();
  return () => {
    fuera = true;
    if (nodo) { try { fuente.disconnect(nodo); nodo.disconnect(); } catch { /* ya estaba suelto */ } }
    mudo.disconnect();
  };
}

/** Pone los pedazos uno tras otro con un colchon corto, para que la red irregular no corte la voz. */
export class Reproductor {
  private sigue = 0;
  constructor(private readonly ctx: AudioContext, private readonly salida: AudioNode) {}
  poner(mu: Uint8Array): void {
    if (this.ctx.state !== 'running' || mu.length === 0) return;
    const ahora = this.ctx.currentTime;
    if (this.sigue < ahora + 0.01) this.sigue = ahora + ESPERA;
    if (this.sigue > ahora + ATRASO_MAX) return;
    const b = this.ctx.createBuffer(1, mu.length, HZ_RELEVO), d = b.getChannelData(0);
    for (let i = 0; i < mu.length; i++) d[i] = TABLA[mu[i]];
    const f = this.ctx.createBufferSource();
    f.buffer = b;
    f.connect(this.salida);
    f.start(this.sigue);
    this.sigue += b.duration;
  }
}
