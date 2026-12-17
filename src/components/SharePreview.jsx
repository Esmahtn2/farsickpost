import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { appCopy } from '../content/appCopy.js';
import { canShareFile, downloadBlob, shareFile } from '../lib/shareImage.js';
import '../styles/share.css';

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Paylaşım önizlemesi: görsel tarayıcıda hazırlanır, üye görür, sonra kendisi
 * indirir ya da (cihaz destekliyorsa) paylaşır. Hiçbir şey sunucuya gitmez.
 * Odak pencerenin içinde kalır; Esc kapatır ve odak açan düğmeye döner.
 * build: () => Promise<Blob>, yalnızca açılışta bir kez çağrılır.
 */
export default function SharePreview({ lang, build, filename, onClose }) {
  const t = appCopy[lang].share;
  const titleId = useId();
  const noteId = useId();
  const dialogRef = useRef(null);
  const buildRef = useRef(build);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [state, setState] = useState({ status: 'loading', url: '', blob: null, canShare: false });
  const [shareError, setShareError] = useState('');

  useEffect(() => {
    let active = true;
    let url = '';
    // Çizim bir sonraki karede başlar; açılış animasyonu takılmasın.
    const timer = setTimeout(() => {
      buildRef
        .current()
        .then((blob) => {
          if (!active) return;
          url = URL.createObjectURL(blob);
          setState({ status: 'ready', url, blob, canShare: canShareFile(shareFile(blob, filename)) });
        })
        .catch(() => {
          if (active) setState({ status: 'error', url: '', blob: null, canShare: false });
        });
    }, 30);
    return () => {
      active = false;
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [filename]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement;
    dialog?.querySelector('.share-dialog__close')?.focus();

    // Yakalama evresinde dinlenir: altta açık bir pencere (ör. pul kutlaması) Esc'i almasın.
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialog) return;
      const items = [...dialog.querySelectorAll(FOCUSABLE)];
      if (items.length === 0) return;
      const head = items[0];
      const tail = items[items.length - 1];
      if (!dialog.contains(document.activeElement)) {
        event.preventDefault();
        head.focus();
      } else if (event.shiftKey && document.activeElement === head) {
        event.preventDefault();
        tail.focus();
      } else if (!event.shiftKey && document.activeElement === tail) {
        event.preventDefault();
        head.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = prevOverflow;
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) {
        requestAnimationFrame(() => opener.focus());
      }
    };
  }, []);

  const onDownload = () => {
    if (state.blob) downloadBlob(state.blob, filename);
  };

  const onShare = async () => {
    if (!state.blob) return;
    setShareError('');
    try {
      await navigator.share({ files: [shareFile(state.blob, filename)], title: t.brand });
    } catch (err) {
      if (err?.name !== 'AbortError') setShareError(t.failed);
    }
  };

  const host = document.querySelector('.iris-app') || document.body;

  return createPortal(
    <div
      className="share-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="share-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={noteId}
      >
        <div className="share-dialog__preview" aria-busy={state.status === 'loading'}>
          {state.status === 'ready' ? (
            <img src={state.url} alt={t.previewAlt} width="1080" height="1920" />
          ) : (
            <p className="share-dialog__wait" role="status">
              {state.status === 'error' ? t.failed : t.preparing}
            </p>
          )}
        </div>

        <div className="share-dialog__side">
          <h2 className="share-dialog__title" id={titleId}>
            {t.dialogTitle}
          </h2>
          <p className="share-dialog__note" id={noteId}>
            {t.privacy}
          </p>
          <div className="share-dialog__actions">
            <button type="button" className="iris-btn" onClick={onDownload} disabled={state.status !== 'ready'}>
              {t.download}
            </button>
            {state.canShare && (
              <button type="button" className="iris-btn iris-btn--secondary share-dialog__share" onClick={onShare}>
                {t.share}
              </button>
            )}
          </div>
          {shareError && (
            <p className="share-dialog__error" role="alert">
              {shareError}
            </p>
          )}
          <button type="button" className="share-dialog__close" onClick={onClose}>
            {t.close}
          </button>
        </div>
      </div>
    </div>,
    host,
  );
}
