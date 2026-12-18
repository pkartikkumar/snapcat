import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

const normalizeFontFamily = (genericFamily = '', rawName = '') => {
  const combined = `${genericFamily} ${rawName}`.toLowerCase();
  if (combined.includes('mono') || combined.includes('courier')) return 'mono';
  if (
    combined.includes('serif') &&
    !combined.includes('sans-serif') &&
    !combined.includes('sans')
  ) {
    return 'serif';
  }
  if (combined.includes('times') || combined.includes('georgia') || combined.includes('garamond')) {
    return 'serif';
  }
  return 'sans';
};

const detectFontStyle = (rawName = '') => {
  const lower = rawName.toLowerCase();
  return {
    isBold: /bold|black|heavy|semibold|demi|\bbd\b/.test(lower),
    isItalic: /italic|oblique|\bit\b/.test(lower),
  };
};

function groupItemsIntoLines(items, styles, viewport) {
  const rawTokens = [];

  for (const item of items) {
    if (!item || typeof item.str !== 'string' || !item.str.trim()) continue;

    const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
    const fontSize = Math.max(
      4,
      Math.hypot(tx[2], tx[3]) ||
        Math.hypot(item.transform[0], item.transform[1]) ||
        item.height ||
        11
    );
    const x = tx[4];
    const baselineY = tx[5];
    const width = Math.max(item.width || 0, fontSize * 0.35);
    const styleMeta = styles?.[item.fontName] || {};
    const fontFamily = normalizeFontFamily(styleMeta.fontFamily, item.fontName);
    const { isBold, isItalic } = detectFontStyle(item.fontName);

    rawTokens.push({
      str: item.str,
      x,
      endX: x + width,
      baselineY,
      fontSize,
      fontFamily,
      isBold,
      isItalic,
      hasEOL: Boolean(item.hasEOL),
    });
  }

  rawTokens.sort((a, b) => {
    const yDiff = a.baselineY - b.baselineY;
    if (Math.abs(yDiff) > Math.min(a.fontSize, b.fontSize) * 0.45) {
      return yDiff;
    }
    return a.x - b.x;
  });

  const lines = [];
  for (const token of rawTokens) {
    const prev = lines[lines.length - 1];
    const canJoin =
      prev &&
      !prev.lastHasEOL &&
      Math.abs(token.baselineY - prev.baselineY) <= Math.max(prev.fontSize, token.fontSize) * 0.35 &&
      Math.abs(token.fontSize - prev.fontSize) <= 2.2 &&
      token.x - prev.endX >= -token.fontSize * 0.4 &&
      token.x - prev.endX <= token.fontSize * 2.1;

    if (canJoin) {
      const gap = token.x - prev.endX;
      const needsSpace =
        gap > token.fontSize * 0.16 &&
        !prev.text.endsWith(' ') &&
        !token.str.startsWith(' ');
      prev.text += (needsSpace ? ' ' : '') + token.str;
      prev.endX = Math.max(prev.endX, token.endX);
      prev.lastHasEOL = token.hasEOL;
    } else {
      lines.push({
        text: token.str,
        x: token.x,
        endX: token.endX,
        baselineY: token.baselineY,
        fontSize: token.fontSize,
        fontFamily: token.fontFamily,
        isBold: token.isBold,
        isItalic: token.isItalic,
        lastHasEOL: token.hasEOL,
      });
    }
  }

  return lines.map((line, idx) => {
    const text = line.text.trim();
    const padX = Math.min(2, line.fontSize * 0.12);
    const width = Math.max(8, line.endX - line.x + padX * 2);
    const y = Math.max(0, line.baselineY - line.fontSize * 0.88);
    const height = Math.max(line.fontSize * 1.18, 10);

    return {
      id: `line-${idx}-${Math.round(line.x)}-${Math.round(line.baselineY)}`,
      text,
      rect: {
        x: Math.max(0, line.x - padX),
        y,
        width,
        height,
      },
      baselineY: line.baselineY,
      fontSize: Number(line.fontSize.toFixed(1)),
      fontFamily: line.fontFamily,
      isBold: line.isBold,
      isItalic: line.isItalic,
    };
  });
}

