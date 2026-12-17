import { appCopy } from '../content/appCopy.js';
import '../styles/featured.css';

/**
 * Bugünün kartı: sergi duvarının üstünde, fildişi paspartu içinde büyük bir
 * kartpostal. Yalnızca sergi listesinin zaten gösterdiği alanları kullanır
 * (şehirler, km, gün, teşekkür notu, fotoğraf). Gönderenin duvarı gizliyse
 * çıkış şehri gelmez ve yazılmaz.
 */
export default function FeaturedCard({ card, lang, onOpen }) {
  const g = appCopy[lang].gallery;
  const t = appCopy[lang].featured;
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  const route = card.fromCity ? g.route(card.fromCity, card.toCity) : card.toCity;
  const alt = card.fromCity ? g.photoAlt(card.fromCity, card.toCity, card.code) : g.photoAltNoOrigin(card.toCity, card.code);

  return (
    <section className="featured" aria-labelledby="featured-title">
      <button type="button" className="featured__frame" onClick={(e) => onOpen(e.currentTarget)} aria-label={`${t.open}: ${route}`}>
        <img src={card.photoUrl} alt={alt} />
      </button>
      <div className="featured__text">
        <p className="featured__label">{t.label}</p>
        <h2 className="featured__route" id="featured-title">
          {route}
        </h2>
        <p className="featured__meta">{g.placardMeta(card.travelDays, card.distanceKm.toLocaleString(locale))}</p>
        {card.thankYouNote && <blockquote className="featured__note">“{card.thankYouNote}”</blockquote>}
        <p className="featured__foot">{t.note}</p>
      </div>
    </section>
  );
}
