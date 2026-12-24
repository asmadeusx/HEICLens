import { t } from './i18n';
import { setTheme, getTheme } from './theme';
import { Settings, SetSettingValue } from '../wailsjs/go/main/App';

export async function openSettings(showToast: (msg: string, kind: 'ok' | 'error') => void): Promise<void> {
  const dlg = document.getElementById('settingsDlg') as HTMLDialogElement;
  const form = document.getElementById('settingsForm') as HTMLFormElement;
  const qualityInput = form.querySelector('input[name="quality"]') as HTMLInputElement;
  const qualityValue = document.getElementById('qualityValue') as HTMLSpanElement;
  const cacheMaxInput = form.querySelector('input[name="cacheMax"]') as HTMLInputElement;
  const purgeOnExitInput = form.querySelector('input[name="purgeOnExit"]') as HTMLInputElement;
  const themeSelect = form.querySelector('select[name="theme"]') as HTMLSelectElement;

  const s = await Settings();
  qualityInput.value = s['jpeg.quality'] || '80';
  qualityValue.textContent = qualityInput.value;
  cacheMaxInput.value = s['cache.max_mb'] || '100';
  purgeOnExitInput.checked = (s['cache.purge_on_exit'] || '1') === '1';
  (form.querySelector('input[name="slideshowSec"]') as HTMLInputElement).value = s['slideshow.sec'] || '3';
  themeSelect.value = getTheme();

  qualityInput.addEventListener('input', () => {
    qualityValue.textContent = qualityInput.value;
  });

  const submitHandler = async (e: Event) => {
    e.preventDefault();
    try {
      await SetSettingValue('jpeg.quality', qualityInput.value);
      await SetSettingValue('cache.max_mb', cacheMaxInput.value);
      await SetSettingValue('cache.purge_on_exit', purgeOnExitInput.checked ? '1' : '0');
      await SetSettingValue('slideshow.sec', (form.querySelector('input[name="slideshowSec"]') as HTMLInputElement).value || '3');
      setTheme(themeSelect.value as 'dark' | 'light' | 'system');
      showToast(t('settings.saved'), 'ok');
      dlg.close();
    } catch (err) {
      showToast(String(err), 'error');
    }
  };

  form.addEventListener('submit', submitHandler);
  document.getElementById('settingsClose')!.addEventListener('click', () => dlg.close());

  dlg.showModal();
}