import React, { useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parsePageSelection(rangeStr, totalPages) {
  if (!rangeStr.trim()) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = new Set();
  const parts = rangeStr
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [sRaw, eRaw] = part.split('-').map((s) => s.trim());
      const start = parseInt(sRaw, 10);
      const end = parseInt(eRaw, 10);
      if (isNaN(start) || isNaN(end) || start < 1 || end > totalPages || start > end) {
        throw new Error(`Invalid range "${part}". Enter pages between 1 and ${totalPages}.`);
      }
      for (let p = start; p <= end; p++) pages.add(p);
    } else {
      const p = parseInt(part, 10);
      if (isNaN(p) || p < 1 || p > totalPages) {
        throw new Error(`Invalid page "${part}". Enter pages between 1 and ${totalPages}.`);
      }
      pages.add(p);
    }
  }
  return Array.from(pages).sort((a, b) => a - b);
}

export default function PdfToImageTool() {
  const [file, setFile] = useState(null);
  const [totalPages, setTotalPages] = useState(0);
  const [format, setFormat] = useState('jpeg'); // 'jpeg' | 'png'
  const [scale, setScale] = useState(2); // 1 | 2 | 3
  const [quality, setQuality] = useState(0.92);
  const [pageRange, setPageRange] = useState('');
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(false);
  const [images, setImages] = useState([]);
  const [error, setError] = useState('');

  const handleFileChange = async (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    setError('');
    setImages([]);
    setLoading(true);

    try {
      const arrayBuffer = await selected.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      setFile(selected);
      setTotalPages(pdf.numPages);
      setPageRange('');
    } catch (err) {
      console.error(err);
      setError('Unable to read PDF. Ensure the file is valid and not password-protected.');
      setFile(null);
    } finally {
      setLoading(false);
    }
  };

  const handleConvert = async () => {
    if (!file || totalPages === 0) return;
    setLoading(true);
    setProgress(5);
    setError('');
    setImages([]);

    try {
      const targetPages = parsePageSelection(pageRange, totalPages);
      if (targetPages.length === 0) {
        throw new Error('No valid pages selected.');
      }

      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      const baseName = file.name.replace(/\.pdf$/i, '');
      const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
      const ext = format === 'png' ? 'png' : 'jpg';

      const rendered = [];

      for (let i = 0; i < targetPages.length; i++) {
        const pageNum = targetPages[i];
        const page = await pdf.getPage(pageNum);
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d');

        // Fill solid white background so transparent PDF regions don't turn black in JPG
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({ canvasContext: ctx, viewport }).promise;

        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, mimeType, format === 'jpeg' ? quality : undefined)
        );

        rendered.push({
          pageNum,
          name: `${baseName}-page-${pageNum}.${ext}`,
          url: URL.createObjectURL(blob),
          size: blob.size,
          width: canvas.width,
          height: canvas.height,
        });

        setProgress(Math.round(((i + 1) / targetPages.length) * 100));
        await new Promise((r) => setTimeout(r, 0));
      }

      setImages(rendered);
    } catch (err) {
      console.error(err);
      setError(err?.message || 'Failed to render PDF pages into images.');
    } finally {
      setLoading(false);
    }
  };

  const downloadAll = () => {
    images.forEach((img, idx) => {
      setTimeout(() => {
        const a = document.createElement('a');
        a.href = img.url;
        a.download = img.name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }, idx * 160);
    });
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!file ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: '#eab308' }}
        >
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-file-earmark-image-fill fs-1 mb-2 d-block" style={{ color: '#eab308' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select PDF File to Convert to JPG or PNG</h2>
          <p className="text-secondary small mb-0">
            Render PDF pages into high-resolution JPG or PNG images locally in your browser. Zero uploads.
          </p>
        </label>
      ) : (
        <div>
          {/* File Header */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              <strong className="text-body">{file.name}</strong> ({formatBytes(file.size)} •{' '}
              <span className="text-body fw-semibold">{totalPages} pages</span>)
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3"
              onClick={() => {
                setFile(null);
                setImages([]);
                setError('');
              }}
              disabled={loading}
            >
              Change PDF
            </button>
          </div>

          {/* Conversion Settings */}
          <div className="row g-3 mb-4">
            <div className="col-12 col-md-4">
              <label className="form-label small fw-semibold text-body">Image Format</label>
              <div className="btn-group w-100" role="group">
                <button
                  type="button"
                  onClick={() => {
                    setFormat('jpeg');
                    setImages([]);
                  }}
                  className={`btn btn-sm ${
                    format === 'jpeg' ? 'btn-snapcat text-white fw-semibold' : 'btn-outline-secondary'
                  }`}
                >
                  JPG (Smaller Size)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFormat('png');
                    setImages([]);
                  }}
                  className={`btn btn-sm ${
                    format === 'png' ? 'btn-snapcat text-white fw-semibold' : 'btn-outline-secondary'
                  }`}
                >
                  PNG (Lossless HD)
                </button>
              </div>
            </div>

            <div className="col-12 col-md-4">
              <label className="form-label small fw-semibold text-body">Resolution / DPI Quality</label>
              <select
                className="form-select form-select-sm"
                value={scale}
                disabled={loading}
                onChange={(e) => {
                  setScale(Number(e.target.value));
                  setImages([]);
                }}
              >
                <option value={1}>Standard (72 DPI — Fast)</option>
                <option value={2}>High Definition (144 DPI — Recommended)</option>
                <option value={3}>Ultra Print Quality (216 DPI)</option>
              </select>
            </div>

            <div className="col-12 col-md-4">
              <label className="form-label small fw-semibold text-body">
                Pages (leave blank for all {totalPages})
              </label>
              <input
                type="text"
                className="form-control form-control-sm"
                placeholder={`e.g., 1-${Math.min(3, totalPages)}`}
                value={pageRange}
                disabled={loading}
                onChange={(e) => {
                  setPageRange(e.target.value);
                  setImages([]);
                }}
              />
            </div>
          </div>

          {format === 'jpeg' && (
            <div className="mb-4">
              <label htmlFor="jpgQualityRange" className="form-label small text-secondary mb-1">
                JPG Quality: <strong className="text-body">{Math.round(quality * 100)}%</strong>
              </label>
              <input
                id="jpgQualityRange"
                type="range"
                className="form-range"
                min="0.5"
                max="1.0"
                step="0.02"
                value={quality}
                disabled={loading}
                onChange={(e) => {
                  setQuality(Number(e.target.value));
                  setImages([]);
                }}
              />
            </div>
          )}

          {loading && (
            <div className="progress mb-4" style={{ height: '10px' }}>
              <div
                className="progress-bar progress-bar-striped progress-bar-animated bg-warning"
                style={{ width: `${progress || 15}%` }}
              ></div>
            </div>
          )}

          <div className="text-center">
            <button
              type="button"
              className="btn btn-snapcat rounded-pill px-5 py-2 fw-semibold"
              onClick={handleConvert}
              disabled={loading}
            >
              {loading
                ? `Rendering Pages... ${progress}%`
                : `Convert PDF to ${format.toUpperCase()} Now`}
            </button>
          </div>
        </div>
      )}

      {error && <div className="alert alert-danger small mt-3 mb-0">{error}</div>}

      {images.length > 0 && (
        <div className="mt-4 pt-4 border-top">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <span className="fw-bold text-success">
              Rendered {images.length} {format.toUpperCase()} Image{images.length > 1 ? 's' : ''}!
            </span>
            {images.length > 1 && (
              <button
                type="button"
                className="btn btn-sm btn-success rounded-pill px-3 fw-semibold"
                onClick={downloadAll}
              >
                <i className="bi bi-download me-1"></i>Download All ({images.length})
              </button>
            )}
          </div>

          <div className="row g-3">
            {images.map((img) => (
              <div key={img.pageNum} className="col-12 col-sm-6 col-md-4">
                <div className="card h-100 border rounded-4 p-3 bg-body-tertiary text-center">
                  <div className="small fw-semibold text-body mb-2">
                    Page {img.pageNum}{' '}
                    <span className="text-secondary fw-normal">
                      ({img.width}×{img.height} • {formatBytes(img.size)})
                    </span>
                  </div>
                  <img
                    src={img.url}
                    alt={`Page ${img.pageNum}`}
                    className="img-fluid rounded-3 border mb-3 mx-auto d-block bg-white"
                    style={{ maxHeight: '220px', objectFit: 'contain' }}
                  />
                  <a
                    href={img.url}
                    download={img.name}
                    className="btn btn-sm btn-outline-success rounded-pill px-3 fw-semibold mt-auto"
                  >
                    <i className="bi bi-download me-1"></i>Download {format.toUpperCase()}
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}