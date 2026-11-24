/**
 * ED Scanner — app.js
 * Upload → Crop (wajib) → Preprocess → OCR → Extract Date → Render Result
 * Stack: Vanilla JS + Tesseract.js v5 (CDN global)
 */

'use strict';

/* ============================================================
   STATE
   ============================================================ */
const state = {
  originalFile: null,       // File object from input
  originalDataURL: null,    // Data URL of original image
  cropDataURL: null,        // Data URL of cropped region (null = use original)
  useCrop: false,           // Whether user chose cropped version
};

/* ============================================================
   DOM REFERENCES
   ============================================================ */
const $ = id => document.getElementById(id);

const sections = {
  upload:  $('upload-section'),
  crop:    $('crop-section'),
  scan:    $('scan-section'),
  result:  $('result-section'),
};

const fileInput        = $('file-input');
const cropCanvas       = $('crop-canvas');
const cropResultCanvas = $('crop-result-canvas');
const cropPreviewWrap  = $('crop-preview-wrap');
const btnUseCrop       = $('btn-use-crop');
const btnRedoCrop      = $('btn-redo-crop');
const btnChangePhoto   = $('btn-change-photo');
const scanPreviewImg   = $('scan-preview-img');
const progressWrap     = $('progress-wrap');
const progressText     = $('progress-text');
const progressBar      = $('progress-bar');
const btnScan          = $('btn-scan');
const btnBackCrop      = $('btn-back-crop');
const btnScanAgain     = $('btn-scan-again');

/* ============================================================
   SECTION VISIBILITY HELPERS
   ============================================================ */
function showOnly(sectionKey) {
  Object.keys(sections).forEach(k => {
    sections[k].classList.toggle('hidden', k !== sectionKey);
  });
}

/* ============================================================
   SECTION 1 — IMAGE UPLOAD
   ============================================================ */
fileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  state.originalFile = file;

  const reader = new FileReader();
  reader.onload = (ev) => {
    state.originalDataURL = ev.target.result;
    state.cropDataURL = null;
    state.useCrop = false;
    initCropSection(ev.target.result);
    showOnly('crop');
  };
  reader.readAsDataURL(file);
});

btnChangePhoto.addEventListener('click', () => {
  resetAll();
  showOnly('upload');
  fileInput.value = '';
});

/* ============================================================
   SECTION 2 — INTERACTIVE CROP
   ============================================================ */

// --- Crop state ---
const crop = {
  img: null,         // HTMLImageElement (original)
  scale: 1,          // canvas display scale vs natural image size
  drawing: false,
  confirmed: false,
  startX: 0, startY: 0,
  endX: 0, endY: 0,
};

const cropNote = () => $('crop-required-note');

function initCropSection(dataURL) {
  // Reset crop state
  crop.drawing = false;
  crop.confirmed = false;
  crop.startX = crop.startY = crop.endX = crop.endY = 0;
  btnUseCrop.disabled = true;
  cropNote()?.classList.remove('hidden');
  btnRedoCrop.classList.add('hidden');
  cropPreviewWrap.classList.add('hidden');

  const img = new Image();
  img.onload = () => {
    crop.img = img;

    // Size the canvas to fit within 580px wide (parent card width)
    const maxW = Math.min(580, img.naturalWidth);
    const maxH = Math.min(420, img.naturalHeight);
    const scaleW = maxW / img.naturalWidth;
    const scaleH = maxH / img.naturalHeight;
    crop.scale = Math.min(scaleW, scaleH, 1);

    cropCanvas.width  = Math.round(img.naturalWidth  * crop.scale);
    cropCanvas.height = Math.round(img.naturalHeight * crop.scale);

    drawCropCanvas();
  };
  img.src = dataURL;
}

function drawCropCanvas(selRect) {
  const ctx = cropCanvas.getContext('2d');
  ctx.clearRect(0, 0, cropCanvas.width, cropCanvas.height);
  ctx.drawImage(crop.img, 0, 0, cropCanvas.width, cropCanvas.height);

  if (selRect) {
    const { x, y, w, h } = selRect;
    // Dark overlay outside selection
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(0, 0, cropCanvas.width, cropCanvas.height);

    // Clear selection area (restore image)
    ctx.clearRect(x, y, w, h);
    ctx.drawImage(crop.img,
      x / crop.scale, y / crop.scale, w / crop.scale, h / crop.scale,
      x, y, w, h
    );

    // Selection border
    ctx.strokeStyle = '#1a56db';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);

    // Corner handles
    drawHandles(ctx, x, y, w, h);
  }
}

function drawHandles(ctx, x, y, w, h) {
  const hs = 7; // handle size
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#1a56db';
  ctx.lineWidth = 1.5;
  const corners = [
    [x, y], [x + w, y], [x, y + h], [x + w, y + h]
  ];
  corners.forEach(([cx, cy]) => {
    ctx.fillRect(cx - hs/2, cy - hs/2, hs, hs);
    ctx.strokeRect(cx - hs/2, cy - hs/2, hs, hs);
  });
}

function getNormRect() {
  const x = Math.min(crop.startX, crop.endX);
  const y = Math.min(crop.startY, crop.endY);
  const w = Math.abs(crop.endX - crop.startX);
  const h = Math.abs(crop.endY - crop.startY);
  return { x, y, w, h };
}

function getCanvasPos(e) {
  const rect = cropCanvas.getBoundingClientRect();
  const scaleX = cropCanvas.width  / rect.width;
  const scaleY = cropCanvas.height / rect.height;
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top)  * scaleY,
  };
}

// Mouse events
cropCanvas.addEventListener('mousedown', onDragStart);
cropCanvas.addEventListener('mousemove', onDragMove);
cropCanvas.addEventListener('mouseup',   onDragEnd);
cropCanvas.addEventListener('mouseleave', onDragEnd);

// Touch events
cropCanvas.addEventListener('touchstart', (e) => { e.preventDefault(); onDragStart(e); }, { passive: false });
cropCanvas.addEventListener('touchmove',  (e) => { e.preventDefault(); onDragMove(e);  }, { passive: false });
cropCanvas.addEventListener('touchend',   (e) => { e.preventDefault(); onDragEnd(e);   }, { passive: false });

function onDragStart(e) {
  if (crop.confirmed) return;
  crop.drawing = true;
  const pos = getCanvasPos(e);
  crop.startX = pos.x;
  crop.startY = pos.y;
  crop.endX = pos.x;
  crop.endY = pos.y;
}

function onDragMove(e) {
  if (!crop.drawing || crop.confirmed) return;
  const pos = getCanvasPos(e);
  crop.endX = pos.x;
  crop.endY = pos.y;
  const r = getNormRect();
  if (r.w > 5 && r.h > 5) {
    drawCropCanvas(r);
  }
}

