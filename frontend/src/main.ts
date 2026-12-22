import { applyI18n, t, toggleLang } from './i18n';

applyI18n();
document.title = t('app.title');

document.getElementById('langToggle')?.addEventListener('click', () => {
  toggleLang();
  document.title = t('app.title');
});