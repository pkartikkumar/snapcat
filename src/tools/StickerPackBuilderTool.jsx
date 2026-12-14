import React, { useState, useCallback } from 'react';
import { removeBackground } from '@imgly/background-removal';
import JSZip from 'jszip';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

// Trim transparent padding around cutout subject so every sticker fills 512x512 evenly
function trimTransparentBounds(sourceCanvas) {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const ctx = sourceCanvas.getContext('2d');
  const { data } = ctx.getImageData(0, 0, w, h);

  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let found = false;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const alpha = data[(y * w + x) * 4 + 3];
      if (alpha > 20) {
        found = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!found) return sourceCanvas;

  const cropW = Math.max(1, maxX - minX + 1);
  const cropH = Math.max(1, maxY - minY + 1);
  const trimmed = document.createElement('canvas');
  trimmed.width = cropW;
  trimmed.height = cropH;
  trimmed.getContext('2d').drawImage(sourceCanvas, minX, minY, cropW, cropH, 0, 0, cropW, cropH);
  return trimmed;
}

// Build a smooth morphological die-cut sticker border around the alpha silhouette
function buildDieCutSilhouette(subjectCanvas, borderPx, borderColorHex) {
  const w = subjectCanvas.width;
  const h = subjectCanvas.height;
  const pad = borderPx + 6;
  const outW = w + pad * 2;
  const outH = h + pad * 2;

  // Draw subject centered on padded mask canvas
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = outW;
  maskCanvas.height = outH;
  const maskCtx = maskCanvas.getContext('2d');
  maskCtx.drawImage(subjectCanvas, pad, pad);

  if (borderPx <= 0) return maskCanvas;

  const srcData = maskCtx.getImageData(0, 0, outW, outH).data;
  const dilated = new Uint8ClampedArray(outW * outH);

  // Precompute circular kernel offsets for smooth rounded die-cut corners
  const r = Math.round(borderPx);
  const rSq = r * r;
  const offsets = [];
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy <= rSq) {
        offsets.push([dx, dy]);
      }
    }
  }

  // Dilate alpha mask
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const alpha = srcData[(y * outW + x) * 4 + 3];
      if (alpha > 40) {
        for (let i = 0; i < offsets.length; i++) {
          const nx = x + offsets[i][0];
          const ny = y + offsets[i][1];
          if (nx >= 0 && nx < outW && ny >= 0 && ny < outH) {
            const idx = ny * outW + nx;
            if (alpha > dilated[idx]) dilated[idx] = alpha;
          }
        }
      }
    }
  }

  // Parse border hex color
  const cleanHex = borderColorHex.replace('#', '');
  const br = parseInt(cleanHex.slice(0, 2), 16) || 255;
  const bg = parseInt(cleanHex.slice(2, 4), 16) || 255;
  const bb = parseInt(cleanHex.slice(4, 6), 16) || 255;

  const borderCanvas = document.createElement('canvas');
  borderCanvas.width = outW;
  borderCanvas.height = outH;
  const bCtx = borderCanvas.getContext('2d');
  const outImg = bCtx.createImageData(outW, outH);

  for (let i = 0; i < dilated.length; i++) {
    const a = dilated[i];
    if (a > 0) {
      const p = i * 4;
      outImg.data[p] = br;
      outImg.data[p + 1] = bg;
      outImg.data[p + 2] = bb;
      outImg.data[p + 3] = a;
    }
  }
  bCtx.putImageData(outImg, 0, 0);

  // Composite original crisp subject directly on top of the white die-cut border
  bCtx.drawImage(subjectCanvas, pad, pad);
  return borderCanvas;
}

