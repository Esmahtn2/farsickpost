// Site alt bilgisi metinleri. İletişim adresi ortam değişkeninden gelir
// (VITE_CONTACT_EMAIL); tanımlı değilse markanın genel adresi kullanılır.
export const CONTACT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL || 'info@sentbyiris.com';

// Açılmış sosyal hesaplar. Yeni hesap açılınca buraya bir satır eklemek yeterli.
export const SOCIAL_LINKS = [
  { label: 'Instagram', url: 'https://www.instagram.com/sent.byiris/' },
  { label: 'TikTok', url: 'https://www.tiktok.com/@sentbyiris' },
  { label: 'X', url: 'https://x.com/sentbyiris' },
];

export const footerCopy = {
  tr: {
    about: 'Dünyanın bir yerinden, tanımadığın birine el yazısıyla bir kart. Karşılığında bir gün senin kutuna da bir zarf düşer.',
    language: 'Dil',
    siteTitle: 'Site',
    story: 'Hikâye',
    signIn: 'Giriş yap',
    desk: 'Yazı Masası',
    gallery: 'Sergi',
    print: 'Kart arkası şablonu',
    contactTitle: 'Bize ulaşın',
    contactLead: 'Soru, öneri ya da kaybolan bir kart için yaz.',
    contactSoon: 'İletişim adresi yakında burada olacak.',
    social: 'Sosyal hesaplar',
    privacy: 'Aydınlatma metni',
    privacyUrl: '/aydinlatma.html',
    rights: 'Tüm hakları saklıdır.',
  },
  en: {
    about: 'A handwritten card to a stranger somewhere in the world. One day an envelope lands in your own box in return.',
    language: 'Language',
    siteTitle: 'Site',
    story: 'Story',
    signIn: 'Sign in',
    desk: 'Writing desk',
    gallery: 'Gallery',
    print: 'Card back template',
    contactTitle: 'Contact us',
    contactLead: 'Write to us with a question, an idea or a card that went missing.',
    contactSoon: 'Our contact address will be here soon.',
    social: 'Social accounts',
    privacy: 'Privacy notice',
    privacyUrl: '/privacy.html',
    rights: 'All rights reserved.',
  },
};
