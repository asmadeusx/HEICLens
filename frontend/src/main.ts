import { applyI18n, t, setLang, getLang } from './i18n';
import { getTheme, toggleTheme } from './theme';
import { checkForUpdates } from './update';
import { localizeError } from './errors';
import { OpenHEIC, GetVersion, OpenFileDialog, SaveJPG, GetImage } from '../wailsjs/go/main/App';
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

// --- язык (флаги) ---
function syncLangFlags() {
  document.querySelectorAll<HTMLElement>('.flag-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.lang === getLang());
  });
}
document.querySelectorAll<HTMLElement>('.flag-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    setLang((btn.dataset.lang === 'en' ? 'en' : 'ru') as 'ru' | 'en');
    document.title = t('app.title');
    syncTheme();
    syncLangFlags();
  });
});
syncLangFlags();

// --- просмотр ---
let current: main.OpenResult | null = null;
let currentPath: string | null = null;
const dropzone = $('dropzone');
const viewer = $<HTMLImageElement>('viewer');
const nav = $('viewerNav');
const errEl = $('error');

// Фронтенд-кэш изображений (LRU на 8): стрелки попадают в память, мост не трогается.
const imgCache = new Map<string, string>();
const imgPending = new Map<string, Promise<string>>();
function getImage(path: string): Promise<string> {
  const hit = imgCache.get(path);
  if (hit) return Promise.resolve(hit);
  let p = imgPending.get(path);
  if (!p) {
    p = GetImage(path)
      .then(url => {
        imgCache.set(path, url);
        if (imgCache.size > 8) {
          const oldest = imgCache.keys().next().value;
          if (oldest !== undefined) imgCache.delete(oldest);
        }
        return url;
      })
      .finally(() => imgPending.delete(path));
    imgPending.set(path, p);
  }
  return p;
}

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

$('openBtn').addEventListener('click', async () => {
  const path = await OpenFileDialog();
  if (path) void open(path);
});

// --- сохранить как JPG ---
let statusTimer: number | undefined;
function showStatus(msg: string) {
  const el = $('status');
  el.textContent = msg;
  el.classList.remove('hidden');
  if (statusTimer) clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => el.classList.add('hidden'), 2500);
}
$('saveBtn').addEventListener('click', async () => {
  if (!currentPath) return;
  try {
    const dest = await SaveJPG(currentPath);
    if (dest) showStatus(t('save.done') + dest);
  } catch (e) {
    showError(localizeError(e));
  }
});

// --- спиннер (только если картинки нет в памяти) ---
let spinnerTimer: number | undefined;
function showSpinnerDelayed() {
  spinnerTimer = window.setTimeout(() => $('spinner').classList.remove('hidden'), 150);
}
function hideSpinner() {
  if (spinnerTimer) { clearTimeout(spinnerTimer); spinnerTimer = undefined; }
  $('spinner').classList.add('hidden');
}

async function open(path: string) {
  hideError();
  if (!imgCache.has(path)) showSpinnerDelayed();
  try {
    current = await OpenHEIC(path); // только метаданные, лёгкий JSON
    currentPath = path;
    viewer.src = await getImage(path);
    viewer.classList.remove('hidden');
    nav.classList.remove('hidden');
    dropzone.querySelector('.hint')?.classList.add('hidden');
    updateCounter();
    // греем соседей в память заранее
    if (current.prev) void getImage(current.prev).catch(() => {});
    if (current.next) void getImage(current.next).catch(() => {});
  } catch (e) {
    showError(localizeError(e));
  } finally {
    hideSpinner();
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