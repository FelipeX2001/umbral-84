import React, { useEffect, useState } from 'react';
import type { CatModelId } from '../game/characters';
import { retrato, type PoseRetrato } from '../game/retratos';

/** El gato en 3D, como foto. Si los modelos aun cargan, vuelve a intentarlo. */
export const FotoGato: React.FC<{ gato: CatModelId; pose?: PoseRetrato; className?: string; children?: React.ReactNode }> = ({ gato, pose = 'frente' as PoseRetrato, className, children }) => {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let id = 0;
    const probar = (): void => {
      const u = retrato(gato, pose);
      setUrl(u);
      if (!u) id = window.setTimeout(probar, 700);
    };
    id = window.setTimeout(probar, 0);
    return () => window.clearTimeout(id);
  }, [gato, pose]);
  return url ? <img src={url} alt="" draggable={false} className={className} /> : <>{children ?? <span className={className} />}</>;
};
