import React, { useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { PDFDocument, degrees } from 'pdf-lib';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function OrganizePdfTool() {
  const [file, setFile] = useState(null);
  const [pages, setPages] = useState([]); // [{ uid, origIndex, pageNum, thumbUrl, rotation }]
  const [dragIdx, setDragIdx] = useState(null);
  const [loadingThumbnails, setLoadingThumbnails] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleFileChange = async (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    setFile(selected);
    setPages([]);
    setResult(null);
    setError('');
    setLoadingThumbnails(true);

    try {
      const arrayBuffer = await selected.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      const numPages = pdf.numPages;
      const renderedPages = [];

      for (let pageNum = 1; pageNum <= numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const viewport = page.getViewport({ scale: 0.45 });

        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport }).promise;

        renderedPages.push({
          uid: `page-${pageNum}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          origIndex: pageNum - 1,
          pageNum,
          thumbUrl: canvas.toDataURL('image/jpeg', 0.82),
          rotation: 0, // delta degrees added on top of existing page rotation
        });

        await new Promise((r) => setTimeout(r, 0));
      }

      setPages(renderedPages);
    } catch (err) {
      console.error(err);
      setError('Unable to load PDF pages. Please ensure the file is valid and not password-protected.');
      setFile(null);
    } finally {
      setLoadingThumbnails(false);
    }
  };

  const rotatePage = (index, delta) => {
    setPages((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, rotation: (item.rotation + delta + 360) % 360 } : item
      )
    );
    setResult(null);
  };

  const rotateAll = (delta) => {
    setPages((prev) =>
      prev.map((item) => ({ ...item, rotation: (item.rotation + delta + 360) % 360 }))
    );
    setResult(null);
  };

  const movePage = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= pages.length) return;
    const updated = [...pages];
    [updated[index], updated[target]] = [updated[target], updated[index]];
    setPages(updated);
    setResult(null);
  };

  const duplicatePage = (index) => {
    const source = pages[index];
    const copy = {
      ...source,
      uid: `dup-${source.pageNum}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    const updated = [...pages];
    updated.splice(index + 1, 0, copy);
    setPages(updated);
    setResult(null);
  };

  const deletePage = (index) => {
    if (pages.length <= 1) {
      setError('At least 1 page must remain in the PDF.');
      return;
    }
    setError('');
    setPages((prev) => prev.filter((_, idx) => idx !== index));
    setResult(null);
  };

  const reverseOrder = () => {
    setPages((prev) => [...prev].reverse());
    setResult(null);
  };

  const handleDrop = (targetIdx) => {
    if (dragIdx === null || dragIdx === targetIdx) return;
    const updated = [...pages];
    const [moved] = updated.splice(dragIdx, 1);
    updated.splice(targetIdx, 0, moved);
    setPages(updated);
    setDragIdx(null);
    setResult(null);
  };

  const handleSavePdf = async () => {
    if (!file || pages.length === 0) return;
    setSaving(true);
    setError('');
    setResult(null);

    try {
      const srcBytes = await file.arrayBuffer();
      const srcPdf = await PDFDocument.load(srcBytes);
      const outPdf = await PDFDocument.create();

      const indicesToCopy = pages.map((p) => p.origIndex);
      const copiedPages = await outPdf.copyPages(srcPdf, indicesToCopy);

      copiedPages.forEach((pdfPage, idx) => {
        const deltaRot = pages[idx].rotation;
        if (deltaRot !== 0) {
          const existingRot = pdfPage.getRotation().angle || 0;
          pdfPage.setRotation(degrees((existingRot + deltaRot) % 360));
        }
        outPdf.addPage(pdfPage);
      });

      const savedBytes = await outPdf.save();
      const blob = new Blob([savedBytes], { type: 'application/pdf' });
      const outName = `${file.name.replace(/\.pdf$/i, '')}-organized.pdf`;

      setResult({
        url: URL.createObjectURL(blob),
        name: outName,
        size: blob.size,
        pageCount: pages.length,
      });
    } catch (err) {
      console.error(err);
      setError(`Failed to save organized PDF: ${err?.message || 'Unexpected error.'}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!file ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: '#9333ea' }}
        >
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-grid-1x2-fill fs-1 mb-2 d-block" style={{ color: '#9333ea' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select PDF File to Organize, Reorder or Rotate</h2>
          <p className="text-secondary small mb-0">
            Drag &amp; drop pages, rotate 90°/180°, duplicate, or delete unwanted pages locally in your browser.
          </p>
        </label>
      ) : (
        <div>
          {/* Top Bar */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 pb-3 border-bottom">
            <div className="small text-secondary">
              <strong className="text-body">{file.name}</strong> ({formatBytes(file.size)} •{' '}
              <span className="text-body fw-semibold">{pages.length} pages</span>)
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3"
              onClick={() => {
                setFile(null);
                setPages([]);
                setResult(null);
                setError('');
              }}
              disabled={saving || loadingThumbnails}
            >
              Change PDF
            </button>
          </div>

          {loadingThumbnails && (
            <div className="text-center py-5 text-secondary small">
              Rendering visual page thumbnails...
            </div>
          )}

          {pages.length > 0 && (
            <>
              {/* Bulk Action Toolbar */}
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 p-3 rounded-4 bg-body-tertiary border mb-4">
                <div className="d-flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                    onClick={() => rotateAll(-90)}
                    disabled={saving}
                  >
                    <i className="bi bi-arrow-counterclockwise me-1"></i>Rotate All Left
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                    onClick={() => rotateAll(90)}
                    disabled={saving}
                  >
                    <i className="bi bi-arrow-clockwise me-1"></i>Rotate All Right
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                    onClick={reverseOrder}
                    disabled={saving || pages.length < 2}
                  >
                    <i className="bi bi-arrow-left-right me-1"></i>Reverse Order
                  </button>
                </div>

                <button
                  type="button"
                  className="btn btn-sm rounded-pill px-4 fw-semibold text-white"
                  style={{ backgroundColor: '#9333ea' }}
                  onClick={handleSavePdf}
                  disabled={saving}
                >
                  {saving ? 'Saving PDF...' : `Save Organized PDF (${pages.length} pages)`}
                </button>
              </div>

              {result && (
                <div className="p-4 rounded-4 bg-body-tertiary border text-center mb-4">
                  <p className="fw-bold text-success mb-2">
                    Organized PDF Ready! ({result.pageCount} page{result.pageCount > 1 ? 's' : ''} •{' '}
                    {formatBytes(result.size)})
                  </p>
                  <a
                    href={result.url}
                    download={result.name}
                    className="btn btn-success rounded-pill px-4 py-2 fw-semibold"
                  >
                    <i className="bi bi-download me-2"></i>Download PDF ({result.name})
                  </a>
                </div>
              )}

              <div className="small text-secondary mb-3">
                Tip: Drag cards to reorder pages, or use the quick rotate, move, duplicate, and delete controls on each page.
              </div>

              {/* Page Thumbnail Grid */}
              <div className="row g-3">
                {pages.map((p, idx) => (
                  <div
                    key={p.uid}
                    className="col-6 col-sm-4 col-md-3"
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleDrop(idx)}
                    onDragEnd={() => setDragIdx(null)}
                  >
                    <div
                      className={`card h-100 border rounded-4 p-2 bg-body-tertiary text-center ${
                        dragIdx === idx ? 'opacity-50 border-primary' : ''
                      }`}
                      style={{ cursor: 'grab' }}
                    >
                      <div className="d-flex justify-content-between align-items-center px-1 mb-1">
                        <span className="badge bg-dark">#{idx + 1}</span>
                        <span className="text-secondary" style={{ fontSize: '0.7rem' }}>
                          Orig p.{p.pageNum}
                          {p.rotation !== 0 ? ` • ${p.rotation}°` : ''}
                        </span>
                      </div>

                      {/* Thumbnail Container */}
                      <div
                        className="d-flex align-items-center justify-content-center bg-white rounded-3 border my-1 overflow-hidden"
                        style={{ height: '175px' }}
                      >
                        <img
                          src={p.thumbUrl}
                          alt={`Page ${p.pageNum}`}
                          style={{
                            maxHeight: '155px',
                            maxWidth: '140px',
                            objectFit: 'contain',
                            transform: `rotate(${p.rotation}deg)`,
                            transition: 'transform 0.2s ease',
                          }}
                        />
                      </div>

                      {/* Per-Page Controls */}
                      <div className="d-flex justify-content-center flex-wrap gap-1 mt-2">
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary px-2 py-0"
                          onClick={() => movePage(idx, -1)}
                          disabled={idx === 0}
                          title="Move Earlier"
                        >
                          <i className="bi bi-chevron-left"></i>
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary px-2 py-0"
                          onClick={() => rotatePage(idx, -90)}
                          title="Rotate Left 90°"
                        >
                          <i className="bi bi-arrow-counterclockwise"></i>
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary px-2 py-0"
                          onClick={() => rotatePage(idx, 90)}
                          title="Rotate Right 90°"
                        >
                          <i className="bi bi-arrow-clockwise"></i>
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary px-2 py-0"
                          onClick={() => duplicatePage(idx)}
                          title="Duplicate Page"
                        >
                          <i className="bi bi-files"></i>
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger px-2 py-0"
                          onClick={() => deletePage(idx)}
                          title="Delete Page"
                        >
                          <i className="bi bi-trash"></i>
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary px-2 py-0"
                          onClick={() => movePage(idx, 1)}
                          disabled={idx === pages.length - 1}
                          title="Move Later"
                        >
                          <i className="bi bi-chevron-right"></i>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {error && <div className="alert alert-danger small mt-3 mb-0">{error}</div>}
    </div>
  );
}