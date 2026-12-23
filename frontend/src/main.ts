import { applyI18n, t, setLang, getLang } from './i18n';
import { getTheme, toggleTheme } from './theme';
import { checkForUpdates } from './update';
import { localizeError } from './errors';
import { OpenHEIC, GetVersion, OpenFileDialog, SaveJPG, GetImage, ListDir } from '../wailsjs/go/main/App';
import { OnFileDrop } from '../wailsjs/runtime/runtime';

applyI18n();
document.title = t('app.title');

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

// --- тосты (glass+glow пилюля + круглый крестик, вне потока) ---
let toastTimer: number | undefined;
function showToast(msg: string, kind: 'error' | 'ok', ttl = kind === 'error' ? 6000 : 2500) {
  const el = $('toast');
  $('toastMsg').textContent = msg;
  el.classList.toggle('error', kind === 'error');
  el.classList.toggle('ok', kind === 'ok');
  el.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = window.setTimeout(hideToast, ttl);
}
function hideToast() {
  if (toastTimer) { clearTimeout(toastTimer); toastTimer = undefined; }
  $('toast').classList.remove('show');
}
$('toastClose').addEventListener('click', hideToast);
function showError(msg: string) { showToast(msg, 'error'); }

// --- тема ---
function syncTheme() {
  $('themeToggle').textContent = getTheme() === 'dark' ? '☀' : '🌙';
  $('themeToggle').title = t('theme.toggle');
}
syncTheme();
$('themeToggle').addEventListener('click', () => { toggleTheme(); syncTheme(); });

// --- язык (флаги) ---
function syncA11y() {
  $('toastClose').setAttribute('aria-label', t('toast.close'));
  $('prevBtn').title = t('nav.hold');
  $('nextBtn').title = t('nav.hold');
}
function syncLangFlags() {
  document.querySelectorAll<HTMLElement>('.flag-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.lang === getLang());
  });
  syncA11y();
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

// --- синхронная навигация: позиция и список папки живут здесь ---
let items: string[] = [];
let itemsDir = '';
let pos = -1;
let currentPath: string | null = null;
let openSeq = 0; // latest-wins только для async-рендера
const dropzone = $('dropzone');
const viewer = $<HTMLImageElement>('viewer');
const nav = $('viewerNav');

function dirOf(p: string): string {
  const i = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'));
  return i >= 0 ? p.slice(0, i) : '';
}
function baseOf(p: string): string {
  return p.slice(dirOf(p).length + 1);
}
function samePath(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase(); // Windows: регистр не важен
}
async function loadItems(path: string): Promise<void> {
  const dir = dirOf(path);
  if (dir === itemsDir && items.length) return;
  items = await ListDir(path);
  itemsDir = dir;
}

// Фронтенд-кэш изображений (LRU на 8): кадры из памяти рендерятся в тот же тик.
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
function warm(path: string | undefined) {
  if (path) void getImage(path).catch(() => {});
}

// Метаданные (last.path + prefetch) — не на пути рендера, а debounce после остановки.
let metaTimer: number | undefined;
function scheduleMeta(path: string) {
  if (metaTimer) clearTimeout(metaTimer);
  metaTimer = window.setTimeout(() => { void OpenHEIC(path).catch(() => {}); }, 150);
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
$('saveBtn').addEventListener('click', async () => {
  if (!currentPath) return;
  try {
    const dest = await SaveJPG(currentPath);
    if (dest) showToast(t('save.done') + dest, 'ok');
  } catch (e) {
    showError(localizeError(e));
  }
});

// --- спиннер (только если кадра нет в памяти) ---
let spinnerTimer: number | undefined;
function showSpinnerDelayed() {
  spinnerTimer = window.setTimeout(() => $('spinner').classList.remove('hidden'), 150);
}
function hideSpinner() {
  if (spinnerTimer) { clearTimeout(spinnerTimer); spinnerTimer = undefined; }
  $('spinner').classList.add('hidden');
}

function updateCounter() {
  if (pos < 0 || !items.length) return;
  $('counter').textContent = `${pos + 1} / ${items.length} · ${baseOf(items[pos])}`;
}

// Применение кадра: синхронно, без моста.
function applyNow(path: string, url: string) {
  currentPath = path;
  viewer.src = url;
  viewer.classList.remove('hidden');
  nav.classList.remove('hidden');
  dropzone.querySelector('.hint')?.classList.add('hidden');
  updateCounter();
  hideSpinner();
  const n = items.length;
  if (n > 1 && pos >= 0) {
    warm(items[(pos + 1) % n]);
    warm(items[(pos - 1 + n) % n]);
    warm(items[(pos + 2) % n]); // запас на удержание
  }
}

function show(path: string) {
  const hit = imgCache.get(path);
  if (hit) {
    applyNow(path, hit); // кадр и счётчик в один тик
    scheduleMeta(path);
    return;
  }
  const seq = ++openSeq;
  showSpinnerDelayed();
  getImage(path)
    .then(url => {
      if (seq !== openSeq) return;
      applyNow(path, url);
      scheduleMeta(path);
    })
    .catch(e => {
      if (seq !== openSeq) return;
      showError(localizeError(e));
    })
    .finally(() => {
      if (seq === openSeq) hideSpinner();
    });
}

// Шаг: позиция и счётчик сразу, кадр — из памяти сразу либо async.
function step(delta: number) {
  if (!items.length || pos < 0) return;
  pos = (pos + delta + items.length) % items.length;
  updateCounter();
  show(items[pos]);
}

async function open(path: string) {
  await loadItems(path);
  pos = items.findIndex(p => samePath(p, path));
  if (pos < 0) pos = 0;
  updateCounter();
  show(path);
}

// --- удержание: клавиатура (троттлинг auto-repeat) и мышь (свой repeat) ---
const STEP_MIN_MS = 90;
let lastStepAt = 0;
function throttledStep(delta: number) {
  const now = performance.now();
  if (now - lastStepAt < STEP_MIN_MS) return;
  lastStepAt = now;
  step(delta);
}
function bindHold(btn: HTMLElement, delta: number) {
  let delay: number | undefined;
  let repeat: number | undefined;
  const stop = () => {
    if (delay) clearTimeout(delay);
    if (repeat) clearInterval(repeat);
    delay = repeat = undefined;
  };
  btn.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    lastStepAt = performance.now();
    step(delta);
    stop();
    delay = window.setTimeout(() => {
      repeat = window.setInterval(() => step(delta), 110);
    }, 350);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, stop));
  btn.addEventListener('click', e => {
    if (e.detail === 0) step(delta); // активация с клавиатуры (Enter/Space на фокусе)
  });
}
bindHold($('prevBtn'), -1);
bindHold($('nextBtn'), 1);

document.addEventListener('keydown', e => {
  const tag = (e.target as HTMLElement)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  switch (e.key) {
    case 'ArrowRight':
    case ' ':
      e.preventDefault();
      if (e.repeat) throttledStep(1);
      else { lastStepAt = performance.now(); step(1); }
      break;
    case 'ArrowLeft':
    case 'Backspace':
      e.preventDefault();
      if (e.repeat) throttledStep(-1);
      else { lastStepAt = performance.now(); step(-1); }
      break;
    case 'Home':
      e.preventDefault();
      if (items.length) { pos = 0; updateCounter(); show(items[0]); }
      break;
    case 'End':
      e.preventDefault();
      if (items.length) { pos = items.length - 1; updateCounter(); show(items[pos]); }
      break;
    case 'Escape':
      hideToast();
      break;
  }
});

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