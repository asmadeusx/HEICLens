// Проверяет синхронность ключей RU/EN в i18n приложения и лендинга,
// а также что все data-i18n / t('...') ключи существуют в словарях.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

function parseDict(file, langs) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const dict = {};
  let current = null;
  for (const line of lines) {
    const langMatch = /^\s*(ru|en):\s*\{/.exec(line);
    if (langMatch) {
      current = langMatch[1];
      dict[current] ??= new Set();
      continue;
    }
    if (/^\s{0,2}\},?\s*$/.test(line) && current) {
      current = null;
      continue;
    }
    if (!current) continue;
    const keyMatch = /^\s*'([^']+)'\s*:/.exec(line);
    if (keyMatch) dict[current].add(keyMatch[1]);
  }
  for (const lang of langs) dict[lang] ??= new Set();
  return dict;
}

function usedKeysFromHtml(file) {
  const html = fs.readFileSync(file, 'utf8');
  const keys = new Set();
  for (const m of html.matchAll(/data-i18n="([^"]+)"/g)) keys.add(m[1]);
  for (const m of html.matchAll(/data-i18n-placeholder="([^"]+)"/g)) keys.add(m[1]);
  for (const m of html.matchAll(/data-i18n-alt="([^"]+)"/g)) keys.add(m[1]);
  for (const m of html.matchAll(/data-i18n-content="([^"]+)"/g)) keys.add(m[1]);
  return keys;
}

const NON_I18N_DOTTED = new Set(['slideshow.sec', 'cache.max_mb', 'cache.purge_on_exit', 'jpeg.quality', 'log.enabled', 'last.path']);

function usedDynamicKeys(files, namespaces) {
  const keys = new Set();
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/['"`]([a-z][A-Za-z0-9]*\.[A-Za-z0-9_.]+)['"`]/g)) {
      const key = m[1];
      if (NON_I18N_DOTTED.has(key)) continue;
      if (namespaces.has(key.split('.')[0])) keys.add(key);
    }
  }
  return keys;
}

function listFiles(dir, ext) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'e2e') continue;
      out.push(...listFiles(full, ext));
    } else if (entry.name.endsWith(ext)) {
      out.push(full);
    }
  }
  return out;
}

function usedKeysFromTs(dir) {
  const keys = new Set();
  const files = listFiles(dir, '.ts').filter(f => !f.endsWith('.test.ts') && !f.endsWith('i18n.ts'));
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/\bt\(\s*'([^']+)'/g)) keys.add(m[1]);
  }
  return keys;
}

function check(name, ru, en, used) {
  let bad = 0;
  const onlyRu = [...ru].filter(k => !en.has(k));
  const onlyEn = [...en].filter(k => !ru.has(k));
  if (onlyRu.length) {
    console.error(`[${name}] keys only in RU: ${onlyRu.join(', ')}`);
    bad++;
  }
  if (onlyEn.length) {
    console.error(`[${name}] keys only in EN: ${onlyEn.join(', ')}`);
    bad++;
  }
  const missing = [...used].filter(k => !ru.has(k) || !en.has(k));
  if (missing.length) {
    console.error(`[${name}] used but missing in dictionary: ${missing.join(', ')}`);
    bad++;
  }
  if (!bad) console.log(`OK: ${name} i18n (${ru.size} keys RU/EN)`);
  return bad;
}

let failed = 0;
const app = parseDict(path.join(root, 'frontend/src/i18n.ts'), ['ru', 'en']);
const appNamespaces = new Set([...app.ru].map(k => k.split('.')[0]));
const appUsed = new Set([
  ...usedKeysFromHtml(path.join(root, 'frontend/index.html')),
  ...usedKeysFromTs(path.join(root, 'frontend/src')),
  ...usedDynamicKeys(
    [
      ...listFiles(path.join(root, 'frontend/src'), '.ts').filter(f => !f.endsWith('.test.ts') && !f.endsWith('i18n.ts')),
    ],
    appNamespaces,
  ),
]);
failed += check('app', app.ru, app.en, appUsed);

const docs = parseDict(path.join(root, 'docs/assets/js/i18n.js'), ['ru', 'en']);
const docsNamespaces = new Set([...docs.ru].map(k => k.split('.')[0]));
const docsUsed = new Set();
for (const name of fs.readdirSync(path.join(root, 'docs'))) {
  if (name.endsWith('.html')) {
    for (const k of usedKeysFromHtml(path.join(root, 'docs', name))) docsUsed.add(k);
  }
}
for (const k of usedDynamicKeys([path.join(root, 'docs/assets/js/main.js')], docsNamespaces)) docsUsed.add(k);
failed += check('landing', docs.ru, docs.en, docsUsed);

if (failed) process.exit(1);
