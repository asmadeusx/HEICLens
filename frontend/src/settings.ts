import { t } from './i18n';
import { setTheme, getTheme } from './theme';
import { Settings, SetSettingValue } from '../wailsjs/go/main/App';

let opening = false;

function parseIntInRange(raw: string, min: number, max: number, fallback: number): number {
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

export async function openSettings(showToast: (msg: string, kind: 'ok' | 'error') => void): Promise<void> {
  const dlg = document.getElementById('settingsDlg') as HTMLDialogElement;
  if (opening || dlg.open) return;
  opening = true;
  try {
    const form = document.getElementById('settingsForm') as HTMLFormElement;
    const qualityInput = form.querySelector('input[name="quality"]') as HTMLInputElement;
    const qualityValue = document.getElementById('qualityValue') as HTMLSpanElement;
    const cacheMaxInput = form.querySelector('input[name="cacheMax"]') as HTMLInputElement;
    const purgeOnExitInput = form.querySelector('input[name="purgeOnExit"]') as HTMLInputElement;
    const logEnabledInput = form.querySelector('input[name="logEnabled"]') as HTMLInputElement;
    const themeSelect = form.querySelector('select[name="theme"]') as HTMLSelectElement;
    const slideshowInput = form.querySelector('input[name="slideshowSec"]') as HTMLInputElement;

    const s = await Settings();
    qualityInput.value = s['jpeg.quality'] || '80';
    qualityValue.textContent = qualityInput.value;
    cacheMaxInput.value = s['cache.max_mb'] || '100';
    purgeOnExitInput.checked = (s['cache.purge_on_exit'] || '1') === '1';
    logEnabledInput.checked = (s['log.enabled'] || '0') === '1';
    slideshowInput.value = s['slideshow.sec'] || '3';
    themeSelect.value = getTheme();

    const ac = new AbortController();
    const { signal } = ac;
    dlg.addEventListener('close', () => ac.abort(), { once: true });

    qualityInput.addEventListener('input', () => {
      qualityValue.textContent = qualityInput.value;
    }, { signal });

    form.addEventListener('submit', async (e: Event) => {
      e.preventDefault();
      try {
        const quality = parseIntInRange(qualityInput.value, 50, 100, 80);
        const cacheMax = parseIntInRange(cacheMaxInput.value, 0, 1_000_000, 100);
        const slideshowSec = parseIntInRange(slideshowInput.value, 1, 60, 3);
        await SetSettingValue('jpeg.quality', String(quality));
        await SetSettingValue('cache.max_mb', String(cacheMax));
        await SetSettingValue('cache.purge_on_exit', purgeOnExitInput.checked ? '1' : '0');
        await SetSettingValue('log.enabled', logEnabledInput.checked ? '1' : '0');
        await SetSettingValue('slideshow.sec', String(slideshowSec));
        setTheme(themeSelect.value as 'dark' | 'light' | 'system');
        showToast(t('settings.saved'), 'ok');
        dlg.close();
      } catch (err) {
        showToast(String(err), 'error');
      }
    }, { signal });

    document.getElementById('settingsClose')!.addEventListener('click', () => dlg.close(), { signal });

    dlg.showModal();
  } finally {
    opening = false;
  }
}
