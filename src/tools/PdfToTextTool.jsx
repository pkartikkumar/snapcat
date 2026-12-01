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

function extractPageText(textItems) {
  if (!textItems || textItems.length === 0) return '';

  const sorted = [...textItems]
    .filter((item) => item.str && item.str.trim().length > 0)
    .sort((a, b) => {
      const yDiff = b.transform[5] - a.transform[5];
      if (Math.abs(yDiff) > 4) return yDiff;
      return a.transform[4] - b.transform[4];
    });

  const lines = [];
  let currentLine = null;

  for (const item of sorted) {
    const x = item.transform[4];
    const y = item.transform[5];
    const fontSize = Math.abs(item.transform[0]) || Math.abs(item.transform[3]) || 11;

    if (!currentLine || Math.abs(currentLine.y - y) > Math.max(4, fontSize * 0.45)) {
      if (currentLine) lines.push(currentLine);
      currentLine = {
        y,
        parts: [{ x, width: item.width || 0, text: item.str }],
      };
    } else {
      currentLine.parts.push({ x, width: item.width || 0, text: item.str });
    }
  }
  if (currentLine) lines.push(currentLine);

  return lines
    .map((line) => {
      line.parts.sort((a, b) => a.x - b.x);
      let text = '';
      for (let i = 0; i < line.parts.length; i++) {
        const part = line.parts[i];
        if (i > 0) {
          const prev = line.parts[i - 1];
          const gap = part.x - (prev.x + prev.width);
          if (gap > 2 && !text.endsWith(' ') && !part.text.startsWith(' ')) {
            text += ' ';
          }
        }
        text += part.text;
      }
      return text.replace(/\s+/g, ' ').trim();
    })
    .filter(Boolean)
    .join('\n');
}

export default function PdfToTextTool() {
  const [file, setFile] = useState(null);
  const [includePageMarkers, setIncludePageMarkers] = useState(true);
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(false);
  const [extractedText, setExtractedText] = useState('');
  const [downloadUrl, setDownloadUrl] = useState(null);
  const [stats, setStats] = useState(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setFile(selected);
    setExtractedText('');
    setDownloadUrl(null);
    setStats(null);
    setError('');
    setProgress(0);
  };

  const handleExtract = async () => {
    if (!file) return;
    setLoading(true);
    setProgress(5);
    setError('');
    setExtractedText('');
    setDownloadUrl(null);
    setCopied(false);

    try {
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      const numPages = pdf.numPages;

      const pageChunks = [];
      let totalChars = 0;

      for (let pageNum = 1; pageNum <= numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const textContent = await page.getTextContent();
        const pageText = extractPageText(textContent.items);
        totalChars += pageText.length;

        if (includePageMarkers) {
          pageChunks.push(
            `--- Page ${pageNum} of ${numPages} ---\n${pageText || '(No selectable text on this page)'}`
          );
        } else if (pageText) {
          pageChunks.push(pageText);
        }

        setProgress(Math.round((pageNum / numPages) * 95));
        await new Promise((r) => setTimeout(r, 0));
      }

      if (totalChars === 0) {
        throw new Error(
          'No selectable text found in this PDF. It appears to be a scanned image-only PDF.'
        );
      }

      const fullText = pageChunks.join('\n\n');
      const wordCount = fullText.trim().split(/\s+/).filter(Boolean).length;
      const txtBlob = new Blob([fullText], { type: 'text/plain;charset=utf-8' });

      setProgress(100);
      setExtractedText(fullText);
      setDownloadUrl(URL.createObjectURL(txtBlob));
      setStats({
        pages: numPages,
        words: wordCount,
        chars: fullText.length,
        size: txtBlob.size,
      });
    } catch (err) {
      console.error(err);
      setError(err?.message || 'Unable to extract text from PDF. Please check if the PDF is encrypted.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!extractedText) return;
    await navigator.clipboard.writeText(extractedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!file ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: '#64748b' }}
        >
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-file-earmark-text-fill fs-1 mb-2 d-block text-secondary"></i>
          <h2 className="h5 fw-bold text-body mb-1">Select PDF File to Extract Text (.TXT)</h2>
          <p className="text-secondary small mb-0">
            100% in-browser PDF to TXT converter—copy text or download plain text locally with zero uploads.
          </p>
        </label>
      ) : (
        <div>
          {/* File Header */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 pb-3 border-bottom">
            <div className="small text-secondary">
              <strong className="text-body">{file.name}</strong> ({formatBytes(file.size)})
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3"
              onClick={() => {
                setFile(null);
                setExtractedText('');
                setDownloadUrl(null);
                setStats(null);
                setError('');
              }}
              disabled={loading}
            >
              Change PDF
            </button>
          </div>

          {/* Options */}
          <div className="form-check form-switch mb-4">
            <input
              className="form-check-input"
              type="checkbox"
              id="pageMarkersSwitch"
              checked={includePageMarkers}
              disabled={loading}
              onChange={(e) => {
                setIncludePageMarkers(e.target.checked);
                setExtractedText('');
                setDownloadUrl(null);
              }}
            />
            <label className="form-check-label small text-body" htmlFor="pageMarkersSwitch">
              Include page separators (<code>--- Page 1 of N ---</code>) between pages
            </label>
          </div>

          {loading && (
            <div className="progress mb-4" style={{ height: '10px' }}>
              <div
                className="progress-bar progress-bar-striped progress-bar-animated bg-secondary"
                style={{ width: `${progress || 15}%` }}
              ></div>
            </div>
          )}

          <div className="text-center">
            <button
              type="button"
              className="btn btn-dark rounded-pill px-5 py-2 fw-semibold"
              onClick={handleExtract}
              disabled={loading}
            >
              {loading ? `Extracting Text... ${progress}%` : 'Extract Text from PDF Now'}
            </button>
          </div>
        </div>
      )}

      {error && <div className="alert alert-danger small mt-3 mb-0">{error}</div>}

      {extractedText && stats && (
        <div className="p-4 rounded-4 bg-body-tertiary border mt-4">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <span className="small fw-semibold text-success">
              Extracted {stats.words.toLocaleString()} words ({stats.chars.toLocaleString()} chars) across{' '}
              {stats.pages} page{stats.pages > 1 ? 's' : ''}
            </span>

            <div className="d-flex gap-2">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3 fw-semibold"
                onClick={handleCopy}
              >
                <i className={`bi ${copied ? 'bi-check2' : 'bi-clipboard'} me-1`}></i>
                {copied ? 'Copied!' : 'Copy Text'}
              </button>

              {downloadUrl && (
                <a
                  href={downloadUrl}
                  download={`${file.name.replace(/\.pdf$/i, '')}.txt`}
                  className="btn btn-sm btn-success rounded-pill px-3 fw-semibold"
                >
                  <i className="bi bi-download me-1"></i>Download .TXT ({formatBytes(stats.size)})
                </a>
              )}
            </div>
          </div>

          <textarea
            className="form-control font-monospace small bg-body"
            rows={12}
            value={extractedText}
            readOnly
          />
        </div>
      )}
    </div>
  );
}