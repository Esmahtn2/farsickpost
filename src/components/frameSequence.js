/**
 * Kaydırmaya bağlı film: bir videodan alınmış kare dizisini <canvas>'a çizer.
 * İleri kaydırınca ileri, geri kaydırınca geri oynar. Karelerin hepsi
 * yüklenene kadar hazır sayılmaz; o zamana kadar sahne tablolarla çalışır.
 *
 *   base  : karelerin klasörü (000.webp, 001.webp, ...)
 *   count : kare sayısı
 *   draw(t): t = 0-1 arası konum
 */
export function createFrameSequence({ base, count, canvas, onReady }) {
  const images = new Array(count);
  const context = canvas.getContext('2d');
  let loaded = 0;
  let started = false;
  let ready = false;
  let dead = false;
  let current = -1;

  const draw = (t) => {
    if (!ready || dead) return;
    const index = Math.max(0, Math.min(count - 1, Math.round(t * (count - 1))));
    if (index === current) return;
    current = index;
    context.drawImage(images[index], 0, 0, canvas.width, canvas.height);
  };

  const load = () => {
    if (started || dead) return;
    started = true;
    for (let i = 0; i < count; i++) {
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => {
        loaded += 1;
        if (loaded !== count || dead) return;
        canvas.width = images[0].naturalWidth;
        canvas.height = images[0].naturalHeight;
        ready = true;
        onReady?.();
      };
      // Tek bir kare bile gelmezse film hiç açılmaz; sahne tablolarla kalır.
      image.onerror = () => {
        dead = true;
      };
      image.src = `${base}/${String(i).padStart(3, '0')}.webp`;
      images[i] = image;
    }
  };

  const destroy = () => {
    dead = true;
    images.forEach((image) => {
      if (image) image.onload = image.onerror = null;
    });
  };

  return { load, draw, destroy, isReady: () => ready };
}
