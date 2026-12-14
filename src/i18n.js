export const CONTACT_EMAIL = 'merhaba@farsickpost.com'; // YER TUTUCU: gerçek adresle değiştir
export const INSTAGRAM_URL = 'https://www.instagram.com/farsickpost';
export const PRIVACY_URL = '/aydinlatma.html';

export const translations = {
  tr: {
    metaTitle: 'sentbyiris — Hiç gitmediğin yerlerden gelen posta',
    langLabel: 'Dil',
    hero: {
      eyebrow: 'Uçak ile',
      tagline: 'Hiç gitmediğin yerlerden gelen posta.',
      lead:
        'Gerçek kartpostal ve mektup gönderen insanların topluluğu. Bir adres al, bir kart yolla. Kartın ulaşınca sıra sende: başka bir üyeden sana da bir kart gelir.',
      note: 'Türkiye’de başlıyoruz. Sonra dünya.',
    },
    form: {
      title: 'Bekleme listesi',
      email: 'E-posta',
      emailPlaceholder: 'sen@ornek.com',
      city: 'Şehir',
      cityPlaceholder: 'Şehrini seç',
      abroad: 'Türkiye dışındayım',
      consentBefore: 'E-posta adresimin ve şehrimin bekleme listesi için işlenmesine açık rıza veriyorum. ',
      consentLink: 'Aydınlatma metni',
      consentAfter: '’ni okudum.',
      submit: 'Listeye katıl',
      sending: 'Gönderiliyor…',
      fine: 'Yalnızca e-posta ve şehir. Ev adresi istemiyoruz.',
      successTitle: 'Listedesin.',
      successBody: 'Başladığımızda ilk sana yazacağız. O zamana kadar posta kutuna göz kulak ol.',
      stampWord: 'KAYDEDİLDİ',
      errors: {
        email: 'Geçerli bir e-posta adresi yaz.',
        city: 'Şehrini seç.',
        consent: 'Devam etmek için onay kutusunu işaretle.',
        not_configured: 'Form henüz hazır değil. Biraz sonra tekrar dene ya da bize e-posta yaz.',
        rate_limited: 'Çok fazla deneme oldu. Bir dakika sonra tekrar dene.',
        generic: 'Bir şey ters gitti. Tekrar dener misin?',
      },
    },
    how: {
      kicker: 'Nasıl çalışır',
      title: 'Üç adım. Bir pul.',
      steps: [
        {
          title: 'Adres al',
          body: 'Sana bir üyenin adını ve adresini veririz. Kim olduğunu, neyi sevdiğini kısaca görürsün.',
        },
        {
          title: 'Kart gönder',
          body: 'Bir kartpostal seç, birkaç satır yaz, pulunu yapıştır. Posta kutusuna at.',
        },
        {
          title: 'Kart al',
          body: 'Kartın ulaşınca sıra sana gelir. Başka bir şehirden, başka bir üyeden sana bir kart yola çıkar.',
        },
      ],
    },
    why: {
      kicker: 'Neden',
      title: 'Bildirim değil, posta.',
      definitionWord: 'farsick',
      definitionType: 'sıfat',
      definition: 'Homesick’in tersi. Hiç gitmediğin yerlere duyulan özlem.',
      blocks: [
        {
          title: 'Ekran yerine posta kutusu',
          body: 'Bir kart günlerce yol alır. Beklersin. Sonra bir sabah kutuda el yazısıyla adın durur. Kaydırıp geçemezsin; elinde tutarsın, duvara asarsın.',
        },
        {
          title: '81 ilden kart topla',
          body: 'Her kart bir şehirden gelir. Artvin’den bir çay bahçesi, Mardin’den bir taş sokak. Haritayı kart kart doldur.',
        },
      ],
      platesCaption: 'Örnek koleksiyon: {n} / 81 il',
    },
    faq: {
      kicker: 'SSS',
      title: 'Merak edilenler',
      items: [
        {
          q: 'Ücretli mi?',
          a: 'Katılmak ücretsiz. Sen yalnızca gönderdiğin kartın ve pulun parasını ödersin.',
        },
        {
          q: 'Adresim kime görünür?',
          a: 'Yalnızca sana kart gönderecek tek bir üyeye. Adresin herkese açık bir yerde listelenmez. Şu an zaten adres istemiyoruz; bekleme listesi için e-posta ve şehir yeterli.',
        },
        {
          q: 'Ne zaman başlıyor?',
          a: 'Liste yeterince dolunca. Kesin tarihi önce bekleme listesindekilere e-postayla duyuracağız.',
        },
      ],
    },
    footer: {
      instagram: 'Instagram',
      contact: 'İletişim',
      privacy: 'Aydınlatma metni',
      closing: 'Sevgiyle ve pulla gönderildi.',
    },
  },

  en: {
    metaTitle: 'sentbyiris — Mail from places you’ve never been',
    langLabel: 'Language',
    hero: {
      eyebrow: 'By air mail',
      tagline: 'Mail from places you’ve never been.',
      lead:
        'A community of people who send real postcards and letters. Get an address, send a card. Once it arrives, it’s your turn: another member sends one to you.',
      note: 'Starting in Türkiye. Then the world.',
    },
    form: {
      title: 'Waitlist',
      email: 'Email',
      emailPlaceholder: 'you@example.com',
      city: 'City',
      cityPlaceholder: 'Choose your city',
      abroad: 'I’m outside Türkiye',
      consentBefore: 'I give my explicit consent for my email address and city to be processed for the waitlist. I have read the ',
      consentLink: 'privacy notice',
      consentAfter: '.',
      submit: 'Join the list',
      sending: 'Sending…',
      fine: 'Email and city only. We don’t ask for your home address.',
      successTitle: 'You’re on the list.',
      successBody: 'You’ll be the first to hear when we start. Until then, keep an eye on your mailbox.',
      stampWord: 'RECEIVED',
      errors: {
        email: 'Enter a valid email address.',
        city: 'Choose your city.',
        consent: 'Tick the consent box to continue.',
        not_configured: 'The form isn’t ready yet. Try again later or send us an email.',
        rate_limited: 'Too many attempts. Try again in a minute.',
        generic: 'Something went wrong. Could you try again?',
      },
    },
    how: {
      kicker: 'How it works',
      title: 'Three steps. One stamp.',
      steps: [
        {
          title: 'Get an address',
          body: 'We give you a member’s name and address, with a short note on who they are and what they like.',
        },
        {
          title: 'Send a card',
          body: 'Pick a postcard, write a few lines, stick on a stamp. Drop it in the mailbox.',
        },
        {
          title: 'Receive a card',
          body: 'Once your card arrives, it’s your turn. A card sets off to you from another city, from another member.',
        },
      ],
    },
    why: {
      kicker: 'Why',
      title: 'Mail, not notifications.',
      definitionWord: 'farsick',
      definitionType: 'adjective',
      definition: 'The opposite of homesick. A longing for places you’ve never been.',
      blocks: [
        {
          title: 'A mailbox instead of a screen',
          body: 'A card travels for days. You wait. Then one morning your name is there in someone’s handwriting. You can’t scroll past it; you hold it, you pin it to the wall.',
        },
        {
          title: 'Collect cards from all 81 provinces',
          body: 'Every card comes from a city. A tea garden from Artvin, a stone street from Mardin. Fill in the map one card at a time.',
        },
      ],
      platesCaption: 'Sample collection: {n} / 81 provinces',
    },
    faq: {
      kicker: 'FAQ',
      title: 'Good to know',
      items: [
        {
          q: 'Does it cost anything?',
          a: 'Joining is free. You only pay for the card and the stamp you send.',
        },
        {
          q: 'Who can see my address?',
          a: 'Only the one member who will send you a card. Your address is never listed publicly. Right now we don’t ask for it at all; email and city are enough for the waitlist.',
        },
        {
          q: 'When does it start?',
          a: 'When the list is full enough. People on the waitlist will hear the exact date first, by email.',
        },
      ],
    },
    footer: {
      instagram: 'Instagram',
      contact: 'Contact',
      privacy: 'Privacy notice (Turkish)',
      closing: 'Sent with love and a stamp.',
    },
  },
};
