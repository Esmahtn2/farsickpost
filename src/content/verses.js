// Her dil için sahne sırasıyla dize öbekleri; her öbek satır dizisidir.
// Sıra sahnedeki sırayla aynı: [0] Sky, [1] Descent, [2] Earth, [3] Road, [4] Today (sahnesi yok), [5] Invitation.
// On iki dizelik şiir: ilk dört sahne birer beyit, davet sahnesi son dört dize.
export const verses = {
  tr: [
    ['Tanrıların bir sözü olduğunda,', 'İris taşırdı onu, göğün ucunda.'],
    ['Gökten denize indi, denizden yere;', 'yağmur dinince bir renk serilirdi göklere.'],
    ['İnsanın yoktu göklerde habercisi,', 'kâğıda döküldü sözün en incesi.'],
    ['Dağları aştı zarflar, denizleri geçti;', 'uzaktaki eller birbirine değdi.'],
    null, // [4] Today sahnesi yok; dizeleri davet sahnesinin başında
    [
      'Şimdi her söz bir anda varıyor.',
      'Beklemek nedir, kimse hatırlamıyor.',
      'Gel, yavaş yolu yeniden açalım;',
      'bir gün senin kutuna da bir kart bırakalım.',
    ],
  ],
  en: [
    ['When the gods had a word for the world below,', 'Iris carried it down the rainbow.'],
    ['From sky to sea, from sea to land:', 'the rain would pass, and a rainbow spanned.'],
    ['We had no messenger in the sky,', 'so words went down on paper, by and by.'],
    ['A stamp, a postmark, a box on the street,', 'and far-off hands, at last, could meet.'],
    null, // [4] Today sahnesi yok; dizeleri davet sahnesinin başında
    [
      'Now every word arrives the moment it’s sent,',
      'and we’ve forgotten what waiting meant.',
      'So come, let’s open the slow road again:',
      'a few warm lines, an honest pen.',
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
    heroLine: 'Hiç tanımadığın birinden bir kart.',
    heroSub: 'Iris kartını bir yabancıya taşır, sana da birininkini getirir.',
    heroCta: 'Bekleme listesine katıl',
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
    heroLine: 'A card from someone you’ve never met.',
    heroSub: 'Iris carries your card to a stranger and brings you one in return.',
    heroCta: 'Join the waitlist',
  },
};
