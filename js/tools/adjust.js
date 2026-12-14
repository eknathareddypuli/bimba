/* Bimba tool: Adjust — brightness, contrast, saturation, warmth, sharpness, auto levels, black & white.
   Live preview on a reduced copy; the full-size image goes through the exact same pipeline when saved. */
(function (IL) {
  const PREV = 900;
  const clamp = v => (v < 0 ? 0 : v > 255 ? 255 : v);

  // returns a new ImageData; p = { br, co, sa, wa, sh (all -100…100, sh 0…100), auto, bw }
  function apply(src, p) {
    const w = src.width, h = src.height, s = src.data, out = new ImageData(w, h), d = out.data;
    // tone curve (auto levels → brightness → contrast) as one lookup table
    const lut = new Uint8ClampedArray(256);
    let lo = 0, hi = 255;
    if (p.auto) {
      const hist = new Uint32Array(256);
      for (let i = 0; i < s.length; i += 4) hist[(s[i] * .299 + s[i + 1] * .587 + s[i + 2] * .114) | 0]++;
      const tot = w * h; let a = 0;
      for (let t = 0; t < 256; t++) { a += hist[t]; if (a >= tot * .005) { lo = t; break; } }
      a = 0; for (let t = 255; t >= 0; t--) { a += hist[t]; if (a >= tot * .005) { hi = t; break; } }
      if (hi - lo < 30) { lo = 0; hi = 255; }
    }
    const cf = (259 * (p.co * 1.6 + 255)) / (255 * (259 - p.co * 1.6)), bo = p.br * 1.7;
    for (let v = 0; v < 256; v++) lut[v] = cf * ((clamp((v - lo) * 255 / (hi - lo)) + bo) - 128) + 128;
    const sat = 1 + p.sa / 100, warm = p.wa * 0.35;
    for (let i = 0; i < s.length; i += 4) {
      let r = lut[s[i]], g = lut[s[i + 1]], b = lut[s[i + 2]];
      const y = r * .299 + g * .587 + b * .114;
      if (p.bw) { r = g = b = y; }
      else { r = y + (r - y) * sat; g = y + (g - y) * sat; b = y + (b - y) * sat; r += warm; b -= warm; g += warm * 0.12; }
      d[i] = clamp(r); d[i + 1] = clamp(g); d[i + 2] = clamp(b); d[i + 3] = s[i + 3];
    }
    if (p.sh > 0) {                                                   // unsharp via the 4-neighbour Laplacian
      const k = p.sh / 100 * 0.9, copy = new Uint8ClampedArray(d);
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          const v = copy[i + c];
          d[i + c] = clamp(v + k * (4 * v - copy[i + c - 4] - copy[i + c + 4] - copy[i + c - w * 4] - copy[i + c + w * 4]) / 2);
        }
      }
    }
    return out;
  }

  IL.register('adjust', function (root) {
    let full = null, small = null, name = 'photo';
    const P = () => ({ br: +$('#adBr').value, co: +$('#adCo').value, sa: +$('#adSa').value, wa: +$('#adWa').value, sh: +$('#adSh').value, auto: $('#adAu').checked, bw: $('#adBw').checked });

    root.appendChild(IL.dropZone(async fs => {
      try {
        const img = await IL.loadImage(fs[0]); name = fs[0].name.replace(/\.[^.]+$/, '');
        full = IL.toCanvas(img);
        const k = Math.min(1, PREV / Math.max(full.width, full.height));
        small = IL.toCanvas(full, Math.max(1, Math.round(full.width * k)), Math.max(1, Math.round(full.height * k)));
        view.style.display = ''; go.disabled = false; reset(); log.set(fs[0].name + ' · ' + full.width + '×' + full.height);
      } catch (e) { log.set(IL.t('c.failed') + ': ' + e.message, 'err'); }
    }, 'image/*', false));

    const sl = (id, label, min, max, val) => '<div class="field range"><label>' + IL.t(label) + ' <span id="' + id + 'V">' + val + '</span></label><input type="range" id="' + id + '" min="' + min + '" max="' + max + '" value="' + val + '"></div>';
    const ctl = IL.el('div', 'ctl');
    ctl.innerHTML = sl('adBr', 'ad.br', -100, 100, 0) + sl('adCo', 'ad.co', -100, 100, 0) + sl('adSa', 'ad.sa', -100, 100, 0) + sl('adWa', 'ad.wa', -100, 100, 0) + sl('adSh', 'ad.sh', 0, 100, 0);
    root.appendChild(ctl);
    const row = IL.el('div', 'row');
    row.innerHTML =
      '<label class="chk"><input type="checkbox" id="adAu"> ' + IL.t('ad.auto') + '</label>' +
      '<label class="chk"><input type="checkbox" id="adBw"> ' + IL.t('ad.bw') + '</label>' +
      '<button class="btn ghost sm" id="adRs" type="button">' + IL.t('c.reset') + '</button>' +
      '<button class="btn ghost sm" id="adHold" type="button">' + IL.t('ad.hold') + '</button>';
    root.appendChild(row);
    const view = IL.el('div', 'pd-view'); view.style.display = 'none';
    const cv = IL.el('canvas'); view.appendChild(cv); root.appendChild(view);
    const fmt = IL.el('div', 'ctl');
    fmt.innerHTML = '<div class="field"><label>' + IL.t('c.format') + '</label><select id="adF"><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></div>';
    root.appendChild(fmt);
    const actions = IL.el('div', 'actions');
    const go = IL.el('button', 'btn', IL.t('ad.save')); go.disabled = true;
    actions.appendChild(go); root.appendChild(actions);
    const log = IL.logger(root), out = IL.el('div', 'out'); root.appendChild(out);
    const $ = s => root.querySelector(s);

    let raf = 0, holding = false;
    function paint() {
      if (!small) return;
      cv.width = small.width; cv.height = small.height;
      const x = cv.getContext('2d', { willReadFrequently: true });
      if (holding) { x.drawImage(small, 0, 0); return; }
      x.putImageData(apply(small.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, small.width, small.height), P()), 0, 0);
    }
    const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); };
    ['adBr', 'adCo', 'adSa', 'adWa', 'adSh'].forEach(id => { $('#' + id).oninput = () => { $('#' + id + 'V').textContent = $('#' + id).value; schedule(); }; });
    $('#adAu').onchange = schedule; $('#adBw').onchange = schedule;
    function reset() {
      ['adBr', 'adCo', 'adSa', 'adWa', 'adSh'].forEach(id => { $('#' + id).value = 0; $('#' + id + 'V').textContent = '0'; });
      $('#adAu').checked = false; $('#adBw').checked = false; out.innerHTML = ''; schedule();
    }
    $('#adRs').onclick = reset;
    const hold = on => { holding = on; schedule(); };
    const hb = $('#adHold');
    hb.onpointerdown = () => hold(true); hb.onpointerup = hb.onpointerleave = hb.onpointercancel = () => hold(false);
    hb.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') hold(true); }; hb.onkeyup = () => hold(false);

    go.onclick = async () => {
      go.disabled = true; out.innerHTML = ''; log.set(IL.t('c.working'));
      try {
        await IL.tick();
        const mime = $('#adF').value, x = full.getContext('2d', { willReadFrequently: true });
        const res = apply(x.getImageData(0, 0, full.width, full.height), P());
        const o = IL.el('canvas'); o.width = full.width; o.height = full.height;
        const ox = o.getContext('2d');
        if (mime === 'image/jpeg') { ox.fillStyle = '#fff'; ox.fillRect(0, 0, o.width, o.height); const t = IL.el('canvas'); t.width = o.width; t.height = o.height; t.getContext('2d').putImageData(res, 0, 0); ox.drawImage(t, 0, 0); }
        else ox.putImageData(res, 0, 0);
        const blob = await IL.canvasToBlob(o, mime, 0.92);
        out.appendChild(IL.download(blob, name + '-adjusted.' + IL.EXT[mime]));
        log.set(IL.t('c.done') + ' · ' + IL.fmtBytes(blob.size), 'ok');
      } catch (e) { log.set(IL.t('c.failed') + ': ' + e.message, 'err'); }
      go.disabled = false;
    };
  });
  IL.adjust = { apply };
})(window.Bimba);
