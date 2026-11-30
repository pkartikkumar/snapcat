import React, { useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  PageBreak,
  ImageRun,
} from 'docx';

// Configure PDF.js worker using Vite's asset URL resolution
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Groups PDF.js text items on a page into clean lines and paragraphs
 * based on Y-coordinate proximity and font height.
 */
function extractStructuredLines(textItems) {
  if (!textItems || textItems.length === 0) return [];

  // Sort top-to-bottom (descending Y in PDF coordinates), then left-to-right (ascending X)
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
        maxFontSize: fontSize,
        parts: [{ x, width: item.width || 0, text: item.str }],
      };
    } else {
      currentLine.maxFontSize = Math.max(currentLine.maxFontSize, fontSize);
      currentLine.parts.push({ x, width: item.width || 0, text: item.str });
    }
  }
  if (currentLine) lines.push(currentLine);

  // Join horizontal fragments within each line cleanly
  return lines.map((line) => {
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
    return {
      text: text.replace(/\s+/g, ' ').trim(),
      fontSize: line.maxFontSize,
    };
  });
}

export default function PdfToWordTool() {
  const [file, setFile] = useState(null);
  const [mode, setMode] = useState('editable'); // 'editable' | 'visual'
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setFile(selected);
    setResult(null);
    setError('');
    setProgress(0);
  };

  const handleConvert = async () => {
    if (!file) return;
    setLoading(true);
    setProgress(5);
    setError('');
    setResult(null);

    try {
      const arrayBuffer = await file.arrayBuffer();
      const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
      const pdf = await loadingTask.promise;
      const numPages = pdf.numPages;

      const docChildren = [];
      let totalExtractedChars = 0;

      for (let pageNum = 1; pageNum <= numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);

        if (mode === 'editable') {
          const textContent = await page.getTextContent();
          const lines = extractStructuredLines(textContent.items);

          // Determine median body font size to detect headings automatically
          const sizes = lines.map((l) => l.fontSize).sort((a, b) => a - b);
          const medianSize = sizes.length > 0 ? sizes[Math.floor(sizes.length / 2)] : 11;

          for (const line of lines) {
            totalExtractedChars += line.text.length;
            const isHeading = line.fontSize >= medianSize * 1.28 && line.text.length < 120;

            docChildren.push(
              new Paragraph({
                heading: isHeading ? HeadingLevel.HEADING_2 : undefined,
                spacing: { after: isHeading ? 160 : 100 },
                children: [
                  new TextRun({
                    text: line.text,
                    bold: isHeading,
                    size: isHeading ? 28 : 22, // half-points (22 = 11pt)
                  }),
                ],
              })
            );
          }

          if (pageNum < numPages) {
            docChildren.push(new Paragraph({ children: [new PageBreak()] }));
          }
        } else {
          // Visual Layout Mode: Render page to high-DPI PNG & embed into Word page
          const viewport = page.getViewport({ scale: 2.0 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const ctx = canvas.getContext('2d');

          await page.render({ canvasContext: ctx, viewport }).promise;

          const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
          const pngBuffer = await pngBlob.arrayBuffer();

          // Fit inside standard Word A4 content width (~600px at 96dpi)
          const targetWidth = 600;
          const targetHeight = Math.round((viewport.height / viewport.width) * targetWidth);

          docChildren.push(
            new Paragraph({
              children: [
                new ImageRun({
                  data: pngBuffer,
                  transformation: {
                    width: targetWidth,
                    height: targetHeight,
                  },
                }),
              ],
            })
          );

          if (pageNum < numPages) {
            docChildren.push(new Paragraph({ children: [new PageBreak()] }));
          }
        }

        setProgress(Math.round((pageNum / numPages) * 90));
        await new Promise((r) => setTimeout(r, 0));
      }

      if (mode === 'editable' && totalExtractedChars === 0) {
        throw new Error(
          'This PDF appears to be a scanned image with no selectable text. Switch to "Visual Page Layout (.docx)" mode above to convert scanned pages into Word.'
        );
      }

      const doc = new Document({
        sections: [
          {
            properties: {},
            children: docChildren,
          },
        ],
      });

      const docxBlob = await Packer.toBlob(doc);
      const outName = `${file.name.replace(/\.pdf$/i, '')}.docx`;

      setProgress(100);
      setResult({
        url: URL.createObjectURL(docxBlob),
        name: outName,
        size: docxBlob.size,
        pages: numPages,
      });
    } catch (err) {
      console.error(err);
      setError(err?.message || 'Unable to convert PDF to Word. Please check if the PDF is encrypted.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!file ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: '#2563eb' }}
        >
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-file-earmark-word-fill fs-1 mb-2 d-block" style={{ color: '#2563eb' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select PDF File to Convert to Word (.DOCX)</h2>
          <p className="text-secondary small mb-0">
            100% in-browser PDF to DOCX conversion with heading detection &amp; scanned page support. Zero uploads.
          </p>
        </label>
      ) : (
        <div>
          {/* File Info Header */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              <strong className="text-body">{file.name}</strong> ({formatBytes(file.size)})
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3"
              onClick={() => {
                setFile(null);
                setResult(null);
                setError('');
              }}
              disabled={loading}
            >
              Change PDF
            </button>
          </div>

          {/* Conversion Mode Cards */}
          <div className="row g-2 mb-4">
            <div className="col-12 col-md-6">
              <button
                type="button"
                onClick={() => {
                  setMode('editable');
                  setResult(null);
                  setError('');
                }}
                disabled={loading}
                className={`w-100 text-start p-3 rounded-4 border ${
                  mode === 'editable' ? 'border-2 bg-body-tertiary shadow-sm' : 'bg-body border-secondary-subtle'
                }`}
                style={{ borderColor: mode === 'editable' ? '#2563eb' : undefined }}
              >
                <div className="fw-bold small text-body">📝 Editable Text &amp; Headings (.DOCX)</div>
                <div className="text-secondary" style={{ fontSize: '0.76rem' }}>
                  Extracts selectable text, headings, and paragraphs so you can edit freely in MS Word
                </div>
              </button>
            </div>

            <div className="col-12 col-md-6">
              <button
                type="button"
                onClick={() => {
                  setMode('visual');
                  setResult(null);
                  setError('');
                }}
                disabled={loading}
                className={`w-100 text-start p-3 rounded-4 border ${
                  mode === 'visual' ? 'border-2 bg-body-tertiary shadow-sm' : 'bg-body border-secondary-subtle'
                }`}
                style={{ borderColor: mode === 'visual' ? '#2563eb' : undefined }}
              >
                <div className="fw-bold small text-body">🖼️ Scanned / Exact Visual Layout (.DOCX)</div>
                <div className="text-secondary" style={{ fontSize: '0.76rem' }}>
                  Best for scanned PDFs, forms, and complex layouts—preserves exact page appearance
                </div>
              </button>
            </div>
          </div>

          {loading && (
            <div className="progress mb-4" style={{ height: '10px' }}>
              <div
                className="progress-bar progress-bar-striped progress-bar-animated bg-primary"
                style={{ width: `${progress || 15}%` }}
              ></div>
            </div>
          )}

          <div className="text-center">
            <button
              type="button"
              className="btn btn-primary rounded-pill px-5 py-2 fw-semibold"
              onClick={handleConvert}
              disabled={loading}
            >
              {loading ? `Converting to Word... ${progress}%` : 'Convert PDF to Word Now'}
            </button>
          </div>
        </div>
      )}

      {error && <div className="alert alert-danger small mt-3 mb-0">{error}</div>}

      {result && (
        <div className="p-4 rounded-4 bg-body-tertiary border text-center mt-4">
          <p className="fw-bold text-success mb-2">
            Converted Successfully! ({result.pages} page{result.pages > 1 ? 's' : ''} • {formatBytes(result.size)})
          </p>
          <a
            href={result.url}
            download={result.name}
            className="btn btn-success rounded-pill px-4 py-2 fw-semibold"
          >
            <i className="bi bi-file-earmark-word-fill me-2"></i>Download Word File ({result.name})
          </a>
        </div>
      )}
    </div>
  );
}