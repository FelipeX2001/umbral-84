import * as THREE from 'three';
import { FRANJA, zonaDe, Zona } from './forest3d/forestMap';
import type { PublicTornMapState } from '../../shared/protocol';

const ZONAS_ORDEN: readonly Zona[] = ['norte', 'centro', 'sur'];

/** Offscreen sheet dimensions matching MAPA_PROPORCION (0.8 = 640 / 800). */
export const TORN_MAP_CANVAS_W = 640;
export const TORN_MAP_CANVAS_H = 800;

/** Inverse of mundoAHoja(x, z).v so server & client share exact zone math. */
export function hojaVToWorldZ(v: number): number {
  return (v * 1600 - 1398.6) / 3.72;
}

export function getOpenZones(tornMap: PublicTornMapState | null | undefined): Record<Zona, boolean> {
  const out: Record<Zona, boolean> = { norte: false, centro: false, sur: false };
  if (!tornMap) return out;
  for (const c of tornMap.cajas) {
    if (c.abierta) out[c.zona] = true;
  }
  return out;
}

export function getOpenZonesKey(openZones: Record<Zona, boolean>): string {
  return ZONAS_ORDEN.filter((z) => openZones[z]).join(',');
}

export function hasAnyFragment(tornMap: PublicTornMapState | null | undefined): boolean {
  if (!tornMap) return false;
  return tornMap.cajas.some((c) => c.abierta);
}

/** True iff (u, v) is inside [0, 1]^2 and its world zone fragment has been found. */
export function isHojaPointVisible(
  openZones: Record<Zona, boolean>,
  u: number,
  v: number,
): boolean {
  if (!Number.isFinite(u) || !Number.isFinite(v)) return false;
  if (u < 0 || u > 1 || v < 0 || v > 1) return false;
  const z = hojaVToWorldZ(v);
  return Boolean(openZones[zonaDe(z)]);
}

let cachedImagesPromise: Promise<Record<Zona, HTMLImageElement>> | null = null;
let cachedImages: Record<Zona, HTMLImageElement> | null = null;

function decodeImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/** Dynamically imports IMAGEN from forestMapData.ts and caches decoded images. */
export function loadTornMapImages(): Promise<Record<Zona, HTMLImageElement>> {
  if (cachedImages) return Promise.resolve(cachedImages);
  if (cachedImagesPromise) return cachedImagesPromise;
  cachedImagesPromise = (async () => {
    const mod = await import('./forest3d/forestMapData');
    const [norte, centro, sur] = await Promise.all([
      decodeImage(mod.IMAGEN.norte),
      decodeImage(mod.IMAGEN.centro),
      decodeImage(mod.IMAGEN.sur),
    ]);
    cachedImages = { norte, centro, sur };
    return cachedImages;
  })();
  cachedImagesPromise.catch(() => {
    cachedImagesPromise = null;
  });
  return cachedImagesPromise;
}

/**
 * Paints only found fragments onto a canvas preserving MAPA_PROPORCION (0.8).
 * Missing regions are left completely empty with no text.
 */
export function paintTornMapComposite(
  canvas: HTMLCanvasElement,
  images: Record<Zona, HTMLImageElement>,
  openZones: Record<Zona, boolean>,
): void {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);
  for (const zona of ZONAS_ORDEN) {
    if (!openZones[zona]) continue;
    const f = FRANJA[zona];
    ctx.drawImage(images[zona], 0, f.v * h, w, f.alto * h);
  }
}

/**
 * Manages the single shared offscreen CanvasTexture for the 3D `mapa_abierto` model.
 * Redraws strictly when the found-fragment set changes, never per frame.
 */
export class TornMapTextureManager {
  public readonly canvas: HTMLCanvasElement;
  public readonly texture: THREE.CanvasTexture;
  private lastKey = '__init__';
  private pendingKey = '';
  private disposed = false;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = TORN_MAP_CANVAS_W;
    this.canvas.height = TORN_MAP_CANVAS_H;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.flipY = false;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.needsUpdate = true;
  }

  public sync(tornMap: PublicTornMapState | null | undefined): void {
    if (this.disposed) return;
    const openZones = getOpenZones(tornMap);
    const key = getOpenZonesKey(openZones);
    if (key === this.lastKey) return;

    this.lastKey = key;
    this.pendingKey = key;

    if (!key) {
      const ctx = this.canvas.getContext('2d');
      ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.texture.needsUpdate = true;
      return;
    }

    if (cachedImages) {
      paintTornMapComposite(this.canvas, cachedImages, openZones);
      this.texture.needsUpdate = true;
      return;
    }

    void loadTornMapImages()
      .then((imgs) => {
        if (this.disposed || this.pendingKey !== key) return;
        paintTornMapComposite(this.canvas, imgs, openZones);
        this.texture.needsUpdate = true;
      })
      .catch((err) => {
        console.warn('[TornMap] No se pudieron cargar las imágenes del mapa.', err);
      });
  }

  public applyToObject(root: THREE.Object3D): void {
    let sheetMesh: THREE.Mesh | null = null;
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && m.name === 'hoja_mapa' && m instanceof THREE.MeshStandardMaterial) {
          m.map = this.texture;
          m.transparent = true;
          m.alphaTest = 0.05;
          m.side = THREE.FrontSide;
          m.needsUpdate = true;
          sheetMesh = obj;
        }
      }
    });
    if (sheetMesh && !root.getObjectByName('hoja_mapa_reverso')) {
      const m = sheetMesh as THREE.Mesh;
      const box = new THREE.Box3().setFromObject(m);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const backGeo = new THREE.PlaneGeometry(
        Math.max(0.1, size.x || 0.44),
        Math.max(0.1, size.y || 0.55),
      );
      const backMat = new THREE.MeshStandardMaterial({
        color: 0xc8b99c,
        roughness: 0.94,
        metalness: 0.0,
        side: THREE.FrontSide,
      });
      const backMesh = new THREE.Mesh(backGeo, backMat);
      backMesh.name = 'hoja_mapa_reverso';
      backMesh.userData.sharedGeometry = false;
      const localCenter = root.worldToLocal(center);
      backMesh.position.set(localCenter.x, localCenter.y, localCenter.z - 0.002);
      backMesh.rotation.set(0, Math.PI, 0);
      root.add(backMesh);
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.texture.dispose();
  }
}
