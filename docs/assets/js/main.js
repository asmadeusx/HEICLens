// Переключатель языка, живая версия, reveal-анимации и интерактив лендинга.
(function () {
  const i18n = window.HEICLensI18n;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Тема лендинга (тёмная по умолчанию, светло-тёмная сохраняется)
  const THEME_KEY = 'heiclens.landingTheme';
  let theme = localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  function applyTheme() {
    document.documentElement.dataset.theme = theme;
    const btn = document.getElementById('themeToggle');
    if (btn) {
      btn.textContent = theme === 'dark' ? '☀' : '🌙';
      btn.title = i18n.t(theme === 'dark' ? 'theme.toLight' : 'theme.toDark');
      btn.setAttribute('aria-label', btn.title);
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === 'dark' ? '#070b18' : '#f3f5ff';
  }
  applyTheme();
  document.getElementById('themeToggle')?.addEventListener('click', () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, theme);
    applyTheme();
  });

  function syncFlags() {
    document.querySelectorAll('.flag-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.lang === i18n.lang);
    });
  }
  function sync() {
    i18n.apply();
    syncFlags();
    applyTheme();
  }
  document.querySelectorAll('.flag-btn').forEach(b => {
    b.addEventListener('click', () => { i18n.setLang(b.dataset.lang); sync(); });
  });
  sync();

  // Живая версия и ссылка на скачивание последнего стабильного релиза
  (async () => {
    let tag = '', date = '';
    try {
      const r = await fetch('https://api.github.com/repos/asmadeusx/HEICLens/releases?per_page=10');
      if (r.ok) {
        const list = await r.json();
        const rel = list.find(x => x && !x.draft && !x.prerelease) || list.find(x => x && !x.draft);
        if (rel) {
          tag = rel.tag_name || '';
          date = (rel.published_at || '').slice(0, 10);
          const asset = (rel.assets || []).find(a => /^HEICLens-v.*-win-x64\.zip$/.test(a.name));
          const dl = document.getElementById('downloadBtn');
          if (asset && dl) dl.href = asset.browser_download_url;
        }
      }
    } catch { /* offline / rate limit → fallback ниже */ }
    if (!tag) {
      try {
        const j = await (await fetch('version.json')).json();
        tag = 'v' + j.version;
        date = j.date || '';
      } catch { /* ignore */ }
    }
    const text = tag ? tag + (date ? ' · ' + date : '') : '—';
    const v = document.getElementById('version');
    if (v) v.textContent = text;
    const hv = document.getElementById('heroVersion');
    if (hv) hv.textContent = tag || '—';
    const plain = tag.replace(/^v/, '');
    document.querySelectorAll('.ver-plain').forEach(el => { el.textContent = plain || '…'; });
    const foot = document.getElementById('footVersion');
    if (foot) foot.textContent = text === '—' ? '' : text;
  })();

  // Sticky header тень при скролле
  const top = document.querySelector('.top');
  const onScroll = () => top && top.classList.toggle('scrolled', window.scrollY > 12);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  // Reveal-анимации с задержкой по группам
  const reveals = [...document.querySelectorAll('.reveal')];
  if (reduced || !('IntersectionObserver' in window)) {
    document.body.classList.add('no-io');
    reveals.forEach(el => el.classList.add('in-view'));
  } else {
    const io = new IntersectionObserver(entries => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        const parent = en.target.parentElement;
        const siblings = parent ? [...parent.querySelectorAll(':scope > .reveal')] : [];
        const idx = Math.max(0, siblings.indexOf(en.target));
        en.target.style.setProperty('--delay', `${Math.min(idx, 6) * 70}ms`);
        en.target.classList.add('in-view');
        io.unobserve(en.target);
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    reveals.forEach(el => io.observe(el));
  }

  // Подсветка активного раздела в меню
  const navLinks = [...document.querySelectorAll('.nav a[href^="#"]')];
  if (navLinks.length && 'IntersectionObserver' in window) {
    const sections = navLinks
      .map(a => document.querySelector(a.getAttribute('href')))
      .filter(Boolean);
    const secIo = new IntersectionObserver(entries => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        navLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + en.target.id));
      }
    }, { rootMargin: '-35% 0px -55% 0px' });
    sections.forEach(s => secIo.observe(s));
  }

  // Мягкое свечение, следующее за курсором
  const hero = document.getElementById('heroVisual');
  if (hero && !reduced) {
    let raf = 0;
    hero.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const r = hero.getBoundingClientRect();
        hero.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`);
        hero.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`);
      });
    });
  }

  // Мягкое свечение на карточках
  if (!reduced) {
    document.querySelectorAll('.card').forEach(card => {
      card.addEventListener('pointermove', e => {
        if (e.pointerType === 'touch') return;
        const r = card.getBoundingClientRect();
        card.style.setProperty('--cx', `${((e.clientX - r.left) / r.width) * 100}%`);
        card.style.setProperty('--cy', `${((e.clientY - r.top) / r.height) * 100}%`);
      });
    });
  }
})();
