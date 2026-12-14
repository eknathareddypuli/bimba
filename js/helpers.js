/* Bimba — shared helpers + global namespace.
   Each tool registers into Bimba.tools[id] = builderFn(rootEl). */
window.Bimba = window.Bimba || { tools: {} };

(function (IL) {
  // translation fallback — js/i18n.js replaces this with the real thing
  IL.t = IL.t || function (k, d) { return d != null ? d : k; };

  IL.el = function (tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };

  IL.fmtBytes = function (b) {
    if (b < 1024) return b + ' B';
    if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
    return (b / 1048576).toFixed(2) + ' MB';
  };

  IL.MIME = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', webp: 'image/webp' };
  IL.EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

  // load a File into an HTMLImageElement
  IL.loadImage = function (file) {
    return new Promise((res, rej) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => { res(img); };
      img.onerror = () => rej(new Error('Could not read image: ' + file.name));
      img.src = url;
    });
  };

  // ---- canvas size limits: iOS Safari caps a canvas at ~16.7 million pixels (bigger ones silently turn blank) ----
  const UA = navigator.userAgent || '';
  const IOS = /iP(hone|ad|od)/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  IL.canvasLimit = { ios: IOS, area: IOS ? 16777216 : 268435456, side: 16384 };
  // largest size ≤ the device limit, same aspect ratio
  IL.fitDims = function (w, h) {
    const L = IL.canvasLimit;
    const k = Math.min(1, L.side / Math.max(w, h), Math.sqrt(L.area / (w * h)));
    if (k >= 1) return { w: Math.round(w), h: Math.round(h), scaled: false };
    return { w: Math.max(1, Math.floor(w * k)), h: Math.max(1, Math.floor(h * k)), scaled: true };
  };
  // small, auto-dismissing message (also announced to screen readers)
  IL.notify = function (msg, kind, ms) {
    let box = document.getElementById('toasts');
    if (!box) { box = IL.el('div', 'toasts'); box.id = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    const t = IL.el('div', 'toast' + (kind ? ' ' + kind : '')); t.textContent = msg; box.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms || 5200);
    return t;
  };
  let _lastLimitNote = 0;

  // draw an image (or canvas) onto a fresh canvas at given size — never bigger than this device's canvas limit
  IL.toCanvas = function (img, w, h) {
    w = w || img.naturalWidth || img.width; h = h || img.naturalHeight || img.height;
    const f = IL.fitDims(w, h);
    if (f.scaled) {
      w = f.w; h = f.h;
      if (Date.now() - _lastLimitNote > 3000) { _lastLimitNote = Date.now(); IL.notify(IL.t('c.limit', { w, h }), 'warn'); }
    }
    const c = IL.el('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  };

  // canvas → Blob with format + quality
  IL.canvasToBlob = function (canvas, mime, quality) {
    return new Promise(res => canvas.toBlob(res, mime, quality));
  };

  // Every file drop-zone goes through here: iPhone photos (HEIC) are converted, GPS is flagged, "try a sample" is offered,
  // files dropped anywhere on the page (or picked in the task chooser) are handed to the first drop-zone of the opened tool.
  IL.dropZone = function (onFiles, accept, multi, opts) {
    opts = opts || {};
    const d = IL.el('div', 'drop',
      IL.t(opts.text || (multi ? 'c.dropN' : 'c.drop1'), 'Drop image' + (multi ? 's' : '') + ' here or <b>browse</b>') +
      '<div class="hint">' + IL.t('c.hint', 'processed locally · nothing uploaded') + '</div>');
    const inp = IL.el('input');
    inp.type = 'file'; inp.multiple = !!multi; inp.style.display = 'none';
    inp.accept = (accept || 'image/*') + (/image\/\*/.test(accept || 'image/*') ? ',.heic,.heif' : '');
    d.appendChild(inp);
    const deliver = async files => {
      files = IL.intake ? await IL.intake(files, opts) : files;
      if (files.length) onFiles(multi ? files : files.slice(0, 1));
    };
    d.__deliver = deliver;
    d.onclick = () => inp.click();
    inp.onchange = () => { if (inp.files.length) deliver([...inp.files]); inp.value = ''; };
    d.ondragover = e => { e.preventDefault(); d.classList.add('drag'); };
    d.ondragleave = () => d.classList.remove('drag');
    d.ondrop = e => {
      e.preventDefault(); e.stopPropagation(); d.classList.remove('drag');
      if (e.dataTransfer.files.length) deliver([...e.dataTransfer.files]);
    };
    // "try a sample" — which sample depends on the tool (registry: sample:[…]; one entry per drop-zone, in order)
    const ctx = IL.ctx, kinds = (ctx && ctx.tool && ctx.tool.sample) || null;
    const kind = opts.sample || (kinds ? kinds[ctx.n++ % kinds.length] : null);
    if (kind && IL.sample && opts.sample !== false) {
      const b = IL.el('button', 'sample-link', IL.t('c.sample'));
      b.type = 'button';
      b.onclick = async e => { e.stopPropagation(); try { deliver([await IL.sample.file(kind)]); } catch (err) { IL.notify(err.message, 'err'); } };
      d.appendChild(b);
    }
    // files handed over from the task chooser / global drop
    const pend = IL.inbox && IL.inbox.take(!!multi, accept);
    if (pend && pend.length) setTimeout(() => deliver(pend), 0);
    return d;
  };

  IL.logger = function (parent) {
    const l = IL.el('div', 'log');
    parent.appendChild(l);
    return { set: (m, cls) => { l.innerHTML = cls ? `<span class="${cls}">${m}</span>` : m; } };
  };

  IL.download = function (blob, name) {
    const url = URL.createObjectURL(blob);
    const a = IL.el('a', null, `<span>${name}</span><span class="dl">${IL.t('c.download', '↓ download')}</span>`);
    a.href = url; a.download = name;
    return a;
  };

  // zip a list of {name, blob} via fflate, return a single Blob
  IL.zip = async function (entries) {
    if (!window.fflate) throw new Error('ZIP library not loaded.');
    const files = {};
    for (const e of entries) {
      const buf = new Uint8Array(await e.blob.arrayBuffer());
      files[e.name] = buf;
    }
    return new Promise((res, rej) => {
      fflate.zip(files, { level: 6 }, (err, data) => {
        if (err) rej(err); else res(new Blob([data], { type: 'application/zip' }));
      });
    });
  };

  // swap a file extension
  IL.rename = function (name, ext) {
    return name.replace(/\.[^.]+$/, '') + '.' + ext;
  };

  // ---- lazy script loading (deduped) ----
  const _scripts = {};
  IL.loadScript = function (src) {
    if (_scripts[src]) return _scripts[src];
    return (_scripts[src] = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => res();
      s.onerror = () => { delete _scripts[src]; rej(new Error('Could not load ' + src + ' — is the file present?')); };
      document.head.appendChild(s);
    }));
  };

  // ---- fetch with progress (same-origin static assets: models, wasm, etc.) ----
  IL.fetchBuffer = async function (url, onProgress) {
    const r = await fetch(url);
    if (!r.ok) throw new Error('Could not load ' + url + ' (' + r.status + ')');
    const total = +r.headers.get('content-length') || 0;
    if (!r.body || !onProgress) return r.arrayBuffer();
    const reader = r.body.getReader(); const chunks = []; let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); got += value.length;
      onProgress(total ? Math.min(100, Math.round(got / total * 100)) : null, got, total);
    }
    const out = new Uint8Array(got); let o = 0;
    for (const c of chunks) { out.set(c, o); o += c.length; }
    return out.buffer;
  };

  // ---- simple progress bar ----
  IL.progress = function (parent) {
    const wrap = IL.el('div', 'prog'); wrap.style.display = 'none';
    const bar = IL.el('div', 'bar'); wrap.appendChild(bar);
    parent.appendChild(wrap);
    return {
      set(p) { wrap.style.display = 'block'; bar.style.width = (p == null ? 100 : Math.max(2, p)) + '%'; wrap.classList.toggle('indet', p == null); },
      hide() { wrap.style.display = 'none'; }
    };
  };

  // ---- per-tool caution strip (text comes from i18n) ----
  IL.caution = function (key) {
    const d = IL.el('div', 'caution');
    d.innerHTML = '<b>' + IL.t('eth.caution', 'Caution') + '</b> ' + IL.t(key, IL.t('warn.generic'));
    return d;
  };

  // yield to the browser so long loops don't freeze the tab
  IL.tick = function () { return new Promise(r => setTimeout(r, 0)); };

  IL.copyText = async function (text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) {
      const ta = IL.el('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (_) {}
      ta.remove(); return ok;
    }
  };

  IL.register = function (id, builderFn) { IL.tools[id] = builderFn; };
})(window.Bimba);
