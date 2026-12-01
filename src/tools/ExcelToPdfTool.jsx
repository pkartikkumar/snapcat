import React, { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ExcelToPdfTool() {
  const [file, setFile] = useState(null);
  const [sheets, setSheets] = useState([]); // [{ name, rows }]
  const [selectedSheet, setSelectedSheet] = useState('all'); // 'all' | sheetName
  const [orientation, setOrientation] = useState('landscape'); // 'landscape' | 'portrait'
  const [pageSize, setPageSize] = useState('a4'); // 'a4' | 'letter'
  const [parsing, setParsing] = useState(false);
  const [converting, setConverting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const previewRef = useRef(null);

  const handleFileChange = async (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    setError('');
    setResult(null);
    setSheets([]);
    setProgress(0);
    setFile(selected);
    setParsing(true);

    try {
      const arrayBuffer = await selected.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: 'array' });

      if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
        throw new Error('No worksheets found inside this spreadsheet.');
      }

      const parsedSheets = workbook.SheetNames.map((name) => {
        const ws = workbook.Sheets[name];
        const rows = XLSX.utils.sheet_to_json(ws, {
          header: 1,
          defval: '',
          blankrows: false,
        });
        return { name, rows };
      }).filter((s) => s.rows.length > 0);

      if (parsedSheets.length === 0) {
        throw new Error('This spreadsheet appears to be completely empty.');
      }

      setSheets(parsedSheets);
      setSelectedSheet('all');
    } catch (err) {
      console.error(err);
      setError(err?.message || 'Unable to read spreadsheet. Please check that the file is a valid .xlsx, .xls, or .csv.');
      setFile(null);
    } finally {
      setParsing(false);
    }
  };

  const visibleSheets =
    selectedSheet === 'all'
      ? sheets
      : sheets.filter((s) => s.name === selectedSheet);

  const handleConvertToPdf = async () => {
    if (!previewRef.current || visibleSheets.length === 0) return;
    setConverting(true);
    setProgress(10);
    setError('');
    setResult(null);

    try {
      const pdf = new jsPDF({
        orientation,
        unit: 'mm',
        format: pageSize,
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      const marginMm = 10;
      const printableW = pdfWidth - marginMm * 2;
      const printableH = pdfHeight - marginMm * 2;

      let totalPdfPages = 0;

      for (let sIdx = 0; sIdx < visibleSheets.length; sIdx++) {
        const sheetBlock = document.getElementById(`excel-sheet-render-${sIdx}`);
        if (!sheetBlock) continue;

        const canvas = await html2canvas(sheetBlock, {
          scale: 2,
          useCORS: true,
          backgroundColor: '#ffffff',
          logging: false,
        });

        const pxPerMm = canvas.width / printableW;
        const pageSliceHeightPx = Math.floor(printableH * pxPerMm);
        const sheetPages = Math.max(1, Math.ceil(canvas.height / pageSliceHeightPx));

        for (let pIdx = 0; pIdx < sheetPages; pIdx++) {
          if (totalPdfPages > 0) {
            pdf.addPage();
          }

          const srcY = pIdx * pageSliceHeightPx;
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

          const imgData = pageCanvas.toDataURL('image/jpeg', 0.94);
          const sliceHeightMm = sliceH / pxPerMm;
          pdf.addImage(imgData, 'JPEG', marginMm, marginMm, printableW, sliceHeightMm);

          totalPdfPages++;
          await new Promise((r) => setTimeout(r, 0));
        }

        setProgress(10 + Math.round(((sIdx + 1) / visibleSheets.length) * 85));
      }

      const pdfBlob = pdf.output('blob');
      const outName = `${file.name.replace(/\.(xlsx|xls|csv)$/i, '')}.pdf`;

      setProgress(100);
      setResult({
        url: URL.createObjectURL(pdfBlob),
        name: outName,
        size: pdfBlob.size,
        pages: totalPdfPages,
      });
    } catch (err) {
      console.error(err);
      setError(`Conversion failed: ${err?.message || 'Unable to generate PDF from spreadsheet.'}`);
    } finally {
      setConverting(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!file ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: '#166534' }}
        >
          <input
            type="file"
            accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-table fs-1 mb-2 d-block" style={{ color: '#166534' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select Excel (.XLSX, .XLS) or CSV File to Convert to PDF</h2>
          <p className="text-secondary small mb-0">
            100% in-browser Excel to PDF converter with landscape/portrait layout &amp; multi-sheet support. Zero uploads.
          </p>
        </label>
      ) : (
        <div>
          {/* File Header */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              <strong className="text-body">{file.name}</strong> ({formatBytes(file.size)} •{' '}
              <span className="text-body fw-semibold">
                {sheets.length} worksheet{sheets.length > 1 ? 's' : ''}
              </span>)
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3"
              onClick={() => {
                setFile(null);
                setSheets([]);
                setResult(null);
                setError('');
              }}
              disabled={converting}
            >
              Change File
            </button>
          </div>

          {parsing && (
            <div className="text-center py-4 text-secondary small">
              Reading spreadsheet cells and worksheets...
            </div>
          )}

          {sheets.length > 0 && (
            <>
              {/* Layout & Sheet Controls */}
              <div className="row g-3 mb-4">
                <div className="col-12 col-md-4">
                  <label className="form-label small fw-semibold text-body">Worksheets to Export</label>
                  <select
                    className="form-select form-select-sm"
                    value={selectedSheet}
                    disabled={converting}
                    onChange={(e) => {
                      setSelectedSheet(e.target.value);
                      setResult(null);
                    }}
                  >
                    <option value="all">All Worksheets ({sheets.length})</option>
                    {sheets.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name} ({s.rows.length} rows)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-12 col-md-4">
                  <label className="form-label small fw-semibold text-body">Page Orientation</label>
                  <div className="btn-group w-100" role="group">
                    <button
                      type="button"
                      onClick={() => {
                        setOrientation('landscape');
                        setResult(null);
                      }}
                      className={`btn btn-sm ${
                        orientation === 'landscape'
                          ? 'btn-success text-white fw-semibold'
                          : 'btn-outline-secondary'
                      }`}
                    >
                      Landscape (Wide)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOrientation('portrait');
                        setResult(null);
                      }}
                      className={`btn btn-sm ${
                        orientation === 'portrait'
                          ? 'btn-success text-white fw-semibold'
                          : 'btn-outline-secondary'
                      }`}
                    >
                      Portrait
                    </button>
                  </div>
                </div>

                <div className="col-12 col-md-4">
                  <label className="form-label small fw-semibold text-body">Paper Size</label>
                  <select
                    className="form-select form-select-sm"
                    value={pageSize}
                    disabled={converting}
                    onChange={(e) => {
                      setPageSize(e.target.value);
                      setResult(null);
                    }}
                  >
                    <option value="a4">A4 Standard</option>
                    <option value="letter">US Letter</option>
                  </select>
                </div>
              </div>

              <div className="text-center mb-4">
                <button
                  type="button"
                  className="btn btn-success rounded-pill px-5 py-2 fw-semibold"
                  onClick={handleConvertToPdf}
                  disabled={converting}
                >
                  {converting ? `Generating PDF... ${progress}%` : 'Convert Excel to PDF Now'}
                </button>
              </div>

              {converting && (
                <div className="progress mb-4" style={{ height: '10px' }}>
                  <div
                    className="progress-bar progress-bar-striped progress-bar-animated bg-success"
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

              {/* Printable Spreadsheet Preview */}
              <div className="mb-2 d-flex justify-content-between align-items-center">
                <span className="small fw-semibold text-secondary">Spreadsheet Print Preview:</span>
                <span className="badge bg-secondary-subtle text-secondary">
                  {orientation.toUpperCase()} • {pageSize.toUpperCase()}
                </span>
              </div>

              <div
                ref={previewRef}
                className="border rounded-4 p-3 bg-body-tertiary overflow-auto"
                style={{ maxHeight: '520px' }}
              >
                <div className="d-flex flex-column gap-4">
                  {visibleSheets.map((sheet, sIdx) => {
                    const maxCols = Math.max(...sheet.rows.map((r) => r.length), 1);
                    return (
                      <div
                        key={sheet.name}
                        id={`excel-sheet-render-${sIdx}`}
                        className="mx-auto shadow-sm"
                        style={{
                          backgroundColor: '#ffffff',
                          color: '#0f172a',
                          width: orientation === 'landscape' ? '1040px' : '760px',
                          padding: '24px 28px',
                          fontFamily: "'Segoe UI', Roboto, Arial, sans-serif",
                        }}
                      >
                        <div
                          style={{
                            fontSize: '15px',
                            fontWeight: 700,
                            color: '#166534',
                            marginBottom: '10px',
                            borderBottom: '2px solid #166534',
                            paddingBottom: '4px',
                          }}
                        >
                          {sheet.name}
                        </div>

                        <table
                          style={{
                            width: '100%',
                            borderCollapse: 'collapse',
                            fontSize: '12px',
                          }}
                        >
                          <tbody>
                            {sheet.rows.map((row, rIdx) => {
                              const isHeader = rIdx === 0;
                              return (
                                <tr
                                  key={rIdx}
                                  style={{
                                    backgroundColor: isHeader
                                      ? '#f1f5f9'
                                      : rIdx % 2 === 0
                                      ? '#f8fafc'
                                      : '#ffffff',
                                  }}
                                >
                                  {Array.from({ length: maxCols }, (_, cIdx) => {
                                    const val = row[cIdx] !== undefined ? String(row[cIdx]) : '';
                                    const isNumeric =
                                      !isHeader &&
                                      val.trim() !== '' &&
                                      !isNaN(Number(val.replace(/,/g, '')));
                                    return (
                                      <td
                                        key={cIdx}
                                        style={{
                                          border: '1px solid #cbd5e1',
                                          padding: '5px 8px',
                                          fontWeight: isHeader ? 700 : 400,
                                          textAlign: isNumeric ? 'right' : 'left',
                                          wordBreak: 'break-word',
                                        }}
                                      >
                                        {val}
                                      </td>
                                    );
                                  })}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  })}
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