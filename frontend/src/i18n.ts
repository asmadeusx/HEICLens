// Лендинг: RU по умолчанию, EN переключением. Без зависимостей.
(function () {
  const STORAGE = 'heiclens.lang';
  const dict = {
    ru: {
      'page.title': 'HEICLens — портативный просмотр HEIC для Windows',
      'lang.toggle': 'EN',
      'hero.tagline': 'Портативный просмотр HEIC для Windows. Без Store, кодеков и боли.',
      'hero.download': 'Скачать для Windows',
      'hero.version': 'Версия',
      'features.title': 'Возможности',
      'features.f1t': 'Портативность',
      'features.f1': 'Одна папка, без установки и реестра: распакуй архив и запусти HEICLens.exe.',
      'features.f2t': 'Без кодеков из Store',
      'features.f2': 'Не нужны платные HEIF-расширения и сторонние просмотрщики: декодер HEIC уже внутри.',
      'features.f3t': 'Всё локально',
      'features.f3': 'Фото не покидают компьютер: конвертация и кэш работают офлайн. Сеть — только проверка новой версии.',
      'features.f4t': 'Навигация',
      'features.f4': 'Drag&drop, системный диалог и стрелки ← → листают папку по кругу.',
      'features.f5t': 'Мгновенный кэш',
      'features.f5': 'Повторное открытие — без конвертации: результаты хранятся в SQLite-кэше рядом с приложением.',
      'features.f6t': 'Темы и языки',
      'features.f6': 'Тёмная и светлая темы, интерфейс RU/EN — переключение на лету.',
      'how.title': 'Как это работает',
      'how.p1': 'Внутри архива — портативная сборка ImageMagick с делегатом libheif: она декодирует HEIC/HEIF/AVIF в JPEG, а HEICLens отображает результат и кладёт его в кэш.',
      'how.p2': 'Приложение собрано на Go + Wails: один exe без установщиков; кэш и база SQLite живут в папке .cache рядом с ним. Удалил папку — следов не осталось.',
      'faq.title': 'FAQ',
      'faq.q1': 'Почему просто не поставить HEIF-расширения из Microsoft Store?',
      'faq.a1': 'Они капризные: требуют учётную запись Microsoft, обновляются через Store и не работают на серверных Windows. HEICLens не требует ничего, кроме своей папки.',
      'faq.q2': 'Мои фото куда-то отправляются?',
      'faq.a2': 'Нет. Конвертация и просмотр полностью офлайн. Единственный сетевой запрос — проверка новой версии на GitHub при запуске; ошибки проверки молча игнорируются.',
      'faq.q3': 'Это бесплатно? Что с лицензиями?',
      'faq.a3': 'Да. Код HEICLens — MIT; внутри портативный ImageMagick и libheif с их лицензиями (тексты лежат в архиве); иконка — Laura Reen, CC BY 4.0.',
      'footer.icon': 'Иконка: «Images pictures photos» — Laura Reen, CC BY 4.0',
    },
    en: {
      'page.title': 'HEICLens — portable HEIC viewer for Windows',
      'lang.toggle': 'RU',
      'hero.tagline': 'Portable HEIC viewer for Windows. No Store, no codecs, no pain.',
      'hero.download': 'Download for Windows',
      'hero.version': 'Version',
      'features.title': 'Features',
      'features.f1t': 'Portable',
      'features.f1': 'One folder, no install, no registry: unpack the archive and run HEICLens.exe.',
      'features.f2t': 'No Store codecs',
      'features.f2': 'No paid HEIF extensions, no third-party viewers: the HEIC decoder is already inside.',
      'features.f3t': 'Fully local',
      'features.f3': 'Your photos never leave the machine: conversion and cache work offline. The only network call is the update check.',
      'features.f4t': 'Navigation',
      'features.f4': 'Drag&drop, system open dialog and ← → arrows cycle through the folder.',
      'features.f5t': 'Instant cache',
      'features.f5': 'Reopening is instant: results are stored in a SQLite cache next to the app.',
      'features.f6t': 'Themes & languages',
      'features.f6': 'Dark and light themes, RU/EN UI — switched on the fly.',
      'how.title': 'How it works',
      'how.p1': 'The archive ships a portable ImageMagick build with the libheif delegate: it decodes HEIC/HEIF/AVIF to JPEG, and HEICLens displays the result and caches it.',
      'how.p2': 'Built with Go + Wails: a single exe, no installers; the cache and SQLite database live in a .cache folder next to it. Delete the folder and no traces remain.',
      'faq.title': 'FAQ',
      'faq.q1': 'Why not just install HEIF extensions from the Microsoft Store?',
      'faq.a1': 'They are finicky: they require a Microsoft account, update through the Store and do not work on server editions of Windows. HEICLens needs nothing but its own folder.',
      'faq.q2': 'Do my photos go anywhere?',
      'faq.a2': 'No. Conversion and viewing are fully offline. The only network request is a GitHub update check at startup; its failures are silently ignored.',
      'faq.q3': 'Is it free? What about licenses?',
      'faq.a3': 'Yes. HEICLens code is MIT; it bundles portable ImageMagick and libheif with their licenses (texts included in the archive); the app icon is by Laura Reen, CC BY 4.0.',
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