import React, { useState } from 'react';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16) / 255;
  const g = parseInt(clean.substring(2, 4), 16) / 255;
  const b = parseInt(clean.substring(4, 6), 16) / 255;
  return rgb(r, g, b);
}

// Convert WebP or any browser-supported image into PNG bytes so pdf-lib always embeds cleanly
async function normalizeLogoToPngBytes(logoFile) {
  if (logoFile.type === 'image/png' || logoFile.type === 'image/jpeg') {
    return {
      bytes: await logoFile.arrayBuffer(),
      isPng: logoFile.type === 'image/png',
    };
  }
  const bitmap = await createImageBitmap(logoFile);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0);
  const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return {
    bytes: await pngBlob.arrayBuffer(),
    isPng: true,
  };
}

export default function WatermarkPdfTool() {
  const [file, setFile] = useState(null);
  const [pageCount, setPageCount] = useState(0);

  // Watermark Master Toggle & Type ('text' | 'image')
  const [enableWatermark, setEnableWatermark] = useState(true);
  const [watermarkType, setWatermarkType] = useState('text');

  // Text Watermark Settings
  const [watermarkText, setWatermarkText] = useState('CONFIDENTIAL');
  const [fontSize, setFontSize] = useState(48);
  const [colorHex, setColorHex] = useState('#dc2626');

  // Logo / Image Watermark Settings
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreview, setLogoPreview] = useState(null);
  const [logoScalePct, setLogoScalePct] = useState(25); // % of page width

  // Shared Placement & Opacity
  const [position, setPosition] = useState('diagonal'); // 'diagonal' | 'center' | 'tiled' | 'top' | 'bottom' | 'bottom-right'
  const [opacity, setOpacity] = useState(0.25);

  // Page Numbering Settings
  const [enablePageNumbers, setEnablePageNumbers] = useState(false);
  const [pageNumFormat, setPageNumFormat] = useState('page-of'); // 'page-of' | 'number-only'
  const [pageNumPosition, setPageNumPosition] = useState('bottom-right'); // 'bottom-right' | 'bottom-center'

  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleFileChange = async (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    setError('');
    setResult(null);

    try {
      const bytes = await selected.arrayBuffer();
      const pdfDoc = await PDFDocument.load(bytes);
      setFile(selected);
      setPageCount(pdfDoc.getPageCount());
    } catch (err) {
      console.error(err);
      setError('Unable to read PDF. Ensure the file is valid and not password-protected.');
      setFile(null);
    }
  };

  const handleLogoChange = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setLogoFile(selected);
    setLogoPreview(URL.createObjectURL(selected));
    setResult(null);
    setError('');
  };

  const handleApply = async () => {
    if (!file) return;
    if (!enableWatermark && !enablePageNumbers) {
      setError('Please enable either Watermark Stamp or Page Numbers before applying.');
      return;
    }
    if (enableWatermark && watermarkType === 'text' && !watermarkText.trim()) {
      setError('Please enter watermark text.');
      return;
    }
    if (enableWatermark && watermarkType === 'image' && !logoFile) {
      setError('Please upload a PNG, JPG, or WebP logo image.');
      return;
    }

    setProcessing(true);
    setError('');
    setResult(null);

    try {
      const bytes = await file.arrayBuffer();
      const pdfDoc = await PDFDocument.load(bytes);
      const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

      let embeddedLogo = null;
      if (enableWatermark && watermarkType === 'image' && logoFile) {
        const normalized = await normalizeLogoToPngBytes(logoFile);
        embeddedLogo = normalized.isPng
          ? await pdfDoc.embedPng(normalized.bytes)
          : await pdfDoc.embedJpg(normalized.bytes);
      }

      const pages = pdfDoc.getPages();
      const total = pages.length;
      const wmColor = hexToRgb(colorHex);
      const cleanWmText = watermarkText.trim();

      pages.forEach((page, idx) => {
        const { width, height } = page.getSize();

        if (enableWatermark) {
          if (watermarkType === 'text' && cleanWmText) {
            const textWidth = boldFont.widthOfTextAtSize(cleanWmText, fontSize);
            const textHeight = boldFont.heightAtSize(fontSize);

            if (position === 'diagonal') {
              const angleRad = (35 * Math.PI) / 180;
              const x = width / 2 - (textWidth / 2) * Math.cos(angleRad) + (textHeight / 2) * Math.sin(angleRad);
              const y = height / 2 - (textWidth / 2) * Math.sin(angleRad) - (textHeight / 2) * Math.cos(angleRad);

              page.drawText(cleanWmText, {
                x,
                y,
                size: fontSize,
                font: boldFont,
                color: wmColor,
                opacity,
                rotate: degrees(35),
              });
            } else if (position === 'center') {
              page.drawText(cleanWmText, {
                x: Math.max(16, (width - textWidth) / 2),
                y: height / 2 - textHeight / 2,
                size: fontSize,
                font: boldFont,
                color: wmColor,
                opacity,
              });
            } else if (position === 'top') {
              page.drawText(cleanWmText, {
                x: Math.max(16, (width - textWidth) / 2),
                y: height - textHeight - 28,
                size: fontSize,
                font: boldFont,
                color: wmColor,
                opacity,
              });
            } else if (position === 'bottom') {
              page.drawText(cleanWmText, {
                x: Math.max(16, (width - textWidth) / 2),
                y: 34,
                size: fontSize,
                font: boldFont,
                color: wmColor,
                opacity,
              });
            } else if (position === 'bottom-right') {
              page.drawText(cleanWmText, {
                x: Math.max(16, width - textWidth - 28),
                y: 34,
                size: fontSize,
                font: boldFont,
                color: wmColor,
                opacity,
              });
            } else if (position === 'tiled') {
              const tileSize = Math.min(fontSize, 32);
              const tileW = boldFont.widthOfTextAtSize(cleanWmText, tileSize);
              const stepX = Math.max(tileW + 70, 180);
              const stepY = 150;

              for (let ty = 60; ty < height - 40; ty += stepY) {
                for (let tx = 30; tx < width - 20; tx += stepX) {
                  page.drawText(cleanWmText, {
                    x: tx,
                    y: ty,
                    size: tileSize,
                    font: boldFont,
                    color: wmColor,
                    opacity,
                    rotate: degrees(30),
                  });
                }
              }
            }
          } else if (watermarkType === 'image' && embeddedLogo) {
            const targetW = (width * logoScalePct) / 100;
            const aspect = embeddedLogo.height / embeddedLogo.width;
            const targetH = targetW * aspect;

            if (position === 'diagonal') {
              const angleRad = (35 * Math.PI) / 180;
              const x = width / 2 - (targetW / 2) * Math.cos(angleRad) + (targetH / 2) * Math.sin(angleRad);
              const y = height / 2 - (targetW / 2) * Math.sin(angleRad) - (targetH / 2) * Math.cos(angleRad);

              page.drawImage(embeddedLogo, {
                x,
                y,
                width: targetW,
                height: targetH,
                opacity,
                rotate: degrees(35),
              });
            } else if (position === 'center') {
              page.drawImage(embeddedLogo, {
                x: (width - targetW) / 2,
                y: (height - targetH) / 2,
                width: targetW,
                height: targetH,
                opacity,
              });
            } else if (position === 'top') {
              page.drawImage(embeddedLogo, {
                x: (width - targetW) / 2,
                y: height - targetH - 24,
                width: targetW,
                height: targetH,
                opacity,
              });
            } else if (position === 'bottom') {
              page.drawImage(embeddedLogo, {
                x: (width - targetW) / 2,
                y: 32,
                width: targetW,
                height: targetH,
                opacity,
              });
            } else if (position === 'bottom-right') {
              page.drawImage(embeddedLogo, {
                x: Math.max(16, width - targetW - 24),
                y: 32,
                width: targetW,
                height: targetH,
                opacity,
              });
            } else if (position === 'tiled') {
              const tileW = Math.min(targetW, width * 0.22);
              const tileH = tileW * aspect;
              const stepX = tileW + 65;
              const stepY = tileH + 75;

              for (let ty = 45; ty < height - 30; ty += stepY) {
                for (let tx = 25; tx < width - 20; tx += stepX) {
                  page.drawImage(embeddedLogo, {
                    x: tx,
                    y: ty,
                    width: tileW,
                    height: tileH,
                    opacity,
                    rotate: degrees(25),
                  });
                }
              }
            }
          }
        }

        if (enablePageNumbers) {
          const label =
            pageNumFormat === 'page-of'
              ? `Page ${idx + 1} of ${total}`
              : `${idx + 1}`;
          const numSize = 10;
          const numWidth = regularFont.widthOfTextAtSize(label, numSize);
          const numX =
            pageNumPosition === 'bottom-center'
              ? (width - numWidth) / 2
              : width - numWidth - 28;

          page.drawText(label, {
            x: Math.max(16, numX),
            y: 16,
            size: numSize,
            font: regularFont,
            color: rgb(0.25, 0.25, 0.28),
            opacity: 0.85,
          });
        }
      });

      const outBytes = await pdfDoc.save();
      const blob = new Blob([outBytes], { type: 'application/pdf' });
      const outName = `${file.name.replace(/\.pdf$/i, '')}-watermarked.pdf`;

      setResult({
        url: URL.createObjectURL(blob),
        name: outName,
        size: blob.size,
        pages: total,
      });
    } catch (err) {
      console.error(err);
      setError(`Failed to watermark PDF: ${err?.message || 'Unexpected error.'}`);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!file ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: '#0891b2' }}
        >
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-droplet-half fs-1 mb-2 d-block" style={{ color: '#0891b2' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select PDF File to Add Text or Logo Watermark</h2>
          <p className="text-secondary small mb-0">
            Stamp custom text, brand logos (PNG/JPG/WebP), and automatic page numbers 100% locally in your browser.
          </p>
        </label>
      ) : (
        <div>
          {/* File Header */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              <strong className="text-body">{file.name}</strong> ({formatBytes(file.size)} •{' '}
              <span className="text-body fw-semibold">{pageCount} pages</span>)
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3"
              onClick={() => {
                setFile(null);
                setResult(null);
                setError('');
              }}
              disabled={processing}
            >
              Change PDF
            </button>
          </div>

          {/* Section 1: Watermark Stamp Controls */}
          <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
              <div className="form-check form-switch mb-0">
                <input
                  className="form-check-input"
                  type="checkbox"
                  id="toggleWatermarkMaster"
                  checked={enableWatermark}
                  onChange={(e) => {
                    setEnableWatermark(e.target.checked);
                    setResult(null);
                  }}
                />
                <label className="form-check-label fw-bold small text-body" htmlFor="toggleWatermarkMaster">
                  Add Watermark Stamp
                </label>
              </div>

              {enableWatermark && (
                <div className="btn-group btn-group-sm" role="group">
                  <button
                    type="button"
                    onClick={() => {
                      setWatermarkType('text');
                      setResult(null);
                    }}
                    className={`btn ${
                      watermarkType === 'text' ? 'btn-info text-white fw-semibold' : 'btn-outline-secondary'
                    }`}
                  >
                    <i className="bi bi-fonts me-1"></i>Text Watermark
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWatermarkType('image');
                      setResult(null);
                    }}
                    className={`btn ${
                      watermarkType === 'image' ? 'btn-info text-white fw-semibold' : 'btn-outline-secondary'
                    }`}
                  >
                    <i className="bi bi-image me-1"></i>Logo / Image
                  </button>
                </div>
              )}
            </div>

            {enableWatermark && (
              <div className="row g-3">
                {watermarkType === 'text' ? (
                  <>
                    <div className="col-12 col-md-6">
                      <label className="form-label small fw-semibold text-body">Watermark Text</label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="e.g., CONFIDENTIAL, DRAFT, DO NOT COPY"
                        value={watermarkText}
                        onChange={(e) => {
                          setWatermarkText(e.target.value);
                          setResult(null);
                        }}
                      />
                    </div>

                    <div className="col-12 col-md-6">
                      <label className="form-label small fw-semibold text-body">Placement Style</label>
                      <select
                        className="form-select form-select-sm"
                        value={position}
                        onChange={(e) => {
                          setPosition(e.target.value);
                          setResult(null);
                        }}
                      >
                        <option value="diagonal">Center Diagonal (35° Stamp)</option>
                        <option value="center">Center Horizontal</option>
                        <option value="tiled">Tiled Repeated Grid</option>
                        <option value="top">Top Header Center</option>
                        <option value="bottom">Bottom Footer Center</option>
                        <option value="bottom-right">Bottom Right Corner</option>
                      </select>
                    </div>

                    <div className="col-12 col-md-4">
                      <label className="form-label small text-secondary mb-1">
                        Font Size: <strong className="text-body">{fontSize} pt</strong>
                      </label>
                      <input
                        type="range"
                        className="form-range"
                        min="16"
                        max="96"
                        step="2"
                        value={fontSize}
                        onChange={(e) => {
                          setFontSize(Number(e.target.value));
                          setResult(null);
                        }}
                      />
                    </div>

                    <div className="col-12 col-md-4">
                      <label className="form-label small text-secondary mb-1">
                        Opacity: <strong className="text-body">{Math.round(opacity * 100)}%</strong>
                      </label>
                      <input
                        type="range"
                        className="form-range"
                        min="0.08"
                        max="1.0"
                        step="0.02"
                        value={opacity}
                        onChange={(e) => {
                          setOpacity(Number(e.target.value));
                          setResult(null);
                        }}
                      />
                    </div>

                    <div className="col-12 col-md-4">
                      <label className="form-label small fw-semibold text-body d-block">Stamp Color</label>
                      <div className="d-flex align-items-center gap-2">
                        {[
                          { label: 'Red', hex: '#dc2626' },
                          { label: 'Gray', hex: '#475569' },
                          { label: 'Blue', hex: '#2563eb' },
                          { label: 'Orange', hex: '#ea580c' },
                          { label: 'Black', hex: '#0f172a' },
                        ].map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() => {
                              setColorHex(c.hex);
                              setResult(null);
                            }}
                            title={c.label}
                            className="rounded-circle border"
                            style={{
                              width: '26px',
                              height: '26px',
                              backgroundColor: c.hex,
                              outline: colorHex === c.hex ? '2px solid var(--primary-orange)' : 'none',
                              outlineOffset: '2px',
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="col-12 col-md-6">
                      <label className="form-label small fw-semibold text-body">
                        Upload Logo / Stamp Image (PNG, JPG, WebP)
                      </label>
                      <div className="d-flex align-items-center gap-2">
                        <label className="btn btn-sm btn-outline-info rounded-pill px-3 mb-0">
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="d-none"
                            onChange={handleLogoChange}
                          />
                          <i className="bi bi-upload me-1"></i>
                          {logoFile ? 'Replace Logo' : 'Choose Logo File'}
                        </label>
                        {logoPreview && (
                          <img
                            src={logoPreview}
                            alt="Logo preview"
                            className="rounded border bg-white p-1"
                            style={{ height: '34px', width: 'auto', objectFit: 'contain' }}
                          />
                        )}
                        {logoFile && (
                          <span className="small text-secondary text-truncate">{logoFile.name}</span>
                        )}
                      </div>
                    </div>

                    <div className="col-12 col-md-6">
                      <label className="form-label small fw-semibold text-body">Logo Placement</label>
                      <select
                        className="form-select form-select-sm"
                        value={position}
                        onChange={(e) => {
                          setPosition(e.target.value);
                          setResult(null);
                        }}
                      >
                        <option value="center">Center of Page</option>
                        <option value="diagonal">Center Diagonal (35° Stamp)</option>
                        <option value="tiled">Tiled Repeated Grid</option>
                        <option value="top">Top Header Center</option>
                        <option value="bottom">Bottom Footer Center</option>
                        <option value="bottom-right">Bottom Right Corner (Signature / Seal)</option>
                      </select>
                    </div>

                    <div className="col-12 col-md-6">
                      <label className="form-label small text-secondary mb-1">
                        Logo Size: <strong className="text-body">{logoScalePct}% of page width</strong>
                      </label>
                      <input
                        type="range"
                        className="form-range"
                        min="8"
                        max="75"
                        step="1"
                        value={logoScalePct}
                        onChange={(e) => {
                          setLogoScalePct(Number(e.target.value));
                          setResult(null);
                        }}
                      />
                    </div>

                    <div className="col-12 col-md-6">
                      <label className="form-label small text-secondary mb-1">
                        Logo Opacity: <strong className="text-body">{Math.round(opacity * 100)}%</strong>
                      </label>
                      <input
                        type="range"
                        className="form-range"
                        min="0.08"
                        max="1.0"
                        step="0.02"
                        value={opacity}
                        onChange={(e) => {
                          setOpacity(Number(e.target.value));
                          setResult(null);
                        }}
                      />
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Section 2: Page Numbers Controls */}
          <div className="p-3 rounded-4 bg-body-tertiary border mb-4">
            <div className="form-check form-switch mb-2">
              <input
                className="form-check-input"
                type="checkbox"
                id="togglePageNumbers"
                checked={enablePageNumbers}
                onChange={(e) => {
                  setEnablePageNumbers(e.target.checked);
                  setResult(null);
                }}
              />
              <label className="form-check-label fw-bold small text-body" htmlFor="togglePageNumbers">
                Add Automatic Page Numbers
              </label>
            </div>

            {enablePageNumbers && (
              <div className="row g-3 mt-1">
                <div className="col-12 col-md-6">
                  <label className="form-label small fw-semibold text-body">Number Format</label>
                  <select
                    className="form-select form-select-sm"
                    value={pageNumFormat}
                    onChange={(e) => {
                      setPageNumFormat(e.target.value);
                      setResult(null);
                    }}
                  >
                    <option value="page-of">Page 1 of {pageCount}</option>
                    <option value="number-only">1, 2, 3...</option>
                  </select>
                </div>

                <div className="col-12 col-md-6">
                  <label className="form-label small fw-semibold text-body">Alignment</label>
                  <select
                    className="form-select form-select-sm"
                    value={pageNumPosition}
                    onChange={(e) => {
                      setPageNumPosition(e.target.value);
                      setResult(null);
                    }}
                  >
                    <option value="bottom-right">Bottom Right</option>
                    <option value="bottom-center">Bottom Center</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="text-center">
            <button
              type="button"
              className="btn rounded-pill px-5 py-2 fw-semibold text-white"
              style={{ backgroundColor: '#0891b2' }}
              onClick={handleApply}
              disabled={processing}
            >
              {processing ? 'Applying to PDF...' : 'Apply Watermark & Save PDF'}
            </button>
          </div>
        </div>
      )}

      {error && <div className="alert alert-danger small mt-3 mb-0">{error}</div>}

      {result && (
        <div className="p-4 rounded-4 bg-body-tertiary border text-center mt-4">
          <p className="fw-bold text-success mb-2">
            Watermarked PDF Ready! ({result.pages} page{result.pages > 1 ? 's' : ''} •{' '}
            {formatBytes(result.size)})
          </p>
          <a
            href={result.url}
            download={result.name}
            className="btn btn-success rounded-pill px-4 py-2 fw-semibold"
          >
            <i className="bi bi-download me-2"></i>Download Watermarked PDF ({result.name})
          </a>
        </div>
      )}
    </div>
  );
}