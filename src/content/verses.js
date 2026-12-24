// Her dil için sahne sırasıyla dize öbekleri; her öbek satır dizisidir.
// Sıra sahnedeki sırayla aynı: [0] Sky, [1] Descent, [2] Earth, [3] Road, [4] Today (sahnesi yok), [5] Invitation.
// On dört dizelik şiir, mermer filmin sahnelerine göre: Iris, yolcu, yazıcı, ulak, uzanan heykeller [4],
// sonra [5] karanlık (ilk iki dize) ve davet (son iki dize).
export const verses = {
  tr: [
    ['Önce gök konuştu; söz ağırdı, taş kesildi.', 'İris bir ip saldı, tanrıların sesi indi.'],
    ['Göğün yükünü bir yolcu devraldı;', 'sırtında söz, önünde uzun gece kaldı.'],
    ['Sonra insan, mum eriyene dek yazdı;', 'sözünü katlayıp kan rengi mührü bastı.'],
    ['Kızıl göğün altında at sürdü ulak;', 'bir selam uğruna kısaldı uzak.'],
    ['Çağlar boyu bir habere uzandı eller;', 'beklerken taşa döndü bütün nesiller.'],
    [
      'Şimdi söz yollanır, varır bir anda;',
      'beklemenin tadı kaldı karanlıkta.',
      'Gel, o eski yolu yeniden açalım;',
      'bir gün senin kutuna da bir zarf bırakalım.',
    ],
  ],
  en: [
    ['First the sky spoke; the word was heavy, and turned to stone.', 'Iris let down a rope, and the voice of the gods came down.'],
    ['A traveller shouldered what the heavens sent;', 'the word upon his back, into the long night he went.'],
    ['Then we wrote until the candle died,', 'folded our words, and sealed them blood-red inside.'],
    ['Beneath a crimson sky the courier rode;', 'for a single greeting, the distance closed.'],
    ['For ages, hands reached out for word to come;', 'waiting, whole generations turned to stone.'],
    [
      'Now words are sent and arrive in a spark;',
      'the taste of waiting is left in the dark.',
      'So come, let us open the old road again,',
      'and one day leave an envelope in your name.',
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
      iris: 'Haberci',
      traveller: 'Yolcu',
      seal: 'Mühür',
      courier: 'Ulak',
      descent: 'İniş',
      earth: 'Toprak',
      road: 'Yol',
      invitation: 'Davet',
      postcard: 'Kartpostal',
    },
    heroLine: 'Hiç tanımadığın birinden bir kart.',
    heroSub: 'Iris kartını bir yabancıya taşır, sana da birininkini getirir.',
    heroCta: 'Bekleme listesine katıl',
    how: ['Bir kartı elinle yaz, Iris’in verdiği adrese postala.', 'Kart ulaşınca karşıdaki kişi onu kaydeder.', 'Sonra başka birinin kartı senin posta kutun için yola çıkar.'],
    howTitle: 'Bir karta bir kart.',
    letters: {
      title: 'Ya da bir mektup arkadaşı bul.',
      lines: ['Iris her hafta senin dilinde yazan birkaç kişi önerir.', 'Tek bir kısa not gönderirsin. Kabul ederse adresleriniz birbirinize açılır.', 'Gerisi yalnızca kâğıt. Sohbet yok, akış yok, yetişmen gereken bir şey yok.'],
    },
  },
  en: {
    join: 'Join',
    lang: 'Language',
    flowLabel: 'Page journey',
    flowSteps: {
      sky: 'Sky',
      iris: 'Messenger',
      traveller: 'Traveller',
      seal: 'Seal',
      courier: 'Courier',
      descent: 'Descent',
      earth: 'Earth',
      road: 'Road',
      invitation: 'Invitation',
      postcard: 'Postcard',
    },
    heroLine: 'A card from someone you’ve never met.',
    heroSub: 'Iris carries your card to a stranger and brings you one in return.',
    heroCta: 'Join the waitlist',
    how: ['Write a postcard by hand and post it to the address Iris gives you.', 'When it arrives, the stranger on the other side registers it.', 'Then a card from someone else sets out for your letterbox.'],
    howTitle: 'A card for a card.',
    letters: {
      title: 'Or find a pen pal.',
      lines: ['Each week Iris suggests a few people who write in your language.', 'You send one short note. If they say yes, you see each other’s address.', 'From there it is only paper. No chat, no feed, nothing to keep up with.'],
    },
  },
};
