import React, { useState, useRef, useEffect, useCallback } from 'react';
import { removeBackground } from '@imgly/background-removal';

const PRESETS = [
  {
    id: 'indian-passport',
    label: 'Indian Passport / Visa (35×45 mm)',
    width: 413,
    height: 531,
    defaultMaxKb: 0,
    hint: '35×45 mm at 300 DPI (413×531 px)',
  },
  {
    id: 'upsc-ssc',
    label: 'UPSC / SSC / PSC Photo (3.5×4.5 cm)',
    width: 350,
    height: 450,
    defaultMaxKb: 50,
    hint: '350×450 px • Typically 20 KB – 50 KB',
  },
  {
    id: 'ibps-bank',
    label: 'IBPS / SBI Bank Exam (200×230 px)',
    width: 200,
    height: 230,
    defaultMaxKb: 50,
    hint: '200×230 px • Typically 20 KB – 50 KB',
  },
  {
    id: 'us-visa',
    label: 'US Visa / OCI / 2×2 Inch (600×600 px)',
    width: 600,
    height: 600,
    defaultMaxKb: 240,
    hint: '2×2 inch (51×51 mm) square at 300 DPI',
  },
  {
    id: 'pan-photo',
    label: 'PAN Card Photo (213×213 px)',
    width: 213,
    height: 213,
    defaultMaxKb: 30,
    hint: '213×213 px • Under 30 KB',
  },
  {
    id: 'exam-signature',
    label: 'Exam Signature Strip (140×60 px)',
    width: 140,
    height: 60,
    defaultMaxKb: 20,
    hint: '140×60 px • Typically 10 KB – 20 KB',
  },
  {
    id: 'custom',
    label: 'Custom Dimensions (px)',
    width: 400,
    height: 500,
    defaultMaxKb: 50,
    hint: 'Enter custom width and height in pixels',
  },
];

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

// Binary-search JPEG compression to hit <= targetKb cleanly
async function canvasToTargetJpegBlob(canvas, targetKb) {
  const toBlob = (q) =>
    new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', q));

  if (!targetKb || targetKb <= 0) {
    return await toBlob(0.95);
  }

  const maxBytes = targetKb * 1024;
  const highBlob = await toBlob(0.95);
  if (highBlob.size <= maxBytes) return highBlob;

  let low = 0.08;
  let high = 0.94;
  let bestBlob = await toBlob(low);

  for (let i = 0; i < 8; i++) {
    const mid = (low + high) / 2;
    const candidate = await toBlob(mid);
    if (candidate.size <= maxBytes) {
      bestBlob = candidate;
      low = mid;
    } else {
      high = mid;
    }
  }

  return bestBlob;
}

