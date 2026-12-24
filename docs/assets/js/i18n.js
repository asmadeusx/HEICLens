// Лендинг: RU по умолчанию, EN переключением. Без зависимостей.
(function () {
  const STORAGE = 'heiclens.lang';
  const dict = {
    ru: {
      'page.title': 'HEICLens — портативный просмотр HEIC / HEIF / AVIF / WEBP для Windows',
      'lang.toggle': 'EN',
      'hero.tagline': 'Портативный просмотр HEIC / HEIF / AVIF / WEBP для Windows. Без Store, кодеков и боли.',
      'hero.download': 'Скачать для Windows',
      'hero.version': 'Версия',
      'features.title': 'Возможности',
      'features.f1t': 'Портативность',
      'features.f1': 'Одна папка, без установки и реестра: распакуй архив и запусти HEICLens.exe.',
      'features.f2t': 'Без кодеков из Store',
      'features.f2': 'HEIC / HEIF / AVIF / WEBP декодируются внутри (портативный ImageMagick + libheif). Платные Store-расширения не нужны.',
      'features.f3t': 'Всё локально',
      'features.f3': 'Фото не покидают компьютер: конвертация и кэш работают офлайн. Сеть — только проверка новой версии.',
      'features.f4t': 'Навигация и лента',
      'features.f4': 'Drag&drop файла или папки, диалог, стрелки по кругу, удержание для автолистания. Лента миниатюр: полоса / сетка / карусель.',
      'features.f5t': 'Мгновенный кэш',
      'features.f5': 'Повторное открытие — без конвертации: SQLite + JPG + миниатюры рядом с приложением; лента мгновенна со второй сессии.',
      'features.f6t': 'Темы и языки',
      'features.f6': 'Тёмная / светлая / как в системе, интерфейс RU/EN — переключение на лету.',
      'features.f7t': 'Zoom, slideshow, Live Photo',
      'features.f7': 'Колесо к курсору, pan, 1:1 ↔ fit, полный экран; автолистание по таймеру с паузой; бейдж Live открывает видео.',
      'features.f8t': 'EXIF, экспорт, настройки',
      'features.f8': 'Панель EXIF, «Сохранить как JPG», качество JPEG, лимит кэша, очистка при выходе, интервал slideshow.',
      'hotkeys.title': 'Горячие клавиши',
      'hotkeys.k1': 'листание по кругу',
      'hotkeys.k2': 'следующий кадр; во время slideshow — пауза',
      'hotkeys.k3': 'первый / последний кадр',
      'hotkeys.k4': '100% / вписать',
      'hotkeys.k5': 'зум к курсору / pan / 1:1 ↔ fit',
      'hotkeys.k6': 'полный экран / режим ленты',
      'hotkeys.k7': 'закрыть тост и панель EXIF',
      'how.title': 'Как это работает',
      'how.p1': 'Внутри архива — портативная сборка ImageMagick с libheif: она декодирует HEIC/HEIF/AVIF/WEBP в JPEG с корректной ориентацией и цветом (P3 → sRGB), а HEICLens отображает результат и кладёт его в кэш.',
      'how.p2': 'Приложение на Go + Wails: один exe без установщиков; кэш и SQLite живут в папке .cache рядом с ним. Настройки (качество, лимит, очистка, тема, slideshow) хранятся там же. Удалил папку — следов не осталось.',
      'faq.title': 'FAQ',
      'faq.q1': 'Почему просто не поставить HEIF-расширения из Microsoft Store?',
      'faq.a1': 'Они капризные: требуют учётную запись Microsoft, обновляются через Store и не работают на серверных Windows. HEICLens не требует ничего, кроме своей папки.',
      'faq.q2': 'Мои фото куда-то отправляются?',
      'faq.a2': 'Нет. Конвертация и просмотр полностью офлайн. Единственный сетевой запрос — проверка новой версии на GitHub при запуске; ошибки проверки молча игнорируются.',
      'faq.q3': 'Это бесплатно? Что с лицензиями?',
      'faq.a3': 'Да. Код HEICLens — MIT; внутри портативный ImageMagick и libheif с их лицензиями (тексты лежат в архиве); иконка — Laura Reen, CC BY 4.0.',
      'faq.q4': 'Почему архив ~110 МБ?',
      'faq.a4': 'Внутри статическая portable-сборка ImageMagick (~253 МБ на диске) со всеми делегатами — её нельзя «урезать». Мы выбрали корректность цвета и AVIF вместо веса; своп движка на heif-convert (~10 МБ) рассматривается на будущее.',
      'faq.q5': 'Что нужно для запуска?',
      'faq.a5': 'Windows 10 1809+ / Windows 11 x64 и WebView2 Evergreen (есть в системе; при отсутствии — установщик с сайта Microsoft). Установка не требуется.',
      'faq.q6': 'Как сбросить настройки и кэш?',
      'faq.a6': 'Закрой приложение и удали папку .cache рядом с HEICLens.exe.',
      'footer.icon': 'Иконка: «Images pictures photos» — Laura Reen, CC BY 4.0',
    },
    en: {
      'page.title': 'HEICLens — portable HEIC / HEIF / AVIF / WEBP viewer for Windows',
      'lang.toggle': 'RU',
      'hero.tagline': 'Portable HEIC / HEIF / AVIF / WEBP viewer for Windows. No Store, no codecs, no pain.',
      'hero.download': 'Download for Windows',
      'hero.version': 'Version',
      'features.title': 'Features',
      'features.f1t': 'Portable',
      'features.f1': 'One folder, no install, no registry: unpack the archive and run HEICLens.exe.',
      'features.f2t': 'No Store codecs',
      'features.f2': 'HEIC / HEIF / AVIF / WEBP decode inside (portable ImageMagick + libheif). No paid Store extensions needed.',
      'features.f3t': 'Fully local',
      'features.f3': 'Your photos never leave the machine: conversion and cache work offline. The only network call is the update check.',
      'features.f4t': 'Navigation & strip',
      'features.f4': 'Drag & drop a file or folder, open dialog, wrap-around arrows, hold to auto-advance. Thumbnail strip: strip / grid / carousel.',
      'features.f5t': 'Instant cache',
      'features.f5': 'Reopening is instant: SQLite + JPG + thumbnails next to the app; the strip is instant from the second session.',
      'features.f6t': 'Themes & languages',
      'features.f6': 'Dark / light / follow-system, RU/EN UI — switched on the fly.',
      'features.f7t': 'Zoom, slideshow, Live Photo',
      'features.f7': 'Wheel zoom at cursor, pan, 1:1 ↔ fit, fullscreen; timed slideshow with pause; Live badge opens the video.',
      'features.f8t': 'EXIF, export, settings',
      'features.f8': 'EXIF panel, Save as JPG, JPEG quality, cache limit, purge on exit, slideshow interval.',
      'hotkeys.title': 'Hotkeys',
      'hotkeys.k1': 'wrap-around navigation',
      'hotkeys.k2': 'next frame; pauses slideshow',
      'hotkeys.k3': 'first / last frame',
      'hotkeys.k4': '100% / fit',
      'hotkeys.k5': 'zoom at cursor / pan / 1:1 ↔ fit',
      'hotkeys.k6': 'fullscreen / strip mode',
      'hotkeys.k7': 'close toast and EXIF panel',
      'how.title': 'How it works',
      'how.p1': 'The archive ships a portable ImageMagick build with libheif: it decodes HEIC/HEIF/AVIF/WEBP to JPEG with correct orientation and color (P3 → sRGB), and HEICLens displays and caches the result.',
      'how.p2': 'Built with Go + Wails: a single exe, no installers; cache and SQLite live in a .cache folder next to it. Settings (quality, limit, purge, theme, slideshow) are stored there too. Delete the folder and no traces remain.',
      'faq.title': 'FAQ',
      'faq.q1': 'Why not just install HEIF extensions from the Microsoft Store?',
      'faq.a1': 'They are finicky: they require a Microsoft account, update through the Store and do not work on server editions of Windows. HEICLens needs nothing but its own folder.',
      'faq.q2': 'Do my photos go anywhere?',
      'faq.a2': 'No. Conversion and viewing are fully offline. The only network request is a GitHub update check at startup; its failures are silently ignored.',
      'faq.q3': 'Is it free? What about licenses?',
      'faq.a3': 'Yes. HEICLens code is MIT; it bundles portable ImageMagick and libheif with their licenses (texts included in the archive); the app icon is by Laura Reen, CC BY 4.0.',
      'faq.q4': 'Why is the archive ~110 MB?',
      'faq.a4': 'It contains a static portable ImageMagick build (~253 MB on disk) with all delegates baked in — it cannot be trimmed. We chose color correctness and AVIF over size; swapping the engine to heif-convert (~10 MB) is considered for the future.',
      'faq.q5': 'What do I need to run it?',
      'faq.a5': 'Windows 10 1809+ / Windows 11 x64 and WebView2 Evergreen (present on the system; otherwise install from Microsoft). No installation required.',
      'faq.q6': 'How do I reset settings and cache?',
      'faq.a6': 'Close the app and delete the .cache folder next to HEICLens.exe.',
      'footer.icon': 'App icon: "Images pictures photos" by Laura Reen, CC BY 4.0',
    },
  };
  let lang = localStorage.getItem(STORAGE) === 'en' ? 'en' : 'ru';

  function t(k) { return (dict[lang] && dict[lang][k]) || dict.ru[k] || k; }
  function apply() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  }
  function setLang(next) {
    lang = next === 'en' ? 'en' : 'ru';
    localStorage.setItem(STORAGE, lang);
    apply();
  }

  window.HEICLensI18n = {
    t, apply, setLang,
    toggle: () => setLang(lang === 'ru' ? 'en' : 'ru'),
    get lang() { return lang; },
  };
  document.addEventListener('DOMContentLoaded', apply);
})();