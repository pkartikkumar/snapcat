import React, { useState, useRef, useEffect, useCallback } from 'react';
import { jsPDF } from 'jspdf';

// The 6 balanced 2x2 subpixel patterns (each has exactly two 1s [ink] and two 0s [clear])
const SUBPIXEL_PATTERNS = [
  [1, 1, 0, 0], // Top row black
  [0, 0, 1, 1], // Bottom row black
  [1, 0, 1, 0], // Left col black
  [0, 1, 0, 1], // Right col black
  [1, 0, 0, 1], // Main diagonal black
  [0, 1, 1, 0], // Anti-diagonal black
];

// Convert source canvas to 1-bit binary grid (1 = black ink, 0 = white/clear)
function binarizeCanvas(srcCanvas, { mode, threshold, invert }) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const ctx = srcCanvas.getContext('2d');
  const { data } = ctx.getImageData(0, 0, w, h);

  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    const a = data[p + 3] / 255;
    const r = data[p] * a + 255 * (1 - a);
    const g = data[p + 1] * a + 255 * (1 - a);
    const b = data[p + 2] * a + 255 * (1 - a);
    let gray = 0.299 * r + 0.587 * g + 0.114 * b;
    if (invert) gray = 255 - gray;
    lum[i] = gray;
  }

  const bits = new Uint8Array(w * h);

  if (mode === 'dither') {
    // Floyd-Steinberg error diffusion for photographic portraits
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        const oldVal = lum[idx];
        const newVal = oldVal < threshold ? 0 : 255;
        bits[idx] = newVal === 0 ? 1 : 0;
        const err = oldVal - newVal;

        if (x + 1 < w) lum[idx + 1] += (err * 7) / 16;
        if (y + 1 < h) {
          if (x > 0) lum[idx + w - 1] += (err * 3) / 16;
          lum[idx + w] += (err * 5) / 16;
          if (x + 1 < w) lum[idx + w + 1] += (err * 1) / 16;
        }
      }
    }
  } else {
    // Crisp threshold for text, QR codes, and logos
    for (let i = 0; i < w * h; i++) {
      bits[i] = lum[i] < threshold ? 1 : 0;
    }
  }

  return bits;
}

// Generate two 2x-expanded transparent PNG Share canvases using CSPRNG
function generateNaorShamirShares(bits, srcW, srcH, pixelScale = 2) {
  const outW = srcW * 2 * pixelScale;
  const outH = srcH * 2 * pixelScale;

  const shareACanvas = document.createElement('canvas');
  shareACanvas.width = outW;
  shareACanvas.height = outH;
  const ctxA = shareACanvas.getContext('2d');

  const shareBCanvas = document.createElement('canvas');
  shareBCanvas.width = outW;
  shareBCanvas.height = outH;
  const ctxB = shareBCanvas.getContext('2d');

  const imgA = ctxA.createImageData(outW, outH);
  const imgB = ctxB.createImageData(outW, outH);
  const dataA = imgA.data;
  const dataB = imgB.data;

  // Cryptographically strong random buffer
  const totalPixels = srcW * srcH;
  const randBytes = new Uint8Array(totalPixels);
  crypto.getRandomValues(randBytes);

  const paintSubpixel = (buf, baseX, baseY, isBlack) => {
    if (!isBlack) return; // Leave transparent (RGBA 0,0,0,0) so physical & digital stacking works
    for (let dy = 0; dy < pixelScale; dy++) {
      const rowStart = (baseY + dy) * outW;
      for (let dx = 0; dx < pixelScale; dx++) {
        const p = (rowStart + baseX + dx) * 4;
        buf[p] = 15;
        buf[p + 1] = 23;
        buf[p + 2] = 42;
        buf[p + 3] = 255;
      }
    }
  };

  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      const idx = y * srcW + x;
      const secretBit = bits[idx]; // 1 = black, 0 = white
      const pat = SUBPIXEL_PATTERNS[randBytes[idx] % 6];

      const bx = x * 2 * pixelScale;
      const by = y * 2 * pixelScale;
      const step = pixelScale;

      // Subpixel positions: (0,0), (1,0), (0,1), (1,1)
      const coords = [
        [bx, by],
        [bx + step, by],
        [bx, by + step],
        [bx + step, by + step],
      ];

      for (let s = 0; s < 4; s++) {
        const bitA = pat[s];
        // White pixel -> identical subpixel; Black pixel -> complementary subpixel
        const bitB = secretBit === 0 ? bitA : 1 - bitA;
        paintSubpixel(dataA, coords[s][0], coords[s][1], bitA === 1);
        paintSubpixel(dataB, coords[s][0], coords[s][1], bitB === 1);
      }
    }
  }

  ctxA.putImageData(imgA, 0, 0);
  ctxB.putImageData(imgB, 0, 0);

  return { shareACanvas, shareBCanvas };
}

