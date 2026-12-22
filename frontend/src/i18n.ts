export type Lang = 'ru' | 'en';

const dict = {
  ru: {
    'app.title': 'HEICLens',
    'app.subtitle': 'Портативный просмотр HEIC',
    'drop.hint': 'Перетащи .heic сюда или открой файл',
    'lang.toggle': 'EN',
    'error.magickNotFound': 'ImageMagick не найден рядом с приложением',
    'error.convertFailed': 'Не удалось сконвертировать файл',
  },
  en: {
    'app.title': 'HEICLens',
    'app.subtitle': 'Portable HEIC viewer',
    'drop.hint': 'Drop a .heic here or open a file',
    'lang.toggle': 'RU',
    'error.magickNotFound': 'ImageMagick not found next to the app',
    'error.convertFailed': 'Failed to convert the file',
  },
} as const;

export type Key = keyof (typeof dict)['ru'];
const STORAGE = 'heiclens.lang';

function read(): Lang {
  return localStorage.getItem(STORAGE) === 'en' ? 'en' : 'ru'; // дефолт RU всегда
}

let lang: Lang = read();

export function getLang(): Lang { return lang; }
export function t(key: Key): string { return dict[lang][key]; }

export function applyI18n(): void {
  document.documentElement.lang = lang;
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach(el => {
    el.textContent = t(el.dataset.i18n as Key);
  });
}

export function setLang(next: Lang): void {
  lang = next;
  localStorage.setItem(STORAGE, next);
  applyI18n();
}

export function toggleLang(): void { setLang(lang === 'ru' ? 'en' : 'ru'); }