// Render final 512x512 sticker with shadow & caption, enforcing WebP < 100 KB
async function renderFinalStickerWebP({
  cutoutCanvas,
  borderThickness,
  borderColor,
  enableShadow,
  caption,
  maxBytes = 98 * 1024,
}) {
  const TARGET_SIZE = 512;
  const SAFE_MARGIN = 18; // Meets WhatsApp 16px+ transparent margin guideline

  const dieCut = buildDieCutSilhouette(cutoutCanvas, borderThickness, borderColor);

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = TARGET_SIZE;
  finalCanvas.height = TARGET_SIZE;
  const ctx = finalCanvas.getContext('2d');

  const captionReserve = caption?.trim() ? 58 : 0;
  const availW = TARGET_SIZE - SAFE_MARGIN * 2;
  const availH = TARGET_SIZE - SAFE_MARGIN * 2 - captionReserve;

  const scale = Math.min(availW / dieCut.width, availH / dieCut.height);
  const drawW = Math.round(dieCut.width * scale);
  const drawH = Math.round(dieCut.height * scale);
  const drawX = Math.round((TARGET_SIZE - drawW) / 2);
  const drawY = Math.round(SAFE_MARGIN + (availH - drawH) / 2);

  ctx.save();
  if (enableShadow) {
    ctx.shadowColor = 'rgba(15, 23, 42, 0.42)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 6;
  }
  ctx.drawImage(dieCut, drawX, drawY, drawW, drawH);
  ctx.restore();

  // Optional bold sticker meme/reaction caption at bottom
  if (caption && caption.trim()) {
    const label = caption.trim().toUpperCase();
    ctx.save();
    ctx.font = '900 40px Impact, "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 8;
    ctx.strokeText(label, TARGET_SIZE / 2, TARGET_SIZE - 12, TARGET_SIZE - 28);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, TARGET_SIZE / 2, TARGET_SIZE - 12, TARGET_SIZE - 28);
    ctx.restore();
  }

  // Adaptive WebP compression loop so WhatsApp never rejects > 100 KB
  let quality = 0.92;
  let blob = await new Promise((res) => finalCanvas.toBlob(res, 'image/webp', quality));

  while (blob && blob.size > maxBytes && quality > 0.35) {
    quality = Math.max(0.35, quality - 0.1);
    blob = await new Promise((res) => finalCanvas.toBlob(res, 'image/webp', quality));
  }

  return {
    blob,
    url: URL.createObjectURL(blob),
    size: blob.size,
    canvas: finalCanvas,
  };
}

// Generate 96x96 tray icon (< 50 KB) required for WhatsApp sticker packs
async function generateTrayIconPng(firstStickerCanvas) {
  const tray = document.createElement('canvas');
  tray.width = 96;
  tray.height = 96;
  const ctx = tray.getContext('2d');
  ctx.drawImage(firstStickerCanvas, 4, 4, 88, 88);
  return new Promise((res) => tray.toBlob(res, 'image/png'));
}

