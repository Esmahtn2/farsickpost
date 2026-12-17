import { useCallback, useEffect, useState } from 'react';
import PenpalSettings from '../components/PenpalSettings.jsx';
import { appCopy } from '../content/appCopy.js';
import { countryOptions, normalizeCountry } from '../content/countries.js';
import { apiRequest } from '../lib/api.js';
import { noteClass } from '../lib/noteStyle.js';
import '../styles/room.css';
import '../styles/penpals.css';

/**
 * Mektup arkadaşı sayfası. Önem sırası:
 *   1. Sana gelen istekler: kâğıda yazılmış not, yanında yazanın kısa profili
 *   2. Mektup arkadaşların: zarf yüzü gibi duran adres
 *   3. Bu haftanın önerileri: antetli küçük tanışma fişleri
 *   4. Yanıt bekleyen isteklerin: duvara yazılmış sade liste
 *   5. Tercihlerin: bölümü açan / kapatan form
 * Bölüm kapalıyken nasıl işlediği ve tercih formu görünür; açık eşleşmeler yine listelenir.
 */

/** Bir üyenin mektup profili: ad, şehir, tanıtım, diller, uzunluk, tempo, ilgi alanları. */
function PalProfile({ profile, t, place, headingLevel = 3 }) {
  const Heading = `h${headingLevel}`;
  const languages = profile.languages
    .map((row) => `${t.languages[row.code]} (${t.levels[row.level]})`)
    .join(', ');
  return (
    <>
      <header className="pal-who">
        <Heading className="pal-who__name">{profile.displayName}</Heading>
        <p className="pal-who__place">{place(profile)}</p>
      </header>
      {profile.bio && <p className="pal-who__bio">{profile.bio}</p>}
      <dl className="pal-facts">
        <div>
          <dt>{t.factLanguages}</dt>
          <dd>{languages}</dd>
        </div>
        <div>
          <dt>{t.factLength}</dt>
          <dd>{t.lengths[profile.length]}</dd>
        </div>
        <div>
          <dt>{t.factPace}</dt>
          <dd>{t.paces[profile.pace]}</dd>
        </div>
        {profile.tastes && (
          <div>
            <dt>{t.factTastes}</dt>
            <dd>{profile.tastes}</dd>
          </div>
        )}
      </dl>
    </>
  );
}

