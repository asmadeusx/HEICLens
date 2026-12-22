import { applyI18n, t, toggleLang } from './i18n';
import { getTheme, toggleTheme } from './theme';
import { checkForUpdates } from './update';
import { localizeError } from './errors';
import { OpenHEIC, GetVersion, OpenFileDialog } from '../wailsjs/go/main/App';
import type { main } from '../wailsjs/go/models';
import { OnFileDrop } from '../wailsjs/runtime/runtime';

applyI18n();
document.title = t('app.title');

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

// --- тема ---
function syncTheme() {
  $('themeToggle').textContent = getTheme() === 'dark' ? '☀' : '🌙';
  $('themeToggle').title = t('theme.toggle');
}
syncTheme();
$('themeToggle').addEventListener('click', () => { toggleTheme(); syncTheme(); });

// --- язык ---
$('langToggle').addEventListener('click', () => {
  toggleLang();
  document.title = t('app.title');
  syncTheme();
});

// --- просмотр ---
let current: main.OpenResult | null = null;
const dropzone = $('dropzone');
const viewer = $<HTMLImageElement>('viewer');
const nav = $('viewerNav');
const errEl = $('error');

['dragenter', 'dragover'].forEach(ev =>
  dropzone.addEventListener(ev, e => { e.preventDefault(); dropzone.classList.add('hover'); }));
['dragleave', 'drop'].forEach(ev =>
  dropzone.addEventListener(ev, e => { e.preventDefault(); dropzone.classList.remove('hover'); }));

// Нативный drag&drop (EnableFileDrop в main.go). В prod мост рантайма может быть
// готов позже выполнения скрипта — регистрируем на load, иначе callback теряется.
function registerDrop() {
  OnFileDrop((_x, _y, paths) => {
    if (paths && paths.length > 0) void open(paths[0]);
  }, false);
}
if (document.readyState === 'complete') registerDrop();
else window.addEventListener('load', registerDrop);

// Кнопка открытия: вызывает Go-метод через биндинг.
$('openBtn').addEventListener('click', async () => {
  const path = await OpenFileDialog();
  if (path) void open(path);
});

async function open(path: string) {
  hideError();
  try {
    current = await OpenHEIC(path);
    viewer.src = current.imageUrl;
    viewer.classList.remove('hidden');
    nav.classList.remove('hidden');
    dropzone.querySelector('.hint')?.classList.add('hidden');
    updateCounter();
  } catch (e) {
    showError(localizeError(e));
  }
}

function updateCounter() {
  if (!current) return;
  $('counter').textContent = `${current.index + 1} / ${current.total} · ${current.name}`;
}

$('prevBtn').addEventListener('click', () => { if (current?.prev) void open(current.prev); });
$('nextBtn').addEventListener('click', () => { if (current?.next) void open(current.next); });
document.addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft' && current?.prev) void open(current.prev);
  if (e.key === 'ArrowRight' && current?.next) void open(current.next);
});

function showError(msg: string) { errEl.textContent = msg; errEl.classList.remove('hidden'); }
function hideError() { errEl.classList.add('hidden'); }

// --- версия, обновления, about ---
void (async () => {
  try {
    const v = await GetVersion();
    $('appVersion').textContent = `v${v.version}`;
    $('aboutVer').textContent = v.version;
    $('aboutDate').textContent = v.date;
    $('aboutCommit').textContent = v.commit;

    const upd = await checkForUpdates(v.version);
    if (upd) {
      $('updateBtn').classList.remove('hidden');
      $('updateBtn').addEventListener('click', () => {
        $('dlgLatest').textContent = upd.latest;
        $('dlgNotes').textContent = upd.notes || '—';
        $<HTMLAnchorElement>('dlgDownload').href = upd.downloadUrl;
        ($('updateDlg') as HTMLDialogElement).showModal();
      });
    }
  } catch (e) {
    console.warn('version check failed:', e);
  }
})();

$('dlgClose').addEventListener('click', () => ($('updateDlg') as HTMLDialogElement).close());
$('aboutBtn').addEventListener('click', () => ($('aboutDlg') as HTMLDialogElement).showModal());
$('aboutClose').addEventListener('click', () => ($('aboutDlg') as HTMLDialogElement).close());