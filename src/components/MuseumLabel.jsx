/**
 * Müze etiketi: tablonun köşesindeki küçük "Fig." yazısı.
 * Yalnızca işaretlemeyi üretir; yeri ve belirmesi sahneye aittir.
 */
export default function MuseumLabel({ text, side }) {
  return <p className={side ? `museum-label museum-label--${side}` : 'museum-label'}>{text}</p>;
}