/** Engelle ya da bildir: kâğıdın altında açılan küçük bölüm. */
function BlockPanel({ t, id, busy, onSubmit, onCancel }) {
  const [reason, setReason] = useState('');
  return (
    <div className="pal-panel">
      <p>{t.blockWarn}</p>
      <div className="iris-field">
        <label htmlFor={`pal-reason-${id}`}>{t.reasonLabel}</label>
        <select id={`pal-reason-${id}`} value={reason} onChange={(e) => setReason(e.target.value)}>
          {Object.entries(t.reasons).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div className="pal-actions">
        <button type="button" className="iris-btn" disabled={busy} onClick={() => onSubmit(reason)}>
          {reason ? t.blockReport : t.blockOnly}
        </button>
        <button type="button" className="room-link" onClick={onCancel}>
          {t.cancel}
        </button>
      </div>
    </div>
  );
}

export default function PenpalsPage({ lang, onUserUpdated, onNavigate }) {
  const t = appCopy[lang].penpals;
  const countries = countryOptions(lang);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  // Açık olan küçük bölüm: { kind: 'note' | 'accept' | 'close' | 'block', key }
  const [panel, setPanel] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState({ key: '', text: '' });

  useEffect(() => {
    let active = true;
    apiRequest('/api/penpals').then((res) => {
      if (!active) return;
      if (res.ok) setData(res.data);
      else setFailed(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const openPanel = (kind, key) => {
    setPanel({ kind, key });
    setNote('');
    setError({ key: '', text: '' });
  };
  const closePanel = () => setPanel(null);
  const isPanel = (kind, key) => panel?.kind === kind && panel.key === key;

  const act = useCallback(
    async (key, path, body) => {
      if (busy) return;
      setBusy(true);
      setError({ key: '', text: '' });
      const res = await apiRequest(path, { method: 'POST', body });
      setBusy(false);
      if (!res.ok) {
        setError({ key, text: t.errors[res.data?.error] || t.errors.generic });
        return;
      }
      setData(res.data);
      setPanel(null);
      setNote('');
    },
    [busy, t],
  );

  const block = (key, userId) => (reason) =>
    act(key, '/api/penpals/block', { userId, report: Boolean(reason), reason });

  const errorFor = (key) =>
    error.key === key ? (
      <p className="pal-feedback is-error" role="alert">
        {error.text}
      </p>
    ) : null;

  // Ülke kod olarak gelir; listede varsa adıyla yazılır.
  const place = (profile) => {
    const code = normalizeCountry(profile.country);
    const country = code ? countries.find((c) => c.code === code)?.name || code : profile.country;
    return [profile.city, country].filter(Boolean).join(', ');
  };

  const go = (to) => (e) => {
    e.preventDefault();
    onNavigate?.(to);
  };

  if (failed) {
    return (
      <section className="ink-room ink-room--penpals">
        <div className="ink-room__inner">
          <h1 className="ink-room__title">{t.title}</h1>
          <p className="ink-room__lead">{t.loadError}</p>
        </div>
      </section>
    );
  }

  const isOpen = Boolean(data?.settings.open);
  const weeklyLeft = data ? Math.max(0, data.limits.weeklyRequests - data.limits.sentThisWeek) : 0;
  const noteLength = note.trim().length;

  const matches = data?.matches.length ? (
    <section className="pal-section" aria-labelledby="pal-matches">
      <h2 className="ink-room__subtitle" id="pal-matches">
        {t.matchesTitle}
      </h2>
      <p className="pal-section__hint">{t.matchesHint}</p>
      <ul className="pal-envelopes">
        {data.matches.map((item) => {
          const key = `m${item.matchId}`;
          const a = item.address;
          return (
            <li key={key}>
              <article className="pal-envelope">
                <div className="pal-envelope__who">
                  <PalProfile profile={item.profile} t={t} place={place} />
                  {isPanel('close', key) ? (
                    <div className="pal-panel">
                      <p>{t.closeMatchWarn}</p>
                      <div className="pal-actions">
                        <button
                          type="button"
                          className="iris-btn"
                          disabled={busy}
                          onClick={() => act(key, `/api/penpals/matches/${item.matchId}/close`)}
                        >
                          {t.closeMatchConfirm}
                        </button>
                        <button type="button" className="room-link" onClick={closePanel}>
                          {t.cancel}
                        </button>
                      </div>
                    </div>
                  ) : isPanel('block', key) ? (
                    <BlockPanel
                      t={t}
                      id={key}
                      busy={busy}
                      onSubmit={block(key, item.profile.id)}
                      onCancel={closePanel}
                    />
                  ) : (
                    <div className="pal-actions">
                      <button type="button" className="room-link" onClick={() => openPanel('close', key)}>
                        {t.closeMatch}
                      </button>
                      <button type="button" className="room-link" onClick={() => openPanel('block', key)}>
                        {t.block}
                      </button>
                    </div>
                  )}
                  {errorFor(key)}
                </div>
                {a && (
                  <div className="pal-envelope__face">
                    <span className="pal-envelope__stamp" aria-hidden="true" />
                    <address className="pal-address" aria-label={t.addressTitle}>
                      <span>{a.recipientName}</span>
                      <span>{a.line1}</span>
                      {a.line2 && <span>{a.line2}</span>}
                      <span>{[a.postalCode, a.city].filter(Boolean).join(' ')}</span>
                      <span>{a.country}</span>
                    </address>
                  </div>
                )}
              </article>
            </li>
          );
        })}
      </ul>
    </section>
  ) : null;

  return (
    <section className="ink-room ink-room--penpals">
      <div className="ink-room__inner">
        <header className="pal-head">
          <div>
            <h1 className="ink-room__title">{t.title}</h1>
            <p className="ink-room__lead">{data && !isOpen ? t.closedLead : t.lead}</p>
          </div>
          {data && isOpen && (
            <dl className="cards-sums pal-sums" aria-label={t.sumLabel}>
              <div>
                <dt>{t.sumWeekly}</dt>
                <dd>{weeklyLeft}</dd>
              </div>
              <div>
                <dt>{t.sumWaiting}</dt>
                <dd>{data.outgoing.length}</dd>
              </div>
              <div>
                <dt>{t.sumMatches}</dt>
                <dd>{data.matches.length}</dd>
              </div>
            </dl>
          )}
        </header>

        {!data && <p className="pal-section__hint">{t.loading}</p>}

        {data && !isOpen && (
          <div className="pal-closed">
            <ol className="pal-steps">
              {t.closedSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <PenpalSettings
              lang={lang}
              data={data}
              onData={setData}
              onUserUpdated={onUserUpdated}
              onNavigate={onNavigate}
            />
          </div>
        )}

        {data && isOpen && data.incoming.length > 0 && (
          <section className="pal-section" aria-labelledby="pal-incoming">
            <h2 className="ink-room__subtitle" id="pal-incoming">
              {t.incomingTitle}
            </h2>
            <p className="pal-section__hint">{t.incomingHint}</p>
            <ul className="pal-letters">
              {data.incoming.map((item) => {
                const key = `i${item.requestId}`;
                return (
                  <li key={key}>
                    <article className="pal-letter">
                      <div className="pal-letter__note">
                        <blockquote className={noteClass('pal-note', item.note)}>{item.note}</blockquote>
                        <p className="pal-letter__meta">{t.daysLeft(item.daysLeft)}</p>
                      </div>
                      <div className="pal-letter__side">
                        <PalProfile profile={item.profile} t={t} place={place} />
                        {isPanel('accept', key) ? (
                          <div className="pal-panel">
                            <p>{t.acceptWarn}</p>
                            <div className="pal-actions">
                              <button
                                type="button"
                                className="iris-btn"
                                disabled={busy}
                                onClick={() => act(key, `/api/penpals/requests/${item.requestId}/accept`)}
                              >
                                {t.acceptConfirm}
                              </button>
                              <button type="button" className="room-link" onClick={closePanel}>
                                {t.cancel}
                              </button>
                            </div>
                          </div>
                        ) : isPanel('block', key) ? (
                          <BlockPanel
                            t={t}
                            id={key}
                            busy={busy}
                            onSubmit={block(key, item.profile.id)}
                            onCancel={closePanel}
                          />
                        ) : (
                          <div className="pal-actions">
                            <button type="button" className="iris-btn" onClick={() => openPanel('accept', key)}>
                              {t.accept}
                            </button>
                            <button
                              type="button"
                              className="room-link"
                              disabled={busy}
                              onClick={() => act(key, `/api/penpals/requests/${item.requestId}/pass`)}
                            >
                              {t.pass}
                            </button>
                            <button type="button" className="room-link" onClick={() => openPanel('block', key)}>
                              {t.block}
                            </button>
                          </div>
                        )}
                        {errorFor(key)}
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {data && isOpen && matches}

        {data && isOpen && (
          <section className="pal-section" aria-labelledby="pal-suggestions">
            <h2 className="ink-room__subtitle" id="pal-suggestions">
              {t.suggestionsTitle}
            </h2>
            {data.suggestions.length === 0 ? (
              <div className="pal-empty">
                <p>{t.suggestionsEmpty}</p>
                <p>{t.suggestionsEmptyNext}</p>
                <a href="/profile" className="room-link room-link--light" onClick={go('/profile')}>
                  {t.editProfile}
                </a>
              </div>
            ) : (
              <>
                <p className="pal-section__hint">{t.suggestionsHint(weeklyLeft)}</p>
                <ul className="pal-slips">
                  {data.suggestions.map((profile) => {
                    const key = `s${profile.id}`;
                    return (
                      <li key={key}>
                        <article className="pal-slip">
                          <PalProfile profile={profile} t={t} place={place} />
                          {profile.requested || profile.closed ? (
                            <p className="pal-slip__meta">{profile.requested ? t.requested : t.requestClosed}</p>
                          ) : isPanel('note', key) ? (
                            <div className="pal-panel">
                              <div className="iris-field">
                                <label htmlFor={`pal-note-${profile.id}`}>{t.noteLabel}</label>
                                <textarea
                                  id={`pal-note-${profile.id}`}
                                  rows={4}
                                  maxLength={data.limits.noteMax}
                                  value={note}
                                  onChange={(e) => setNote(e.target.value)}
                                />
                              </div>
                              <p className="pal-panel__hint">
                                {t.noteHint}{' '}
                                <span className="pal-panel__count">
                                  {noteLength}/{data.limits.noteMax}
                                </span>
                              </p>
                              <div className="pal-actions">
                                <button
                                  type="button"
                                  className="iris-btn"
                                  disabled={busy || noteLength < data.limits.noteMin}
                                  onClick={() => act(key, '/api/penpals/requests', { userId: profile.id, note })}
                                >
                                  {t.send}
                                </button>
                                <button type="button" className="room-link" onClick={closePanel}>
                                  {t.cancel}
                                </button>
                              </div>
                            </div>
                          ) : isPanel('block', key) ? (
                            <BlockPanel
                              t={t}
                              id={key}
                              busy={busy}
                              onSubmit={block(key, profile.id)}
                              onCancel={closePanel}
                            />
                          ) : (
                            <div className="pal-actions">
                              <button type="button" className="iris-btn" onClick={() => openPanel('note', key)}>
                                {t.request}
                              </button>
                              <button type="button" className="room-link" onClick={() => openPanel('block', key)}>
                                {t.block}
                              </button>
                            </div>
                          )}
                          {errorFor(key)}
                        </article>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        )}

        {data && isOpen && data.outgoing.length > 0 && (
          <section className="pal-section" aria-labelledby="pal-outgoing">
            <h2 className="ink-room__subtitle pal-section__minor" id="pal-outgoing">
              {t.outgoingTitle}
            </h2>
            <ul className="pal-waiting">
              {data.outgoing.map((item) => (
                <li key={item.requestId}>
                  <span>
                    {item.profile.displayName}, {item.profile.city}
                  </span>
                  <span className="pal-waiting__meta">{t.daysLeft(item.daysLeft)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {data && isOpen && (
          <section className="pal-section pal-prefs" aria-labelledby="pal-prefs">
            <div className="pal-prefs__head">
              <h2 className="ink-room__subtitle pal-section__minor" id="pal-prefs">
                {t.prefsTitle}
              </h2>
              <p className="pal-section__hint">{t.settingsHintOpen}</p>
            </div>
            <PenpalSettings
              lang={lang}
              data={data}
              onData={setData}
              onUserUpdated={onUserUpdated}
              onNavigate={onNavigate}
              heading={false}
            />
          </section>
        )}

        {data && !isOpen && matches}
      </div>
    </section>
  );
}
