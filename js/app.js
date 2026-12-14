/* Bimba — app boot. Renders the tool grid (search + filters), opens tool workspaces (optionally with files already
   chosen), wires language, responsible-use notices, offline proof and the service worker. */
(function (IL) {
  const primaryWrap = document.getElementById('primary');
  const grid = document.getElementById('grid');
  const ws = document.getElementById('ws');
  const wsBody = document.getElementById('wsBody');
  const wsTitle = document.getElementById('wsTitle');
  const wsIco = document.getElementById('wsIco');

  const name = (tool) => IL.t('tool.' + tool.id + '.t', tool.t);
  const desc = (tool) => IL.t('tool.' + tool.id + '.d', tool.d);

  // ---------- workspace ----------
  const closeHooks = [];
  IL.onClose = fn => { closeHooks.push(fn); };                      // run (once) when the workspace closes — e.g. to stop the camera
  let lastFocus = null;

  function openTool(tool) {
    const builder = IL.tools[tool.id];
    lastFocus = document.activeElement;
    IL.ctx = { tool, n: 0 };
    wsTitle.textContent = name(tool);
    wsIco.textContent = tool.ico;
    wsBody.innerHTML = '';
    ws.classList.add('open');
    document.body.classList.add('ws-open');
    try { history.replaceState(null, '', '#' + tool.id); } catch (e) {}
    if (typeof builder === 'function') IL.ethics.guard(tool, wsBody, root => builder(root));
    else wsBody.appendChild(IL.el('div', 'note', 'This tool failed to load. Check that js/tools/' + tool.id + '.js is present.'));
    IL.i18n.translateTree(wsBody);
    document.getElementById('wsClose').focus();
  }
  function closeWs() {
    closeHooks.splice(0).forEach(fn => { try { fn(); } catch (e) {} });
    ws.classList.remove('open'); document.body.classList.remove('ws-open'); wsBody.innerHTML = '';
    IL.inbox.clear(); IL.ctx = { tool: null, n: 0 };
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
  }
  // open a tool by id, optionally with files it should start with
  IL.openTool = function (id, files) {
    const tool = IL.registry.find(i => i.id === id); if (!tool) return;
    if (ws.classList.contains('open')) closeWs();
    IL.inbox.set(files || []);
    openTool(tool);
  };

  document.getElementById('wsClose').onclick = closeWs;
  ws.onclick = e => { if (e.target === ws) closeWs(); };
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && ws.classList.contains('open') && !document.querySelector('.modal.open')) closeWs();
  });
  window.addEventListener('hashchange', () => {
    const id = location.hash.slice(1), tool = IL.registry.find(i => i.id === id);
    if (tool && !ws.classList.contains('open')) { IL.inbox.clear(); openTool(tool); }
    else if (!id && ws.classList.contains('open')) closeWs();
  });

  function activate(el, tool) {
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.onclick = () => IL.openTool(tool.id);
    el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); IL.openTool(tool.id); } };
  }

  // ---------- grid ----------
  function chips(item) {
    let h = '';
    if (item.new) h += '<span class="chip new"></span>';
    if (item.ai) h += '<span class="chip ai"></span>';
    return h ? '<div class="chips">' + h + '</div>' : '';
  }
  function card(item) {
    const c = IL.el('div', 'card' + (item.soon ? ' soon' : ''));
    c.innerHTML =
      (item.soon ? '<span class="badge">soon</span>' : '<span class="arrow">→</span>') +
      `<div class="top"><span class="ico">${item.ico}</span><h3></h3></div><p></p>` + chips(item);
    c.querySelector('h3').textContent = name(item);
    c.querySelector('p').textContent = desc(item);
    const n = c.querySelector('.chip.new'); if (n) n.textContent = IL.t('badge.new');
    const a = c.querySelector('.chip.ai'); if (a) a.textContent = IL.t('badge.ai');
    if (!item.soon) activate(c, item);
    return c;
  }

  function render() {
    primaryWrap.innerHTML = ''; grid.innerHTML = '';
    const st = IL.hub.state, filtering = !!st.q || st.g !== 'all';
    // split the registry into sections (primaries form "Essentials")
    const sections = [{ g: 'grp.main', items: [] }];
    IL.registry.forEach(it => {
      if (it.g) sections.push({ g: it.g, items: [] });
      else if (it.primary) sections[0].items.push(it);
      else sections[sections.length - 1].items.push(it);
    });
    if (!filtering) {
      const primaries = sections[0].items;
      if (primaries.length) {
        const row = IL.el('div', 'primary-tools');
        primaries.forEach(tool => {
          const c = IL.el('div', 'ptool');
          c.innerHTML = '<span class="go">→</span>' + `<div class="pico">${tool.ico}</div><h3></h3><p></p>`;
          c.querySelector('h3').textContent = name(tool);
          c.querySelector('p').textContent = desc(tool);
          activate(c, tool);
          row.appendChild(c);
        });
        primaryWrap.appendChild(row);
      }
    }
    let shown = 0;
    sections.forEach((sec, i) => {
      if (!filtering && i === 0) return;
      if (st.g !== 'all' && sec.g !== st.g) return;
      const items = sec.items.filter(it => IL.hub.visible(it));
      if (!items.length) return;
      const s = IL.el('div', 'section');
      s.innerHTML = '<div class="sec-head"><h2></h2><span class="rule"></span></div>';
      s.querySelector('h2').textContent = IL.t(sec.g);
      const g = IL.el('div', 'grid'); items.forEach(it => { g.appendChild(card(it)); shown++; });
      s.appendChild(g); grid.appendChild(s);
    });
    if (filtering && !shown) grid.appendChild(IL.el('div', 'empty-res', '')).textContent = IL.t('hub.none', { q: st.q });
  }
  IL.render = render;

  // ---------- boot ----------
  IL.i18n.setGlobals({ n: IL.registry.filter(i => i.id && !i.soon).length });
  IL.i18n.buildSelector(document.querySelector('.nav-tag'));
  IL.i18n.observe(ws);
  document.addEventListener('il-lang', () => { render(); IL.hub.renderChips(); });
  IL.i18n.set(IL.i18n.detect(), false);          // applies static text, fires il-lang → render()
  if (!grid.children.length) { render(); IL.hub.renderChips(); }

  const start = document.getElementById('startBtn');
  if (start) start.onclick = () => { const t = document.getElementById('tasks'); if (t) t.scrollIntoView({ behavior: 'smooth' }); };

  IL.ethics.init();
  IL.hub.init();
  const deep = IL.registry.find(i => i.id === location.hash.slice(1));
  if (deep) IL.openTool(deep.id);

  // works offline after the first visit (core files + any model you have used are cached)
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})(window.Bimba);
