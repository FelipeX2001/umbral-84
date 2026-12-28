import type { PerspectiveCamera } from 'three';

/**
 * El lienzo sigue siendo de pantalla completa y el panel tiene un hueco (marcoRef). Esto hace que la imagen
 * completa de la camara caiga justo en ese hueco, sin cambiar el viewport ni el posprocesado.
 * Llamar al elegir camara y cuando cambie el tamano de la ventana o del marco.
 */
export function encuadrarCamaraLab(camara: PerspectiveCamera, marco: DOMRect, lienzo: DOMRect): boolean {
  if (marco.width < 4 || marco.height < 4) return false;
  camara.setViewOffset(marco.width, marco.height, lienzo.left - marco.left, lienzo.top - marco.top, lienzo.width, lienzo.height);
  return true;
}
/** Al volver a la vista del jugador. Despues hay que restaurar aspect y llamar updateProjectionMatrix. */
export const soltarCamaraLab = (camara: PerspectiveCamera): void => camara.clearViewOffset();
