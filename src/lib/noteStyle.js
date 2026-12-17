/** El yazısıyla (Caveat) okunabilecek en uzun not; daha uzunu italik Caslon'a döner. */
export const HAND_NOTE_MAX = 140;

/**
 * Not öğesinin sınıfı: kısa notlar el yazısıyla kalır, uzun notlara
 * `is-long` eklenir (CSS bu durumda italik Caslon kullanır).
 */
export function noteClass(base, text) {
  return text && text.trim().length > HAND_NOTE_MAX ? `${base} is-long` : base;
}
