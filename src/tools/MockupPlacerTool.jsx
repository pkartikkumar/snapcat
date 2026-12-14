import React, { useState, useRef, useEffect, useCallback } from 'react';
import JSZip from 'jszip';

const SURFACE_PRESETS = [
  {
    id: 'apparel-cotton',
    label: 'Cotton T-Shirt / Hoodie (Soft Fabric Absorb)',
    blendMode: 'multiply',
    shadowAbsorb: 0.78,
    foldWarp: 6,
    opacity: 0.94,
  },
  {
    id: 'dark-garment',
    label: 'Dark Garment / Screen Print (Opaque Ink + Grain)',
    blendMode: 'source-over',
    shadowAbsorb: 0.45,
    foldWarp: 5,
    opacity: 0.96,
  },
  {
    id: 'ceramic-gloss',
    label: 'Ceramic Mug / Glossy Packaging (Reflective Sheen)',
    blendMode: 'multiply',
    shadowAbsorb: 0.65,
    foldWarp: 3,
    opacity: 0.92,
  },
  {
    id: 'flat-poster',
    label: 'Poster / Frame / Box (Clean Perspective Fit)',
    blendMode: 'source-over',
    shadowAbsorb: 0.25,
    foldWarp: 0,
    opacity: 1.0,
  },
];

// Bilinear interpolation across 4 corners: [TL, TR, BR, BL]
function bilerp(corners, u, v) {
  const [tl, tr, br, bl] = corners;
  const topX = tl.x + (tr.x - tl.x) * u;
  const topY = tl.y + (tr.y - tl.y) * u;
  const botX = bl.x + (br.x - bl.x) * u;
  const botY = bl.y + (br.y - bl.y) * u;
  return {
    x: topX + (botX - topX) * v,
    y: topY + (botY - topY) * v,
  };
}

// Draw a textured triangle (s0,s1,s2 -> d0,d1,d2) using affine Canvas transform
function drawTexturedTriangle(ctx, img, s0, s1, s2, d0, d1, d2) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(d0.x, d0.y);
  ctx.lineTo(d1.x, d1.y);
  ctx.lineTo(d2.x, d2.y);
  ctx.closePath();
  ctx.clip();

  const denom =
    s0.x * (s2.y - s1.y) -
    s1.x * s2.y +
    s2.x * s1.y +
    (s1.x - s2.x) * s0.y;

  if (Math.abs(denom) < 1e-5) {
    ctx.restore();
    return;
  }

  const m11 =
    -(
      s0.y * (d2.x - d1.x) -
      s1.y * d2.x +
      s2.y * d1.x +
      (s1.y - s2.y) * d0.x
    ) / denom;
  const m12 =
    (s1.y * d2.y +
      s0.y * (d1.y - d2.y) -
      s2.y * d1.y +
      (s2.y - s1.y) * d0.y) /
    denom;
  const m21 =
    (s0.x * (d2.x - d1.x) -
      s1.x * d2.x +
      s2.x * d1.x +
      (s1.x - s2.x) * d0.x) /
    denom;
  const m22 =
    -(
      s1.x * d2.y +
      s0.x * (d1.y - d2.y) -
      s2.x * d1.y +
      (s2.x - s1.x) * d0.y
    ) / denom;
  const dx =
    (s0.x * (s2.y * d1.x - s1.y * d2.x) +
      s0.y * (s1.x * d2.x - s2.x * d1.x) +
      (s2.x * s1.y - s1.x * s2.y) * d0.x) /
    denom;
  const dy =
    (s0.x * (s2.y * d1.y - s1.y * d2.y) +
      s0.y * (s1.x * d2.y - s2.x * d1.y) +
      (s2.x * s1.y - s1.x * s2.y) * d0.y) /
    denom;

  ctx.transform(m11, m12, m21, m22, dx, dy);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

