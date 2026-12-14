import React, { useState } from 'react';

const EXIF_TAGS = {
  0x010f: 'Camera Make',
  0x0110: 'Camera Model',
  0x0112: 'Orientation',
  0x0131: 'Software / Editor',
  0x0132: 'Date / Time Modified',
  0x829a: 'Exposure Time',
  0x829d: 'F-Number (Aperture)',
  0x8827: 'ISO Speed',
  0x9003: 'Date Taken (Original)',
  0x9004: 'Date Digitized',
  0x920a: 'Focal Length',
  0xa430: 'Camera Owner',
  0xa431: 'Body Serial Number',
  0xa434: 'Lens Model',
};

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readAscii(view, offset, length) {
  let out = '';
  for (let i = 0; i < length; i++) {
    const code = view.getUint8(offset + i);
    if (code === 0) break;
    if (code >= 32 && code <= 126) out += String.fromCharCode(code);
  }
  return out.trim();
}

function readRational(view, offset, littleEndian) {
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  return den ? num / den : 0;
}

function dmsToDecimal(d, m, s, ref) {
  let dec = d + m / 60 + s / 3600;
  if (ref === 'S' || ref === 'W') dec = -dec;
  return dec;
}

// Lightweight client-side JPEG APP1 EXIF & GPS parser
function parseJpegExifMetadata(buffer) {
  const view = new DataView(buffer);
  const rows = [];
  let gpsLat = null;
  let gpsLatRef = 'N';
  let gpsLon = null;
  let gpsLonRef = 'E';

  if (view.byteLength < 4 || view.getUint16(0, false) !== 0xffd8) {
    return { rows, gpsCoords: null };
  }

  let offset = 2;
  while (offset + 4 < view.byteLength) {
    const marker = view.getUint16(offset, false);
    offset += 2;
    if (marker === 0xffd9 || marker === 0xffda) break;

    const segLength = view.getUint16(offset, false);
    if (marker === 0xffe1 && offset + 8 < view.byteLength) {
      // Check "Exif\0\0"
      if (
        view.getUint32(offset + 2, false) === 0x45786966 &&
        view.getUint16(offset + 6, false) === 0x0000
      ) {
        const tiffStart = offset + 8;
        const endianMark = view.getUint16(tiffStart, false);
        const littleEndian = endianMark === 0x4949;

        const readIfd = (ifdOffset, isGps = false) => {
          const absIfd = tiffStart + ifdOffset;
          if (absIfd + 2 > view.byteLength) return;
          const entries = view.getUint16(absIfd, littleEndian);

          for (let i = 0; i < entries; i++) {
            const entryOffset = absIfd + 2 + i * 12;
            if (entryOffset + 12 > view.byteLength) break;

            const tag = view.getUint16(entryOffset, littleEndian);
            const type = view.getUint16(entryOffset + 2, littleEndian);
            const count = view.getUint32(entryOffset + 4, littleEndian);
            const valFieldOffset = entryOffset + 8;

            // Sub-IFD pointers (ExifIFD = 0x8769, GPSInfoIFD = 0x8825)
            if (tag === 0x8769) {
              readIfd(view.getUint32(valFieldOffset, littleEndian), false);
              continue;
            }
            if (tag === 0x8825) {
              readIfd(view.getUint32(valFieldOffset, littleEndian), true);
              continue;
            }

            const typeSizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
            const totalBytes = (typeSizes[type] || 1) * count;
            const dataOffset =
              totalBytes <= 4
                ? valFieldOffset
                : tiffStart + view.getUint32(valFieldOffset, littleEndian);

            if (dataOffset + totalBytes > view.byteLength) continue;

            if (isGps) {
              if (tag === 0x0001 && type === 2) {
                gpsLatRef = readAscii(view, dataOffset, count) || 'N';
              } else if (tag === 0x0002 && type === 5 && count >= 3) {
                const d = readRational(view, dataOffset, littleEndian);
                const m = readRational(view, dataOffset + 8, littleEndian);
                const s = readRational(view, dataOffset + 16, littleEndian);
                gpsLat = { d, m, s };
              } else if (tag === 0x0003 && type === 2) {
                gpsLonRef = readAscii(view, dataOffset, count) || 'E';
              } else if (tag === 0x0004 && type === 5 && count >= 3) {
                const d = readRational(view, dataOffset, littleEndian);
                const m = readRational(view, dataOffset + 8, littleEndian);
                const s = readRational(view, dataOffset + 16, littleEndian);
                gpsLon = { d, m, s };
              }
              continue;
            }

            const label = EXIF_TAGS[tag];
            if (!label) continue;

            let displayVal = '';
            if (type === 2) {
              displayVal = readAscii(view, dataOffset, count);
            } else if (type === 3) {
              displayVal = String(view.getUint16(dataOffset, littleEndian));
            } else if (type === 4) {
              displayVal = String(view.getUint32(dataOffset, littleEndian));
            } else if (type === 5) {
              const r = readRational(view, dataOffset, littleEndian);
              if (tag === 0x829a && r > 0 && r < 1) {
                displayVal = `1/${Math.round(1 / r)} sec`;
              } else if (tag === 0x829d) {
                displayVal = `f/${r.toFixed(1)}`;
              } else if (tag === 0x920a) {
                displayVal = `${r.toFixed(1)} mm`;
              } else {
                displayVal = r.toFixed(2);
              }
            }

            if (displayVal) {
              rows.push({ label, value: displayVal });
            }
          }
        };

        const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
        readIfd(firstIfdOffset, false);
        break;
      }
    }
    offset += segLength;
  }

  let gpsCoords = null;
  if (gpsLat && gpsLon) {
    const lat = dmsToDecimal(gpsLat.d, gpsLat.m, gpsLat.s, gpsLatRef);
    const lon = dmsToDecimal(gpsLon.d, gpsLon.m, gpsLon.s, gpsLonRef);
    if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
      gpsCoords = {
        lat: lat.toFixed(6),
        lon: lon.toFixed(6),
      };
      rows.unshift({
        label: 'GPS Location Coordinates',
        value: `${lat.toFixed(6)}, ${lon.toFixed(6)}`,
        sensitive: true,
      });
    }
  }

  return { rows, gpsCoords };
}

