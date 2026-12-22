export type Theme = 'dark' | 'light';
const STORAGE = 'heiclens.theme';

export function getTheme(): Theme {
  const v = localStorage.getItem(STORAGE);
  return v === 'light' ? 'light' : 'dark'; // дефолт тёмная
}

export function setTheme(t: Theme): void {
  localStorage.setItem(STORAGE, t);
  document.documentElement.dataset.theme = t;
  document.body.dataset.theme = t;
}

export function toggleTheme(): Theme {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  setTheme(next);
  return next;
}

setTheme(getTheme());