// Render complete realistic mockup onto an offscreen Canvas
function renderCompositeMockup({
  baseImg,
  artImg,
  corners,
  blendMode,
  shadowAbsorb,
  foldWarp,
  opacity,
}) {
  const w = baseImg.width;
  const h = baseImg.height;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');

  // Step 1: Draw product photo base
  ctx.drawImage(baseImg, 0, 0, w, h);

  if (!artImg || !corners || corners.length !== 4) return out;

  // Extract base luminance map for fabric crease displacement & shadow absorption
  const basePixels = ctx.getImageData(0, 0, w, h).data;
  const sampleLum = (px, py) => {
    const ix = Math.min(w - 1, Math.max(0, Math.round(px)));
    const iy = Math.min(h - 1, Math.max(0, Math.round(py)));
    const p = (iy * w + ix) * 4;
    return (0.299 * basePixels[p] + 0.587 * basePixels[p + 1] + 0.114 * basePixels[p + 2]) / 255;
  };

  // Compute mean luminance inside placement quad to normalize fabric shading
  let lumSum = 0;
  let lumSamples = 0;
  for (let gy = 0; gy <= 6; gy++) {
    for (let gx = 0; gx <= 6; gx++) {
      const pt = bilerp(corners, gx / 6, gy / 6);
      lumSum += sampleLum(pt.x, pt.y);
      lumSamples++;
    }
  }
  const meanQuadLum = Math.max(0.18, lumSum / Math.max(1, lumSamples));

  // Step 2: Render warped artwork onto isolated layer using subdivided 18x18 perspective mesh
  const artLayer = document.createElement('canvas');
  artLayer.width = w;
  artLayer.height = h;
  const aCtx = artLayer.getContext('2d');
  aCtx.imageSmoothingEnabled = true;
  aCtx.imageSmoothingQuality = 'high';

  const GRID = 18;
  const meshPts = [];

  for (let row = 0; row <= GRID; row++) {
    const v = row / GRID;
    const rowArr = [];
    for (let col = 0; col <= GRID; col++) {
      const u = col / GRID;
      const dest = bilerp(corners, u, v);

      // Subtle fabric crease displacement driven by local luminance delta
      if (foldWarp > 0 && row > 0 && row < GRID && col > 0 && col < GRID) {
        const localLum = sampleLum(dest.x, dest.y);
        const delta = (localLum - meanQuadLum) * foldWarp * 2.2;
        dest.x += delta * 0.6;
        dest.y += delta;
      }

      rowArr.push({
        dest,
        src: { x: u * artImg.width, y: v * artImg.height },
      });
    }
    meshPts.push(rowArr);
  }

  for (let r = 0; r < GRID; r++) {
    for (let c = 0; c < GRID; c++) {
      const p00 = meshPts[r][c];
      const p10 = meshPts[r][c + 1];
      const p11 = meshPts[r + 1][c + 1];
      const p01 = meshPts[r + 1][c];

      drawTexturedTriangle(aCtx, artImg, p00.src, p10.src, p11.src, p00.dest, p10.dest, p11.dest);
      drawTexturedTriangle(aCtx, artImg, p00.src, p11.src, p01.src, p00.dest, p11.dest, p01.dest);
    }
  }

  // Step 3: Modulate artwork pixels with underlying fabric folds, grain & specular sheen
  if (shadowAbsorb > 0.01) {
    const artDataImg = aCtx.getImageData(0, 0, w, h);
    const aData = artDataImg.data;
    for (let i = 0; i < aData.length; i += 4) {
      if (aData[i + 3] === 0) continue;
      const bLum = (0.299 * basePixels[i] + 0.587 * basePixels[i + 1] + 0.114 * basePixels[i + 2]) / 255;
      const relShade = bLum / meanQuadLum;
      const shadeFactor = Math.max(0.35, Math.min(1.28, 1 + (relShade - 1) * shadowAbsorb));

      aData[i] = Math.min(255, Math.round(aData[i] * shadeFactor));
      aData[i + 1] = Math.min(255, Math.round(aData[i + 1] * shadeFactor));
      aData[i + 2] = Math.min(255, Math.round(aData[i + 2] * shadeFactor));
    }
    aCtx.putImageData(artDataImg, 0, 0);
  }

  // Step 4: Composite warped & shaded artwork onto product base
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.globalCompositeOperation = blendMode;
  ctx.drawImage(artLayer, 0, 0);
  ctx.restore();

  return out;
}

