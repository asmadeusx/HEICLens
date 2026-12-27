import { t } from './i18n';

// Go-ошибки приходят строкой "code: detail" — маппим код в локализованный текст.
export function localizeError(raw: unknown): string {
  const msg = typeof raw === 'string' ? raw : (raw as { message?: string })?.message ?? String(raw);
  const code = msg.split(':')[0];
  const known = [
    'error.magickNotFound',
    'error.convertFailed',
    'error.fileNotFound',
    'error.cacheFailed',
    'error.saveFailed',
    'error.invalidSetting',
    'error.magickNoHEIC',
    'error.openFailed',
    'error.dirListFailed',
    'error.copyFailed',
    'error.explorerFailed',
    'error.deleteFailed',
  ] as const;
  const key = known.find(k => k === ('error.' + code));
  return key ? t(key) : msg;
}