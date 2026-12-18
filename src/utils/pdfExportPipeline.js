import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import { getPdfEngine } from '../lib/pdfEngine';

const hexToRgb = (hex = '#111827') => {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return rgb(((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255);
};

const getStandardFontKey = (family, isBold, isItalic) => {
  if (family === 'serif') {
    if (isBold && isItalic) return StandardFonts.TimesRomanBoldItalic;
    if (isBold) return StandardFonts.TimesRomanBold;
    if (isItalic) return StandardFonts.TimesRomanItalic;
    return StandardFonts.TimesRoman;
  }
  if (family === 'mono') {
    if (isBold && isItalic) return StandardFonts.CourierBoldOblique;
    if (isBold) return StandardFonts.CourierBold;
    if (isItalic) return StandardFonts.CourierOblique;
    return StandardFonts.Courier;
  }
  if (isBold && isItalic) return StandardFonts.HelveticaBoldOblique;
  if (isBold) return StandardFonts.HelveticaBold;
  if (isItalic) return StandardFonts.HelveticaOblique;
  return StandardFonts.Helvetica;
};

const getCanvasFontStack = (family) => {
  if (family === 'serif') return 'Georgia, "Times New Roman", serif';
  if (family === 'mono') return '"Courier New", Courier, monospace';
  return 'Arial, Helvetica, system-ui, sans-serif';
};

// Detects characters outside standard PDF WinAnsi encoding (e.g., ₹, Hindi, Marathi, emojis)
const isWinAnsiSafe = (text) => {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    const allowed =
      code === 10 ||
      code === 13 ||
      (code >= 32 && code <= 126) ||
      (code >= 160 && code <= 255);
    if (!allowed) return false;
  }
  return true;
};

// Renders Unicode text to a high-DPI transparent PNG so non-Latin edits never crash pdf-lib
async function renderUnicodeLineToPng(text, fontSize, fontFamily, isBold, isItalic, textColor) {
  const scale = 4;
  const lines = String(text).split(/\r?\n/);
  const fontCss = `${isItalic ? 'italic ' : ''}${isBold ? 'bold ' : ''}${fontSize * scale}px ${getCanvasFontStack(fontFamily)}`;
  const lineHeightPx = fontSize * 1.22 * scale;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  mCtx.font = fontCss;

  let maxW = 10;
  for (const l of lines) {
    maxW = Math.max(maxW, mCtx.measureText(l || ' ').width);
  }

  const padX = Math.ceil(fontSize * 0.2 * scale);
  const padY = Math.ceil(fontSize * 0.25 * scale);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(maxW + padX * 2);
  canvas.height = Math.ceil(lines.length * lineHeightPx + padY * 2);

  const ctx = canvas.getContext('2d');
  ctx.font = fontCss;
  ctx.fillStyle = textColor || '#111827';
  ctx.textBaseline = 'alphabetic';

  lines.forEach((l, idx) => {
    const baseline = padY + fontSize * 0.88 * scale + idx * lineHeightPx;
    ctx.fillText(l, padX, baseline);
  });

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return {
    bytes,
    widthPt: canvas.width / scale,
    heightPt: canvas.height / scale,
    padXPt: padX / scale,
    padYPt: padY / scale,
  };
}

// Computes the combined bounding box center of search match segments
const segmentsCenter = (segments = []) => {
  if (!segments.length) return { cx: Infinity, cy: Infinity };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const seg of segments) {
    const r = seg.rect;
    if (!r) continue;
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
};

async function findClosestMatchQuads(doc, pageRef, queryText, targetRect) {
  const clean = (queryText || '').trim();
  if (!clean) return null;

  const { matches } = await doc.search.query({ text: clean });
  const targetCx = targetRect.x + targetRect.width / 2;
  const targetCy = targetRect.y + targetRect.height / 2;

  let best = null;
  let bestDist = Infinity;

  for (const match of matches || []) {
    if (match.page !== pageRef || !match.segments?.length) continue;
    const { cx, cy } = segmentsCenter(match.segments);
    const dist = Math.hypot(cx - targetCx, cy - targetCy);
    if (dist < bestDist) {
      bestDist = dist;
      best = match;
    }
  }

  if (best && bestDist < Math.max(40, targetRect.width * 0.6)) {
    return best.segments.map((s) => s.quad);
  }
  return null;
}

export async function exportEditedPdf({
  originalBytes,
  textEdits = [],
  addedTexts = [],
  searchRedactions = [],
}) {
  const engine = getPdfEngine();
  const workingDoc = await engine.open({
    kind: 'bytes',
    bytes: originalBytes.slice(),
  });

  let permanentlyRemovedCount = 0;
  const unmatchedOverlayEdits = [];
  let workingBytes = originalBytes;

  try {
    const { pages } = await workingDoc.pages.list();
    const marksToApply = [];

    // 1. Create permanent redaction marks for every inline text edit
    for (const edit of textEdits) {
      const pageMeta = pages[edit.pageIndex];
      if (!pageMeta) continue;

      const quads = await findClosestMatchQuads(
        workingDoc,
        pageMeta.ref,
        edit.originalText,
        edit.rect
      );

      if (quads) {
        const { annotation } = await workingDoc.page(pageMeta.ref).annotations.create({
          subtype: 'redact',
          quadPoints: quads,
          interiorColor: edit.bgColor || '#ffffff',
        });
        marksToApply.push(annotation.ref);
        permanentlyRemovedCount += 1;
      } else {
        // Record edits where PDFium search could not isolate the exact kerning/encoding run
        unmatchedOverlayEdits.push(edit);
      }
    }

    // 2. Create permanent redaction marks for Find & Redact queries
    for (const red of searchRedactions) {
      const variants =
        red.matchedQueries && red.matchedQueries.length > 0
          ? red.matchedQueries
          : [red.query];

      const uniqueVariants = [...new Set(variants.map((v) => (v || '').trim()).filter(Boolean))];
      for (const variant of uniqueVariants) {
        const { matches } = await workingDoc.search.query({ text: variant });
        for (const match of matches || []) {
          const quads = (match.segments || []).map((s) => s?.quad).filter(Boolean);
          if (!quads.length) continue;
          const { annotation } = await workingDoc.page(match.page).annotations.create({
            subtype: 'redact',
            quadPoints: quads,
            interiorColor: red.color || '#000000',
          });
          marksToApply.push(annotation.ref);
          permanentlyRemovedCount += 1;
        }
      }
    }

    // 3. Apply all marks permanently & rewrite file to purge prior revisions
    if (marksToApply.length > 0) {
      await workingDoc.redaction.apply({ annotations: marksToApply });
      workingBytes = await workingDoc.download({ mode: 'rewrite' });
    }
  } finally {
    await workingDoc.close();
  }

  // 4. Draw replacement text & newly added text boxes into the clean rewritten PDF
  const hasTextToDraw =
    textEdits.some((e) => e.newText && e.newText.length > 0) || addedTexts.length > 0 || unmatchedOverlayEdits.length > 0;

  if (!hasTextToDraw) {
    return {
      bytes: workingBytes,
      permanentlyRemovedCount,
      overlayFallbackCount: unmatchedOverlayEdits.length,
    };
  }

  const pdfDoc = await PDFDocument.load(workingBytes);
  const pdfPages = pdfDoc.getPages();
  const fontCache = new Map();

  const getFont = async (family, isBold, isItalic) => {
    const key = getStandardFontKey(family, isBold, isItalic);
    if (!fontCache.has(key)) {
      fontCache.set(key, await pdfDoc.embedFont(key));
    }
    return fontCache.get(key);
  };

  const drawEntry = async (entry, needsCoverPatch) => {
    const page = pdfPages[entry.pageIndex];
    if (!page) return;
    const { height: pageHeight } = page.getSize();

    // Paint background-matched patch only when explicitly set (new text) or when search missed a run
    if (needsCoverPatch && entry.bgColor && entry.bgColor !== 'transparent') {
      page.drawRectangle({
        x: entry.rect.x - 1,
        y: pageHeight - (entry.rect.y + entry.rect.height) - 1,
        width: entry.rect.width + 2,
        height: entry.rect.height + 2,
        color: hexToRgb(entry.bgColor),
        borderWidth: 0,
      });
    }

    if (!entry.newText) return;

    const fontSize = entry.fontSize || 12;
    const baselineY =
      typeof entry.baselineY === 'number'
        ? entry.baselineY
        : entry.rect.y + fontSize * 0.88;

    if (isWinAnsiSafe(entry.newText)) {
      const font = await getFont(entry.fontFamily, entry.isBold, entry.isItalic);
      const lines = String(entry.newText).split(/\r?\n/);
      const lineStep = fontSize * 1.2;

      lines.forEach((line, idx) => {
        page.drawText(line, {
          x: entry.rect.x,
          y: pageHeight - (baselineY + idx * lineStep),
          size: fontSize,
          font,
          color: hexToRgb(entry.textColor || '#111827'),
        });
      });
    } else {
      const imgData = await renderUnicodeLineToPng(
        entry.newText,
        fontSize,
        entry.fontFamily,
        entry.isBold,
        entry.isItalic,
        entry.textColor || '#111827'
      );
      const embeddedPng = await pdfDoc.embedPng(imgData.bytes);
      const topY = baselineY - fontSize * 0.88;
      page.drawImage(embeddedPng, {
        x: entry.rect.x - imgData.padXPt,
        y: pageHeight - (topY - imgData.padYPt + imgData.heightPt),
        width: imgData.widthPt,
        height: imgData.heightPt,
      });
    }
  };

  const unmatchedIds = new Set(unmatchedOverlayEdits.map((e) => e.id));

  for (const edit of textEdits) {
    await drawEntry(edit, unmatchedIds.has(edit.id));
  }

  for (const added of addedTexts) {
    await drawEntry(added, Boolean(added.bgColor && added.bgColor !== 'transparent'));
  }

  const finalBytes = await pdfDoc.save();
  return {
    bytes: finalBytes,
    permanentlyRemovedCount,
    overlayFallbackCount: unmatchedOverlayEdits.length,
  };
}