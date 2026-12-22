// Лендинг: RU по умолчанию, EN переключением. Без зависимостей.
(function () {
  const STORAGE = 'heiclens.lang';
  const dict = {
    ru: {
      'hero.title': 'HEICLens',
      'hero.tagline': 'Портативный просмотр HEIC для Windows. Без Store, кодеков и боли.',
      'hero.download': 'Скачать для Windows',
      'lang.toggle': 'EN',
    },
    en: {
      'hero.title': 'HEICLens',
      'hero.tagline': 'Portable HEIC viewer for Windows. No Store, no codecs, no pain.',
      'hero.download': 'Download for Windows',
      'lang.toggle': 'RU',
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
    t, setLang, apply,
    toggle: () => setLang(lang === 'ru' ? 'en' : 'ru'),
    get lang() { return lang; },
  };
  document.addEventListener('DOMContentLoaded', apply);
})();