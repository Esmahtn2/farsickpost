import { useEffect, useState } from 'react';

// Bölüm cetveli: adlar iki dilde de İngilizce kalır.
const SECTIONS = [
  { numeral: 'I', name: 'Sky' },
  { numeral: 'II', name: 'Descent' },
  { numeral: 'III', name: 'Earth' },
  { numeral: 'IV', name: 'Road' },
  { numeral: 'VI', name: 'Invitation' }, // V (Today) henüz yok
];

// İniş sahnesinin bu ilerlemesinden sonra "Sky" biter, "Descent" başlar.
const DESCENT_FROM = 0.3;

/** Kaydırma konumundan o anki bölüm: 0-3; sahneler bittiyse -1. */
function currentSection() {
  const scenes = document.querySelector('.scenes');
  const descent = document.querySelector('.descent');
  const earth = document.querySelector('.earth');
  const hands = document.querySelector('.hands');
  const invitation = document.querySelector('.invitation');
  if (!scenes || !descent) return 0;

  const viewport = window.innerHeight;
  // Sahneler yukarı kaymaya başladıysa (sonraki bölüm geliyor) cetvel gizlenir.
  if (scenes.getBoundingClientRect().bottom < viewport - 8) return -1;

  if (invitation && invitation.getBoundingClientRect().top <= 1) return 4;
  if (hands && hands.getBoundingClientRect().top <= 1) return 3;
  if (earth && earth.getBoundingClientRect().top <= 1) return 2;

  const rect = descent.getBoundingClientRect();
  const progress = -rect.top / Math.max(1, rect.height - viewport);
  return progress >= DESCENT_FROM ? 1 : 0;
}

/**
 * Sol üstte duran küçük bölüm cetveli: "I Sky · II Descent · III Earth · IV Road".
 * O anki bölüm belirgin, diğerleri soluk; mobilde yalnızca o anki görünür.
 * Tıklanmaz, yalnızca yer gösterir.
 */
export default function SectionRuler() {
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setCurrent(currentSection());
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);

  return (
    <ol className={current < 0 ? 'ruler is-hidden' : 'ruler'} lang="en">
      {SECTIONS.map((section, i) => (
        <li
          key={section.numeral}
          className={i === current ? 'ruler__item is-current' : 'ruler__item'}
          aria-current={i === current ? 'step' : undefined}
        >
          <span className="ruler__numeral">{section.numeral}</span> {section.name}
        </li>
      ))}
    </ol>
  );
}
