import React, { useState, useRef, useEffect, useCallback } from 'react';
import { jsPDF } from 'jspdf';

const PRESET_MODES = [
  {
    id: 'tattoo',
    label: 'Tattoo Thermal Transfer (Crisp Lines + Mirror Option)',
    blurRadius: 2,
    lowThresh: 24,
    highThresh: 62,
    lineThickness: 1,
    inkHex: '#0f172a',
    autoMirror: true,
  },
  {
    id: 'coloring',
    label: "Kids' Coloring Book Sheet (Bold Outlines + Smooth Fill)",
    blurRadius: 3,
    lowThresh: 32,
    highThresh: 78,
    lineThickness: 2,
    inkHex: '#000000',
    autoMirror: false,
  },
  {
    id: 'woodburn',
    label: 'Woodburning / Pyrography & Linocut (Fine Detail)',
    blurRadius: 1,
    lowThresh: 18,
    highThresh: 48,
    lineThickness: 1,
    inkHex: '#1c1917',
    autoMirror: false,
  },
];

// Separable Gaussian blur on grayscale Float32Array to suppress surface noise before Canny
function gaussianBlurGray(gray, width, height, radius) {
  if (radius <= 0) return gray;
  const sigma = Math.max(0.6, radius * 0.65);
  const size = radius * 2 + 1;
  const kernel = new Float32Array(size);
  let sum = 0;
  for (let i = 0; i < size; i++) {
    const x = i - radius;
    const val = Math.exp(-(x * x) / (2 * sigma * sigma));
    kernel[i] = val;
    sum += val;
  }
  for (let i = 0; i < size; i++) kernel[i] /= sum;

  const temp = new Float32Array(width * height);
  const out = new Float32Array(width * height);

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        const sx = Math.min(width - 1, Math.max(0, x + k));
        acc += gray[rowOffset + sx] * kernel[k + radius];
      }
      temp[rowOffset + x] = acc;
    }
  }

  // Vertical pass
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        const sy = Math.min(height - 1, Math.max(0, y + k));
        acc += temp[sy * width + x] * kernel[k + radius];
      }
      out[y * width + x] = acc;
    }
  }

  return out;
}

