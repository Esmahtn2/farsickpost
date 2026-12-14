import { useEffect, useState } from 'react';

const TEXTURE_SRC = '/assets/canvas-texture.png';

/**
 * Sahnenin üstünde sabit duran tuval dokusu.
 * public/assets/canvas-texture.png varsa onu kullanır (multiply, 0.25);
 * yoksa CSS'teki SVG feTurbulence greni devreye girer.
 */
export default function GrainOverlay() {
  const [hasTexture, setHasTexture] = useState(false);

  useEffect(() => {
    let active = true;
    const probe = new Image();
    probe.onload = () => active && setHasTexture(true);
    probe.onerror = () => active && setHasTexture(false);
    probe.src = TEXTURE_SRC;
    return () => {
      active = false;
    };
  }, []);

  return (
    <div
      className={hasTexture ? 'grain grain--texture' : 'grain grain--svg'}
      style={hasTexture ? { backgroundImage: `url(${TEXTURE_SRC})` } : undefined}
      aria-hidden="true"
    />
  );
}
