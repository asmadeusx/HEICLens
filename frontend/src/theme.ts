export type Theme = 'dark' | 'light' | 'system';
const STORAGE = 'heiclens.theme';

const mq = window.matchMedia('(prefers-color-scheme: dark)');

function resolveSystem(): 'dark' | 'light' {
  return mq.matches ? 'dark' : 'light';
}

export function getTheme(): Theme {
  const v = localStorage.getItem(STORAGE);
  if (v === 'light' || v === 'dark' || v === 'system') return v;
  return 'system'; // дефолт: как в системе
}

export function setTheme(t: Theme): void {
  localStorage.setItem(STORAGE, t);
  applyTheme();
}

function applyTheme(): void {
  const stored = getTheme();
  const resolved = stored === 'system' ? resolveSystem() : stored;
  document.documentElement.dataset.theme = resolved;
  document.body.dataset.theme = resolved;
}

// Реактивность на смену системной темы (если выбран "system").
mq.addEventListener('change', () => {
  if (getTheme() === 'system') applyTheme();
});

applyTheme();

export function toggleTheme(): Theme {
  const current = getTheme();
  const next = current === 'dark' ? 'light' : 'dark'; // system → dark, dark → light, light → dark
  setTheme(next);
  return next;
}