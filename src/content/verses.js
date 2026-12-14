// Her dil için dörtlük dizisi; her dörtlük satır dizisidir.
// Sıra sahnedeki sırayla aynı: [0] Sky, [1] Descent, [2] Earth, [3] Road, [4] Today (boş), [5] Invitation.
export const verses = {
  tr: [
    [
      'Tanrıların bir sözü olduğunda,',
      'bir kadın taşırdı onu avucunda.',
      'Adı İris’ti, kanatları altın;',
      'yedi renkti yolu, göğün ucunda.',
    ],
    [
      'Gökten denize indi, denizden yere,',
      'bir haber bıraktı gittiği her yere.',
      'Geldiğini gören olmadı bir kere;',
      'yağmur dinince bir iz düşerdi göklere.',
    ],
    [
      'İnsanın yoktu göklerde habercisi,',
      'içinde kalırdı sözün en incesi.',
      'Bir gün kâğıda döktü, mumla mühürledi;',
      'yola emanet etti, yoldu tek çaresi.',
    ],
    [
      'Atlar taşıdı onu, kuşlar, gemiler;',
      'dağları aştı zarflar, denizleri geçtiler.',
      'Bir pul, bir damga, köşe başında bir kutu;',
      'uzaktaki eller birbirine değdiler.',
    ],
    null, // [4] Today: henüz yazılmadı
    [
      'Gel, yavaş yolu yeniden açalım,',
      'bir karta iki satır sıcaklık yazalım.',
      'O gitsin hiç tanımadığın birine;',
      'bir gün senin kutuna da bir kart bırakalım.',
    ],
  ],
  en: [
    [
      'When the gods had a word for the world below,',
      'one woman carried it, long ago.',
      'Her name was Iris, her wings were gold,',
      'and the road she walked was the rainbow.',
    ],
    [
      'From sky to sea, from sea to shore,',
      'she left her news at every door.',
      'No one saw her come or go;',
      'just colour in the rain, and nothing more.',
    ],
    [
      'But we had no wings, no one to send,',
      'and the things we meant stayed unsaid, unpenned.',
      'So we found some paper, a seal of wax,',
      'and trusted the road from end to end.',
    ],
    [
      'Horses bore them, ships and birds,',
      'over mountains, oceans: only words.',
      'A stamp, a postmark, a box on the street,',
      'and far-off hands, at last, could meet.',
    ],
    null, // [4] Today: henüz yazılmadı
    [
      'So come, let’s open the slow road again.',
      'Write a few warm lines with an honest pen.',
      'Send them to someone you’ve never known,',
      'and wait for a card that is yours alone.',
    ],
  ],
};

export const ui = {
  tr: {
    join: 'Katıl',
    lang: 'Dil',
    flowLabel: 'Sayfa akışı',
    flowSteps: {
      sky: 'Gök',
      descent: 'İniş',
      earth: 'Toprak',
      road: 'Yol',
      invitation: 'Davet',
      postcard: 'Kartpostal',
    },
    joinTitle: 'Listeye katıl',
    joinNote: 'Bu bölüm yakında.',
    heroLine: 'Hiç tanımadığın birinden bir kart.',
    scrollCue: 'Kaydır',
    figRoad: 'Fig. IV — Elden ele',
    figInvitation: 'Fig. VI — Yavaş yol',
  },
  en: {
    join: 'Join',
    lang: 'Language',
    flowLabel: 'Page journey',
    flowSteps: {
      sky: 'Sky',
      descent: 'Descent',
      earth: 'Earth',
      road: 'Road',
      invitation: 'Invitation',
      postcard: 'Postcard',
    },
    joinTitle: 'Join the list',
    joinNote: 'This section is coming soon.',
    heroLine: 'A card from someone you’ve never met.',
    scrollCue: 'Scroll',
    figRoad: 'Fig. IV — From hand to hand',
    figInvitation: 'Fig. VI — The slow road',
  },
};