// Full Canny Edge Detection + Non-Maximum Suppression Line Thinning + Hysteresis Linking
function extractCannyStencilMask(rgbaData, width, height, { blurRadius, lowThresh, highThresh, lineThickness }) {
  const pixelCount = width * height;
  const gray = new Float32Array(pixelCount);

  // Convert RGBA to perceptual luminance (ignoring transparent pixels as white)
  for (let i = 0; i < pixelCount; i++) {
    const p = i * 4;
    const a = rgbaData[p + 3] / 255;
    const r = rgbaData[p] * a + 255 * (1 - a);
    const g = rgbaData[p + 1] * a + 255 * (1 - a);
    const b = rgbaData[p + 2] * a + 255 * (1 - a);
    gray[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }

  const smoothed = gaussianBlurGray(gray, width, height, blurRadius);

  const mag = new Float32Array(pixelCount);
  const dir = new Uint8Array(pixelCount); // 0: 0deg, 1: 45deg, 2: 90deg, 3: 135deg

  // Sobel gradient magnitude & quantized direction
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const tl = smoothed[idx - width - 1];
      const tc = smoothed[idx - width];
      const tr = smoothed[idx - width + 1];
      const ml = smoothed[idx - 1];
      const mr = smoothed[idx + 1];
      const bl = smoothed[idx + width - 1];
      const bc = smoothed[idx + width];
      const br = smoothed[idx + width + 1];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;

      mag[idx] = Math.hypot(gx, gy) * 0.25;

      let angle = (Math.atan2(gy, gx) * 180) / Math.PI;
      if (angle < 0) angle += 180;

      if ((angle >= 0 && angle < 22.5) || (angle >= 157.5 && angle <= 180)) {
        dir[idx] = 0;
      } else if (angle >= 22.5 && angle < 67.5) {
        dir[idx] = 1;
      } else if (angle >= 67.5 && angle < 112.5) {
        dir[idx] = 2;
      } else {
        dir[idx] = 3;
      }
    }
  }

  // Non-Maximum Suppression (thins broad gradients into crisp 1px stencil lines)
  const nms = new Float32Array(pixelCount);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const m = mag[idx];
      if (m <= 0) continue;

      let n1 = 0;
      let n2 = 0;
      switch (dir[idx]) {
        case 0:
          n1 = mag[idx - 1];
          n2 = mag[idx + 1];
          break;
        case 1:
          n1 = mag[idx - width + 1];
          n2 = mag[idx + width - 1];
          break;
        case 2:
          n1 = mag[idx - width];
          n2 = mag[idx + width];
          break;
        default:
          n1 = mag[idx - width - 1];
          n2 = mag[idx + width + 1];
          break;
      }

      if (m >= n1 && m >= n2) {
        nms[idx] = m;
      }
    }
  }

  // Double-Threshold Classification & Hysteresis Edge Tracking
  const STRONG = 255;
  const WEAK = 90;
  const edges = new Uint8Array(pixelCount);
  const stack = [];

  for (let i = 0; i < pixelCount; i++) {
    if (nms[i] >= highThresh) {
      edges[i] = STRONG;
      stack.push(i);
    } else if (nms[i] >= lowThresh) {
      edges[i] = WEAK;
    }
  }

  while (stack.length > 0) {
    const idx = stack.pop();
    const x = idx % width;
    const y = (idx - x) / width;
    if (x <= 0 || x >= width - 1 || y <= 0 || y >= height - 1) continue;

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nIdx = (y + dy) * width + (x + dx);
        if (edges[nIdx] === WEAK) {
          edges[nIdx] = STRONG;
          stack.push(nIdx);
        }
      }
    }
  }

  // Clear unconnected weak noise pixels
  for (let i = 0; i < pixelCount; i++) {
    if (edges[i] !== STRONG) edges[i] = 0;
  }

  // Optional morphological stroke thickening for coloring sheets or bold thermal stencils
  if (lineThickness <= 1) return edges;

  const dilated = new Uint8Array(pixelCount);
  const r = lineThickness - 1;
  const rSq = r * r;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (edges[y * width + x] === STRONG) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (dx * dx + dy * dy <= rSq) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
                dilated[ny * width + nx] = STRONG;
              }
            }
          }
        }
      }
    }
  }

  return dilated;
}

