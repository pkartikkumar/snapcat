import React, { useState, useRef } from 'react';
import mammoth from 'mammoth';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function WordToPdfTool() {
  const [file, setFile] = useState(null);
  const [htmlContent, setHtmlContent] = useState('');
  const [pageSize, setPageSize] = useState('a4'); // 'a4' | 'letter'
  const [parsing, setParsing] = useState(false);
  const [converting, setConverting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const previewContainerRef = useRef(null);

  const handleFileChange = async (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    setError('');
    setResult(null);
    setHtmlContent('');
    setProgress(0);

    if (selected.name.toLowerCase().endsWith('.doc') && !selected.name.toLowerCase().endsWith('.docx')) {
      setError(
        'Legacy binary .doc files are not supported in-browser. Please save your document as .docx in Word or Google Docs and try again.'
      );
      return;
    }

    setFile(selected);
    setParsing(true);

    try {
      const arrayBuffer = await selected.arrayBuffer();
      const { value: convertedHtml } = await mammoth.convertToHtml(
        { arrayBuffer },
        {
          styleMap: [
            "p[style-name='Title'] => h1:fresh",
            "p[style-name='Subtitle'] => p.lead:fresh",
            "p[style-name='Heading 1'] => h1:fresh",
            "p[style-name='Heading 2'] => h2:fresh",
            "p[style-name='Heading 3'] => h3:fresh",
          ],
        }
      );

      if (!convertedHtml || convertedHtml.trim().length === 0) {
        throw new Error('This Word document appears to be empty.');
      }

      setHtmlContent(convertedHtml);
    } catch (err) {
      console.error(err);
      setError(err?.message || 'Unable to read .docx file. Please ensure it is a valid Word document.');
      setFile(null);
    } finally {
      setParsing(false);
    }
  };

  const handleConvertToPdf = async () => {
    if (!previewContainerRef.current || !htmlContent) return;
    setConverting(true);
    setProgress(15);
    setError('');
    setResult(null);

    try {
      const element = previewContainerRef.current;

      // Capture high-DPI canvas of the styled document container
      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
      });

      setProgress(65);

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: pageSize,
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      const marginMm = 12;
      const printableW = pdfWidth - marginMm * 2;
      const printableH = pdfHeight - marginMm * 2;

      // Slice canvas cleanly across multi-page PDF height
      const pxPerMm = canvas.width / printableW;
      const pageSliceHeightPx = Math.floor(printableH * pxPerMm);
      const totalPages = Math.max(1, Math.ceil(canvas.height / pageSliceHeightPx));

      for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
        if (pageIdx > 0) pdf.addPage();

        const srcY = pageIdx * pageSliceHeightPx;
        const sliceH = Math.min(pageSliceHeightPx, canvas.height - srcY);

        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = canvas.width;
        pageCanvas.height = sliceH;
        const pageCtx = pageCanvas.getContext('2d');
        pageCtx.fillStyle = '#ffffff';
        pageCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        pageCtx.drawImage(
          canvas,
          0,
          srcY,
          canvas.width,
          sliceH,
          0,
          0,
          canvas.width,
          sliceH
        );

        const sliceImgData = pageCanvas.toDataURL('image/jpeg', 0.94);
        const sliceHeightMm = sliceH / pxPerMm;
        pdf.addImage(sliceImgData, 'JPEG', marginMm, marginMm, printableW, sliceHeightMm);

        setProgress(65 + Math.round(((pageIdx + 1) / totalPages) * 30));
        await new Promise((r) => setTimeout(r, 0));
      }

      const pdfBlob = pdf.output('blob');
      const outName = `${file.name.replace(/\.docx?$/i, '')}.pdf`;

      setProgress(100);
      setResult({
        url: URL.createObjectURL(pdfBlob),
        name: outName,
        size: pdfBlob.size,
        pages: totalPages,
      });
    } catch (err) {
      console.error(err);
      setError(`Conversion failed: ${err?.message || 'Unable to generate PDF from Word document.'}`);
    } finally {
      setConverting(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!file ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: '#1d4ed8' }}
        >
          <input
            type="file"
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-file-earmark-richtext-fill fs-1 mb-2 d-block" style={{ color: '#1d4ed8' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select Word File (.DOCX) to Convert to PDF</h2>
          <p className="text-secondary small mb-0">
            100% in-browser DOCX to PDF conversion preserving headings, tables, lists &amp; images. Zero uploads.
          </p>
        </label>
      ) : (
        <div>
          {/* File Header */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              <strong className="text-body">{file.name}</strong> ({formatBytes(file.size)})
            </div>
            <div className="d-flex align-items-center gap-2">
              <select
                className="form-select form-select-sm rounded-pill"
                style={{ width: 'auto' }}
                value={pageSize}
                disabled={converting}
                onChange={(e) => {
                  setPageSize(e.target.value);
                  setResult(null);
                }}
              >
                <option value="a4">A4 Paper Size</option>
                <option value="letter">US Letter Size</option>
              </select>

              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                onClick={() => {
                  setFile(null);
                  setHtmlContent('');
                  setResult(null);
                  setError('');
                }}
                disabled={converting}
              >
                Change File
              </button>
            </div>
          </div>

          {parsing && (
            <div className="text-center py-4 text-secondary small">
              Parsing Word document structure...
            </div>
          )}

          {htmlContent && (
            <>
              <div className="text-center mb-4">
                <button
                  type="button"
                  className="btn btn-primary rounded-pill px-5 py-2 fw-semibold"
                  onClick={handleConvertToPdf}
                  disabled={converting}
                >
                  {converting ? `Generating PDF... ${progress}%` : 'Convert Word to PDF Now'}
                </button>
              </div>

              {converting && (
                <div className="progress mb-4" style={{ height: '10px' }}>
                  <div
                    className="progress-bar progress-bar-striped progress-bar-animated bg-primary"
                    style={{ width: `${progress || 15}%` }}
                  ></div>
                </div>
              )}

              {result && (
                <div className="p-4 rounded-4 bg-body-tertiary border text-center mb-4">
                  <p className="fw-bold text-success mb-2">
                    PDF Ready! ({result.pages} page{result.pages > 1 ? 's' : ''} • {formatBytes(result.size)})
                  </p>
                  <a
                    href={result.url}
                    download={result.name}
                    className="btn btn-success rounded-pill px-4 py-2 fw-semibold"
                  >
                    <i className="bi bi-file-earmark-pdf-fill me-2"></i>Download PDF ({result.name})
                  </a>
                </div>
              )}

              {/* Live Document Preview Sheet */}
              <div className="mb-2 d-flex justify-content-between align-items-center">
                <span className="small fw-semibold text-secondary">Document Preview:</span>
                <span className="badge bg-secondary-subtle text-secondary">
                  {pageSize.toUpperCase()} Layout
                </span>
              </div>

              <div
                className="border rounded-4 p-3 bg-body-tertiary overflow-auto"
                style={{ maxHeight: '520px' }}
              >
                <div
                  ref={previewContainerRef}
                  className="mx-auto shadow-sm"
                  style={{
                    backgroundColor: '#ffffff',
                    color: '#111827',
                    width: '794px',
                    maxWidth: '100%',
                    padding: '44px 48px',
                    fontFamily: "'Segoe UI', Roboto, Arial, sans-serif",
                    fontSize: '14px',
                    lineHeight: 1.6,
                  }}
                >
                  <style>{`
                    .docx-render-body h1 { font-size: 1.65rem; font-weight: 700; margin-bottom: 0.75rem; color: #0f172a; }
                    .docx-render-body h2 { font-size: 1.3rem; font-weight: 700; margin-top: 1.1rem; margin-bottom: 0.5rem; color: #1e293b; }
                    .docx-render-body h3 { font-size: 1.1rem; font-weight: 600; margin-top: 0.9rem; margin-bottom: 0.4rem; color: #334155; }
                    .docx-render-body p { margin-bottom: 0.65rem; }
                    .docx-render-body table { width: 100%; border-collapse: collapse; margin: 1rem 0; font-size: 13px; }
                    .docx-render-body td, .docx-render-body th { border: 1px solid #cbd5e1; padding: 6px 10px; }
                    .docx-render-body img { max-width: 100%; height: auto; margin: 0.5rem 0; }
                    .docx-render-body ul, .docx-render-body ol { padding-left: 1.4rem; margin-bottom: 0.75rem; }
                  `}</style>
                  <div
                    className="docx-render-body"
                    dangerouslySetInnerHTML={{ __html: htmlContent }}
                  />
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {error && <div className="alert alert-danger small mt-3 mb-0">{error}</div>}
    </div>
  );
}