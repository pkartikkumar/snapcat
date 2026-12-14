import React, { useState, useCallback } from 'react';
import { removeBackground } from '@imgly/background-removal';
import JSZip from 'jszip';

const MARKETPLACE_PRESETS = [
  {
    id: 'amazon-2000',
    label: 'Amazon Main Listing (2000×2000 px • 85% Fill • #FFFFFF)',
    width: 2000,
    height: 2000,
    fillPct: 85,
    bgHex: '#ffffff',
  },
  {
    id: 'flipkart-portrait',
    label: 'Flipkart Fashion / Standard (1500×2000 px • 85% Fill • #FFFFFF)',
    width: 1500,
    height: 2000,
    fillPct: 85,
    bgHex: '#ffffff',
  },
  {
    id: 'flipkart-square',
    label: 'Flipkart Square (2000×2000 px • 85% Fill • #FFFFFF)',
    width: 2000,
    height: 2000,
    fillPct: 85,
    bgHex: '#ffffff',
  },
  {
    id: 'meesho-1200',
    label: 'Meesho Catalog (1200×1200 px • 85% Fill • #FFFFFF)',
    width: 1200,
    height: 1200,
    fillPct: 85,
    bgHex: '#ffffff',
  },
];

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// Trim transparent margins around the product cutout so fill-ratio math is exact
function trimProductCutout(sourceCanvas) {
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
      if (alpha > 25) {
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

// Render marketplace-compliant sRGB JPEG with exact fill ratio & pure #FFFFFF background
async function renderCompliantListingImage({
  cutoutCanvas,
  targetWidth,
  targetHeight,
  fillPercent,
  bgHex,
  addGroundShadow,
  jpegQuality = 0.94,
}) {
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  // Explicitly request sRGB color space where supported
  const ctx = canvas.getContext('2d', { colorSpace: 'srgb' }) || canvas.getContext('2d');

  // Step 1: Fill pure #FFFFFF (RGB 255, 255, 255) background
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, targetWidth, targetHeight);

  // Step 2: Scale product so its bounding box fills exact target % of frame
  const ratio = Math.max(0.5, Math.min(0.95, fillPercent / 100));
  const maxBoxW = targetWidth * ratio;
  const maxBoxH = targetHeight * ratio;

  const scale = Math.min(maxBoxW / cutoutCanvas.width, maxBoxH / cutoutCanvas.height);
  const drawW = Math.round(cutoutCanvas.width * scale);
  const drawH = Math.round(cutoutCanvas.height * scale);
  const drawX = Math.round((targetWidth - drawW) / 2);
  const drawY = Math.round((targetHeight - drawH) / 2);

  // Step 3: Optional subtle studio base contact shadow under product
  if (addGroundShadow) {
    ctx.save();
    const shadowCenterX = targetWidth / 2;
    const shadowCenterY = drawY + drawH - Math.round(drawH * 0.015);
    const radiusX = Math.round(drawW * 0.36);
    const radiusY = Math.max(8, Math.round(targetHeight * 0.014));

    const grad = ctx.createRadialGradient(
      shadowCenterX,
      shadowCenterY,
      2,
      shadowCenterX,
      shadowCenterY,
      radiusX
    );
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.22)');
    grad.addColorStop(0.65, 'rgba(15, 23, 42, 0.07)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(shadowCenterX, shadowCenterY, radiusX, radiusY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Step 4: Draw centered high-res product cutout
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cutoutCanvas, drawX, drawY, drawW, drawH);

  // Export clean sRGB JPEG
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', jpegQuality)
  );

  // Generate lightweight preview thumbnail URL so DOM stays fast even with 2000x2000 outputs
  const previewCanvas = document.createElement('canvas');
  const prevScale = Math.min(1, 520 / Math.max(targetWidth, targetHeight));
  previewCanvas.width = Math.round(targetWidth * prevScale);
  previewCanvas.height = Math.round(targetHeight * prevScale);
  previewCanvas.getContext('2d').drawImage(canvas, 0, 0, previewCanvas.width, previewCanvas.height);
  const previewBlob = await new Promise((resolve) =>
    previewCanvas.toBlob(resolve, 'image/jpeg', 0.85)
  );

  const actualFillPct = Math.round(
    Math.max(drawW / targetWidth, drawH / targetHeight) * 100
  );

  return {
    blob,
    downloadUrl: URL.createObjectURL(blob),
    previewUrl: URL.createObjectURL(previewBlob),
    size: blob.size,
    actualFillPct,
  };
}