function onDragEnd(e) {
  if (!crop.drawing) return;
  crop.drawing = false;
  const r = getNormRect();
  if (r.w > 10 && r.h > 10) {
    drawCropCanvas(r);
    btnUseCrop.disabled = false;
    cropNote()?.classList.add('hidden');
  } else {
    // Too small — redraw clean
    drawCropCanvas();
    btnUseCrop.disabled = true;
    cropNote()?.classList.remove('hidden');
  }
}

// "Gunakan Area Ini" — extract cropped region
btnUseCrop.addEventListener('click', () => {
  const r = getNormRect();
  if (r.w <= 0 || r.h <= 0) return;

  // Draw cropped region to result canvas (at natural resolution for best OCR)
  const srcX = r.x / crop.scale;
  const srcY = r.y / crop.scale;
  const srcW = r.w / crop.scale;
  const srcH = r.h / crop.scale;

  cropResultCanvas.width  = srcW;
  cropResultCanvas.height = srcH;
  const ctx = cropResultCanvas.getContext('2d');
  ctx.drawImage(crop.img, srcX, srcY, srcW, srcH, 0, 0, srcW, srcH);

  state.cropDataURL = cropResultCanvas.toDataURL('image/png');
  state.useCrop = true;
  crop.confirmed = true;

  cropPreviewWrap.classList.remove('hidden');
  btnUseCrop.disabled = true;
  btnRedoCrop.classList.remove('hidden');

  // Advance to scan section
  prepareScanSection(state.cropDataURL);
  showOnly('scan');
});

// "Ulangi Crop"
btnRedoCrop.addEventListener('click', () => {
  crop.confirmed = false;
  state.cropDataURL = null;
  state.useCrop = false;
  crop.startX = crop.startY = crop.endX = crop.endY = 0;
  btnUseCrop.disabled = true;
  btnRedoCrop.classList.add('hidden');
  cropPreviewWrap.classList.add('hidden');
  drawCropCanvas();
  cropNote()?.classList.remove('hidden');
  showOnly('crop');
});

/* ============================================================
   SECTION 3 — SCAN CONFIRMATION
   ============================================================ */
function prepareScanSection(dataURL) {
  scanPreviewImg.src = dataURL;
  progressWrap.classList.add('hidden');
  $('variant-progress-list').classList.add('hidden');
  progressBar.style.width = '0%';
  progressText.textContent = 'Memproses…';
  btnScan.disabled = false;
  showResultPanels('none');
}

btnBackCrop.addEventListener('click', () => {
  showOnly('crop');
});

btnScan.addEventListener('click', async () => {
  // Crop wajib: tanpa area crop, scan tidak boleh jalan
  if (!state.cropDataURL) {
    showOnly('crop');
    return;
  }
  btnScan.disabled = true;
  progressWrap.classList.remove('hidden');
  $('variant-progress-list').classList.remove('hidden');
  showResultPanels('none');
  resetVariantUI();

  try {
    const sourceURL = state.cropDataURL;
    const imgEl = await loadImage(sourceURL);

    setProgress(5, 'Menyiapkan preprocessing…');

    const { result, variantLabel } = await runMultiPassOCR(imgEl);

    setProgress(100, 'Selesai!');
    setTimeout(() => {
      renderResult({ result, variantLabel });
      showOnly('result');
    }, 350);

  } catch (err) {
    console.error('Scan error:', err);
    setProgress(0, '');
    progressWrap.classList.add('hidden');
    showResultPanels('result-error');
    showOnly('result');
  }
});

btnScanAgain.addEventListener('click', () => {
  resetAll();
  showOnly('upload');
  fileInput.value = '';
});

// Retry: go back to crop section with the existing photo
function goBackToCrop() {
  showResultPanels('none');
  $('variant-progress-list').classList.add('hidden');
  progressWrap.classList.add('hidden');
  btnScan.disabled = false;
  progressBar.style.width = '0%';
  progressText.textContent = 'Memproses…';
  clearManualInput();
  showOnly('crop');
}

// Retry: start fresh — go back to upload
function goBackToUpload() {
  resetAll();
  showOnly('upload');
  fileInput.value = '';
}

$('btn-retry-crop').addEventListener('click', goBackToCrop);
$('btn-retry-upload').addEventListener('click', goBackToUpload);
$('btn-retry-crop-err').addEventListener('click', goBackToCrop);
$('btn-retry-upload-err').addEventListener('click', goBackToUpload);
$('btn-confirm-crop').addEventListener('click', goBackToCrop);
$('btn-confirm-upload').addEventListener('click', goBackToUpload);

function clearManualInput() {
  const inp = $('manual-date-input');
  const err = $('manual-date-error');
  if (inp) inp.value = '';
  if (err) err.classList.add('hidden');
}

/* ----------------------------------------------------------
   Manual date input handler
   Accepts: MM/YYYY  |  DD/MM/YYYY  |  MM-YYYY  |  DD-MM-YYYY
   ---------------------------------------------------------- */
function parseManualDate(raw) {
  const s = raw.trim().replace(/\s+/g, '');

  // DD/MM/YYYY or DD-MM-YYYY
  let m = s.match(/^(0?[1-9]|[12]\d|3[01])[\/\-](0?[1-9]|1[0-2])[\/\-](20\d{2}|19\d{2})$/);
  if (m) {
    const parsed = { d: +m[1], mo: +m[2], y: +m[3] };
    const dt = toDateObject(parsed);
    if (dt) return { parsed, dateObject: dt, patternName: 'DD/MM/YYYY',
                     displayDate: formatDisplayDate(parsed, 'DD/MM/YYYY'),
                     normalizedDate: normalizeDate(parsed) };
  }

  // MM/YYYY or MM-YYYY
  m = s.match(/^(0?[1-9]|1[0-2])[\/\-](20\d{2}|19\d{2})$/);
  if (m) {
    const parsed = { d: 1, mo: +m[1], y: +m[2] };
    const dt = toDateObject(parsed);
    if (dt) return { parsed, dateObject: dt, patternName: 'MM/YYYY',
                     displayDate: formatDisplayDate(parsed, 'MM/YYYY'),
                     normalizedDate: normalizeDate(parsed) };
  }

  return null;
}

$('btn-manual-submit').addEventListener('click', () => {
  const raw   = $('manual-date-input').value;
  const errEl = $('manual-date-error');
  const result = parseManualDate(raw);
  if (!result) {
    errEl.classList.remove('hidden');
    return;
  }
  errEl.classList.add('hidden');
  showFoundPanel({
    keyword:        'Input Manual',
    displayDate:    result.displayDate,
    normalizedDate: result.normalizedDate,
    dateObject:     result.dateObject,
    patternName:    result.patternName,
  });
  showOnly('result');
});

