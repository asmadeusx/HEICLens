import { applyI18n, t, setLang, getLang } from './i18n';
import type { Key } from './i18n';
import { formatExifValue } from './exifFormat';
import { computeUpgradedView, shouldApplyUpgrade, type PendingFullSwap } from './imageSwap';
import { toggleTheme } from './theme';
import { checkForUpdates } from './update';
import { localizeError } from './errors';
import { OpenHEIC, GetVersion, OpenFileDialog, SaveJPG, GetImage, GetPreview, GetPreviewPrefetch, GetFileStamp, ListDir, GetThumb, GetExif, GetFrameCount, FindLiveVideo, OpenWithSystem, Settings, IsDir, TakeOpenPath, Health, CopyPath, CopyText, OpenInExplorer, WatchFolder, DeleteFile, ExportDiagnostics } from '../wailsjs/go/main/App';
import { OnFileDrop, EventsOn } from '../wailsjs/runtime/runtime';
import { openSettings } from './settings';

applyI18n();
document.title = t('app.title');

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

// --- DOM-константы ДО любых функций (иначе TDZ) ---
const dropzone = $('dropzone');
const viewer = $<HTMLImageElement>('viewer');
const stage = $('stage');
const nav = $('viewerNav');
const filmstrip = $('filmstrip');
const thumbEls = new Map<string, HTMLElement>();
let thumbTrack: HTMLElement | null = null;
const thumbUrls = new Map<string, string>();
const thumbScheduled = new Set<string>();
let thumbQueue: { path: string; gen: number }[] = [];
let thumbActive = 0;
let lastFilmstripKey = '';
let thumbRaf = 0;
const exifPanel = $('exifPanel');
const exifList = $('exifList');
const stripModeBtn = $('stripModeBtn');
const slideshowBtn = $('slideshowBtn');
const frameNav = $('frameNav');
const frameCounter = $('frameCounter');

// --- состояние навигации ---
let items: string[] = [];
let allItems: string[] = [];
type FormatFilter = 'all' | 'heic' | 'avif' | 'webp';
type SortMode = 'name-asc' | 'name-desc' | 'type';
const storedFilter = localStorage.getItem('heiclens.filter');
let formatFilter: FormatFilter = storedFilter === 'heic' || storedFilter === 'avif' || storedFilter === 'webp' ? storedFilter : 'all';
const storedSort = localStorage.getItem('heiclens.sort');
let sortMode: SortMode = storedSort === 'name-desc' || storedSort === 'type' ? storedSort : 'name-asc';
let itemsDir = '';
let itemsSig = '';
let listRev = 0;
let fillGen = 0;
let pos = -1;
let currentPath: string | null = null;
let openSeq = 0;
let currentFrame = 0;
let currentRotation = 0;
let frameCount = 1;
let framesPath = '';
let frameLoadSeq = 0;
let currentStamp = '';
let shownKind: 'preview' | 'full' = 'preview';
let fullUpgradeSeq = 0;
let fallbackTried = false;
let pendingFullSwap: PendingFullSwap | null = null;
// slideshow: объявлено ДО syncA11y, иначе TDZ при старте модуля
let slideTimer: number | undefined;
let slideOn = false;
let slideSec = 3;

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
  const resolved = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  $('themeToggle').textContent = resolved === 'dark' ? '☀' : '🌙';
  $('themeToggle').title = t(resolved === 'dark' ? 'theme.toLight' : 'theme.toDark');
}
syncTheme();
$('themeToggle').addEventListener('click', () => { toggleTheme(); syncTheme(); });

// --- режимы ленты ---
type StripMode = 'strip' | 'grid' | 'carousel';
const STRIP_MODES: StripMode[] = ['strip', 'grid', 'carousel'];
const STRIP_ICONS: Record<StripMode, string> = { strip: '▤', grid: '▦', carousel: '◉' };
let stripMode = (localStorage.getItem('heiclens.stripMode') as StripMode) || 'strip';
if (!STRIP_MODES.includes(stripMode)) stripMode = 'strip';

// --- slideshow ---
async function loadSlideSec() {
  try {
    const s = await Settings();
    const v = parseInt(s['slideshow.sec'] || '3', 10);
    slideSec = isNaN(v) ? 3 : Math.min(Math.max(v, 1), 60);
  } catch { slideSec = 3; }
}
function syncSlideshowBtn() {
  slideshowBtn.textContent = slideOn ? '⏸' : '▶';
  slideshowBtn.title = t(slideOn ? 'slideshow.stop' : 'slideshow.start');
  slideshowBtn.classList.toggle('active', slideOn);
}
function stopSlideshow() {
  if (slideTimer) { clearInterval(slideTimer); slideTimer = undefined; }
  slideOn = false;
  syncSlideshowBtn();
}
function startSlideshow() {
  stopSlideshow();
  if (items.length < 2) return;
  slideOn = true;
  syncSlideshowBtn();
  slideTimer = window.setInterval(() => step(1), slideSec * 1000);
}
slideshowBtn.addEventListener('click', () => { slideOn ? stopSlideshow() : startSlideshow(); });
void loadSlideSec();

function getStripModeTitle(): string {
  return {
    strip: t('filmstrip.mode.strip'),
    grid: t('filmstrip.mode.grid'),
    carousel: t('filmstrip.mode.carousel'),
  }[stripMode];
}

function applyStripMode() {
  filmstrip.classList.toggle('grid', stripMode === 'grid');
  filmstrip.classList.toggle('carousel', stripMode === 'carousel');
  stripModeBtn.textContent = STRIP_ICONS[stripMode];
  stripModeBtn.title = getStripModeTitle();
  lastFilmstripKey = '';
  if (items.length >= 2) {
    filmstrip.scrollLeft = 0;
    filmstrip.scrollTop = 0;
    updateFilmstripWindow(true);
    syncFilmstripActive();
  }
}
function cycleStripMode() {
  stripMode = STRIP_MODES[(STRIP_MODES.indexOf(stripMode) + 1) % STRIP_MODES.length];
  localStorage.setItem('heiclens.stripMode', stripMode);
  applyStripMode();
}
stripModeBtn.addEventListener('click', cycleStripMode);

