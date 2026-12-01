import React, { useState } from 'react';
import JSZip from 'jszip';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// Convert English Metric Units (EMU) to percentage relative to slide width/height
function emuToPct(val, totalEmu) {
  const num = Number(val || 0);
  if (!totalEmu || isNaN(num)) return 0;
  return Math.max(0, Math.min(100, (num / totalEmu) * 100));
}

function getMimeFromExt(filename) {
  const ext = filename.split('.').pop()?.toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

export default function PptToPdfTool() {
  const [file, setFile] = useState(null);
  const [slidesData, setSlidesData] = useState([]);
  const [slideAspect, setSlideAspect] = useState({ width: 960, height: 540 }); // 16:9 default
  const [parsing, setParsing] = useState(false);
  const [converting, setConverting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleFileChange = async (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    setError('');
    setResult(null);
    setSlidesData([]);
    setProgress(0);

    if (selected.name.toLowerCase().endsWith('.ppt') && !selected.name.toLowerCase().endsWith('.pptx')) {
      setError(
        'Legacy binary .ppt files are not supported in-browser. Please save your presentation as .pptx in PowerPoint or Google Slides and try again.'
      );
      return;
    }

    setFile(selected);
    setParsing(true);

    try {
      const arrayBuffer = await selected.arrayBuffer();
      const zip = await JSZip.loadAsync(arrayBuffer);
      const parser = new DOMParser();

      // 1. Read presentation.xml for slide dimensions & ordered slide rIds
      const presXmlStr = await zip.file('ppt/presentation.xml')?.async('string');
      const presRelsStr = await zip.file('ppt/_rels/presentation.xml.rels')?.async('string');

      if (!presXmlStr) {
        throw new Error('Invalid .pptx file: missing presentation.xml.');
      }

      const presDoc = parser.parseFromString(presXmlStr, 'application/xml');
      const sldSz = presDoc.getElementsByTagName('p:sldSz')[0];
      const slideCx = Number(sldSz?.getAttribute('cx')) || 12192000; // 13.333 in in EMU
      const slideCy = Number(sldSz?.getAttribute('cy')) || 6858000;  // 7.5 in in EMU

      const renderWidth = 960;
      const renderHeight = Math.round((slideCy / slideCx) * renderWidth);
      setSlideAspect({ width: renderWidth, height: renderHeight });

      // Map relationship IDs to slide targets
      const relMap = {};
      if (presRelsStr) {
        const relDoc = parser.parseFromString(presRelsStr, 'application/xml');
        const rels = Array.from(relDoc.getElementsByTagName('Relationship'));
        for (const rel of rels) {
          const id = rel.getAttribute('Id');
          const target = rel.getAttribute('Target');
          if (id && target) {
            relMap[id] = target.startsWith('/') ? target.slice(1) : `ppt/${target.replace(/^ppt\//, '')}`;
          }
        }
      }

      const sldIdNodes = Array.from(presDoc.getElementsByTagName('p:sldId'));
      let orderedSlidePaths = sldIdNodes
        .map((node) => relMap[node.getAttribute('r:id')])
        .filter(Boolean);

      // Fallback if relationship ordering wasn't found
      if (orderedSlidePaths.length === 0) {
        orderedSlidePaths = Object.keys(zip.files)
          .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
          .sort((a, b) => {
            const na = parseInt(a.match(/\d+/)?.[0] || '0', 10);
            const nb = parseInt(b.match(/\d+/)?.[0] || '0', 10);
            return na - nb;
          });
      }

      if (orderedSlidePaths.length === 0) {
        throw new Error('No slides found inside this PowerPoint presentation.');
      }

      const parsedSlides = [];

      for (let idx = 0; idx < orderedSlidePaths.length; idx++) {
        const slidePath = orderedSlidePaths[idx];
        const slideXmlStr = await zip.file(slidePath)?.async('string');
        if (!slideXmlStr) continue;

        const slideDoc = parser.parseFromString(slideXmlStr, 'application/xml');

        // Load slide relationships for embedded images
        const slideFileName = slidePath.split('/').pop();
        const slideRelsPath = `ppt/slides/_rels/${slideFileName}.rels`;
        const slideRelsStr = await zip.file(slideRelsPath)?.async('string');
        const slideRelMap = {};
        if (slideRelsStr) {
          const sRelDoc = parser.parseFromString(slideRelsStr, 'application/xml');
          for (const rel of Array.from(sRelDoc.getElementsByTagName('Relationship'))) {
            const id = rel.getAttribute('Id');
            const target = rel.getAttribute('Target');
            if (id && target) {
              const normalized = target.replace(/^\.\.\//, 'ppt/');
              slideRelMap[id] = normalized;
            }
          }
        }

        // Check slide solid background color if present
        let bgColor = '#ffffff';
        const bgNode = slideDoc.getElementsByTagName('p:bg')[0];
        if (bgNode) {
          const srgb = bgNode.getElementsByTagName('a:srgbClr')[0]?.getAttribute('val');
          if (srgb && /^[0-9A-Fa-f]{6}$/.test(srgb)) {
            bgColor = `#${srgb}`;
          }
        }

        const elements = [];

        // Extract shapes & text boxes (<p:sp>)
        const spNodes = Array.from(slideDoc.getElementsByTagName('p:sp'));
        for (const sp of spNodes) {
          const xfrm = sp.getElementsByTagName('a:xfrm')[0];
          const off = xfrm?.getElementsByTagName('a:off')[0];
          const ext = xfrm?.getElementsByTagName('a:ext')[0];

          const left = emuToPct(off?.getAttribute('x'), slideCx);
          const top = emuToPct(off?.getAttribute('y'), slideCy);
          const width = emuToPct(ext?.getAttribute('cx'), slideCx) || 85;
          const height = emuToPct(ext?.getAttribute('cy'), slideCy) || 15;

          const pNodes = Array.from(sp.getElementsByTagName('a:p'));
          const paragraphs = [];

          for (const p of pNodes) {
            const rNodes = Array.from(p.getElementsByTagName('a:r'));
            let lineText = '';
            let fontSizePt = 16;
            let isBold = false;
            let textColor = '';

            for (const r of rNodes) {
              const tNode = r.getElementsByTagName('a:t')[0];
              if (tNode?.textContent) {
                lineText += tNode.textContent;
              }
              const rPr = r.getElementsByTagName('a:rPr')[0];
              if (rPr) {
                const sz = Number(rPr.getAttribute('sz'));
                if (sz > 0) fontSizePt = Math.round(sz / 100);
                if (rPr.getAttribute('b') === '1') isBold = true;
                const clr = rPr.getElementsByTagName('a:srgbClr')[0]?.getAttribute('val');
                if (clr && /^[0-9A-Fa-f]{6}$/.test(clr)) textColor = `#${clr}`;
              }
            }

            if (lineText.trim()) {
              paragraphs.push({
                text: lineText,
                fontSizePx: Math.max(11, Math.min(44, Math.round(fontSizePt * 1.15))),
                bold: isBold || fontSizePt >= 24,
                color: textColor || (bgColor === '#ffffff' ? '#1e293b' : '#f8fafc'),
              });
            }
          }

          if (paragraphs.length > 0) {
            elements.push({
              type: 'text',
              left,
              top,
              width,
              height,
              paragraphs,
            });
          }
        }

        // Extract images (<p:pic>)
        const picNodes = Array.from(slideDoc.getElementsByTagName('p:pic'));
        for (const pic of picNodes) {
          const blip = pic.getElementsByTagName('a:blip')[0];
          const embedId = blip?.getAttribute('r:embed');
          const mediaPath = embedId ? slideRelMap[embedId] : null;
          if (!mediaPath || !zip.file(mediaPath)) continue;

          const xfrm = pic.getElementsByTagName('a:xfrm')[0];
          const off = xfrm?.getElementsByTagName('a:off')[0];
          const ext = xfrm?.getElementsByTagName('a:ext')[0];

          const imgBase64 = await zip.file(mediaPath).async('base64');
          const mime = getMimeFromExt(mediaPath);

          elements.push({
            type: 'image',
            left: emuToPct(off?.getAttribute('x'), slideCx),
            top: emuToPct(off?.getAttribute('y'), slideCy),
            width: emuToPct(ext?.getAttribute('cx'), slideCx) || 40,
            height: emuToPct(ext?.getAttribute('cy'), slideCy) || 40,
            src: `data:${mime};base64,${imgBase64}`,
          });
        }

        // Extract tables (<a:tbl>)
        const tblNodes = Array.from(slideDoc.getElementsByTagName('a:tbl'));
        for (const tbl of tblNodes) {
          const trNodes = Array.from(tbl.getElementsByTagName('a:tr'));
          const rows = trNodes.map((tr) =>
            Array.from(tr.getElementsByTagName('a:tc')).map((tc) =>
              Array.from(tc.getElementsByTagName('a:t'))
                .map((t) => t.textContent || '')
                .join(' ')
                .trim()
            )
          );
          if (rows.length > 0) {
            elements.push({
              type: 'table',
              left: 6,
              top: 22,
              width: 88,
              rows,
            });
          }
        }

        parsedSlides.push({
          number: idx + 1,
          bgColor,
          elements,
        });
      }

      setSlidesData(parsedSlides);
    } catch (err) {
      console.error(err);
      setError(err?.message || 'Unable to parse .pptx presentation.');
      setFile(null);
    } finally {
      setParsing(false);
    }
  };

  const handleConvertToPdf = async () => {
    if (slidesData.length === 0) return;
    setConverting(true);
    setProgress(5);
    setError('');
    setResult(null);

    try {
      const pdf = new jsPDF({
        orientation: slideAspect.width >= slideAspect.height ? 'landscape' : 'portrait',
        unit: 'px',
        format: [slideAspect.width, slideAspect.height],
      });

      for (let i = 0; i < slidesData.length; i++) {
        const slideEl = document.getElementById(`pptx-slide-render-${i}`);
        if (!slideEl) continue;

        if (i > 0) {
          pdf.addPage([slideAspect.width, slideAspect.height]);
        }

        const canvas = await html2canvas(slideEl, {
          scale: 2,
          useCORS: true,
          backgroundColor: slidesData[i].bgColor || '#ffffff',
          logging: false,
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.94);
        pdf.addImage(imgData, 'JPEG', 0, 0, slideAspect.width, slideAspect.height);

        setProgress(Math.round(((i + 1) / slidesData.length) * 100));
        await new Promise((r) => setTimeout(r, 0));
      }

      const pdfBlob = pdf.output('blob');
      const outName = `${file.name.replace(/\.pptx?$/i, '')}.pdf`;

      setResult({
        url: URL.createObjectURL(pdfBlob),
        name: outName,
        size: pdfBlob.size,
        pages: slidesData.length,
      });
    } catch (err) {
      console.error(err);
      setError(`Conversion failed: ${err?.message || 'Unable to export presentation to PDF.'}`);
    } finally {
      setConverting(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!file ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: '#c2410c' }}
        >
          <input
            type="file"
            accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-easel2-fill fs-1 mb-2 d-block" style={{ color: '#c2410c' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select PowerPoint File (.PPTX) to Convert to PDF</h2>
          <p className="text-secondary small mb-0">
            100% in-browser PPTX to PDF converter—preserves slide layouts, text, tables &amp; embedded images.
          </p>
        </label>
      ) : (
        <div>
          {/* File Header */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              <strong className="text-body">{file.name}</strong> ({formatBytes(file.size)} •{' '}
              <span className="text-body fw-semibold">{slidesData.length} slides</span>)
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3"
              onClick={() => {
                setFile(null);
                setSlidesData([]);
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
              Extracting slides and embedded media from presentation...
            </div>
          )}

          {slidesData.length > 0 && (
            <>
              <div className="text-center mb-4">
                <button
                  type="button"
                  className="btn btn-snapcat rounded-pill px-5 py-2 fw-semibold"
                  onClick={handleConvertToPdf}
                  disabled={converting}
                >
                  {converting
                    ? `Exporting Slides to PDF... ${progress}%`
                    : `Convert ${slidesData.length} Slides to PDF Now`}
                </button>
              </div>

              {converting && (
                <div className="progress mb-4" style={{ height: '10px' }}>
                  <div
                    className="progress-bar progress-bar-striped progress-bar-animated bg-warning"
                    style={{ width: `${progress || 15}%` }}
                  ></div>
                </div>
              )}

              {result && (
                <div className="p-4 rounded-4 bg-body-tertiary border text-center mb-4">
                  <p className="fw-bold text-success mb-2">
                    PDF Ready! ({result.pages} slide{result.pages > 1 ? 's' : ''} • {formatBytes(result.size)})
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

              {/* Slide Preview Deck */}
              <div className="mb-2 d-flex justify-content-between align-items-center">
                <span className="small fw-semibold text-secondary">
                  Slide Deck Preview ({slidesData.length} slides):
                </span>
                <span className="badge bg-secondary-subtle text-secondary">
                  {slideAspect.width} × {slideAspect.height} px
                </span>
              </div>

              <div
                className="d-flex flex-column gap-4 p-3 rounded-4 bg-body-tertiary border overflow-auto"
                style={{ maxHeight: '560px' }}
              >
                {slidesData.map((slide, idx) => (
                  <div key={slide.number} className="mx-auto" style={{ maxWidth: '100%' }}>
                    <div className="small text-secondary mb-1 fw-semibold">
                      Slide {slide.number}
                    </div>
                    <div
                      id={`pptx-slide-render-${idx}`}
                      className="position-relative border shadow-sm overflow-hidden"
                      style={{
                        width: `${slideAspect.width}px`,
                        height: `${slideAspect.height}px`,
                        backgroundColor: slide.bgColor,
                        fontFamily: "'Segoe UI', Roboto, Arial, sans-serif",
                      }}
                    >
                      {slide.elements.map((el, elIdx) => {
                        if (el.type === 'image') {
                          return (
                            <img
                              key={elIdx}
                              src={el.src}
                              alt={`Slide ${slide.number} graphic`}
                              style={{
                                position: 'absolute',
                                left: `${el.left}%`,
                                top: `${el.top}%`,
                                width: `${el.width}%`,
                                height: `${el.height}%`,
                                objectFit: 'contain',
                              }}
                            />
                          );
                        }

                        if (el.type === 'table') {
                          return (
                            <div
                              key={elIdx}
                              style={{
                                position: 'absolute',
                                left: `${el.left}%`,
                                top: `${el.top}%`,
                                width: `${el.width}%`,
                              }}
                            >
                              <table
                                style={{
                                  width: '100%',
                                  borderCollapse: 'collapse',
                                  fontSize: '13px',
                                  color: '#1e293b',
                                  backgroundColor: '#ffffff',
                                }}
                              >
                                <tbody>
                                  {el.rows.map((r, rIdx) => (
                                    <tr key={rIdx}>
                                      {r.map((cell, cIdx) => (
                                        <td
                                          key={cIdx}
                                          style={{
                                            border: '1px solid #cbd5e1',
                                            padding: '6px 8px',
                                          }}
                                        >
                                          {cell}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={elIdx}
                            style={{
                              position: 'absolute',
                              left: `${el.left}%`,
                              top: `${el.top}%`,
                              width: `${el.width}%`,
                              minHeight: `${el.height}%`,
                              padding: '4px 8px',
                              overflow: 'hidden',
                            }}
                          >
                            {el.paragraphs.map((p, pIdx) => (
                              <div
                                key={pIdx}
                                style={{
                                  fontSize: `${p.fontSizePx}px`,
                                  fontWeight: p.bold ? 700 : 400,
                                  color: p.color,
                                  lineHeight: 1.35,
                                  marginBottom: '6px',
                                }}
                              >
                                {p.text}
                              </div>
                            ))}
                          </div>
                        );
                      })}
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