export default function VisualCryptoTool() {
  const [activeTab, setActiveTab] = useState('encrypt'); // 'encrypt' | 'decrypt'
  const [sourceMode, setSourceMode] = useState('image'); // 'image' | 'text'

  // Source image / text state
  const [imageObj, setImageObj] = useState(null);
  const [baseName, setBaseName] = useState('secret-share');
  const [secretText, setSecretText] = useState('TOP SECRET\n4829 - 9104');

  // Encoding parameters
  const [binarizeMode, setBinarizeMode] = useState('threshold'); // 'threshold' | 'dither'
  const [threshold, setThreshold] = useState(145);
  const [invertPolarity, setInvertPolarity] = useState(false);
  const [resolutionGrid, setResolutionGrid] = useState(180); // Working width in source pixels (outputs 2x)

  // Generated Share A & Share B
  const [shareAUrl, setShareAUrl] = useState('');
  const [shareBUrl, setShareBUrl] = useState('');
  const [shareAImg, setShareAImg] = useState(null);
  const [shareBImg, setShareBImg] = useState(null);

  // Interactive Overlay Verification Simulator state
  const [offsetX, setOffsetX] = useState(36);
  const [offsetY, setOffsetY] = useState(-24);
  const isDraggingRef = useRef(false);
  const dragOriginRef = useRef({ x: 0, y: 0 });
  const overlayCanvasRef = useRef(null);

  // Manual Decrypt / Stack Shares tab state
  const [decShareA, setDecShareA] = useState(null);
  const [decShareB, setDecShareB] = useState(null);
  const [decOffsetX, setDecOffsetX] = useState(0);
  const [decOffsetY, setDecOffsetY] = useState(0);
  const decryptCanvasRef = useRef(null);

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBaseName(file.name.replace(/\.[^/.]+$/, ''));

    const img = new Image();
    img.onload = () => {
      setImageObj(img);
    };
    img.src = URL.createObjectURL(file);
  };

  // Build working source canvas from either uploaded image or typed secret message
  const buildSourceCanvas = useCallback(() => {
    if (sourceMode === 'image') {
      if (!imageObj) return null;
      const w = Math.min(resolutionGrid, imageObj.width);
      const scale = w / imageObj.width;
      const h = Math.max(24, Math.round(imageObj.height * scale));

      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(imageObj, 0, 0, w, h);
      return c;
    }

    // Render typed secret message onto crisp high-contrast canvas
    const lines = (secretText || 'SECRET')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return null;

    const w = resolutionGrid;
    const lineHeight = 28;
    const h = Math.max(70, lines.length * lineHeight + 36);

    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#000000';
    ctx.font = '900 22px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    lines.forEach((line, idx) => {
      const y = 18 + lineHeight * (idx + 0.5);
      ctx.fillText(line, w / 2, y, w - 16);
    });

    return c;
  }, [sourceMode, imageObj, secretText, resolutionGrid]);

  // Split into Share A & Share B whenever inputs change
  const runVisualSplit = useCallback(() => {
    const src = buildSourceCanvas();
    if (!src) return;

    const bits = binarizeCanvas(src, {
      mode: binarizeMode,
      threshold,
      invert: invertPolarity,
    });

    const { shareACanvas, shareBCanvas } = generateNaorShamirShares(
      bits,
      src.width,
      src.height,
      2
    );

    const urlA = shareACanvas.toDataURL('image/png');
    const urlB = shareBCanvas.toDataURL('image/png');
    setShareAUrl(urlA);
    setShareBUrl(urlB);

    const imgA = new Image();
    const imgB = new Image();
    let loaded = 0;
    const checkDone = () => {
      loaded++;
      if (loaded === 2) {
        setShareAImg(imgA);
        setShareBImg(imgB);
      }
    };
    imgA.onload = checkDone;
    imgB.onload = checkDone;
    imgA.src = urlA;
    imgB.src = urlB;
  }, [buildSourceCanvas, binarizeMode, threshold, invertPolarity]);

  useEffect(() => {
    if (activeTab === 'encrypt') {
      runVisualSplit();
    }
  }, [activeTab, runVisualSplit]);

  // Draw interactive Share A + draggable Share B stacking canvas
  const drawOverlayCanvas = useCallback(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas || !shareAImg || !shareBImg) return;

    const padX = 70;
    const padY = 50;
    canvas.width = shareAImg.width + padX * 2;
    canvas.height = shareAImg.height + padY * 2;

    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle paper registration frame around fixed Share A
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(padX - 1, padY - 1, shareAImg.width + 2, shareAImg.height + 2);

    // Draw fixed Share A
    ctx.drawImage(shareAImg, padX, padY);

    // Draw movable Share B on top
    const bx = padX + offsetX;
    const by = padY + offsetY;
    ctx.drawImage(shareBImg, bx, by);

    // Subtle orange border around movable Share B
    ctx.strokeStyle = offsetX === 0 && offsetY === 0 ? '#16a34a' : '#f97316';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, shareBImg.width, shareBImg.height);
  }, [shareAImg, shareBImg, offsetX, offsetY]);

  useEffect(() => {
    drawOverlayCanvas();
  }, [drawOverlayCanvas]);

  const handleOverlayPointerDown = (e) => {
    if (!overlayCanvasRef.current) return;
    const rect = overlayCanvasRef.current.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const scaleX = overlayCanvasRef.current.width / rect.width;
    const scaleY = overlayCanvasRef.current.height / rect.height;

    isDraggingRef.current = true;
    dragOriginRef.current = {
      x: clientX * scaleX - offsetX,
      y: clientY * scaleY - offsetY,
    };
  };

  const handleOverlayPointerMove = (e) => {
    if (!isDraggingRef.current || !overlayCanvasRef.current) return;
    const rect = overlayCanvasRef.current.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const scaleX = overlayCanvasRef.current.width / rect.width;
    const scaleY = overlayCanvasRef.current.height / rect.height;

    let nx = Math.round(clientX * scaleX - dragOriginRef.current.x);
    let ny = Math.round(clientY * scaleY - dragOriginRef.current.y);

    // Magnetic snap when within 4px of exact alignment
    if (Math.abs(nx) <= 4) nx = 0;
    if (Math.abs(ny) <= 4) ny = 0;

    setOffsetX(Math.max(-90, Math.min(90, nx)));
    setOffsetY(Math.max(-70, Math.min(70, ny)));
  };

  const handleOverlayPointerUp = () => {
    isDraggingRef.current = false;
  };

  // Render Decrypt Tab manual stacking canvas
  useEffect(() => {
    const canvas = decryptCanvasRef.current;
    if (activeTab !== 'decrypt' || !canvas || !decShareA || !decShareB) return;

    const w = Math.max(decShareA.width, decShareB.width);
    const h = Math.max(decShareA.height, decShareB.height);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(decShareA, 0, 0);
    ctx.drawImage(decShareB, decOffsetX, decOffsetY);
    ctx.globalCompositeOperation = 'source-over';
  }, [activeTab, decShareA, decShareB, decOffsetX, decOffsetY]);

  const handleLoadDecryptShare = (which, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      if (which === 'A') setDecShareA(img);
      else setDecShareB(img);
    };
    img.src = URL.createObjectURL(file);
  };

  // Export printable A4 Transparency Sheet PDF (both shares side by side)
  const handleDownloadTransparencyPdf = () => {
    if (!shareAUrl || !shareBUrl || !shareAImg) return;

    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
    });

    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 14;
    const gap = 12;
    const maxSlotW = (pageW - margin * 2 - gap) / 2;
    const maxSlotH = pageH - 42;

    const scale = Math.min(maxSlotW / shareAImg.width, maxSlotH / shareAImg.height);
    const drawW = shareAImg.width * scale;
    const drawH = shareAImg.height * scale;

    pdf.setFontSize(11);
    pdf.text('Visual Cryptography (2,2) Transparency Shares — Print on Clear Film & Stack to Reveal', margin, 14);
    pdf.setFontSize(8.5);
    pdf.text('Share A (Keep Separate)', margin, 22);
    pdf.text('Share B (Overlay Directly Over Share A)', margin + drawW + gap, 22);

    pdf.addImage(shareAUrl, 'PNG', margin, 25, drawW, drawH);
    pdf.addImage(shareBUrl, 'PNG', margin + drawW + gap, 25, drawW, drawH);

    // Registration border lines to help align physical transparencies
    pdf.setDrawColor(140);
    pdf.rect(margin, 25, drawW, drawH);
    pdf.rect(margin + drawW + gap, 25, drawW, drawH);

    pdf.save(`${baseName}-visual-crypto-shares-a4.pdf`);
  };

  const isAligned = offsetX === 0 && offsetY === 0;

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {/* Mode Switcher: Split Secret vs Stack Existing Shares */}
      <div className="d-flex justify-content-center mb-4">
        <div className="btn-group" role="group">
          <button
            type="button"
            onClick={() => setActiveTab('encrypt')}
            className={`btn px-4 fw-semibold ${
              activeTab === 'encrypt' ? 'btn-snapcat text-white' : 'btn-outline-secondary'
            }`}
          >
            <i className="bi bi-shield-lock-fill me-2"></i>1. Split Secret into 2 Shares
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('decrypt')}
            className={`btn px-4 fw-semibold ${
              activeTab === 'decrypt' ? 'btn-snapcat text-white' : 'btn-outline-secondary'
            }`}
          >
            <i className="bi bi-layers-fill me-2"></i>2. Stack / Verify 2 Share PNGs
          </button>
        </div>
      </div>

      {activeTab === 'encrypt' ? (
        <div>
          {/* Source Selector: Upload Image vs Secret Text */}
          <div className="row g-3 align-items-center mb-4 pb-3 border-bottom">
            <div className="col-12 col-md-5">
              <div className="btn-group btn-group-sm w-100" role="group">
                <button
                  type="button"
                  onClick={() => setSourceMode('image')}
                  className={`btn ${
                    sourceMode === 'image' ? 'btn-dark' : 'btn-outline-secondary'
                  }`}
                >
                  <i className="bi bi-image me-1"></i>Secret Image / QR Code
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('text')}
                  className={`btn ${
                    sourceMode === 'text' ? 'btn-dark' : 'btn-outline-secondary'
                  }`}
                >
                  <i className="bi bi-fonts me-1"></i>Secret Text / Seed Note
                </button>
              </div>
            </div>

            <div className="col-12 col-md-7 d-flex flex-wrap justify-content-md-end gap-2">
              {sourceMode === 'image' && (
                <label
                  className="btn btn-sm btn-snapcat rounded-pill px-3 fw-semibold mb-0"
                  style={{ cursor: 'pointer' }}
                >
                  <i className="bi bi-upload me-1"></i>
                  {imageObj ? 'Change Secret Image' : 'Upload Secret Image / QR'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="d-none"
                    onChange={handleImageUpload}
                  />
                </label>
              )}

              {shareAUrl && shareBUrl && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-primary rounded-pill px-3"
                    onClick={runVisualSplit}
                  >
                    <i className="bi bi-shuffle me-1"></i>Re-Randomize Noise
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-success rounded-pill px-3 fw-semibold"
                    onClick={handleDownloadTransparencyPdf}
                  >
                    <i className="bi bi-printer me-1"></i>Print A4 Transparency PDF
                  </button>
                </>
              )}
            </div>
          </div>

          {sourceMode === 'text' && (
            <div className="mb-4">
              <label className="form-label small fw-bold text-body mb-1">
                Enter Confidential Note, Password, or Recovery Code (Rendered Locally)
              </label>
              <textarea
                className="form-control font-monospace rounded-3 bg-body-tertiary"
                rows={2}
                maxLength={80}
                value={secretText}
                onChange={(e) => {
                  setBaseName('secret-note');
                  setSecretText(e.target.value);
                }}
              />
            </div>
          )}

          {sourceMode === 'image' && !imageObj ? (
            <label
              className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
              style={{ cursor: 'pointer', borderColor: 'var(--primary-orange)' }}
            >
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="d-none"
                onChange={handleImageUpload}
              />
              <i className="bi bi-qr-code-scan fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
              <h2 className="h5 fw-bold text-body mb-1">
                Upload a QR Code, Logo, or Photo to Split into Two Cryptographic Shares
              </h2>
              <p className="text-secondary small mb-0">
                Neither Share A nor Share B reveals anything on its own—stack them on screen or print onto clear transparency sheets to reveal the secret.
              </p>
            </label>
          ) : (
            shareAUrl &&
            shareBUrl && (
              <div>
                {/* Encoding Tuning Bar */}
                <div className="p-3 rounded-4 bg-body-tertiary border mb-4">
                  <div className="row g-3 align-items-center">
                    <div className="col-12 col-md-3">
                      <label className="form-label small fw-bold text-body mb-1">Pattern Mode</label>
                      <select
                        className="form-select form-select-sm"
                        value={binarizeMode}
                        onChange={(e) => setBinarizeMode(e.target.value)}
                      >
                        <option value="threshold">Crisp Threshold (Text / QR / Logo)</option>
                        <option value="dither">Floyd–Steinberg Dither (Photos)</option>
                      </select>
                    </div>

                    <div className="col-6 col-md-3">
                      <label className="form-label small text-secondary mb-1">
                        Contrast Threshold: <strong className="text-body">{threshold}</strong>
                      </label>
                      <input
                        type="range"
                        className="form-range"
                        min="40"
                        max="220"
                        value={threshold}
                        onChange={(e) => setThreshold(Number(e.target.value))}
                      />
                    </div>

                    <div className="col-6 col-md-3">
                      <label className="form-label small text-secondary mb-1">
                        Grid Detail: <strong className="text-body">{resolutionGrid}px</strong>
                      </label>
                      <input
                        type="range"
                        className="form-range"
                        min="100"
                        max="280"
                        step="20"
                        value={resolutionGrid}
                        onChange={(e) => setResolutionGrid(Number(e.target.value))}
                      />
                    </div>

                    <div className="col-12 col-md-3">
                      <div className="form-check form-switch mt-2">
                        <input
                          className="form-check-input"
                          type="checkbox"
                          id="invertCryptoPolarity"
                          checked={invertPolarity}
                          onChange={(e) => setInvertPolarity(e.target.checked)}
                        />
                        <label className="form-check-label small fw-semibold text-body" htmlFor="invertCryptoPolarity">
                          Invert Light / Dark
                        </label>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Two Individual Noise Shares Side-by-Side */}
                <div className="row g-3 mb-4">
                  <div className="col-12 col-md-6">
                    <div className="p-3 rounded-4 bg-body-tertiary border text-center h-100">
                      <div className="d-flex justify-content-between align-items-center mb-2">
                        <span className="badge bg-dark">Share A (Pure Noise)</span>
                        <a
                          href={shareAUrl}
                          download={`${baseName}-share-A.png`}
                          className="btn btn-sm btn-outline-success rounded-pill px-3 py-0"
                        >
                          <i className="bi bi-download me-1"></i>Download Share A
                        </a>
                      </div>
                      <div className="p-2 rounded-3 bg-white border">
                        <img
                          src={shareAUrl}
                          alt="Visual cryptography Share A"
                          className="img-fluid"
                          style={{ imageRendering: 'pixelated', maxHeight: '220px' }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="col-12 col-md-6">
                    <div className="p-3 rounded-4 bg-body-tertiary border text-center h-100">
                      <div className="d-flex justify-content-between align-items-center mb-2">
                        <span className="badge bg-dark">Share B (Pure Noise)</span>
                        <a
                          href={shareBUrl}
                          download={`${baseName}-share-B.png`}
                          className="btn btn-sm btn-outline-success rounded-pill px-3 py-0"
                        >
                          <i className="bi bi-download me-1"></i>Download Share B
                        </a>
                      </div>
                      <div className="p-2 rounded-3 bg-white border">
                        <img
                          src={shareBUrl}
                          alt="Visual cryptography Share B"
                          className="img-fluid"
                          style={{ imageRendering: 'pixelated', maxHeight: '220px' }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Interactive Live Overlay Verification Simulator */}
                <div className="p-3 rounded-4 bg-body-tertiary border text-center">
                  <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                    <div className="small fw-bold text-body">
                      <i className="bi bi-hand-index-thumb text-warning me-1"></i>
                      Interactive Overlay Verification — Drag Share B over Share A to Decode!
                    </div>

                    <div className="d-flex flex-wrap align-items-center gap-2">
                      <span
                        className={`badge ${
                          isAligned ? 'bg-success' : 'bg-warning text-dark'
                        }`}
                      >
                        {isAligned
                          ? '✓ Exact 0,0 Alignment — Secret Revealed!'
                          : `Offset: (${offsetX}px, ${offsetY}px)`}
                      </span>

                      <button
                        type="button"
                        className="btn btn-sm btn-snapcat rounded-pill px-3 fw-semibold"
                        onClick={() => {
                          setOffsetX(0);
                          setOffsetY(0);
                        }}
                      >
                        Snap Align (0, 0)
                      </button>

                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                        onClick={() => {
                          setOffsetX(38);
                          setOffsetY(-26);
                        }}
                      >
                        Separate Shares
                      </button>
                    </div>
                  </div>

                  <canvas
                    ref={overlayCanvasRef}
                    onMouseDown={handleOverlayPointerDown}
                    onMouseMove={handleOverlayPointerMove}
                    onMouseUp={handleOverlayPointerUp}
                    onMouseLeave={handleOverlayPointerUp}
                    onTouchStart={handleOverlayPointerDown}
                    onTouchMove={handleOverlayPointerMove}
                    onTouchEnd={handleOverlayPointerUp}
                    className="rounded-3 border shadow-sm d-inline-block bg-white"
                    style={{
                      maxWidth: '100%',
                      maxHeight: '360px',
                      height: 'auto',
                      cursor: 'grab',
                      touchAction: 'none',
                      imageRendering: 'pixelated',
                    }}
                  />
                </div>
              </div>
            )
          )}
        </div>
      ) : (
        /* Tab 2: Stack / Verify Two Existing Share PNGs */
        <div>
          <div className="row g-3 mb-4">
            <div className="col-12 col-md-6">
              <label
                className="border border-2 border-dashed rounded-4 p-4 text-center d-block h-100"
                style={{ cursor: 'pointer', borderColor: decShareA ? '#16a34a' : 'var(--primary-orange)' }}
              >
                <input
                  type="file"
                  accept="image/png"
                  className="d-none"
                  onChange={(e) => handleLoadDecryptShare('A', e)}
                />
                <div className="fw-bold text-body mb-1">
                  {decShareA ? `✓ Loaded Share A (${decShareA.width}×${decShareA.height})` : 'Upload Share A (.PNG)'}
                </div>
                <div className="small text-secondary">First cryptographic share image</div>
              </label>
            </div>

            <div className="col-12 col-md-6">
              <label
                className="border border-2 border-dashed rounded-4 p-4 text-center d-block h-100"
                style={{ cursor: 'pointer', borderColor: decShareB ? '#16a34a' : 'var(--primary-orange)' }}
              >
                <input
                  type="file"
                  accept="image/png"
                  className="d-none"
                  onChange={(e) => handleLoadDecryptShare('B', e)}
                />
                <div className="fw-bold text-body mb-1">
                  {decShareB ? `✓ Loaded Share B (${decShareB.width}×${decShareB.height})` : 'Upload Share B (.PNG)'}
                </div>
                <div className="small text-secondary">Second cryptographic share image</div>
              </label>
            </div>
          </div>

          {decShareA && decShareB && (
            <div className="p-3 rounded-4 bg-body-tertiary border text-center">
              <div className="d-flex flex-wrap justify-content-center align-items-center gap-2 mb-3">
                <span className="small fw-semibold text-secondary">Fine-Tune Alignment:</span>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => setDecOffsetX((x) => x - 1)}
                >
                  ← X
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => setDecOffsetX((x) => x + 1)}
                >
                  X →
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => setDecOffsetY((y) => y - 1)}
                >
                  ↑ Y
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => setDecOffsetY((y) => y + 1)}
                >
                  Y ↓
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-snapcat rounded-pill px-3"
                  onClick={() => {
                    setDecOffsetX(0);
                    setDecOffsetY(0);
                  }}
                >
                  Reset (0, 0)
                </button>
              </div>

              <canvas
                ref={decryptCanvasRef}
                className="rounded-3 border shadow-sm d-inline-block bg-white"
                style={{ maxWidth: '100%', maxHeight: '380px', imageRendering: 'pixelated' }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}