// --- язык (флаги) ---
function syncA11y() {
  $('toastClose').setAttribute('aria-label', t('toast.close'));
  $('prevBtn').title = t('nav.hold');
  $('nextBtn').title = t('nav.hold');
  filmstrip.setAttribute('aria-label', t('filmstrip.label'));
  $('exifBtn').title = t('exif.btn');
  $('exifClose').setAttribute('aria-label', t('exif.close'));
  $('prevFrameBtn').title = t('frame.prev');
  $('nextFrameBtn').title = t('frame.next');
  $('prevFrameBtn').setAttribute('aria-label', t('frame.prev'));
  $('nextFrameBtn').setAttribute('aria-label', t('frame.next'));
  $('recentBtn').title = t('recent.title');
  $('recentBtn').setAttribute('aria-label', t('recent.title'));
  const fs = $<HTMLSelectElement>('filterSel');
  const ss = $<HTMLSelectElement>('sortSel');
  fs.title = t('filter.title');
  fs.setAttribute('aria-label', t('filter.title'));
  ss.title = t('sort.title');
  ss.setAttribute('aria-label', t('sort.title'));

  const STRIP_MODE_TITLES: Record<StripMode, string> = {
  strip: t('filmstrip.mode.strip'),
  grid: t('filmstrip.mode.grid'),
  carousel: t('filmstrip.mode.carousel'),
  };

  stripModeBtn.title = STRIP_MODE_TITLES[stripMode];
  syncSlideshowBtn();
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

interface DirListing {
  dir: string;
  items: string[];
  sig: string;
}

async function fetchItems(path: string): Promise<DirListing> {
  const dir = (await IsDir(path)) ? path : dirOf(path);
  const list = await ListDir(path);
  return { dir, items: list, sig: dir + '\n' + list.join('\n') };
}

function extOfPath(p: string): string {
  const i = p.lastIndexOf('.');
  return i >= 0 ? p.slice(i + 1).toLowerCase() : '';
}

function rebuildVisibleItems(): void {
  let list = [...allItems];
  if (formatFilter !== 'all') {
    list = list.filter(p => {
      const ext = extOfPath(p);
      if (formatFilter === 'heic') return ext === 'heic' || ext === 'heif';
      return ext === formatFilter;
    });
  }
  list.sort((a, b) => {
    const ea = extOfPath(a);
    const eb = extOfPath(b);
    if (sortMode === 'type' && ea !== eb) return ea.localeCompare(eb);
    const cmp = baseOf(a).toLowerCase().localeCompare(baseOf(b).toLowerCase(), undefined, { numeric: true });
    return sortMode === 'name-desc' ? -cmp : cmp;
  });
  items = list;
}

function applyItems(next: DirListing): void {
  allItems = next.items;
  itemsDir = next.dir;
  if (next.sig !== itemsSig) {
    itemsSig = next.sig;
    listRev++;
  }
  rebuildVisibleItems();
}

const RECENT_KEY = 'heiclens.recentDirs';
const FAV_KEY = 'heiclens.favDirs';
function readDirList(key: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(v) ? v.filter(x => typeof x === 'string') : [];
  } catch { return []; }
}
let recentDirs = readDirList(RECENT_KEY);
let favDirs = readDirList(FAV_KEY);
function saveDirLists(): void {
  localStorage.setItem(RECENT_KEY, JSON.stringify(recentDirs));
  localStorage.setItem(FAV_KEY, JSON.stringify(favDirs));
}
function rememberDir(dir: string): void {
  if (!dir) return;
  recentDirs = [dir, ...recentDirs.filter(d => !samePath(d, dir))].slice(0, 10);
  saveDirLists();
}
function isFavDir(dir: string): boolean {
  return favDirs.some(d => samePath(d, dir));
}
function dirDisplayName(p: string): string {
  const s = p.replace(/[\\/]+$/, '');
  const i = Math.max(s.lastIndexOf('\\'), s.lastIndexOf('/'));
  return i >= 0 ? s.slice(i + 1) : s;
}
function renderDirRow(dir: string): HTMLElement {
  const row = document.createElement('div');
  row.className = 'recent-row';
  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.className = 'recent-open';
  const name = document.createElement('span');
  name.className = 'recent-name';
  name.textContent = dirDisplayName(dir) || dir;
  const pathEl = document.createElement('span');
  pathEl.className = 'recent-path';
  pathEl.textContent = dir;
  openBtn.append(name, pathEl);
  openBtn.addEventListener('click', () => {
    ($('recentDlg') as HTMLDialogElement).close();
    void open(dir);
  });
  const star = document.createElement('button');
  star.type = 'button';
  const fav = isFavDir(dir);
  star.className = `recent-star${fav ? ' active' : ''}`;
  star.textContent = fav ? '★' : '☆';
  star.title = t(fav ? 'recent.favRemove' : 'recent.favAdd');
  star.setAttribute('aria-label', star.title);
  star.addEventListener('click', e => {
    e.stopPropagation();
    if (isFavDir(dir)) favDirs = favDirs.filter(d => !samePath(d, dir));
    else favDirs = [dir, ...favDirs];
    saveDirLists();
    renderRecentDialog();
  });
  row.append(openBtn, star);
  return row;
}
function renderRecentDialog(): void {
  const favList = $('favList');
  const recentList = $('recentList');
  favList.innerHTML = '';
  recentList.innerHTML = '';
  if (!favDirs.length) {
    const p = document.createElement('p');
    p.className = 'recent-path';
    p.textContent = t('recent.empty');
    favList.appendChild(p);
  } else {
    favDirs.forEach(d => favList.appendChild(renderDirRow(d)));
  }
  const recent = recentDirs.filter(d => !isFavDir(d));
  if (!recent.length) {
    const p = document.createElement('p');
    p.className = 'recent-path';
    p.textContent = t('recent.empty');
    recentList.appendChild(p);
  } else {
    recent.forEach(d => recentList.appendChild(renderDirRow(d)));
  }
}

function applyViewControls(): void {
  const prevPath = currentPath;
  rebuildVisibleItems();
  if (prevPath) {
    const idx = items.findIndex(p => samePath(p, prevPath));
    if (idx >= 0) {
      pos = idx;
      updateCounter();
    } else if (items.length) {
      pos = 0;
      updateCounter();
      show(items[0]);
    } else {
      pos = -1;
      resetViewerState();
    }
  } else if (items.length) {
    pos = 0;
    updateCounter();
    show(items[0]);
  } else {
    pos = -1;
  }
  filmstrip.dataset.dir = '';
  renderFilmstrip();
  syncFilmstripActive();
}

// --- кэш изображений (LRU на 8), ключ = путь + mtime/размер файла ---
const imgCache = new Map<string, string>();
const imgPending = new Map<string, Promise<string>>();
let imgEpoch = 0;

type ImageKind = 'preview' | 'full';

function cacheKey(path: string, stamp: string, frame: number, kind: ImageKind, rotation: number): string {
  return `${path}|${stamp}|f${frame}|r${rotation}|${kind}`;
}

