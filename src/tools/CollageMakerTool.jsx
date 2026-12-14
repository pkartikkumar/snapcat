import React, { useState, useRef, useEffect, useCallback } from 'react';

const LAYOUTS = [
  {
    id: '2-cols',
    label: '2 Photos — Side by Side',
    slots: [
      { x: 0, y: 0, w: 0.5, h: 1 },
      { x: 0.5, y: 0, w: 0.5, h: 1 },
    ],
  },
  {
    id: '2-rows',
    label: '2 Photos — Top & Bottom',
    slots: [
      { x: 0, y: 0, w: 1, h: 0.5 },
      { x: 0, y: 0.5, w: 1, h: 0.5 },
    ],
  },
  {
    id: '3-hero-left',
    label: '3 Photos — Hero Left + 2 Right',
    slots: [
      { x: 0, y: 0, w: 0.55, h: 1 },
      { x: 0.55, y: 0, w: 0.45, h: 0.5 },
      { x: 0.55, y: 0.5, w: 0.45, h: 0.5 },
    ],
  },
  {
    id: '3-cols',
    label: '3 Photos — 3 Vertical Columns',
    slots: [
      { x: 0, y: 0, w: 1 / 3, h: 1 },
      { x: 1 / 3, y: 0, w: 1 / 3, h: 1 },
      { x: 2 / 3, y: 0, w: 1 / 3, h: 1 },
    ],
  },
  {
    id: '4-grid',
    label: '4 Photos — 2×2 Classic Grid',
    slots: [
      { x: 0, y: 0, w: 0.5, h: 0.5 },
      { x: 0.5, y: 0, w: 0.5, h: 0.5 },
      { x: 0, y: 0.5, w: 0.5, h: 0.5 },
      { x: 0.5, y: 0.5, w: 0.5, h: 0.5 },
    ],
  },
  {
    id: '4-hero-top',
    label: '4 Photos — Hero Top + 3 Bottom',
    slots: [
      { x: 0, y: 0, w: 1, h: 0.6 },
      { x: 0, y: 0.6, w: 1 / 3, h: 0.4 },
      { x: 1 / 3, y: 0.6, w: 1 / 3, h: 0.4 },
      { x: 2 / 3, y: 0.6, w: 1 / 3, h: 0.4 },
    ],
  },
  {
    id: '6-grid',
    label: '6 Photos — 3×2 Grid',
    slots: [
      { x: 0, y: 0, w: 1 / 3, h: 0.5 },
      { x: 1 / 3, y: 0, w: 1 / 3, h: 0.5 },
      { x: 2 / 3, y: 0, w: 1 / 3, h: 0.5 },
      { x: 0, y: 0.5, w: 1 / 3, h: 0.5 },
      { x: 1 / 3, y: 0.5, w: 1 / 3, h: 0.5 },
      { x: 2 / 3, y: 0.5, w: 1 / 3, h: 0.5 },
    ],
  },
  {
    id: '9-grid',
    label: '9 Photos — 3×3 Grid',
    slots: Array.from({ length: 9 }, (_, idx) => ({
      x: (idx % 3) / 3,
      y: Math.floor(idx / 3) / 3,
      w: 1 / 3,
      h: 1 / 3,
    })),
  },
];

