import React, { useState, useRef, useEffect, useCallback } from 'react';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

const TEMPLATES = [
  {
    id: 'zine-8page',
    label: '8-Page Mini-Zine (1 A4 Landscape Sheet • 1 Center Cut • No Glue)',
    slots: 8,
    slotLabels: [
      'Page 1 (Front Cover)',
      'Page 2',
      'Page 3',
      'Page 4',
      'Page 5',
      'Page 6',
      'Page 7',
      'Page 8 (Back Cover)',
    ],
  },
  {
    id: 'cube-6side',
    label: '3D 6-Sided Photo Cube (1 A4 Portrait Sheet • Cut & Glue Tabs)',
    slots: 6,
    slotLabels: [
      'Front Face',
      'Top Face',
      'Bottom Face',
      'Back Face',
      'Left Side',
      'Right Side',
    ],
  },
];

// Draw center-cropped cover image inside a target box with optional rotation (degrees)
function drawCroppedSlot(ctx, img, x, y, w, h, rotationDeg = 0, caption = '', bgHex = '#ffffff') {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  if (rotationDeg !== 0) {
    ctx.rotate((rotationDeg * Math.PI) / 180);
  }

  const targetW = rotationDeg % 180 === 0 ? w : h;
  const targetH = rotationDeg % 180 === 0 ? h : w;

  ctx.fillStyle = bgHex;
  ctx.fillRect(-targetW / 2, -targetH / 2, targetW, targetH);

  if (img) {
    const captionH = caption?.trim() ? Math.round(targetH * 0.14) : 0;
    const imgBoxH = targetH - captionH;

    // Cover fit (center-crop)
    const scale = Math.max(targetW / img.width, imgBoxH / img.height);
    const sw = targetW / scale;
    const sh = imgBoxH / scale;
    const sx = (img.width - sw) / 2;
    const sy = (img.height - sh) / 2;

    ctx.drawImage(img, sx, sy, sw, sh, -targetW / 2, -targetH / 2, targetW, imgBoxH);

    if (captionH > 0) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-targetW / 2, targetH / 2 - captionH, targetW, captionH);
      ctx.fillStyle = '#0f172a';
      ctx.font = `bold ${Math.max(12, Math.round(captionH * 0.52))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(caption.trim(), 0, targetH / 2 - captionH / 2, targetW - 16);
    }
  } else {
    // Placeholder slot guide
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-targetW / 2, -targetH / 2, targetW, targetH);
  }

  ctx.restore();
}

// Render complete high-DPI A4 print sheet onto an offscreen Canvas
function renderPrintableSheetCanvas({
  templateId,
  slots,
  bleedPadMm,
  showGuides,
  zineTitle,
  dpiScale = 6, // 6 px/mm -> 1782x1260 px (clean ~150-300 DPI print output)
}) {
  const isZine = templateId === 'zine-8page';
  const pageMmW = isZine ? 297 : 210;
  const pageMmH = isZine ? 210 : 297;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(pageMmW * dpiScale);
  canvas.height = Math.round(pageMmH * dpiScale);
  const ctx = canvas.getContext('2d');

  // Pure white paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const marginMm = 8;
  const padPx = bleedPadMm * dpiScale;

  if (isZine) {
    // 4 columns x 2 rows across printable area
    const gridX = marginMm * dpiScale;
    const gridY = marginMm * dpiScale;
    const gridW = (pageMmW - marginMm * 2) * dpiScale;
    const gridH = (pageMmH - marginMm * 2) * dpiScale;
    const cellW = gridW / 4;
    const cellH = gridH / 2;

    // Classic 8-page single-sheet zine imposition map:
    // Top row (upside-down 180 deg): [Page 5 (idx 4), Page 4 (idx 3), Page 3 (idx 2), Page 2 (idx 1)]
    // Bottom row (upright 0 deg):    [Page 6 (idx 5), Page 7 (idx 6), Page 8 (idx 7), Page 1 (idx 0)]
    const layoutMap = [
      { col: 0, row: 0, slotIdx: 4, rot: 180, label: 'P.5' },
      { col: 1, row: 0, slotIdx: 3, rot: 180, label: 'P.4' },
      { col: 2, row: 0, slotIdx: 2, rot: 180, label: 'P.3' },
      { col: 3, row: 0, slotIdx: 1, rot: 180, label: 'P.2' },
      { col: 0, row: 1, slotIdx: 5, rot: 0, label: 'P.6' },
      { col: 1, row: 1, slotIdx: 6, rot: 0, label: 'P.7' },
      { col: 2, row: 1, slotIdx: 7, rot: 0, label: 'P.8 (BACK)' },
      { col: 3, row: 1, slotIdx: 0, rot: 0, label: 'P.1 (COVER)' },
    ];

    layoutMap.forEach((cell) => {
      const cx = gridX + cell.col * cellW;
      const cy = gridY + cell.row * cellH;
      const slot = slots[cell.slotIdx] || {};
      const cap =
        cell.slotIdx === 0 && zineTitle?.trim()
          ? zineTitle.trim()
          : slot.caption || '';

      drawCroppedSlot(
        ctx,
        slot.img || null,
        cx + padPx,
        cy + padPx,
        cellW - padPx * 2,
        cellH - padPx * 2,
        cell.rot,
        cap
      );

      if (!slot.img && showGuides) {
        ctx.save();
        ctx.translate(cx + cellW / 2, cy + cellH / 2);
        ctx.rotate((cell.rot * Math.PI) / 180);
        ctx.fillStyle = '#94a3b8';
        ctx.font = `bold ${Math.round(13 * (dpiScale / 6))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cell.label, 0, 0);
        ctx.restore();
      }
    });

    if (showGuides) {
      ctx.save();
      // Outer trim border
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(gridX, gridY, gridW, gridH);

      // Vertical fold creases
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = '#64748b';
      for (let c = 1; c < 4; c++) {
        const vx = gridX + c * cellW;
        ctx.beginPath();
        ctx.moveTo(vx, gridY);
        ctx.lineTo(vx, gridY + gridH);
        ctx.stroke();
      }

      // Horizontal fold crease (left & right outer segments)
      const midY = gridY + cellH;
      ctx.beginPath();
      ctx.moveTo(gridX, midY);
      ctx.lineTo(gridX + cellW, midY);
      ctx.moveTo(gridX + cellW * 3, midY);
      ctx.lineTo(gridX + gridW, midY);
      ctx.stroke();

      // Center scissors cut line (across middle 2 panels)
      ctx.setLineDash([]);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(gridX + cellW, midY);
      ctx.lineTo(gridX + cellW * 3, midY);
      ctx.stroke();

      // Small cut label
      ctx.fillStyle = '#ef4444';
      ctx.font = `bold ${Math.round(9 * (dpiScale / 6))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('✂ CUT ALONG RED LINE ONLY (AFTER FOLDING IN HALF)', gridX + gridW / 2, midY - 6);
      ctx.restore();
    }
  } else {
    // 3D 6-Sided Cube Cross-Net on A4 Portrait (210 x 297 mm)
    // 3 columns across (3 * 58mm = 174mm), 4 rows down (4 * 58mm = 232mm)
    const faceMm = 58;
    const facePx = faceMm * dpiScale;
    const tabMm = 9;
    const tabPx = tabMm * dpiScale;

    const startX = ((pageMmW - faceMm * 3) / 2) * dpiScale;
    const startY = ((pageMmH - faceMm * 4) / 2) * dpiScale;

    // Cross net positions (col 0..2, row 0..3):
    // (1,0)=Top (slot 1), (0,1)=Left (slot 4), (1,1)=Front (slot 0), (2,1)=Right (slot 5),
    // (1,2)=Bottom (slot 2), (1,3)=Back (slot 3, rotated 180 so upright when folded)
    const cubeFaces = [
      { col: 1, row: 0, slotIdx: 1, rot: 0, label: 'TOP' },
      { col: 0, row: 1, slotIdx: 4, rot: 0, label: 'LEFT' },
      { col: 1, row: 1, slotIdx: 0, rot: 0, label: 'FRONT' },
      { col: 2, row: 1, slotIdx: 5, rot: 0, label: 'RIGHT' },
      { col: 1, row: 2, slotIdx: 2, rot: 0, label: 'BOTTOM' },
      { col: 1, row: 3, slotIdx: 3, rot: 180, label: 'BACK' },
    ];

    // Helper to draw trapezoidal glue flap along an edge
    const drawGlueTab = (x1, y1, x2, y2, nx, ny) => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const inset = 0.14;
      const p1x = x1 + dx * inset + nx * tabPx;
      const p1y = y1 + dy * inset + ny * tabPx;
      const p2x = x2 - dx * inset + nx * tabPx;
      const p2y = y2 - dy * inset + ny * tabPx;

      ctx.save();
      ctx.fillStyle = '#f1f5f9';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(p1x, p1y);
      ctx.lineTo(p2x, p2y);
      ctx.lineTo(x2, y2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = `${Math.round(7.5 * (dpiScale / 6))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('GLUE', (p1x + p2x) / 2, (p1y + p2y + y1 + y2) / 4);
      ctx.restore();
    };

    // Draw the 7 structural glue flaps for a closed 6-sided cube
    const fTopX = startX + facePx;
    const fTopY = startY;
    drawGlueTab(fTopX, fTopY, fTopX, fTopY + facePx, -1, 0); // Top-left tab
    drawGlueTab(fTopX + facePx, fTopY, fTopX + facePx, fTopY + facePx, 1, 0); // Top-right tab

    const fLeftX = startX;
    const fLeftY = startY + facePx;
    drawGlueTab(fLeftX, fLeftY + facePx, fLeftX + facePx, fLeftY + facePx, 0, 1); // Left-bottom tab

    const fRightX = startX + facePx * 2;
    const fRightY = startY + facePx;
    drawGlueTab(fRightX, fRightY + facePx, fRightX + facePx, fRightY + facePx, 0, 1); // Right-bottom tab

    const fBackX = startX + facePx;
    const fBackY = startY + facePx * 3;
    drawGlueTab(fBackX, fBackY, fBackX, fBackY + facePx, -1, 0); // Back-left tab
    drawGlueTab(fBackX + facePx, fBackY, fBackX + facePx, fBackY + facePx, 1, 0); // Back-right tab
    drawGlueTab(fBackX + facePx, fBackY + facePx, fBackX, fBackY + facePx, 0, 1); // Back-bottom closing tab

    // Draw 6 square photo faces
    cubeFaces.forEach((face) => {
      const fx = startX + face.col * facePx;
      const fy = startY + face.row * facePx;
      const slot = slots[face.slotIdx] || {};

      drawCroppedSlot(
        ctx,
        slot.img || null,
        fx + padPx,
        fy + padPx,
        facePx - padPx * 2,
        facePx - padPx * 2,
        face.rot,
        slot.caption || ''
      );

      if (!slot.img && showGuides) {
        ctx.save();
        ctx.translate(fx + facePx / 2, fy + facePx / 2);
        ctx.rotate((face.rot * Math.PI) / 180);
        ctx.fillStyle = '#94a3b8';
        ctx.font = `bold ${Math.round(12 * (dpiScale / 6))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(face.label, 0, 0);
        ctx.restore();
      }

      // Draw dashed crease lines around each face
      if (showGuides) {
        ctx.save();
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(fx, fy, facePx, facePx);
        ctx.restore();
      }
    });
  }

  return canvas;
}

export default function PhotoOrigamiTool() {
  const [templateId, setTemplateId] = useState('zine-8page');
  const [slots, setSlots] = useState([]); // [{ id, img, name, thumbUrl, caption }]
  const [bleedPadMm, setBleedPadMm] = useState(1.5);
  const [showGuides, setShowGuides] = useState(true);
  const [zineTitle, setZineTitle] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);

  const previewCanvasRef = useRef(null);

  const activeTemplate =
    TEMPLATES.find((t) => t.id === templateId) || TEMPLATES[0];

  const handleBatchUpload = async (e) => {
    const files = Array.from(e.target.files || [])
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, activeTemplate.slots);

    if (files.length === 0) return;

    const loaded = await Promise.all(
      files.map(
        (file, idx) =>
          new Promise((resolve) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () =>
              resolve({
                id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
                img,
                name: file.name.replace(/\.[^/.]+$/, ''),
                thumbUrl: url,
                caption: '',
              });
            img.src = url;
          })
      )
    );

    setSlots((prev) => [...prev, ...loaded].slice(0, activeTemplate.slots));
  };

  const handleReplaceSingleSlot = (slotIndex, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setSlots((prev) => {
        const next = [...prev];
        next[slotIndex] = {
          id: `${Date.now()}-${slotIndex}`,
          img,
          name: file.name.replace(/\.[^/.]+$/, ''),
          thumbUrl: url,
          caption: next[slotIndex]?.caption || '',
        };
        return next;
      });
    };
    img.src = url;
  };

  const handleMoveSlot = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= slots.length) return;
    setSlots((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const handleCaptionChange = (index, val) => {
    setSlots((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, caption: val } : item))
    );
  };

  // Update live A4 sheet preview whenever slots or layout settings change
  const updatePreview = useCallback(() => {
    const preview = previewCanvasRef.current;
    if (!preview) return;

    const sheetCanvas = renderPrintableSheetCanvas({
      templateId,
      slots,
      bleedPadMm,
      showGuides,
      zineTitle,
      dpiScale: 4, // Fast responsive preview
    });

    preview.width = sheetCanvas.width;
    preview.height = sheetCanvas.height;
    preview.getContext('2d').drawImage(sheetCanvas, 0, 0);
  }, [templateId, slots, bleedPadMm, showGuides, zineTitle]);

  useEffect(() => {
    updatePreview();
  }, [updatePreview]);

  // Export high-resolution 300-DPI-equivalent A4 PDF via pdf-lib
  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const isZine = templateId === 'zine-8page';
      // 11.81 px/mm = exact 300 DPI across A4
      const hiResCanvas = renderPrintableSheetCanvas({
        templateId,
        slots,
        bleedPadMm,
        showGuides,
        zineTitle,
        dpiScale: 10,
      });

      const jpegDataUrl = hiResCanvas.toDataURL('image/jpeg', 0.94);
      const jpegBytes = await fetch(jpegDataUrl).then((r) => r.arrayBuffer());

      const pdfDoc = await PDFDocument.create();
      // A4 in PDF points (1 mm = 2.83465 pt): 210x297 mm = 595.28 x 841.89 pt
      const pageSize = isZine ? [841.89, 595.28] : [595.28, 841.89];
      const page = pdfDoc.addPage(pageSize);

      const embeddedImg = await pdfDoc.embedJpg(jpegBytes);
      page.drawImage(embeddedImg, {
        x: 0,
        y: 0,
        width: pageSize[0],
        height: pageSize[1],
      });

      // Subtle footer print instruction outside cut bounds
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      page.drawText(
        isZine
          ? 'Print at 100% Actual Size (No Fit-to-Page) • Fold lengthwise, cut red center slit, fold into 8-page mini-zine • Made with SnapCat.in'
          : 'Print at 100% Actual Size • Cut along outer solid lines, crease dashed lines, glue tabs inside • Made with SnapCat.in',
        {
          x: 24,
          y: 10,
          size: 7.5,
          font,
          color: rgb(0.45, 0.45, 0.45),
        }
      );

      const pdfBytes = await pdfDoc.save();
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = isZine
        ? 'snapcat-8-page-mini-zine-a4.pdf'
        : 'snapcat-3d-photo-cube-a4.pdf';
      link.click();
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {/* Top Template Switcher & Export Bar */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4 pb-3 border-bottom">
        <div className="d-flex flex-wrap align-items-center gap-2">
          <select
            className="form-select form-select-sm fw-semibold"
            style={{ maxWidth: '420px' }}
            value={templateId}
            onChange={(e) => {
              const nextId = e.target.value;
              setTemplateId(nextId);
              const nextTpl = TEMPLATES.find((t) => t.id === nextId);
              if (nextTpl) {
                setSlots((prev) => prev.slice(0, nextTpl.slots));
              }
            }}
          >
            {TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>

          <label className="btn btn-sm btn-outline-primary rounded-pill px-3 mb-0" style={{ cursor: 'pointer' }}>
            <i className="bi bi-images me-1"></i>
            Add Photos ({slots.length}/{activeTemplate.slots})
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="d-none"
              onChange={handleBatchUpload}
            />
          </label>
        </div>

        <div className="d-flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-sm btn-snapcat rounded-pill px-4 fw-semibold"
            onClick={handleExportPdf}
            disabled={slots.length === 0 || exportingPdf}
          >
            <i className="bi bi-file-earmark-pdf-fill me-1"></i>
            {exportingPdf ? 'Generating A4 PDF...' : 'Download Print-Ready A4 PDF'}
          </button>

          {slots.length > 0 && (
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3"
              onClick={() => setSlots([])}
            >
              Clear All
            </button>
          )}
        </div>
      </div>

      <div className="row g-4 align-items-start">
        {/* Left Column: Live A4 Print Imposition Preview + Folding Instructions */}
        <div className="col-12 col-lg-7">
          <div className="p-3 rounded-4 bg-body-tertiary border text-center mb-3">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <span className="small fw-semibold text-secondary">
                Live A4 Print Sheet Preview ({templateId === 'zine-8page' ? '297×210 mm Landscape' : '210×297 mm Portrait'})
              </span>
              <span className="badge bg-warning text-dark">Auto-Rotated for Folding</span>
            </div>

            <canvas
              ref={previewCanvasRef}
              className="rounded-2 shadow border d-inline-block bg-white"
              style={{ maxWidth: '100%', maxHeight: '430px', width: 'auto', height: 'auto' }}
            />
          </div>

          {/* Step-by-Step Folding Guide */}
          <div className="p-3 rounded-4 bg-body-tertiary border small text-secondary">
            <strong className="text-body d-block mb-1">
              <i className="bi bi-scissors text-warning me-1"></i>
              {templateId === 'zine-8page'
                ? 'How to Fold Your 8-Page Mini-Zine (Zero Staples or Glue)'
                : 'How to Assemble Your 3D 6-Sided Photo Cube'}
            </strong>
            {templateId === 'zine-8page' ? (
              <ol className="mb-0 ps-3">
                <li>Print the A4 PDF at <strong>100% Actual Size</strong> (disable &ldquo;Fit to Page&rdquo;).</li>
                <li>Fold the sheet in half lengthwise (hot-dog fold), then unfold; fold into quarters crosswise and unfold.</li>
                <li>Fold in half widthwise and cut <strong>only along the red center line</strong> from the folded spine to the midpoint.</li>
                <li>Open flat, fold lengthwise so the slit pops open into a diamond, push ends together into a cross, and wrap Cover (P.1) to the front.</li>
              </ol>
            ) : (
              <ol className="mb-0 ps-3">
                <li>Print the A4 PDF on <strong>160–220 GSM cardstock</strong> at <strong>100% Actual Size</strong>.</li>
                <li>Cut along the solid outer perimeter including the 7 angled <strong>GLUE</strong> flaps.</li>
                <li>Score and fold along all dashed square edges inward at 90° angles, then glue the flaps inside each adjoining wall.</li>
              </ol>
            )}
          </div>
        </div>

        {/* Right Column: Page/Face Slot Manager & Print Options */}
        <div className="col-12 col-lg-5">
          <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
            {templateId === 'zine-8page' && (
              <div className="mb-3">
                <label className="form-label small fw-bold text-body mb-1">
                  Zine Front Cover Title (Optional)
                </label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder="e.g. PUNE TRIP 2026 • ISSUE #1"
                  maxLength={36}
                  value={zineTitle}
                  onChange={(e) => setZineTitle(e.target.value)}
                />
              </div>
            )}

            <div className="mb-3">
              <label className="form-label small text-secondary mb-1">
                White Margin / Trim Padding: <strong className="text-body">{bleedPadMm} mm</strong>
              </label>
              <input
                type="range"
                className="form-range"
                min="0"
                max="5"
                step="0.5"
                value={bleedPadMm}
                onChange={(e) => setBleedPadMm(Number(e.target.value))}
              />
            </div>

            <div className="form-check form-switch mb-0">
              <input
                className="form-check-input"
                type="checkbox"
                id="origamiGuidesSwitch"
                checked={showGuides}
                onChange={(e) => setShowGuides(e.target.checked)}
              />
              <label className="form-check-label small fw-semibold text-body" htmlFor="origamiGuidesSwitch">
                Print Fold Creases &amp; Cut Lines
              </label>
            </div>
          </div>

          {/* Individual Page / Cube Face Slots */}
          <div className="small fw-bold text-body mb-2">
            {templateId === 'zine-8page' ? 'Zine Pages (1–8)' : 'Cube Faces (6 Sides)'}
          </div>

          <div className="d-flex flex-column gap-2" style={{ maxHeight: '420px', overflowY: 'auto' }}>
            {activeTemplate.slotLabels.map((slotLabel, idx) => {
              const item = slots[idx];
              return (
                <div
                  key={slotLabel}
                  className="p-2 rounded-3 bg-body-tertiary border d-flex align-items-center justify-content-between gap-2"
                >
                  <div className="d-flex align-items-center gap-2 overflow-hidden flex-grow-1">
                    {item?.thumbUrl ? (
                      <img
                        src={item.thumbUrl}
                        alt={slotLabel}
                        className="rounded-2 object-fit-cover flex-shrink-0 border"
                        width="42"
                        height="42"
                      />
                    ) : (
                      <div
                        className="rounded-2 bg-secondary-subtle d-flex align-items-center justify-content-center flex-shrink-0 small fw-bold text-secondary"
                        style={{ width: '42px', height: '42px' }}
                      >
                        {idx + 1}
                      </div>
                    )}

                    <div className="overflow-hidden flex-grow-1">
                      <div className="small fw-semibold text-body text-truncate">{slotLabel}</div>
                      {item ? (
                        <input
                          type="text"
                          className="form-control form-control-sm py-0 px-2 mt-1"
                          placeholder="Optional caption..."
                          maxLength={28}
                          value={item.caption}
                          onChange={(e) => handleCaptionChange(idx, e.target.value)}
                        />
                      ) : (
                        <div className="text-secondary" style={{ fontSize: '11px' }}>
                          Empty slot
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="d-flex align-items-center gap-1 flex-shrink-0">
                    {item && (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary px-2 py-0"
                          title="Move up"
                          disabled={idx === 0}
                          onClick={() => handleMoveSlot(idx, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary px-2 py-0"
                          title="Move down"
                          disabled={idx >= slots.length - 1}
                          onClick={() => handleMoveSlot(idx, 1)}
                        >
                          ↓
                        </button>
                      </>
                    )}
                    <label
                      className="btn btn-sm btn-outline-primary rounded-pill px-2 py-0 mb-0"
                      style={{ cursor: 'pointer' }}
                    >
                      {item ? 'Swap' : 'Pick'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="d-none"
                        onChange={(e) => handleReplaceSingleSlot(idx, e)}
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}