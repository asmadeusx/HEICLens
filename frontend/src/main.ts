import { applyI18n, t, setLang, getLang } from './i18n';
import { getTheme, toggleTheme } from './theme';
import { checkForUpdates } from './update';
import { localizeError } from './errors';
import { OpenHEIC, GetVersion, OpenFileDialog, SaveJPG, GetImage, ListDir, GetThumb, GetExif } from '../wailsjs/go/main/App';
import { OnFileDrop } from '../wailsjs/runtime/runtime';
import { openSettings } from './settings';

applyI18n();
document.title = t('app.title');

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

// --- DOM-элементы объявлены ДО любых функций, которые их используют (иначе TDZ) ---
const dropzone = $('dropzone');
const viewer = $<HTMLImageElement>('viewer');
const stage = $('stage');
const nav = $('viewerNav');
const filmstrip = $('filmstrip');
const thumbEls = new Map<string, HTMLImageElement>();
const exifPanel = $('exifPanel');
const exifList = $('exifList');

// --- состояние навигации ---
let items: string[] = [];
let itemsDir = '';
let pos = -1;
let currentPath: string | null = null;
let openSeq = 0;

// --- тосты ---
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
  filmstrip.setAttribute('aria-label', t('filmstrip.label'));
  $('exifBtn').title = t('exif.btn');
  $('exifClose').setAttribute('aria-label', t('exif.close'));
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

// --- helpers навигации ---
function dirOf(p: string): string {
  const i = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'));
  return i >= 0 ? p.slice(0, i) : '';
}
function baseOf(p: string): string {
  return p.slice(dirOf(p).length + 1);
}
function samePath(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}
async function loadItems(path: string): Promise<void> {
  const dir = dirOf(path);
  if (dir === itemsDir && items.length) return;
  items = await ListDir(path);
  itemsDir = dir;
}

// --- кэш изображений (LRU на 8) ---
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

// --- метаданные (debounce, не на пути рендера) ---
let metaTimer: number | undefined;
function scheduleMeta(path: string) {
  if (metaTimer) clearTimeout(metaTimer);
  metaTimer = window.setTimeout(() => { void OpenHEIC(path).catch(() => {}); }, 150);
}

// --- drag&drop ---
['dragenter', 'dragover'].forEach(ev =>
  dropzone.addEventListener(ev, e => { e.preventDefault(); dropzone.classList.add('hover'); }));
['dragleave', 'drop'].forEach(ev =>
  dropzone.addEventListener(ev, e => { e.preventDefault(); dropzone.classList.remove('hover'); }));

function registerDrop() {
  OnFileDrop((_x, _y, paths) => {
    if (paths && paths.length > 0) void open(paths[0]);
  }, false);
}
if (document.readyState === 'complete') registerDrop();
else window.addEventListener('load', registerDrop);

$('openBtn').addEventListener('click', async () => {
  try {
    const path = await OpenFileDialog();
    if (path) void open(path);
  } catch (e) {
    showError(localizeError(e)); // молча больше не падаем
  }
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

// --- спиннер ---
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

function applyNow(path: string, url: string) {
  currentPath = path;
  viewer.src = url;
  stage.classList.remove('hidden');
  nav.classList.remove('hidden');
  dropzone.querySelector('.hint')?.classList.add('hidden');
  updateCounter();
  syncFilmstripActive();
  hideSpinner();
  if (exifPanel.classList.contains('open')) void refreshExif().catch(() => {});
  const n = items.length;
  if (n > 1 && pos >= 0) {
    warm(items[(pos + 1) % n]);
    warm(items[(pos - 1 + n) % n]);
    warm(items[(pos + 2) % n]);
  }
}

const OPEN_TIMEOUT_MS = 75000;
let spinnerTick: number | undefined;
function spinnerLabel(): HTMLSpanElement | null {
  return $('spinner').querySelector('span[data-i18n]');
}
function startSpinnerClock() {
  const started = Date.now();
  if (spinnerTick) clearInterval(spinnerTick);
  spinnerTick = window.setInterval(() => {
    const l = spinnerLabel();
    if (l) l.textContent = `${t('loading')} ${Math.round((Date.now() - started) / 1000)} с`;
  }, 1000);
}
function stopSpinnerClock() {
  if (spinnerTick) { clearInterval(spinnerTick); spinnerTick = undefined; }
  const l = spinnerLabel();
  if (l) l.textContent = t('loading');
}

function show(path: string) {
  if (!path) return;
  const hit = imgCache.get(path);
  if (hit) {
    applyNow(path, hit);
    scheduleMeta(path);
    return;
  }
  const seq = ++openSeq;
  showSpinnerDelayed();
  startSpinnerClock();
  const guard = window.setTimeout(() => {
    if (seq !== openSeq) return;
    hideSpinner();
    stopSpinnerClock();
    showError(t('error.openTimeout'));
  }, OPEN_TIMEOUT_MS);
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
      window.clearTimeout(guard);
      if (seq === openSeq) {
        hideSpinner();
        stopSpinnerClock();
      }
    });
}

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
  renderFilmstrip();
  show(items[pos]); // показываем элемент списка, а не то, что бросили (могло быть папкой)
}