export default function MarketplaceFixerTool() {
  const [presetId, setPresetId] = useState('amazon-2000');
  const [fillPercent, setFillPercent] = useState(85);
  const [addGroundShadow, setAddGroundShadow] = useState(true);
  const [keepOriginalBg, setKeepOriginalBg] = useState(false);

  const [items, setItems] = useState([]);
  // Each item: { id, file, baseName, originalUrl, cutoutCanvas, downloadUrl, previewUrl, blob, size, actualFillPct, status, error }
  const [processingBatch, setProcessingBatch] = useState(false);
  const [batchStatus, setBatchStatus] = useState('');
  const [zipping, setZipping] = useState(false);

  const activePreset =
    MARKETPLACE_PRESETS.find((p) => p.id === presetId) || MARKETPLACE_PRESETS[0];

  const handleFilesSelected = async (e) => {
    const selected = Array.from(e.target.files || [])
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, 15);

    if (selected.length === 0) return;

    const newEntries = selected.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      baseName: file.name.replace(/\.[^/.]+$/, ''),
      originalUrl: URL.createObjectURL(file),
      cutoutCanvas: null,
      downloadUrl: null,
      previewUrl: null,
      blob: null,
      size: 0,
      actualFillPct: fillPercent,
      status: 'queued',
      error: '',
    }));

    setItems((prev) => [...prev, ...newEntries].slice(0, 15));
    await processQueue(newEntries);
  };

  const processQueue = async (entriesToRun) => {
    setProcessingBatch(true);

    for (let i = 0; i < entriesToRun.length; i++) {
      const entry = entriesToRun[i];
      setBatchStatus(
        `Processing product ${i + 1} of ${entriesToRun.length} (${activePreset.width}×${activePreset.height} #FFFFFF)...`
      );

      setItems((prev) =>
        prev.map((it) => (it.id === entry.id ? { ...it, status: 'processing', error: '' } : it))
      );

      try {
        let trimmedCutout = null;

        if (keepOriginalBg) {
          const img = await new Promise((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = reject;
            el.src = entry.originalUrl;
          });
          const rawCanvas = document.createElement('canvas');
          rawCanvas.width = img.width;
          rawCanvas.height = img.height;
          rawCanvas.getContext('2d').drawImage(img, 0, 0);
          trimmedCutout = rawCanvas;
        } else {
          const bgRemovedBlob = await removeBackground(entry.file);
          const cutoutUrl = URL.createObjectURL(bgRemovedBlob);
          const img = await new Promise((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = reject;
            el.src = cutoutUrl;
          });

          const rawCanvas = document.createElement('canvas');
          rawCanvas.width = img.width;
          rawCanvas.height = img.height;
          rawCanvas.getContext('2d').drawImage(img, 0, 0);
          trimmedCutout = trimProductCutout(rawCanvas);
        }

        const rendered = await renderCompliantListingImage({
          cutoutCanvas: trimmedCutout,
          targetWidth: activePreset.width,
          targetHeight: activePreset.height,
          fillPercent,
          bgHex: activePreset.bgHex,
          addGroundShadow: keepOriginalBg ? false : addGroundShadow,
        });

        setItems((prev) =>
          prev.map((it) =>
            it.id === entry.id
              ? {
                  ...it,
                  cutoutCanvas: trimmedCutout,
                  downloadUrl: rendered.downloadUrl,
                  previewUrl: rendered.previewUrl,
                  blob: rendered.blob,
                  size: rendered.size,
                  actualFillPct: rendered.actualFillPct,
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
              ? { ...it, status: 'error', error: err?.message || 'Processing failed' }
              : it
          )
        );
      }
    }

    setProcessingBatch(false);
    setBatchStatus('');
  };

  // Re-render all completed cutouts instantaneously when preset, fill %, or shadow changes
  const reRenderAllCompleted = useCallback(
    async (nextPreset, nextFill, nextShadow) => {
      const updated = await Promise.all(
        items.map(async (it) => {
          if (!it.cutoutCanvas || it.status !== 'done') return it;
          const rendered = await renderCompliantListingImage({
            cutoutCanvas: it.cutoutCanvas,
            targetWidth: nextPreset.width,
            targetHeight: nextPreset.height,
            fillPercent: nextFill,
            bgHex: nextPreset.bgHex,
            addGroundShadow: keepOriginalBg ? false : nextShadow,
          });
          return {
            ...it,
            downloadUrl: rendered.downloadUrl,
            previewUrl: rendered.previewUrl,
            blob: rendered.blob,
            size: rendered.size,
            actualFillPct: rendered.actualFillPct,
          };
        })
      );
      setItems(updated);
    },
    [items, keepOriginalBg]
  );

  const handleDownloadBatchZip = async () => {
    const completed = items.filter((it) => it.status === 'done' && it.blob);
    if (completed.length === 0) return;

    setZipping(true);
    try {
      const zip = new JSZip();
      completed.forEach((it, idx) => {
        const cleanSlug = it.baseName.replace(/[^a-zA-Z0-9_-]+/g, '-') || `product-${idx + 1}`;
        zip.file(
          `${String(idx + 1).padStart(2, '0')}-${cleanSlug}-${activePreset.width}x${activePreset.height}.jpg`,
          it.blob
        );
      });

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(zipBlob);
      link.download = `marketplace-compliant-listings-${activePreset.id}.zip`;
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
          <i className="bi bi-shop-window fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">
            Drop Raw Product Photos for Amazon, Flipkart &amp; Meesho Compliance
          </h2>
          <p className="text-secondary small mb-0">
            Batch-strips backgrounds locally, applies pure #FFFFFF (255,255,255), auto-centers product to 85% frame fill, and exports 2000×2000 px sRGB JPEGs in one ZIP.
          </p>
        </label>
      ) : (
        <div>
          {/* Top Action Bar */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              <strong className="text-body">
                {completedCount}/{items.length}
              </strong>{' '}
              compliant ({activePreset.width}×{activePreset.height} px • Pure #FFFFFF • sRGB)
            </div>

            <div className="d-flex flex-wrap gap-2">
              {items.length < 15 && (
                <label
                  className="btn btn-sm btn-outline-primary rounded-pill px-3 mb-0"
                  style={{ cursor: processingBatch ? 'not-allowed' : 'pointer' }}
                >
                  <i className="bi bi-plus-lg me-1"></i>Add Photos ({15 - items.length} left)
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
                onClick={handleDownloadBatchZip}
                disabled={completedCount === 0 || processingBatch || zipping}
              >
                <i className="bi bi-file-earmark-zip-fill me-1"></i>
                {zipping ? 'Creating ZIP...' : `Download All Compliant ZIP (${completedCount})`}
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

          {/* Compliance Rule Controls */}
          <div className="p-3 rounded-4 bg-body-tertiary border mb-4">
            <div className="row g-3 align-items-center">
              <div className="col-12 col-md-5">
                <label className="form-label small fw-bold text-body mb-1">
                  1. Marketplace Spec Preset
                </label>
                <select
                  className="form-select form-select-sm"
                  value={presetId}
                  disabled={processingBatch}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setPresetId(nextId);
                    const nextPreset =
                      MARKETPLACE_PRESETS.find((p) => p.id === nextId) || MARKETPLACE_PRESETS[0];
                    reRenderAllCompleted(nextPreset, fillPercent, addGroundShadow);
                  }}
                >
                  {MARKETPLACE_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-12 col-md-4">
                <label className="form-label small text-secondary mb-1">
                  2. Product Frame Fill Ratio: <strong className="text-body">{fillPercent}%</strong>{' '}
                  <span className="text-success">(Amazon requires 85%+)</span>
                </label>
                <input
                  type="range"
                  className="form-range"
                  min="70"
                  max="92"
                  step="1"
                  value={fillPercent}
                  disabled={processingBatch}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setFillPercent(val);
                    reRenderAllCompleted(activePreset, val, addGroundShadow);
                  }}
                />
              </div>

              <div className="col-12 col-md-3">
                <div className="form-check form-switch mt-2">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="studioShadowSwitch"
                    checked={addGroundShadow}
                    disabled={processingBatch || keepOriginalBg}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setAddGroundShadow(checked);
                      reRenderAllCompleted(activePreset, fillPercent, checked);
                    }}
                  />
                  <label className="form-check-label small fw-semibold text-body" htmlFor="studioShadowSwitch">
                    Subtle Base Shadow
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

          {/* Processed Listing Cards Grid */}
          <div className="row g-3">
            {items.map((item, idx) => (
              <div key={item.id} className="col-12 col-sm-6 col-md-4 col-lg-3">
                <div className="p-3 rounded-4 bg-body-tertiary border h-100 d-flex flex-column justify-content-between">
                  <div>
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <span className="badge bg-secondary">#{idx + 1}</span>
                      {item.status === 'done' && (
                        <span className="badge bg-success-subtle text-success border border-success-subtle">
                          ✓ #FFFFFF • {item.actualFillPct}% Fill
                        </span>
                      )}
                      <button
                        type="button"
                        className="btn-close btn-sm"
                        aria-label="Remove product"
                        disabled={processingBatch}
                        onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                      />
                    </div>

                    {/* Preview Frame with subtle boundary border so pure #FFFFFF stands out in light mode */}
                    <div
                      className="rounded-3 border d-flex align-items-center justify-content-center mb-2 overflow-hidden bg-white"
                      style={{ height: '210px' }}
                    >
                      {item.status === 'done' && item.previewUrl ? (
                        <img
                          src={item.previewUrl}
                          alt={`Compliant product ${idx + 1}`}
                          className="img-fluid"
                          style={{ maxHeight: '206px', objectFit: 'contain' }}
                        />
                      ) : item.status === 'processing' ? (
                        <div className="text-center text-dark small p-3">
                          <div className="spinner-border spinner-border-sm text-warning mb-2"></div>
                          <div className="fw-semibold">Isolating &amp; centering...</div>
                        </div>
                      ) : item.status === 'error' ? (
                        <div className="text-danger small text-center px-2">{item.error}</div>
                      ) : (
                        <img
                          src={item.originalUrl}
                          alt="Queued"
                          className="img-fluid opacity-50"
                          style={{ maxHeight: '160px' }}
                        />
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="small text-secondary text-truncate mb-2" title={item.baseName}>
                      {item.status === 'done'
                        ? `${activePreset.width}×${activePreset.height} • ${formatBytes(item.size)}`
                        : item.baseName}
                    </div>

                    {item.status === 'done' && item.downloadUrl && (
                      <a
                        href={item.downloadUrl}
                        download={`${item.baseName}-${activePreset.width}x${activePreset.height}.jpg`}
                        className="btn btn-sm btn-outline-success rounded-pill w-100 fw-semibold"
                      >
                        <i className="bi bi-download me-1"></i>Download JPG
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