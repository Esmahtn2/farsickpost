/**
 * Yüklenen fotoğraflardan konum ve kamera bilgisini (EXIF, XMP, IPTC, metin parçaları) ayıklar.
 * Görüntü verisine dokunmaz; yeniden sıkıştırma yoktur, kalite aynı kalır.
 * Dosya bozuk ya da beklenmedik biçimdeyse null döner: çağıran yüklemeyi reddetmelidir.
 *
 *   stripImageMetadata('image/jpeg' | 'image/png' | 'image/webp', buffer) -> Buffer | null
 */

/** JPEG: APP1 (EXIF/XMP), APP3-APP13, APP15 ve yorum (COM) bölümlerini atar. APP0, ICC (APP2) ve Adobe (APP14) kalır. */
function stripJpeg(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  const parts = [buf.subarray(0, 2)];
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    if (marker === undefined) return null;
    if (marker === 0xff) {
      i += 1; // dolgu baytı
      continue;
    }
    // Yalnız başına duran işaretler (uzunluk alanı yok)
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(buf.subarray(i, i + 2));
      i += 2;
      continue;
    }
    // Taranan veri başlıyor ya da dosya bitti: kalanı olduğu gibi al
    if (marker === 0xda || marker === 0xd9) {
      parts.push(buf.subarray(i));
      return Buffer.concat(parts);
    }
    if (i + 4 > buf.length) return null;
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) return null;
    // Atılanlar: APP1 (E1), APP3-APP13 (E3-ED), APP15 (EF), yorum (FE)
    const drop = marker === 0xe1 || (marker >= 0xe3 && marker <= 0xed) || marker === 0xef || marker === 0xfe;
    const keep = !drop;
    if (keep) parts.push(buf.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return null; // SOS görülmeden bitti: bozuk
}

const PNG_DROP = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME']);

/** PNG: EXIF ve metin parçalarını atar; IEND'den sonraki fazlalığı keser. */
function stripPng(buf) {
  if (buf.length < 12 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  const parts = [buf.subarray(0, 8)];
  let p = 8;
  while (p + 12 <= buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    const end = p + 12 + len;
    if (end > buf.length) return null;
    if (!PNG_DROP.has(type)) parts.push(buf.subarray(p, end));
    p = end;
    if (type === 'IEND') return Buffer.concat(parts);
  }
  return null; // IEND yok: bozuk
}

/** WebP: EXIF ve XMP parçalarını atar, VP8X bayraklarını temizler, RIFF boyutunu düzeltir. */
function stripWebp(buf) {
  if (buf.length < 20 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const declared = buf.readUInt32LE(4) + 8;
  const total = Math.min(declared, buf.length);
  const parts = [];
  let p = 12;
  while (p + 8 <= total) {
    const fourcc = buf.toString('ascii', p, p + 4);
    const size = buf.readUInt32LE(p + 4);
    const padded = size + (size % 2);
    const end = p + 8 + padded;
    if (end > total) return null;
    if (fourcc !== 'EXIF' && fourcc !== 'XMP ') {
      const chunk = Buffer.from(buf.subarray(p, end));
      if (fourcc === 'VP8X' && size >= 1) chunk[8] &= ~(0x08 | 0x04); // EXIF ve XMP bayrakları
      parts.push(chunk);
    }
    p = end;
  }
  if (parts.length === 0) return null;
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(12);
  head.write('RIFF', 0, 'ascii');
  head.writeUInt32LE(body.length + 4, 4);
  head.write('WEBP', 8, 'ascii');
  return Buffer.concat([head, body]);
}

export function stripImageMetadata(mime, buffer) {
  try {
    if (mime === 'image/jpeg') return stripJpeg(buffer);
    if (mime === 'image/png') return stripPng(buffer);
    if (mime === 'image/webp') return stripWebp(buffer);
  } catch {
    return null;
  }
  return null;
}
