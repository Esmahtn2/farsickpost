import { appCopy } from '../content/appCopy.js';
import { greetingFor, phrase } from '../content/greetings.js';
import { countryName, trTo } from '../lib/placeNames.js';
import '../styles/greeting.css';

/**
 * Zarf açılınca küçük bir kâğıt not: alıcının ülkesinin dilinde bir selam ve
 * bir teşekkür. Ülke bilinmiyorsa ya da selam üyenin kendi dilindeyse
 * (Türkçe yazan üye için Türkiye, İngilizce yazan üye için İngilizce konuşulan
 * ülkeler) hiçbir şey göstermez.
 */
export default function GreetingNote({ city, country, lang }) {
  const entry = greetingFor(country);
  if (!entry) return null;
  if ((lang === 'tr' && entry.lang.en === 'Turkish') || (lang === 'en' && entry.lang.en === 'English')) return null;

  const t = appCopy[lang].greeting;
  const place = String(city || '').trim() || countryName(country, lang);
  if (!place) return null;

  const placeTo = lang === 'tr' ? trTo(place) : place;
  const hint = entry.hint?.[lang];
  const note = entry.note?.[lang];

  return (
    <aside className="greet-note" aria-label={t.label}>
      <p className="greet-note__lead">
        {t.writingTo(placeTo)} {t.openWith(entry.lang[lang], phrase(entry.hello))}
      </p>
      <p className="greet-note__thanks">{t.thanks(phrase(entry.thanks))}</p>
      {(hint || note) && (
        <p className="greet-note__hint">
          {hint ? t.hint(hint) : null}
          {hint && note ? ' ' : null}
          {note || null}
        </p>
      )}
    </aside>
  );
}
