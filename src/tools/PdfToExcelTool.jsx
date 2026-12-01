import React, { useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import * as XLSX from 'xlsx';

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
 * Reconstructs a 2D array of rows & columns from PDF.js text items
 * using Y-coordinate row grouping and X-coordinate column clustering.
 */
function extractTableGrid(textItems) {
  const valid = (textItems || []).filter((item) => item.str && item.str.trim().length > 0);
  if (valid.length === 0) return [];

  // 1. Sort top-to-bottom (descending Y), then left-to-right (ascending X)
  const sorted = [...valid].sort((a, b) => {
    const yDiff = b.transform[5] - a.transform[5];
    if (Math.abs(yDiff) > 4) return yDiff;
    return a.transform[4] - b.transform[4];
  });

  // 2. Group items into horizontal rows
  const rawRows = [];
  let currentRow = null;

  for (const item of sorted) {
    const x = item.transform[4];
    const y = item.transform[5];
    const height = Math.abs(item.transform[3]) || 10;

    if (!currentRow || Math.abs(currentRow.y - y) > Math.max(4, height * 0.45)) {
      if (currentRow) rawRows.push(currentRow);
      currentRow = { y, items: [{ x, width: item.width || 0, text: item.str.trim() }] };
    } else {
      currentRow.items.push({ x, width: item.width || 0, text: item.str.trim() });
    }
  }
  if (currentRow) rawRows.push(currentRow);

  // Merge adjacent fragments within the same cell (gap <= 14pt)
  const mergedRows = rawRows.map((row) => {
    row.items.sort((a, b) => a.x - b.x);
    const cells = [];
    for (const item of row.items) {
      if (cells.length === 0) {
        cells.push({ x: item.x, endX: item.x + item.width, text: item.text });
      } else {
        const prev = cells[cells.length - 1];
        const gap = item.x - prev.endX;
        if (gap <= 14) {
          prev.text = `${prev.text} ${item.text}`.replace(/\s+/g, ' ').trim();
          prev.endX = Math.max(prev.endX, item.x + item.width);
        } else {
          cells.push({ x: item.x, endX: item.x + item.width, text: item.text });
        }
      }
    }
    return cells;
  });

  // 3. Cluster cell X-positions across all rows into aligned column anchors
  const allX = mergedRows
    .flatMap((r) => r.map((c) => c.x))
    .sort((a, b) => a - b);

  const colAnchors = [];
  for (const x of allX) {
    const existing = colAnchors.find((anchor) => Math.abs(anchor - x) <= 22);
    if (existing === undefined) {
      colAnchors.push(x);
    }
  }
  colAnchors.sort((a, b) => a - b);

  // 4. Map each cell into its nearest column slot & parse numeric strings cleanly
  return mergedRows.map((cells) => {
    const rowArr = new Array(colAnchors.length).fill('');
    for (const cell of cells) {
      let bestCol = 0;
      let minDist = Infinity;
      for (let c = 0; c < colAnchors.length; c++) {
        const dist = Math.abs(cell.x - colAnchors[c]);
        if (dist < minDist) {
          minDist = dist;
          bestCol = c;
        }
      }

      const rawVal = cell.text;
      // Convert clean numeric values (e.g., "1,250.50") to numbers for Excel formulas
      const numericCandidate = rawVal.replace(/,/g, '');
      const parsedVal =
        /^-?\d+(\.\d+)?$/.test(numericCandidate) && rawVal.length < 16
          ? Number(numericCandidate)
          : rawVal;

      rowArr[bestCol] =
        rowArr[bestCol] === '' ? parsedVal : `${rowArr[bestCol]} ${rawVal}`;
    }
    return rowArr;
  });
}

export default function PdfToExcelTool() {
  const [file, setFile] = useState(null);
  const [sheetMode, setSheetMode] = useState('separate'); // 'separate' | 'single'
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [previewRows, setPreviewRows] = useState([]);
  const [error, setError] = useState('');

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setFile(selected);
    setResult(null);
    setPreviewRows([]);
    setError('');
    setProgress(0);
  };

  const handleConvert = async () => {
    if (!file) return;
    setLoading(true);
    setProgress(5);
    setError('');
    setResult(null);
    setPreviewRows([]);

    try {
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      const numPages = pdf.numPages;

      const workbook = XLSX.utils.book_new();
      const combinedGrid = [];
      let totalRows = 0;

      for (let pageNum = 1; pageNum <= numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const textContent = await page.getTextContent();
        const grid = extractTableGrid(textContent.items);

        totalRows += grid.length;

        if (sheetMode === 'separate') {
          const ws = XLSX.utils.aoa_to_sheet(grid.length > 0 ? grid : [['(No text on page)']]);
          XLSX.utils.book_append_sheet(workbook, ws, `Page ${pageNum}`);
          if (pageNum === 1) {
            setPreviewRows(grid.slice(0, 8));
          }
        } else {
          if (grid.length > 0) {
            if (combinedGrid.length > 0) combinedGrid.push([]);
            combinedGrid.push(...grid);
          }
        }

        setProgress(Math.round((pageNum / numPages) * 90));
        await new Promise((r) => setTimeout(r, 0));
      }

      if (totalRows === 0) {
        throw new Error(
          'No selectable table text found in this PDF. Scanned image-only PDFs cannot be parsed into spreadsheet cells without OCR.'
        );
      }

      if (sheetMode === 'single') {
        const ws = XLSX.utils.aoa_to_sheet(combinedGrid);
        XLSX.utils.book_append_sheet(workbook, ws, 'Extracted Data');
        setPreviewRows(combinedGrid.slice(0, 8));
      }

      const xlsxArray = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
      const xlsxBlob = new Blob([xlsxArray], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });

      const baseName = file.name.replace(/\.pdf$/i, '');

      setProgress(100);
      setResult({
        url: URL.createObjectURL(xlsxBlob),
        name: `${baseName}.xlsx`,
        size: xlsxBlob.size,
        pages: numPages,
        rows: totalRows,
      });
    } catch (err) {
      console.error(err);
      setError(err?.message || 'Unable to convert PDF to Excel. Ensure the file is not encrypted.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!file ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: '#15803d' }}
        >
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-file-earmark-excel-fill fs-1 mb-2 d-block" style={{ color: '#15803d' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select PDF File to Convert to Excel (.XLSX)</h2>
          <p className="text-secondary small mb-0">
            Extract PDF tables, invoices, and statements into editable Excel spreadsheets 100% locally.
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
                setPreviewRows([]);
                setError('');
              }}
              disabled={loading}
            >
              Change PDF
            </button>
          </div>

          {/* Worksheet Layout Mode */}
          <div className="row g-2 mb-4">
            <div className="col-12 col-md-6">
              <button
                type="button"
                onClick={() => {
                  setSheetMode('separate');
                  setResult(null);
                }}
                disabled={loading}
                className={`w-100 text-start p-3 rounded-4 border ${
                  sheetMode === 'separate' ? 'border-2 bg-body-tertiary shadow-sm' : 'bg-body border-secondary-subtle'
                }`}
                style={{ borderColor: sheetMode === 'separate' ? '#15803d' : undefined }}
              >
                <div className="fw-bold small text-body">📑 One Excel Sheet per PDF Page</div>
                <div className="text-secondary" style={{ fontSize: '0.76rem' }}>
                  Creates separate tabs (Page 1, Page 2...) for multi-page reports &amp; invoices
                </div>
              </button>
            </div>

            <div className="col-12 col-md-6">
              <button
                type="button"
                onClick={() => {
                  setSheetMode('single');
                  setResult(null);
                }}
                disabled={loading}
                className={`w-100 text-start p-3 rounded-4 border ${
                  sheetMode === 'single' ? 'border-2 bg-body-tertiary shadow-sm' : 'bg-body border-secondary-subtle'
                }`}
                style={{ borderColor: sheetMode === 'single' ? '#15803d' : undefined }}
              >
                <div className="fw-bold small text-body">📊 Merge All Pages into Single Sheet</div>
                <div className="text-secondary" style={{ fontSize: '0.76rem' }}>
                  Ideal for bank statements &amp; long tables spanning multiple PDF pages
                </div>
              </button>
            </div>
          </div>

          {loading && (
            <div className="progress mb-4" style={{ height: '10px' }}>
              <div
                className="progress-bar progress-bar-striped progress-bar-animated bg-success"
                style={{ width: `${progress || 15}%` }}
              ></div>
            </div>
          )}

          <div className="text-center">
            <button
              type="button"
              className="btn btn-success rounded-pill px-5 py-2 fw-semibold"
              onClick={handleConvert}
              disabled={loading}
            >
              {loading ? `Extracting Tables... ${progress}%` : 'Convert PDF to Excel Now'}
            </button>
          </div>
        </div>
      )}

      {error && <div className="alert alert-danger small mt-3 mb-0">{error}</div>}

      {result && (
        <div className="p-4 rounded-4 bg-body-tertiary border mt-4">
          <div className="text-center mb-3">
            <p className="fw-bold text-success mb-2">
              Excel Workbook Ready! ({result.rows} rows extracted across {result.pages} page
              {result.pages > 1 ? 's' : ''} • {formatBytes(result.size)})
            </p>
            <a
              href={result.url}
              download={result.name}
              className="btn btn-success rounded-pill px-4 py-2 fw-semibold"
            >
              <i className="bi bi-file-earmark-excel-fill me-2"></i>Download Excel ({result.name})
            </a>
          </div>

          {previewRows.length > 0 && (
            <div className="mt-3 pt-3 border-top">
              <div className="small fw-semibold text-secondary mb-2">
                Preview (First {previewRows.length} rows):
              </div>
              <div className="table-responsive rounded-3 border bg-body">
                <table className="table table-sm table-bordered mb-0 small">
                  <tbody>
                    {previewRows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="text-nowrap">
                            {String(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}