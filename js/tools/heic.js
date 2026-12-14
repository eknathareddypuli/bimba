/* Bimba tool: HEIC → JPG / PNG / WebP.
   iPhones save photos as HEIC. Safari can read them natively; everywhere else libheif (LGPL, WebAssembly, self-hosted
   in vendor/heif/) decodes them on this device. Location and camera data are not copied to the new file. */
(function (IL) {
  IL.register('heic', function (root) {
    let files = [];
    const list = IL.el('ul', 'files');
    root.appendChild(IL.dropZone(add, 'image/heic,image/heif,.heic,.heif,image/*', true, { rawHeic: true, noGps: true }));
    root.appendChild(list);
    const ctl = IL.el('div', 'ctl');
    ctl.innerHTML =
      '<div class="field"><label>' + IL.t('c.format') + '</label><select id="hcF"><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></div>' +
      '<div class="field range"><label>' + IL.t('c.quality') + ' <span id="hcV">92</span>%</label><input type="range" id="hcQ" min="50" max="100" value="92"></div>';
    root.appendChild(ctl);
    root.appendChild(IL.el('div', 'note', IL.t('hc.note') + ' ' + IL.t('c.modelnote')));
    const actions = IL.el('div', 'actions');
    const go = IL.el('button', 'btn', IL.t('hc.run')); go.disabled = true;
    actions.appendChild(go); root.appendChild(actions);
    const prog = IL.progress(root), log = IL.logger(root);
    const out = IL.el('div', 'out'); root.appendChild(out);
    const $ = s => root.querySelector(s);
    $('#hcQ').oninput = () => { $('#hcV').textContent = $('#hcQ').value; };
    $('#hcF').onchange = () => { $('#hcQ').disabled = $('#hcF').value === 'image/png'; };

    function add(fs) { files = files.concat(fs.filter(IL.isImage)); render(); }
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

    go.onclick = async () => {
      go.disabled = true; out.innerHTML = '';
      const mime = $('#hcF').value, q = +$('#hcQ').value / 100, results = [];
      try {
        for (let i = 0; i < files.length; i++) {
          prog.set(Math.round(i / files.length * 100)); log.set(IL.t('c.working') + ' ' + (i + 1) + '/' + files.length + ' — ' + files[i].name);
          await IL.tick();
          const cv = IL.isHeic(files[i]) ? await IL.heic.decode(files[i]) : IL.toCanvas(await IL.loadImage(files[i]));
          let src = cv;
          if (mime === 'image/jpeg') { src = IL.el('canvas'); src.width = cv.width; src.height = cv.height; const x = src.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(cv, 0, 0); }
          const blob = await IL.canvasToBlob(src, mime, q);
          results.push({ name: IL.rename(files[i].name, IL.EXT[mime]), blob });
        }
        if (results.length === 1) out.appendChild(IL.download(results[0].blob, results[0].name));
        else out.appendChild(IL.download(await IL.zip(results), IL.t('c.zipname')));
        const total = results.reduce((a, r) => a + r.blob.size, 0);
        prog.hide(); log.set(IL.t('hc.done', { n: results.length, size: IL.fmtBytes(total) }), 'ok');
      } catch (e) { prog.hide(); log.set(IL.t('c.failed') + ': ' + e.message, 'err'); }
      go.disabled = !files.length;
    };
  });
})(window.Bimba);