export async function extractPdfTextLines(pdfBytes) {
  const dataCopy = pdfBytes instanceof Uint8Array ? pdfBytes.slice() : new Uint8Array(pdfBytes);
  const loadingTask = pdfjsLib.getDocument({ data: dataCopy });
  const pdfDoc = await loadingTask.promise;

  try {
    const pagesLines = [];
    for (let p = 1; p <= pdfDoc.numPages; p += 1) {
      const page = await pdfDoc.getPage(p);
      const viewport = page.getViewport({ scale: 1, rotation: 0 });
      const content = await page.getTextContent();
      const lines = groupItemsIntoLines(content.items || [], content.styles || {}, viewport);
      pagesLines.push(lines);
    }
    return pagesLines;
  } finally {
    try {
      if (typeof pdfDoc?.cleanup === 'function') {
        await pdfDoc.cleanup();
      }
      if (typeof loadingTask?.destroy === 'function') {
        await loadingTask.destroy();
      } else if (typeof pdfDoc?.destroy === 'function') {
        await pdfDoc.destroy();
      }
    } catch {
      // Never let cleanup errors swallow the extracted lines or real try-block error
    }
  }
}

const toHex = (r, g, b) =>
  `#${[r, g, b]
    .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
    .join('')}`;

export function sampleColorsFromPageImage(imgElement, pixelRect) {
  const fallback = { bgColor: '#ffffff', textColor: '#111827' };
  if (!imgElement || !imgElement.naturalWidth || !imgElement.naturalHeight) return fallback;

  try {
    const natW = imgElement.naturalWidth;
    const natH = imgElement.naturalHeight;
    const pad = 4;

    const sx = Math.max(0, Math.floor(pixelRect.x - pad));
    const sy = Math.max(0, Math.floor(pixelRect.y - pad));
    const sw = Math.max(4, Math.min(natW - sx, Math.ceil(pixelRect.width + pad * 2)));
    const sh = Math.max(4, Math.min(natH - sy, Math.ceil(pixelRect.height + pad * 2)));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(imgElement, sx, sy, sw, sh, 0, 0, sw, sh);

    const { data } = ctx.getImageData(0, 0, sw, sh);
    const borderR = [];
    const borderG = [];
    const borderB = [];

    for (let x = 0; x < sw; x += 1) {
      for (const y of [0, 1, sh - 2, sh - 1]) {
        if (y < 0 || y >= sh) continue;
        const i = (y * sw + x) * 4;
        borderR.push(data[i]);
        borderG.push(data[i + 1]);
        borderB.push(data[i + 2]);
      }
    }

    const median = (arr) => {
      if (!arr.length) return 255;
      const sorted = [...arr].sort((a, b) => a - b);
      return sorted[Math.floor(sorted.length / 2)];
    };

    const bgR = median(borderR);
    const bgG = median(borderG);
    const bgB = median(borderB);

    const candidates = [];
    for (let y = 2; y < sh - 2; y += 1) {
      for (let x = 2; x < sw - 2; x += 1) {
        const i = (y * sw + x) * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
        if (dist > 45) {
          candidates.push({ r, g, b, dist });
        }
      }
    }

    let textR = 17;
    let textG = 24;
    let textB = 39;
    if (candidates.length > 0) {
      candidates.sort((a, b) => b.dist - a.dist);
      const topSlice = candidates.slice(0, Math.max(1, Math.floor(candidates.length * 0.25)));
      textR = topSlice.reduce((s, c) => s + c.r, 0) / topSlice.length;
      textG = topSlice.reduce((s, c) => s + c.g, 0) / topSlice.length;
      textB = topSlice.reduce((s, c) => s + c.b, 0) / topSlice.length;
    }

    return {
      bgColor: toHex(bgR, bgG, bgB),
      textColor: toHex(textR, textG, textB),
    };
  } catch {
    return fallback;
  }
}