function invalidateImageCache(): void {
  imgEpoch++;
  imgCache.clear();
  imgPending.clear();
}

function getImage(path: string, stamp: string, kind: ImageKind, background = false, frame = 0, rotation = 0): Promise<string> {
  const key = cacheKey(path, stamp, frame, kind, rotation);
  const hit = imgCache.get(key);
  if (hit) return Promise.resolve(hit);
  const pending = imgPending.get(key);
  if (pending) {
    if (background) return pending;
    // Фоновый prefetch мог быть отменён/пропущен — повторяем как foreground.
    return pending.catch(() => getImage(path, stamp, kind, false, frame, rotation));
  }
  const epoch = imgEpoch;
  const req = background
    ? GetPreviewPrefetch(path)
    : kind === 'preview'
      ? GetPreview(path, frame, rotation)
      : GetImage(path, frame, rotation);
  let p: Promise<string>;
  p = req
    .then(url => {
      if (epoch === imgEpoch) {
        imgCache.set(key, url);
        if (imgCache.size > 8) {
          const oldest = imgCache.keys().next().value;
          if (oldest !== undefined) imgCache.delete(oldest);
        }
      }
      return url;
    })
    .finally(() => {
      if (imgPending.get(key) === p) imgPending.delete(key);
    });
  imgPending.set(key, p);
  return p;
}
function warm(path: string | undefined) {
  if (!path) return;
  void GetFileStamp(path)
    .then(stamp => getImage(path, stamp, 'preview', true, 0, 0))
    .catch(() => {});
}

// --- метаданные (debounce) ---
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

const SUPPORTED_DROP = /\.(heic|heif|avif|webp)$/i;

async function openDropped(paths: string[]) {
  let fallback = '';
  for (const p of paths) {
    if (!p) continue;
    if (!fallback) fallback = p;
    try {
      if (SUPPORTED_DROP.test(p) || await IsDir(p)) {
        await open(p);
        return;
      }
    } catch { /* пробуем следующий путь */ }
  }
  if (fallback) await open(fallback);
}

function registerRuntimeHooks() {
  OnFileDrop((_x, _y, paths) => {
    if (paths && paths.length > 0) void openDropped(paths);
  }, false);
  EventsOn('open-path', () => { void drainOpenPaths(); });
  EventsOn('folder-changed', () => { void refreshFolder(); });
  void drainOpenPaths();
}
if (document.readyState === 'complete') registerRuntimeHooks();
else window.addEventListener('load', registerRuntimeHooks);

$('openBtn').addEventListener('click', async () => {
  try {
    const path = await OpenFileDialog();
    if (path) void open(path);
  } catch (e) {
    showError(localizeError(e));
  }
});

// --- сохранить как JPG ---
$('saveBtn').addEventListener('click', async () => {
  if (!currentPath) return;
  try {
    const dest = await SaveJPG(currentPath, currentFrame, currentRotation);
    if (dest) showToast(t('save.done') + dest, 'ok');
  } catch (e) {
    showError(localizeError(e));
  }
});

// --- спиннер + часы + таймаут ---
const OPEN_TIMEOUT_MS = 75000;
let spinnerTimer: number | undefined;
let spinnerTick: number | undefined;
function spinnerLabel(): HTMLSpanElement | null {
  return $('spinner').querySelector('span[data-i18n]');
}
function showSpinnerDelayed() {
  if (spinnerTimer) clearTimeout(spinnerTimer);
  spinnerTimer = window.setTimeout(() => $('spinner').classList.remove('hidden'), 150);
}
function startSpinnerClock() {
  const started = Date.now();
  if (spinnerTick) clearInterval(spinnerTick);
  spinnerTick = window.setInterval(() => {
    const l = spinnerLabel();
    if (l) l.textContent = `${t('loading')} ${Math.round((Date.now() - started) / 1000)} ${t('loading.seconds')}`;
  }, 1000);
}
function stopSpinnerClock() {
  if (spinnerTick) { clearInterval(spinnerTick); spinnerTick = undefined; }
  const l = spinnerLabel();
  if (l) l.textContent = t('loading');
}
function hideSpinner() {
  if (spinnerTimer) { clearTimeout(spinnerTimer); spinnerTimer = undefined; }
  $('spinner').classList.add('hidden');
}

function updateCounter() {
  if (pos < 0 || !items.length) return;
  $('counter').textContent = `${pos + 1} / ${items.length} · ${baseOf(items[pos])}`;
}

function syncFrameNav() {
  const show = frameCount > 1 && currentPath !== null;
  frameNav.classList.toggle('hidden', !show);
  if (show) frameCounter.textContent = `${currentFrame + 1} / ${frameCount}`;
}

async function loadFrameCount(path: string) {
  const seq = ++frameLoadSeq;
  try {
    const n = await GetFrameCount(path);
    if (seq !== frameLoadSeq || path !== currentPath) return;
    frameCount = Math.max(1, n | 0);
    if (currentFrame >= frameCount) currentFrame = 0;
    syncFrameNav();
  } catch { /* для большинства форматов 1 кадр */ }
}

function stepFrame(delta: number) {
  if (!currentPath || frameCount <= 1) return;
  stopSlideshow();
  const next = (((currentFrame + delta) % frameCount) + frameCount) % frameCount;
  show(currentPath, next, currentRotation);
}

function rotateCurrent() {
  if (!currentPath) return;
  stopSlideshow();
  show(currentPath, currentFrame, (currentRotation + 90) % 360);
}

function applyNow(path: string, url: string, stamp: string, frame = 0, rotation = 0) {
  const pathChanged = path !== framesPath;
  currentPath = path;
  currentFrame = frame;
  currentRotation = ((rotation % 360) + 360) % 360;
  currentStamp = stamp;
  shownKind = 'preview';
  fallbackTried = false;
  fullUpgradeSeq++;
  pendingFullSwap = null;
  if (pathChanged) {
    framesPath = path;
    frameCount = 1;
    frameLoadSeq++;
  }
  viewer.classList.remove('loaded');
  viewer.src = url;
  syncFrameNav();
  if (pathChanged) void loadFrameCount(path);
  stage.classList.remove('hidden');
  nav.classList.remove('hidden');
  dropzone.querySelector('.hint')?.classList.add('hidden');
  updateCounter();
  syncFilmstripActive();
  hideSpinner();
  const n = items.length;
  if (n > 1 && pos >= 0) {
    const seen = new Set<number>([pos]);
    for (const d of [1, -1, 2]) {
      const idx = (((pos + d) % n) + n) % n;
      if (seen.has(idx)) continue;
      seen.add(idx);
      warm(items[idx]);
    }
  }
  if (exifPanel.classList.contains('open')) scheduleExifRefresh();
  void checkLivePhoto(path);
}

