import React, { useState, useRef, useEffect, useCallback } from 'react';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

// Compute perpendicular distance from point P to segment AB for Ramer-Douglas-Peucker
function perpendicularDistance(pt, lineStart, lineEnd) {
  const dx = lineEnd[0] - lineStart[0];
  const dy = lineEnd[1] - lineStart[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(pt[0] - lineStart[0], pt[1] - lineStart[1]);
  }
  const t = ((pt[0] - lineStart[0]) * dx + (pt[1] - lineStart[1]) * dy) / lenSq;
  const projX = lineStart[0] + t * dx;
  const projY = lineStart[1] + t * dy;
  return Math.hypot(pt[0] - projX, pt[1] - projY);
}

// Ramer-Douglas-Peucker simplification on closed polygon ring
function simplifyClosedLoop(points, epsilon) {
  const n = points.length;
  if (n <= 4 || epsilon <= 0) return points;

  // Find point farthest from points[0] to split closed loop into two open chains
  let maxDist = 0;
  let splitIdx = 0;
  for (let i = 1; i < n; i++) {
    const d = Math.hypot(points[i][0] - points[0][0], points[i][1] - points[0][1]);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }

  if (splitIdx === 0 || maxDist < epsilon) return points.slice(0, 3);

  function rdpOpen(chain) {
    if (chain.length <= 2) return chain;
    let dmax = 0;
    let index = 0;
    const end = chain.length - 1;
    for (let i = 1; i < end; i++) {
      const d = perpendicularDistance(chain[i], chain[0], chain[end]);
      if (d > dmax) {
        index = i;
        dmax = d;
      }
    }
    if (dmax > epsilon) {
      const left = rdpOpen(chain.slice(0, index + 1));
      const right = rdpOpen(chain.slice(index));
      return left.slice(0, -1).concat(right);
    }
    return [chain[0], chain[end]];
  }

  const chainA = points.slice(0, splitIdx + 1);
  const chainB = points.slice(splitIdx).concat([points[0]]);

  const simpA = rdpOpen(chainA);
  const simpB = rdpOpen(chainB);

  return simpA.slice(0, -1).concat(simpB.slice(0, -1));
}

// Convert simplified polygon ring into smooth SVG path string (Linear or Catmull-Rom Cubic Bezier)
function loopToSvgPathData(pts, smoothness, precision = 1) {
  const n = pts.length;
  if (n < 3) return '';
  const fmt = (v) => Number(v.toFixed(precision));

  if (smoothness <= 0.02) {
    let d = `M${fmt(pts[0][0])} ${fmt(pts[0][1])}`;
    for (let i = 1; i < n; i++) {
      d += ` L${fmt(pts[i][0])} ${fmt(pts[i][1])}`;
    }
    return `${d} Z`;
  }

  // Closed Catmull-Rom to Cubic Bezier conversion with corner-angle protection
  const tension = Math.min(0.65, smoothness * 0.55);
  let d = `M${fmt(pts[0][0])} ${fmt(pts[0][1])}`;

  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];

    // Preserve sharp corners when interior turn angle is acute (< 75 deg)
    const v1x = p1[0] - p0[0];
    const v1y = p1[1] - p0[1];
    const v2x = p2[0] - p1[0];
    const v2y = p2[1] - p1[1];
    const len1 = Math.hypot(v1x, v1y) || 1;
    const len2 = Math.hypot(v2x, v2y) || 1;
    const cosAngle = (v1x * v2x + v1y * v2y) / (len1 * len2);

    const localTension = cosAngle < 0.25 ? tension * 0.2 : tension;

    const cp1x = p1[0] + ((p2[0] - p0[0]) / 6) * (localTension * 3);
    const cp1y = p1[1] + ((p2[1] - p0[1]) / 6) * (localTension * 3);
    const cp2x = p2[0] - ((p3[0] - p1[0]) / 6) * (localTension * 3);
    const cp2y = p2[1] - ((p3[1] - p1[1]) / 6) * (localTension * 3);

    d += ` C${fmt(cp1x)} ${fmt(cp1y)}, ${fmt(cp2x)} ${fmt(cp2y)}, ${fmt(p2[0])} ${fmt(p2[1])}`;
  }

  return `${d} Z`;
}

