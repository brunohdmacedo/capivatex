/* Renderiza changelog.json em qualquer elemento [data-changelog]. Sem innerHTML. */
(() => {
  const SCOPE = { app: 'Aplicativo', site: 'Site' };
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const card = (e, open) => {
    const art = el('article', 'reveal in');
    art.dataset.scope = e.scope.join(' ');
    const box = el('details');
    box.open = open;
    const head = el('summary');
    const h = el('h3');
    h.append(el('span', 'tag', e.version), document.createTextNode(e.title));
    const t = el('time', null, e.date);
    t.dateTime = e.date;
    h.append(t);
    const sc = el('p', 'scopes');
    for (const s of e.scope) sc.append(el('span', 'chip', SCOPE[s] ?? s));
    const ul = el('ul');
    for (const i of e.items) ul.append(el('li', null, i));
    head.append(h, sc);
    box.append(head, ul);
    art.append(box);
    return art;
  };
  const mount = async (root) => {
    const limit = Number(root.dataset.limit) || Infinity;
    try {
      const res = await fetch(root.dataset.src || 'changelog.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(String(res.status));
      const { entries } = await res.json();
      const list = el('div', 'log');
      const render = (q, scope) => {
        list.replaceChildren();
        const f = entries
          .filter((e) => !scope || e.scope.includes(scope))
          .filter((e) => !q || JSON.stringify(e).toLowerCase().includes(q.toLowerCase()))
          .slice(0, limit);
        if (!f.length) list.append(el('p', 'sub', 'Nenhuma atualização encontrada.'));
        // A mais recente vem aberta; as outras abrem com um clique.
        f.forEach((e, i) => list.append(card(e, i === 0)));
      };
      const setAll = (open) =>
        list.querySelectorAll('details').forEach((d) => {
          d.open = open;
        });
      const toggles = el('div', 'toggles');
      for (const [label, open] of [
        ['Expandir tudo', true],
        ['Recolher tudo', false],
      ]) {
        const b = el('button', null, label);
        b.type = 'button';
        b.addEventListener('click', () => setAll(open));
        toggles.append(b);
      }
      if (root.dataset.controls !== undefined) {
        const bar = el('div', 'bar');
        const q = el('input');
        q.type = 'search';
        q.placeholder = 'Buscar nas atualizações';
        q.setAttribute('aria-label', 'Buscar nas atualizações');
        const sel = el('select');
        sel.setAttribute('aria-label', 'Filtrar por origem');
        for (const [v, l] of [
          ['', 'Tudo'],
          ['app', 'Aplicativo'],
          ['site', 'Site'],
        ]) {
          const o = el('option', null, l);
          o.value = v;
          sel.append(o);
        }
        const go = () => render(q.value.trim(), sel.value);
        q.addEventListener('input', go);
        sel.addEventListener('change', go);
        bar.append(q, sel);
        bar.append(toggles);
        root.replaceChildren(bar, list);
      } else root.replaceChildren(toggles, list);
      render('', '');
    } catch {
      root.replaceChildren(
        el('p', 'sub', 'Não foi possível carregar as novidades agora. Abra a página pela web.'),
      );
    }
  };
  document.querySelectorAll('[data-changelog]').forEach((n) => void mount(n));
})();