let liveVideoPath: string | null = null;
async function checkLivePhoto(path: string) {
  const badge = $('liveBadge');
  liveVideoPath = null;
  badge.classList.add('hidden');
  try {
    const video = await FindLiveVideo(path);
    if (video) {
      liveVideoPath = video;
      badge.classList.remove('hidden');
      badge.title = t('live.hint');
    }
  } catch { /* не критично */ }
}

function resetViewerState() {
  currentPath = null;
  liveVideoPath = null;
  $('liveBadge').classList.add('hidden');
  viewer.classList.remove('loaded');
  framesPath = '';
  frameCount = 1;
  currentFrame = 0;
  currentRotation = 0;
  frameLoadSeq++;
  currentStamp = '';
  shownKind = 'preview';
  fallbackTried = false;
  fullUpgradeSeq++;
  pendingFullSwap = null;
  syncFrameNav();
  viewer.removeAttribute('src');
  stage.classList.add('hidden');
  nav.classList.add('hidden');
  dropzone.querySelector('.hint')?.classList.remove('hidden');
  hideContextMenu();
  closeExifPanel();
  exifList.innerHTML = '';
  $('counter').textContent = '';
}

function restoreAfterShowError() {
  const cur = currentPath;
  if (cur) {
    const idx = items.findIndex(p => samePath(p, cur));
    if (idx >= 0) {
      pos = idx;
      updateCounter();
      syncFilmstripActive();
      return;
    }
  }
  // Показанного файла нет в текущем списке — сбрасываем сцену в пустое состояние,
  // но оставляем список папки, чтобы можно было выбрать другой кадр.
  resetViewerState();
  pos = Math.max(pos, 0);
  updateCounter();
  syncFilmstripActive();
}