// Allow Enter key in the manual input field
$('manual-date-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('btn-manual-submit').click();
});

/* ============================================================
   IMAGE HELPERS
   ============================================================ */
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload  = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/* ============================================================
   PREPROCESSING VARIANTS
   Each function takes an HTMLImageElement, returns a canvas.
   ============================================================ */

/** Utility: draw image onto a new canvas, optionally upscaled. */
function imageToCanvas(imgEl, scale) {
  const s = scale || 1;
  const c = document.createElement('canvas');
  c.width  = Math.round(imgEl.naturalWidth  * s);
  c.height = Math.round(imgEl.naturalHeight * s);
  c.getContext('2d').drawImage(imgEl, 0, 0, c.width, c.height);
  return c;
}

/** Compute upscale factor so shortest side is at least targetPx. */
function upscaleFactor(imgEl, targetPx) {
  const minSide = Math.min(imgEl.naturalWidth, imgEl.naturalHeight);
  return minSide < targetPx ? targetPx / minSide : 1;
}

/**
 * Variant 1 — Original (no pixel changes, only upscale if too small).
 * Gives Tesseract the unmodified image, which often works best on
 * high-quality or already-clean photos.
 */
function prepOriginal(imgEl) {
  const scale = upscaleFactor(imgEl, 800);
  return imageToCanvas(imgEl, scale);
}

/**
 * Variant 2 — Upscale 2× (regardless of size).
 * Bigger pixels = better for Tesseract with small print.
 */
function prepUpscale(imgEl) {
  return imageToCanvas(imgEl, 2);
}

/**
 * Variant 3 — Grayscale only (no contrast change).
 * Removes color noise while preserving natural tonal range.
 */
function prepGrayscale(imgEl) {
  const scale = upscaleFactor(imgEl, 1200);
  const c = imageToCanvas(imgEl, scale);
  const ctx = c.getContext('2d');
  const id = ctx.getImageData(0, 0, c.width, c.height);
  const d  = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i+1] + 0.114 * d[i+2];
    d[i] = d[i+1] = d[i+2] = g;
  }
  ctx.putImageData(id, 0, 0);
  return c;
}

/**
 * Variant 4 — High contrast (grayscale + strong contrast stretch).
 * Best for faded or low-contrast labels.
 */
function prepHighContrast(imgEl) {
  const scale = upscaleFactor(imgEl, 1200);
  const c = imageToCanvas(imgEl, scale);
  const ctx = c.getContext('2d');
  const id = ctx.getImageData(0, 0, c.width, c.height);
  const d  = id.data;
  const CONTRAST   = 2.2;
  const BRIGHTNESS = 15;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i+1] + 0.114 * d[i+2];
    let v = CONTRAST * (g - 128) + 128 + BRIGHTNESS;
    v = Math.max(0, Math.min(255, v));
    d[i] = d[i+1] = d[i+2] = v;
  }
  ctx.putImageData(id, 0, 0);
  return c;
}

/**
 * Variant 5 — Otsu-inspired global threshold (grayscale → black/white).
 * Best for crisp printed text on clean backgrounds.
 */
function prepThreshold(imgEl, invert) {
  const scale = upscaleFactor(imgEl, 1400);
  const c = imageToCanvas(imgEl, scale);
  const ctx = c.getContext('2d');
  const id = ctx.getImageData(0, 0, c.width, c.height);
  const d  = id.data;

  // Step 1: grayscale + build histogram
  const hist = new Uint32Array(256);
  const gray = new Uint8Array(d.length / 4);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const g = Math.round(0.299 * d[i] + 0.587 * d[i+1] + 0.114 * d[i+2]);
    gray[j] = g;
    hist[g]++;
  }

  // Step 2: Otsu's threshold calculation
  const total = gray.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0, wB = 0, maxVar = 0, threshold = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > maxVar) { maxVar = v; threshold = t; }
  }

  // Step 3: apply threshold
  for (let j = 0; j < gray.length; j++) {
    const i = j * 4;
    let bit = gray[j] > threshold ? 255 : 0;
    if (invert) bit = 255 - bit;
    d[i] = d[i+1] = d[i+2] = bit;
  }
  ctx.putImageData(id, 0, 0);
  return c;
}

/* ============================================================
   MULTI-PASS OCR ENGINE
   ============================================================ */

/**
 * OCR variant descriptor.
 * id must match the HTML element suffixes: vbar-{id}, vstatus-{id}
 */
const OCR_VARIANTS = [
  { id: 'original',  label: 'Foto Asli',         prep: imgEl => prepOriginal(imgEl)       },
  { id: 'upscale',   label: 'Perbesar 2×',        prep: imgEl => prepUpscale(imgEl)        },
  { id: 'gray',      label: 'Grayscale',           prep: imgEl => prepGrayscale(imgEl)      },
  { id: 'contrast',  label: 'Kontras Tinggi',      prep: imgEl => prepHighContrast(imgEl)   },
  { id: 'threshold', label: 'Threshold',           prep: imgEl => prepThreshold(imgEl, false) },
  { id: 'invert',    label: 'Threshold Invert',    prep: imgEl => prepThreshold(imgEl, true)  },
];

/** Update the per-variant progress bar and status text. */
function setVariantUI(id, pct, statusText, stateClass) {
  const bar = document.getElementById('vbar-' + id);
  const lbl = document.getElementById('vstatus-' + id);
  if (!bar || !lbl) return;
  bar.style.width = pct + '%';
  bar.className   = 'vbar' + (stateClass ? ' ' + stateClass : '');
  lbl.textContent = statusText;
  lbl.className   = 'vstatus' + (stateClass ? ' ' + stateClass : '');
}

/** Reset all variant UI rows to initial state. */
function resetVariantUI() {
  OCR_VARIANTS.forEach(v => setVariantUI(v.id, 0, 'menunggu…', ''));
}

/**
 * Run a single OCR pass with Tesseract.js.
 * @param {HTMLCanvasElement} canvas
 * @param {string} variantId  — used for per-row progress updates
 * @returns {Promise<string>}  OCR text
 */
async function runOCROnCanvas(canvas, variantId) {
  const result = await Tesseract.recognize(canvas, 'eng', {
    logger: (m) => {
      if (m.status === 'recognizing text') {
        const pct = Math.round(m.progress * 100);
        setVariantUI(variantId, pct, `${pct}%`, '');
      }
    },
  });
  return result.data.text;
}

/**
 * Score an extractExpiryDate() result object for ranking across variants.
 * 'certain' with expiry keyword beats 'certain' without beats 'confirm' beats null.
 */