export default function StencilMakerTool() {
  const [imageObj, setImageObj] = useState(null);
  const [baseName, setBaseName] = useState('stencil');

  const [modeId, setModeId] = useState('tattoo');
  const [blurRadius, setBlurRadius] = useState(2);
  const [lowThresh, setLowThresh] = useState(24);
  const [highThresh, setHighThresh] = useState(62);
  const [lineThickness, setLineThickness] = useState(1);
  const [inkHex, setInkHex] = useState('#0f172a');
  const [mirrorHorizontal, setMirrorHorizontal] = useState(true);
  const [transparentBg, setTransparentBg] = useState(false);

  const canvasRef = useRef(null);

  const handleModeChange = (nextId) => {
    setModeId(nextId);
    const preset = PRESET_MODES.find((p) => p.id === nextId);
    if (!preset) return;
    setBlurRadius(preset.blurRadius);
    setLowThresh(preset.lowThresh);
    setHighThresh(preset.highThresh);
    setLineThickness(preset.lineThickness);
    setInkHex(preset.inkHex);
    setMirrorHorizontal(preset.autoMirror);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBaseName(file.name.replace(/\.[^/.]+$/, ''));

    const img = new Image();
    img.onload = () => setImageObj(img);
    img.src = URL.createObjectURL(file);
  };

  const renderStencil = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageObj) return;

    // Normalize max working edge to 1400px for sharp print detail & fast Canny execution
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(imageObj.width, imageObj.height));
    const w = Math.max(1, Math.round(imageObj.width * scale));
    const h = Math.max(1, Math.round(imageObj.height * scale));

    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = w;
    srcCanvas.height = h;
    const sCtx = srcCanvas.getContext('2d');

    if (mirrorHorizontal) {
      sCtx.translate(w, 0);
      sCtx.scale(-1, 1);
    }
    sCtx.drawImage(imageObj, 0, 0, w, h);

    const srcPixels = sCtx.getImageData(0, 0, w, h).data;
    const edgeMask = extractCannyStencilMask(srcPixels, w, h, {
      blurRadius,
      lowThresh,
      highThresh,
      lineThickness,
    });

    const cleanHex = inkHex.replace('#', '');
    const ir = parseInt(cleanHex.slice(0, 2), 16) || 0;
    const ig = parseInt(cleanHex.slice(2, 4), 16) || 0;
    const ib = parseInt(cleanHex.slice(4, 6), 16) || 0;

    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const outImg = ctx.createImageData(w, h);
    const out = outImg.data;

    for (let i = 0; i < edgeMask.length; i++) {
      const p = i * 4;
      if (edgeMask[i] > 0) {
        out[p] = ir;
        out[p + 1] = ig;
        out[p + 2] = ib;
        out[p + 3] = 255;
      } else if (transparentBg) {
        out[p] = 255;
        out[p + 1] = 255;
        out[p + 2] = 255;
        out[p + 3] = 0;
      } else {
        out[p] = 255;
        out[p + 1] = 255;
        out[p + 2] = 255;
        out[p + 3] = 255;
      }
    }

    ctx.putImageData(outImg, 0, 0);
  }, [imageObj, blurRadius, lowThresh, highThresh, lineThickness, inkHex, mirrorHorizontal, transparentBg]);

  useEffect(() => {
    if (imageObj) {
      renderStencil();
    }
  }, [imageObj, renderStencil]);

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${baseName}-stencil${mirrorHorizontal ? '-mirrored' : ''}.png`;
      link.click();
    }, 'image/png');
  };

  const handleDownloadA4Pdf = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const isLandscape = canvas.width > canvas.height;
    const pdf = new jsPDF({
      orientation: isLandscape ? 'landscape' : 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 12;
    const availW = pageW - margin * 2;
    const availH = pageH - margin * 2;

    const scale = Math.min(availW / canvas.width, availH / canvas.height);
    const drawW = canvas.width * scale;
    const drawH = canvas.height * scale;
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;

    const imgData = canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', x, y, drawW, drawH);
    pdf.save(`${baseName}-printable-stencil-a4.pdf`);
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
          <i className="bi bi-vector-pen fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">
            Select Reference Photo to Extract Clean Printable Stencil Lines
          </h2>
          <p className="text-secondary small mb-0">
            Runs local Canny edge detection + non-maximum suppression line-thinning in browser RAM—built for tattoo thermal transfer sheets, woodburning patterns, and kids&apos; coloring pages.
          </p>
        </label>
      ) : (
        <div>
          {/* Top Bar */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              <strong className="text-body">{baseName}</strong> • Local Canny Line-Thinned Stencil
              {mirrorHorizontal && <span className="badge bg-warning text-dark ms-2">Mirrored for Transfer</span>}
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3"
              onClick={() => setImageObj(null)}
            >
              Change Photo
            </button>
          </div>

          <div className="row g-4 align-items-start">
            {/* Left Column: Live Stencil Preview */}
            <div className="col-12 col-md-7 text-center">
              <div
                className="p-3 rounded-4 border"
                style={{
                  backgroundImage: transparentBg
                    ? 'repeating-conic-gradient(#cbd5e1 0% 25%, #f8fafc 0% 50%)'
                    : 'none',
                  backgroundSize: '16px 16px',
                  backgroundColor: transparentBg ? 'transparent' : '#ffffff',
                }}
              >
                <canvas
                  ref={canvasRef}
                  className="rounded-3 shadow-sm d-inline-block"
                  style={{ maxWidth: '100%', maxHeight: '460px', width: 'auto', height: 'auto' }}
                />
              </div>
            </div>

            {/* Right Column: Stencil Controls & Export */}
            <div className="col-12 col-md-5">
              <div className="mb-3">
                <label className="form-label small fw-bold text-body mb-1">1. Stencil Preset</label>
                <select
                  className="form-select form-select-sm"
                  value={modeId}
                  onChange={(e) => handleModeChange(e.target.value)}
                >
                  {PRESET_MODES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mb-3">
                <label className="form-label small text-secondary mb-1">
                  Noise Smoothing (Gaussian Blur): <strong className="text-body">{blurRadius}px</strong>
                </label>
                <input
                  type="range"
                  className="form-range"
                  min="0"
                  max="5"
                  step="1"
                  value={blurRadius}
                  onChange={(e) => setBlurRadius(Number(e.target.value))}
                />
              </div>

              <div className="mb-3">
                <label className="form-label small text-secondary mb-1">
                  Detail Sensitivity (High Threshold): <strong className="text-body">{highThresh}</strong>{' '}
                  <span className="text-secondary">(Lower = more lines)</span>
                </label>
                <input
                  type="range"
                  className="form-range"
                  min="20"
                  max="120"
                  step="2"
                  value={highThresh}
                  onChange={(e) => {
                    const nextHigh = Number(e.target.value);
                    setHighThresh(nextHigh);
                    setLowThresh(Math.max(8, Math.round(nextHigh * 0.4)));
                  }}
                />
              </div>

              <div className="mb-3">
                <label className="form-label small text-secondary mb-1">
                  Outline Thickness: <strong className="text-body">{lineThickness}px</strong>
                </label>
                <input
                  type="range"
                  className="form-range"
                  min="1"
                  max="4"
                  step="1"
                  value={lineThickness}
                  onChange={(e) => setLineThickness(Number(e.target.value))}
                />
              </div>

              <div className="mb-3">
                <label className="form-label small fw-bold text-body d-block mb-1">
                  Stencil Ink Color
                </label>
                <div className="d-flex align-items-center gap-2">
                  {[
                    { label: 'Pure Carbon Black', hex: '#000000' },
                    { label: 'Thermal Spirit Purple', hex: '#3b0764' },
                    { label: 'Deep Navy Ink', hex: '#1e3a8a' },
                    { label: 'Pyrography Sepia', hex: '#451a03' },
                  ].map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.label}
                      onClick={() => setInkHex(c.hex)}
                      className="rounded-circle border"
                      style={{
                        width: '26px',
                        height: '26px',
                        backgroundColor: c.hex,
                        outline: inkHex === c.hex ? '2px solid var(--primary-orange)' : 'none',
                        outlineOffset: '2px',
                      }}
                    />
                  ))}
                </div>
              </div>

              <div className="d-flex flex-column gap-2 mb-4 p-3 rounded-3 bg-body-tertiary border">
                <div className="form-check form-switch mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="mirrorStencilSwitch"
                    checked={mirrorHorizontal}
                    onChange={(e) => setMirrorHorizontal(e.target.checked)}
                  />
                  <label className="form-check-label small fw-semibold text-body" htmlFor="mirrorStencilSwitch">
                    Mirror Flip Horizontally (For Tattoo Transfer Paper)
                  </label>
                </div>

                <div className="form-check form-switch mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="transparentStencilSwitch"
                    checked={transparentBg}
                    onChange={(e) => setTransparentBg(e.target.checked)}
                  />
                  <label className="form-check-label small fw-semibold text-body" htmlFor="transparentStencilSwitch">
                    Transparent Background (Overlay Line Art)
                  </label>
                </div>
              </div>

              <div className="d-grid gap-2">
                <button
                  type="button"
                  className="btn btn-snapcat rounded-pill py-2 fw-semibold"
                  onClick={handleDownloadPng}
                >
                  <i className="bi bi-download me-2"></i>Download Stencil (PNG)
                </button>
                <button
                  type="button"
                  className="btn btn-outline-success rounded-pill py-2 fw-semibold"
                  onClick={handleDownloadA4Pdf}
                >
                  <i className="bi bi-printer me-2"></i>Download Print-Ready A4 PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}