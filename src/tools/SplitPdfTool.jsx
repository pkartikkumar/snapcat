import React, { useState } from 'react';
import { PDFDocument } from 'pdf-lib';

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// Parses strings like "1-3, 5, 8-10" into 0-based sorted unique page indices
function parsePageRanges(rangeStr, totalPages) {
  const indices = new Set();
  const parts = rangeStr
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [startRaw, endRaw] = part.split('-').map((s) => s.trim());
      const start = parseInt(startRaw, 10);
      const end = parseInt(endRaw, 10);
      if (isNaN(start) || isNaN(end) || start < 1 || end > totalPages || start > end) {
        throw new Error(`Invalid range "${part}". Enter pages between 1 and ${totalPages}.`);
      }
      for (let p = start; p <= end; p++) {
        indices.add(p - 1);
      }
    } else {
      const pageNum = parseInt(part, 10);
      if (isNaN(pageNum) || pageNum < 1 || pageNum > totalPages) {
        throw new Error(`Invalid page "${part}". Enter pages between 1 and ${totalPages}.`);
      }
      indices.add(pageNum - 1);
    }
  }

  return Array.from(indices).sort((a, b) => a - b);
}

export default function SplitPdfTool() {
  const [file, setFile] = useState(null);
  const [totalPages, setTotalPages] = useState(0);
  const [mode, setMode] = useState('range'); // 'range' | 'select' | 'all'
  const [rangeInput, setRangeInput] = useState('');
  const [selectedPages, setSelectedPages] = useState([]); // 0-based indices
  const [outputMode, setOutputMode] = useState('single'); // 'single' | 'separate'
  const [loading, setLoading] = useState(false);
  const [outputs, setOutputs] = useState([]);
  const [error, setError] = useState('');

  const handleFileChange = async (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    setError('');
    setOutputs([]);
    setLoading(true);

    try {
      const bytes = await selected.arrayBuffer();
      const pdfDoc = await PDFDocument.load(bytes);
      const count = pdfDoc.getPageCount();

      setFile(selected);
      setTotalPages(count);
      setRangeInput(count > 1 ? `1-${Math.min(2, count)}` : '1');
      setSelectedPages([0]);
    } catch (err) {
      console.error(err);
      setError('Unable to read PDF. Please ensure the file is valid and not password-protected.');
      setFile(null);
    } finally {
      setLoading(false);
    }
  };

  const togglePageChip = (pageIdx) => {
    setSelectedPages((prev) =>
      prev.includes(pageIdx)
        ? prev.filter((p) => p !== pageIdx)
        : [...prev, pageIdx].sort((a, b) => a - b)
    );
    setOutputs([]);
  };

  const handleSplit = async () => {
    if (!file || totalPages === 0) return;
    setLoading(true);
    setError('');
    setOutputs([]);

    try {
      const bytes = await file.arrayBuffer();
      const srcPdf = await PDFDocument.load(bytes);
      const baseName = file.name.replace(/\.pdf$/i, '');

      let targetIndices = [];
      if (mode === 'range') {
        if (!rangeInput.trim()) {
          throw new Error('Please enter page numbers or ranges (e.g., 1-3, 5).');
        }
        targetIndices = parsePageRanges(rangeInput, totalPages);
      } else if (mode === 'select') {
        if (selectedPages.length === 0) {
          throw new Error('Please select at least one page to extract.');
        }
        targetIndices = [...selectedPages].sort((a, b) => a - b);
      } else {
        targetIndices = Array.from({ length: totalPages }, (_, i) => i);
      }

      if (targetIndices.length === 0) {
        throw new Error('No valid pages selected.');
      }

      const generated = [];

      if (mode !== 'all' && outputMode === 'single') {
        const newPdf = await PDFDocument.create();
        const copied = await newPdf.copyPages(srcPdf, targetIndices);
        copied.forEach((p) => newPdf.addPage(p));
        const pdfBytes = await newPdf.save();
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        generated.push({
          name: `${baseName}-extracted.pdf`,
          url: URL.createObjectURL(blob),
          size: blob.size,
          label: `${targetIndices.length} page${targetIndices.length > 1 ? 's' : ''} (${targetIndices
            .map((i) => i + 1)
            .join(', ')})`,
        });
      } else {
        for (const pageIdx of targetIndices) {
          const singlePdf = await PDFDocument.create();
          const [copiedPage] = await singlePdf.copyPages(srcPdf, [pageIdx]);
          singlePdf.addPage(copiedPage);
          const pdfBytes = await singlePdf.save();
          const blob = new Blob([pdfBytes], { type: 'application/pdf' });
          generated.push({
            name: `${baseName}-page-${pageIdx + 1}.pdf`,
            url: URL.createObjectURL(blob),
            size: blob.size,
            label: `Page ${pageIdx + 1}`,
          });
        }
      }

      setOutputs(generated);
    } catch (err) {
      console.error(err);
      setError(err?.message || 'Failed to split PDF.');
    } finally {
      setLoading(false);
    }
  };

  const downloadAll = () => {
    outputs.forEach((item, idx) => {
      setTimeout(() => {
        const link = document.createElement('a');
        link.href = item.url;
        link.download = item.name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }, idx * 150);
    });
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!file ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: '#f97316' }}
        >
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-scissors fs-1 mb-2 d-block" style={{ color: '#f97316' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select PDF File to Split</h2>
          <p className="text-secondary small mb-0">
            Extract specific pages, page ranges, or burst every page into separate PDFs locally.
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
                setOutputs([]);
                setError('');
              }}
              disabled={loading}
            >
              Change PDF
            </button>
          </div>

          {/* Split Mode Selector */}
          <div className="row g-2 mb-4">
            <div className="col-12 col-md-4">
              <button
                type="button"
                onClick={() => {
                  setMode('range');
                  setOutputs([]);
                }}
                className={`w-100 text-start p-3 rounded-4 border ${
                  mode === 'range' ? 'border-2 bg-body-tertiary shadow-sm' : 'bg-body border-secondary-subtle'
                }`}
                style={{ borderColor: mode === 'range' ? '#f97316' : undefined }}
              >
                <div className="fw-bold small text-body">📑 By Page Range</div>
                <div className="text-secondary" style={{ fontSize: '0.76rem' }}>
                  Enter custom ranges like 1-3, 5, 8-10
                </div>
              </button>
            </div>

            <div className="col-12 col-md-4">
              <button
                type="button"
                onClick={() => {
                  setMode('select');
                  setOutputs([]);
                }}
                className={`w-100 text-start p-3 rounded-4 border ${
                  mode === 'select' ? 'border-2 bg-body-tertiary shadow-sm' : 'bg-body border-secondary-subtle'
                }`}
                style={{ borderColor: mode === 'select' ? '#f97316' : undefined }}
              >
                <div className="fw-bold small text-body">☑️ Pick Specific Pages</div>
                <div className="text-secondary" style={{ fontSize: '0.76rem' }}>
                  Click individual page numbers to extract
                </div>
              </button>
            </div>

            <div className="col-12 col-md-4">
              <button
                type="button"
                onClick={() => {
                  setMode('all');
                  setOutputs([]);
                }}
                className={`w-100 text-start p-3 rounded-4 border ${
                  mode === 'all' ? 'border-2 bg-body-tertiary shadow-sm' : 'bg-body border-secondary-subtle'
                }`}
                style={{ borderColor: mode === 'all' ? '#f97316' : undefined }}
              >
                <div className="fw-bold small text-body">✂️ Split Every Page</div>
                <div className="text-secondary" style={{ fontSize: '0.76rem' }}>
                  Save all {totalPages} pages as individual PDFs
                </div>
              </button>
            </div>
          </div>

          {/* Mode Controls */}
          {mode === 'range' && (
            <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
              <label htmlFor="pageRangeInput" className="form-label small fw-semibold text-body mb-1">
                Pages or Ranges to Extract (1 to {totalPages})
              </label>
              <input
                id="pageRangeInput"
                type="text"
                className="form-control"
                placeholder="e.g., 1-3, 5, 7-9"
                value={rangeInput}
                onChange={(e) => {
                  setRangeInput(e.target.value);
                  setOutputs([]);
                }}
              />
            </div>
          )}

          {mode === 'select' && (
            <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <span className="small fw-semibold text-body">
                  Click Pages to Extract ({selectedPages.length} of {totalPages} selected)
                </span>
                <div className="d-flex gap-2">
                  <button
                    type="button"
                    className="btn btn-sm btn-link p-0 text-decoration-none"
                    onClick={() => setSelectedPages(Array.from({ length: totalPages }, (_, i) => i))}
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-link text-danger p-0 text-decoration-none"
                    onClick={() => setSelectedPages([])}
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="d-flex flex-wrap gap-2" style={{ maxHeight: '200px', overflowY: 'auto' }}>
                {Array.from({ length: totalPages }, (_, idx) => {
                  const active = selectedPages.includes(idx);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => togglePageChip(idx)}
                      className={`btn btn-sm rounded-3 fw-semibold ${
                        active ? 'btn-snapcat text-white' : 'btn-outline-secondary'
                      }`}
                      style={{ minWidth: '52px' }}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Output Packaging Toggle (for range & select modes) */}
          {mode !== 'all' && (
            <div className="d-flex flex-wrap align-items-center gap-3 mb-4 small">
              <span className="fw-semibold text-body">Output Format:</span>
              <div className="form-check mb-0">
                <input
                  className="form-check-input"
                  type="radio"
                  name="splitOutputMode"
                  id="outSingle"
                  checked={outputMode === 'single'}
                  onChange={() => {
                    setOutputMode('single');
                    setOutputs([]);
                  }}
                />
                <label className="form-check-label text-secondary" htmlFor="outSingle">
                  Merge extracted pages into 1 PDF
                </label>
              </div>
              <div className="form-check mb-0">
                <input
                  className="form-check-input"
                  type="radio"
                  name="splitOutputMode"
                  id="outSeparate"
                  checked={outputMode === 'separate'}
                  onChange={() => {
                    setOutputMode('separate');
                    setOutputs([]);
                  }}
                />
                <label className="form-check-label text-secondary" htmlFor="outSeparate">
                  Save each page as a separate PDF
                </label>
              </div>
            </div>
          )}

          <div className="text-center">
            <button
              type="button"
              className="btn btn-snapcat rounded-pill px-5 py-2 fw-semibold"
              onClick={handleSplit}
              disabled={loading}
            >
              {loading ? 'Splitting PDF...' : 'Split PDF Now'}
            </button>
          </div>
        </div>
      )}

      {error && <div className="alert alert-danger small mt-3 mb-0">{error}</div>}

      {outputs.length > 0 && (
        <div className="p-4 rounded-4 bg-body-tertiary border mt-4">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <span className="fw-bold text-success">
              Split Complete! ({outputs.length} file{outputs.length > 1 ? 's' : ''} ready)
            </span>
            {outputs.length > 1 && (
              <button
                type="button"
                className="btn btn-sm btn-success rounded-pill px-3 fw-semibold"
                onClick={downloadAll}
              >
                <i className="bi bi-download me-1"></i>Download All ({outputs.length})
              </button>
            )}
          </div>

          <ul className="list-group">
            {outputs.map((item, idx) => (
              <li
                key={idx}
                className="list-group-item d-flex align-items-center justify-content-between gap-2 bg-body"
              >
                <div className="small text-truncate">
                  <strong className="text-body">{item.name}</strong>{' '}
                  <span className="text-secondary">
                    ({item.label} • {formatBytes(item.size)})
                  </span>
                </div>
                <a
                  href={item.url}
                  download={item.name}
                  className="btn btn-sm btn-outline-success rounded-pill px-3 fw-semibold"
                >
                  Download
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}