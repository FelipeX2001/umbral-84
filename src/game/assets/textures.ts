import * as THREE from 'three';

export interface ProceduralTextureSet {
  forestGround: THREE.CanvasTexture;
  poolTiles: THREE.CanvasTexture;
  concreteDeck: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
  sporeParticle: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  softHalo: THREE.CanvasTexture;
  dispose: () => void;
}

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Forest dark soil / inverted moss texture
  const [fCanvas, fCtx] = createCanvas(256);
  fCtx.fillStyle = '#0d1522';
  fCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 1 + Math.random() * 4.5;
    const shade = Math.random();
    if (shade < 0.55) fCtx.fillStyle = 'rgba(18, 30, 48, 0.55)';
    else if (shade < 0.85) fCtx.fillStyle = 'rgba(8, 12, 20, 0.65)';
    else fCtx.fillStyle = 'rgba(34, 52, 74, 0.4)';
    fCtx.beginPath();
    fCtx.arc(x, y, r, 0, Math.PI * 2);
    fCtx.fill();
  }
  // Subtle dark roots/veins
  fCtx.strokeStyle = 'rgba(22, 36, 56, 0.45)';
  fCtx.lineWidth = 1.5;
  for (let i = 0; i < 24; i++) {
    fCtx.beginPath();
    const sx = Math.random() * 256;
    const sy = Math.random() * 256;
    fCtx.moveTo(sx, sy);
    fCtx.quadraticCurveTo(
      sx + (Math.random() - 0.5) * 60,
      sy + (Math.random() - 0.5) * 60,
      sx + (Math.random() - 0.5) * 90,
      sy + (Math.random() - 0.5) * 90,
    );
    fCtx.stroke();
  }
  const forestGround = new THREE.CanvasTexture(fCanvas);
  forestGround.colorSpace = THREE.SRGBColorSpace;
  forestGround.wrapS = THREE.RepeatWrapping;
  forestGround.wrapT = THREE.RepeatWrapping;
  forestGround.repeat.set(28, 28);
  forestGround.anisotropy = maxAnisotropy;

  // 2. Retro 1980s pool tiles
  const [pCanvas, pCtx] = createCanvas(256);
  pCtx.fillStyle = '#0e3c54';
  pCtx.fillRect(0, 0, 256, 256);
  const tile = 32;
  for (let y = 0; y < 256; y += tile) {
    for (let x = 0; x < 256; x += tile) {
      const jitter = Math.floor((Math.random() - 0.5) * 14);
      pCtx.fillStyle = `rgb(${16 + jitter}, ${74 + jitter}, ${102 + jitter})`;
      pCtx.fillRect(x + 2, y + 2, tile - 3, tile - 3);
    }
  }
  const poolTiles = new THREE.CanvasTexture(pCanvas);
  poolTiles.colorSpace = THREE.SRGBColorSpace;
  poolTiles.wrapS = THREE.RepeatWrapping;
  poolTiles.wrapT = THREE.RepeatWrapping;
  poolTiles.repeat.set(6, 4);
  poolTiles.anisotropy = maxAnisotropy;

  // 3. Wet concrete pool deck
  const [cCanvas, cCtx] = createCanvas(256);
  cCtx.fillStyle = '#242c38';
  cCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const v = 30 + Math.floor(Math.random() * 24);
    cCtx.fillStyle = `rgba(${v}, ${v + 6}, ${v + 14}, 0.5)`;
    cCtx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  cCtx.strokeStyle = 'rgba(10, 14, 22, 0.55)';
  cCtx.lineWidth = 2;
  cCtx.strokeRect(1, 1, 126, 126);
  cCtx.strokeRect(129, 129, 126, 126);
  const concreteDeck = new THREE.CanvasTexture(cCanvas);
  concreteDeck.colorSpace = THREE.SRGBColorSpace;
  concreteDeck.wrapS = THREE.RepeatWrapping;
  concreteDeck.wrapT = THREE.RepeatWrapping;
  concreteDeck.repeat.set(12, 12);
  concreteDeck.anisotropy = maxAnisotropy;

  // 4. Twisted dark tree bark
  const [bCanvas, bCtx] = createCanvas(128);
  bCtx.fillStyle = '#141923';
  bCtx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 6) {
    bCtx.fillStyle = x % 12 === 0 ? '#1d2534' : '#0b0e15';
    bCtx.fillRect(x, 0, 3, 128);
  }
  const bark = new THREE.CanvasTexture(bCanvas);
  bark.colorSpace = THREE.SRGBColorSpace;
  bark.wrapS = THREE.RepeatWrapping;
  bark.wrapT = THREE.RepeatWrapping;
  bark.repeat.set(2, 5);
  bark.anisotropy = maxAnisotropy;

  // 5. Floating dimensional spore particle
  const [sCanvas, sCtx] = createCanvas(64);
  const grad = sCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(210, 232, 255, 0.95)');
  grad.addColorStop(0.4, 'rgba(130, 178, 230, 0.55)');
  grad.addColorStop(1, 'rgba(20, 40, 80, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 64, 64);
  const sporeParticle = new THREE.CanvasTexture(sCanvas);
  sporeParticle.colorSpace = THREE.SRGBColorSpace;

  // 6. Soft radial contact shadow
  const [shCanvas, shCtx] = createCanvas(128);
  const shGrad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  shGrad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  shGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.32)');
  shGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shCanvas);

  // 7. Soft radial floor halo (white alpha mask tinted via material.color)
  const [hlCanvas, hlCtx] = createCanvas(128);
  const hlGrad = hlCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  hlGrad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
  hlGrad.addColorStop(0.38, 'rgba(255, 255, 255, 0.34)');
  hlGrad.addColorStop(0.72, 'rgba(255, 255, 255, 0.08)');
  hlGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  hlCtx.fillStyle = hlGrad;
  hlCtx.fillRect(0, 0, 128, 128);
  const softHalo = new THREE.CanvasTexture(hlCanvas);
  softHalo.colorSpace = THREE.SRGBColorSpace;

  return {
    forestGround,
    poolTiles,
    concreteDeck,
    bark,
    sporeParticle,
    contactShadow,
    softHalo,
    dispose: () => {
      forestGround.dispose();
      poolTiles.dispose();
      concreteDeck.dispose();
      bark.dispose();
      sporeParticle.dispose();
      contactShadow.dispose();
      softHalo.dispose();
    },
  };
}
