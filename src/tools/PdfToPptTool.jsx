import React, { useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import PptxGenJS from 'pptxgenjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function extractSlideLines(textItems) {
  if (!textItems || textItems.length === 0) return [];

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
    const fontSize = Math.abs(item.transform[0]) || Math.abs(item.transform[3]) || 12;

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

export default function PdfToPptTool() {
  const [file, setFile] = useState(null);
  const [mode, setMode] = useState('visual'); // 'visual' | 'editable'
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
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      const numPages = pdf.numPages;

      const pptx = new PptxGenJS();
      pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 inches
      pptx.title = file.name.replace(/\.pdf$/i, '');

      let totalExtractedChars = 0;

      for (let pageNum = 1; pageNum <= numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const slide = pptx.addSlide();

        if (mode === 'editable') {
          const textContent = await page.getTextContent();
          const lines = extractSlideLines(textContent.items);

          if (lines.length > 0) {
            totalExtractedChars += lines.reduce((acc, l) => acc + l.text.length, 0);

            // Largest top line becomes Slide Title
            const maxLineSize = Math.max(...lines.map((l) => l.fontSize));
            const titleIdx = lines.findIndex(
              (l) => l.fontSize >= maxLineSize * 0.92 && l.text.length <= 120
            );

            const titleText = titleIdx !== -1 ? lines[titleIdx].text : `Slide ${pageNum}`;
            const bodyLines = lines
              .filter((_, idx) => idx !== titleIdx)
              .map((l) => l.text);

            slide.addText(titleText, {
              x: 0.6,
              y: 0.4,
              w: 12.1,
              h: 0.85,
              fontSize: 24,
              bold: true,
              color: '1E293B',
            });

            if (bodyLines.length > 0) {
              slide.addText(
                bodyLines.slice(0, 22).map((line) => ({
                  text: line,
                  options: { bullet: false, breakLine: true },
                })),
                {
                  x: 0.6,
                  y: 1.4,
                  w: 12.1,
                  h: 5.6,
                  fontSize: 14,
                  color: '334155',
                  valign: 'top',
                  paraSpaceAfter: 6,
                }
              );
            }
          } else {
            slide.addText(`Page ${pageNum} (No selectable text found)`, {
              x: 0.6,
              y: 3.2,
              w: 12.1,
              h: 0.8,
              align: 'center',
              fontSize: 16,
              color: '64748B',
            });
          }
        } else {
          // Exact Visual Slide Mode: Render page to high-DPI PNG & fit centered on 16:9 slide
          const viewport = page.getViewport({ scale: 2.0 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const ctx = canvas.getContext('2d');

          await page.render({ canvasContext: ctx, viewport }).promise;
          const dataUrl = canvas.toDataURL('image/png');

          const slideW = 13.333;
          const slideH = 7.5;
          const pageRatio = viewport.width / viewport.height;
          const slideRatio = slideW / slideH;

          let imgW = slideW;
          let imgH = slideH;
          let imgX = 0;
          let imgY = 0;

          if (pageRatio > slideRatio) {
            imgH = slideW / pageRatio;
            imgY = (slideH - imgH) / 2;
          } else {
            imgW = slideH * pageRatio;
            imgX = (slideW - imgW) / 2;
          }

          slide.addImage({
            data: dataUrl,
            x: imgX,
            y: imgY,
            w: imgW,
            h: imgH,
          });
        }

        setProgress(Math.round((pageNum / numPages) * 90));
        await new Promise((r) => setTimeout(r, 0));
      }

      if (mode === 'editable' && totalExtractedChars === 0) {
        throw new Error(
          'This PDF contains scanned images with no selectable text. Switch to "Exact Visual Slides (.PPTX)" mode above.'
        );
      }

      const pptxBlob = await pptx.write({ outputType: 'blob' });
      const outName = `${file.name.replace(/\.pdf$/i, '')}.pptx`;

      setProgress(100);
      setResult({
        url: URL.createObjectURL(pptxBlob),
        name: outName,
        size: pptxBlob.size,
        slides: numPages,
      });
    } catch (err) {
      console.error(err);
      setError(err?.message || 'Unable to convert PDF to PowerPoint. Ensure the PDF is not password-protected.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!file ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: '#ea580c' }}
        >
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-file-earmark-ppt-fill fs-1 mb-2 d-block" style={{ color: '#ea580c' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select PDF File to Convert to PowerPoint (.PPTX)</h2>
          <p className="text-secondary small mb-0">
            100% in-browser PDF to PPTX conversion—turn PDF pages into visual or editable slides locally.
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

          {/* Slide Mode Cards */}
          <div className="row g-2 mb-4">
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
                style={{ borderColor: mode === 'visual' ? '#ea580c' : undefined }}
              >
                <div className="fw-bold small text-body">🖼️ Exact Visual Slides (.PPTX)</div>
                <div className="text-secondary" style={{ fontSize: '0.76rem' }}>
                  Preserves exact design, charts, and scanned layouts on crisp 16:9 widescreen slides
                </div>
              </button>
            </div>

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
                style={{ borderColor: mode === 'editable' ? '#ea580c' : undefined }}
              >
                <div className="fw-bold small text-body">📝 Editable Text Slides (.PPTX)</div>
                <div className="text-secondary" style={{ fontSize: '0.76rem' }}>
                  Extracts headings and text into native editable PowerPoint text boxes
                </div>
              </button>
            </div>
          </div>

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
              {loading ? `Creating Slides... ${progress}%` : 'Convert PDF to PowerPoint Now'}
            </button>
          </div>
        </div>
      )}

      {error && <div className="alert alert-danger small mt-3 mb-0">{error}</div>}

      {result && (
        <div className="p-4 rounded-4 bg-body-tertiary border text-center mt-4">
          <p className="fw-bold text-success mb-2">
            Presentation Ready! ({result.slides} slide{result.slides > 1 ? 's' : ''} • {formatBytes(result.size)})
          </p>
          <a
            href={result.url}
            download={result.name}
            className="btn btn-success rounded-pill px-4 py-2 fw-semibold"
          >
            <i className="bi bi-file-earmark-ppt-fill me-2"></i>Download PowerPoint ({result.name})
          </a>
        </div>
      )}
    </div>
  );
}