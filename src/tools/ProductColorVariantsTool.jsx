import React, { useState, useRef, useEffect, useCallback } from 'react';
import JSZip from 'jszip';

const DEFAULT_SWATCHES = [
  { id: 'black', name: 'Jet Black', hex: '#18181b', enabled: true },
  { id: 'white', name: 'Pure White', hex: '#f8fafc', enabled: true },
  { id: 'navy', name: 'Navy Blue', hex: '#1e3a8a', enabled: true },
  { id: 'crimson', name: 'Crimson Red', hex: '#dc2626', enabled: true },
  { id: 'forest', name: 'Forest Green', hex: '#15803d', enabled: true },
  { id: 'mustard', name: 'Mustard Gold', hex: '#eab308', enabled: true },
  { id: 'royal', name: 'Royal Blue', hex: '#2563eb', enabled: true },
  { id: 'blush', name: 'Blush Pink', hex: '#f472b6', enabled: true },
  { id: 'olive', name: 'Olive Drab', hex: '#4d7c0f', enabled: true },
  { id: 'burgundy', name: 'Burgundy', hex: '#881337', enabled: true },
  { id: 'terracotta', name: 'Terracotta', hex: '#c2410c', enabled: false },
  { id: 'lavender', name: 'Soft Lavender', hex: '#a855f7', enabled: false },
];

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16) || 0,
    g: parseInt(clean.slice(2, 4), 16) || 0,
    b: parseInt(clean.slice(4, 6), 16) || 0,
  };
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return [h, s, l];
}

function hue2rgb(p, q, t) {
  let tn = t;
  if (tn < 0) tn += 1;
  if (tn > 1) tn -= 1;
  if (tn < 1 / 6) return p + (q - p) * 6 * tn;
  if (tn < 1 / 2) return q;
  if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
  return p;
}

function hslToRgb(h, s, l) {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

// Compute mean luminance of the masked region so white/gray/colored base garments recolor accurately
function computeMaskedMeanLuminance(imgData, maskBuffer) {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < maskBuffer.length; i++) {
    if (maskBuffer[i] > 128) {
      const p = i * 4;
      const lum = (0.299 * imgData[p] + 0.587 * imgData[p + 1] + 0.114 * imgData[p + 2]) / 255;
      sum += lum;
      count++;
    }
  }
  return count > 0 ? sum / count : 0.65;
}

// Render a single color variant preserving folds, shadows, and surface highlights via HSL luminosity mapping
function renderRecoloredCanvas(baseCanvas, maskBuffer, targetHex, textureStrength = 1.0) {
  const w = baseCanvas.width;
  const h = baseCanvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  ctx.drawImage(baseCanvas, 0, 0);

  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;

  const { r: tr, g: tg, b: tb } = hexToRgb(targetHex);
  const [targetH, targetS, targetL] = rgbToHsl(tr, tg, tb);
  const baseMeanL = Math.max(0.15, computeMaskedMeanLuminance(data, maskBuffer));

  for (let i = 0; i < maskBuffer.length; i++) {
    const alphaMask = maskBuffer[i] / 255;
    if (alphaMask <= 0.01) continue;

    const p = i * 4;
    const origR = data[p];
    const origG = data[p + 1];
    const origB = data[p + 2];

    const origLum = (0.299 * origR + 0.587 * origG + 0.114 * origB) / 255;
    // Relative shading factor around 1.0 (highlights > 1, folds/shadows < 1)
    const shadingRatio = origLum / baseMeanL;
    const modulatedShade = 1 + (shadingRatio - 1) * textureStrength;

    // Map target swatch lightness with preserved local shading & specular highlights
    let finalL = targetL * modulatedShade;
    if (shadingRatio > 1.15 && targetL < 0.35) {
      // Keep subtle specular sheen even on dark fabrics/mugs
      finalL += (shadingRatio - 1.15) * 0.22 * textureStrength;
    }
    finalL = Math.max(0.02, Math.min(0.98, finalL));

    const [nr, ng, nb] = hslToRgb(targetH, targetS, finalL);

    data[p] = Math.round(origR * (1 - alphaMask) + nr * alphaMask);
    data[p + 1] = Math.round(origG * (1 - alphaMask) + ng * alphaMask);
    data[p + 2] = Math.round(origB * (1 - alphaMask) + nb * alphaMask);
  }

  ctx.putImageData(img, 0, 0);
  return out;
}

