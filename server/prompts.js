// Her zarfa eşlik eden isteğe bağlı, tek satırlık şiirsel yazma ilhamları.
export const WRITING_PROMPTS = [
  {
    tr: 'Bugün pencerenden gördüğün en küçük rengi anlat.',
    en: 'Describe the smallest colour you saw from your window today.',
  },
  {
    tr: 'Şehrinde yağmurdan sonra en güzel kokan sokağı tarif et.',
    en: 'Describe the street in your city that smells best after rain.',
  },
  {
    tr: 'Hiç tanımadığın birine ödünç vermek istediğin bir kitabı ya da şarkıyı yaz.',
    en: 'Name a book or a song you wish you could lend to a stranger.',
  },
  {
    tr: 'Bugün seni bir anlığına durdurup gülümseten küçücük bir ayrıntıyı bırak.',
    en: 'Leave one small detail that made you pause and smile today.',
  },
  {
    tr: 'Şu an masanın üstünde duran üç nesneyi sırayla yaz.',
    en: 'List three ordinary things resting on your table right now.',
  },
  {
    tr: 'Bir gün yürümek istediğin, henüz gitmediğin bir kıyıdan söz et.',
    en: 'Write about a shore you have never visited yet, but hope to walk along.',
  },
  {
    tr: 'Çocukluğundan aklında kalan bir mevsim sesini hatırlat.',
    en: 'Recall a sound of a season that stayed with you from childhood.',
  },
  {
    tr: 'Kartı yazdığın saatin ışığını ve odandaki sessizliği iki cümleyle anlat.',
    en: 'Describe the light of this hour and the quiet in your room in two lines.',
  },
  {
    tr: 'Yakın zamanda öğrendiğin ve sevdiğin bir kelimeyi paylaş.',
    en: 'Share a word you recently discovered and grew fond of.',
  },
  {
    tr: 'Şehrinde yabancılara pek söylenmeyen sakin bir köşeyi fısılda.',
    en: 'Whisper the name of a quiet corner in your city that guidebooks miss.',
  },
];

export function pickPrompt(seedIndex) {
  const index = Math.abs(seedIndex) % WRITING_PROMPTS.length;
  return WRITING_PROMPTS[index];
}