// --- лента миниатюр ---
function renderFilmstrip() {
  if (filmstrip.dataset.dir === itemsDir) {
    syncFilmstripActive();
    return;
  }
  filmstrip.dataset.dir = itemsDir;
  filmstrip.innerHTML = '';
  thumbEls.clear();
  if (items.length < 2) {
    filmstrip.classList.add('hidden');
    return;
  }
  filmstrip.classList.remove('hidden');
  const frag = document.createDocumentFragment();
  items.forEach((p, i) => {
    const img = document.createElement('img');
    img.className = 'thumb';
    img.alt = baseOf(p);
    img.addEventListener('click', () => {
      pos = i;
      updateCounter();
      show(p);
    });
    thumbEls.set(p, img);
    frag.appendChild(img);
  });
  filmstrip.appendChild(frag);
  void fillThumbs(priorityOrder());
  syncFilmstripActive();
}

// --- панель EXIF ---
let exifSeq = 0;
async function refreshExif() {
  if (!exifPanel.classList.contains('open')) return;
  const seq = ++exifSeq;
  exifList.innerHTML = '';
  const empty = $('exifEmpty');
  empty.classList.add('hidden');
  if (!currentPath) {
    empty.classList.remove('hidden');
    return;
  }
  const m = await GetExif(currentPath);
  if (seq !== exifSeq) return;
  const order = [
    'Geometry', 'Make', 'Model', 'Software', 'DateTimeOriginal', 'OffsetTimeOriginal',
    'Orientation', 'XResolution', 'LensModel', 'FNumber', 'ExposureTime',
    'ISO', 'ISOSpeedRatings', 'Flash', 'ColorSpace', 'BitsPerSample',
  ];
  const keys = [...new Set([...order.filter(k => m[k]), ...Object.keys(m)])];
  if (!keys.length) {
    empty.classList.remove('hidden');
    return;
  }
  for (const k of keys) {
    const row = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = m[k];
    row.append(dt, dd);
    exifList.appendChild(row);
  }
}
$('exifBtn').addEventListener('click', () => {
  exifPanel.classList.toggle('open');
  if (exifPanel.classList.contains('open')) {
    void refreshExif().catch(e => showError(localizeError(e)));
  }
});
$('exifClose').addEventListener('click', () => exifPanel.classList.remove('open'));

let fillGen = 0;

// Приоритет: текущий кадр и соседи по кругу, остальное — фоном.
function priorityOrder(): string[] {
  const n = items.length;
  if (n === 0) return [];
  const start = Math.max(pos, 0);
  const order: string[] = [];
  const seen = new Set<number>();
  for (let d = 0; d < n; d++) {
    for (const s of d === 0 ? [0] : [d, -d]) {
      const i = (((start + s) % n) + n) % n;
      if (!seen.has(i)) {
        seen.add(i);
        order.push(items[i]);
      }
    }
  }
  return order;
}

async function fillThumbs(paths: string[]) {
  const gen = ++fillGen;
  const queue = [...paths];
  const total = queue.length;
  let done = 0;
  const pill = $('thumbProgress');
  pill.classList.remove('hidden');
  pill.textContent = `0 / ${total}`;
  const workers = Array.from({ length: 2 }, async () => {
    for (;;) {
      if (gen !== fillGen) return;
      const p = queue.shift();
      if (!p) return;
      try {
        const url = await GetThumb(p);
        if (gen !== fillGen) return;
        const el = thumbEls.get(p);
        if (el) el.src = url;
      } catch { /* миниатюра не критична */ }
      done++;
      pill.textContent = `${done} / ${total}`;
    }
  });
  await Promise.all(workers);
  if (gen === fillGen) pill.classList.add('hidden');
}

function syncFilmstripActive() {
  const active = pos >= 0 ? items[pos] : undefined;
  thumbEls.forEach((el, p) => el.classList.toggle('active', p === active));
  if (active) thumbEls.get(active)?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
}

// --- удержание стрелок ---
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
    if (e.detail === 0) step(delta);
  });
}
bindHold($('prevBtn'), -1);
bindHold($('nextBtn'), 1);

// --- клавиатура ---
document.addEventListener('keydown', e => {
  const tag = (e.target as HTMLElement)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.code === 'KeyF') { e.preventDefault(); toggleFullscreen(); return; }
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
    case '1':
      e.preventDefault();
      zoomAtCenter(1);
      break;
    case '0':
      e.preventDefault();
      resetFit();
      break;
    case 'Escape':
      hideToast();
      break;
  }
});

