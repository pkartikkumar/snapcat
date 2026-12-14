import React, { useState } from 'react';

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// Detect image MIME type from raw Base64 magic bytes if Data URI header is omitted
function detectMimeFromBase64(cleanBase64) {
  if (cleanBase64.startsWith('iVBORw0KGgo')) return 'image/png';
  if (cleanBase64.startsWith('/9j/')) return 'image/jpeg';
  if (cleanBase64.startsWith('R0lGOD')) return 'image/gif';
  if (cleanBase64.startsWith('UklGR')) return 'image/webp';
  if (cleanBase64.startsWith('PHN2Zy') || cleanBase64.startsWith('PD94bW')) return 'image/svg+xml';
  if (cleanBase64.startsWith('AAABAA')) return 'image/x-icon';
  return 'image/png';
}

const MIME_TO_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/x-icon': 'ico',
  'image/bmp': 'bmp',
};

export default function ImageToBase64Tool() {
  const [mode, setMode] = useState('encode'); // 'encode' | 'decode'

  // Encoder state
  const [file, setFile] = useState(null);
  const [dataUri, setDataUri] = useState('');
  const [outputFormat, setOutputFormat] = useState('data-uri'); // 'data-uri' | 'raw' | 'html' | 'css'
  const [copiedKey, setCopiedKey] = useState('');

  // Decoder state
  const [base64Input, setBase64Input] = useState('');
  const [decodedResult, setDecodedResult] = useState(null);
  const [decodeError, setDecodeError] = useState('');

  const handleEncodeFile = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    setFile(selected);
    setCopiedKey('');

    const reader = new FileReader();
    reader.onload = () => {
      setDataUri(String(reader.result || ''));
    };
    reader.readAsDataURL(selected);
  };

  const rawBase64 = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri;

  const getFormattedOutput = () => {
    if (!dataUri) return '';
    if (outputFormat === 'raw') return rawBase64;
    if (outputFormat === 'html') return `<img src="${dataUri}" alt="${file?.name || 'image'}" />`;
    if (outputFormat === 'css') return `background-image: url("${dataUri}");`;
    return dataUri;
  };

  const handleCopy = async (text, key) => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const handleDownloadTxt = () => {
    const content = getFormattedOutput();
    if (!content) return;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${(file?.name || 'image').replace(/\.[^/.]+$/, '')}-base64.txt`;
    link.click();
  };

  const handleDecodeBase64 = () => {
    setDecodeError('');
    setDecodedResult(null);

    const trimmed = base64Input.trim();
    if (!trimmed) {
      setDecodeError('Paste a Base64 string or Data URI first.');
      return;
    }

    try {
      let mime = 'image/png';
      let pureBase64 = trimmed;

      const dataUriMatch = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
      if (dataUriMatch) {
        mime = dataUriMatch[1].toLowerCase();
        pureBase64 = dataUriMatch[2];
      } else {
        // Strip whitespace/newlines if pasted from multi-line JSON or email
        pureBase64 = trimmed.replace(/\s+/g, '');
        mime = detectMimeFromBase64(pureBase64);
      }

      const binaryStr = atob(pureBase64);
      const len = binaryStr.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }

      const blob = new Blob([bytes], { type: mime });
      const url = URL.createObjectURL(blob);
      const ext = MIME_TO_EXT[mime] || 'png';

      // Verify the decoded bytes actually render as a valid image
      const img = new Image();
      img.onload = () => {
        setDecodedResult({
          url,
          mime,
          ext,
          size: blob.size,
          width: img.width,
          height: img.height,
        });
      };
      img.onerror = () => {
        setDecodeError('The Base64 string decoded cleanly, but it is not a valid image file.');
      };
      img.src = url;
    } catch (err) {
      setDecodeError('Invalid Base64 input. Check that no characters are missing or corrupted.');
    }
  };

  const formattedCode = getFormattedOutput();

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {/* Mode Switcher */}
      <div className="d-flex justify-content-center mb-4">
        <div className="btn-group" role="group" aria-label="Base64 Mode">
          <button
            type="button"
            onClick={() => setMode('encode')}
            className={`btn px-4 fw-semibold ${
              mode === 'encode' ? 'btn-snapcat text-white' : 'btn-outline-secondary'
            }`}
          >
            <i className="bi bi-file-earmark-code me-2"></i>Image → Base64
          </button>
          <button
            type="button"
            onClick={() => setMode('decode')}
            className={`btn px-4 fw-semibold ${
              mode === 'decode' ? 'btn-snapcat text-white' : 'btn-outline-secondary'
            }`}
          >
            <i className="bi bi-image me-2"></i>Base64 → Image
          </button>
        </div>
      </div>

      {mode === 'encode' ? (
        !file ? (
          <label
            className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
            style={{ cursor: 'pointer', borderColor: 'var(--primary-orange)' }}
          >
            <input
              type="file"
              accept="image/*"
              className="d-none"
              onChange={handleEncodeFile}
            />
            <i className="bi bi-code-square fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
            <h2 className="h5 fw-bold text-body mb-1">Select Image to Convert to Base64 / Data URI</h2>
            <p className="text-secondary small mb-0">
              Encode PNG, JPG, WebP, SVG, GIF, or ICO files into Base64 strings, Data URIs, HTML &lt;img&gt; tags, or CSS snippets locally.
            </p>
          </label>
        ) : (
          <div>
            {/* Top Bar */}
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
              <div className="small text-secondary">
                <strong className="text-body">{file.name}</strong> ({formatBytes(file.size)}) → Base64 length:{' '}
                <strong className="text-body">{rawBase64.length.toLocaleString()} chars</strong>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                onClick={() => {
                  setFile(null);
                  setDataUri('');
                }}
              >
                Change Image
              </button>
            </div>

            <div className="row g-4 align-items-start">
              {/* Left Column: Preview & Format Selector */}
              <div className="col-12 col-md-4 text-center">
                <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
                  <img
                    src={dataUri}
                    alt="Base64 preview"
                    className="img-fluid rounded-3"
                    style={{ maxHeight: '220px', objectFit: 'contain' }}
                  />
                </div>

                <div className="text-start">
                  <label className="form-label small fw-bold text-body mb-1">Output Snippet Format</label>
                  <select
                    className="form-select form-select-sm"
                    value={outputFormat}
                    onChange={(e) => setOutputFormat(e.target.value)}
                  >
                    <option value="data-uri">Full Data URI (data:image/...;base64,...)</option>
                    <option value="raw">Raw Base64 String Only</option>
                    <option value="html">HTML &lt;img&gt; Tag</option>
                    <option value="css">CSS background-image</option>
                  </select>
                </div>
              </div>

              {/* Right Column: Copyable Base64 Output */}
              <div className="col-12 col-md-8">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                  <label htmlFor="base64OutputBox" className="small fw-bold text-body mb-0">
                    Encoded Output
                  </label>
                  <div className="d-flex gap-2">
                    <button
                      type="button"
                      className="btn btn-sm btn-snapcat rounded-pill px-3 fw-semibold"
                      onClick={() => handleCopy(formattedCode, 'main')}
                    >
                      <i className={`bi ${copiedKey === 'main' ? 'bi-check2' : 'bi-clipboard'} me-1`}></i>
                      {copiedKey === 'main' ? 'Copied!' : 'Copy Code'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                      onClick={handleDownloadTxt}
                    >
                      <i className="bi bi-download me-1"></i>.TXT
                    </button>
                  </div>
                </div>

                <textarea
                  id="base64OutputBox"
                  className="form-control font-monospace small rounded-4 bg-body-tertiary"
                  rows={10}
                  readOnly
                  value={formattedCode}
                />
              </div>
            </div>
          </div>
        )
      ) : (
        /* Base64 -> Image Decoder */
        <div>
          <label htmlFor="base64DecodeInput" className="form-label small fw-bold text-body mb-1">
            Paste Base64 String or Data URI
          </label>
          <textarea
            id="base64DecodeInput"
            className="form-control font-monospace small rounded-4 bg-body-tertiary mb-3"
            rows={6}
            placeholder="Paste data:image/png;base64,iVBORw0KGgo... or raw Base64 string here..."
            value={base64Input}
            onChange={(e) => setBase64Input(e.target.value)}
          />

          <div className="d-flex flex-wrap gap-2 mb-3">
            <button
              type="button"
              className="btn btn-snapcat rounded-pill px-4 py-2 fw-semibold"
              onClick={handleDecodeBase64}
            >
              Decode Base64 to Image
            </button>
            {base64Input && (
              <button
                type="button"
                className="btn btn-outline-secondary rounded-pill px-3"
                onClick={() => {
                  setBase64Input('');
                  setDecodedResult(null);
                  setDecodeError('');
                }}
              >
                Clear
              </button>
            )}
          </div>

          {decodeError && <div className="alert alert-danger small mb-0">{decodeError}</div>}

          {decodedResult && (
            <div className="p-4 rounded-4 bg-body-tertiary border text-center mt-3">
              <div className="small text-secondary mb-3">
                Detected Type: <strong className="text-body">{decodedResult.mime}</strong> •{' '}
                <strong className="text-body">
                  {decodedResult.width} × {decodedResult.height} px
                </strong>{' '}
                • <strong>{formatBytes(decodedResult.size)}</strong>
              </div>
              <div className="mb-3">
                <img
                  src={decodedResult.url}
                  alt="Decoded Base64 output"
                  className="img-fluid rounded-3 shadow-sm bg-white"
                  style={{ maxHeight: '320px', objectFit: 'contain' }}
                />
              </div>
              <a
                href={decodedResult.url}
                download={`decoded-image.${decodedResult.ext}`}
                className="btn btn-success rounded-pill px-4 py-2 fw-semibold"
              >
                <i className="bi bi-download me-2"></i>Download Image (.{decodedResult.ext.toUpperCase()})
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}