function show(path: string, frame = 0, rotation = 0) {
  if (!path) return;
  const seq = ++openSeq;
  fullUpgradeSeq++;
  pendingFullSwap = null;
  showSpinnerDelayed();
  startSpinnerClock();
  const guard = window.setTimeout(() => {
    if (seq !== openSeq) return;
    openSeq++; // поздний ответ уже не должен перетирать состояние после таймаута
    hideSpinner();
    stopSpinnerClock();
    restoreAfterShowError();
    showError(t('error.openTimeout'));
  }, OPEN_TIMEOUT_MS);
  GetFileStamp(path)
    .then(stamp => getImage(path, stamp, 'preview', false, frame, rotation).then(url => ({ stamp, url })))
    .then(({ stamp, url }) => {
      if (seq !== openSeq) return;
      applyNow(path, url, stamp, frame, rotation);
      scheduleMeta(path);
    })
    .catch(e => {
      if (seq !== openSeq) return;
      restoreAfterShowError();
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

async function refreshFolder(reportErrors = false): Promise<void> {
  if (!itemsDir) return;
  try {
    const next = await fetchItems(itemsDir);
    if (next.sig === itemsSig && next.items.length === allItems.length) return;
    const prevPath = currentPath;
    const prevPos = pos;
    applyItems(next);
    if (!items.length) {
      pos = -1;
      resetViewerState();
      renderFilmstrip();
      if (reportErrors) showError(t('error.emptyFolder'));
      return;
    }
    const curIdx = prevPath ? items.findIndex(p => samePath(p, prevPath)) : -1;
    if (curIdx >= 0) {
      pos = curIdx;
      updateCounter();
      renderFilmstrip();
      syncFilmstripActive();
      return;
    }
    pos = Math.min(Math.max(prevPos, 0), items.length - 1);
    updateCounter();
    renderFilmstrip();
    show(items[pos]);
  } catch (e) {
    if (reportErrors) showError(localizeError(e));
  }
}

async function drainOpenPaths() {
  try {
    for (;;) {
      const p = await TakeOpenPath();
      if (!p) break;
      void open(p);
    }
  } catch { /* не блокируем запуск */ }
}

async function open(path: string) {
  stopSlideshow();
  try {
    const isDir = await IsDir(path);
    const next = await fetchItems(path);
    if (!next.items.length) {
      showError(t('error.emptyFolder'));
      return;
    }
    const nextPos = next.items.findIndex(p => samePath(p, path));
    if (nextPos < 0 && !isDir) {
      showError(t('error.unsupported'));
      return;
    }
    applyItems(next);
    rememberDir(itemsDir);
    if (!items.length && allItems.length) {
      formatFilter = 'all';
      localStorage.setItem('heiclens.filter', 'all');
      $<HTMLSelectElement>('filterSel').value = 'all';
      rebuildVisibleItems();
    }
    let visiblePos = nextPos >= 0 ? items.findIndex(p => samePath(p, path)) : -1;
    if (nextPos >= 0 && visiblePos < 0) {
      formatFilter = 'all';
      localStorage.setItem('heiclens.filter', 'all');
      $<HTMLSelectElement>('filterSel').value = 'all';
      rebuildVisibleItems();
      visiblePos = items.findIndex(p => samePath(p, path));
    }
    pos = visiblePos >= 0 ? visiblePos : 0; // drop папки → первый файл
    updateCounter();
    filmstrip.dataset.dir = '';
    renderFilmstrip();
    void WatchFolder(itemsDir).catch(() => {});
    show(items[pos]);
  } catch (e) {
    showError(localizeError(e));
  }
}

// --- лента миниатюр (виртуализированный DOM + ленивая загрузка) ---
function hideThumbProgress() {
  $('thumbProgress').classList.add('hidden');
}

function updateThumbProgress() {
  const pill = $('thumbProgress');
  if (thumbActive === 0 && thumbQueue.length === 0) {
    pill.classList.add('hidden');
    return;
  }
  pill.textContent = `${thumbUrls.size} / ${items.length}`;
  pill.classList.remove('hidden');
}

function ensureThumbTrack(): HTMLElement {
  if (!thumbTrack || !filmstrip.contains(thumbTrack)) {
    filmstrip.innerHTML = '';
    thumbTrack = document.createElement('div');
    thumbTrack.className = 'filmstrip-track';
    filmstrip.appendChild(thumbTrack);
  }
  return thumbTrack;
}

function applyThumbImage(el: HTMLElement, url: string, path: string) {
  let img = el.querySelector('img');
  if (!img) {
    img = document.createElement('img');
    img.alt = baseOf(path);
    img.draggable = false;
    el.appendChild(img);
  }
  if (img.getAttribute('src') !== url) img.src = url;
  el.dataset.state = 'loaded';
}

function pumpThumbs() {
  while (thumbActive < 2 && thumbQueue.length > 0) {
    const task = thumbQueue.shift()!;
    if (task.gen !== fillGen) continue;
    if (thumbUrls.has(task.path)) {
      const el = thumbEls.get(task.path);
      if (el) applyThumbImage(el, thumbUrls.get(task.path)!, task.path);
      thumbScheduled.delete(`${task.gen}|${task.path}`);
      continue;
    }
    const schedKey = `${task.gen}|${task.path}`;
    const el = thumbEls.get(task.path);
    if (el) el.dataset.state = 'loading';
    thumbActive++;
    void GetThumb(task.path)
      .then(url => {
        if (task.gen !== fillGen) return;
        thumbUrls.set(task.path, url);
        const slot = thumbEls.get(task.path);
        if (slot) applyThumbImage(slot, url, task.path);
      })
      .catch(() => {
        if (task.gen !== fillGen) return;
        const slot = thumbEls.get(task.path);
        if (slot) slot.dataset.state = 'failed';
      })
      .finally(() => {
        thumbScheduled.delete(schedKey);
        thumbActive--;
        pumpThumbs();
        if (task.gen === fillGen) updateThumbProgress();
      });
  }
  updateThumbProgress();
}

function enqueueThumb(path: string) {
  const el = thumbEls.get(path);
  if (thumbUrls.has(path)) {
    if (el) applyThumbImage(el, thumbUrls.get(path)!, path);
    return;
  }
  const key = `${fillGen}|${path}`;
  if (thumbScheduled.has(key)) {
    if (el && el.dataset.state !== 'loading') el.dataset.state = 'queued';
    return;
  }
  thumbScheduled.add(key);
  if (el) el.dataset.state = 'queued';
  thumbQueue.push({ path, gen: fillGen });
  pumpThumbs();
}

function makeThumbSlot(path: string, idx: number): HTMLElement {
  const slot = document.createElement('div');
  slot.className = 'thumb';
  slot.dataset.idx = String(idx);
  slot.dataset.path = path;
  slot.setAttribute('role', 'option');
  slot.setAttribute('aria-label', baseOf(path));
  slot.title = baseOf(path);
  slot.addEventListener('click', () => {
    stopSlideshow();
    pos = Number(slot.dataset.idx);
    updateCounter();
    show(path);
  });
  thumbEls.set(path, slot);
  if (thumbUrls.has(path)) applyThumbImage(slot, thumbUrls.get(path)!, path);
  else enqueueThumb(path);
  return slot;
}

function toggleActiveSlots() {
  const active = pos >= 0 ? items[pos] : undefined;
  thumbEls.forEach((el, p) => {
    const on = p === active;
    el.classList.toggle('active', on);
    el.setAttribute('aria-selected', on ? 'true' : 'false');
  });
}

function updateFilmstripWindow(force = false): void {
  if (items.length < 2 || filmstrip.classList.contains('hidden')) return;
  const track = ensureThumbTrack();

  if (stripMode === 'carousel') {
    const n = items.length;
    const count = Math.min(7, n);
    const half = Math.floor(count / 2);
    const start = Math.max(0, Math.min(pos - half, n - count));
    const key = `carousel:${start}:${count}:${fillGen}`;
    if (!force && key === lastFilmstripKey) return;
    lastFilmstripKey = key;
    track.style.width = '';
    track.style.height = '';
    track.innerHTML = '';
    thumbEls.clear();
    const frag = document.createDocumentFragment();
    for (let i = start; i < start + count; i++) {
      const slot = makeThumbSlot(items[i], i);
      slot.style.left = '';
      slot.style.top = '';
      frag.appendChild(slot);
    }
    track.appendChild(frag);
    return;
  }

  if (stripMode === 'strip') {
    const n = items.length;
    const step = 84;
    const pad = 14;
    const overscan = 8;
    const scrollLeft = filmstrip.scrollLeft;
    const viewW = filmstrip.clientWidth || 800;
    const start = Math.max(0, Math.floor((scrollLeft - pad) / step) - overscan);
    const end = Math.min(n, Math.ceil((scrollLeft + viewW - pad) / step) + overscan);
    const key = `strip:${start}:${end}:${n}:${fillGen}`;
    if (!force && key === lastFilmstripKey) return;
    lastFilmstripKey = key;
    track.style.width = `${pad * 2 + n * step - 8}px`;
    track.style.height = '96px';
    track.innerHTML = '';
    thumbEls.clear();
    const frag = document.createDocumentFragment();
    for (let i = start; i < end; i++) {
      const slot = makeThumbSlot(items[i], i);
      slot.style.left = `${pad + i * step}px`;
      slot.style.top = '10px';
      frag.appendChild(slot);
    }
    track.appendChild(frag);
    return;
  }

  // grid
  const n = items.length;
  const pad = 14;
  const slotSize = 90;
  const gap = 10;
  const step = slotSize + gap;
  const width = filmstrip.clientWidth || 800;
  const cols = Math.max(1, Math.floor((width - pad * 2 + gap) / step));
  const rows = Math.ceil(n / cols);
  const viewportH = filmstrip.clientHeight || 240;
  const scrollTop = filmstrip.scrollTop;
  const overscanRows = 2;
  const startRow = Math.max(0, Math.floor((scrollTop - 10) / step) - overscanRows);
  const endRow = Math.min(rows, Math.ceil((scrollTop + viewportH) / step) + overscanRows);
  const start = startRow * cols;
  const end = Math.min(n, endRow * cols);
  const key = `grid:${cols}:${start}:${end}:${n}:${fillGen}`;
  if (!force && key === lastFilmstripKey) return;
  lastFilmstripKey = key;
  track.style.width = `${pad * 2 + cols * step - gap}px`;
  track.style.height = `${20 + rows * step - gap}px`;
  track.innerHTML = '';
  thumbEls.clear();
  const frag = document.createDocumentFragment();
  for (let i = start; i < end; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const slot = makeThumbSlot(items[i], i);
    slot.style.left = `${pad + c * step}px`;
    slot.style.top = `${10 + r * step}px`;
    frag.appendChild(slot);
  }
  track.appendChild(frag);
}

function renderFilmstrip() {
  const key = `${itemsDir}#${listRev}`;
  if (filmstrip.dataset.dir === key) {
    syncFilmstripActive();
    return;
  }
  filmstrip.dataset.dir = key;
  fillGen++; // инвалидируем старые запросы миниатюр
  thumbQueue = [];
  thumbScheduled.clear();
  thumbUrls.clear();
  thumbEls.clear();
  lastFilmstripKey = '';
  hideThumbProgress();
  ensureThumbTrack();
  thumbTrack!.innerHTML = '';
  if (items.length < 2) {
    filmstrip.classList.add('hidden');
    return;
  }
  filmstrip.classList.remove('hidden');
  updateFilmstripWindow(true);
  syncFilmstripActive();
}

function scrollActiveThumbIntoView(): void {
  if (pos < 0 || items.length < 2) return;
  if (stripMode === 'strip') {
    const step = 84;
    const pad = 14;
    const left = pad + pos * step;
    const scrollLeft = filmstrip.scrollLeft;
    const viewW = filmstrip.clientWidth;
    if (left < scrollLeft + pad) filmstrip.scrollLeft = Math.max(0, left - pad);
    else if (left + 76 > scrollLeft + viewW - pad) filmstrip.scrollLeft = left + 76 - viewW + pad;
  } else if (stripMode === 'grid') {
    const width = filmstrip.clientWidth || 800;
    const cols = Math.max(1, Math.floor((width - 28 + 10) / 100));
    const row = Math.floor(pos / cols);
    const top = 10 + row * 100;
    const scrollTop = filmstrip.scrollTop;
    const viewH = filmstrip.clientHeight || 240;
    if (top < scrollTop + 10) filmstrip.scrollTop = Math.max(0, top - 10);
    else if (top + 90 > scrollTop + viewH - 10) filmstrip.scrollTop = top + 90 - viewH + 10;
  }
}

function syncFilmstripActive() {
  if (items.length < 2) return;
  if (stripMode === 'carousel') {
    updateFilmstripWindow(true);
    toggleActiveSlots();
    return;
  }
  scrollActiveThumbIntoView();
  updateFilmstripWindow(true);
  toggleActiveSlots();
}

// --- панель EXIF ---
let exifSeq = 0;
let exifTimer: number | undefined;

const EXIF_LABELS: Record<string, Key> = {
  Geometry: 'exif.Geometry',
  Frames: 'exif.frames',
  Make: 'exif.Make',
  Model: 'exif.Model',
  Software: 'exif.Software',
  DateTimeOriginal: 'exif.DateTimeOriginal',
  OffsetTimeOriginal: 'exif.OffsetTimeOriginal',
  Orientation: 'exif.Orientation',
  XResolution: 'exif.XResolution',
  YResolution: 'exif.YResolution',
  LensModel: 'exif.LensModel',
  LensMake: 'exif.LensMake',
  FNumber: 'exif.FNumber',
  ExposureTime: 'exif.ExposureTime',
  ISO: 'exif.ISO',
  ISOSpeedRatings: 'exif.ISOSpeedRatings',
  Flash: 'exif.Flash',
  ColorSpace: 'exif.ColorSpace',
  BitsPerSample: 'exif.BitsPerSample',
  FocalLength: 'exif.FocalLength',
  FocalLengthIn35mmFilm: 'exif.FocalLengthIn35mmFilm',
  ExposureProgram: 'exif.ExposureProgram',
  MeteringMode: 'exif.MeteringMode',
  WhiteBalance: 'exif.WhiteBalance',
  Artist: 'exif.Artist',
  Copyright: 'exif.Copyright',
  LivePhoto: 'exif.LivePhoto',
};

const EXIF_MAIN_KEYS = new Set([
  'Geometry', 'Frames', 'Make', 'Model', 'Software', 'DateTimeOriginal', 'Orientation',
  'LensModel', 'FNumber', 'ExposureTime', 'ISO', 'ISOSpeedRatings', 'FocalLength',
  'FocalLengthIn35mmFilm', 'Flash', 'ColorSpace', 'LivePhoto',
]);

interface ExifRow { key: string; label: string; value: string; }
let exifRows: ExifRow[] = [];
let exifLiveVideo = '';
let exifMainOnly = localStorage.getItem('heiclens.exifMain') === '1';

const EXIF_ORIENTATION: Record<string, Key> = {
  '1': 'exif.orientation.1',
  '2': 'exif.orientation.2',
  '3': 'exif.orientation.3',
  '4': 'exif.orientation.4',
  '5': 'exif.orientation.5',
  '6': 'exif.orientation.6',
  '7': 'exif.orientation.7',
  '8': 'exif.orientation.8',
};

function formatExifDisplay(k: string, v: string): string {
  if (k === 'Orientation') {
    const key = EXIF_ORIENTATION[v];
    return key ? t(key) : v;
  }
  if (k === 'ColorSpace' && v === '65535') return t('exif.colorSpace.uncalibrated');
  return formatExifValue(k, v);
}

function scheduleExifRefresh() {
  if (exifTimer) clearTimeout(exifTimer);
  exifTimer = window.setTimeout(() => {
    exifTimer = undefined;
    void refreshExif().catch(() => {});
  }, 120);
}

function closeExifPanel() {
  exifPanel.classList.remove('open');
  if (exifTimer) { clearTimeout(exifTimer); exifTimer = undefined; }
  exifSeq++;
}

async function refreshExif() {
  if (!exifPanel.classList.contains('open')) return;
  const seq = ++exifSeq;
  exifRows = [];
  exifList.innerHTML = '';
  const empty = $('exifEmpty');
  empty.classList.add('hidden');
  $('exifMainBtn').textContent = t(exifMainOnly ? 'exif.allFields' : 'exif.mainOnly');
  $('exifMainBtn').classList.toggle('active', exifMainOnly);
  const path = currentPath;
  if (!path) {
    empty.classList.remove('hidden');
    return;
  }
  let m: Record<string, string>;
  let frames = 0;
  let video = '';
  try {
    [m, frames, video] = await Promise.all([
      GetExif(path),
      GetFrameCount(path).catch(() => 0),
      FindLiveVideo(path).catch(() => ''),
    ]);
  } catch (e) {
    if (seq === exifSeq && path === currentPath) throw e;
    return;
  }
  if (seq !== exifSeq || path !== currentPath) return;
  if (frames > 1) m['Frames'] = String(frames);
  if (video) m['LivePhoto'] = baseOf(video);
  exifLiveVideo = video;
  const order = [
    'Geometry', 'Frames', 'Make', 'Model', 'Software', 'DateTimeOriginal', 'OffsetTimeOriginal',
    'Orientation', 'XResolution', 'YResolution', 'LensMake', 'LensModel', 'FNumber', 'ExposureTime',
    'ISO', 'ISOSpeedRatings', 'ExposureProgram', 'MeteringMode', 'WhiteBalance', 'Flash',
    'FocalLength', 'FocalLengthIn35mmFilm', 'ColorSpace', 'BitsPerSample', 'LivePhoto',
  ];
  const keys = [...new Set([...order.filter(k => m[k]), ...Object.keys(m)])];
  exifRows = keys.map(k => {
    const labelKey = EXIF_LABELS[k];
    return { key: k, label: labelKey ? t(labelKey) : k, value: formatExifDisplay(k, m[k]) };
  });
  renderExifRows();
}

function renderExifRows() {
  const empty = $('exifEmpty');
  exifList.innerHTML = '';
  const query = ($('exifFilter') as HTMLInputElement).value.trim().toLowerCase();
  const rows = exifRows.filter(r =>
    (!exifMainOnly || EXIF_MAIN_KEYS.has(r.key)) &&
    (!query || r.label.toLowerCase().includes(query) || r.value.toLowerCase().includes(query) || r.key.toLowerCase().includes(query)),
  );
  if (!rows.length) {
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');
  for (const r of rows) {
    const row = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = r.label;
    const dd = document.createElement('dd');
    dd.textContent = r.value;
    if (r.key === 'LivePhoto') {
      dd.classList.add('clickable');
      dd.title = t('live.hint');
      dd.addEventListener('click', async () => {
        if (!exifLiveVideo) return;
        try {
          await OpenWithSystem(exifLiveVideo);
          showToast(t('live.opened') + baseOf(exifLiveVideo), 'ok');
        } catch (e) {
          showError(localizeError(e));
        }
      });
    }
    row.append(dt, dd);
    exifList.appendChild(row);
  }
}

$('exifFilter').addEventListener('input', renderExifRows);
$('exifMainBtn').addEventListener('click', () => {
  exifMainOnly = !exifMainOnly;
  localStorage.setItem('heiclens.exifMain', exifMainOnly ? '1' : '0');
  $('exifMainBtn').textContent = t(exifMainOnly ? 'exif.allFields' : 'exif.mainOnly');
  $('exifMainBtn').classList.toggle('active', exifMainOnly);
  renderExifRows();
});
$('exifCopyBtn').addEventListener('click', async () => {
  if (!exifRows.length) return;
  const text = exifRows.map(r => `${r.label}: ${r.value}`).join('\n');
  try {
    await CopyText(text);
    showToast(t('exif.copied'), 'ok');
  } catch (e) {
    showError(localizeError(e));
  }
});
$('exifBtn').addEventListener('click', () => {
  exifPanel.classList.toggle('open');
  if (exifPanel.classList.contains('open')) {
    void refreshExif().catch(e => showError(localizeError(e)));
  } else {
    closeExifPanel();
  }
});
$('exifClose').addEventListener('click', closeExifPanel);

$('liveBadge').addEventListener('click', async () => {
  if (!liveVideoPath) return;
  try {
    await OpenWithSystem(liveVideoPath);
    showToast(t('live.opened') + baseOf(liveVideoPath), 'ok');
  } catch (e) {
    showError(localizeError(e));
  }
});

$('prevFrameBtn').addEventListener('click', () => stepFrame(-1));
$('nextFrameBtn').addEventListener('click', () => stepFrame(1));

// --- контекстное меню (ПКМ по изображению) ---
const ctxMenu = $('ctxMenu');
function hideContextMenu() {
  ctxMenu.classList.add('hidden');
}
function showContextMenu(x: number, y: number) {
  ctxMenu.classList.remove('hidden');
  const r = ctxMenu.getBoundingClientRect();
  ctxMenu.style.left = `${Math.min(x, window.innerWidth - r.width - 8)}px`;
  ctxMenu.style.top = `${Math.min(y, window.innerHeight - r.height - 8)}px`;
}
stage.addEventListener('contextmenu', e => {
  if (!currentPath) return;
  e.preventDefault();
  showContextMenu(e.clientX, e.clientY);
});
document.addEventListener('pointerdown', e => {
  if (!ctxMenu.contains(e.target as Node)) hideContextMenu();
});
window.addEventListener('blur', hideContextMenu);
window.addEventListener('resize', hideContextMenu);
$('ctxSave').addEventListener('click', () => {
  hideContextMenu();
  $('saveBtn').click();
});
$('ctxCopy').addEventListener('click', async () => {
  hideContextMenu();
  if (!currentPath) return;
  try {
    await CopyPath(currentPath);
    showToast(t('ctx.copied'), 'ok');
  } catch (e) {
    showError(localizeError(e));
  }
});
$('ctxExplorer').addEventListener('click', async () => {
  hideContextMenu();
  if (!currentPath) return;
  try {
    await OpenInExplorer(currentPath);
  } catch (e) {
    showError(localizeError(e));
  }
});
$('ctxRotate').addEventListener('click', () => {
  hideContextMenu();
  rotateCurrent();
});
$('ctxDelete').addEventListener('click', async () => {
  hideContextMenu();
  if (!currentPath) return;
  if (!window.confirm(t('delete.confirm'))) return;
  try {
    await DeleteFile(currentPath);
    showToast(t('delete.done'), 'ok');
    await refreshFolder(true);
  } catch (e) {
    showError(localizeError(e));
  }
});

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
    stopSlideshow();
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
  if (document.querySelector('dialog[open]')) return;
  const target = e.target as HTMLElement | null;
  const tag = target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (target?.isContentEditable) return;
  // Space/Enter на сфокусированной кнопке/ссылке должны активировать её, а не листать кадры.
  if ((e.key === ' ' || e.key === 'Enter') && target?.closest?.('button, a, summary, [role="button"]')) return;
  if (e.key === 'F5') { e.preventDefault(); void refreshFolder(true); return; }
  if (e.code === 'KeyR') { e.preventDefault(); rotateCurrent(); return; }
  if (e.code === 'KeyF') { e.preventDefault(); toggleFullscreen(); return; }
  if (e.code === 'KeyV') { e.preventDefault(); cycleStripMode(); return; }
  if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) stopSlideshow();
  switch (e.key) {
    case 'ArrowRight':
      e.preventDefault();
      if (e.repeat) throttledStep(1);
      else { lastStepAt = performance.now(); step(1); }
      break;
    case ' ':
      e.preventDefault();
      if (slideOn) stopSlideshow();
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
      void upgradeToFull(true);
      break;
    case '0':
      e.preventDefault();
      resetFit();
      break;
    case 'PageDown':
    case ']':
      e.preventDefault();
      stepFrame(1);
      break;
    case 'PageUp':
    case '[':
      e.preventDefault();
      stepFrame(-1);
      break;
    case 'Escape':
      hideToast();
      closeExifPanel();
      hideContextMenu();
      break;
  }
});

// --- zoom / pan / fit ---
let imgW = 0, imgH = 0;
let scale = 1, fitScale = 1, panX = 0, panY = 0;
let mode: 'fit' | 'custom' = 'fit';
let raf = 0;

function applyTransform() {
  if (!imgW || !imgH) return;
  const r = stage.getBoundingClientRect();
  const w = imgW * scale;
  const h = imgH * scale;
  const tx = (r.width - w) / 2 + panX;
  const ty = (r.height - h) / 2 + panY;
  // Меняем layout-размер вместо CSS transform: иначе WebView2/Chromium при
  // дробном масштабе разбивает большой <img> на смещённые GPU-тайлы.
  viewer.style.left = `${tx}px`;
  viewer.style.top = `${ty}px`;
  viewer.style.width = `${w}px`;
  viewer.style.height = `${h}px`;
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
  if (scale > 1.0001) void upgradeToFull(false);
}

async function upgradeToFull(actual: boolean) {
  if (!currentPath || !currentStamp || shownKind === 'full') return;
  const path = currentPath;
  const stamp = currentStamp;
  const frame = currentFrame;
  const seq = fullUpgradeSeq;
  try {
    const url = await getImage(path, stamp, 'full', false, frame, currentRotation);
    if (!shouldApplyUpgrade(seq, fullUpgradeSeq, path, currentPath, frame, currentFrame)) return;
    if ((shownKind as string) === 'full') return;
    pendingFullSwap = {
      mode: actual ? 'actual' : 'preserve',
      scale,
      panX,
      panY,
      oldW: imgW,
      oldH: imgH,
    };
    shownKind = 'full';
    viewer.src = url;
  } catch { /* остаёмся на превью */ }
}
function zoomAtCenter(next: number) {
  const r = stage.getBoundingClientRect();
  zoomAt(r.width / 2, r.height / 2, next);
}
function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
}

