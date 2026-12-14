/**
 * Sahnenin üstünde sabit duran tuval dokusu.
 * İsteğe bağlı olarak bir textureSrc verilmezse CSS'teki SVG feTurbulence
 * greni devreye girer (gereksiz 404 isteği atmaz).
 */
export default function GrainOverlay({ textureSrc } = {}) {
  return (
    <div
      className={textureSrc ? 'grain grain--texture' : 'grain grain--svg'}
      style={textureSrc ? { backgroundImage: `url(${textureSrc})` } : undefined}
      aria-hidden="true"
    />
  );
}
