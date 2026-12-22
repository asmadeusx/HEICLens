// Переключатель языка + живая версия (GitHub API, fallback на version.json).
(function () {
  const i18n = window.HEICLensI18n;
  const btn = document.getElementById('langToggle');

  function sync() {
    i18n.apply();
    btn.textContent = i18n.t('lang.toggle');
    document.title = i18n.t('page.title');
  }
  btn.addEventListener('click', () => { i18n.toggle(); sync(); });
  sync();

  (async () => {
    let tag = '', date = '';
    try {
      const r = await fetch('https://api.github.com/repos/asmadeusx/HEICLens/releases/latest');
      if (r.ok) {
        const j = await r.json();
        tag = j.tag_name || '';
        date = (j.published_at || '').slice(0, 10);
        // точная ссылка на версионный архив: HEICLens-v<...>-win-x64.zip
        const asset = (j.assets || []).find(a => /^HEICLens-v.*\.zip$/.test(a.name));
        if (asset) document.getElementById('downloadBtn').href = asset.browser_download_url;
      }
    } catch { /* offline / rate limit → кнопка остаётся на /releases/latest */ }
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