const ASPECT_PRESETS = [
  { id: '1:1', label: '1:1 Square (1200×1200)', width: 1200, height: 1200 },
  { id: '4:5', label: '4:5 Portrait / Instagram (1080×1350)', width: 1080, height: 1350 },
  { id: '16:9', label: '16:9 Landscape / Thumbnail (1600×900)', width: 1600, height: 900 },
  { id: '9:16', label: '9:16 Story / Reel (1080×1920)', width: 1080, height: 1920 },
];

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export default function CollageMakerTool() {
  const [images, setImages] = useState([]); // Array of { id, name, img }
  const [layoutId, setLayoutId] = useState('4-grid');
  const [aspectId, setAspectId] = useState('1:1');
  const [gap, setGap] = useState(16);
  const [cornerRadius, setCornerRadius] = useState(12);
  const [bgColor, setBgColor] = useState('#ffffff');

  const canvasRef = useRef(null);
  const slotFileInputRef = useRef(null);
  const [targetSlotIdx, setTargetSlotIdx] = useState(null);

  const activeLayout = LAYOUTS.find((l) => l.id === layoutId) || LAYOUTS[0];
  const activeAspect = ASPECT_PRESETS.find((a) => a.id === aspectId) || ASPECT_PRESETS[0];

  const loadFilesAsImages = async (fileList) => {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return [];

    const loaded = await Promise.all(
      files.map(
        (file) =>
          new Promise((resolve) => {
            const img = new Image();
            img.onload = () =>
              resolve({
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                name: file.name,
                img,
              });
            img.src = URL.createObjectURL(file);
          })
      )
    );
    return loaded;
  };

  const handleInitialUpload = async (e) => {
    const loaded = await loadFilesAsImages(e.target.files);
    if (loaded.length === 0) return;

    setImages(loaded);

    // Auto-pick a matching layout based on photo count
    if (loaded.length === 2) setLayoutId('2-cols');
    else if (loaded.length === 3) setLayoutId('3-hero-left');
    else if (loaded.length === 4) setLayoutId('4-grid');
    else if (loaded.length >= 7) setLayoutId('9-grid');
    else if (loaded.length >= 5) setLayoutId('6-grid');
  };

  const handleAddMorePhotos = async (e) => {
    const loaded = await loadFilesAsImages(e.target.files);
    if (loaded.length === 0) return;
    setImages((prev) => [...prev, ...loaded]);
  };

  const handleSlotReplaceChange = async (e) => {
    const loaded = await loadFilesAsImages(e.target.files);
    if (loaded.length === 0 || targetSlotIdx === null) return;

    setImages((prev) => {
      const next = [...prev];
      next[targetSlotIdx] = loaded[0];
      return next;
    });
    setTargetSlotIdx(null);
  };

  const renderCollage = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const { width, height } = activeAspect;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    // Fill outer background & gutters
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, width, height);

    const innerW = width - gap;
    const innerH = height - gap;

    activeLayout.slots.forEach((slot, idx) => {
      const sx = gap + slot.x * innerW;
      const sy = gap + slot.y * innerH;
      const sw = slot.w * innerW - gap;
      const sh = slot.h * innerH - gap;

      if (sw <= 2 || sh <= 2) return;

      ctx.save();
      drawRoundedRectPath(ctx, sx, sy, sw, sh, cornerRadius);
      ctx.clip();

      const item = images[idx];
      if (item && item.img) {
        // Cover-fit image cleanly inside slot
        const scale = Math.max(sw / item.img.width, sh / item.img.height);
        const drawW = item.img.width * scale;
        const drawH = item.img.height * scale;
        const drawX = sx + (sw - drawW) / 2;
        const drawY = sy + (sh - drawH) / 2;
        ctx.drawImage(item.img, drawX, drawY, drawW, drawH);
      } else {
        // Placeholder slot
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(sx, sy, sw, sh);
        ctx.fillStyle = '#64748b';
        ctx.font = '600 22px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`Slot ${idx + 1} (Click to Add)`, sx + sw / 2, sy + sh / 2);
      }

      ctx.restore();
    });
  }, [images, activeLayout, activeAspect, gap, cornerRadius, bgColor]);

  useEffect(() => {
    if (images.length > 0) {
      renderCollage();
    }
  }, [images, renderCollage]);

  const handleCanvasClick = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const normX = (e.clientX - rect.left) / rect.width;
    const normY = (e.clientY - rect.top) / rect.height;

    const clickedIdx = activeLayout.slots.findIndex(
      (s) => normX >= s.x && normX <= s.x + s.w && normY >= s.y && normY <= s.y + s.h
    );

    if (clickedIdx !== -1) {
      setTargetSlotIdx(clickedIdx);
      slotFileInputRef.current?.click();
    }
  };

  const handleShuffle = () => {
    setImages((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
  };

  const handleDownload = (mimeType, ext) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob(
      (blob) => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `snapcat-collage-${activeLayout.id}.${ext}`;
        link.click();
      },
      mimeType,
      mimeType === 'image/jpeg' ? 0.94 : undefined
    );
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      <input
        ref={slotFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="d-none"
        onChange={handleSlotReplaceChange}
      />

      {images.length === 0 ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: 'var(--primary-orange)' }}
        >
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="d-none"
            onChange={handleInitialUpload}
          />
          <i className="bi bi-grid-1x2-fill fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select 2 to 9 Photos to Create a Collage</h2>
          <p className="text-secondary small mb-0">
            Combine photos into Before &amp; After splits, 2×2 grids, or 3×3 Instagram layouts with custom borders and spacing locally in your browser.
          </p>
        </label>
      ) : (
        <div>
          {/* Top Bar */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              Loaded <strong className="text-body">{images.length}</strong> photo{images.length === 1 ? '' : 's'} • Click any grid cell to replace that photo
            </div>
            <div className="d-flex flex-wrap gap-2">
              <label className="btn btn-sm btn-outline-primary rounded-pill px-3 mb-0" style={{ cursor: 'pointer' }}>
                <i className="bi bi-plus-lg me-1"></i>Add Photos
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  className="d-none"
                  onChange={handleAddMorePhotos}
                />
              </label>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                onClick={handleShuffle}
                disabled={images.length < 2}
              >
                <i className="bi bi-shuffle me-1"></i>Shuffle
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                onClick={() => setImages([])}
              >
                Clear All
              </button>
            </div>
          </div>

          <div className="row g-4 align-items-start">
            {/* Left Column: Live Collage Canvas */}
            <div className="col-12 col-md-7 text-center">
              <div className="p-3 rounded-4 bg-body-tertiary border">
                <canvas
                  ref={canvasRef}
                  onClick={handleCanvasClick}
                  title="Click any photo cell to replace it"
                  className="rounded-3 shadow-sm d-inline-block"
                  style={{
                    maxWidth: '100%',
                    maxHeight: '460px',
                    width: 'auto',
                    height: 'auto',
                    cursor: 'pointer',
                  }}
                />
              </div>
            </div>

            {/* Right Column: Layout, Aspect Ratio, Spacing & Export */}
            <div className="col-12 col-md-5">
              <div className="mb-3">
                <label className="form-label small fw-bold text-body mb-1">1. Grid Layout</label>
                <select
                  className="form-select form-select-sm"
                  value={layoutId}
                  onChange={(e) => setLayoutId(e.target.value)}
                >
                  {LAYOUTS.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mb-3">
                <label className="form-label small fw-bold text-body mb-1">2. Canvas Aspect Ratio</label>
                <select
                  className="form-select form-select-sm"
                  value={aspectId}
                  onChange={(e) => setAspectId(e.target.value)}
                >
                  {ASPECT_PRESETS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mb-3">
                <label className="form-label small text-secondary mb-1">
                  Grid Spacing / Border: <strong className="text-body">{gap}px</strong>
                </label>
                <input
                  type="range"
                  className="form-range"
                  min="0"
                  max="48"
                  step="2"
                  value={gap}
                  onChange={(e) => setGap(Number(e.target.value))}
                />
              </div>

              <div className="mb-3">
                <label className="form-label small text-secondary mb-1">
                  Rounded Corners: <strong className="text-body">{cornerRadius}px</strong>
                </label>
                <input
                  type="range"
                  className="form-range"
                  min="0"
                  max="48"
                  step="2"
                  value={cornerRadius}
                  onChange={(e) => setCornerRadius(Number(e.target.value))}
                />
              </div>

              <div className="mb-4">
                <label className="form-label small fw-bold text-body d-block mb-2">
                  Frame Background Color
                </label>
                <div className="d-flex align-items-center gap-2">
                  {[
                    { label: 'Pure White', hex: '#ffffff' },
                    { label: 'Dark Slate', hex: '#0f172a' },
                    { label: 'Soft Gray', hex: '#e2e8f0' },
                    { label: 'Warm Cream', hex: '#fef3c7' },
                    { label: 'SnapCat Orange', hex: '#f97316' },
                  ].map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => setBgColor(c.hex)}
                      title={c.label}
                      className="rounded-circle border"
                      style={{
                        width: '28px',
                        height: '28px',
                        backgroundColor: c.hex,
                        outline: bgColor === c.hex ? '2px solid var(--primary-orange)' : 'none',
                        outlineOffset: '2px',
                      }}
                    />
                  ))}
                </div>
              </div>

              <div className="d-grid gap-2">
                <button
                  type="button"
                  className="btn btn-snapcat rounded-pill py-2 fw-semibold"
                  onClick={() => handleDownload('image/png', 'png')}
                >
                  <i className="bi bi-download me-2"></i>Download Collage (PNG)
                </button>
                <button
                  type="button"
                  className="btn btn-outline-success rounded-pill py-2 fw-semibold"
                  onClick={() => handleDownload('image/jpeg', 'jpg')}
                >
                  <i className="bi bi-download me-2"></i>Download Collage (JPG)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}