export default function ProductColorVariantsTool() {
  const [imageObj, setImageObj] = useState(null);
  const [baseName, setBaseName] = useState('product');

  // Masking tool state
  const [toolMode, setToolMode] = useState('wand'); // 'wand' | 'brush' | 'erase'
  const [tolerance, setTolerance] = useState(28);
  const [brushSize, setBrushSize] = useState(28);
  const [textureStrength, setTextureStrength] = useState(1.0);
  const [showMaskOverlay, setShowMaskOverlay] = useState(true);
  const [maskCoveragePct, setMaskCoveragePct] = useState(0);

  // Swatches & generated variants
  const [swatches, setSwatches] = useState(DEFAULT_SWATCHES);
  const [customHex, setCustomHex] = useState('#0ea5e9');
  const [customName, setCustomName] = useState('Sky Blue');
  const [variants, setVariants] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [zipping, setZipping] = useState(false);

  const displayCanvasRef = useRef(null);
  const baseCanvasRef = useRef(null);
  const maskBufferRef = useRef(null);
  const isDrawingRef = useRef(false);

  const updateMaskStats = useCallback(() => {
    const mask = maskBufferRef.current;
    if (!mask || mask.length === 0) {
      setMaskCoveragePct(0);
      return;
    }
    let selected = 0;
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] > 128) selected++;
    }
    setMaskCoveragePct(Math.round((selected / mask.length) * 100));
  }, []);

  const redrawDisplayCanvas = useCallback(() => {
    const display = displayCanvasRef.current;
    const base = baseCanvasRef.current;
    const mask = maskBufferRef.current;
    if (!display || !base || !mask) return;

    const w = base.width;
    const h = base.height;
    display.width = w;
    display.height = h;
    const ctx = display.getContext('2d');
    ctx.drawImage(base, 0, 0);

    if (showMaskOverlay) {
      const overlay = ctx.createImageData(w, h);
      const oData = overlay.data;
      for (let i = 0; i < mask.length; i++) {
        const m = mask[i];
        if (m > 0) {
          const p = i * 4;
          oData[p] = 249; // SnapCat orange tint overlay
          oData[p + 1] = 115;
          oData[p + 2] = 22;
          oData[p + 3] = Math.round((m / 255) * 115);
        }
      }
      const tmp = document.createElement('canvas');
      tmp.width = w;
      tmp.height = h;
      tmp.getContext('2d').putImageData(overlay, 0, 0);
      ctx.drawImage(tmp, 0, 0);
    }
  }, [showMaskOverlay]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setBaseName(file.name.replace(/\.[^/.]+$/, ''));
    setVariants([]);

    const img = new Image();
    img.onload = () => {
      // Work at crisp catalog resolution (max 1400px)
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);

      const offscreen = document.createElement('canvas');
      offscreen.width = w;
      offscreen.height = h;
      offscreen.getContext('2d').drawImage(img, 0, 0, w, h);

      baseCanvasRef.current = offscreen;
      maskBufferRef.current = new Uint8ClampedArray(w * h);
      setMaskCoveragePct(0);
      setImageObj(img);
    };
    img.src = URL.createObjectURL(file);
  };

  useEffect(() => {
    if (imageObj) {
      redrawDisplayCanvas();
    }
  }, [imageObj, redrawDisplayCanvas]);

  const getCanvasPoint = (e) => {
    const canvas = displayCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: Math.min(canvas.width - 1, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * canvas.width))),
      y: Math.min(canvas.height - 1, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * canvas.height))),
    };
  };

  // Flood-fill Magic Wand selection from clicked pixel
  const applyMagicWand = (startX, startY) => {
    const base = baseCanvasRef.current;
    const mask = maskBufferRef.current;
    if (!base || !mask) return;

    const w = base.width;
    const h = base.height;
    const data = base.getContext('2d').getImageData(0, 0, w, h).data;

    const startIdx = (startY * w + startX) * 4;
    const sr = data[startIdx];
    const sg = data[startIdx + 1];
    const sb = data[startIdx + 2];

    const visited = new Uint8Array(w * h);
    const stack = [startY * w + startX];
    const maxDistSq = (tolerance * 1.8) * (tolerance * 1.8);

    while (stack.length > 0) {
      const idx = stack.pop();
      if (visited[idx]) continue;
      visited[idx] = 1;

      const p = idx * 4;
      const dr = data[p] - sr;
      const dg = data[p + 1] - sg;
      const db = data[p + 2] - sb;
      const distSq = dr * dr + dg * dg + db * db;

      if (distSq <= maxDistSq) {
        // Feather boundary slightly near tolerance edge
        const edgeRatio = Math.sqrt(distSq) / Math.max(1, tolerance * 1.8);
        mask[idx] = edgeRatio > 0.82 ? 175 : 255;

        const x = idx % w;
        const y = (idx - x) / w;
        if (x > 0 && !visited[idx - 1]) stack.push(idx - 1);
        if (x < w - 1 && !visited[idx + 1]) stack.push(idx + 1);
        if (y > 0 && !visited[idx - w]) stack.push(idx - w);
        if (y < h - 1 && !visited[idx + w]) stack.push(idx + w);
      }
    }

    updateMaskStats();
    redrawDisplayCanvas();
  };

  // Brush / Eraser stroke with soft circular falloff
  const applyBrushStroke = (cx, cy, eraseMode) => {
    const base = baseCanvasRef.current;
    const mask = maskBufferRef.current;
    if (!base || !mask) return;

    const w = base.width;
    const h = base.height;
    const r = Math.max(4, Math.round(brushSize));
    const rSq = r * r;

    const minX = Math.max(0, cx - r);
    const maxX = Math.min(w - 1, cx + r);
    const minY = Math.max(0, cy - r);
    const maxY = Math.min(h - 1, cy + r);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const dSq = dx * dx + dy * dy;
        if (dSq <= rSq) {
          const idx = y * w + x;
          const distNorm = Math.sqrt(dSq) / r;
          const strength = distNorm > 0.75 ? Math.round(((1 - distNorm) / 0.25) * 255) : 255;
          if (eraseMode) {
            mask[idx] = Math.max(0, mask[idx] - strength);
          } else {
            mask[idx] = Math.min(255, Math.max(mask[idx], strength));
          }
        }
      }
    }

    redrawDisplayCanvas();
  };

  const handlePointerDown = (e) => {
    if (!imageObj) return;
    const pt = getCanvasPoint(e);
    if (toolMode === 'wand') {
      applyMagicWand(pt.x, pt.y);
    } else {
      isDrawingRef.current = true;
      applyBrushStroke(pt.x, pt.y, toolMode === 'erase');
    }
  };

  const handlePointerMove = (e) => {
    if (!isDrawingRef.current || toolMode === 'wand') return;
    const pt = getCanvasPoint(e);
    applyBrushStroke(pt.x, pt.y, toolMode === 'erase');
  };

  const handlePointerUp = () => {
    if (isDrawingRef.current) {
      isDrawingRef.current = false;
      updateMaskStats();
    }
  };

  const handleClearMask = () => {
    if (!maskBufferRef.current) return;
    maskBufferRef.current.fill(0);
    setMaskCoveragePct(0);
    setVariants([]);
    redrawDisplayCanvas();
  };

  const handleAddCustomSwatch = (e) => {
    e.preventDefault();
    const label = customName.trim() || customHex.toUpperCase();
    setSwatches((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        name: label,
        hex: customHex,
        enabled: true,
      },
    ]);
    setCustomName('');
  };

  const handleGenerateAllVariants = async () => {
    const base = baseCanvasRef.current;
    const mask = maskBufferRef.current;
    const activeSwatches = swatches.filter((s) => s.enabled);
    if (!base || !mask || activeSwatches.length === 0) return;

    setGenerating(true);
    try {
      const results = [];
      for (const sw of activeSwatches) {
        const recoloredCanvas = renderRecoloredCanvas(base, mask, sw.hex, textureStrength);
        const blob = await new Promise((resolve) =>
          recoloredCanvas.toBlob(resolve, 'image/png')
        );
        results.push({
          id: sw.id,
          name: sw.name,
          hex: sw.hex,
          blob,
          url: URL.createObjectURL(blob),
        });
      }
      setVariants(results);
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadZip = async () => {
    if (variants.length === 0) return;
    setZipping(true);
    try {
      const zip = new JSZip();
      variants.forEach((v) => {
        const slug = v.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        zip.file(`${baseName}-${slug}.png`, v.blob);
      });
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(zipBlob);
      link.download = `${baseName}-color-variants.zip`;
      link.click();
    } finally {
      setZipping(false);
    }
  };

  const activeSwatchCount = swatches.filter((s) => s.enabled).length;

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!imageObj ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: 'var(--primary-orange)' }}
        >
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-palette2 fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">
            Upload One Product Photo to Generate 10+ Realistic Color Variants
          </h2>
          <p className="text-secondary small mb-0">
            Click or brush once over your t-shirt, mug, or phone case, then batch-export realistic color SKUs in a ZIP—preserving original shadows and fabric folds locally.
          </p>
        </label>
      ) : (
        <div>
          {/* Top Bar */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              Masked Area: <strong className="text-body">{maskCoveragePct}%</strong> of image •{' '}
              <strong className="text-body">{activeSwatchCount}</strong> color swatches selected
            </div>
            <div className="d-flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                onClick={handleClearMask}
              >
                Reset Mask
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                onClick={() => {
                  setImageObj(null);
                  setVariants([]);
                }}
              >
                Change Photo
              </button>
            </div>
          </div>

          <div className="row g-4 align-items-start">
            {/* Left Column: Interactive Masking Canvas */}
            <div className="col-12 col-lg-7">
              <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                  <div className="btn-group btn-group-sm" role="group">
                    <button
                      type="button"
                      onClick={() => setToolMode('wand')}
                      className={`btn ${toolMode === 'wand' ? 'btn-snapcat text-white' : 'btn-outline-secondary'}`}
                    >
                      <i className="bi bi-magic me-1"></i>Magic Wand
                    </button>
                    <button
                      type="button"
                      onClick={() => setToolMode('brush')}
                      className={`btn ${toolMode === 'brush' ? 'btn-snapcat text-white' : 'btn-outline-secondary'}`}
                    >
                      <i className="bi bi-brush me-1"></i>Add Brush
                    </button>
                    <button
                      type="button"
                      onClick={() => setToolMode('erase')}
                      className={`btn ${toolMode === 'erase' ? 'btn-snapcat text-white' : 'btn-outline-secondary'}`}
                    >
                      <i className="bi bi-eraser me-1"></i>Erase Mask
                    </button>
                  </div>

                  <div className="form-check form-switch mb-0">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id="maskOverlayToggle"
                      checked={showMaskOverlay}
                      onChange={(e) => setShowMaskOverlay(e.target.checked)}
                    />
                    <label className="form-check-label small text-secondary" htmlFor="maskOverlayToggle">
                      Show Mask Tint
                    </label>
                  </div>
                </div>

                {toolMode === 'wand' ? (
                  <div className="mb-2">
                    <label className="form-label small text-secondary mb-1">
                      Click on the product to auto-select • Color Tolerance:{' '}
                      <strong className="text-body">{tolerance}</strong>
                    </label>
                    <input
                      type="range"
                      className="form-range"
                      min="6"
                      max="75"
                      value={tolerance}
                      onChange={(e) => setTolerance(Number(e.target.value))}
                    />
                  </div>
                ) : (
                  <div className="mb-2">
                    <label className="form-label small text-secondary mb-1">
                      Brush Size: <strong className="text-body">{brushSize}px</strong>
                    </label>
                    <input
                      type="range"
                      className="form-range"
                      min="6"
                      max="90"
                      value={brushSize}
                      onChange={(e) => setBrushSize(Number(e.target.value))}
                    />
                  </div>
                )}

                <div className="text-center mt-2">
                  <canvas
                    ref={displayCanvasRef}
                    onMouseDown={handlePointerDown}
                    onMouseMove={handlePointerMove}
                    onMouseUp={handlePointerUp}
                    onMouseLeave={handlePointerUp}
                    onTouchStart={handlePointerDown}
                    onTouchMove={handlePointerMove}
                    onTouchEnd={handlePointerUp}
                    className="rounded-3 shadow-sm d-inline-block"
                    style={{
                      maxWidth: '100%',
                      maxHeight: '420px',
                      height: 'auto',
                      cursor: 'crosshair',
                      touchAction: 'none',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Right Column: Color Swatches & Batch Generation */}
            <div className="col-12 col-lg-5">
              <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span className="small fw-bold text-body">1. Select Output Colors</span>
                  <div className="d-flex gap-2">
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 text-decoration-none"
                      onClick={() => setSwatches((prev) => prev.map((s) => ({ ...s, enabled: true })))}
                    >
                      Select All
                    </button>
                    <span className="text-secondary">•</span>
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 text-decoration-none"
                      onClick={() => setSwatches((prev) => prev.map((s) => ({ ...s, enabled: false })))}
                    >
                      None
                    </button>
                  </div>
                </div>

                <div className="row g-2 mb-3">
                  {swatches.map((sw) => (
                    <div key={sw.id} className="col-6">
                      <button
                        type="button"
                        onClick={() =>
                          setSwatches((prev) =>
                            prev.map((item) =>
                              item.id === sw.id ? { ...item, enabled: !item.enabled } : item
                            )
                          )
                        }
                        className={`w-100 btn btn-sm d-flex align-items-center justify-content-between px-2 py-1 rounded-3 border ${
                          sw.enabled ? 'border-warning bg-body fw-semibold' : 'btn-outline-secondary opacity-75'
                        }`}
                      >
                        <span className="d-flex align-items-center gap-2 text-truncate">
                          <span
                            className="rounded-circle border flex-shrink-0"
                            style={{ width: '16px', height: '16px', backgroundColor: sw.hex }}
                          />
                          <span className="small text-truncate">{sw.name}</span>
                        </span>
                        {sw.enabled && <i className="bi bi-check-circle-fill text-warning small"></i>}
                      </button>
                    </div>
                  ))}
                </div>

                {/* Add Custom Brand Color Swatch */}
                <form className="d-flex gap-2 mb-3" onSubmit={handleAddCustomSwatch}>
                  <input
                    type="color"
                    className="form-control form-control-color"
                    value={customHex}
                    onChange={(e) => setCustomHex(e.target.value)}
                    title="Pick custom color"
                  />
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="Custom color name..."
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                  />
                  <button type="submit" className="btn btn-sm btn-outline-primary px-3">
                    Add
                  </button>
                </form>

                {/* Shadow & Fabric Fold Preservation Slider */}
                <div>
                  <label className="form-label small text-secondary mb-1">
                    Shadow &amp; Fabric Texture Preservation:{' '}
                    <strong className="text-body">{Math.round(textureStrength * 100)}%</strong>
                  </label>
                  <input
                    type="range"
                    className="form-range"
                    min="0.5"
                    max="1.4"
                    step="0.05"
                    value={textureStrength}
                    onChange={(e) => setTextureStrength(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="d-grid gap-2">
                <button
                  type="button"
                  className="btn btn-snapcat rounded-pill py-2 fw-semibold"
                  onClick={handleGenerateAllVariants}
                  disabled={maskCoveragePct === 0 || activeSwatchCount === 0 || generating}
                >
                  <i className="bi bi-layers-fill me-2"></i>
                  {generating
                    ? 'Rendering Variants...'
                    : `Generate ${activeSwatchCount} Color Variant${activeSwatchCount === 1 ? '' : 's'}`}
                </button>

                {variants.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-success rounded-pill py-2 fw-semibold"
                    onClick={handleDownloadZip}
                    disabled={zipping}
                  >
                    <i className="bi bi-file-earmark-zip-fill me-2"></i>
                    {zipping ? 'Building ZIP...' : `Download All ${variants.length} Variants (.ZIP)`}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Generated Color Variant Gallery */}
          {variants.length > 0 && (
            <div className="mt-4 pt-4 border-top">
              <h3 className="h6 fw-bold text-body mb-3">
                Generated Product Color Variants ({variants.length})
              </h3>
              <div className="row g-3">
                {variants.map((v) => (
                  <div key={v.id} className="col-6 col-sm-4 col-md-3 col-lg-2">
                    <div className="p-2 rounded-4 bg-body-tertiary border text-center h-100 d-flex flex-column justify-content-between">
                      <div>
                        <img
                          src={v.url}
                          alt={v.name}
                          className="img-fluid rounded-3 mb-2"
                          style={{ maxHeight: '160px', objectFit: 'contain' }}
                        />
                        <div className="small fw-semibold text-body d-flex align-items-center justify-content-center gap-1 mb-2">
                          <span
                            className="rounded-circle border d-inline-block"
                            style={{ width: '10px', height: '10px', backgroundColor: v.hex }}
                          />
                          <span className="text-truncate">{v.name}</span>
                        </div>
                      </div>
                      <a
                        href={v.url}
                        download={`${baseName}-${v.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`}
                        className="btn btn-sm btn-outline-secondary rounded-pill w-100 py-0"
                      >
                        Download
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}