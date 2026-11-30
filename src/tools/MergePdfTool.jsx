import React, { useState } from 'react';
import { PDFDocument } from 'pdf-lib';

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function MergePdfTool() {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [resultUrl, setResultUrl] = useState(null);
  const [resultInfo, setResultInfo] = useState(null);
  const [error, setError] = useState('');

  const handleFilesAdded = (e) => {
    const selected = Array.from(e.target.files || []).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (!selected.length) return;
    setFiles((prev) => [...prev, ...selected]);
    setResultUrl(null);
    setError('');
  };

  const moveItem = (index, direction) => {
    const updated = [...files];
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= updated.length) return;
    [updated[index], updated[targetIdx]] = [updated[targetIdx], updated[index]];
    setFiles(updated);
    setResultUrl(null);
  };

  const removeItem = (index) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    setResultUrl(null);
  };

  const handleMerge = async () => {
    if (files.length < 2) {
      setError('Please add at least 2 PDF files to merge.');
      return;
    }
    setLoading(true);
    setError('');

    try {
      const mergedPdf = await PDFDocument.create();

      for (const file of files) {
        const bytes = await file.arrayBuffer();
        const pdf = await PDFDocument.load(bytes);
        const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
        copiedPages.forEach((page) => mergedPdf.addPage(page));
      }

      const mergedBytes = await mergedPdf.save();
      const blob = new Blob([mergedBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);

      setResultUrl(url);
      setResultInfo({
        size: blob.size,
        pages: mergedPdf.getPageCount(),
      });
    } catch (err) {
      console.error(err);
      setError(`Merge failed: ${err?.message || 'Ensure none of the PDFs are password-protected.'}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      <label
        className="border border-2 border-dashed rounded-4 p-4 text-center d-block mb-4"
        style={{ cursor: 'pointer', borderColor: '#ef4444' }}
      >
        <input
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="d-none"
          onChange={handleFilesAdded}
        />
        <i className="bi bi-file-earmark-plus-fill fs-1 mb-2 d-block text-danger"></i>
        <h2 className="h5 fw-bold text-body mb-1">
          {files.length === 0 ? 'Select PDF Files to Merge' : 'Add More PDF Files'}
        </h2>
        <p className="text-secondary small mb-0">
          Select multiple PDFs, reorder them, and merge 100% locally in your browser.
        </p>
      </label>

      {files.length > 0 && (
        <div>
          <div className="d-flex justify-content-between align-items-center mb-2">
            <span className="small fw-semibold text-body">
              Selected Files ({files.length}) — Drag order using arrows
            </span>
            <button
              type="button"
              className="btn btn-sm btn-link text-danger text-decoration-none p-0"
              onClick={() => {
                setFiles([]);
                setResultUrl(null);
              }}
            >
              Clear All
            </button>
          </div>

          <ul className="list-group mb-4">
            {files.map((f, idx) => (
              <li
                key={`${f.name}-${idx}`}
                className="list-group-item d-flex align-items-center justify-content-between gap-2 bg-body-tertiary"
              >
                <div className="text-truncate small">
                  <span className="badge bg-danger me-2">{idx + 1}</span>
                  <strong className="text-body">{f.name}</strong>{' '}
                  <span className="text-secondary">({formatBytes(f.size)})</span>
                </div>
                <div className="d-flex gap-1">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    disabled={idx === 0 || loading}
                    onClick={() => moveItem(idx, -1)}
                    title="Move Up"
                  >
                    <i className="bi bi-arrow-up"></i>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    disabled={idx === files.length - 1 || loading}
                    onClick={() => moveItem(idx, 1)}
                    title="Move Down"
                  >
                    <i className="bi bi-arrow-down"></i>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-danger"
                    disabled={loading}
                    onClick={() => removeItem(idx)}
                    title="Remove"
                  >
                    <i className="bi bi-x-lg"></i>
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="text-center">
            <button
              type="button"
              className="btn btn-danger rounded-pill px-5 py-2 fw-semibold"
              onClick={handleMerge}
              disabled={loading || files.length < 2}
            >
              {loading ? 'Merging PDFs...' : `Merge ${files.length} PDFs Now`}
            </button>
          </div>
        </div>
      )}

      {error && <div className="alert alert-danger small mt-3 mb-0">{error}</div>}

      {resultUrl && resultInfo && (
        <div className="p-4 rounded-4 bg-body-tertiary border text-center mt-4">
          <p className="fw-bold text-success mb-2">
            Merged Successfully! ({resultInfo.pages} total pages • {formatBytes(resultInfo.size)})
          </p>
          <a
            href={resultUrl}
            download="merged-snapcat-pdfman.pdf"
            className="btn btn-success rounded-pill px-4 py-2 fw-semibold"
          >
            <i className="bi bi-download me-2"></i>Download Merged PDF
          </a>
        </div>
      )}
    </div>
  );
}