/* Bimba — tool registry (metadata only; builders in js/tools/*.js)
   primary:true → oversized primary cards (top of page)
   g: '<i18n key>' → starts a secondary group section
   sens:true  → responsible-use gate before the tool opens (see js/ethics.js)
   ai:true    → "on-device AI" chip          new:true → "new" chip
   in:'img'|'pdf'|'img,pdf'|'heic' → what the task chooser offers it for (default 'img'); min:2 → needs two or more files
   sample:[…] → "try a sample" kinds, one per drop-zone in order (see IL.sample in js/core.js)
   k: extra English search words (tool names/descriptions are searched in the current language too)
   Names/descriptions come from the language packs: tool.<id>.t / tool.<id>.d (English here is the fallback). */
window.Bimba = window.Bimba || { tools: {} };

window.Bimba.registry = [
  // ----- primary (oversized) -----
  { id: 'compress', ico: '⤓', t: 'Compress', d: 'Shrink file size with a live quality preview.', primary: true, sample: ['photo'], k: 'shrink reduce smaller optimise kb mb size smart ssim' },
  { id: 'convert',  ico: '⇄', t: 'Convert',  d: 'PNG, JPEG, WebP — batch, one click.',          primary: true, sample: ['photo'], k: 'format png jpg jpeg webp change' },
  { id: 'resize',   ico: '⤢', t: 'Resize',   d: 'Scale by pixels, percent, or fit.',            primary: true, sample: ['photo'], k: 'scale dimensions pixels width height' },

  // ----- secondary groups -----
  { g: 'grp.edit' },
  { id: 'crop',      ico: '⌗', t: 'Crop',          d: 'Drag a region or pick a fixed aspect ratio.', sample: ['photo'], k: 'cut trim aspect ratio square' },
  { id: 'transform', ico: '⟳', t: 'Rotate & flip', d: 'Rotate 90° steps, flip horizontally / vertically.', sample: ['photo'], k: 'rotate flip mirror turn' },
  { id: 'adjust',    ico: '☼', t: 'Adjust',        d: 'Brightness, contrast, colour and sharpness with a live preview.', sample: ['photo'], new: true, k: 'brightness contrast saturation warmth sharpen colour color enhance levels' },
  { id: 'watermark', ico: '※', t: 'Watermark',     d: 'Overlay text on one image or a whole batch.', sample: ['photo'], k: 'stamp text logo copyright' },
  { id: 'restore',   ico: '✧', t: 'Photo restore & colorize', d: 'Fix fading, dust and noise; add a colour tint.', sens: true, sample: ['photo'], k: 'old photo repair scratch dust fade sepia colorize' },

  { g: 'grp.docs' },
  { id: 'docscan',    ico: '▤', t: 'Document scanner', d: 'Straighten a photo of a page, clean it up, save as PDF.', sens: true, sample: ['doc'], k: 'scan camera page paper perspective' },
  { id: 'imgpdf',     ico: '▥', t: 'Image → PDF',      d: 'Combine images into one PDF — reorder, pick page size.', sample: ['photo'], k: 'jpg to pdf combine merge photos' },
  { id: 'pdf2img',    ico: '▦', t: 'PDF → images',     d: 'Turn every page of a PDF into PNG or JPG.', in: 'pdf', sample: ['pdf'], new: true, k: 'pdf to jpg png pages extract' },
  { id: 'searchable', ico: '⌕', t: 'Searchable PDF',   d: 'Scan to a PDF you can search and copy text from — OCR runs on your device.', in: 'img,pdf', sens: true, ai: true, sample: ['doc'], new: true, k: 'ocr scan text layer copy search pdf' },

  { g: 'grp.utility' },
  { id: 'targetsize', ico: '⎙', t: 'Compress to size', d: 'Hit an exact limit: 50 KB, 100 KB, 200 KB, 500 KB or 1 MB.', sens: true, sample: ['photo'], k: 'exact kb mb limit upload form passport 50kb 100kb 200kb' },
  { id: 'heic',       ico: '◈', t: 'HEIC → JPG',       d: 'Convert iPhone photos (HEIC) to JPG, PNG or WebP.', in: 'heic', new: true, k: 'iphone heif apple photo convert jpg' },
  { id: 'pixeldiff',  ico: '◐', t: 'Pixel diff',       d: 'Compare two images and highlight what changed.', min: 2, sample: ['photo', 'photo2'], k: 'compare difference diff' },
  { id: 'favicon',    ico: '◧', t: 'Favicon set',      d: 'Generate 16–512px icons + ZIP from one image.', sample: ['photo'], k: 'icon ico app icon' },
  { id: 'exif',       ico: '⊗', t: 'Strip EXIF',       d: 'Remove camera/location metadata. Re-encode clean.', sample: ['photo'], k: 'metadata gps location privacy remove' },

  { g: 'grp.ai' },
  { id: 'bgremove', ico: '◑', t: 'Background remover',  d: 'Cut out the subject. Runs a small model on your device.', sens: true, ai: true, sample: ['photo'], k: 'transparent cutout remove background' },
  { id: 'upscale',  ico: '⤊', t: 'Upscaler',            d: 'Enlarge 2×–4× with an on-device ESRGAN model.',           sens: true, ai: true, sample: ['photo'], k: 'enlarge bigger sharpen super resolution' },
  { id: 'ocr',      ico: '≣', t: 'OCR — image to text', d: 'Read text from images in English and 9 Indian languages.', sens: true, ai: true, sample: ['doc'], k: 'text extract read recognise recognize' }
];
