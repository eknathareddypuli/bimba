/* Bimba tool: PDF → images.
   Renders PDF pages with pdf.js (Apache-2.0, self-hosted in vendor/pdfjs/) to PNG or JPG — entirely on this device.
   Also exposes IL.pdf so the Searchable-PDF tool can read scanned PDFs. */
(function (IL) {
  const LIB = 'vendor/pdfjs/pdf.min.js', WORKER = 'vendor/pdfjs/pdf.worker.min.js';

  IL.pdf = {
    // open a File; throws {name:'PasswordException', code:1|2} when a password is needed / wrong
    async open(file, password) {
      await IL.loadScript(LIB);
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER;
      const data = new Uint8Array(await file.arrayBuffer());
      return window.pdfjsLib.getDocument({ data, password: password || undefined, isEvalSupported: false, useSystemFonts: true }).promise;
    },
    // render one page to a canvas (white background), long side limited by the device canvas limit
    async render(page, scale) {
      let vp = page.getViewport({ scale });
      const f = IL.fitDims(vp.width, vp.height);
      if (f.scaled) { vp = page.getViewport({ scale: scale * f.w / vp.width }); IL.notify(IL.t('c.limit', { w: f.w, h: f.h }), 'warn'); }
      const c = IL.el('canvas'); c.width = Math.max(1, Math.round(vp.width)); c.height = Math.max(1, Math.round(vp.height));
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: x, viewport: vp }).promise;
      return c;
    },
    // "1-3, 5" → [1,2,3,5] (blank = all)
    parseRange(text, n) {
      const t = String(text || '').trim();
      if (!t) return Array.from({ length: n }, (_, i) => i + 1);
      const set = new Set();
      t.split(/[,;\s]+/).forEach(part => {
        const m = part.match(/^(\d+)(?:-(\d+))?$/); if (!m) return;
        let a = +m[1], b = m[2] ? +m[2] : a; if (a > b) [a, b] = [b, a];
        for (let i = Math.max(1, a); i <= Math.min(n, b); i++) set.add(i);
      });
      return [...set].sort((p, q) => p - q);
    }
  };

  IL.register('pdf2img', function (root) {
    let pdf = null, name = 'document';
    const drop = IL.dropZone(async fs => {
      name = fs[0].name.replace(/\.[^.]+$/, ''); out.innerHTML = ''; pdf = null; go.disabled = true; pw.style.display = 'none';
      await openFile(fs[0], '');
    }, 'application/pdf,.pdf', false, { text: 'c.dropPdf' });
    root.appendChild(drop);

    const pw = IL.el('div', 'ctl'); pw.style.display = 'none';
    pw.innerHTML = '<div class="field"><label id="piPl"></label><input type="password" id="piPw" autocomplete="off"></div><div class="field"><label>&nbsp;</label><button class="btn ghost" id="piUn" type="button">' + IL.t('pi.unlock') + '</button></div>';
    root.appendChild(pw);

    const ctl = IL.el('div', 'ctl');
    ctl.innerHTML =
      '<div class="field"><label>' + IL.t('pi.dpi') + '</label><select id="piD"><option value="1">72 dpi</option><option value="2.0833" selected>150 dpi</option><option value="2.7778">200 dpi</option><option value="4.1667">300 dpi</option></select></div>' +
      '<div class="field"><label>' + IL.t('c.format') + '</label><select id="piF"><option value="image/png">PNG</option><option value="image/jpeg">JPG</option></select></div>' +
      '<div class="field"><label>' + IL.t('pi.pages') + '</label><input id="piR" placeholder="1-3, 5" style="min-width:150px"></div>';
    root.appendChild(ctl);
    const actions = IL.el('div', 'actions');
    const go = IL.el('button', 'btn', IL.t('pi.run')); go.disabled = true;
    actions.appendChild(go); root.appendChild(actions);
    const prog = IL.progress(root), log = IL.logger(root);
    const out = IL.el('div', 'out'); root.appendChild(out);
    const grid = IL.el('div', 'thumbs'); root.appendChild(grid);
    const $ = s => root.querySelector(s);

    async function openFile(file, password) {
      try {
        log.set(IL.t('c.loading', { what: 'PDF', pct: '…' }));
        pdf = await IL.pdf.open(file, password);
        pw.style.display = 'none'; go.disabled = false;
        log.set(file.name + ' · ' + IL.t('pi.pagesn', { n: pdf.numPages }));
        $('#piR').placeholder = '1-' + pdf.numPages;
      } catch (e) {
        if (e && e.name === 'PasswordException') {
          pw.style.display = ''; $('#piPl').textContent = e.code === 2 ? IL.t('pi.wrong') : IL.t('pi.pw');
          $('#piUn').onclick = () => openFile(file, $('#piPw').value);
          $('#piPw').onkeydown = ev => { if (ev.key === 'Enter') openFile(file, $('#piPw').value); };
          $('#piPw').focus(); log.set('');
        } else log.set(IL.t('c.failed') + ': ' + (e && e.message || e), 'err');
      }
    }

    go.onclick = async () => {
      go.disabled = true; out.innerHTML = ''; grid.innerHTML = '';
      const mime = $('#piF').value, ext = IL.EXT[mime], scale = +$('#piD').value;
      const pages = IL.pdf.parseRange($('#piR').value, pdf.numPages), results = [];
      try {
        if (!pages.length) throw new Error(IL.t('pi.nopages'));
        for (let i = 0; i < pages.length; i++) {
          prog.set(Math.round(i / pages.length * 100)); log.set(IL.t('c.working') + ' ' + (i + 1) + '/' + pages.length);
          await IL.tick();
          const page = await pdf.getPage(pages[i]), cv = await IL.pdf.render(page, scale);
          const blob = await IL.canvasToBlob(cv, mime, 0.92);
          const nm = name + '-p' + String(pages[i]).padStart(String(pdf.numPages).length, '0') + '.' + ext;
          results.push({ name: nm, blob });
          const th = IL.el('div', 'th'), url = URL.createObjectURL(blob);
          th.innerHTML = '<a><img alt=""><span class="n"></span></a>';
          const a = th.querySelector('a'); a.href = url; a.download = nm; a.title = nm;
          th.querySelector('img').src = url; th.querySelector('.n').textContent = IL.t('pi.p', { n: pages[i] }) + ' · ' + IL.fmtBytes(blob.size);
          grid.appendChild(th);
          page.cleanup();
        }
        out.appendChild(results.length === 1 ? IL.download(results[0].blob, results[0].name) : IL.download(await IL.zip(results), name + '-pages.zip'));
        prog.hide(); log.set(IL.t('pi.done', { n: results.length }), 'ok');
      } catch (e) { prog.hide(); log.set(IL.t('c.failed') + ': ' + e.message, 'err'); }
      go.disabled = false;
    };
  });
})(window.Bimba);
