import { useEffect, useState } from 'react';
import { appCopy } from '../content/appCopy.js';
import { apiRequest } from '../lib/api.js';
import '../styles/penpals.css';

/**
 * Mektup arkadaşlığı tercihleri: bölümü açar, kapatır, dil / uzunluk / tempo seçtirir.
 * Yalnızca Mektup arkadaşı sayfasında kullanılır (profilde yalnızca durum satırı var).
 * Başka bir formun yanında durabildiği için <form> kullanmaz.
 *   data       → GET /api/penpals yanıtı (verilmezse kendisi yükler)
 *   onData     → her kayıttan sonra güncel yanıt
 *   heading    → false ise başlık ve açıklama sayfanın kendisinde durur
 *   onNavigate → verilirse "önce adresini kaydet" notunun yanında bağlantı çıkar
 */
export default function PenpalSettings({ lang, data: given, onData, onUserUpdated, onNavigate, heading = true }) {
  const t = appCopy[lang].penpals;
  const [data, setData] = useState(given || null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    if (given) {
      setData(given);
      return undefined;
    }
    let active = true;
    apiRequest('/api/penpals').then((res) => {
      if (active && res.ok) setData(res.data);
    });
    return () => {
      active = false;
    };
  }, [given]);

  const isOpen = Boolean(data?.settings.open);

  // Sunucudaki tercihler değişince taslağı baştan kur.
  useEffect(() => {
    if (!data) return;
    const s = data.settings;
    setDraft({
      languages: s.languages.length ? s.languages : [{ code: lang === 'tr' ? 'TR' : 'EN', level: 'fluent' }],
      length: s.length,
      pace: s.pace,
      adult: false,
      listed: false,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (!data || !draft) return null;

  const { options, settings, profileReady } = data;
  const touch = (patch) => {
    setDraft((curr) => ({ ...curr, ...patch }));
    setFeedback({ type: '', text: '' });
  };
  const setLanguage = (index, patch) =>
    touch({ languages: draft.languages.map((row, i) => (i === index ? { ...row, ...patch } : row)) });
  const unusedLanguage = () =>
    options.languages.find((code) => !draft.languages.some((row) => row.code === code));

  const submit = async (open) => {
    if (busy) return;
    setBusy(true);
    setFeedback({ type: '', text: '' });
    const res = await apiRequest('/api/penpals/settings', {
      method: 'PUT',
      body: {
        open,
        languages: draft.languages,
        length: draft.length,
        pace: draft.pace,
        adult: draft.adult,
        listed: draft.listed,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'error', text: t.errors[res.data?.error] || t.errors.generic });
      return;
    }
    setData(res.data);
    onData?.(res.data);
    onUserUpdated?.(res.data.user);
    setFeedback({ type: 'ok', text: !open ? t.closed : isOpen ? t.saved : t.opened });
  };

  return (
    <div className="room-sheet pal-settings">
      {heading && (
        <>
          <h2 className="room-sheet__title">{t.settingsTitle}</h2>
          <p className="room-sheet__hint">{isOpen ? t.settingsHintOpen : t.settingsHintClosed}</p>
        </>
      )}

      {!profileReady ? (
        <div className="pal-settings__blocked">
          <p>{t.needProfile}</p>
          {onNavigate && (
            <a
              href="/settings"
              className="room-link"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/settings');
              }}
            >
              {t.needProfileLink}
            </a>
          )}
        </div>
      ) : (
        <div className="room-fields">
          <fieldset className="pal-langs">
            <legend>{t.languagesLabel}</legend>
            {draft.languages.map((row, index) => (
              <div className="pal-langs__row" key={row.code}>
                <div className="iris-field">
                  <label htmlFor={`pal-lang-${index}`}>{t.languageName}</label>
                  <select
                    id={`pal-lang-${index}`}
                    value={row.code}
                    onChange={(e) => setLanguage(index, { code: e.target.value })}
                  >
                    {options.languages
                      .filter((code) => code === row.code || !draft.languages.some((other) => other.code === code))
                      .map((code) => (
                        <option key={code} value={code}>
                          {t.languages[code]}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="iris-field">
                  <label htmlFor={`pal-level-${index}`}>{t.levelName}</label>
                  <select
                    id={`pal-level-${index}`}
                    value={row.level}
                    onChange={(e) => setLanguage(index, { level: e.target.value })}
                  >
                    {options.levels.map((level) => (
                      <option key={level} value={level}>
                        {t.levels[level]}
                      </option>
                    ))}
                  </select>
                </div>
                {draft.languages.length > 1 && (
                  <button
                    type="button"
                    className="room-link"
                    onClick={() => touch({ languages: draft.languages.filter((_, i) => i !== index) })}
                  >
                    {t.removeLanguage}
                  </button>
                )}
              </div>
            ))}
            {draft.languages.length < options.maxLanguages && unusedLanguage() && (
              <button
                type="button"
                className="room-link"
                onClick={() => touch({ languages: [...draft.languages, { code: unusedLanguage(), level: 'ok' }] })}
              >
                {t.addLanguage}
              </button>
            )}
          </fieldset>

          <div className="room-fields room-fields--2">
            <div className="iris-field">
              <label htmlFor="pal-length">{t.lengthLabel}</label>
              <select id="pal-length" value={draft.length} onChange={(e) => touch({ length: e.target.value })}>
                {options.lengths.map((key) => (
                  <option key={key} value={key}>
                    {t.lengths[key]}
                  </option>
                ))}
              </select>
            </div>
            <div className="iris-field">
              <label htmlFor="pal-pace">{t.paceLabel}</label>
              <select id="pal-pace" value={draft.pace} onChange={(e) => touch({ pace: e.target.value })}>
                {options.paces.map((key) => (
                  <option key={key} value={key}>
                    {t.paces[key]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!settings.consented && (
            <div className="pal-consents">
              <label className="pal-check">
                <input type="checkbox" checked={draft.adult} onChange={(e) => touch({ adult: e.target.checked })} />
                <span>{t.adult}</span>
              </label>
              <label className="pal-check">
                <input type="checkbox" checked={draft.listed} onChange={(e) => touch({ listed: e.target.checked })} />
                <span>{t.listed}</span>
              </label>
            </div>
          )}

          <div className="pal-settings__actions">
            <button type="button" className="iris-btn" disabled={busy} onClick={() => submit(true)}>
              {isOpen ? t.save : t.open}
            </button>
            {isOpen && (
              <button type="button" className="room-link" disabled={busy} onClick={() => submit(false)}>
                {t.close}
              </button>
            )}
          </div>
          {isOpen && <p className="pal-settings__foot">{t.closeHint}</p>}
        </div>
      )}

      <p className={feedback.type === 'error' ? 'pal-feedback is-error' : 'pal-feedback'} role="status">
        {feedback.text}
      </p>
    </div>
  );
}
