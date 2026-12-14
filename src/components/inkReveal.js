// Mürekkep etkisi: dize soldan sağa yazılıyormuş gibi açılır. Görünen kısım
// CSS'teki --ink değişkeniyle belirlenir (global.css, .verse__line maskesi).
// Gizli başlangıç CSS'ten gelir; azaltılmış harekette dizeler hep yazılıdır.
export const INK_HIDDEN = 0; // hiç yazılmamış
export const INK_WRITTEN = 114; // tamamı yazılmış (yumuşak uç dahil)

const setInk = (line, value) => line.style.setProperty('--ink', value);

/** Dizeleri yazılmamış duruma getirir. */
export function hideLines(lines) {
  [].concat(lines.length === undefined ? [lines] : Array.from(lines)).forEach((line) =>
    setInk(line, INK_HIDDEN),
  );
}

/**
 * Zaman çizelgesine "dizeyi yaz" adımı ekler.
 * vars: { duration, stagger } ; at: çizelgedeki başlangıç konumu.
 */
export function writeLines(tl, lines, { duration, stagger = 0 }, at) {
  const list = lines.length === undefined ? [lines] : Array.from(lines);
  list.forEach((line, i) => {
    const pen = { ink: INK_HIDDEN };
    tl.fromTo(
      pen,
      { ink: INK_HIDDEN },
      { ink: INK_WRITTEN, duration, ease: 'none', onUpdate: () => setInk(line, pen.ink) },
      at + stagger * i,
    );
  });
  return tl;
}
