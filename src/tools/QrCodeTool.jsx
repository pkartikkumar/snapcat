import React, { useState, useRef, useEffect, useCallback } from 'react';
import qrcode from 'qrcode-generator';
import jsQR from 'jsqr';

const QR_TEMPLATES = [
  { id: 'url', label: 'Website URL / Link', placeholder: 'https://www.snapcat.in' },
  { id: 'upi', label: 'UPI Payment QR (India)', placeholder: '' },
  { id: 'wifi', label: 'Wi-Fi Network Login', placeholder: '' },
  { id: 'text', label: 'Plain Text / Note', placeholder: 'Enter any text, phone number, or message...' },
];

export default function QrCodeTool() {
  const [mode, setMode] = useState('generate'); // 'generate' | 'scan'

  // Generator state
  const [template, setTemplate] = useState('url');
  const [rawText, setRawText] = useState('https://www.snapcat.in');

  // UPI fields
  const [upiId, setUpiId] = useState('');
  const [upiName, setUpiName] = useState('');
  const [upiAmount, setUpiAmount] = useState('');
  const [upiNote, setUpiNote] = useState('');

  // Wi-Fi fields
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPass, setWifiPass] = useState('');
  const [wifiEncryption, setWifiEncryption] = useState('WPA');

  // Styling options
  const [fgColor, setFgColor] = useState('#0f172a');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [qrSize, setQrSize] = useState(512);
  const [errorLevel, setErrorLevel] = useState('H'); // H allows center logo safely
  const [logoImg, setLogoImg] = useState(null);
  const [qrError, setQrError] = useState('');

  // Scanner state
  const [scanPreview, setScanPreview] = useState(null);
  const [scannedText, setScannedText] = useState('');
  const [scanStatus, setScanStatus] = useState('');
  const [copiedScan, setCopiedScan] = useState(false);

  const qrCanvasRef = useRef(null);

  // Build final payload string from active template
  const buildPayload = useCallback(() => {
    if (template === 'upi') {
      if (!upiId.trim()) return '';
      const params = new URLSearchParams();
      params.set('pa', upiId.trim());
      if (upiName.trim()) params.set('pn', upiName.trim());
      if (upiAmount.trim() && Number(upiAmount) > 0) params.set('am', Number(upiAmount).toFixed(2));
      if (upiNote.trim()) params.set('tn', upiNote.trim());
      params.set('cu', 'INR');
      return `upi://pay?${params.toString()}`;
    }

    if (template === 'wifi') {
      if (!wifiSsid.trim()) return '';
      const esc = (s) => s.replace(/([\\;,:"])/g, '\\$1');
      return `WIFI:T:${wifiEncryption};S:${esc(wifiSsid.trim())};P:${esc(wifiPass)};;`;
    }

    return rawText.trim();
  }, [template, rawText, upiId, upiName, upiAmount, upiNote, wifiSsid, wifiPass, wifiEncryption]);

  // Render QR code to HTML5 Canvas
  const renderQrCanvas = useCallback(() => {
    const canvas = qrCanvasRef.current;
    if (!canvas) return;

    const payload = buildPayload();
    canvas.width = qrSize;
    canvas.height = qrSize;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, qrSize, qrSize);

    if (!payload) {
      setQrError('');
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Enter details to preview QR code', qrSize / 2, qrSize / 2);
      return;
    }

    try {
      const qr = qrcode(0, errorLevel);
      qr.addData(payload);
      qr.make();
      setQrError('');

      const count = qr.getModuleCount();
      const quietZone = 3; // modules padding
      const totalModules = count + quietZone * 2;
      const cellSize = qrSize / totalModules;

      ctx.fillStyle = fgColor;
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            const x = Math.floor((c + quietZone) * cellSize);
            const y = Math.floor((r + quietZone) * cellSize);
            const w = Math.ceil(cellSize);
            const h = Math.ceil(cellSize);
            ctx.fillRect(x, y, w, h);
          }
        }
      }

      // Draw optional centered logo with clean white/bg badge
      if (logoImg) {
        const badgeSize = Math.round(qrSize * 0.22);
        const badgeX = Math.round((qrSize - badgeSize) / 2);
        const badgeY = Math.round((qrSize - badgeSize) / 2);
        const pad = Math.round(badgeSize * 0.12);

        ctx.fillStyle = bgColor;
        ctx.beginPath();
        ctx.roundRect(badgeX, badgeY, badgeSize, badgeSize, 12);
        ctx.fill();

        ctx.drawImage(
          logoImg,
          badgeX + pad,
          badgeY + pad,
          badgeSize - pad * 2,
          badgeSize - pad * 2
        );
      }
    } catch (err) {
      setQrError('Content is too long for a single QR code. Shorten the text or lower error correction.');
    }
  }, [buildPayload, qrSize, fgColor, bgColor, errorLevel, logoImg]);

  useEffect(() => {
    if (mode === 'generate') {
      renderQrCanvas();
    }
  }, [mode, renderQrCanvas]);

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      setLogoImg(img);
      setErrorLevel('H'); // High ECC ensures QR scans reliably with center logo
    };
    img.src = URL.createObjectURL(file);
  };

  const handleDownloadPng = () => {
    const canvas = qrCanvasRef.current;
    if (!canvas || !buildPayload()) return;
    canvas.toBlob((blob) => {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `snapcat-qr-${template}.png`;
      link.click();
    }, 'image/png');
  };

  const handleDownloadSvg = () => {
    const payload = buildPayload();
    if (!payload) return;
    const qr = qrcode(0, errorLevel);
    qr.addData(payload);
    qr.make();

    const count = qr.getModuleCount();
    const quiet = 3;
    const total = count + quiet * 2;
    let rects = '';
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          rects += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" fill="${fgColor}"/>`;
        }
      }
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${qrSize}" height="${qrSize}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${bgColor}"/>${rects}</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `snapcat-qr-${template}.svg`;
    link.click();
  };

  const handleScanFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setScannedText('');
    setScanStatus('Scanning image for QR code...');
    setCopiedScan(false);

    const url = URL.createObjectURL(file);
    setScanPreview(url);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);

      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'attemptBoth',
      });

      if (code && code.data) {
        setScannedText(code.data);
        setScanStatus('QR code decoded successfully!');
      } else {
        setScanStatus('No QR code detected in this image. Try cropping closer to the QR code.');
      }
    };
    img.src = url;
  };

  const isUrl = /^https?:\/\//i.test(scannedText.trim());

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {/* Mode Switcher */}
      <div className="d-flex justify-content-center mb-4">
        <div className="btn-group" role="group" aria-label="QR Code Mode">
          <button
            type="button"
            onClick={() => setMode('generate')}
            className={`btn px-4 fw-semibold ${
              mode === 'generate' ? 'btn-snapcat text-white' : 'btn-outline-secondary'
            }`}
          >
            <i className="bi bi-qr-code me-2"></i>Generate QR Code
          </button>
          <button
            type="button"
            onClick={() => setMode('scan')}
            className={`btn px-4 fw-semibold ${
              mode === 'scan' ? 'btn-snapcat text-white' : 'btn-outline-secondary'
            }`}
          >
            <i className="bi bi-qr-code-scan me-2"></i>Scan QR from Image
          </button>
        </div>
      </div>

      {mode === 'generate' ? (
        <div className="row g-4 align-items-start">
          {/* Left Column: QR Content & Style Controls */}
          <div className="col-12 col-md-7">
            <div className="mb-3">
              <label className="form-label small fw-bold text-body mb-1">
                1. Choose QR Code Type
              </label>
              <select
                className="form-select"
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
              >
                {QR_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            {template === 'upi' ? (
              <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
                <div className="row g-2">
                  <div className="col-12 col-sm-6">
                    <label className="form-label small fw-semibold mb-1">UPI ID (VPA) *</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="name@upi or 9876543210@ybl"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                    />
                  </div>
                  <div className="col-12 col-sm-6">
                    <label className="form-label small fw-semibold mb-1">Payee Name</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="Merchant / Receiver Name"
                      value={upiName}
                      onChange={(e) => setUpiName(e.target.value)}
                    />
                  </div>
                  <div className="col-12 col-sm-6">
                    <label className="form-label small fw-semibold mb-1">Amount (INR — Optional)</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      placeholder="Leave blank for any amount"
                      value={upiAmount}
                      onChange={(e) => setUpiAmount(e.target.value)}
                    />
                  </div>
                  <div className="col-12 col-sm-6">
                    <label className="form-label small fw-semibold mb-1">Payment Note</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="Invoice / Order #101"
                      value={upiNote}
                      onChange={(e) => setUpiNote(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            ) : template === 'wifi' ? (
              <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
                <div className="row g-2">
                  <div className="col-12 col-sm-5">
                    <label className="form-label small fw-semibold mb-1">Network Name (SSID) *</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="MyHomeWiFi"
                      value={wifiSsid}
                      onChange={(e) => setWifiSsid(e.target.value)}
                    />
                  </div>
                  <div className="col-12 col-sm-4">
                    <label className="form-label small fw-semibold mb-1">Password</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="Wi-Fi Password"
                      value={wifiPass}
                      onChange={(e) => setWifiPass(e.target.value)}
                    />
                  </div>
                  <div className="col-12 col-sm-3">
                    <label className="form-label small fw-semibold mb-1">Security</label>
                    <select
                      className="form-select form-select-sm"
                      value={wifiEncryption}
                      onChange={(e) => setWifiEncryption(e.target.value)}
                    >
                      <option value="WPA">WPA/WPA2</option>
                      <option value="WEP">WEP</option>
                      <option value="nopass">None</option>
                    </select>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mb-3">
                <label className="form-label small fw-bold text-body mb-1">
                  2. Enter URL or Text Content
                </label>
                <textarea
                  className="form-control"
                  rows={3}
                  placeholder={
                    QR_TEMPLATES.find((t) => t.id === template)?.placeholder || 'Enter content...'
                  }
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                />
              </div>
            )}

            {/* Colors, Size & Center Logo */}
            <div className="p-3 rounded-4 bg-body-tertiary border">
              <div className="row g-3 align-items-center">
                <div className="col-6 col-sm-4">
                  <label className="form-label small fw-semibold mb-1">QR Foreground</label>
                  <div className="d-flex align-items-center gap-2">
                    <input
                      type="color"
                      className="form-control form-control-color"
                      value={fgColor}
                      onChange={(e) => setFgColor(e.target.value)}
                    />
                    <code className="small text-secondary">{fgColor}</code>
                  </div>
                </div>

                <div className="col-6 col-sm-4">
                  <label className="form-label small fw-semibold mb-1">Background</label>
                  <div className="d-flex align-items-center gap-2">
                    <input
                      type="color"
                      className="form-control form-control-color"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                    />
                    <code className="small text-secondary">{bgColor}</code>
                  </div>
                </div>

                <div className="col-12 col-sm-4">
                  <label className="form-label small fw-semibold mb-1">PNG Resolution</label>
                  <select
                    className="form-select form-select-sm"
                    value={qrSize}
                    onChange={(e) => setQrSize(Number(e.target.value))}
                  >
                    <option value={256}>256 × 256 px</option>
                    <option value={512}>512 × 512 px</option>
                    <option value={1024}>1024 × 1024 px (Print)</option>
                  </select>
                </div>

                <div className="col-12 d-flex flex-wrap align-items-center justify-content-between gap-2 pt-2 border-top">
                  <label
                    className="btn btn-sm btn-outline-secondary rounded-pill px-3 mb-0"
                    style={{ cursor: 'pointer' }}
                  >
                    <i className="bi bi-image me-1"></i>
                    {logoImg ? 'Change Center Logo' : 'Add Center Logo (Optional)'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="d-none"
                      onChange={handleLogoUpload}
                    />
                  </label>

                  {logoImg && (
                    <button
                      type="button"
                      className="btn btn-sm btn-link text-danger text-decoration-none p-0"
                      onClick={() => setLogoImg(null)}
                    >
                      Remove Logo
                    </button>
                  )}
                </div>
              </div>
            </div>

            {qrError && <div className="alert alert-danger small mt-3 mb-0">{qrError}</div>}
          </div>

          {/* Right Column: Live QR Preview & Download */}
          <div className="col-12 col-md-5 text-center">
            <div className="p-4 rounded-4 bg-body-tertiary border mb-3">
              <canvas
                ref={qrCanvasRef}
                className="rounded-3 shadow-sm bg-white d-inline-block"
                style={{ maxWidth: '260px', width: '100%', height: 'auto' }}
              />
            </div>

            <div className="d-grid gap-2">
              <button
                type="button"
                className="btn btn-snapcat rounded-pill py-2 fw-semibold"
                onClick={handleDownloadPng}
                disabled={!buildPayload() || Boolean(qrError)}
              >
                <i className="bi bi-download me-2"></i>Download QR Code (PNG)
              </button>
              <button
                type="button"
                className="btn btn-outline-success rounded-pill py-2 fw-semibold"
                onClick={handleDownloadSvg}
                disabled={!buildPayload() || Boolean(qrError)}
              >
                <i className="bi bi-filetype-svg me-2"></i>Download Vector (SVG)
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* QR Scanner Tab */
        <div>
          {!scanPreview ? (
            <label
              className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
              style={{ cursor: 'pointer', borderColor: 'var(--primary-orange)' }}
            >
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="d-none"
                onChange={handleScanFileChange}
              />
              <i className="bi bi-qr-code-scan fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
              <h2 className="h5 fw-bold text-body mb-1">Select Screenshot or Photo Containing a QR Code</h2>
              <p className="text-secondary small mb-0">
                Decode any QR code from an image locally in your browser without uploading to any server.
              </p>
            </label>
          ) : (
            <div className="row g-4 align-items-center">
              <div className="col-12 col-md-5 text-center">
                <div className="p-3 rounded-4 bg-body-tertiary border mb-2">
                  <img
                    src={scanPreview}
                    alt="QR scan preview"
                    className="img-fluid rounded-3"
                    style={{ maxHeight: '260px', objectFit: 'contain' }}
                  />
                </div>
                <label className="btn btn-sm btn-outline-secondary rounded-pill px-3 mb-0" style={{ cursor: 'pointer' }}>
                  Scan Another Image
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="d-none"
                    onChange={handleScanFileChange}
                  />
                </label>
              </div>

              <div className="col-12 col-md-7">
                <div className="small fw-semibold text-secondary mb-2">{scanStatus}</div>
                {scannedText && (
                  <div className="p-3 rounded-4 bg-body-tertiary border">
                    <label className="small fw-bold text-body mb-1 d-block">Decoded QR Content</label>
                    <textarea
                      className="form-control mb-3"
                      rows={4}
                      readOnly
                      value={scannedText}
                    />
                    <div className="d-flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn btn-sm btn-snapcat rounded-pill px-4 fw-semibold"
                        onClick={async () => {
                          await navigator.clipboard.writeText(scannedText);
                          setCopiedScan(true);
                          setTimeout(() => setCopiedScan(false), 1800);
                        }}
                      >
                        <i className={`bi ${copiedScan ? 'bi-check2' : 'bi-clipboard'} me-1`}></i>
                        {copiedScan ? 'Copied!' : 'Copy Content'}
                      </button>

                      {isUrl && (
                        <a
                          href={scannedText.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-sm btn-outline-primary rounded-pill px-4 fw-semibold"
                        >
                          <i className="bi bi-box-arrow-up-right me-1"></i>Open Link
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}