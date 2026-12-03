const LOCALES = { uz: 'uz-Latn-UZ', ru: 'ru-RU', en: 'en-US', ar: 'ar' };

const baseLang = (lang) => String(lang || 'uz').split('-')[0];

/** Maps an i18next language code to a BCP-47 locale for Intl date formatting. */
export function toLocale(lang = 'uz') {
  return LOCALES[baseLang(lang)] || 'uz-Latn-UZ';
}

// Many browsers (Chrome on Windows included) ship without Uzbek date data and
// print raw codes such as "M12 4, Fri", so Uzbek dates are formatted here.
const UZ_WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
const UZ_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];

const pad = (n) => String(n).padStart(2, '0');

/** Short date: "04.12.2026" (uz/ru) or "12/4/2026" (en). */
export function formatDate(lang, value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  if (baseLang(lang) === 'uz') return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
  try {
    return date.toLocaleDateString(toLocale(lang));
  } catch {
    return date.toDateString();
  }
}

/** e.g. "payshanba, 4-dekabr" / "четверг, 4 декабря" in the active UI language. */
export function formatToday(lang, date = new Date()) {
  if (baseLang(lang) === 'uz') {
    return `${UZ_WEEKDAYS[date.getDay()]}, ${date.getDate()}-${UZ_MONTHS[date.getMonth()]}`;
  }
  try {
    return date.toLocaleDateString(toLocale(lang), { weekday: 'long', day: 'numeric', month: 'long' });
  } catch {
    return date.toDateString();
  }
}