new ResizeObserver(computeFit).observe(stage);
viewer.addEventListener('error', () => {
  if (!viewer.getAttribute('src')) return;
  hideSpinner();
  stopSpinnerClock();
  viewer.classList.remove('loaded');
  if (shownKind === 'preview' && !fallbackTried && currentPath && currentStamp) {
    fallbackTried = true;
    const path = currentPath;
    const stamp = currentStamp;
    const frame = currentFrame;
    const seq = fullUpgradeSeq;
    void getImage(path, stamp, 'full', false, frame, currentRotation)
      .then(url => {
        if (seq !== fullUpgradeSeq || path !== currentPath || frame !== currentFrame) return;
        shownKind = 'full';
        pendingFullSwap = null;
        viewer.src = url;
      })
      .catch(() => showError(t('error.imageLoadFailed')));
    return;
  }
  showError(t('error.imageLoadFailed'));
});
viewer.addEventListener('load', () => {
  viewer.classList.add('loaded');
  imgW = viewer.naturalWidth;
  imgH = viewer.naturalHeight;
  const swap = pendingFullSwap;
  pendingFullSwap = null;
  const r = stage.getBoundingClientRect();
  const next = computeUpgradedView(swap, imgW, imgH, r.width, r.height);
  fitScale = next.fitScale;
  if (swap) {
    mode = next.mode;
    scale = next.scale;
    panX = next.panX;
    panY = next.panY;
  } else {
    mode = 'fit';
    scale = fitScale;
    panX = 0;
    panY = 0;
  }
  scheduleApply();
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
  if (mode === 'fit') {
    zoomAtCenter(1);
    void upgradeToFull(true);
  } else {
    resetFit();
  }
});
$('zoomFitBtn').addEventListener('click', resetFit);
$('zoomActualBtn').addEventListener('click', () => {
  zoomAtCenter(1);
  void upgradeToFull(true);
});

