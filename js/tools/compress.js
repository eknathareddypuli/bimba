/* Bimba tool: Compress — manual quality slider, or Smart mode (smallest file that still looks the same:
   the quality is searched until the structural-similarity score (SSIM) of the result drops to your target).
   A 100% zoom lens compares the original and the result pixel for pixel. */
(function (IL) {
  const SMART = { '0.98': 'cm.s98', '0.95': 'cm.s95', '0.92': 'cm.s92' };

  IL.register('compress', function (root) {
    let files = [], lens = null;
    const list = IL.el('ul', 'files');
    root.appendChild(IL.dropZone(add, 'image/png,image/jpeg,image/webp', true));
    root.appendChild(list);
    const ctl = IL.el('div', 'ctl');
    ctl.innerHTML =
      '<div class="field"><label>' + IL.t('cm.mode') + '</label><select id="mode"><option value="smart">' + IL.t('cm.smart') + '</option><option value="manual">' + IL.t('cm.manual') + '</option></select></div>' +
      '<div class="field" id="simF"><label>' + IL.t('cm.sim') + '</label><select id="sim">' + Object.keys(SMART).map(k => `<option value="${k}"${k === '0.95' ? ' selected' : ''}>${IL.t(SMART[k])}</option>`).join('') + '</select></div>' +
      `<div class="field range" id="qF" style="display:none"><label>Quality <span id="qv">70%</span></label><input type="range" id="q" min="10" max="95" value="70"></div>
    <div class="field"><label>Output format</label><select id="fmt"><option value="image/jpeg">JPEG</option><option value="image/webp">WebP (smaller)</option></select></div>`;
    root.appendChild(ctl);
    const preview = IL.el('div', 'preview'); preview.style.display = 'none';
    preview.innerHTML = `<div class="pane"><h4>Original</h4><img id="pOrig" alt=""><div class="sz" id="sOrig"></div></div>
    <div class="pane"><h4>Compressed</h4><img id="pNew" alt=""><div class="sz" id="sNew"></div></div>`;
    root.appendChild(preview);
    const lensBox = IL.el('div', 'lens'); lensBox.style.display = 'none';
    lensBox.innerHTML = '<div class="lens-h">' + IL.t('cm.lens') + '</div><div class="lens-row"><div><canvas id="lO" width="200" height="200"></canvas><span>' + IL.t('c.original') + '</span></div><div><canvas id="lC" width="200" height="200"></canvas><span>' + IL.t('c.result') + '</span></div></div>';
    root.appendChild(lensBox);
    const actions = IL.el('div', 'actions'); const go = IL.el('button', 'btn', 'Compress'); go.disabled = true;
    actions.appendChild(go); root.appendChild(actions);
    const log = IL.logger(root); const out = IL.el('div', 'out'); root.appendChild(out);

    const $ = s => root.querySelector(s);
    const qEl = $('#q'), qv = $('#qv');
    const smart = () => $('#mode').value === 'smart';
    const refresh = () => { if (files.length === 1) livePreview(); };
    $('#mode').onchange = () => { $('#simF').style.display = smart() ? '' : 'none'; $('#qF').style.display = smart() ? 'none' : ''; refresh(); };
    $('#sim').onchange = refresh;
    qEl.oninput = () => { qv.textContent = qEl.value + '%'; if (files.length === 1) livePreview(); };
    $('#fmt').onchange = refresh;

    function add(fs) { files = files.concat(fs.filter(f => /image\/(png|jpeg|webp)/.test(f.type))); render(); if (files.length === 1) livePreview(); }
    function render() {
      list.innerHTML = ''; go.disabled = !files.length;
      preview.style.display = files.length === 1 ? 'grid' : 'none';
      if (files.length !== 1) lensBox.style.display = 'none';
      files.forEach((f, i) => {
        const li = IL.el('li');
        li.innerHTML = '<span class="nm"></span><span class="mt">' + IL.fmtBytes(f.size) + '</span><button aria-label="remove">✕</button>';
        li.querySelector('.nm').textContent = f.name;
        li.querySelector('button').onclick = () => { files.splice(i, 1); render(); };
        list.appendChild(li);
      });
    }

    // white under JPEG so transparency doesn't turn black
    function flat(cv, mime) {
      if (mime !== 'image/jpeg') return cv;
      const c = IL.el('canvas'); c.width = cv.width; c.height = cv.height;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(cv, 0, 0);
      return c;
    }
    async function scoreAt(cv, mime, q) {
      const blob = await IL.canvasToBlob(cv, mime, q);
      const bmp = await createImageBitmap(blob);
      const back = IL.toCanvas(bmp); if (bmp.close) bmp.close();
      return { blob, q, ssim: IL.ssim(cv, back), back };
    }
    // smallest quality whose SSIM is still ≥ target
    async function smartSearch(cv, mime, target) {
      let lo = 0.2, hi = 0.95, best = await scoreAt(cv, mime, hi);
      if (best.ssim < target) return best;                            // even the top quality can't reach it (very sharp art) — keep top
      for (let i = 0; i < 6; i++) {
        const mid = (lo + hi) / 2, r = await scoreAt(cv, mime, mid);
        if (r.ssim >= target) { best = r; hi = mid; } else lo = mid;
      }
      return best;
    }
    async function compressOne(file) {
      const img = await IL.loadImage(file), mime = $('#fmt').value;
      const cv = flat(IL.toCanvas(img), mime);
      if (smart()) {
        const r = await smartSearch(cv, mime, +$('#sim').value);
        return { blob: r.blob, mime, ssim: r.ssim, q: r.q, orig: cv, back: r.back };
      }
      const q = +qEl.value / 100, blob = await IL.canvasToBlob(cv, mime, q);
      return { blob, mime, orig: cv };
    }
    let seq = 0;
    async function livePreview() {
      const my = ++seq;
      try {
        const f = files[0];
        $('#pOrig').src = URL.createObjectURL(f);
        $('#sOrig').textContent = IL.fmtBytes(f.size);
        $('#sNew').textContent = IL.t('c.working');
        const r = await compressOne(f);
        if (my !== seq) return;
        $('#pNew').src = URL.createObjectURL(r.blob);
        const pct = Math.round((1 - r.blob.size / f.size) * 100);
        $('#sNew').innerHTML = IL.fmtBytes(r.blob.size) + (pct > 0 ? ` · <b>−${pct}%</b>` : '') +
          (r.ssim != null ? ' · ' + IL.t('cm.res', { s: (r.ssim * 100).toFixed(1), q: Math.round(r.q * 100) }) : '');
        if (!r.back) r.back = IL.toCanvas(await createImageBitmap(r.blob));
        lens = { o: r.orig, c: r.back }; lensBox.style.display = ''; drawLens(.5, .5);
      } catch (e) { log.set('Preview failed: ' + e.message, 'err'); }
    }
    function drawLens(fx, fy) {                                         // 200×200 window at native pixels, centred on (fx,fy)
      if (!lens) return;
      [['#lO', lens.o], ['#lC', lens.c]].forEach(([sel, src]) => {
        const c = $(sel), x = c.getContext('2d'), sx = Math.round(fx * src.width - 100), sy = Math.round(fy * src.height - 100);
        x.fillStyle = '#000'; x.fillRect(0, 0, 200, 200); x.imageSmoothingEnabled = false;
        x.drawImage(src, sx, sy, 200, 200, 0, 0, 200, 200);
      });
    }
    ['#pOrig', '#pNew'].forEach(sel => {
      const im = $(sel);
      im.onpointermove = e => { const r = im.getBoundingClientRect(); drawLens((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };
    });

    go.onclick = async () => {
      out.innerHTML = ''; const ext = IL.EXT[$('#fmt').value]; const results = [];
      try {
        for (let i = 0; i < files.length; i++) {
          log.set('Compressing ' + (i + 1) + '/' + files.length + '…');
          await IL.tick();
          const { blob } = await compressOne(files[i]);
          results.push({ name: IL.rename(files[i].name, ext), blob });
        }
        if (results.length === 1) out.appendChild(IL.download(results[0].blob, results[0].name));
        else { const zip = await IL.zip(results); out.appendChild(IL.download(zip, 'bimba-compressed.zip')); }
        log.set('Done — ' + results.length + ' image' + (results.length > 1 ? 's' : '') + '.', 'ok');
      } catch (e) { log.set('Failed: ' + e.message, 'err'); }
    };
  });
})(window.Bimba);
