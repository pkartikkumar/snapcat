import React, { useState, useRef, useEffect, useCallback } from 'react';

function applyPixelationToRegion(ctx, sourceCanvas, x, y, w, h, blockSize) {
  const rx = Math.max(0, Math.floor(x));
  const ry = Math.max(0, Math.floor(y));
  const rw = Math.min(sourceCanvas.width - rx, Math.ceil(w));
  const rh = Math.min(sourceCanvas.height - ry, Math.ceil(h));
  if (rw <= 0 || rh <= 0) return;

  const cols = Math.max(1, Math.ceil(rw / blockSize));
  const rows = Math.max(1, Math.ceil(rh / blockSize));

  const tinyCanvas = document.createElement('canvas');
  tinyCanvas.width = cols;
  tinyCanvas.height = rows;
  const tCtx = tinyCanvas.getContext('2d');
  tCtx.imageSmoothingEnabled = true;
  tCtx.drawImage(sourceCanvas, rx, ry, rw, rh, 0, 0, cols, rows);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tinyCanvas, 0, 0, cols, rows, rx, ry, rw, rh);
  ctx.restore();
}

function renderSingleAction(ctx, baseCanvas, action) {
  const { tool, effect, intensity } = action;

  if (tool === 'box') {
    const x = Math.min(action.startX, action.endX);
    const y = Math.min(action.startY, action.endY);
    const w = Math.abs(action.endX - action.startX);
    const h = Math.abs(action.endY - action.startY);
    if (w < 2 || h < 2) return;

    if (effect === 'solid') {
      ctx.save();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x, y, w, h);
      ctx.restore();
    } else if (effect === 'pixelate') {
      applyPixelationToRegion(ctx, baseCanvas, x, y, w, h, intensity);
    } else {
      // Smooth Gaussian blur clipped strictly to box without edge bleed
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.filter = `blur(${intensity}px)`;
      ctx.drawImage(baseCanvas, 0, 0);
      ctx.restore();
    }
  } else if (tool === 'brush' && action.points.length > 0) {
    const r = action.brushRadius;
    // Compute bounding box of the brush stroke for fast rendering
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const pt of action.points) {
      if (pt.x - r < minX) minX = pt.x - r;
      if (pt.y - r < minY) minY = pt.y - r;
      if (pt.x + r > maxX) maxX = pt.x + r;
      if (pt.y + r > maxY) maxY = pt.y + r;
    }

    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < action.points.length; i++) {
      const pt = action.points[i];
      ctx.moveTo(pt.x + r, pt.y);
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      if (i > 0) {
        const prev = action.points[i - 1];
        const dist = Math.hypot(pt.x - prev.x, pt.y - prev.y);
        const steps = Math.ceil(dist / Math.max(2, r * 0.35));
        for (let s = 1; s < steps; s++) {
          const ix = prev.x + ((pt.x - prev.x) * s) / steps;
          const iy = prev.y + ((pt.y - prev.y) * s) / steps;
          ctx.moveTo(ix + r, iy);
          ctx.arc(ix, iy, r, 0, Math.PI * 2);
        }
      }
    }
    ctx.clip();

    if (effect === 'solid') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(minX, minY, maxX - minX, maxY - minY);
    } else if (effect === 'pixelate') {
      applyPixelationToRegion(ctx, baseCanvas, minX, minY, maxX - minX, maxY - minY, intensity);
    } else {
      ctx.filter = `blur(${intensity}px)`;
      ctx.drawImage(baseCanvas, 0, 0);
    }
    ctx.restore();
  }
}

