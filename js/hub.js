/* Bimba — task-first home: global drop zone, paste, "What do you want to do?" chooser, intent chips, search + filters,
   and files shared into the installed app (PWA share target). Files stay in this tab; nothing is uploaded. */
(function (IL) {
  const state = { q: '', g: 'all' };
  // tool id → intent key (the phrase people actually think in)
  const INTENT = {
    compress: 'in.smaller', targetsize: 'in.exact', convert: 'in.format', resize: 'in.resize', crop: 'in.crop', transform: 'in.rotate',
    adjust: 'in.adjust', watermark: 'in.watermark', restore: 'in.fix', bgremove: 'in.bg', upscale: 'in.enlarge', ocr: 'in.text',
    docscan: 'in.scan', imgpdf: 'in.pdf', pdf2img: 'in.pdfimg', searchable: 'in.search', exif: 'in.privacy', heic: 'in.heic',
    favicon: 'in.favicon', pixeldiff: 'in.diff'
  };
  const HOME = ['compress', 'targetsize', 'convert', 'resize', 'bgremove', 'ocr', 'docscan', 'imgpdf', 'pdf2img', 'searchable', 'restore', 'exif', 'upscale', 'heic'];
  const tools = () => IL.registry.filter(i => i.id && !i.soon);
  const byId = id => IL.registry.find(i => i.id === id);
  const toolName = t => IL.t('tool.' + t.id + '.t', t.t);
  const toolDesc = t => IL.t('tool.' + t.id + '.d', t.d);
  const intent = t => IL.t(INTENT[t.id] || ('tool.' + t.id + '.t'), t.t);
  const norm = s => String(s || '').toLowerCase();

  // ---------- search / filter (used by app.js when it draws the grid) ----------
  function visible(item) {
    if (state.q) {
      const hay = norm([toolName(item), toolDesc(item), intent(item), item.t, item.d, item.k].join(' '));
      if (!norm(state.q).split(/\s+/).filter(Boolean).every(w => hay.includes(w))) return false;
    }
    return true;
  }
  function groupOf(item) { let g = null; for (const r of IL.registry) { if (r.g) g = r.g; if (r === item) return g; } return null; }

  // ---------- opening a tool with files ----------
  function openWith(id, files) {
    const tool = byId(id); if (!tool) return;
    IL.inbox.set(files || []);
    IL.openTool(id, files);
  }

  // ---------- the chooser ----------
  let picker = null;
  function closePicker() { if (picker) { picker.remove(); picker = null; } }
  function applicable(files) {
    const img = files.filter(IL.isImage), pdf = files.filter(IL.isPdf), heic = files.filter(IL.isHeic);
    return tools().filter(t => {
      const inn = (t.in || 'img').split(',');
      if (t.min && img.length < t.min) return false;
      return (inn.includes('img') && img.length) || (inn.includes('pdf') && pdf.length) || (inn.includes('heic') && heic.length);
    });
  }
  function choose(files) {
    files = files.filter(f => IL.isImage(f) || IL.isPdf(f));
    if (!files.length) { IL.notify(IL.t('hub.unsupported'), 'warn'); return; }
    closePicker();
    const opts = applicable(files);
    // order: tasks that fit the files best first (HEIC → convert first, PDF → pdf tools, images → the usual suspects)
    const rank = id => { const i = ['heic', 'compress', 'targetsize', 'convert', 'resize', 'bgremove', 'ocr', 'searchable', 'imgpdf', 'pdf2img', 'docscan', 'restore', 'adjust', 'exif'].indexOf(id); return i < 0 ? 99 : i; };
    opts.sort((a, b) => rank(a.id) - rank(b.id));
    picker = IL.el('div', 'modal open'); picker.setAttribute('role', 'dialog'); picker.setAttribute('aria-modal', 'true'); picker.setAttribute('aria-labelledby', 'pickT');
    const card = IL.el('div', 'modal-card wide');
    card.innerHTML = '<button class="x pf-x" aria-label="' + IL.t('c.close') + '">✕</button><h2 id="pickT"></h2><div class="pick-files"></div><div class="pick-grid"></div>';
    card.querySelector('h2').textContent = IL.t('hub.pick', { n: files.length });
    const pf = card.querySelector('.pick-files');
    files.slice(0, 6).forEach(f => {
      const c = IL.el('div', 'pick-file');
      if (/^image\/(png|jpeg|webp|gif)/.test(f.type)) { const im = IL.el('img'); im.alt = ''; im.src = URL.createObjectURL(f); c.appendChild(im); }
      else c.appendChild(IL.el('span', 'pick-ico', IL.isPdf(f) ? 'PDF' : 'HEIC'));
      const nm = IL.el('span', 'pick-nm'); nm.textContent = f.name; c.appendChild(nm); pf.appendChild(c);
    });
    if (files.length > 6) pf.appendChild(IL.el('div', 'pick-more', '+' + (files.length - 6)));
    const grid = card.querySelector('.pick-grid');
    opts.forEach(t => {
      const b = IL.el('button', 'pick-btn'); b.type = 'button';
      b.innerHTML = '<span class="pico-s"></span><span class="pick-t"></span><span class="pick-d"></span>';
      b.querySelector('.pico-s').textContent = t.ico; b.querySelector('.pick-t').textContent = intent(t); b.querySelector('.pick-d').textContent = toolName(t);
      b.onclick = () => { closePicker(); openWith(t.id, files); };
      grid.appendChild(b);
    });
    picker.appendChild(card); document.body.appendChild(picker);
    card.querySelector('.x').onclick = closePicker;
    picker.onclick = e => { if (e.target === picker) closePicker(); };
    picker.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closePicker(); } });
    const first = grid.querySelector('button'); if (first) first.focus();
  }

  // ---------- files arriving from anywhere ----------
  function handle(files) {
    files = [...files]; if (!files.length) return;
    const ws = document.getElementById('ws');
    if (ws.classList.contains('open')) {
      const dz = [...ws.querySelectorAll('.drop')].find(d => d.__deliver);
      if (dz) {
        const accept = (dz.querySelector('input') || {}).accept;
        const ok = files.filter(f => IL.acceptsFile(f, accept));
        if (ok.length) { dz.__deliver(ok); return; }
        IL.notify(IL.t('hub.cant'), 'warn'); return;
      }
      IL.inbox.set(files); return;                              // tool is behind its responsible-use gate: it picks the files up afterwards
    }
    choose(files);
  }

  function init() {
    // drag overlay
    const ov = IL.el('div', 'dropov'); ov.setAttribute('aria-hidden', 'true');
    ov.innerHTML = '<div class="dropov-in"><div class="dropov-ico">⇪</div><b data-i18n="hub.drop">Drop files to get started</b><span data-i18n="hub.dropsub">Nothing is uploaded — they stay in this tab.</span></div>';
    document.body.appendChild(ov); IL.i18n.applyStatic(ov);
    let depth = 0;
    const hasFiles = e => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
    window.addEventListener('dragenter', e => { if (hasFiles(e)) { depth++; ov.classList.add('on'); } });
    window.addEventListener('dragleave', e => { if (hasFiles(e) && --depth <= 0) { depth = 0; ov.classList.remove('on'); } });
    window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
    window.addEventListener('drop', () => { depth = 0; ov.classList.remove('on'); }, true);
    window.addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); handle(e.dataTransfer.files); });
    // paste (Ctrl/⌘+V) — screenshots and copied images
    document.addEventListener('paste', e => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || '')) return;
      const fs = [...((e.clipboardData && e.clipboardData.files) || [])];
      if (fs.length) { e.preventDefault(); handle(fs.map((f, i) => (f.name && f.name !== 'image.png' ? f : new File([f], 'pasted-' + (i + 1) + '.' + ((f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')), { type: f.type })))); }
    });
    // hero: pick files
    const inp = IL.el('input'); inp.type = 'file'; inp.multiple = true; inp.hidden = true; inp.accept = 'image/*,application/pdf,.pdf,.heic,.heif';
    inp.onchange = () => { if (inp.files.length) handle([...inp.files]); inp.value = ''; };
    document.body.appendChild(inp);
    const dc = document.getElementById('heroDrop');
    if (dc) {
      const open = e => { if (e) e.preventDefault(); inp.click(); };
      dc.onclick = open; dc.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') open(e); };
    }
    // search
    const q = document.getElementById('q');
    if (q) {
      q.oninput = () => { state.q = q.value; IL.render(); };
      q.onkeydown = e => { if (e.key === 'Escape') { q.value = ''; state.q = ''; IL.render(); q.blur(); } };
    }
    document.addEventListener('keydown', e => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || '') || document.querySelector('.modal.open') || document.getElementById('ws').classList.contains('open')) return;
      e.preventDefault(); if (q) { q.focus(); q.select(); }
    });
    consumeShared();
  }

  // ---------- intent chips + filter pills (rebuilt when the language changes) ----------
  function renderChips() {
    const host = document.getElementById('intents');
    if (host) {
      host.innerHTML = '';
      HOME.forEach(id => {
        const t = byId(id); if (!t) return;
        const b = IL.el('button', 'chip-btn'); b.type = 'button';
        b.innerHTML = '<span class="ci"></span><span class="cl"></span>'; b.querySelector('.ci').textContent = t.ico; b.querySelector('.cl').textContent = intent(t);
        b.onclick = () => IL.openTool(id);
        host.appendChild(b);
      });
    }
    const fh = document.getElementById('filters');
    if (fh) {
      fh.innerHTML = '';
      const add = (key, label) => {
        const b = IL.el('button', 'fpill' + (state.g === key ? ' on' : '')); b.type = 'button'; b.textContent = label; b.setAttribute('aria-pressed', state.g === key);
        b.onclick = () => { state.g = key; renderChips(); IL.render(); };
        fh.appendChild(b);
      };
      add('all', IL.t('f.all'));
      IL.registry.filter(r => r.g).forEach(r => add(r.g, IL.t(r.g)));
    }
  }

  // ---------- files shared into the installed app (sw.js stores them in the 'bimba-share' cache) ----------
  async function consumeShared() {
    if (!/[?&]shared=1/.test(location.search) || !window.caches) return;
    try {
      const c = await caches.open('bimba-share'), reqs = await c.keys(), files = [];
      for (const r of reqs.sort((a, b) => a.url.localeCompare(b.url))) {
        const res = await c.match(r); const blob = await res.blob();
        files.push(new File([blob], decodeURIComponent(res.headers.get('X-Name') || 'shared'), { type: blob.type || res.headers.get('Content-Type') || '' }));
        await c.delete(r);
      }
      history.replaceState(null, '', location.pathname);
      if (files.length) { IL.notify(IL.t('hub.shared', { n: files.length })); handle(files); }
    } catch (e) { /* nothing shared */ }
  }

  IL.hub = { state, visible, groupOf, choose, handle, init, renderChips, openWith, intent };
})(window.Bimba);
