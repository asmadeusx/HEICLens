export type Lang = 'ru' | 'en';

const dict = {
  ru: {
    'app.title': 'HEICLens',
    'app.subtitle': 'Портативный просмотр HEIC',
    'drop.hint': 'Перетащи .heic сюда или открой файл',
    'loading': 'Загрузка…',
    'save.btn': 'Сохранить как JPG…',
    'save.done': 'Сохранено: ',
    'error.saveFailed': 'Не удалось сохранить файл',
    'toast.close': 'Закрыть уведомление',
    'nav.hold': 'Удерживай для автолистания',
    'zoom.fit': 'Вписать',
    'zoom.actual': 'Оригинал',
    'lang.toggle': 'EN',
    'theme.toggle': 'Светлая тема',
    'open.btn': 'Открыть файл…',
    'error.magickNotFound': 'ImageMagick не найден рядом с приложением',
    'error.convertFailed': 'Не удалось сконвертировать файл',
    'error.fileNotFound': 'Файл не найден',
    'error.cacheFailed': 'Ошибка кэша',
    'update.available': 'Доступна версия',
    'update.download': 'Скачать',
    'about.title': 'О программе',
    'about.version': 'Версия',
    'about.iconCredit': 'Иконка: «Images pictures photos» — Laura Reen, CC BY 4.0',
  },
  en: {
    'app.title': 'HEICLens',
    'app.subtitle': 'Portable HEIC viewer',
    'drop.hint': 'Drop a .heic here or open a file',
    'loading': 'Loading…',
    'save.btn': 'Save as JPG…',
    'save.done': 'Saved: ',
    'error.saveFailed': 'Failed to save file',
    'toast.close': 'Dismiss notification',
    'nav.hold': 'Hold to auto-advance',
    'zoom.fit': 'Fit',
    'zoom.actual': 'Original',
    'lang.toggle': 'RU',
    'theme.toggle': 'Light theme',
    'open.btn': 'Open file…',
    'error.magickNotFound': 'ImageMagick not found next to the app',
    'error.convertFailed': 'Failed to convert the file',
    'error.fileNotFound': 'File not found',
    'error.cacheFailed': 'Cache error',
    'update.available': 'Update available',
    'update.download': 'Download',
    'about.title': 'About',
    'about.version': 'Version',
    'about.iconCredit': 'App icon: "Images pictures photos" by Laura Reen, CC BY 4.0',
  },
} as const;

export type Key = keyof (typeof dict)['ru'];
const STORAGE = 'heiclens.lang';

function read(): Lang {
  return localStorage.getItem(STORAGE) === 'en' ? 'en' : 'ru';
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