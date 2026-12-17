/**
 * Hikâye sahnesinin süsleri: ince çerçeve çizgileri (kaydırdıkça dört kenardan çizilir),
 * köşe işaretleri ve altta "mektubun yolu": noktalı dalgalı bir iz, üstünde ilerleyen küçük zarf.
 * Çizim Story.jsx içindeki render() tarafından CSS değişkenleriyle sürülür.
 */
const SAMPLES = 120;
const WAVES = 3.5;
const AMP = 7;

/** Yolun y konumu (0-1 arası x için), svg yüksekliği 36 birim. */
export const routeY = (x) => 18 + AMP * Math.sin(x * Math.PI * 2 * WAVES);
export const routeSlope = (x) => AMP * Math.PI * 2 * WAVES * Math.cos(x * Math.PI * 2 * WAVES);

const PATH = (() => {
  let d = '';
  for (let i = 0; i <= SAMPLES; i += 1) {
    const x = i / SAMPLES;
    d += `${i === 0 ? 'M' : 'L'}${(x * 1000).toFixed(1)},${routeY(x).toFixed(2)} `;
  }
  return d.trim();
})();

export default function StoryOrnaments() {
  return (
    <div className="orn" aria-hidden="true">
      <span className="orn__line orn__line--t" />
      <span className="orn__line orn__line--r" />
      <span className="orn__line orn__line--b" />
      <span className="orn__line orn__line--l" />
      <span className="orn__tick orn__tick--tl" />
      <span className="orn__tick orn__tick--tr" />
      <span className="orn__tick orn__tick--br" />
      <span className="orn__tick orn__tick--bl" />

      <div className="orn__route">
        <svg viewBox="0 0 1000 36" preserveAspectRatio="none">
          <path className="orn__trail" d={PATH} pathLength="1" />
          <path className="orn__walked" d={PATH} pathLength="1" />
        </svg>
        <span className="orn__mail">
          <svg viewBox="0 0 24 18" width="28" height="20">
            <rect x="1" y="1" width="22" height="16" rx="1.5" />
            <path d="M1.5 2l10.5 8L22.5 2" />
          </svg>
        </span>
      </div>
    </div>
  );
}
