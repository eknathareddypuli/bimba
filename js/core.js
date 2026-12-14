/* Bimba — shared core services (loaded after helpers.js + i18n.js).
   - IL.inbox       files handed to the next tool that opens (global drop, paste, share target, task chooser)
   - IL.intake      what every drop-zone runs on incoming files: iPhone HEIC → JPEG, GPS check
   - IL.heic        HEIC/HEIF decoder (native when the browser can, otherwise libheif compiled to WebAssembly, self-hosted)
   - IL.exifInfo    reads GPS / camera tags from a JPEG without decoding it
   - IL.ssim        structural-similarity score (0…1) used by smart compress
   - IL.sample      generates sample images on the fly (no extra files shipped)
   Nothing here talks to the network. */
(function (IL) {
  IL.ctx = { tool: null, n: 0 };

  // ---------- file helpers ----------
  const extOf = f => ((f.name || '').match(/\.([^.]+)$/) || [])[1] || '';
  IL.isHeic = f => /\.(heic|heif)$/i.test(f.name || '') || /image\/hei[cf]/i.test(f.type || '');
  IL.isPdf = f => /\.pdf$/i.test(f.name || '') || f.type === 'application/pdf';
  IL.isImage = f => /^image\//.test(f.type || '') || IL.isHeic(f) || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name || '');
  // does a file match an <input accept> style list?
  IL.acceptsFile = function (f, accept) {
    const toks = String(accept || 'image/*').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    const type = (f.type || '').toLowerCase(), ext = '.' + extOf(f).toLowerCase();
    return toks.some(t => {
      if (t === 'image/*') return IL.isImage(f);
      if (t.endsWith('/*')) return type.startsWith(t.slice(0, -1));
      if (t[0] === '.') return ext === t || (t === '.heic' || t === '.heif') && IL.isHeic(f);
      return type === t || (t === 'application/pdf' && IL.isPdf(f)) || (/image\/hei[cf]/.test(t) && IL.isHeic(f));
    });
  };

  // ---------- inbox ----------
  IL.inbox = {
    list: [],
    set(fs) { this.list = [...fs]; },
    clear() { this.list = []; },
    take(multi, accept) {
      const ok = this.list.filter(f => IL.acceptsFile(f, accept));
      if (!ok.length) return null;
      const pick = multi ? ok : [ok[0]];
      this.list = this.list.filter(f => !pick.includes(f));
      return pick;
    }
  };

  // ---------- HEIC ----------
  let lib = null;
  IL.heic = {
    async decode(file) {
      // 1) browsers that can read HEIC themselves (Safari) — fastest
      try { const img = await IL.loadImage(file); if (img.naturalWidth) return IL.toCanvas(img); } catch (e) { /* fall through */ }
      // 2) libheif (LGPL) as WebAssembly, loaded only now
      if (!lib) {
        await IL.loadScript('vendor/heif/libheif.js');
        const wasmBinary = await IL.fetchBuffer('vendor/heif/libheif.wasm');
        let m = window.libheif({ wasmBinary });
        if (m && typeof m.then === 'function') m = await m;
        lib = m;
      }
      const dec = new lib.HeifDecoder();
      const imgs = dec.decode(new Uint8Array(await file.arrayBuffer()));
      if (!imgs || !imgs.length) throw new Error(IL.t('heic.bad'));
      const im = imgs[0], w = im.get_width(), h = im.get_height();
      const data = new ImageData(w, h);
      await new Promise((res, rej) => im.display(data, r => (r ? res() : rej(new Error(IL.t('heic.bad'))))));
      try { dec.free && dec.free(); } catch (e) {}
      const f = IL.fitDims(w, h), c = IL.el('canvas'); c.width = f.w; c.height = f.h;
      if (!f.scaled) c.getContext('2d').putImageData(data, 0, 0);
      else { const bmp = await createImageBitmap(data); c.getContext('2d').drawImage(bmp, 0, 0, f.w, f.h); IL.notify(IL.t('c.limit', { w: f.w, h: f.h }), 'warn'); }
      return c;
    },
    async toFile(file, quality) {
      const cv = await IL.heic.decode(file);
      const flat = IL.el('canvas'); flat.width = cv.width; flat.height = cv.height;
      const x = flat.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(cv, 0, 0);
      const blob = await IL.canvasToBlob(flat, 'image/jpeg', quality || 0.92);
      return new File([blob], (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
    }
  };

  // ---------- intake (runs for every drop-zone) ----------
  IL.intake = async function (files, opts) {
    opts = opts || {};
    const out = []; let conv = 0;
    for (const f of files) {
      if (!opts.rawHeic && IL.isHeic(f)) {
        try { out.push(await IL.heic.toFile(f)); conv++; }
        catch (e) { IL.notify(f.name + ': ' + e.message, 'err'); }
      } else out.push(f);
    }
    if (conv) IL.notify(IL.t('heic.auto', { n: conv }));
    if (!opts.noGps) IL.privacy.scan(out);
    return out;
  };

  // ---------- EXIF: GPS / camera ----------
  IL.exifInfo = async function (file) {
    try {
      if (!/jpe?g/i.test(file.type || '') && !/\.jpe?g$/i.test(file.name || '')) return null;
      const buf = await file.slice(0, 262144).arrayBuffer(), v = new DataView(buf);
      if (v.getUint16(0) !== 0xFFD8) return null;
      let o = 2;
      while (o + 4 < v.byteLength) {
        if (v.getUint8(o) !== 0xFF) break;
        const m = v.getUint8(o + 1), len = v.getUint16(o + 2);
        if (m === 0xE1 && v.getUint32(o + 4) === 0x45786966) return parseTiff(v, o + 10);
        if (m === 0xDA) break;
        o += 2 + len;
      }
    } catch (e) { /* unreadable → no info */ }
    return null;
  };
  function parseTiff(v, t) {
    const le = v.getUint16(t) === 0x4949, u16 = o => v.getUint16(o, le), u32 = o => v.getUint32(o, le);
    const ifd = off => {
      const n = u16(t + off), r = {};
      for (let i = 0; i < n && i < 400; i++) { const e = t + off + 2 + i * 12; r[u16(e)] = { count: u32(e + 4), val: e + 8 }; }
      return r;
    };
    const str = e => {
      if (!e) return '';
      const at = e.count > 4 ? t + u32(e.val) : e.val; let s = '';
      for (let i = 0; i < e.count && i < 64; i++) { const c = v.getUint8(at + i); if (!c) break; s += String.fromCharCode(c); }
      return s.trim();
    };
    const i0 = ifd(u32(t + 4)), out = { gps: false, make: str(i0[0x010F]), model: str(i0[0x0110]), serial: '' };
    if (i0[0x8825]) { const g = ifd(u32(i0[0x8825].val)); out.gps = !!(g[2] || g[4]); }
    if (i0[0x8769]) { const x = ifd(u32(i0[0x8769].val)); out.serial = str(x[0xA431]); }
    return out;
  }
  const seen = new Set();
  IL.privacy = {
    // flag photos that carry a GPS position (once per file); offer the Strip-EXIF tool
    async scan(files) {
      if (IL.ctx.tool && IL.ctx.tool.id === 'exif') return;
      for (const f of files) {
        const key = f.name + '|' + f.size + '|' + f.lastModified;
        if (seen.has(key)) continue; seen.add(key);
        const info = await IL.exifInfo(f);
        if (!info || !info.gps) continue;
        const t = IL.notify(IL.t('gps.warn', { name: f.name }), 'warn', 12000);
        const b = IL.el('button', 'toast-btn', IL.t('gps.strip'));
        b.onclick = () => { t.remove(); if (IL.openTool) IL.openTool('exif', [f]); };
        t.appendChild(b);
      }
    }
  };

  // ---------- SSIM (mean structural similarity of luma, 8×8 windows) ----------
  IL.ssim = function (a, b, maxSide) {
    maxSide = maxSide || 768;
    const k = Math.min(1, maxSide / Math.max(a.width, a.height));
    const w = Math.max(8, Math.round(a.width * k)), h = Math.max(8, Math.round(a.height * k));
    const lum = c => {
      const t = IL.el('canvas'); t.width = w; t.height = h;
      const x = t.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
      for (let i = 0, p = 0; p < g.length; i += 4, p++) g[p] = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114;
      return g;
    };
    const A = lum(a), B = lum(b), C1 = 6.5025, C2 = 58.5225, W = 8, S = 4;
    let sum = 0, n = 0;
    for (let y = 0; y + W <= h; y += S) for (let x = 0; x + W <= w; x += S) {
      let ma = 0, mb = 0;
      for (let j = 0; j < W; j++) { const r = (y + j) * w + x; for (let i = 0; i < W; i++) { ma += A[r + i]; mb += B[r + i]; } }
      ma /= 64; mb /= 64;
      let va = 0, vb = 0, cv = 0;
      for (let j = 0; j < W; j++) { const r = (y + j) * w + x; for (let i = 0; i < W; i++) { const da = A[r + i] - ma, db = B[r + i] - mb; va += da * da; vb += db * db; cv += da * db; } }
      va /= 63; vb /= 63; cv /= 63;
      sum += ((2 * ma * mb + C1) * (2 * cv + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2)); n++;
    }
    return n ? sum / n : 1;
  };

  // ---------- samples (drawn in the browser; nothing extra to download) ----------
  const cvBlob = (cv, q) => new Promise(r => cv.toBlob(r, 'image/jpeg', q || 0.9));
  function dataUrlToBlob(u) {
    const [h, b] = u.split(','), bin = atob(b), a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Blob([a], { type: (h.match(/:(.*?);/) || [])[1] || 'image/jpeg' });
  }
  async function photo() { return new File([dataUrlToBlob(IL.SAMPLE)], 'sample-photo.jpg', { type: 'image/jpeg' }); }
  async function photo2() {                                   // the same photo with a few deliberate changes (for Pixel diff)
    const img = await IL.loadImage(await photo()), c = IL.toCanvas(img), x = c.getContext('2d'), w = c.width, h = c.height;
    x.fillStyle = '#f97316'; x.beginPath(); x.arc(w * .66, h * .24, h * .07, 0, 7); x.fill();
    x.fillStyle = 'rgba(255,255,255,.92)'; x.fillRect(w * .1, h * .78, w * .3, h * .07);
    return new File([await cvBlob(c, .92)], 'sample-photo-edited.jpg', { type: 'image/jpeg' });
  }
  async function doc() {                                      // a typed page, photographed on a desk, slightly rotated and unevenly lit
    const P = IL.el('canvas'); P.width = 1240; P.height = 1500;
    let x = P.getContext('2d');
    x.fillStyle = '#fbfaf5'; x.fillRect(0, 0, P.width, P.height);
    x.fillStyle = '#16181f'; x.font = '700 58px Arial, Helvetica, sans-serif'; x.fillText('Bimba sample document', 90, 150);
    x.font = '400 36px Arial, Helvetica, sans-serif';
    ['Everything on this page was typed by a script and then',
     'photographed on a desk. Use the document scanner to',
     'straighten it, or run OCR to read the text back.',
     '',
     'Nothing leaves your device: no upload, no account.'].forEach((l, i) => x.fillText(l, 90, 250 + i * 60));
    x.font = '700 34px Arial, Helvetica, sans-serif'; x.fillText('Item', 90, 640); x.fillText('Qty', 700, 640); x.fillText('Price', 950, 640);
    x.fillRect(90, 660, 1060, 3); x.font = '400 34px Arial, Helvetica, sans-serif';
    [['Notebook', '2', '120.00'], ['Pen set', '1', '45.50'], ['Desk lamp', '1', '119.50']].forEach((r, i) => {
      x.fillText(r[0], 90, 720 + i * 62); x.fillText(r[1], 700, 720 + i * 62); x.fillText(r[2], 950, 720 + i * 62);
    });
    x.fillRect(90, 920, 1060, 3); x.font = '700 38px Arial, Helvetica, sans-serif';
    x.fillText('Total', 90, 985); x.fillText('285.00', 950, 985);
    x.font = '400 30px Arial, Helvetica, sans-serif'; x.fillStyle = '#4a5060';
    x.fillText('Thank you for trying Bimba — free, offline, private.', 90, 1380);
    const C = IL.el('canvas'); C.width = 1800; C.height = 2000; x = C.getContext('2d');
    const g = x.createLinearGradient(0, 0, C.width, C.height); g.addColorStop(0, '#2b2118'); g.addColorStop(1, '#4a3826');
    x.fillStyle = g; x.fillRect(0, 0, C.width, C.height);
    x.save(); x.translate(C.width / 2, C.height / 2); x.rotate(-0.06); x.transform(1, 0.015, -0.02, 1, 0, 0);
    x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 50; x.shadowOffsetY = 18;
    x.drawImage(P, -P.width / 2, -P.height / 2 - 40); x.restore();
    const l = x.createLinearGradient(0, 0, C.width, 0); l.addColorStop(0, 'rgba(0,0,0,.28)'); l.addColorStop(.6, 'rgba(0,0,0,0)'); l.addColorStop(1, 'rgba(255,255,255,.06)');
    x.fillStyle = l; x.fillRect(0, 0, C.width, C.height);
    return new File([await cvBlob(C, .9)], 'sample-document.jpg', { type: 'image/jpeg' });
  }
  async function pdf() {                                      // a 2-page PDF made from the sample document (for PDF → images)
    const f = await doc(), img = await IL.loadImage(f), c = IL.toCanvas(img, 900, Math.round(900 * img.naturalHeight / img.naturalWidth));
    const jb = await cvBlob(c, .85), j = new Uint8Array(await jb.arrayBuffer());
    const b = IL.docscan.buildPDF([{ w: c.width, h: c.height, jpeg: j }, { w: c.width, h: c.height, jpeg: j }], 'a4', 18);
    return new File([b], 'sample-document.pdf', { type: 'application/pdf' });
  }
  const makers = { photo, photo2, doc, pdf };
  IL.sample = { file: kind => (makers[kind] || photo)() };
})(window.Bimba);