export default function PassportPhotoTool() {
  const [sourceFile, setSourceFile] = useState(null);
  const [originalImg, setOriginalImg] = useState(null);
  const [cutoutImg, setCutoutImg] = useState(null);
  const [useCutout, setUseCutout] = useState(false);
  const [removingBg, setRemovingBg] = useState(false);
  const [bgError, setBgError] = useState('');

  const [baseName, setBaseName] = useState('passport-photo');
  const [presetId, setPresetId] = useState('indian-passport');
  const [customW, setCustomW] = useState(413);
  const [customH, setCustomH] = useState(531);
  const [targetKb, setTargetKb] = useState(0);
  const [bgColor, setBgColor] = useState('#ffffff');

  // Pan & Zoom state
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });

  // Optional Name & Date of Photo (DOP) strip
  const [showDopStrip, setShowDopStrip] = useState(false);
  const [applicantName, setApplicantName] = useState('');
  const [photoDate, setPhotoDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Border option
  const [addBorder, setAddBorder] = useState(true);

  const [generating, setGenerating] = useState(false);
  const [singleResult, setSingleResult] = useState(null);
  const [sheetResult, setSheetResult] = useState(null);

  const editorCanvasRef = useRef(null);

  const activeImg = useCutout && cutoutImg ? cutoutImg : originalImg;
  const activePreset = PRESETS.find((p) => p.id === presetId) || PRESETS[0];
  const outWidth = presetId === 'custom' ? Math.max(40, Number(customW) || 400) : activePreset.width;
  const outHeight = presetId === 'custom' ? Math.max(40, Number(customH) || 500) : activePreset.height;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSourceFile(file);
    setBaseName(file.name.replace(/\.[^/.]+$/, ''));
    setCutoutImg(null);
    setUseCutout(false);
    setBgError('');
    setSingleResult(null);
    setSheetResult(null);

    const img = new Image();
    img.onload = () => {
      setOriginalImg(img);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    };
    img.src = URL.createObjectURL(file);
  };

  const handleRemoveBg = async () => {
    if (!sourceFile) return;

    // If already computed for this photo, toggle back on immediately
    if (cutoutImg) {
      setUseCutout(true);
      setSingleResult(null);
      setSheetResult(null);
      return;
    }

    setRemovingBg(true);
    setBgError('');

    try {
      const transparentBlob = await removeBackground(sourceFile);
      const cutoutUrl = URL.createObjectURL(transparentBlob);

      await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          setCutoutImg(img);
          setUseCutout(true);
          resolve();
        };
        img.onerror = reject;
        img.src = cutoutUrl;
      });

      setSingleResult(null);
      setSheetResult(null);
    } catch (err) {
      console.error(err);
      setBgError(`Background removal failed: ${err?.message || 'Unable to run AI model in browser.'}`);
    } finally {
      setRemovingBg(false);
    }
  };

  const handlePresetChange = (newId) => {
    setPresetId(newId);
    const found = PRESETS.find((p) => p.id === newId);
    if (found) {
      setTargetKb(found.defaultMaxKb);
      if (newId === 'exam-signature') {
        setShowDopStrip(false);
      }
    }
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setSingleResult(null);
    setSheetResult(null);
  };

  // Core renderer that draws the framed photo at exact target pixel dimensions
  const renderOutputCanvas = useCallback(() => {
    if (!activeImg) return null;

    const canvas = document.createElement('canvas');
    canvas.width = outWidth;
    canvas.height = outHeight;
    const ctx = canvas.getContext('2d');

    // 1. Solid background fill (shows behind transparent cutout or outer edges)
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, outWidth, outHeight);

    // 2. Reserve bottom strip height if Name/DOP is enabled
    const stripHeight = showDopStrip ? Math.max(26, Math.round(outHeight * 0.13)) : 0;
    const photoAreaH = outHeight - stripHeight;

    // 3. Cover-fit + user zoom & pan
    const baseScale = Math.max(outWidth / activeImg.width, photoAreaH / activeImg.height);
    const finalScale = baseScale * zoom;
    const drawW = activeImg.width * finalScale;
    const drawH = activeImg.height * finalScale;

    const drawX = (outWidth - drawW) / 2 + offset.x;
    const drawY = (photoAreaH - drawH) / 2 + offset.y;

    ctx.drawImage(activeImg, drawX, drawY, drawW, drawH);

    // 4. Optional Name & Date of Photo strip
    if (showDopStrip) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, photoAreaH, outWidth, stripHeight);

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, photoAreaH);
      ctx.lineTo(outWidth, photoAreaH);
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const formattedDate = photoDate ? photoDate.split('-').reverse().join('/') : '';
      const hasName = applicantName.trim().length > 0;

      if (hasName && formattedDate) {
        const fontPx = Math.max(9, Math.min(18, Math.floor(stripHeight * 0.36)));
        ctx.font = `700 ${fontPx}px Arial, sans-serif`;
        ctx.fillText(
          applicantName.trim().toUpperCase(),
          outWidth / 2,
          photoAreaH + stripHeight * 0.32,
          outWidth - 10
        );
        ctx.font = `600 ${Math.max(8, fontPx - 1)}px Arial, sans-serif`;
        ctx.fillText(
          `DOP: ${formattedDate}`,
          outWidth / 2,
          photoAreaH + stripHeight * 0.72,
          outWidth - 10
        );
      } else {
        const label = hasName ? applicantName.trim().toUpperCase() : `DOP: ${formattedDate}`;
        const fontPx = Math.max(10, Math.min(20, Math.floor(stripHeight * 0.48)));
        ctx.font = `700 ${fontPx}px Arial, sans-serif`;
        ctx.fillText(label, outWidth / 2, photoAreaH + stripHeight / 2, outWidth - 10);
      }
    }

    // 5. Optional crisp 1px border
    if (addBorder) {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = Math.max(1, Math.round(outWidth / 300));
      ctx.strokeRect(0, 0, outWidth, outHeight);
    }

    return canvas;
  }, [activeImg, outWidth, outHeight, bgColor, zoom, offset, showDopStrip, applicantName, photoDate, addBorder]);

  // Update interactive preview canvas whenever settings change
  useEffect(() => {
    const previewCanvas = editorCanvasRef.current;
    if (!previewCanvas || !activeImg) return;

    const rendered = renderOutputCanvas();
    if (!rendered) return;

    previewCanvas.width = outWidth;
    previewCanvas.height = outHeight;
    const ctx = previewCanvas.getContext('2d');
    ctx.drawImage(rendered, 0, 0);

    // Draw subtle head/shoulder positioning guide on interactive preview only
    if (presetId !== 'exam-signature') {
      ctx.save();
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.55)';
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = Math.max(1.5, outWidth / 220);
      ctx.beginPath();
      ctx.ellipse(
        outWidth / 2,
        outHeight * 0.41,
        outWidth * 0.26,
        outHeight * 0.27,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();
    }
  }, [activeImg, outWidth, outHeight, presetId, renderOutputCanvas]);

  const handlePointerDown = (e) => {
    setDragging(true);
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    dragStartRef.current = { x: clientX - offset.x, y: clientY - offset.y };
  };

  const handlePointerMove = (e) => {
    if (!dragging) return;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    setOffset({
      x: clientX - dragStartRef.current.x,
      y: clientY - dragStartRef.current.y,
    });
    setSingleResult(null);
    setSheetResult(null);
  };

  useEffect(() => {
    const stop = () => setDragging(false);
    window.addEventListener('mouseup', stop);
    window.addEventListener('touchend', stop);
    return () => {
      window.removeEventListener('mouseup', stop);
      window.removeEventListener('touchend', stop);
    };
  }, []);

  const handleGenerate = async () => {
    const cleanCanvas = renderOutputCanvas();
    if (!cleanCanvas) return;

    setGenerating(true);
    try {
      // 1. Single Passport / Exam JPEG at target KB
      const singleBlob = await canvasToTargetJpegBlob(cleanCanvas, Number(targetKb));

      // 2. Printable 4x6 inch sheet (1800 x 1200 px at 300 DPI) with 8 copies (2 rows x 4 cols)
      const sheetCanvas = document.createElement('canvas');
      sheetCanvas.width = 1800;
      sheetCanvas.height = 1200;
      const sCtx = sheetCanvas.getContext('2d');
      sCtx.fillStyle = '#ffffff';
      sCtx.fillRect(0, 0, sheetCanvas.width, sheetCanvas.height);

      const cols = 4;
      const rows = 2;
      const cellW = Math.floor(sheetCanvas.width / cols);
      const cellH = Math.floor(sheetCanvas.height / rows);
      const pad = 22;

      const scaleFit = Math.min((cellW - pad * 2) / outWidth, (cellH - pad * 2) / outHeight);
      const itemW = Math.round(outWidth * scaleFit);
      const itemH = Math.round(outHeight * scaleFit);

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * cellW + Math.round((cellW - itemW) / 2);
          const y = r * cellH + Math.round((cellH - itemH) / 2);
          sCtx.drawImage(cleanCanvas, x, y, itemW, itemH);

          // Light dashed cut guide around each photo
          sCtx.strokeStyle = '#cbd5e1';
          sCtx.setLineDash([6, 6]);
          sCtx.lineWidth = 1;
          sCtx.strokeRect(x - 6, y - 6, itemW + 12, itemH + 12);
          sCtx.setLineDash([]);
        }
      }

      const sheetBlob = await new Promise((resolve) =>
        sheetCanvas.toBlob(resolve, 'image/jpeg', 0.95)
      );

      setSingleResult({
        url: URL.createObjectURL(singleBlob),
        name: `${baseName}-${outWidth}x${outHeight}.jpg`,
        size: singleBlob.size,
      });

      setSheetResult({
        url: URL.createObjectURL(sheetBlob),
        name: `${baseName}-4x6-print-sheet-8copies.jpg`,
        size: sheetBlob.size,
      });
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!originalImg ? (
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
          <i className="bi bi-person-bounding-box fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select Photo for Passport, Visa or Exam Form</h2>
          <p className="text-secondary small mb-0">
            Remove background with AI, crop to Indian Passport (35×45mm), UPSC/SSC, IBPS, or US Visa sizes, compress to exact KB, and download a 4×6" print sheet locally.
          </p>
        </label>
      ) : (
        <div>
          {/* Top Bar */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              Output Size: <strong className="text-body">{outWidth} × {outHeight} px</strong> •{' '}
              <span>{activePreset.hint}</span>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3"
              onClick={() => {
                setOriginalImg(null);
                setCutoutImg(null);
                setSourceFile(null);
                setSingleResult(null);
                setSheetResult(null);
                setBgError('');
              }}
              disabled={removingBg}
            >
              Change Photo
            </button>
          </div>

          <div className="row g-4 align-items-start">
            {/* Left Column: Interactive Framing Preview + AI Background Removal */}
            <div className="col-12 col-md-5 text-center">
              <div className="p-3 rounded-4 bg-body-tertiary border">
                <div className="small text-secondary mb-2">
                  Drag image to center face inside oval guide
                </div>
                <div className="d-inline-block shadow-sm rounded-2 overflow-hidden bg-white">
                  <canvas
                    ref={editorCanvasRef}
                    onMouseDown={handlePointerDown}
                    onMouseMove={handlePointerMove}
                    onTouchStart={handlePointerDown}
                    onTouchMove={handlePointerMove}
                    style={{
                      maxWidth: '100%',
                      maxHeight: '340px',
                      width: 'auto',
                      height: 'auto',
                      cursor: dragging ? 'grabbing' : 'grab',
                      touchAction: 'none',
                      display: 'block',
                    }}
                  />
                </div>

                {/* One-Click AI Background Removal Controls */}
                <div className="mt-3 d-flex flex-wrap justify-content-center gap-2">
                  {!useCutout ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-primary rounded-pill px-3 fw-semibold"
                      onClick={handleRemoveBg}
                      disabled={removingBg}
                    >
                      <i className="bi bi-stars me-1"></i>
                      {removingBg ? 'Removing Background (AI)...' : 'Remove Background (AI)'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                      onClick={() => {
                        setUseCutout(false);
                        setSingleResult(null);
                      }}
                    >
                      <i className="bi bi-arrow-counterclockwise me-1"></i>Restore Original BG
                    </button>
                  )}
                </div>

                {bgError && (
                  <div className="alert alert-danger small py-2 px-3 mt-2 mb-0 text-start">
                    {bgError}
                  </div>
                )}

                {/* Zoom Slider */}
                <div className="mt-3 px-2">
                  <div className="d-flex justify-content-between small text-secondary mb-1">
                    <span>Zoom: {Math.round(zoom * 100)}%</span>
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 text-decoration-none"
                      onClick={() => {
                        setZoom(1);
                        setOffset({ x: 0, y: 0 });
                      }}
                    >
                      Reset Position
                    </button>
                  </div>
                  <input
                    type="range"
                    className="form-range"
                    min="0.5"
                    max="3.0"
                    step="0.05"
                    value={zoom}
                    onChange={(e) => {
                      setZoom(Number(e.target.value));
                      setSingleResult(null);
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Right Column: Exam / Passport Controls */}
            <div className="col-12 col-md-7">
              <div className="mb-3">
                <label className="form-label small fw-bold text-body">
                  1. Select Document / Exam Preset
                </label>
                <select
                  className="form-select"
                  value={presetId}
                  onChange={(e) => handlePresetChange(e.target.value)}
                >
                  {PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              {presetId === 'custom' && (
                <div className="row g-2 mb-3">
                  <div className="col-6">
                    <label className="form-label small text-secondary mb-1">Width (px)</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      min="40"
                      max="3000"
                      value={customW}
                      onChange={(e) => setCustomW(e.target.value)}
                    />
                  </div>
                  <div className="col-6">
                    <label className="form-label small text-secondary mb-1">Height (px)</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      min="40"
                      max="3000"
                      value={customH}
                      onChange={(e) => setCustomH(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="row g-3 mb-3">
                <div className="col-12 col-sm-6">
                  <label className="form-label small fw-bold text-body">
                    2. Target File Size Limit
                  </label>
                  <select
                    className="form-select form-select-sm"
                    value={targetKb}
                    onChange={(e) => {
                      setTargetKb(Number(e.target.value));
                      setSingleResult(null);
                    }}
                  >
                    <option value={0}>Max Quality (No KB Limit)</option>
                    <option value={20}>Under 20 KB (SSC / Signature)</option>
                    <option value={30}>Under 30 KB (PAN Card)</option>
                    <option value={50}>Under 50 KB (UPSC / IBPS / Govt)</option>
                    <option value={100}>Under 100 KB</option>
                    <option value={240}>Under 240 KB (US Visa)</option>
                  </select>
                </div>

                <div className="col-12 col-sm-6">
                  <label className="form-label small fw-bold text-body d-block">
                    3. Background Fill Color
                  </label>
                  <div className="d-flex align-items-center gap-2">
                    {[
                      { label: 'Pure White', hex: '#ffffff' },
                      { label: 'Off-White', hex: '#f8fafc' },
                      { label: 'Passport Light Blue', hex: '#dbeafe' },
                      { label: 'Soft Gray', hex: '#e2e8f0' },
                    ].map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => {
                          setBgColor(c.hex);
                          setSingleResult(null);
                        }}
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
              </div>

              {/* Name & Date of Photo (DOP) Strip */}
              <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
                <div className="form-check form-switch">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="dopSwitch"
                    checked={showDopStrip}
                    onChange={(e) => {
                      setShowDopStrip(e.target.checked);
                      setSingleResult(null);
                    }}
                  />
                  <label className="form-check-label small fw-bold text-body" htmlFor="dopSwitch">
                    Add Name &amp; Date of Photo (DOP) Strip (For SSC / Exam Forms)
                  </label>
                </div>

                {showDopStrip && (
                  <div className="row g-2 mt-2">
                    <div className="col-12 col-sm-7">
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="Applicant Full Name (Optional)"
                        value={applicantName}
                        onChange={(e) => {
                          setApplicantName(e.target.value);
                          setSingleResult(null);
                        }}
                      />
                    </div>
                    <div className="col-12 col-sm-5">
                      <input
                        type="date"
                        className="form-control form-control-sm"
                        value={photoDate}
                        onChange={(e) => {
                          setPhotoDate(e.target.value);
                          setSingleResult(null);
                        }}
                      />
                    </div>
                  </div>
                )}

                <div className="form-check mt-2 mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="borderCheck"
                    checked={addBorder}
                    onChange={(e) => {
                      setAddBorder(e.target.checked);
                      setSingleResult(null);
                    }}
                  />
                  <label className="form-check-label small text-secondary" htmlFor="borderCheck">
                    Add thin dark border around photo (recommended for white backgrounds)
                  </label>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-snapcat rounded-pill px-5 py-2 fw-semibold w-100"
                onClick={handleGenerate}
                disabled={generating || removingBg}
              >
                {generating ? 'Generating Passport Photo...' : 'Create Passport Photo & Print Sheet'}
              </button>
            </div>
          </div>

          {/* Download Cards */}
          {singleResult && sheetResult && (
            <div className="row g-3 mt-4 pt-3 border-top">
              <div className="col-12 col-md-6">
                <div className="p-3 rounded-4 bg-body-tertiary border text-center h-100 d-flex flex-column justify-content-between">
                  <div>
                    <div className="fw-bold text-success small mb-1">
                      1. Single Digital Upload Photo
                    </div>
                    <div className="text-secondary small mb-3">
                      {outWidth}×{outHeight} px • <strong>{formatBytes(singleResult.size)}</strong>
                    </div>
                  </div>
                  <a
                    href={singleResult.url}
                    download={singleResult.name}
                    className="btn btn-success rounded-pill px-4 fw-semibold"
                  >
                    <i className="bi bi-download me-2"></i>Download Photo ({formatBytes(singleResult.size)})
                  </a>
                </div>
              </div>

              <div className="col-12 col-md-6">
                <div className="p-3 rounded-4 bg-body-tertiary border text-center h-100 d-flex flex-column justify-content-between">
                  <div>
                    <div className="fw-bold text-primary small mb-1">
                      2. Printable 4×6" Sheet (8 Copies)
                    </div>
                    <div className="text-secondary small mb-3">
                      1800×1200 px (300 DPI) • Ready for photo studio print
                    </div>
                  </div>
                  <a
                    href={sheetResult.url}
                    download={sheetResult.name}
                    className="btn btn-outline-primary rounded-pill px-4 fw-semibold"
                  >
                    <i className="bi bi-printer-fill me-2"></i>Download 4×6" Print Sheet
                  </a>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}