// --- zoom / pan / fit ---
let imgW = 0, imgH = 0;
let scale = 1, fitScale = 1, panX = 0, panY = 0;
let mode: 'fit' | 'custom' = 'fit';
let raf = 0;
let fullscreen = false;

function applyTransform() {
  const r = stage.getBoundingClientRect();
  const tx = (r.width - imgW * scale) / 2 + panX;
  const ty = (r.height - imgH * scale) / 2 + panY;
  viewer.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
  stage.classList.toggle('zoomed', scale > fitScale + 1e-6);
  const badge = $('zoomBadge');
  if (mode === 'fit') badge.classList.add('hidden');
  else {
    badge.classList.remove('hidden');
    badge.textContent = Math.round(scale * 100) + '%';
  }
}
function scheduleApply() {
  if (!raf) raf = requestAnimationFrame(() => { raf = 0; applyTransform(); });
}
function computeFit() {
  const r = stage.getBoundingClientRect();
  if (!imgW || !imgH || !r.width || !r.height) return;
  fitScale = Math.min(r.width / imgW, r.height / imgH);
  if (mode === 'fit') { scale = fitScale; panX = 0; panY = 0; }
  scheduleApply();
}
function resetFit() {
  mode = 'fit';
  computeFit();
}
function zoomAt(cx: number, cy: number, next: number) {
  const r = stage.getBoundingClientRect();
  const tx = (r.width - imgW * scale) / 2 + panX;
  const ty = (r.height - imgH * scale) / 2 + panY;
  const ix = (cx - tx) / scale;
  const iy = (cy - ty) / scale;
  scale = Math.min(Math.max(next, fitScale * 0.25), 32);
  mode = 'custom';
  panX = cx - ix * scale - (r.width - imgW * scale) / 2;
  panY = cy - iy * scale - (r.height - imgH * scale) / 2;
  scheduleApply();
}
function zoomAtCenter(next: number) {
  const r = stage.getBoundingClientRect();
  zoomAt(r.width / 2, r.height / 2, next);
}
function toggleFullscreen() {
  fullscreen = !fullscreen;
  if (fullscreen) void document.documentElement.requestFullscreen();
  else void document.exitFullscreen();
}

new ResizeObserver(computeFit).observe(stage);
viewer.addEventListener('load', () => {
  imgW = viewer.naturalWidth;
  imgH = viewer.naturalHeight;
  mode = 'fit';
  panX = 0;
  panY = 0;
  computeFit();
});
stage.addEventListener('wheel', e => {
  if (!imgW || inControls(e)) return;
  e.preventDefault();
  const r = stage.getBoundingClientRect();
  zoomAt(e.clientX - r.left, e.clientY - r.top, scale * Math.exp(-e.deltaY * 0.0015));
}, { passive: false });

let dragging = false, lx = 0, ly = 0;
function inControls(e: Event): boolean {
  return !!(e.target as HTMLElement)?.closest?.('.zoom-controls');
}
function endPan() {
  dragging = false;
  stage.classList.remove('panning');
}
stage.addEventListener('pointerdown', e => {
  if (inControls(e) || e.button !== 0) return;
  if (mode !== 'custom' || scale <= fitScale + 1e-6) return;
  e.preventDefault();
  dragging = true;
  lx = e.clientX;
  ly = e.clientY;
  stage.classList.add('panning');
  stage.setPointerCapture(e.pointerId);
});
window.addEventListener('pointermove', e => {
  if (!dragging) return;
  panX += e.clientX - lx;
  panY += e.clientY - ly;
  lx = e.clientX;
  ly = e.clientY;
  scheduleApply();
});
window.addEventListener('pointerup', endPan);
window.addEventListener('pointercancel', endPan);
stage.addEventListener('dblclick', e => {
  if (inControls(e)) return;
  if (mode === 'fit') zoomAtCenter(1);
  else resetFit();
});
$('zoomFitBtn').addEventListener('click', resetFit);
$('zoomActualBtn').addEventListener('click', () => zoomAtCenter(1));

// --- версия, обновления, about, настройки ---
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
        ($('dlgDownload') as HTMLAnchorElement).href = upd.downloadUrl;
        ($('updateDlg') as HTMLDialogElement).showModal();
      });
    }
  } catch (e) {
    console.warn('version check failed:', e);
  }
})();

$('dlgClose').addEventListener('click', () => ($('updateDlg') as HTMLDialogElement).close());
$('settingsBtn').addEventListener('click', () => {
  void openSettings((msg, kind) => showToast(msg, kind))
    .catch(e => showError(localizeError(e))); // молча больше не падаем
});
$('aboutBtn').addEventListener('click', () => ($('aboutDlg') as HTMLDialogElement).showModal());
$('aboutClose').addEventListener('click', () => ($('aboutDlg') as HTMLDialogElement).close());