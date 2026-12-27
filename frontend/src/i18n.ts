export type Lang = 'ru' | 'en';

const dict = {
  ru: {
    'app.title': 'HEICLens',
    'app.subtitle': 'Портативный просмотр HEIC',
    'drop.hint': 'Перетащи .heic / .avif / .webp сюда или открой файл',
    'loading': 'Загрузка…',
    'loading.seconds': 'с',
    'save.btn': 'Сохранить как JPG…',
    'save.done': 'Сохранено: ',
    'error.saveFailed': 'Не удалось сохранить файл',
    'toast.close': 'Закрыть уведомление',
    'nav.hold': 'Удерживай для автолистания',
    'zoom.fit': 'Вписать',
    'zoom.actual': 'Оригинал',
    'filmstrip.label': 'Лента миниатюр',
    'filmstrip.mode.strip': 'Лента: полоса',
    'filmstrip.mode.grid': 'Лента: сетка',
    'filmstrip.mode.carousel': 'Лента: карусель',
    'exif.btn': 'Свойства',
    'exif.title': 'Свойства',
    'exif.close': 'Закрыть панель свойств',
    'exif.empty': 'Нет данных EXIF',
    'exif.frames': 'Кадров в контейнере',
    'live.hint': 'Live Photo — кликните для воспроизведения видео',
    'live.opened': 'Открыто видео: ',
    'slideshow.start': 'Запустить slideshow',
    'slideshow.stop': 'Остановить slideshow',
    'settings.slideshow': 'Интервал slideshow (сек):',
    'error.emptyFolder': 'В папке нет поддерживаемых изображений',
    'error.unsupported': 'Формат не поддерживается (HEIC / HEIF / AVIF / WEBP)',
    'hotkeys.title': 'Горячие клавиши',
    'hotkeys.nav': 'листание по кругу',
    'hotkeys.space': 'следующий кадр; во время slideshow — пауза',
    'hotkeys.ends': 'первый / последний кадр',
    'hotkeys.zoomkeys': '100% / вписать',
    'hotkeys.mouse': 'зум к курсору / pan / 1:1 ↔ fit',
    'hotkeys.view': 'полный экран / режим ленты',
    'hotkeys.esc': 'закрыть тост и панель EXIF',
    'error.openTimeout': 'Не дождались ответа от приложения. Попробуйте ещё раз.',
    'error.magickNoHEIC': 'Найденный ImageMagick не поддерживает HEIC (нужен libheif)',
    'error.openFailed': 'Не удалось открыть файл в системном приложении',
    'error.dirListFailed': 'Не удалось прочитать папку',
    'lang.toggle': 'EN',
    'theme.toDark': 'Тёмная тема',
    'theme.toLight': 'Светлая тема',
    'open.btn': 'Открыть файл…',
    'error.magickNotFound': 'ImageMagick не найден рядом с приложением',
    'error.convertFailed': 'Не удалось сконвертировать файл',
    'error.fileNotFound': 'Файл не найден',
    'error.cacheFailed': 'Ошибка кэша',
    'error.invalidSetting': 'Некорректное значение настройки',
    'update.available': 'Доступна версия',
    'update.download': 'Скачать',
    'about.title': 'О программе',
    'about.version': 'Версия',
    'about.iconCredit': 'Иконка: «Images pictures photos» — Laura Reen, CC BY 4.0',
    'settings.btn': '⚙',
    'settings.title': 'Настройки',
    'settings.theme': 'Тема:',
    'settings.theme.system': 'Как в системе',
    'settings.theme.dark': 'Тёмная',
    'settings.theme.light': 'Светлая',
    'settings.quality': 'Качество JPEG:',
    'settings.cacheMax': 'Лимит кэша (МБ, 0 = без лимита):',
    'settings.purgeOnExit': 'Очищать кэш при выходе',
    'settings.save': 'Сохранить',
    'settings.saved': 'Настройки сохранены',
  },
  en: {
    'app.title': 'HEICLens',
    'app.subtitle': 'Portable HEIC viewer',
    'drop.hint': 'Drop a .heic / .avif / .webp here or open a file',
    'loading': 'Loading…',
    'loading.seconds': 's',
    'save.btn': 'Save as JPG…',
    'save.done': 'Saved: ',
    'error.saveFailed': 'Failed to save file',
    'toast.close': 'Dismiss notification',
    'nav.hold': 'Hold to auto-advance',
    'zoom.fit': 'Fit',
    'zoom.actual': 'Original',
    'filmstrip.label': 'Thumbnails',
    'filmstrip.mode.strip': 'Strip view',
    'filmstrip.mode.grid': 'Grid view',
    'filmstrip.mode.carousel': 'Carousel view',
    'exif.btn': 'Properties',
    'exif.title': 'Properties',
    'exif.close': 'Close properties panel',
    'exif.empty': 'No EXIF data',
    'exif.frames': 'Frames in container',
    'live.hint': 'Live Photo — click to play video',
    'live.opened': 'Opened video: ',
    'slideshow.start': 'Start slideshow',
    'slideshow.stop': 'Stop slideshow',
    'settings.slideshow': 'Slideshow interval (sec):',
    'error.emptyFolder': 'No supported images in this folder',
    'error.unsupported': 'Unsupported format (HEIC / HEIF / AVIF / WEBP)',
    'hotkeys.title': 'Hotkeys',
    'hotkeys.nav': 'wrap-around navigation',
    'hotkeys.space': 'next frame; pauses slideshow',
    'hotkeys.ends': 'first / last frame',
    'hotkeys.zoomkeys': '100% / fit',
    'hotkeys.mouse': 'zoom at cursor / pan / 1:1 ↔ fit',
    'hotkeys.view': 'fullscreen / strip mode',
    'hotkeys.esc': 'close toast and EXIF panel',
    'error.openTimeout': 'Timed out waiting for the app. Please try again.',
    'error.magickNoHEIC': 'Found ImageMagick has no HEIC support (libheif required)',
    'error.openFailed': 'Failed to open the file in the system application',
    'error.dirListFailed': 'Failed to read the folder',
    'lang.toggle': 'RU',
    'theme.toDark': 'Dark theme',
    'theme.toLight': 'Light theme',
    'open.btn': 'Open file…',
    'error.magickNotFound': 'ImageMagick not found next to the app',
    'error.convertFailed': 'Failed to convert the file',
    'error.fileNotFound': 'File not found',
    'error.cacheFailed': 'Cache error',
    'error.invalidSetting': 'Invalid setting value',
    'update.available': 'Update available',
    'update.download': 'Download',
    'about.title': 'About',
    'about.version': 'Version',
    'about.iconCredit': 'App icon: "Images pictures photos" by Laura Reen, CC BY 4.0',
    'settings.btn': '⚙',
    'settings.title': 'Settings',
    'settings.theme': 'Theme:',
    'settings.theme.system': 'Match system',
    'settings.theme.dark': 'Dark',
    'settings.theme.light': 'Light',
    'settings.quality': 'JPEG quality:',
    'settings.cacheMax': 'Cache limit (MB, 0 = unlimited):',
    'settings.purgeOnExit': 'Clear cache on exit',
    'settings.save': 'Save',
    'settings.saved': 'Settings saved',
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