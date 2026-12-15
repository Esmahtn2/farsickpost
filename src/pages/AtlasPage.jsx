import { useEffect, useState } from 'react';
import PainterlyAtlas from '../components/PainterlyAtlas.jsx';
import StampBook from '../components/StampBook.jsx';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';

export default function AtlasPage({ lang }) {
  const t = appCopy[lang].atlas;
  const [data, setData] = useState(null);

  useEffect(() => {
    apiRequest('/api/atlas').then((res) => {
      if (res.ok) setData(res.data);
    });
  }, []);

  if (!data) {
    return (
      <section>
        <p className="iris-lead">…</p>
      </section>
    );
  }

  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  const unlockedCount = data.stamps.filter((s) => s.unlocked).length;

  return (
    <section>
      <header className="iris-page-head">
        <p className="iris-eyebrow">{t.eyebrow}</p>
        <h1 className="iris-title">{t.title}</h1>
        <p className="iris-lead">{t.lead}</p>
      </header>

      <div className="desk-stats">
        <div className="desk-stat">
          <span className="desk-stat__label">{t.statKm}</span>
          <span className="desk-stat__value">{data.totals.totalKm.toLocaleString(locale)} km</span>
        </div>
        <div className="desk-stat">
          <span className="desk-stat__label">{t.statCities}</span>
          <span className="desk-stat__value">{data.totals.uniqueCities}</span>
        </div>
        <div className="desk-stat">
          <span className="desk-stat__label">{t.statCountries}</span>
          <span className="desk-stat__value">{data.totals.uniqueCountries}</span>
        </div>
        <div className="desk-stat">
          <span className="desk-stat__label">{t.statAvgDays}</span>
          <span className="desk-stat__value">
            {data.totals.avgDays > 0 ? `${data.totals.avgDays} ${t.daysUnit}` : '—'}
          </span>
        </div>
      </div>

      <PainterlyAtlas home={data.home} routes={data.routes} copy={t} lang={lang} />

      <div style={{ marginTop: '3rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.5rem' }}>
          <h2 className="iris-title" style={{ fontSize: '1.9rem' }}>
            {t.stampsTitle}
          </h2>
          <span className="iris-eyebrow" style={{ margin: 0 }}>
            {t.stampsUnlocked(unlockedCount, data.stamps.length)}
          </span>
        </div>
        <p className="iris-hint" style={{ marginTop: '0.35rem' }}>
          {t.stampsLead}
        </p>
        <StampBook stamps={data.stamps} copy={t} />
      </div>
    </section>
  );
}