// Marching Squares contour tracer on padded binary grid
function traceBitmapContours(rgbaData, width, height, { threshold, invert, speckleMinLen, simplifyEpsilon, smoothness }) {
  // Pad image by 1px border of 0s so edge-touching shapes always close cleanly
  const pw = width + 2;
  const ph = height + 2;
  const grid = new Uint8Array(pw * ph);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const alpha = rgbaData[p + 3];
      let isInk = false;
      if (alpha >= 64) {
        const lum = 0.299 * rgbaData[p] + 0.587 * rgbaData[p + 1] + 0.114 * rgbaData[p + 2];
        isInk = invert ? lum >= threshold : lum <= threshold;
      }
      grid[(y + 1) * pw + (x + 1)] = isInk ? 1 : 0;
    }
  }

  // Marching Squares cell lookup: each cell (cx, cy) inspects 2x2 corners:
  // TL=(cx,cy), TR=(cx+1,cy), BR=(cx+1,cy+1), BL=(cx,cy+1)
  // Edges: 0=Top(cx+0.5, cy), 1=Right(cx+1, cy+0.5), 2=Bottom(cx+0.5, cy+1), 3=Left(cx, cy+0.5)
  const cellsW = pw - 1;
  const cellsH = ph - 1;
  const visitedEdges = new Uint8Array(cellsW * cellsH * 4);

  const edgePoint = (cx, cy, edge) => {
    // Shift back by -1 to undo padding offset
    if (edge === 0) return [cx + 0.5 - 1, cy - 1];
    if (edge === 1) return [cx + 1 - 1, cy + 0.5 - 1];
    if (edge === 2) return [cx + 0.5 - 1, cy + 1 - 1];
    return [cx - 1, cy + 0.5 - 1];
  };

  // Transition map inside a cell given entry edge (0..3) and 4-bit case (TL*8 | TR*4 | BR*2 | BL*1)
  const getNextEdge = (caseId, entryEdge) => {
    switch (caseId) {
      case 1: // BL
        return entryEdge === 3 ? 2 : 3;
      case 2: // BR
        return entryEdge === 2 ? 1 : 2;
      case 3: // BL + BR
        return entryEdge === 3 ? 1 : 3;
      case 4: // TR
        return entryEdge === 1 ? 0 : 1;
      case 5: // TR + BL (saddle)
        if (entryEdge === 0) return 1;
        if (entryEdge === 1) return 0;
        if (entryEdge === 2) return 3;
        return 2;
      case 6: // TR + BR
        return entryEdge === 2 ? 0 : 2;
      case 7: // TR + BR + BL (missing TL)
        return entryEdge === 3 ? 0 : 3;
      case 8: // TL
        return entryEdge === 0 ? 3 : 0;
      case 9: // TL + BL
        return entryEdge === 0 ? 2 : 0;
      case 10: // TL + BR (saddle)
        if (entryEdge === 0) return 3;
        if (entryEdge === 3) return 0;
        if (entryEdge === 1) return 2;
        return 1;
      case 11: // TL + BL + BR (missing TR)
        return entryEdge === 0 ? 1 : 0;
      case 12: // TL + TR
        return entryEdge === 1 ? 3 : 1;
      case 13: // TL + TR + BL (missing BR)
        return entryEdge === 1 ? 2 : 1;
      case 14: // TL + TR + BR (missing BL)
        return entryEdge === 2 ? 3 : 2;
      default:
        return -1;
    }
  };

  const neighborStep = [
    [0, -1, 2], // exit Top -> enter neighbor (cx, cy-1) at Bottom (2)
    [1, 0, 3],  // exit Right -> enter neighbor (cx+1, cy) at Left (3)
    [0, 1, 0],  // exit Bottom -> enter neighbor (cx, cy+1) at Top (0)
    [-1, 0, 1], // exit Left -> enter neighbor (cx-1, cy) at Right (1)
  ];

  const simplifiedLoops = [];
  let totalNodes = 0;

  for (let cy = 0; cy < cellsH; cy++) {
    for (let cx = 0; cx < cellsW; cx++) {
      const tl = grid[cy * pw + cx];
      const tr = grid[cy * pw + cx + 1];
      const br = grid[(cy + 1) * pw + cx + 1];
      const bl = grid[(cy + 1) * pw + cx];
      const caseId = (tl << 3) | (tr << 2) | (br << 1) | bl;

      if (caseId === 0 || caseId === 15) continue;

      for (let startEdge = 0; startEdge < 4; startEdge++) {
        // Only start from valid active edges for this cell
        const nextCheck = getNextEdge(caseId, startEdge);
        if (nextCheck === -1) continue;

        const vIdx = (cy * cellsW + cx) * 4 + startEdge;
        if (visitedEdges[vIdx]) continue;

        const rawLoop = [];
        let curX = cx;
        let curY = cy;
        let curEntry = startEdge;
        let safety = 0;
        const maxSteps = cellsW * cellsH * 2;

        while (safety++ < maxSteps) {
          if (curX < 0 || curX >= cellsW || curY < 0 || curY >= cellsH) break;

          const cTl = grid[curY * pw + curX];
          const cTr = grid[curY * pw + curX + 1];
          const cBr = grid[(curY + 1) * pw + curX + 1];
          const cBl = grid[(curY + 1) * pw + curX];
          const cId = (cTl << 3) | (cTr << 2) | (cBr << 1) | cBl;
          if (cId === 0 || cId === 15) break;

          const entryKey = (curY * cellsW + curX) * 4 + curEntry;
          if (visitedEdges[entryKey]) break;
          visitedEdges[entryKey] = 1;

          const exitEdge = getNextEdge(cId, curEntry);
          if (exitEdge === -1) break;

          const exitKey = (curY * cellsW + curX) * 4 + exitEdge;
          visitedEdges[exitKey] = 1;

          rawLoop.push(edgePoint(curX, curY, exitEdge));

          const [dx, dy, nextEntry] = neighborStep[exitEdge];
          curX += dx;
          curY += dy;
          curEntry = nextEntry;

          if (curX === cx && curY === cy && curEntry === startEdge) {
            break;
          }
        }

        if (rawLoop.length >= Math.max(4, speckleMinLen)) {
          const simplified = simplifyClosedLoop(rawLoop, simplifyEpsilon);
          if (simplified.length >= 3) {
            simplifiedLoops.push(simplified);
            totalNodes += simplified.length;
          }
        }
      }
    }
  }

  const combinedPathData = simplifiedLoops
    .map((loop) => loopToSvgPathData(loop, smoothness))
    .filter(Boolean)
    .join(' ');

  return {
    loops: simplifiedLoops,
    pathData: combinedPathData,
    pathCount: simplifiedLoops.length,
    nodeCount: totalNodes,
  };
}

