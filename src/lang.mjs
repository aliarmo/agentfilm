// Everything that depends on the output language. Pick with FILM_LANG=en|zh.
export const lang = process.env.FILM_LANG === 'zh' ? 'zh' : 'en';
export const L = {
  en: { name: 'English', unit: 'characters', caption: 58, say: 22, label: 14, title: 28, group: 14,
    style: 'Write in plain spoken English, sentence case, no full stop at the end of captions. Always write numbers as digits (3, not three).' },
  zh: { name: 'Simplified Chinese', unit: 'characters', caption: 26, say: 10, label: 6, title: 14, group: 5,
    style: '用大白话写，不夹英文缩写。数字一律用阿拉伯数字。' },
}[lang];