function scoreExtraction(result) {
  if (!result) return -1;
  if (result.type === 'certain') {
    const ex = result.extraction;
    let s = ex.keyword ? 200 : 100;
    if (ex.normalizedDate && ex.normalizedDate.length === 10) s += 20;
    if (ex.patternName && ex.patternName.includes('MMM')) s += 15;
    return s;
  }
  if (result.type === 'confirm') return 10;
  return -1;
}

/**
 * Run OCR on all preprocessing variants sequentially.
 * Merges confirm candidates across variants so the user sees all unique dates.
 * Returns { result, variantLabel } where result is the best single extraction.
 */
async function runMultiPassOCR(imgEl) {
  let bestResult      = null;
  let bestScore       = -1;
  let bestVariant     = null;
  // Accumulate confirm candidates from all variants (may differ between variants)
  const allConfirmCandidates = new Map(); // normalizedDate → candidate entry
  const total = OCR_VARIANTS.length;

  for (let i = 0; i < total; i++) {
    const v = OCR_VARIANTS[i];
    const overallPct = Math.round(5 + (i / total) * 90);
    setProgress(overallPct, `Variasi ${i + 1}/${total}: ${v.label}…`);
    setVariantUI(v.id, 5, 'mulai…', '');

    try {
      const canvas = v.prep(imgEl);
      const text   = await runOCROnCanvas(canvas, v.id);
      const extr   = extractExpiryDate(text);
      const score  = scoreExtraction(extr);

      // Update variant row UI
      if (!extr) {
        setVariantUI(v.id, 100, 'tidak ada tanggal', 'failed');
      } else if (extr.type === 'certain') {
        setVariantUI(v.id, 100, extr.extraction.normalizedDate, 'found');
      } else if (extr.type === 'confirm') {
        setVariantUI(v.id, 100, `${extr.candidates.length} kandidat`, 'found');
        // Merge candidates into shared pool
        extr.candidates.forEach(c => {
          if (!allConfirmCandidates.has(c.normalizedDate)) {
            allConfirmCandidates.set(c.normalizedDate, c);
          }
        });
      }

      if (score > bestScore) {
        bestScore   = score;
        bestResult  = extr;
        bestVariant = v.label;
      }

    } catch (err) {
      console.warn(`OCR variant ${v.id} failed:`, err);
      setVariantUI(v.id, 100, 'error', 'vb-error');
    }
  }

  // If the best result is a 'confirm', replace its candidates with the merged pool
  // so the user sees the union of all unique dates found across all variants
  if (bestResult && bestResult.type === 'confirm' && allConfirmCandidates.size > 0) {
    bestResult = {
      type: 'confirm',
      candidates: Array.from(allConfirmCandidates.values()).slice(0, 6),
    };
  }

  return { result: bestResult, variantLabel: bestVariant };
}

/* ============================================================
   PROGRESS HELPER
   ============================================================ */
function setProgress(pct, text) {
  progressBar.style.width = pct + '%';
  progressText.textContent = text;
}

/* ============================================================
   DATE PATTERN EXTRACTION ENGINE
   ============================================================ */

/* ----------------------------------------------------------
   Month tables — singkatan, nama lengkap Inggris & Indonesia
   ---------------------------------------------------------- */
const MONTH_ABBR = {
  JAN:1, FEB:2, MAR:3, APR:4, MAY:5, JUN:6,
  JUL:7, AUG:8, SEP:9, SEPT:9, OCT:10, NOV:11, DEC:12,
  JANUARY:1, FEBRUARY:2, MARCH:3, APRIL:4, JUNE:6,
  JULY:7, AUGUST:8, SEPTEMBER:9, OCTOBER:10, NOVEMBER:11, DECEMBER:12,
  // Indonesia
  MEI:5, AGU:8, AGT:8, AGS:8, OKT:10, NOP:11, NOV_ID:11, DES:12,
  JANUARI:1, FEBRUARI:2, PEBRUARI:2, MARET:3,
  JUNI:6, JULI:7, AGUSTUS:8, OKTOBER:10, NOPEMBER:11, DESEMBER:12,
};
function monthNum(str) {
  return MONTH_ABBR[str.toUpperCase()] || null;
}

// Nama panjang diletakkan lebih dulu supaya regex memilih kecocokan terpanjang
const M3   = 'SEPT|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|MEI|AGU|AGT|AGS|OKT|NOP|DES';
const MFU  = 'JANUARY|FEBRUARY|MARCH|APRIL|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER';
const MID  = 'JANUARI|FEBRUARI|PEBRUARI|MARET|JUNI|JULI|AGUSTUS|OKTOBER|NOPEMBER|DESEMBER';
const MALL = `${MFU}|${MID}|${M3}`;

// Potongan regex yang dipakai ulang
const DAY  = '(0?[1-9]|[12]\\d|3[01])';
const MON  = '(0?[1-9]|1[0-2])';
const Y4   = '(20\\d{2}|19\\d{2})';
const Y2   = '(\\d{2})';
const SEP  = '[\\s\\/\\-\\.]*';     // pemisah opsional: spasi / - .  (15JAN26 pun terbaca)
const SEP1 = '[\\s\\/\\-\\.,]+';    // pemisah wajib

// 2 digit tahun → 4 digit (00-49 → 20xx, 50-99 → 19xx)
function expandYear(yy) {
  const n = parseInt(yy, 10);
  return n >= 50 ? 1900 + n : 2000 + n;
}
// Tahun 2 digit hanya dipercaya kalau masuk akal untuk tanggal kedaluwarsa
const plausible = y => y >= 2000 && y <= 2060;

/* ----------------------------------------------------------
   OCR noise normalisation
   ---------------------------------------------------------- */
function normaliseOCRNoise(raw) {
  return raw
    .replace(/(?<=\d)O(?=\d)/g, '0')
    .replace(/(?<=\d)[Il|](?=\d)/g, '1')
    .replace(/(?<=\d)S(?=\d)/g, '5')
    .replace(/(?<=\d)B(?=\d)/g, '8')
    .replace(/\bl(\d)/g, '1$1')
    .replace(/(?<=[\/\-\s])I(?=[\/\-\s\d])/g, '1')
    .replace(/(?<=[\/\-\s])S(?=\d)/g, '5')
    .replace(/(?<=[\/\-\s])Z(?=\d)/g, '2')
    // Tahun yang salah baca: "2O26", "Z026" di sebelah nama bulan
    .replace(/\bZ0(\d{2})\b/g, '20$1')
    // Titik / koma sebagai pemisah, hanya di antara angka
    .replace(/(\d)[,.](\d)/g, '$1/$2');
}

const rx = (src, flags = 'gi') => new RegExp(src, flags);

/* ----------------------------------------------------------
   DATE_PATTERNS — dari yang paling spesifik ke paling umum.
   Kontrak: { name, regex (/g), parse(m) → {d,mo,y} | null }
   ---------------------------------------------------------- */