export default function StickerPackBuilderTool() {
  const [packName, setPackName] = useState('My SnapCat Stickers');
  const [borderThickness, setBorderThickness] = useState(14);
  const [borderColor, setBorderColor] = useState('#ffffff');
  const [enableShadow, setEnableShadow] = useState(true);

  const [items, setItems] = useState([]);
  // Each item: { id, fileName, originalUrl, cutoutCanvas, stickerUrl, stickerBlob, stickerSize, caption, status, error }
  const [processingBatch, setProcessingBatch] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [batchStatus, setBatchStatus] = useState('');

  const handleFilesSelected = async (e) => {
    const selected = Array.from(e.target.files || [])
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, 12);

    if (selected.length === 0) return;

    const newEntries = selected.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      fileName: file.name,
      originalUrl: URL.createObjectURL(file),
      cutoutCanvas: null,
      stickerUrl: null,
      stickerBlob: null,
      stickerSize: 0,
      caption: '',
      status: 'queued', // 'queued' | 'processing' | 'done' | 'error'
      error: '',
    }));

    setItems((prev) => [...prev, ...newEntries].slice(0, 12));
    await processQueue(newEntries);
  };

  const processQueue = async (entriesToRun) => {
    setProcessingBatch(true);

    for (let i = 0; i < entriesToRun.length; i++) {
      const entry = entriesToRun[i];
      setBatchStatus(`Removing background & cutting sticker ${i + 1} of ${entriesToRun.length}...`);

      setItems((prev) =>
        prev.map((it) => (it.id === entry.id ? { ...it, status: 'processing', error: '' } : it))
      );

      try {
        const bgRemovedBlob = await removeBackground(entry.file);
        const imgUrl = URL.createObjectURL(bgRemovedBlob);

        const img = await new Promise((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = imgUrl;
        });

        // Normalize cutout onto max 440px working canvas before trimming & dilating
        const maxWork = 440;
        const scale = Math.min(1, maxWork / Math.max(img.width, img.height));
        const workCanvas = document.createElement('canvas');
        workCanvas.width = Math.max(1, Math.round(img.width * scale));
        workCanvas.height = Math.max(1, Math.round(img.height * scale));
        workCanvas
          .getContext('2d')
          .drawImage(img, 0, 0, workCanvas.width, workCanvas.height);

        const trimmed = trimTransparentBounds(workCanvas);
        const rendered = await renderFinalStickerWebP({
          cutoutCanvas: trimmed,
          borderThickness,
          borderColor,
          enableShadow,
          caption: entry.caption,
        });

        setItems((prev) =>
          prev.map((it) =>
            it.id === entry.id
              ? {
                  ...it,
                  cutoutCanvas: trimmed,
                  stickerUrl: rendered.url,
                  stickerBlob: rendered.blob,
                  stickerSize: rendered.size,
                  status: 'done',
                }
              : it
          )
        );
      } catch (err) {
        console.error(err);
        setItems((prev) =>
          prev.map((it) =>
            it.id === entry.id
              ? { ...it, status: 'error', error: err?.message || 'Background removal failed' }
              : it
          )
        );
      }
    }

    setProcessingBatch(false);
    setBatchStatus('');
  };

  // Re-render all completed cutouts instantaneously when border, shadow, or caption changes
  const restyleAllStickers = useCallback(
    async (nextBorder, nextColor, nextShadow, overrideItems = null) => {
      const targetList = overrideItems || items;
      const updated = await Promise.all(
        targetList.map(async (it) => {
          if (!it.cutoutCanvas || it.status !== 'done') return it;
          const rendered = await renderFinalStickerWebP({
            cutoutCanvas: it.cutoutCanvas,
            borderThickness: nextBorder,
            borderColor: nextColor,
            enableShadow: nextShadow,
            caption: it.caption,
          });
          return {
            ...it,
            stickerUrl: rendered.url,
            stickerBlob: rendered.blob,
            stickerSize: rendered.size,
          };
        })
      );
      setItems(updated);
    },
    [items]
  );

  const handleCaptionChange = async (id, newCaption) => {
    const updatedList = items.map((it) => (it.id === id ? { ...it, caption: newCaption } : it));
    setItems(updatedList);

    const target = updatedList.find((it) => it.id === id);
    if (target && target.cutoutCanvas && target.status === 'done') {
      const rendered = await renderFinalStickerWebP({
        cutoutCanvas: target.cutoutCanvas,
        borderThickness,
        borderColor,
        enableShadow,
        caption: newCaption,
      });
      setItems((prev) =>
        prev.map((it) =>
          it.id === id
            ? {
                ...it,
                stickerUrl: rendered.url,
                stickerBlob: rendered.blob,
                stickerSize: rendered.size,
              }
            : it
        )
      );
    }
  };

  const handleDownloadPackZip = async () => {
    const completed = items.filter((it) => it.status === 'done' && it.stickerBlob);
    if (completed.length === 0) return;

    setZipping(true);
    try {
      const zip = new JSZip();
      const folderSlug = (packName || 'snapcat-stickers')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

      completed.forEach((it, idx) => {
        const num = String(idx + 1).padStart(2, '0');
        zip.file(`${num}-sticker.webp`, it.stickerBlob);
      });

      // Generate 96x96 tray icon from the first sticker
      const firstImg = await new Promise((resolve) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.src = completed[0].stickerUrl;
      });
      const trayBlob = await generateTrayIconPng(firstImg);
      if (trayBlob) {
        zip.file('tray-icon-96x96.png', trayBlob);
      }

      zip.file(
        'HOW-TO-IMPORT.txt',
        [
          `Sticker Pack: ${packName}`,
          `Total Stickers: ${completed.length}`,
          `Specs: 512x512 px transparent WebP (< 100 KB each) + 96x96 tray icon`,
          '',
          'WhatsApp Import (Android / iOS):',
          '1. Extract this ZIP on your phone.',
          '2. Open "Sticker Maker" or "Personal Stickers for WhatsApp" (or WhatsApp Web Sticker Maker).',
          '3. Select the extracted folder or add the 512x512 .webp stickers directly.',
          '',
          'Telegram Import:',
          '1. Open @Stickers bot on Telegram and send /newpack.',
          '2. Upload each 512x512 .webp file as a document/file and assign an emoji.',
        ].join('\n')
      );

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(zipBlob);
      link.download = `${folderSlug || 'whatsapp-sticker-pack'}.zip`;
      link.click();
    } finally {
      setZipping(false);
    }
  };

  const completedCount = items.filter((it) => it.status === 'done').length;

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {items.length === 0 ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: 'var(--primary-orange)' }}
        >
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="d-none"
            onChange={handleFilesSelected}
          />
          <i className="bi bi-emoji-smile-fill fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">
            Drop 5–10 Photos to Build a Die-Cut Sticker Pack (512×512 WebP)
          </h2>
          <p className="text-secondary small mb-0">
            Removes backgrounds locally in your browser, adds a thick white die-cut outline + drop shadow, compresses each sticker under 100 KB, and exports a WhatsApp/Telegram ZIP pack in one click.
          </p>
        </label>
      ) : (
        <div>
          {/* Top Controls & Batch ZIP Export */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="d-flex flex-wrap align-items-center gap-2">
              <input
                type="text"
                className="form-control form-control-sm rounded-pill px-3 fw-semibold"
                style={{ width: '210px' }}
                value={packName}
                onChange={(e) => setPackName(e.target.value)}
                placeholder="Sticker Pack Name"
              />
              <span className="small text-secondary">
                {completedCount}/{items.length} ready (512×512 WebP &lt;100KB)
              </span>
            </div>

            <div className="d-flex flex-wrap gap-2">
              {items.length < 12 && (
                <label
                  className="btn btn-sm btn-outline-primary rounded-pill px-3 mb-0"
                  style={{ cursor: processingBatch ? 'not-allowed' : 'pointer' }}
                >
                  <i className="bi bi-plus-lg me-1"></i>Add More ({12 - items.length} left)
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    disabled={processingBatch}
                    className="d-none"
                    onChange={handleFilesSelected}
                  />
                </label>
              )}

              <button
                type="button"
                className="btn btn-sm btn-snapcat rounded-pill px-4 fw-semibold"
                onClick={handleDownloadPackZip}
                disabled={completedCount === 0 || processingBatch || zipping}
              >
                <i className="bi bi-file-earmark-zip-fill me-1"></i>
                {zipping ? 'Packing ZIP...' : `Download Sticker Pack ZIP (${completedCount})`}
              </button>

              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                onClick={() => setItems([])}
                disabled={processingBatch}
              >
                Clear
              </button>
            </div>
          </div>

          {/* Global Die-Cut Outline & Shadow Customizer */}
          <div className="p-3 rounded-4 bg-body-tertiary border mb-4">
            <div className="row g-3 align-items-center">
              <div className="col-12 col-md-4">
                <label className="form-label small text-secondary mb-1">
                  Die-Cut Border Thickness: <strong className="text-body">{borderThickness}px</strong>
                </label>
                <input
                  type="range"
                  className="form-range"
                  min="0"
                  max="28"
                  step="2"
                  value={borderThickness}
                  disabled={processingBatch}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setBorderThickness(val);
                    restyleAllStickers(val, borderColor, enableShadow);
                  }}
                />
              </div>

              <div className="col-6 col-md-4">
                <label className="form-label small text-secondary d-block mb-1">
                  Outline Color
                </label>
                <div className="d-flex align-items-center gap-2">
                  {[
                    { label: 'Classic Sticker White', hex: '#ffffff' },
                    { label: 'Dark Slate', hex: '#0f172a' },
                    { label: 'Warm Yellow', hex: '#facc15' },
                    { label: 'SnapCat Orange', hex: '#f97316' },
                    { label: 'Cyan Pop', hex: '#22d3ee' },
                  ].map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.label}
                      disabled={processingBatch}
                      onClick={() => {
                        setBorderColor(c.hex);
                        restyleAllStickers(borderThickness, c.hex, enableShadow);
                      }}
                      className="rounded-circle border"
                      style={{
                        width: '26px',
                        height: '26px',
                        backgroundColor: c.hex,
                        outline: borderColor === c.hex ? '2px solid var(--primary-orange)' : 'none',
                        outlineOffset: '2px',
                      }}
                    />
                  ))}
                </div>
              </div>

              <div className="col-6 col-md-4">
                <div className="form-check form-switch mt-2">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="stickerShadowSwitch"
                    checked={enableShadow}
                    disabled={processingBatch}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setEnableShadow(checked);
                      restyleAllStickers(borderThickness, borderColor, checked);
                    }}
                  />
                  <label className="form-check-label small fw-semibold text-body" htmlFor="stickerShadowSwitch">
                    Subtle Die-Cut Drop Shadow
                  </label>
                </div>
              </div>
            </div>
          </div>

          {batchStatus && (
            <div className="alert alert-warning small py-2 text-center fw-semibold mb-4">
              <span className="spinner-border spinner-border-sm me-2" role="status"></span>
              {batchStatus}
            </div>
          )}

          {/* Sticker Grid */}
          <div className="row g-3">
            {items.map((item, idx) => (
              <div key={item.id} className="col-12 col-sm-6 col-md-4 col-lg-3">
                <div className="p-3 rounded-4 bg-body-tertiary border h-100 d-flex flex-column justify-content-between">
                  <div>
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <span className="badge bg-secondary">#{idx + 1}</span>
                      {item.status === 'done' && (
                        <span className="badge bg-success-subtle text-success border border-success-subtle">
                          512×512 • {formatBytes(item.stickerSize)}
                        </span>
                      )}
                      <button
                        type="button"
                        className="btn-close btn-sm"
                        aria-label="Remove sticker"
                        disabled={processingBatch}
                        onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                      />
                    </div>

                    {/* Checkerboard Transparency Preview */}
                    <div
                      className="rounded-3 border d-flex align-items-center justify-content-center mb-2 p-2"
                      style={{
                        height: '190px',
                        backgroundImage:
                          'repeating-conic-gradient(#cbd5e1 0% 25%, #f8fafc 0% 50%)',
                        backgroundSize: '16px 16px',
                      }}
                    >
                      {item.status === 'done' && item.stickerUrl ? (
                        <img
                          src={item.stickerUrl}
                          alt={`Die-cut sticker ${idx + 1}`}
                          className="img-fluid"
                          style={{ maxHeight: '170px', objectFit: 'contain' }}
                        />
                      ) : item.status === 'processing' ? (
                        <div className="text-center bg-dark bg-opacity-75 text-white rounded-3 px-3 py-2 small">
                          <div className="spinner-border spinner-border-sm text-warning mb-1"></div>
                          <div>Cutting out...</div>
                        </div>
                      ) : item.status === 'error' ? (
                        <div className="text-danger small text-center px-2">{item.error}</div>
                      ) : (
                        <img
                          src={item.originalUrl}
                          alt="Queued"
                          className="img-fluid opacity-50"
                          style={{ maxHeight: '150px' }}
                        />
                      )}
                    </div>
                  </div>

                  <div>
                    <input
                      type="text"
                      className="form-control form-control-sm rounded-pill mb-2 text-center"
                      placeholder="Optional caption (e.g. LOL, OK!)"
                      maxLength={22}
                      value={item.caption}
                      disabled={item.status !== 'done'}
                      onChange={(e) => handleCaptionChange(item.id, e.target.value)}
                    />

                    {item.status === 'done' && item.stickerUrl && (
                      <a
                        href={item.stickerUrl}
                        download={`sticker-${String(idx + 1).padStart(2, '0')}.webp`}
                        className="btn btn-sm btn-outline-success rounded-pill w-100 fw-semibold"
                      >
                        <i className="bi bi-download me-1"></i>Download .WEBP
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}