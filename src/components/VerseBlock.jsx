/**
 * Satır satır beliren dörtlük. Yalnızca işaretlemeyi üretir; satırların
 * animasyonunu DescentScene'deki zaman çizelgesi `data-verse` ve
 * `.verse__line` üzerinden sürer. Dil değişince yalnızca metin değişir,
 * düğümler aynı kaldığı için animasyon durumu korunur.
 */
export default function VerseBlock({ id, side, lines, finale = false }) {
  // finale: son satır ayrı bir sınıf alır (biraz büyük ve italik durur).
  const lineClass = (i) =>
    finale && i === lines.length - 1 ? 'verse__line verse__line--finale' : 'verse__line';
  return (
    <p className={`verse verse--${side}`} data-verse={id}>
      {lines.map((line, i) => (
        <span className={lineClass(i)} key={i}>
          {line}
        </span>
      ))}
    </p>
  );
}