export default function RemoveExifTool() {
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [exifRows, setExifRows] = useState([]);
  const [gpsCoords, setGpsCoords] = useState(null);

  const [outputFormat, setOutputFormat] = useState('image/jpeg');
  const [processing, setProcessing] = useState(false);
  const [cleanedResult, setCleanedResult] = useState(null);

  const handleFileChange = async (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    setFile(selected);
    setCleanedResult(null);
    setOutputFormat(selected.type === 'image/png' ? 'image/png' : 'image/jpeg');

    const url = URL.createObjectURL(selected);
    setPreviewUrl(url);

    const img = new Image();
    img.onload = () => {
      setDimensions({ width: img.width, height: img.height });
    };
    img.src = url;

    const buffer = await selected.arrayBuffer();
    const parsed = parseJpegExifMetadata(buffer);
    setExifRows(parsed.rows);
    setGpsCoords(parsed.gpsCoords);
  };

  const handleStripMetadata = () => {
    if (!previewUrl || !file) return;
    setProcessing(true);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);

      const ext = outputFormat === 'image/png' ? 'png' : 'jpg';
      canvas.toBlob(
        (blob) => {
          setCleanedResult({
            url: URL.createObjectURL(blob),
            name: `${file.name.replace(/\.[^/.]+$/, '')}-no-exif.${ext}`,
            size: blob.size,
          });
          setProcessing(false);
        },
        outputFormat,
        outputFormat === 'image/jpeg' ? 0.95 : undefined
      );
    };
    img.src = previewUrl;
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!file ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: 'var(--primary-orange)' }}
        >
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-shield-check fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select Photo to View &amp; Remove EXIF / GPS Metadata</h2>
          <p className="text-secondary small mb-0">
            Inspect hidden GPS coordinates, camera model, serial number, and timestamps—and strip all metadata locally before sharing online.
          </p>
        </label>
      ) : (
        <div>
          {/* File Header */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              <strong className="text-body">{file.name}</strong> ({formatBytes(file.size)} •{' '}
              <span className="text-body fw-semibold">
                {dimensions.width} × {dimensions.height} px
              </span>
              )
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3"
              onClick={() => {
                setFile(null);
                setPreviewUrl(null);
                setExifRows([]);
                setGpsCoords(null);
                setCleanedResult(null);
              }}
            >
              Change Photo
            </button>
          </div>

          <div className="row g-4 align-items-start">
            {/* Left Column: Preview & Clean Export */}
            <div className="col-12 col-md-5 text-center">
              <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
                <img
                  src={previewUrl}
                  alt="Metadata inspection preview"
                  className="img-fluid rounded-3 shadow-sm"
                  style={{ maxHeight: '280px', objectFit: 'contain' }}
                />
              </div>

              <div className="mb-3 text-start">
                <label className="form-label small fw-semibold text-body mb-1">
                  Clean Output Format
                </label>
                <select
                  className="form-select form-select-sm"
                  value={outputFormat}
                  onChange={(e) => {
                    setOutputFormat(e.target.value);
                    setCleanedResult(null);
                  }}
                >
                  <option value="image/jpeg">Clean JPEG (.jpg — Zero EXIF)</option>
                  <option value="image/png">Clean PNG (.png — Zero Metadata)</option>
                </select>
              </div>

              <button
                type="button"
                className="btn btn-snapcat rounded-pill px-4 py-2 fw-semibold w-100"
                onClick={handleStripMetadata}
                disabled={processing}
              >
                {processing ? 'Stripping Metadata...' : 'Remove All EXIF & GPS Data'}
              </button>
            </div>

            {/* Right Column: Detected EXIF / GPS Report */}
            <div className="col-12 col-md-7">
              <div className="p-3 rounded-4 bg-body-tertiary border">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span className="fw-bold small text-body">
                    <i className="bi bi-info-circle-fill text-warning me-1"></i>
                    Detected Embedded Metadata ({exifRows.length} tag{exifRows.length === 1 ? '' : 's'})
                  </span>
                  {gpsCoords && (
                    <span className="badge bg-danger-subtle text-danger border border-danger-subtle">
                      GPS Location Found
                    </span>
                  )}
                </div>

                {exifRows.length > 0 ? (
                  <div className="table-responsive">
                    <table className="table table-sm table-borderless small mb-0">
                      <tbody>
                        {exifRows.map((row, idx) => (
                          <tr key={idx} className="border-bottom">
                            <td className="text-secondary py-2" style={{ width: '42%' }}>
                              {row.label}
                            </td>
                            <td
                              className={`py-2 fw-semibold ${
                                row.sensitive ? 'text-danger' : 'text-body'
                              }`}
                            >
                              {row.value}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="small text-secondary mb-0 py-3">
                    No readable camera EXIF or GPS tags found in this file (or it was already stripped by a messaging app). Clicking <strong>Remove All EXIF &amp; GPS Data</strong> will still re-encode a fresh metadata-free copy.
                  </p>
                )}
              </div>

              {cleanedResult && (
                <div className="p-4 rounded-4 bg-body-tertiary border text-center mt-3">
                  <p className="fw-bold text-success small mb-2">
                    <i className="bi bi-check-circle-fill me-1"></i>
                    All EXIF, Camera &amp; GPS Metadata Removed! ({formatBytes(cleanedResult.size)})
                  </p>
                  <a
                    href={cleanedResult.url}
                    download={cleanedResult.name}
                    className="btn btn-success rounded-pill px-4 py-2 fw-semibold"
                  >
                    <i className="bi bi-download me-2"></i>Download Clean Photo ({cleanedResult.name})
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}