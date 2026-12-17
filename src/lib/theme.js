import { useCallback, useEffect, useState } from 'react';

const KEY = 'sentbyiris.theme';

/** Kuzey yarımküre: Aralık-Şubat kış, Mart-Mayıs ilkbahar, Haziran-Ağustos yaz, Eylül-Kasım sonbahar. */
export function getSeason(date = new Date()) {
  const month = date.getMonth();
  if (month === 11 || month <= 1) return 'winter';
  if (month <= 4) return 'spring';
  if (month <= 7) return 'summer';
  return 'autumn';
}

function readStored() {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === 'day' || value === 'night' ? value : null;
  } catch {
    return null;
  }
}

/**
 * Tema: üye bir seçim yaptıysa o, yapmadıysa cihazın açık/koyu ayarı.
 * toggle() seçimi kaydeder; sayfa açıldığında hatırlanır.
 */
export function useTheme() {
  const [stored, setStored] = useState(readStored);
  const [prefersDark, setPrefersDark] = useState(
    () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches,
  );

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event) => setPrefersDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const theme = stored || (prefersDark ? 'night' : 'day');

  const toggle = useCallback(() => {
    const next = theme === 'night' ? 'day' : 'night';
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      /* depolama kapalı olabilir */
    }
    setStored(next);
  }, [theme]);

  return { theme, toggle };
}
