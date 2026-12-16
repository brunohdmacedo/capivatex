/* Links de download: aponta para o último release do GitHub e, se houver, para cada arquivo. */
(() => {
  const REPO = 'brunohdmacedo/capivatex';
  const root = document.querySelector('[data-downloads]');
  if (!root) return;
  const status = root.querySelector('[data-dl-status]');
  const fmt = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} KB`);

  // Destaca o sistema do visitante.
  const ua = navigator.userAgent;
  const os = /Android/i.test(ua)
    ? ''
    : /Windows/i.test(ua)
      ? 'windows'
      : /Mac/i.test(ua)
        ? 'macos'
        : /Linux|X11/i.test(ua)
          ? 'linux'
          : '';
  root.querySelector(`[data-os="${os}"]`)?.classList.add('rec');

  // Versão ativa: a do último Release do GitHub; sem rede, a mais recente das novidades.
  const current = root.querySelector('[data-current-version]');
  fetch('changelog.json', { cache: 'no-cache' })
    .then((r) => r.json())
    .then((d) => {
      const e = d.entries && d.entries[0];
      if (current && e) current.textContent = `Versão ativa: ${e.version} · ${e.date}`;
    })
    .catch(() => {});

  const setStatus = (text) => {
    if (status) status.textContent = text;
  };
  fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
  })
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    })
    .then((rel) => {
      if (current && rel.tag_name) {
        const day = new Date(rel.published_at).toISOString().slice(0, 10);
        current.textContent = `Versão ativa: ${rel.tag_name} · ${day}`;
      }
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      let found = 0;
      root.querySelectorAll('[data-match]').forEach((a) => {
        const re = new RegExp(a.dataset.match, 'i');
        const asset = assets.find((x) => re.test(x.name));
        if (!asset || !/^https:\/\/github\.com\//.test(asset.browser_download_url)) return;
        a.href = asset.browser_download_url;
        const small = a.querySelector('small');
        if (small) small.textContent = `${asset.name} · ${fmt(asset.size)}`;
        a.removeAttribute('aria-disabled');
        found++;
      });
      setStatus(
        found
          ? `Versão ${rel.tag_name} · ${new Date(rel.published_at).toLocaleDateString('pt-BR')}`
          : `Versão ${rel.tag_name}: os instaladores ainda estão sendo gerados. Veja a página de releases.`,
      );
    })
    .catch(() =>
      setStatus(
        'Os botões abrem a última versão no GitHub. Se ainda não houver instaladores publicados, compile do código-fonte (veja "Começar").',
      ),
    );

  // Botão "Copiar" do comando do macOS.
  document.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const text = document.querySelector(btn.dataset.copy)?.textContent ?? '';
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = 'Copiado!';
      } catch {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector(btn.dataset.copy));
        getSelection().removeAllRanges();
        getSelection().addRange(range);
        btn.textContent = 'Selecionado: Ctrl/Cmd+C';
      }
      setTimeout(() => (btn.textContent = 'Copiar'), 2500);
    });
  });
})();