export default function ImageToSvgTool() {
  const [imageObj, setImageObj] = useState(null);
  const [baseName, setBaseName] = useState('vector-trace');
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  // Tracing Parameters
  const [threshold, setThreshold] = useState(145);
  const [invertPolarity, setInvertPolarity] = useState(false);
  const [simplifyEpsilon, setSimplifyEpsilon] = useState(1.4);
  const [smoothness, setSmoothness] = useState(0.55);
  const [speckleFilter, setSpeckleFilter] = useState(8);

  // Vector Appearance & Output
  const [fillColor, setFillColor] = useState('#0f172a');
  const [strokeMode, setStrokeMode] = useState(false);
  const [strokeWidth, setStrokeWidth] = useState(1.5);
  const [bgColor, setBgColor] = useState('transparent');
  const [showNodes, setShowNodes] = useState(false);
  const [zoomPct, setZoomPct] = useState(100);
  const [copiedType, setCopiedType] = useState('');

  // Vector Output Data
  const [traceResult, setTraceResult] = useState({
    loops: [],
    pathData: '',
    pathCount: 0,
    nodeCount: 0,
  });

  const rasterBufferRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBaseName(file.name.replace(/\.[^/.]+$/, ''));
    setCopiedType('');

    const img = new Image();
    img.onload = () => {
      // Cap working trace grid to 1000px for instant sub-100ms tracing & crisp curves
      const maxDim = 1000;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      const offscreen = document.createElement('canvas');
      offscreen.width = w;
      offscreen.height = h;
      const ctx = offscreen.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);

      rasterBufferRef.current = ctx.getImageData(0, 0, w, h);
      setDimensions({ width: w, height: h });
      setImageObj(img);
    };
    img.src = URL.createObjectURL(file);
  };

  const runVectorTrace = useCallback(() => {
    const imgData = rasterBufferRef.current;
    if (!imgData) return;

    const result = traceBitmapContours(imgData.data, imgData.width, imgData.height, {
      threshold,
      invert: invertPolarity,
      speckleMinLen: speckleFilter,
      simplifyEpsilon,
      smoothness,
    });
    setTraceResult(result);
  }, [threshold, invertPolarity, speckleFilter, simplifyEpsilon, smoothness]);

  useEffect(() => {
    if (imageObj) {
      runVectorTrace();
    }
  }, [imageObj, runVectorTrace]);

  const buildSvgCode = () => {
    const { width, height } = dimensions;
    if (!width || !height) return '';

    const bgRect =
      bgColor !== 'transparent'
        ? `\n  <rect width="100%" height="100%" fill="${bgColor}" />`
        : '';

    const pathAttrs = strokeMode
      ? `fill="none" stroke="${fillColor}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"`
      : `fill="${fillColor}" fill-rule="evenodd"`;

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${bgRect}\n  <path d="${traceResult.pathData}" ${pathAttrs} />\n</svg>`;
  };

  const buildReactJsxCode = () => {
    const { width, height } = dimensions;
    if (!width || !height) return '';

    const bgRect =
      bgColor !== 'transparent'
        ? `\n      <rect width="100%" height="100%" fill="${bgColor}" />`
        : '';

    const pathAttrs = strokeMode
      ? `fill="none" stroke="${fillColor}" strokeWidth={${strokeWidth}} strokeLinecap="round" strokeLinejoin="round"`
      : `fill="${fillColor}" fillRule="evenodd"`;

    return `export function TracedVectorIcon(props) {\n  return (\n    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" {...props}>${bgRect}\n      <path d="${traceResult.pathData}" ${pathAttrs} />\n    </svg>\n  );\n}`;
  };

  const svgString = buildSvgCode();
  const svgByteSize = new Blob([svgString]).size;

  const handleDownloadSvg = () => {
    if (!svgString) return;
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${baseName}-vector.svg`;
    link.click();
  };

  const handleCopyCode = async (text, type) => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopiedType(type);
    setTimeout(() => setCopiedType(''), 1800);
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!imageObj ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: 'var(--primary-orange)' }}
        >
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-bezier2 fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">
            Upload Stencil, Logo, or Line Art to Trace into Scalable SVG
          </h2>
          <p className="text-secondary small mb-0">
            100% client-side Marching Squares + Ramer–Douglas–Peucker + Bezier curve vectorization—exports clean SVG paths and React JSX locally.
          </p>
        </label>
      ) : (
        <div>
          {/* Top Metrics & Export Bar */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              <strong className="text-body">{baseName}</strong> ({dimensions.width}×{dimensions.height} viewBox) •{' '}
              <strong className="text-body">{traceResult.pathCount}</strong> contours •{' '}
              <strong className="text-body">{traceResult.nodeCount}</strong> anchor nodes •{' '}
              <span className="badge bg-success-subtle text-success border border-success-subtle">
                SVG: {formatBytes(svgByteSize)}
              </span>
            </div>

            <div className="d-flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-sm btn-snapcat rounded-pill px-4 fw-semibold"
                onClick={handleDownloadSvg}
                disabled={!traceResult.pathData}
              >
                <i className="bi bi-download me-1"></i>Download .SVG
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-primary rounded-pill px-3"
                onClick={() => handleCopyCode(svgString, 'svg')}
                disabled={!traceResult.pathData}
              >
                <i className={`bi ${copiedType === 'svg' ? 'bi-check2' : 'bi-code-slash'} me-1`}></i>
                {copiedType === 'svg' ? 'Copied SVG!' : 'Copy SVG'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                onClick={() => handleCopyCode(buildReactJsxCode(), 'jsx')}
                disabled={!traceResult.pathData}
              >
                {copiedType === 'jsx' ? 'Copied JSX!' : 'Copy JSX'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                onClick={() => setImageObj(null)}
              >
                Change Image
              </button>
            </div>
          </div>

          <div className="row g-4 align-items-start">
            {/* Left Column: Live Scalable SVG Viewport */}
            <div className="col-12 col-lg-7">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <div className="d-flex align-items-center gap-2">
                  <span className="small fw-semibold text-secondary">Zoom:</span>
                  {[50, 100, 200, 350].map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => setZoomPct(z)}
                      className={`btn btn-sm py-0 px-2 rounded-pill ${
                        zoomPct === z ? 'btn-snapcat text-white' : 'btn-outline-secondary'
                      }`}
                    >
                      {z}%
                    </button>
                  ))}
                </div>

                <div className="form-check form-switch mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="showVectorNodesSwitch"
                    checked={showNodes}
                    onChange={(e) => setShowNodes(e.target.checked)}
                  />
                  <label className="form-check-label small text-secondary" htmlFor="showVectorNodesSwitch">
                    Inspect Anchor Nodes
                  </label>
                </div>
              </div>

              <div
                className="rounded-4 border overflow-auto d-flex align-items-center justify-content-center p-3"
                style={{
                  height: '440px',
                  backgroundImage:
                    bgColor === 'transparent'
                      ? 'repeating-conic-gradient(#cbd5e1 0% 25%, #f8fafc 0% 50%)'
                      : 'none',
                  backgroundSize: '16px 16px',
                  backgroundColor: bgColor === 'transparent' ? 'transparent' : bgColor,
                }}
              >
                {traceResult.pathData ? (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
                    style={{
                      width: `${zoomPct}%`,
                      maxWidth: zoomPct === 100 ? '100%' : 'none',
                      maxHeight: zoomPct === 100 ? '400px' : 'none',
                      height: 'auto',
                    }}
                  >
                    <path
                      d={traceResult.pathData}
                      fill={strokeMode ? 'none' : fillColor}
                      fillRule="evenodd"
                      stroke={strokeMode ? fillColor : showNodes ? '#f97316' : 'none'}
                      strokeWidth={strokeMode ? strokeWidth : showNodes ? 0.8 : 0}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {showNodes &&
                      traceResult.loops.map((loop, lIdx) =>
                        loop.map((pt, pIdx) => (
                          <circle
                            key={`${lIdx}-${pIdx}`}
                            cx={pt[0]}
                            cy={pt[1]}
                            r={Math.max(1.2, dimensions.width / 350)}
                            fill="#f97316"
                          />
                        ))
                      )}
                  </svg>
                ) : (
                  <div className="text-center text-secondary small bg-body p-3 rounded-3 shadow-sm">
                    No vector contours detected at current threshold. Adjust the <strong>Ink Threshold</strong> slider or toggle <strong>Invert Polarity</strong>.
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Vector Tracing & Curve Controls */}
            <div className="col-12 col-lg-5">
              <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
                <div className="mb-3">
                  <label className="form-label small text-secondary mb-1">
                    Ink Detection Threshold: <strong className="text-body">{threshold}</strong>
                  </label>
                  <input
                    type="range"
                    className="form-range"
                    min="20"
                    max="235"
                    value={threshold}
                    onChange={(e) => setThreshold(Number(e.target.value))}
                  />
                </div>

                <div className="mb-3">
                  <label className="form-label small text-secondary mb-1">
                    Path Simplification (Node Reduction):{' '}
                    <strong className="text-body">{simplifyEpsilon.toFixed(1)} px</strong>
                  </label>
                  <input
                    type="range"
                    className="form-range"
                    min="0.2"
                    max="5.0"
                    step="0.2"
                    value={simplifyEpsilon}
                    onChange={(e) => setSimplifyEpsilon(Number(e.target.value))}
                  />
                </div>

                <div className="mb-3">
                  <label className="form-label small text-secondary mb-1">
                    Bezier Curve Smoothness:{' '}
                    <strong className="text-body">{Math.round(smoothness * 100)}%</strong>
                  </label>
                  <input
                    type="range"
                    className="form-range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={smoothness}
                    onChange={(e) => setSmoothness(Number(e.target.value))}
                  />
                </div>

                <div className="mb-3">
                  <label className="form-label small text-secondary mb-1">
                    Despeckle Noise Filter (Min Contour Length):{' '}
                    <strong className="text-body">{speckleFilter} pts</strong>
                  </label>
                  <input
                    type="range"
                    className="form-range"
                    min="0"
                    max="40"
                    step="2"
                    value={speckleFilter}
                    onChange={(e) => setSpeckleFilter(Number(e.target.value))}
                  />
                </div>

                <div className="form-check form-switch mb-0">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="invertVectorPolaritySwitch"
                    checked={invertPolarity}
                    onChange={(e) => setInvertPolarity(e.target.checked)}
                  />
                  <label className="form-check-label small fw-semibold text-body" htmlFor="invertVectorPolaritySwitch">
                    Invert Polarity (Trace Light Art on Dark Background)
                  </label>
                </div>
              </div>

              {/* Vector Fill, Stroke & Background Styling */}
              <div className="p-3 rounded-4 bg-body-tertiary border">
                <div className="row g-3 align-items-center mb-2">
                  <div className="col-6">
                    <label className="form-label small fw-bold text-body mb-1">Vector Ink Color</label>
                    <div className="d-flex align-items-center gap-2">
                      <input
                        type="color"
                        className="form-control form-control-color"
                        value={fillColor}
                        onChange={(e) => setFillColor(e.target.value)}
                      />
                      <span className="small font-monospace text-secondary">{fillColor}</span>
                    </div>
                  </div>

                  <div className="col-6">
                    <label className="form-label small fw-bold text-body mb-1">SVG Backdrop</label>
                    <select
                      className="form-select form-select-sm"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                    >
                      <option value="transparent">Transparent</option>
                      <option value="#ffffff">Pure White (#FFFFFF)</option>
                      <option value="#0f172a">Dark Slate (#0F172A)</option>
                    </select>
                  </div>
                </div>

                <div className="form-check form-switch mt-2">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="outlineStrokeModeSwitch"
                    checked={strokeMode}
                    onChange={(e) => setStrokeMode(e.target.checked)}
                  />
                  <label className="form-check-label small fw-semibold text-body" htmlFor="outlineStrokeModeSwitch">
                    Render as Wireframe Stroke Only (For Laser / Plotter Cutting)
                  </label>
                </div>

                {strokeMode && (
                  <div className="mt-2">
                    <label className="form-label small text-secondary mb-1">
                      Stroke Width: <strong className="text-body">{strokeWidth}px</strong>
                    </label>
                    <input
                      type="range"
                      className="form-range"
                      min="0.5"
                      max="6"
                      step="0.5"
                      value={strokeWidth}
                      onChange={(e) => setStrokeWidth(Number(e.target.value))}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}