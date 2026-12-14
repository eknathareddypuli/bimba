/* Bimba tool: Searchable PDF.
   Scans (images, or a scanned PDF) → OCR on this device (Tesseract.js) → one PDF where every page keeps its picture and
   carries an invisible text layer, so the text can be searched, selected and copied. Nothing is uploaded. */
(function (IL) {
  const MAX_SIDE = 3200;                                   // page images are capped so the PDF stays a sensible size

  IL.register('searchable', function (root) {
    let files = [], stop = false;
    const list = IL.el('ul', 'files');
    root.appendChild(IL.dropZone(fs => { files = files.concat(fs.filter(f => IL.isImage(f) || IL.isPdf(f))); render(); },
      'image/*,application/pdf,.pdf', true, { text: 'c.dropImgPdf' }));
    root.appendChild(list);

    const cur = IL.i18n ? IL.i18n.get() : 'en';
    const ctl = IL.el('div', 'ctl');
    ctl.innerHTML =
      '<div class="field"><label>' + IL.t('ocr.lang') + '</label><select id="spL">' +
        IL.ocr.LANGS.map(([ui, tc, en]) => {
          const meta = IL.lang[ui] && IL.lang[ui].meta;
          return `<option value="${tc}"${ui === cur ? ' selected' : ''}>${(meta && ui !== 'en' ? meta.native + ' · ' : '') + en}</option>`;
        }).join('') + '</select></div>' +
      '<label class="chk"><input type="checkbox" id="spE" checked> ' + IL.t('ocr.alsoEn') + '</label>' +
      '<div class="field"><label>' + IL.t('ds.psize') + '</label><select id="spS"><option value="fit">' + IL.t('ds.fit') + '</option><option value="a4">' + IL.t('ds.a4') + '</option><option value="letter">' + IL.t('ds.letter') + '</option></select></div>' +
      '<div class="field"><label>' + IL.t('sp.size') + '</label><select id="spQ"><option value="0.62">' + IL.t('sp.small') + '</option><option value="0.8" selected>' + IL.t('sp.bal') + '</option><option value="0.92">' + IL.t('sp.best') + '</option></select></div>';
    root.appendChild(ctl);
    root.appendChild(IL.el('div', 'note', IL.t('sp.note') + ' ' + IL.t('c.modelnote')));

    const actions = IL.el('div', 'actions');
    const go = IL.el('button', 'btn', IL.t('sp.run')); go.disabled = true;
    const stopB = IL.el('button', 'btn ghost', IL.t('sp.stop')); stopB.style.display = 'none';
    actions.appendChild(go); actions.appendChild(stopB); root.appendChild(actions);
    const prog = IL.progress(root), log = IL.logger(root);
    const out = IL.el('div', 'out'); root.appendChild(out);
    const $ = s => root.querySelector(s);
    const sync = () => { $('#spE').disabled = $('#spL').value === 'eng'; };
    $('#spL').onchange = sync; sync();
    stopB.onclick = () => { stop = true; };

    function render() {
      list.innerHTML = ''; go.disabled = !files.length;
      files.forEach((f, i) => {
        const li = IL.el('li');
        li.innerHTML = '<span class="nm"></span><span class="mt">' + IL.fmtBytes(f.size) + '</span><button aria-label="remove">✕</button>';
        li.querySelector('.nm').textContent = f.name;
        li.querySelector('button').onclick = () => { files.splice(i, 1); render(); };
        list.appendChild(li);
      });
    }

    // every page of every file → canvas, lazily (so a long PDF is never held in memory all at once)
    async function* pagesOf() {
      for (const f of files) {
        if (IL.isPdf(f)) {
          const pdf = await IL.pdf.open(f, '');
          for (let i = 1; i <= pdf.numPages; i++) { const pg = await pdf.getPage(i); yield { cv: await IL.pdf.render(pg, 200 / 72), name: f.name }; pg.cleanup(); }
        } else {
          const img = await IL.loadImage(f), k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
          yield { cv: IL.toCanvas(img, Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k)), name: f.name };
        }
      }
    }
    async function countPages() {
      let n = 0;
      for (const f of files) { if (IL.isPdf(f)) { try { n += (await IL.pdf.open(f, '')).numPages; } catch (e) { n += 1; } } else n++; }
      return n;
    }

    go.onclick = async () => {
      go.disabled = true; stop = false; stopB.style.display = ''; out.innerHTML = '';
      const pages = []; let words = 0, conf = 0;
      try {
        const l = $('#spL').value, langs = (l !== 'eng' && $('#spE').checked) ? [l, 'eng'] : [l];
        prog.set(null); log.set(IL.t('c.loading', { what: 'OCR', pct: '…' }));
        const total = await countPages();
        let cb = null;
        const w = await IL.ocr.getWorker(langs, m => { if (cb) cb(m); });
        let i = 0;
        for await (const pg of pagesOf()) {
          if (stop) break;
          i++;
          cb = m => { if (m.status === 'recognizing text') { const p = Math.round(((i - 1) + m.progress) / total * 100); prog.set(p); log.set(IL.t('sp.page', { i, n: total, pct: Math.round(m.progress * 100) })); } };
          cb({ status: 'recognizing text', progress: 0 });
          const prep = IL.ocr.prepare(pg.cv), k = prep.__k || 1;
          const { data } = await w.recognize(await IL.canvasToBlob(prep, 'image/png'), {}, { blocks: true });
          const ws = [];
          (data.blocks || []).forEach(b => (b.paragraphs || []).forEach(p => (p.lines || []).forEach(ln => (ln.words || []).forEach(wd => {
            const t = (wd.text || '').trim();
            if (t && wd.confidence >= 25 && wd.bbox) ws.push({ t, x0: wd.bbox.x0 / k, y0: wd.bbox.y0 / k, x1: wd.bbox.x1 / k, y1: wd.bbox.y1 / k });
          }))));
          words += ws.length; conf += data.confidence || 0;
          const flat = IL.el('canvas'); flat.width = pg.cv.width; flat.height = pg.cv.height;
          const x = flat.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, flat.width, flat.height); x.drawImage(pg.cv, 0, 0);
          const jb = await IL.canvasToBlob(flat, 'image/jpeg', +$('#spQ').value);
          pages.push({ w: flat.width, h: flat.height, jpeg: new Uint8Array(await jb.arrayBuffer()), words: ws });
          await IL.tick();
        }
        if (!pages.length) throw new Error(IL.t('sp.none'));
        const blob = IL.docscan.buildPDF(pages, $('#spS').value, $('#spS').value === 'fit' ? 0 : 18);
        const base = files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') : 'bimba-scan';
        out.appendChild(IL.download(blob, base + '-searchable.pdf'));
        prog.hide();
        log.set((stop ? IL.t('sp.stopped') + ' ' : '') + IL.t('sp.done', { n: pages.length, words, size: IL.fmtBytes(blob.size) }), 'ok');
      } catch (e) { prog.hide(); log.set(IL.t('c.failed') + ': ' + (e && e.message || e), 'err'); }
      go.disabled = !files.length; stopB.style.display = 'none';
    };
  });
})(window.Bimba);
