import { useState } from 'react';
import { appCopy } from '../content/appCopy.js';
import SharePreview from './SharePreview.jsx';

/**
 * "Görseli paylaş" düğmesi: dokunulunca önizleme penceresi açılır.
 * build: () => Promise<Blob>; görsel yalnızca pencere açılınca çizilir.
 */
export default function ShareCardButton({ lang, build, filename, label, className = 'room-link' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {label || appCopy[lang].share.open}
      </button>
      {open && <SharePreview lang={lang} build={build} filename={filename} onClose={() => setOpen(false)} />}
    </>
  );
}
