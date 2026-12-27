// Минимальный DOM-стенд для проверки логики лендинга (i18n + тема) без браузера.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const storage = new Map();

function makeEl(dataset = {}) {
  const attrs = {};
  return {
    dataset,
    textContent: '',
    innerHTML: '',
    style: { setProperty() {} },
    classList: { toggle() {}, add() {}, remove() {} },
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return attrs[k] ?? null; },
    _handlers: {},
    addEventListener(name, fn) { this._handlers[name] = fn; },
    querySelector() { return null; },
    appendChild() {},
    append() {},
    contains() { return false; },
  };
}

const i18nEls = [makeEl({ i18n: 'hero.download' })];
const altEls = [makeEl({ i18nAlt: 'alt.screenshot' })];
const contentEls = [makeEl({ i18nContent: 'demo.title' })];
const meta = makeEl();
const themeBtn = makeEl();
const top = makeEl();
const versionEls = {
  version: makeEl(),
  heroVersion: makeEl(),
  footVersion: makeEl(),
  downloadBtn: makeEl(),
};
const body = { dataset: {}, classList: { add() {} } };
const html = { lang: 'ru', dataset: {} };
const document = {
  readyState: 'complete',
  title: '',
  documentElement: html,
  body,
  querySelectorAll(sel) {
    if (sel === '[data-i18n]') return i18nEls;
    if (sel === '[data-i18n-alt]') return altEls;
    if (sel === '[data-i18n-content]') return contentEls;
    return [];
  },
  querySelector(sel) {
    if (sel === 'meta[name="description"]') return meta;
    if (sel === '.top') return top;
    return null;
  },
  getElementById(id) {
    if (id === 'themeToggle') return themeBtn;
    return versionEls[id] ?? null;
  },
  addEventListener() {},
};
const localStorage = {
  getItem(k) { return storage.has(k) ? storage.get(k) : null; },
  setItem(k, v) { storage.set(k, String(v)); },
};
const matchMedia = () => ({ matches: true, addEventListener() {} });
const fetchStub = () => Promise.resolve({ ok: false, json: async () => ({}) });
const window = {
  document,
  localStorage,
  matchMedia,
  addEventListener() {},
  innerWidth: 1440,
  innerHeight: 900,
  scrollY: 0,
  requestAnimationFrame: fn => { fn(); return 1; },
  fetch: fetchStub,
};
const ctx = vm.createContext({
  window,
  document,
  localStorage,
  fetch: fetchStub,
  matchMedia,
  requestAnimationFrame: window.requestAnimationFrame,
  IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} },
  console,
  Promise,
  JSON,
});

vm.runInContext(fs.readFileSync(path.join(root, 'docs/assets/js/i18n.js'), 'utf8'), ctx);
const i18n = window.HEICLensI18n;
assert.equal(i18n.lang, 'ru');
assert.equal(i18n.t('hero.download'), 'Скачать для Windows');
assert.equal(i18nEls[0].textContent, 'Скачать для Windows');
assert.equal(altEls[0].getAttribute('alt'), 'Интерфейс HEICLens с открытым фото и лентой миниатюр');
assert.equal(contentEls[0].getAttribute('content'), 'Как это выглядит в движении');
assert.equal(document.title, 'HEICLens — портативный просмотр HEIC / HEIF / AVIF / WEBP для Windows');

i18n.setLang('en');
assert.equal(localStorage.getItem('heiclens.lang'), 'en');
assert.equal(i18n.lang, 'en');
assert.equal(i18nEls[0].textContent, 'Download for Windows');
assert.equal(html.lang, 'en');

// Кастомные ключи title/description для страницы changelog
body.dataset.titleKey = 'changelog.pageTitle';
body.dataset.descKey = 'changelog.metaDescription';
i18n.apply();
assert.equal(document.title, 'HEICLens — changelog & roadmap');
assert.equal(meta.getAttribute('content'), 'HEICLens version history and roadmap: new features, fixes and ideas.');

// main.js: переключение темы и сохранение
vm.runInContext(fs.readFileSync(path.join(root, 'docs/assets/js/main.js'), 'utf8'), ctx);
assert.equal(html.dataset.theme, 'dark');
assert.equal(themeBtn.textContent, '☀');
assert.equal(typeof themeBtn._handlers.click, 'function');
themeBtn._handlers.click();
assert.equal(html.dataset.theme, 'light');
assert.equal(themeBtn.textContent, '🌙');
assert.equal(localStorage.getItem('heiclens.landingTheme'), 'light');
themeBtn._handlers.click();
assert.equal(html.dataset.theme, 'dark');
assert.equal(localStorage.getItem('heiclens.landingTheme'), 'dark');

console.log('OK: landing JS tests passed');