applyStripMode();

filmstrip.addEventListener('scroll', () => {
  if (stripMode === 'carousel') return;
  if (thumbRaf) return;
  thumbRaf = requestAnimationFrame(() => {
    thumbRaf = 0;
    updateFilmstripWindow(false);
  });
}, { passive: true });
if (typeof ResizeObserver !== 'undefined') {
  const thumbResizeObserver = new ResizeObserver(() => {
    if (items.length >= 2 && stripMode !== 'carousel') {
      lastFilmstripKey = '';
      updateFilmstripWindow(true);
    }
  });
  thumbResizeObserver.observe(filmstrip);
}

// --- фильтр/сортировка и недавние папки ---
const filterSel = $<HTMLSelectElement>('filterSel');
const sortSel = $<HTMLSelectElement>('sortSel');
filterSel.value = formatFilter;
sortSel.value = sortMode;
filterSel.addEventListener('change', () => {
  formatFilter = filterSel.value as FormatFilter;
  localStorage.setItem('heiclens.filter', formatFilter);
  applyViewControls();
});
sortSel.addEventListener('change', () => {
  sortMode = sortSel.value as SortMode;
  localStorage.setItem('heiclens.sort', sortMode);
  applyViewControls();
});
$('recentBtn').addEventListener('click', () => {
  renderRecentDialog();
  ($('recentDlg') as HTMLDialogElement).showModal();
});
$('recentClose').addEventListener('click', () => ($('recentDlg') as HTMLDialogElement).close());

// --- проверка окружения (кэш/движок) ---
void (async () => {
  try {
    const issues = await Health();
    if (issues.length) showError(localizeError(issues[0]));
  } catch { /* не критично */ }
})();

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
    .catch(e => showError(localizeError(e)));
});
// openSettings резолвится при ОТКРЫТИИ диалога, не при сохранении:
// интервал перечитываем по close (после «Сохранить» или ✕) и применяем к идущему показу.
$('settingsDlg').addEventListener('close', () => {
  invalidateImageCache();
  syncTheme();
  void loadSlideSec().then(() => { if (slideOn) startSlideshow(); });
});
$('aboutBtn').addEventListener('click', () => ($('aboutDlg') as HTMLDialogElement).showModal());
$('aboutClose').addEventListener('click', () => ($('aboutDlg') as HTMLDialogElement).close());
$('diagBtn').addEventListener('click', async () => {
  try {
    const dest = await ExportDiagnostics();
    if (dest) showToast(t('diag.saved') + dest, 'ok');
  } catch (e) {
    showError(localizeError(e));
  }
});