export default function MockupPlacerTool() {
  const [baseImages, setBaseImages] = useState([]); // [{ id, name, img }]
  const [activeBaseIdx, setActiveBaseIdx] = useState(0);
  const [artImg, setArtImg] = useState(null);
  const [artName, setArtName] = useState('artwork');

  // 4-corner placement coordinates in natural image space: [TL, TR, BR, BL]
  const [corners, setCorners] = useState(null);
  const [showHandles, setShowHandles] = useState(true);

  // Surface realism controls
  const [presetId, setPresetId] = useState('apparel-cotton');
  const [blendMode, setBlendMode] = useState('multiply');
  const [shadowAbsorb, setShadowAbsorb] = useState(0.78);
  const [foldWarp, setFoldWarp] = useState(6);
  const [opacity, setOpacity] = useState(0.94);
  const [zipping, setZipping] = useState(false);

  const canvasRef = useRef(null);
  const dragStateRef = useRef(null); // { type: 'corner' | 'move', index?: number, lastPt: {x, y} }

  const activeBase = baseImages[activeBaseIdx] || null;

  // Initialize centered 4-corner quad matching artwork aspect ratio
  const resetPlacementQuad = useCallback((base, art) => {
    if (!base) return;
    const bw = base.img.width;
    const bh = base.img.height;
    const aspect = art ? art.width / Math.max(1, art.height) : 1;

    let quadW = bw * 0.36;
    let quadH = quadW / aspect;
    if (quadH > bh * 0.45) {
      quadH = bh * 0.45;
      quadW = quadH * aspect;
    }

    const cx = bw * 0.5;
    const cy = bh * 0.48;
    setCorners([
      { x: cx - quadW / 2, y: cy - quadH / 2 }, // TL
      { x: cx + quadW / 2, y: cy - quadH / 2 }, // TR
      { x: cx + quadW / 2, y: cy + quadH / 2 }, // BR
      { x: cx - quadW / 2, y: cy + quadH / 2 }, // BL
    ]);
  }, []);

  const handleBaseFilesChange = async (e) => {
    const files = Array.from(e.target.files || [])
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, 12);
    if (files.length === 0) return;

    const loaded = await Promise.all(
      files.map(
        (file, idx) =>
          new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
              // Normalize base mockup resolution to max 1600px for crisp export & smooth dragging
              const maxDim = 1600;
              const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
              const c = document.createElement('canvas');
              c.width = Math.round(img.width * scale);
              c.height = Math.round(img.height * scale);
              c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);

              const normImg = new Image();
              normImg.onload = () =>
                resolve({
                  id: `${Date.now()}-${idx}`,
                  name: file.name.replace(/\.[^/.]+$/, ''),
                  img: normImg,
                });
              normImg.src = c.toDataURL('image/png');
            };
            img.src = URL.createObjectURL(file);
          })
      )
    );

    setBaseImages(loaded);
    setActiveBaseIdx(0);
    if (loaded[0]) {
      resetPlacementQuad(loaded[0], artImg);
    }
  };

  const handleArtFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setArtName(file.name.replace(/\.[^/.]+$/, ''));

    const img = new Image();
    img.onload = () => {
      setArtImg(img);
      if (activeBase) {
        resetPlacementQuad(activeBase, img);
      }
    };
    img.src = URL.createObjectURL(file);
  };

  const handlePresetChange = (nextId) => {
    setPresetId(nextId);
    const p = SURFACE_PRESETS.find((item) => item.id === nextId);
    if (!p) return;
    setBlendMode(p.blendMode);
    setShadowAbsorb(p.shadowAbsorb);
    setFoldWarp(p.foldWarp);
    setOpacity(p.opacity);
  };

  // Draw live mockup + optional interactive corner warp handles
  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeBase) return;

    const rendered = renderCompositeMockup({
      baseImg: activeBase.img,
      artImg,
      corners,
      blendMode,
      shadowAbsorb,
      foldWarp,
      opacity,
    });

    canvas.width = rendered.width;
    canvas.height = rendered.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(rendered, 0, 0);

    // Draw interactive quad wireframe & corner handles when artwork is placed
    if (artImg && corners && showHandles) {
      ctx.save();
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = Math.max(2, Math.round(canvas.width / 450));
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      ctx.lineTo(corners[1].x, corners[1].y);
      ctx.lineTo(corners[2].x, corners[2].y);
      ctx.lineTo(corners[3].x, corners[3].y);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);

      const handleR = Math.max(10, Math.round(canvas.width / 85));
      corners.forEach((pt) => {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, handleR, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.lineWidth = Math.max(3, Math.round(handleR * 0.3));
        ctx.strokeStyle = '#f97316';
        ctx.stroke();
      });
      ctx.restore();
    }
  }, [activeBase, artImg, corners, blendMode, shadowAbsorb, foldWarp, opacity, showHandles]);

  useEffect(() => {
    redrawCanvas();
  }, [redrawCanvas]);

  const getPointerCoords = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  // Point-in-polygon check so dragging inside the quad moves the whole design
  const isPointInQuad = (pt, quad) => {
    let inside = false;
    for (let i = 0, j = quad.length - 1; i < quad.length; j = i++) {
      const xi = quad[i].x;
      const yi = quad[i].y;
      const xj = quad[j].x;
      const yj = quad[j].y;
      const intersect =
        yi > pt.y !== yj > pt.y &&
        pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  };

  const handlePointerDown = (e) => {
    if (!artImg || !corners || !canvasRef.current) return;
    const pt = getPointerCoords(e);
    const hitRadius = Math.max(22, canvasRef.current.width / 35);

    // Check corner handles first
    for (let i = 0; i < 4; i++) {
      if (Math.hypot(pt.x - corners[i].x, pt.y - corners[i].y) <= hitRadius) {
        dragStateRef.current = { type: 'corner', index: i, lastPt: pt };
        return;
      }
    }

    // Otherwise check if dragging inside quad to reposition
    if (isPointInQuad(pt, corners)) {
      dragStateRef.current = { type: 'move', lastPt: pt };
    }
  };

  const handlePointerMove = (e) => {
    const state = dragStateRef.current;
    if (!state || !corners || !canvasRef.current) return;
    const pt = getPointerCoords(e);
    const maxW = canvasRef.current.width;
    const maxH = canvasRef.current.height;

    if (state.type === 'corner') {
      const clampedX = Math.max(0, Math.min(maxW, pt.x));
      const clampedY = Math.max(0, Math.min(maxH, pt.y));
      setCorners((prev) =>
        prev.map((c, idx) => (idx === state.index ? { x: clampedX, y: clampedY } : c))
      );
    } else if (state.type === 'move') {
      const dx = pt.x - state.lastPt.x;
      const dy = pt.y - state.lastPt.y;
      state.lastPt = pt;
      setCorners((prev) =>
        prev.map((c) => ({
          x: Math.max(0, Math.min(maxW, c.x + dx)),
          y: Math.max(0, Math.min(maxH, c.y + dy)),
        }))
      );
    }
  };

  const handlePointerUp = () => {
    dragStateRef.current = null;
  };

  const handleDownloadCurrentPng = () => {
    if (!activeBase) return;
    const cleanCanvas = renderCompositeMockup({
      baseImg: activeBase.img,
      artImg,
      corners,
      blendMode,
      shadowAbsorb,
      foldWarp,
      opacity,
    });
    cleanCanvas.toBlob((blob) => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${activeBase.name}-${artName}-mockup.png`;
      link.click();
    }, 'image/png');
  };

  const handleDownloadAllBatchZip = async () => {
    if (baseImages.length === 0 || !artImg) return;
    setZipping(true);
    try {
      const zip = new JSZip();
      for (let i = 0; i < baseImages.length; i++) {
        const b = baseImages[i];
        // Scale normalized quad proportionally if secondary base photos have different resolutions
        const sx = b.img.width / activeBase.img.width;
        const sy = b.img.height / activeBase.img.height;
        const scaledCorners = corners.map((c) => ({ x: c.x * sx, y: c.y * sy }));

        const rendered = renderCompositeMockup({
          baseImg: b.img,
          artImg,
          corners: scaledCorners,
          blendMode,
          shadowAbsorb,
          foldWarp,
          opacity,
        });

        const blob = await new Promise((res) => rendered.toBlob(res, 'image/png'));
        zip.file(`${String(i + 1).padStart(2, '0')}-${b.name}-${artName}.png`, blob);
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(zipBlob);
      link.download = `${artName}-mockup-pack.zip`;
      link.click();
    } finally {
      setZipping(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!activeBase ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: 'var(--primary-orange)' }}
        >
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="d-none"
            onChange={handleBaseFilesChange}
          />
          <i className="bi bi-layers-half fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">
            Step 1: Upload Product Mockup Photo(s) — T-Shirt, Mug, Tote Bag, or Box
          </h2>
          <p className="text-secondary small mb-0">
            Select 1 photo (or up to 12 color variants at once), overlay your transparent logo/artwork with 4-corner perspective warp &amp; fabric shadow blending locally.
          </p>
        </label>
      ) : (
        <div>
          {/* Top Bar */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              Base: <strong className="text-body">{activeBase.name}</strong> (
              {activeBase.img.width}×{activeBase.img.height} px)
              {baseImages.length > 1 && ` • ${baseImages.length} bases loaded`}
            </div>

            <div className="d-flex flex-wrap gap-2">
              <label className="btn btn-sm btn-snapcat rounded-pill px-3 fw-semibold mb-0" style={{ cursor: 'pointer' }}>
                <i className="bi bi-image me-1"></i>
                {artImg ? 'Change Artwork / Logo' : 'Step 2: Upload Artwork / Logo'}
                <input
                  type="file"
                  accept="image/png,image/webp,image/svg+xml,image/jpeg"
                  className="d-none"
                  onChange={handleArtFileChange}
                />
              </label>

              {artImg && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm btn-success rounded-pill px-3 fw-semibold"
                    onClick={handleDownloadCurrentPng}
                  >
                    <i className="bi bi-download me-1"></i>Download Mockup
                  </button>

                  {baseImages.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-success rounded-pill px-3 fw-semibold"
                      onClick={handleDownloadAllBatchZip}
                      disabled={zipping}
                    >
                      <i className="bi bi-file-earmark-zip-fill me-1"></i>
                      {zipping ? 'Packing ZIP...' : `Export All ${baseImages.length} (.ZIP)`}
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                onClick={() => {
                  setBaseImages([]);
                  setArtImg(null);
                  setCorners(null);
                }}
              >
                Reset
              </button>
            </div>
          </div>

          {/* Multi-Base Thumbnail Switcher (When seller uploads multiple shirt/mug colors) */}
          {baseImages.length > 1 && (
            <div className="d-flex flex-wrap gap-2 mb-3">
              {baseImages.map((b, idx) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setActiveBaseIdx(idx)}
                  className={`btn btn-sm rounded-pill px-3 ${
                    idx === activeBaseIdx ? 'btn-snapcat text-white fw-semibold' : 'btn-outline-secondary'
                  }`}
                >
                  #{idx + 1} {b.name}
                </button>
              ))}
            </div>
          )}

          <div className="row g-4 align-items-start">
            {/* Left Column: Interactive Perspective Warp Viewport */}
            <div className="col-12 col-lg-7 text-center">
              <div className="p-3 rounded-4 bg-body-tertiary border">
                {artImg ? (
                  <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                    <span className="small text-secondary">
                      <i className="bi bi-arrows-move me-1 text-warning"></i>
                      Drag inside artwork to move, or drag the 4 corner handles to perspective-warp
                    </span>
                    <div className="d-flex align-items-center gap-3">
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-decoration-none"
                        onClick={() => resetPlacementQuad(activeBase, artImg)}
                      >
                        Center Reset
                      </button>
                      <div className="form-check form-switch mb-0">
                        <input
                          className="form-check-input"
                          type="checkbox"
                          id="mockupGuidesSwitch"
                          checked={showHandles}
                          onChange={(e) => setShowHandles(e.target.checked)}
                        />
                        <label className="form-check-label small text-secondary" htmlFor="mockupGuidesSwitch">
                          Guides
                        </label>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="alert alert-warning small py-2 mb-2">
                    Click <strong>Step 2: Upload Artwork / Logo</strong> above to place your design onto this product.
                  </div>
                )}

                <canvas
                  ref={canvasRef}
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
                    maxHeight: '460px',
                    width: 'auto',
                    height: 'auto',
                    cursor: artImg ? 'grab' : 'default',
                    touchAction: 'none',
                  }}
                />
              </div>
            </div>

            {/* Right Column: Surface Material & Fabric Blending Controls */}
            <div className="col-12 col-lg-5">
              <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
                <div className="mb-3">
                  <label className="form-label small fw-bold text-body mb-1">
                    1. Surface Material Preset
                  </label>
                  <select
                    className="form-select form-select-sm"
                    value={presetId}
                    onChange={(e) => handlePresetChange(e.target.value)}
                  >
                    {SURFACE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mb-3">
                  <label className="form-label small fw-bold text-body mb-1">
                    2. Ink Compositing Mode
                  </label>
                  <select
                    className="form-select form-select-sm"
                    value={blendMode}
                    onChange={(e) => setBlendMode(e.target.value)}
                  >
                    <option value="multiply">Multiply (Best for Light / Colored Fabrics &amp; Mugs)</option>
                    <option value="source-over">Normal Opaque Ink (Best for Black Shirts / White Logos)</option>
                    <option value="overlay">Overlay (Subtle Vintage / Distressed Print)</option>
                  </select>
                </div>

                <div className="mb-3">
                  <label className="form-label small text-secondary mb-1">
                    Fabric Shadow &amp; Grain Absorption:{' '}
                    <strong className="text-body">{Math.round(shadowAbsorb * 100)}%</strong>
                  </label>
                  <input
                    type="range"
                    className="form-range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={shadowAbsorb}
                    onChange={(e) => setShadowAbsorb(Number(e.target.value))}
                  />
                </div>

                <div className="mb-3">
                  <label className="form-label small text-secondary mb-1">
                    Cloth Crease / Wrinkle Displacement:{' '}
                    <strong className="text-body">{foldWarp}px</strong>
                  </label>
                  <input
                    type="range"
                    className="form-range"
                    min="0"
                    max="16"
                    step="1"
                    value={foldWarp}
                    onChange={(e) => setFoldWarp(Number(e.target.value))}
                  />
                </div>

                <div>
                  <label className="form-label small text-secondary mb-1">
                    Ink Opacity: <strong className="text-body">{Math.round(opacity * 100)}%</strong>
                  </label>
                  <input
                    type="range"
                    className="form-range"
                    min="0.4"
                    max="1"
                    step="0.02"
                    value={opacity}
                    onChange={(e) => setOpacity(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="p-3 rounded-4 bg-body-tertiary border small text-secondary">
                <strong className="text-body d-block mb-1">
                  <i className="bi bi-lightbulb text-warning me-1"></i>Pro Tip for POD Sellers
                </strong>
                Use <strong>Multiply</strong> when placing dark designs onto white or pastel shirts, and switch to <strong>Normal Opaque Ink</strong> with <strong>45% Shadow Absorption</strong> when placing white or neon graphics onto black hoodies.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}