// Kartpostal formunun metinleri (TR / EN).
export const postcard = {
  tr: {
    lines: ['Üstünde tek bir not, el yazısıyla:'],
    sign: 'Sent by Iris.',
    email: 'E-posta',
    city: 'Şehir',
    consentBefore: '',
    consentLink: 'Aydınlatma metnini',
    consentAfter: ' okudum, bekleme listesi için iletişime geçilmesine izin veriyorum.',
    submit: 'Listeye katıl',
    sending: 'Gönderiliyor…',
    done: 'Sıradaki haberci sensin.',
    doneStatus: 'Kartın damgalandı. Listeye katıldın.',
    formLabel: 'Bekleme listesi',
    stampLabel: 'Pul',
    errors: {
      email: 'Geçerli bir e-posta yaz.',
      city: 'Şehrini yaz.',
      consent: 'Devam etmek için onay kutusunu işaretle.',
      send: 'Gönderilemedi. Biraz sonra yeniden dene.',
      setup: 'Form henüz hazır değil. Biraz sonra yeniden dene.',
    },
  },
  en: {
    lines: ['Turn it over. One line, in a careful hand,', 'from someone, somewhere, in a far-off land:'],
    sign: 'Sent by Iris.',
    email: 'Email',
    city: 'City',
    consentBefore: 'I have read the ',
    consentLink: 'privacy notice',
    consentAfter: ' and agree to be contacted about the waitlist.',
    submit: 'Join the list',
    sending: 'Sending…',
    done: 'You are the next messenger.',
    doneStatus: 'Your card is postmarked. You are on the list.',
    formLabel: 'Waitlist',
    stampLabel: 'Stamp',
    errors: {
      email: 'Enter a valid email.',
      city: 'Enter your city.',
      consent: 'Tick the box to continue.',
      send: 'Could not send. Try again in a moment.',
      setup: 'The form is not ready yet. Try again in a moment.',
    },
  },
};

// Aydınlatma metninin adresi.
export const PRIVACY_URL = '/aydinlatma.html';
