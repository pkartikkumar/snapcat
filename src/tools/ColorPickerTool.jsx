import React, { useState, useRef, useEffect } from 'react';

function rgbToHex(r, g, b) {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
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

  return `hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}

function getContrastText(r, g, b) {
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58 ? '#0f172a' : '#ffffff';
}

// Fast quantized dominant palette extractor (pure JS, no dependencies)
function extractDominantPalette(canvas, count = 8) {
  const sampleSize = 120;
  const tmp = document.createElement('canvas');
  tmp.width = sampleSize;
  tmp.height = sampleSize;
  const ctx = tmp.getContext('2d');
  ctx.drawImage(canvas, 0, 0, sampleSize, sampleSize);

  const data = ctx.getImageData(0, 0, sampleSize, sampleSize).data;
  const buckets = new Map();

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    // Quantize into 24-step color bins to cluster similar shades
    const qr = Math.round(r / 24) * 24;
    const qg = Math.round(g / 24) * 24;
    const qb = Math.round(b / 24) * 24;
    const key = `${qr},${qg},${qb}`;

    const existing = buckets.get(key);
    if (existing) {
      existing.r += r;
      existing.g += g;
      existing.b += b;
      existing.count += 1;
    } else {
      buckets.set(key, { r, g, b, count: 1 });
    }
  }

  const sorted = Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .map((bucket) => ({
      r: Math.round(bucket.r / bucket.count),
      g: Math.round(bucket.g / bucket.count),
      b: Math.round(bucket.b / bucket.count),
    }));

  // Filter out near-duplicate colors so palette stays visually distinct
  const distinct = [];
  for (const c of sorted) {
    const tooClose = distinct.some(
      (d) => Math.hypot(c.r - d.r, c.g - d.g, c.b - d.b) < 38
    );
    if (!tooClose) {
      distinct.push({
        ...c,
        hex: rgbToHex(c.r, c.g, c.b),
        rgb: `rgb(${c.r}, ${c.g}, ${c.b})`,
        hsl: rgbToHsl(c.r, c.g, c.b),
      });
    }
    if (distinct.length >= count) break;
  }

  return distinct;
}

export default function ColorPickerTool() {
  const [imageObj, setImageObj] = useState(null);
  const [baseName, setBaseName] = useState('palette');
  const [palette, setPalette] = useState([]);
  const [pickedColor, setPickedColor] = useState(null);
  const [hoverColor, setHoverColor] = useState(null);
  const [copiedLabel, setCopiedLabel] = useState('');

  const canvasRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setBaseName(file.name.replace(/\.[^/.]+$/, ''));
    setCopiedLabel('');

    const img = new Image();
    img.onload = () => {
      setImageObj(img);
    };
    img.src = URL.createObjectURL(file);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageObj) return;

    canvas.width = imageObj.width;
    canvas.height = imageObj.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(imageObj, 0, 0);

    const extracted = extractDominantPalette(canvas, 8);
    setPalette(extracted);
    if (extracted.length > 0) {
      setPickedColor(extracted[0]);
    }
  }, [imageObj]);

  const readColorAtEvent = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;

    const x = Math.min(
      canvas.width - 1,
      Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * canvas.width))
    );
    const y = Math.min(
      canvas.height - 1,
      Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * canvas.height))
    );

    const pixel = canvas.getContext('2d').getImageData(x, y, 1, 1).data;
    const r = pixel[0];
    const g = pixel[1];
    const b = pixel[2];
    return {
      r,
      g,
      b,
      hex: rgbToHex(r, g, b),
      rgb: `rgb(${r}, ${g}, ${b})`,
      hsl: rgbToHsl(r, g, b),
    };
  };

  const handleCopy = async (text, label) => {
    await navigator.clipboard.writeText(text);
    setCopiedLabel(label);
    setTimeout(() => setCopiedLabel(''), 1800);
  };

  const handleCopyCssVars = () => {
    if (palette.length === 0) return;
    const css = `:root {\n${palette
      .map((c, idx) => `  --palette-${idx + 1}: ${c.hex};`)
      .join('\n')}\n}`;
    handleCopy(css, 'CSS Variables');
  };

  const handleDownloadSwatchCard = () => {
    if (palette.length === 0) return;
    const cardW = 1200;
    const cardH = 420;
    const cardCanvas = document.createElement('canvas');
    cardCanvas.width = cardW;
    cardCanvas.height = cardH;
    const ctx = cardCanvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cardW, cardH);

    const colW = cardW / palette.length;
    palette.forEach((c, i) => {
      const x = i * colW;
      ctx.fillStyle = c.hex;
      ctx.fillRect(x, 0, colW, 330);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 18px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(c.hex, x + colW / 2, 378);
    });

    cardCanvas.toBlob((blob) => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${baseName}-color-palette.png`;
      link.click();
    }, 'image/png');
  };

  const activeInspection = hoverColor || pickedColor;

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
          <i className="bi bi-eyedropper fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select Image to Pick Colors &amp; Extract Palette</h2>
          <p className="text-secondary small mb-0">
            Click any pixel to get HEX, RGB &amp; HSL codes, and automatically extract dominant color palettes locally in your browser.
          </p>
        </label>
      ) : (
        <div>
          {/* Top Bar */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              Click anywhere on the image to sample a pixel color •{' '}
              <strong className="text-body">
                {imageObj.width} × {imageObj.height} px
              </strong>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3"
              onClick={() => {
                setImageObj(null);
                setPalette([]);
                setPickedColor(null);
              }}
            >
              Change Image
            </button>
          </div>

          <div className="row g-4 align-items-start">
            {/* Left Column: Interactive Eyedropper Canvas */}
            <div className="col-12 col-md-7 text-center">
              <div className="p-3 rounded-4 bg-body-tertiary border overflow-auto">
                <canvas
                  ref={canvasRef}
                  onMouseMove={(e) => setHoverColor(readColorAtEvent(e))}
                  onMouseLeave={() => setHoverColor(null)}
                  onClick={(e) => {
                    const c = readColorAtEvent(e);
                    if (c) setPickedColor(c);
                  }}
                  className="rounded-3 shadow-sm d-inline-block"
                  style={{
                    maxWidth: '100%',
                    maxHeight: '420px',
                    height: 'auto',
                    cursor: 'crosshair',
                  }}
                />
              </div>
            </div>

            {/* Right Column: Selected Pixel Color + Dominant Palette */}
            <div className="col-12 col-md-5">
              {activeInspection && (
                <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
                  <div className="small fw-bold text-secondary mb-2">
                    {hoverColor ? 'Live Hover Pixel' : 'Selected Pixel Color'}
                  </div>
                  <div className="d-flex align-items-center gap-3 mb-3">
                    <div
                      className="rounded-3 border shadow-sm flex-shrink-0"
                      style={{
                        width: '64px',
                        height: '64px',
                        backgroundColor: activeInspection.hex,
                      }}
                    />
                    <div className="w-100">
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <code className="fw-bold fs-6 text-body">{activeInspection.hex}</code>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary rounded-pill px-2 py-0"
                          onClick={() => handleCopy(activeInspection.hex, activeInspection.hex)}
                        >
                          {copiedLabel === activeInspection.hex ? 'Copied' : 'Copy HEX'}
                        </button>
                      </div>
                      <div className="d-flex justify-content-between align-items-center mb-1">
                        <small className="text-secondary font-monospace">{activeInspection.rgb}</small>
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 text-decoration-none"
                          onClick={() => handleCopy(activeInspection.rgb, activeInspection.rgb)}
                        >
                          {copiedLabel === activeInspection.rgb ? 'Copied' : 'Copy RGB'}
                        </button>
                      </div>
                      <div className="d-flex justify-content-between align-items-center">
                        <small className="text-secondary font-monospace">{activeInspection.hsl}</small>
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 text-decoration-none"
                          onClick={() => handleCopy(activeInspection.hsl, activeInspection.hsl)}
                        >
                          {copiedLabel === activeInspection.hsl ? 'Copied' : 'Copy HSL'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Extracted Dominant Palette */}
              <div className="p-3 rounded-4 bg-body-tertiary border">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span className="small fw-bold text-body">Dominant Color Palette</span>
                  <div className="d-flex gap-1">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary rounded-pill px-2 py-0"
                      onClick={handleCopyCssVars}
                    >
                      {copiedLabel === 'CSS Variables' ? 'Copied CSS!' : 'Copy CSS'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-snapcat rounded-pill px-2 py-0"
                      onClick={handleDownloadSwatchCard}
                    >
                      PNG Card
                    </button>
                  </div>
                </div>

                <div className="row g-2 mt-1">
                  {palette.map((c) => (
                    <div key={c.hex} className="col-6">
                      <button
                        type="button"
                        onClick={() => {
                          setPickedColor(c);
                          handleCopy(c.hex, c.hex);
                        }}
                        className="w-100 border-0 rounded-3 p-2 text-start shadow-sm d-flex justify-content-between align-items-center"
                        style={{
                          backgroundColor: c.hex,
                          color: getContrastText(c.r, c.g, c.b),
                        }}
                        title={`Click to copy ${c.hex}`}
                      >
                        <span className="font-monospace fw-bold small">{c.hex}</span>
                        <span className="small opacity-75">
                          {copiedLabel === c.hex ? 'Copied!' : 'Copy'}
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}