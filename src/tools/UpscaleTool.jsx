import React, { useState } from 'react';
import { runFastAIUpscale, runFastDeblur } from '../utils/upscaleEngine';

export default function UpscaleTool() {
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [mode, setMode] = useState('upscale-4x'); // 'upscale-4x' | 'deblur'
  const [deblurStrength, setDeblurStrength] = useState(1.5);
  const [result, setResult] = useState(null);
  const [sliderPos, setSliderPos] = useState(50);
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setResult(null);
    setError('');
  };

  const handleProcess = async () => {
    if (!file) return;
    setLoading(true);
    setProgress(0);
    setError('');

    try {
      const output =
        mode === 'deblur'
          ? await runFastDeblur(file, deblurStrength, (pct) => setProgress(pct))
          : await runFastAIUpscale(file, (pct) => setProgress(pct));

      setResult(output);
      setSliderPos(50);
    } catch (err) {
      console.error(err);
      setError(`Processing error: ${err?.message || 'Unable to process image in browser.'}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!file ? (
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
          <i className="bi bi-stars fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select Image to Upscale 4× or Deblur</h2>
          <p className="text-secondary small mb-0">
            Fast GPU browser AI &amp; edge restoration (JPG, PNG, WebP). Zero server uploads.
          </p>
        </label>
      ) : (
        <div>
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 pb-3 border-bottom">
            <div className="small text-secondary">
              <strong className="text-body">{file.name}</strong> ({(file.size / 1024).toFixed(1)} KB)
            </div>
            <div className="d-flex gap-2">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                onClick={() => {
                  setFile(null);
                  setResult(null);
                }}
                disabled={loading}
              >
                Change Image
              </button>
              <button
                type="button"
                className="btn btn-sm btn-snapcat rounded-pill px-4 fw-semibold"
                onClick={handleProcess}
                disabled={loading}
              >
                {loading
                  ? progress === 0
                    ? 'Starting...'
                    : `Processing... ${progress}%`
                  : mode === 'deblur'
                  ? 'Deblur & Sharpen Now'
                  : 'Upscale 4× Now'}
              </button>
            </div>
          </div>

          {/* Mode Selector */}
          <div className="row g-2 mb-3">
            <div className="col-12 col-md-6">
              <button
                type="button"
                onClick={() => {
                  setMode('upscale-4x');
                  setResult(null);
                }}
                disabled={loading}
                className={`w-100 text-start p-3 rounded-4 border ${
                  mode === 'upscale-4x' ? 'border-2 bg-body-tertiary shadow-sm' : 'bg-body border-secondary-subtle'
                }`}
                style={{ borderColor: mode === 'upscale-4x' ? 'var(--primary-orange)' : undefined }}
              >
                <div className="fw-bold small text-body">🚀 AI 4× Super-Resolution (~1.5s)</div>
                <div className="text-secondary" style={{ fontSize: '0.76rem' }}>
                  GPU-accelerated 4× resolution boost for small photos, logos &amp; screenshots
                </div>
              </button>
            </div>

            <div className="col-12 col-md-6">
              <button
                type="button"
                onClick={() => {
                  setMode('deblur');
                  setResult(null);
                }}
                disabled={loading}
                className={`w-100 text-start p-3 rounded-4 border ${
                  mode === 'deblur' ? 'border-2 bg-body-tertiary shadow-sm' : 'bg-body border-secondary-subtle'
                }`}
                style={{ borderColor: mode === 'deblur' ? 'var(--primary-orange)' : undefined }}
              >
                <div className="fw-bold small text-body">✨ Instant Deblur &amp; Clarity (~0.3s)</div>
                <div className="text-secondary" style={{ fontSize: '0.76rem' }}>
                  Sharpens soft focus, blurry faces, and scanned text without freezing
                </div>
              </button>
            </div>
          </div>

          {/* Deblur Strength Slider when Deblur is selected */}
          {mode === 'deblur' && (
            <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
              <label htmlFor="deblurRange" className="form-label small fw-semibold mb-1">
                Deblur &amp; Edge Clarity Strength: {Math.round(deblurStrength * 100)}%
              </label>
              <input
                id="deblurRange"
                type="range"
                className="form-range"
                min="0.6"
                max="2.5"
                step="0.1"
                value={deblurStrength}
                disabled={loading}
                onChange={(e) => {
                  setDeblurStrength(Number(e.target.value));
                  setResult(null);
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

          {error && <div className="alert alert-danger small">{error}</div>}

          {!result ? (
            <div className="p-3 border rounded-4 bg-body-tertiary text-center">
              <div className="badge bg-secondary mb-2">Original Preview</div>
              <img
                src={previewUrl}
                alt="Original upload"
                className="img-fluid rounded-3 d-block mx-auto"
                style={{ maxHeight: '360px', objectFit: 'contain' }}
              />
            </div>
          ) : (
            <div className="p-4 border rounded-4 bg-body-tertiary text-center">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <span className="badge bg-secondary">Left: Original</span>
                <span className="badge bg-success">
                  Right: Enhanced ({result.width} × {result.height} px)
                </span>
              </div>

              <div
                className="position-relative d-inline-block overflow-hidden rounded-3 border shadow-sm mb-3"
                style={{ maxWidth: '100%', maxHeight: '460px' }}
              >
                <img
                  src={result.url}
                  alt="Enhanced output"
                  className="d-block"
                  style={{ maxWidth: '100%', maxHeight: '460px', width: 'auto', height: 'auto' }}
                />
                <div
                  className="position-absolute top-0 start-0 h-100 overflow-hidden"
                  style={{ width: `${sliderPos}%`, borderRight: '2px solid #f97316' }}
                >
                  <img
                    src={previewUrl}
                    alt="Original comparison"
                    style={{
                      height: '100%',
                      maxHeight: '460px',
                      width: 'auto',
                      maxWidth: 'none',
                    }}
                  />
                </div>
              </div>

              <div className="mx-auto mb-3" style={{ maxWidth: '420px' }}>
                <label htmlFor="compareSlider" className="form-label small text-secondary mb-1">
                  Slide to Compare Original vs. Enhanced ({sliderPos}%)
                </label>
                <input
                  id="compareSlider"
                  type="range"
                  className="form-range"
                  min="0"
                  max="100"
                  value={sliderPos}
                  onChange={(e) => setSliderPos(Number(e.target.value))}
                />
              </div>

              <a
                href={result.url}
                download={`enhanced-${file.name.replace(/\.[^/.]+$/, '')}.png`}
                className="btn btn-success rounded-pill px-4 py-2 fw-semibold"
              >
                <i className="bi bi-download me-2"></i>Download HD PNG ({result.width} × {result.height})
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}