const DATE_PATTERNS = [

  // ═══ TANGGAL LENGKAP, TAHUN 4 DIGIT ═══════════════════════════

  // 2026-06-15 · 2026/06/15 · 2026 06 15
  { name: 'YYYY-MM-DD',
    regex: rx(`\\b(20\\d{2})[\\/\\-\\.\\s]${MON}[\\/\\-\\.\\s]${DAY}\\b`, 'g'),
    parse: m => ({ y: +m[1], mo: +m[2], d: +m[3] }) },

  // 20260615
  { name: 'YYYYMMDD',
    regex: /\b(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\b/g,
    parse: m => ({ y: +m[1], mo: +m[2], d: +m[3] }) },

  // 15/06/2026 · 15-06-2026 · 15.06.2026
  { name: 'DD/MM/YYYY',
    regex: rx(`\\b${DAY}[\\/\\-\\.]${MON}[\\/\\-\\.]${Y4}\\b`, 'g'),
    parse: m => ({ d: +m[1], mo: +m[2], y: +m[3] }) },

  // 15 06 2026
  { name: 'DD MM YYYY',
    regex: rx(`\\b${DAY}\\s+${MON}\\s+${Y4}\\b`, 'g'),
    parse: m => ({ d: +m[1], mo: +m[2], y: +m[3] }) },

  // 15 JANUARY 2026 · 15 JAN 2026 · 15-JAN-2026 · 15JAN2026 · 15 JANUARI 2026
  { name: 'DD MMMM YYYY',
    regex: rx(`\\b${DAY}${SEP}(${MALL})${SEP}${Y4}\\b`),
    parse: m => { const mo = monthNum(m[2]); return mo ? { d: +m[1], mo, y: +m[3] } : null; } },

  // JANUARY 15, 2026 · JAN 15 2026 · JAN-15-2026
  { name: 'MMMM DD YYYY',
    regex: rx(`\\b(${MALL})${SEP}${DAY}[\\s,\\/\\-\\.]*${Y4}\\b`),
    parse: m => { const mo = monthNum(m[1]); return mo ? { d: +m[2], mo, y: +m[3] } : null; } },

  // 2026 JAN 15 · 2026-JAN-15
  { name: 'YYYY MMMM DD',
    regex: rx(`\\b${Y4}${SEP}(${MALL})${SEP}${DAY}\\b`),
    parse: m => { const mo = monthNum(m[2]); return mo ? { d: +m[3], mo, y: +m[1] } : null; } },

  // ═══ BULAN + TAHUN 4 DIGIT (tanpa hari) ═══════════════════════

  // JULY 2029 · JUL 2029 · JUL-2029 · JUL/2029 · JULI 2029
  { name: 'MMMM YYYY',
    regex: rx(`\\b(${MALL})${SEP}${Y4}\\b`),
    parse: m => { const mo = monthNum(m[1]); return mo ? { d: 1, mo, y: +m[2] } : null; } },

  // 2029 JUL · 2029-JUL
  { name: 'YYYY MMMM',
    regex: rx(`\\b${Y4}${SEP}(${MALL})\\b`),
    parse: m => { const mo = monthNum(m[2]); return mo ? { d: 1, mo, y: +m[1] } : null; } },

  // 06/2026 · 06-2026 · 06.2026 · 06 2026
  { name: 'MM/YYYY',
    regex: rx(`\\b${MON}[\\/\\-\\.\\s]${Y4}\\b`, 'g'),
    parse: m => ({ d: 1, mo: +m[1], y: +m[2] }) },

  // 2026/06 · 2026-06
  { name: 'YYYY/MM',
    regex: rx(`\\b(20\\d{2})[\\/\\-\\.]${MON}\\b`, 'g'),
    parse: m => ({ d: 1, mo: +m[2], y: +m[1] }) },

  // ═══ TAHUN 2 DIGIT ════════════════════════════════════════════

  // 15 JAN 26 · 15-JAN-26 · 15JAN26 · 15 JANUARI 26
  { name: 'DD MMMM YY',
    regex: rx(`\\b${DAY}${SEP}(${MALL})${SEP}${Y2}\\b`),
    parse: m => {
      const mo = monthNum(m[2]), y = expandYear(m[3]);
      return (mo && plausible(y)) ? { d: +m[1], mo, y } : null;
    } },

  // JAN 15 26 · JAN-15-26
  { name: 'MMMM DD YY',
    regex: rx(`\\b(${MALL})${SEP}${DAY}${SEP1}${Y2}\\b`),
    parse: m => {
      const mo = monthNum(m[1]), y = expandYear(m[3]);
      return (mo && plausible(y)) ? { d: +m[2], mo, y } : null;
    } },

  // 15/06/26 · 15-06-26 · 15.06.26
  { name: 'DD/MM/YY',
    regex: rx(`\\b${DAY}[\\/\\-\\.]${MON}[\\/\\-\\.]${Y2}\\b`, 'g'),
    parse: m => {
      const y = expandYear(m[3]);
      return plausible(y) ? { d: +m[1], mo: +m[2], y } : null;
    } },

  // 15 06 26 (tahun dibatasi 20-49 agar tidak salah ambil)
  { name: 'DD MM YY',
    regex: rx(`\\b${DAY}\\s+${MON}\\s+([2-4]\\d)\\b`, 'g'),
    parse: m => ({ d: +m[1], mo: +m[2], y: expandYear(m[3]) }) },

  // JUL 29 · JUL-29 · JULY29 · JULI 29
  { name: 'MMMM YY',
    regex: rx(`\\b(${MALL})${SEP}${Y2}\\b`),
    parse: m => {
      const mo = monthNum(m[1]), y = expandYear(m[2]);
      return (mo && y >= 2020 && y <= 2060) ? { d: 1, mo, y } : null;
    } },

  // 06/26 · 06-26
  { name: 'MM/YY',
    regex: /\b(0?[1-9]|1[0-2])[\/\-]([2-9]\d)\b/g,
    parse: m => ({ d: 1, mo: +m[1], y: expandYear(m[2]) }) },

  // 06 26
  { name: 'MM YY',
    regex: /\b(0[1-9]|1[0-2])\s+(2\d|3\d|4\d)\b/g,
    parse: m => ({ d: 1, mo: +m[1], y: expandYear(m[2]) }) },

  // ═══ TANPA PEMISAH ════════════════════════════════════════════

  // 15062026
  { name: 'DDMMYYYY',
    regex: /\b(0[1-9]|[12]\d|3[01])(0[1-9]|1[0-2])(20\d{2})\b/g,
    parse: m => ({ d: +m[1], mo: +m[2], y: +m[3] }) },

  // 150626
  { name: 'DDMMYY',
    regex: /\b(0[1-9]|[12]\d|3[01])(0[1-9]|1[0-2])([2-4]\d)\b/g,
    parse: m => ({ d: +m[1], mo: +m[2], y: expandYear(m[3]) }) },
];

/* ----------------------------------------------------------
   EXPIRY KEYWORDS — ordered longest-first
   ---------------------------------------------------------- */
const KEYWORDS = [
  // English multi-word (longest first so "BEST BEFORE DATE" beats "BEST BEFORE")
  'BEST BEFORE DATE', 'BEST BEFORE', 'BEST BY DATE', 'BEST BY',
  'USE BEFORE DATE',  'USE BEFORE',  'USE BY DATE',   'USE BY',
  'EXPIRY DATE', 'EXPIRATION DATE', 'EXPIRATION', 'EXPIRY', 'EXPIRED',
  // Short English codes
  'EXP DATE', 'EXP', 'BBE', 'BB',
  // Indonesian
  'BAIK DIGUNAKAN SEBELUM', 'TANGGAL KADALUARSA', 'TANGGAL KEDALUWARSA',
  'KADALUARSA', 'KEDALUWARSA',
  // Single-letter code — last to avoid false positives
  'ED',
];

/* ----------------------------------------------------------
   PRODUCTION KEYWORDS — dates near these are manufacture/lot dates,
   NOT expiry dates. Must be excluded from ED candidates.
   ---------------------------------------------------------- */
const PROD_KEYWORDS = [
  // English full
  'MANUFACTURED DATE', 'MANUFACTURE DATE', 'MANUFACTURED',
  'MANUFACTURING DATE', 'DATE OF MANUFACTURE', 'DATE OF MFG',
  'PRODUCTION DATE', 'DATE OF PRODUCTION',
  // Common codes
  'MFG DATE', 'MFD DATE', 'MFG', 'MFD', 'DOM',
  'PROD DATE', 'PROD', 'PRODUCTION',
  // Lot / batch identifiers
  'LOT NO', 'LOT NUMBER', 'LOT', 'BATCH NO', 'BATCH NUMBER', 'BATCH',
  // Indonesian
  'TANGGAL PRODUKSI', 'TANGGAL PEMBUATAN', 'DIPRODUKSI',
  'TGL PRODUKSI', 'TGL PEMBUATAN',
];

// Penanda awal tanggal kedaluwarsa (dengan batas kata) untuk memotong jendela tanggal produksi
const EXPIRY_CUT_RE = /\b(EXPIRY DATE|EXPIRATION|EXPIRY|EXPIRED|EXP|BEST BEFORE|BEST BY|USE BY|USE BEFORE|BBE|BB|ED|KADALUARSA|KEDALUWARSA|BAIK DIGUNAKAN SEBELUM)\b/;

// How far after/around a keyword to look for a date (chars).
const KW_WINDOW = 120;

// Pattern names whose day component is a placeholder (d:1) — no real day was parsed.
const MONTH_ONLY_PATTERNS = new Set([
  'MM/YYYY', 'MM/YY', 'MM YY', 'YYYY/MM',
  'MMMM YYYY', 'YYYY MMMM', 'MMMM YY',
]);

/**
 * Format a parsed date for display.
 * Month-only patterns → "MM/YYYY"; full dates → "DD/MM/YYYY".
 */
function formatDisplayDate(parsed, patternName) {
  const mm = String(parsed.mo).padStart(2, '0');
  const yyyy = String(parsed.y);
  if (MONTH_ONLY_PATTERNS.has(patternName)) {
    return `${mm}/${yyyy}`;
  }
  const dd = String(parsed.d).padStart(2, '0');
  return `${dd}/${mm}/${yyyy}`;
}

/**
 * Normalize a parsed date to DD/MM/YYYY (internal canonical form used for dedup).
 * Always includes day — uses 01 as placeholder for month-only dates.
 */
function normalizeDate(parsed) {
  const dd = String(parsed.d).padStart(2, '0');
  const mm = String(parsed.mo).padStart(2, '0');
  return `${dd}/${mm}/${parsed.y}`;
}

/**
 * Compute days between today and an expiry date.
 * For month-only patterns, compare at start of month vs start of expiry month.
 * Returns { days: number, isMonthOnly: boolean }
 * Positive = days remaining; negative = days past expiry.
 */
function computeDaysRemaining(dateObject, patternName) {
  const isMonthOnly = MONTH_ONLY_PATTERNS.has(patternName);
  const now = new Date();

  let today, expiry;
  if (isMonthOnly) {
    // Compare at month granularity: start of current month vs start of expiry month
    today  = new Date(now.getFullYear(), now.getMonth(), 1);
    expiry = new Date(dateObject.getFullYear(), dateObject.getMonth(), 1);
  } else {
    today  = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    expiry = new Date(dateObject.getFullYear(), dateObject.getMonth(), dateObject.getDate());
  }

  const diffMs   = expiry.getTime() - today.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
  return { days: diffDays, isMonthOnly };
}

/**
 * Format days remaining into a human-readable string.
 */
function formatDaysRemaining(days, isMonthOnly) {
  const prefix = isMonthOnly ? '±' : '';  // approximate for month-only dates
  if (days === 0)   return `${prefix}Hari ini kedaluwarsa`;
  if (days > 0) {
    if (days < 30)  return `${prefix}${days} hari lagi`;
    if (days < 365) {
      const mo = Math.floor(days / 30);
      const d  = days % 30;
      return d > 0 ? `${prefix}${mo} bulan ${d} hari lagi` : `${prefix}${mo} bulan lagi`;
    }
    const yr = Math.floor(days / 365);
    const mo = Math.floor((days % 365) / 30);
    return mo > 0 ? `${prefix}${yr} tahun ${mo} bulan lagi` : `${prefix}${yr} tahun lagi`;
  }
  // past expiry
  const absDays = Math.abs(days);
  if (absDays < 30)  return `${prefix}${absDays} hari yang lalu`;
  if (absDays < 365) {
    const mo = Math.floor(absDays / 30);
    return `${prefix}${mo} bulan yang lalu`;
  }
  const yr = Math.floor(absDays / 365);
  const mo = Math.floor((absDays % 365) / 30);
  return mo > 0 ? `${prefix}${yr} tahun ${mo} bulan yang lalu` : `${prefix}${yr} tahun yang lalu`;
}

/**
 * Build a Date object from parsed parts; return null if invalid.
 */
function toDateObject(parsed) {
  const dt = new Date(parsed.y, parsed.mo - 1, parsed.d);
  if (isNaN(dt.getTime())) return null;
  if (dt.getFullYear() !== parsed.y || dt.getMonth() !== parsed.mo - 1) return null;
  return dt;
}

/**
 * Try every DATE_PATTERN against `slice`.
 * Returns the FIRST (most-specific pattern) valid match, or null.
 */
function findDateInSlice(slice) {
  for (const pattern of DATE_PATTERNS) {
    pattern.regex.lastIndex = 0;
    let m;
    while ((m = pattern.regex.exec(slice)) !== null) {
      const parsed = pattern.parse(m);
      if (!parsed) continue;
      const dateObj = toDateObject(parsed);
      if (!dateObj) continue;
      return { rawMatch: m[0], parsed, patternName: pattern.name, dateObject: dateObj };
    }
  }
  return null;
}

/**
 * Run findDateInSlice on all positions in `text` from `fromIndex`,
 * searching within KW_WINDOW characters.
 */
function findDateInText(text, fromIndex) {
  const start = (fromIndex != null) ? fromIndex : 0;
  const slice = (fromIndex != null)
    ? text.slice(start, start + KW_WINDOW)
    : text;
  return findDateInSlice(slice);
}

/* ----------------------------------------------------------
   buildDateEntry — make a canonical date record from a regex match
   ---------------------------------------------------------- */
function buildDateEntry(m, pattern, kwLabel, kwType) {
  const parsed  = pattern.parse(m);
  if (!parsed) return null;
  const dateObj = toDateObject(parsed);
  if (!dateObj) return null;
  return {
    rawMatch:       m[0],
    parsed,
    patternName:    pattern.name,
    dateObject:     dateObj,
    normalizedDate: normalizeDate(parsed),                      // canonical DD/MM/YYYY (dedup key)
    displayDate:    formatDisplayDate(parsed, pattern.name),    // display: MM/YYYY for month-only
    keyword:        kwLabel || null,
    type:           kwType  || 'unlabelled',
  };
}

/* ----------------------------------------------------------
   scoreEntry — higher is better for expiry candidates
   ---------------------------------------------------------- */
function scoreEntry(entry) {
  let s = 0;
  if (entry.type === 'expiry')      s += 200;
  if (entry.type === 'unlabelled')  s += 50;
  // production dates should never win — they get 0 bonus
  if (!MONTH_ONLY_PATTERNS.has(entry.patternName)) s += 30;  // ada hari yang nyata → lebih spesifik
  if (entry.patternName.includes('YYYY')) s += 5;           // tahun 4 digit lebih bisa dipercaya
  if (entry.patternName.includes('MMM'))  s += 15;   // named month reliable
  if (entry.dateObject.getFullYear() >= 2020) s += 10;
  return s;
}

/* ----------------------------------------------------------
   dedupeEntries — keep only unique normalizedDate values,
   preferring entries with an expiry keyword.
   ---------------------------------------------------------- */
function dedupeEntries(entries) {
  const seen = new Map();
  for (const e of entries) {
    const key = e.normalizedDate;
    if (!seen.has(key) || scoreEntry(e) > scoreEntry(seen.get(key))) {
      seen.set(key, e);
    }
  }
  return Array.from(seen.values());
}

/**
 * extractExpiryDate — context-aware extraction.
 *
 * Returns one of:
 *   { type: 'certain',  extraction: {...} }   — single confirmed expiry date
 *   { type: 'confirm',  candidates: [...] }   — user must choose from unlabelled dates
 *   null                                       — nothing found
 *
 * @param {string} ocrText
 */
function extractExpiryDate(ocrText) {
  if (!ocrText || !ocrText.trim()) return null;

  // Step 1: normalise OCR noise → uppercase → collapse whitespace
  const text = normaliseOCRNoise(ocrText)
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();

  // Step 2: collect ALL dates from the whole text with context labels
  const allEntries = [];

  // 2a: scan for EXPIRY keywords first
  for (const kw of KEYWORDS) {
    let idx = 0;
    while (true) {
      const pos = text.indexOf(kw, idx);
      if (pos === -1) break;
      // Look in KW_WINDOW chars after the keyword, and up to 25 chars before it
      // (some labels appear as "15/06/2026 EXP")
      const start = Math.max(0, pos - 25);
      const slice = text.slice(start, pos + kw.length + KW_WINDOW);
      for (const pattern of DATE_PATTERNS) {
        pattern.regex.lastIndex = 0;
        let m;
        while ((m = pattern.regex.exec(slice)) !== null) {
          const e = buildDateEntry(m, pattern, kw, 'expiry');
          if (e) allEntries.push(e);
        }
      }
      idx = pos + 1;
    }
  }

  // 2b: scan for PRODUCTION keywords — mark those dates so we can exclude them
  const prodDateKeys = new Set();
  for (const kw of PROD_KEYWORDS) {
    let idx = 0;
    while (true) {
      const pos = text.indexOf(kw, idx);
      if (pos === -1) break;
      const start = Math.max(0, pos - 25);
      // Potong jendela di kata kunci EXP berikutnya, supaya tanggal EXP
      // yang ada tepat setelah "MFG ..." tidak ikut dianggap tanggal produksi.
      let tail = text.slice(pos + kw.length, pos + kw.length + KW_WINDOW);
      const cut = tail.search(EXPIRY_CUT_RE);
      if (cut !== -1) tail = tail.slice(0, cut);
      // Kalau 25 karakter sebelum MFG memuat kata EXP, tanggal di situ milik EXP — abaikan.
      let head = text.slice(start, pos);
      if (EXPIRY_CUT_RE.test(head)) head = '';
      const slice = head + text.slice(pos, pos + kw.length) + tail;
      for (const pattern of DATE_PATTERNS) {
        pattern.regex.lastIndex = 0;
        let m;
        while ((m = pattern.regex.exec(slice)) !== null) {
          const e = buildDateEntry(m, pattern, kw, 'production');
          if (e) prodDateKeys.add(e.normalizedDate);
        }
      }
      idx = pos + 1;
    }
  }

  // 2c: remove any expiry entry whose date was also claimed by a production keyword
  // (production keyword wins — the date is ambiguous at best)
  const expiryEntries = allEntries.filter(
    e => e.type === 'expiry' && !prodDateKeys.has(e.normalizedDate)
  );

  // Step 3: if we have confirmed expiry dates, pick the best and return 'certain'
  if (expiryEntries.length > 0) {
    expiryEntries.sort((a, b) => scoreEntry(b) - scoreEntry(a));
    const best = expiryEntries[0];
    return {
      type: 'certain',
      extraction: {
        keyword:        best.keyword,
        rawMatch:       best.rawMatch,
        normalizedDate: best.normalizedDate,
        displayDate:    best.displayDate,
        dateObject:     best.dateObject,
        patternName:    best.patternName,
      },
    };
  }

  // Step 4: no expiry keyword found — scan full text for all dates
  const unlabelled = [];
  for (const pattern of DATE_PATTERNS) {
    pattern.regex.lastIndex = 0;
    let m;
    while ((m = pattern.regex.exec(text)) !== null) {
      const e = buildDateEntry(m, pattern, null, 'unlabelled');
      if (!e) continue;
      // Skip if this date was tagged by a production keyword
      if (prodDateKeys.has(e.normalizedDate)) continue;
      unlabelled.push(e);
    }
  }

  if (unlabelled.length === 0) return null;

  // Deduplicate
  const unique = dedupeEntries(unlabelled);
  unique.sort((a, b) => scoreEntry(b) - scoreEntry(a));

  // Step 5: single unlabelled date → return 'certain' (nothing to disambiguate)
  if (unique.length === 1) {
    const e = unique[0];
    return {
      type: 'certain',
      extraction: {
        keyword:        null,
        rawMatch:       e.rawMatch,
        normalizedDate: e.normalizedDate,
        displayDate:    e.displayDate,
        dateObject:     e.dateObject,
        patternName:    e.patternName,
      },
    };
  }

  // Step 6: multiple unlabelled dates → ask user to confirm
  return {
    type: 'confirm',
    candidates: unique.slice(0, 6).map(e => ({
      normalizedDate: e.normalizedDate,
      displayDate:    e.displayDate,
      dateObject:     e.dateObject,
      patternName:    e.patternName,
      rawMatch:       e.rawMatch,
    })),
  };
}

/* ============================================================
   RESULT RENDERING
   ============================================================ */

/**
 * Show exactly one result panel, hide all others.
 * which: 'found' | 'confirm' | 'not-found' | 'error' | 'none'
 */
function showResultPanels(which) {
  ['result-found', 'result-confirm', 'result-not-found', 'result-error'].forEach(id => {
    // 'none' hides all; otherwise show only the matching panel
    const shouldHide = (which === 'none') || (id !== which);
    $(id).classList.toggle('hidden', shouldHide);
  });
}

/**
 * Populate and show the "found" panel.
 * extraction: { keyword, displayDate, normalizedDate, dateObject, patternName }
 */
function showFoundPanel(extraction) {
  const { keyword, displayDate, dateObject, patternName } = extraction;

  // Display date — use displayDate which is correctly MM/YYYY for month-only patterns
  $('result-date').textContent    = displayDate || extraction.normalizedDate;
  $('result-keyword').textContent = keyword || '— (tidak ada label)';
  $('result-pattern').textContent = patternName || '—';

  // Days remaining calculation
  const { days, isMonthOnly } = computeDaysRemaining(dateObject, patternName);
  const daysEl = $('result-days');
  const daysText = formatDaysRemaining(days, isMonthOnly);
  daysEl.textContent = daysText;
  if (days > 30)       daysEl.className = 'result-value days-value valid';
  else if (days > 0)   daysEl.className = 'result-value days-value expiring';
  else                 daysEl.className = 'result-value days-value expired';

  // Status block — prominent KEDALUWARSA / BELUM KEDALUWARSA
  const statusWrap = $('result-status-wrap');
  const isExpired  = days < 0;
  // For month-only: same month = not expired yet
  const isSameMonth = isMonthOnly && days === 0;

  if (!isExpired || isSameMonth) {
    statusWrap.innerHTML = `
      <div class="status-block valid">
        <span class="status-icon">✅</span>
        <span class="status-text">BELUM KEDALUWARSA</span>
      </div>`;
  } else {
    statusWrap.innerHTML = `
      <div class="status-block expired">
        <span class="status-icon">❌</span>
        <span class="status-text">KEDALUWARSA</span>
      </div>`;
  }

  showResultPanels('result-found');
}

/**
 * Build and show the confirmation panel with clickable date buttons.
 */
function showConfirmPanel(candidates) {
  const listEl = $('confirm-candidates');
  listEl.innerHTML = '';

  candidates.forEach(c => {
    const btn = document.createElement('button');
    btn.className = 'confirm-btn';

    const { days, isMonthOnly } = computeDaysRemaining(c.dateObject, c.patternName);
    const isExpired = days < 0 && !(isMonthOnly && days === 0);
    const daysText  = formatDaysRemaining(days, isMonthOnly);
    const displayD  = c.displayDate || c.normalizedDate;

    btn.innerHTML = `
      <span class="cdate">${displayD}</span>
      <span class="cmeta">
        <span class="ctag">${isExpired ? '⚠️ Sudah lewat' : '📦 Aktif'}</span><br>
        ${daysText}<br>
        <span style="font-size:0.68rem;opacity:0.7">${c.patternName}</span>
      </span>`;

    btn.addEventListener('click', () => {
      showFoundPanel({
        keyword:        null,
        displayDate:    c.displayDate,
        normalizedDate: c.normalizedDate,
        dateObject:     c.dateObject,
        patternName:    c.patternName,
      });
    });

    listEl.appendChild(btn);
  });

  showResultPanels('result-confirm');
}

/**
 * Main render dispatcher.
 * Receives { result, variantLabel } from runMultiPassOCR.
 * result: { type: 'certain', extraction } | { type: 'confirm', candidates } | null
 */
function renderResult({ result, variantLabel }) {
  progressWrap.classList.add('hidden');

  // Show which preprocessing variant produced the best result
  const srcWrap = $('result-source');
  const srcName = $('result-source-name');
  if (srcWrap && srcName && variantLabel) {
    srcName.textContent = variantLabel;
    srcWrap.classList.remove('hidden');
  } else if (srcWrap) {
    srcWrap.classList.add('hidden');
  }

  if (!result) {
    showResultPanels('result-not-found');
    return;
  }

  if (result.type === 'certain') {
    showFoundPanel(result.extraction);
    return;
  }

  if (result.type === 'confirm') {
    showConfirmPanel(result.candidates);
    return;
  }

  showResultPanels('result-not-found');
}

/* ============================================================
   RESET
   ============================================================ */
function resetAll() {
  state.originalFile    = null;
  state.originalDataURL = null;
  state.cropDataURL     = null;
  state.useCrop         = false;

  crop.drawing   = false;
  crop.confirmed = false;
  crop.img       = null;
  crop.startX = crop.startY = crop.endX = crop.endY = 0;

  // Clear canvases
  [cropCanvas, cropResultCanvas].forEach(c => {
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
  });

  scanPreviewImg.src = '';
  progressBar.style.width = '0%';
  progressText.textContent = 'Memproses…';
  progressWrap.classList.add('hidden');
  $('variant-progress-list').classList.add('hidden');
  $('result-source')?.classList.add('hidden');
  showResultPanels('none');
  btnUseCrop.disabled = true;
  btnRedoCrop.classList.add('hidden');
  cropPreviewWrap.classList.add('hidden');
  btnScan.disabled = false;
}

/* ============================================================
   INIT
   ============================================================ */
showOnly('upload');