export default function BlurImageTool() {
  const [imageObj, setImageObj] = useState(null);
  const [baseName, setBaseName] = useState('redacted-image');

  const [tool, setTool] = useState('box'); // 'box' | 'brush'
  const [effect, setEffect] = useState('blur'); // 'blur' | 'pixelate' | 'solid'
  const [intensity, setIntensity] = useState(20); // blur px or pixel block size
  const [brushSize, setBrushSize] = useState(36);

  const [actions, setActions] = useState([]);
  const [draftAction, setDraftAction] = useState(null);
  const [isPointerDown, setIsPointerDown] = useState(false);

  const baseCanvasRef = useRef(null);
  const displayCanvasRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setBaseName(file.name.replace(/\.[^/.]+$/, ''));
    setActions([]);
    setDraftAction(null);

    const img = new Image();
    img.onload = () => {
      const offscreen = document.createElement('canvas');
      offscreen.width = img.width;
      offscreen.height = img.height;
      offscreen.getContext('2d').drawImage(img, 0, 0);
      baseCanvasRef.current = offscreen;
      setImageObj(img);
    };
    img.src = URL.createObjectURL(file);
  };

  // Re-render full-res canvas whenever committed actions or active draft stroke updates
  const redrawCanvas = useCallback(() => {
    const displayCanvas = displayCanvasRef.current;
    const baseCanvas = baseCanvasRef.current;
    if (!displayCanvas || !baseCanvas) return;

    displayCanvas.width = baseCanvas.width;
    displayCanvas.height = baseCanvas.height;
    const ctx = displayCanvas.getContext('2d');

    ctx.drawImage(baseCanvas, 0, 0);

    for (const act of actions) {
      renderSingleAction(ctx, baseCanvas, act);
    }

    if (draftAction) {
      renderSingleAction(ctx, baseCanvas, draftAction);

      // Draw crisp orange selection outline while dragging a box
      if (draftAction.tool === 'box') {
        const x = Math.min(draftAction.startX, draftAction.endX);
        const y = Math.min(draftAction.startY, draftAction.endY);
        const w = Math.abs(draftAction.endX - draftAction.startX);
        const h = Math.abs(draftAction.endY - draftAction.startY);
        ctx.save();
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = Math.max(2, Math.round(baseCanvas.width / 400));
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(x, y, w, h);
        ctx.restore();
      }
    }
  }, [actions, draftAction]);

  useEffect(() => {
    if (imageObj) {
      redrawCanvas();
    }
  }, [imageObj, redrawCanvas]);

  const getCanvasCoords = (e) => {
    const canvas = displayCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
      scaleFactor: canvas.width / rect.width,
    };
  };

  const handlePointerDown = (e) => {
    if (!displayCanvasRef.current) return;
    const { x, y, scaleFactor } = getCanvasCoords(e);
    setIsPointerDown(true);

    if (tool === 'box') {
      setDraftAction({
        tool: 'box',
        effect,
        intensity,
        startX: x,
        startY: y,
        endX: x,
        endY: y,
      });
    } else {
      setDraftAction({
        tool: 'brush',
        effect,
        intensity,
        brushRadius: (brushSize * scaleFactor) / 2,
        points: [{ x, y }],
      });
    }
  };

  const handlePointerMove = (e) => {
    if (!isPointerDown || !draftAction) return;
    const { x, y } = getCanvasCoords(e);

    if (draftAction.tool === 'box') {
      setDraftAction((prev) => ({ ...prev, endX: x, endY: y }));
    } else {
      setDraftAction((prev) => ({
        ...prev,
        points: [...prev.points, { x, y }],
      }));
    }
  };

  const commitDraft = useCallback(() => {
    if (!isPointerDown) return;
    setIsPointerDown(false);
    if (draftAction) {
      const isValidBox =
        draftAction.tool === 'box' &&
        Math.abs(draftAction.endX - draftAction.startX) >= 3 &&
        Math.abs(draftAction.endY - draftAction.startY) >= 3;
      const isValidBrush = draftAction.tool === 'brush' && draftAction.points.length > 0;

      if (isValidBox || isValidBrush) {
        setActions((prev) => [...prev, draftAction]);
      }
      setDraftAction(null);
    }
  }, [isPointerDown, draftAction]);

  useEffect(() => {
    window.addEventListener('mouseup', commitDraft);
    window.addEventListener('touchend', commitDraft);
    return () => {
      window.removeEventListener('mouseup', commitDraft);
      window.removeEventListener('touchend', commitDraft);
    };
  }, [commitDraft]);

  const handleDownload = (mimeType, ext) => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return;
    canvas.toBlob(
      (blob) => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `${baseName}-blurred.${ext}`;
        link.click();
      },
      mimeType,
      mimeType === 'image/jpeg' ? 0.94 : undefined
    );
  };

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
          <i className="bi bi-eye-slash-fill fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select Image to Blur Faces or Redact Sensitive Info</h2>
          <p className="text-secondary small mb-0">
            Blur faces, pixelate phone numbers, or blackout sensitive IDs on screenshots 100% locally in your browser.
          </p>
        </label>
      ) : (
        <div>
          {/* Top Control Bar */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-3 pb-3 border-bottom">
            <div className="d-flex flex-wrap align-items-center gap-2">
              {/* Selection Shape */}
              <div className="btn-group btn-group-sm" role="group" aria-label="Selection Shape">
                <button
                  type="button"
                  onClick={() => setTool('box')}
                  className={`btn ${
                    tool === 'box' ? 'btn-snapcat text-white fw-semibold' : 'btn-outline-secondary'
                  }`}
                >
                  <i className="bi bi-bounding-box me-1"></i>Box Select
                </button>
                <button
                  type="button"
                  onClick={() => setTool('brush')}
                  className={`btn ${
                    tool === 'brush' ? 'btn-snapcat text-white fw-semibold' : 'btn-outline-secondary'
                  }`}
                >
                  <i className="bi bi-brush-fill me-1"></i>Brush
                </button>
              </div>

              {/* Redaction Style */}
              <div className="btn-group btn-group-sm" role="group" aria-label="Redaction Effect">
                <button
                  type="button"
                  onClick={() => setEffect('blur')}
                  className={`btn ${
                    effect === 'blur' ? 'btn-dark fw-semibold' : 'btn-outline-secondary'
                  }`}
                >
                  Blur
                </button>
                <button
                  type="button"
                  onClick={() => setEffect('pixelate')}
                  className={`btn ${
                    effect === 'pixelate' ? 'btn-dark fw-semibold' : 'btn-outline-secondary'
                  }`}
                >
                  Pixelate
                </button>
                <button
                  type="button"
                  onClick={() => setEffect('solid')}
                  className={`btn ${
                    effect === 'solid' ? 'btn-dark fw-semibold' : 'btn-outline-secondary'
                  }`}
                >
                  Blackout
                </button>
              </div>
            </div>

            {/* Undo / Reset / Change Image */}
            <div className="d-flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                onClick={() => setActions((prev) => prev.slice(0, -1))}
                disabled={actions.length === 0}
              >
                <i className="bi bi-arrow-counterclockwise me-1"></i>Undo ({actions.length})
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                onClick={() => setActions([])}
                disabled={actions.length === 0}
              >
                Reset
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                onClick={() => {
                  setImageObj(null);
                  setActions([]);
                }}
              >
                New Photo
              </button>
            </div>
          </div>

          {/* Sliders Row */}
          <div className="row g-3 align-items-center mb-3">
            {effect !== 'solid' && (
              <div className="col-12 col-sm-6">
                <label className="form-label small text-secondary mb-1">
                  {effect === 'blur' ? 'Blur Strength' : 'Pixel Block Size'}:{' '}
                  <strong className="text-body">{intensity}px</strong>
                </label>
                <input
                  type="range"
                  className="form-range"
                  min={effect === 'blur' ? 6 : 8}
                  max={effect === 'blur' ? 48 : 56}
                  step="2"
                  value={intensity}
                  onChange={(e) => setIntensity(Number(e.target.value))}
                />
              </div>
            )}

            {tool === 'brush' && (
              <div className="col-12 col-sm-6">
                <label className="form-label small text-secondary mb-1">
                  Brush Size: <strong className="text-body">{brushSize}px</strong>
                </label>
                <input
                  type="range"
                  className="form-range"
                  min="12"
                  max="100"
                  step="2"
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                />
              </div>
            )}
          </div>

          {/* Interactive Canvas Area */}
          <div className="text-center bg-body-tertiary p-3 rounded-4 border overflow-auto mb-3">
            <p className="small text-secondary mb-2">
              {tool === 'box'
                ? 'Click and drag a rectangle over any face, phone number, or ID to censor it.'
                : 'Paint with the brush over any face or area you want to blur or pixelate.'}
            </p>
            <div className="d-inline-block" style={{ maxWidth: '100%' }}>
              <canvas
                ref={displayCanvasRef}
                onMouseDown={handlePointerDown}
                onMouseMove={handlePointerMove}
                onTouchStart={handlePointerDown}
                onTouchMove={handlePointerMove}
                className="rounded-3 shadow-sm d-block"
                style={{
                  maxWidth: '100%',
                  maxHeight: '500px',
                  height: 'auto',
                  cursor: 'crosshair',
                  touchAction: 'none',
                }}
              />
            </div>
          </div>

          {/* Download Buttons */}
          <div className="d-flex flex-wrap justify-content-center gap-2">
            <button
              type="button"
              className="btn btn-success rounded-pill px-4 py-2 fw-semibold"
              onClick={() => handleDownload('image/png', 'png')}
            >
              <i className="bi bi-download me-2"></i>Download Redacted PNG
            </button>
            <button
              type="button"
              className="btn btn-outline-success rounded-pill px-4 py-2 fw-semibold"
              onClick={() => handleDownload('image/jpeg', 'jpg')}
            >
              <i className="bi bi-download me-2"></i>Download JPG
            </button>
          </div>
        </div>
      )}
    </div>
  );
}