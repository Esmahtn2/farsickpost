import { useEffect, useState } from 'react';
import WaitlistForm from './WaitlistForm.jsx';
import { CITIES } from './cities.js';
import { CONTACT_EMAIL, INSTAGRAM_URL, PRIVACY_URL, translations } from './i18n.js';

const LANG_KEY = 'farsickpost.lang';

function initialLang() {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'tr' || saved === 'en') return saved;
  } catch {
    /* localStorage kapalı olabilir */
  }
  return 'tr';
}

// "Örnek koleksiyon" için toplanmış gibi gösterilen plakalar (yalnızca süsleme).
const COLLECTED = new Set([1, 6, 7, 8, 16, 20, 22, 26, 27, 34, 35, 38, 42, 47, 48, 53, 55, 61, 63, 65]);

export default function App() {
  const [lang, setLang] = useState(initialLang);
  const t = translations[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = t.metaTitle;
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* yok say */
    }
  }, [lang, t.metaTitle]);

  return (
    <>
      <div className="airmail" aria-hidden="true" />

      <header className="topbar wrap">
        {/* lang="en": Türkçe büyük harf kuralı "FARSİCK" yapmasın */}
        <span className="brand-mark" lang="en">
          sentbyiris
        </span>
        <div className="lang" role="group" aria-label={t.langLabel}>
          {['tr', 'en'].map((code) => (
            <button
              key={code}
              type="button"
              className="lang__btn"
              aria-pressed={lang === code}
              onClick={() => setLang(code)}
            >
              {code.toUpperCase()}
            </button>
          ))}
        </div>
      </header>

      <main>
        <section className="hero wrap">
          <div className="hero__text">
            <p className="eyebrow">
              {t.hero.eyebrow} · <span lang="fr">Par avion</span>
            </p>
            <h1>
              sentby<em>iris</em>
            </h1>
            <p className="tagline">{t.hero.tagline}</p>
            <p className="lead">{t.hero.lead}</p>
            <p className="note">{t.hero.note}</p>
          </div>
          <div className="hero__form" id="katil">
            <WaitlistForm t={t.form} lang={lang} />
          </div>
        </section>

        <section className="section wrap" aria-labelledby="how-title">
          <p className="kicker">{t.how.kicker}</p>
          <h2 id="how-title">{t.how.title}</h2>
          <ol className="steps">
            {t.how.steps.map((step, i) => (
              <li className="step" key={step.title}>
                <span className="step__num" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="section section--tint" aria-labelledby="why-title">
          <div className="wrap">
            <p className="kicker">{t.why.kicker}</p>
            <h2 id="why-title">{t.why.title}</h2>

            <div className="why">
              <div className="why__text">
                <blockquote className="definition">
                  <p className="definition__head">
                    <span className="definition__word">{t.why.definitionWord}</span>
                    <span className="definition__type">{t.why.definitionType}</span>
                  </p>
                  <p>{t.why.definition}</p>
                </blockquote>
                {t.why.blocks.map((block) => (
                  <div className="why__block" key={block.title}>
                    <h3>{block.title}</h3>
                    <p>{block.body}</p>
                  </div>
                ))}
              </div>

              <figure className="plates">
                <ul className="plates__grid" aria-hidden="true">
                  {CITIES.map((name, i) => {
                    const plate = i + 1;
                    return (
                      <li
                        key={name}
                        className={COLLECTED.has(plate) ? 'plate plate--on' : 'plate'}
                        title={name}
                      >
                        {String(plate).padStart(2, '0')}
                      </li>
                    );
                  })}
                </ul>
                <figcaption>{t.why.platesCaption.replace('{n}', COLLECTED.size)}</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section className="section wrap faq" aria-labelledby="faq-title">
          <p className="kicker">{t.faq.kicker}</p>
          <h2 id="faq-title">{t.faq.title}</h2>
          <div className="faq__list">
            {t.faq.items.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
          <a className="btn btn--ghost" href="#katil">
            {t.form.submit} ↑
          </a>
        </section>
      </main>

      <footer className="footer">
        <div className="wrap footer__inner">
          <p className="footer__brand">
            sentbyiris
            <span>{t.footer.closing}</span>
          </p>
          <ul className="footer__links">
            <li>
              <span>{t.footer.instagram}</span>
              <a href={INSTAGRAM_URL} target="_blank" rel="noopener">
                @farsickpost
              </a>
            </li>
            <li>
              <span>{t.footer.contact}</span>
              <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
            </li>
            <li>
              <span>KVKK</span>
              <a href={PRIVACY_URL}>{t.footer.privacy}</a>
            </li>
          </ul>
        </div>
        <div className="airmail" aria-hidden="true" />
      </footer>
    </>
  );
}
