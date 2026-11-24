# ED Scanner — Project Plan

## Overview
Single-page, client-only website that reads expiry dates (ED) from product photos using OCR.
Stack: HTML + CSS + JavaScript + Tesseract.js (CDN). No backend, no paid API, no database.

## Files
- `index.html` — markup & CDN scripts
- `style.css` — styling
- `app.js` — all logic (upload, crop, preprocessing, OCR, date extraction, result render)

## Sub-Tasks

### Sub-Task 1 — Project Scaffold `[ ] pending`
Create base file structure with Tesseract.js CDN linked.
- `index.html`: sections `#upload-section`, `#crop-section`, `#result-section`
- `style.css`: CSS reset, base typography, layout
- `app.js`: empty stub
- Tesseract.js v5 CDN: `https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js`

### Sub-Task 2 — Image Upload + Preview `[ ] pending`
- `<input type="file" accept="image/*">` with styled label button
- On file select: show preview `<img>` in `#crop-section`
- Store original File/dataURL for use in crop or direct OCR

### Sub-Task 3 — Interactive Crop Feature `[ ] pending`
- Overlay canvas on top of preview image for drawing crop rectangle
- Mouse/touch drag to draw crop box (with resize handles if possible)
- "Gunakan Area Ini" button: crop image to canvas, show cropped preview
- "Ulangi Crop" button: reset crop overlay
- "Gunakan Foto Asli" button: skip crop, use full image
- Crop output: canvas element passed to preprocessing

### Sub-Task 4 — Image Preprocessing `[ ] pending`
- `preprocessImage(source)` → offscreen canvas
- Steps: grayscale conversion + contrast stretch (pixel-level via getImageData)
- Returns canvas for Tesseract

### Sub-Task 5 — OCR with Tesseract.js `[ ] pending`
- `runOCR(canvas)` → promise resolving with text string
- `Tesseract.recognize(canvas, 'eng', { tessedit_char_whitelist: '...' })`
- Live progress bar during OCR
- Error handling: show user-friendly message

### Sub-Task 6 — Date Pattern Extraction Engine `[ ] pending`
Formats: DD/MM/YYYY, DD-MM-YYYY, DDMMYYYY, MM/DD/YYYY, MM-DD-YYYY,
         YYYY/MM/DD, YYYY-MM-DD, MM/YY, DD MMM YY, MM/YYYY, MM YY, MM-YY, DD MM YYYY
Keywords: EXP, EXPIRY, EXPIRATION, EXPIRED, BEST BEFORE, BEST BY, USE BY,
          BB, BBE, USE BEFORE, ED, KEDALUWARSA, BAIK DIGUNAKAN SEBELUM
Logic:
1. Keyword-proximate match (date within ~60 chars after keyword) — high priority
2. Fallback: scan entire text
Functions: `extractExpiryDate(text)`, `normalizeDate()`, `isExpired()`

### Sub-Task 7 — Result Rendering `[ ] pending`
Show: detected date (normalized DD/MM/YYYY), matched keyword, validity status badge.
- Green "✅ Masih Berlaku" or Red "❌ Sudah Kedaluwarsa"
- Amber "⚠️ Tanggal tidak terdeteksi" on failure
- "Scan Lagi" button to reset

### Sub-Task 8 — Integration & End-to-End Wiring `[ ] pending`
Pipeline: Input → preprocessImage() → runOCR() → extractExpiryDate() → renderResult()
- "Scan Sekarang" button disabled during OCR
- "Scan Lagi" resets all state
