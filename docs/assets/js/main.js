// Переключатель языка + живая версия (GitHub API, fallback на version.json).
(function () {
  const i18n = window.HEICLensI18n;
  function syncFlags() {
    document.querySelectorAll('.flag-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.lang === i18n.lang);
    });
  }
  function sync() {
    i18n.apply();
    document.title = i18n.t('page.title');
    syncFlags();
  }
  document.querySelectorAll('.flag-btn').forEach(b => {
    b.addEventListener('click', () => { i18n.setLang(b.dataset.lang); sync(); });
  });
  sync();

  (async () => {
    let tag = '', date = '';
    try {
      // /releases/latest игнорирует pre-release — берём список и первый (свежий) релиз
      const r = await fetch('https://api.github.com/repos/asmadeusx/HEICLens/releases?per_page=1');
      if (r.ok) {
        const [rel] = await r.json();
        if (rel && !rel.draft) {
          tag = rel.tag_name || '';
          date = (rel.published_at || '').slice(0, 10);
          // точная ссылка на версионный архив: HEICLens-v<...>-win-x64.zip
          const asset = (rel.assets || []).find(a => /^HEICLens-v.*\.zip$/.test(a.name));
          if (asset) document.getElementById('downloadBtn').href = asset.browser_download_url;
        }
      }
    } catch { /* offline / rate limit → кнопка остаётся на /releases */ }
    if (!tag) {
      try {
        const j = await (await fetch('version.json')).json();
        tag = 'v' + j.version;
        date = j.date || '';
      } catch { /* ignore */ }
    }
    const text = tag ? tag + (date ? ' · ' + date : '') : '—';
    document.getElementById('version').textContent = text;
    document.getElementById('footVersion').textContent = text === '—' ? '' : text;
  })();
})();