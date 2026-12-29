import React, { useState, useMemo, useRef } from 'react';
import { TABS } from '../constants/toolConfig';
import {
  loadDocxForSplit,
  buildSplitPlan,
  exportSingleChunkDocx,
  exportCombinedChunksDocx,
  exportChunksAsZip,
} from '../utils/docxSplitter';

const formatBytes = (bytes) => {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const triggerDownload = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// Parses strings like "1-3, 5, 7-8" into a Set of 1-based indices
const parseRangeSelection = (input, maxCount) => {
  const result = new Set();
  const parts = input.split(',');
  for (const raw of parts) {
    const token = raw.trim();
    if (!token) continue;
    if (token.includes('-')) {
      const [startStr, endStr] = token.split('-');
      const start = Math.max(1, parseInt(startStr, 10));
      const end = Math.min(maxCount, parseInt(endStr, 10));
      if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end) {
        for (let i = start; i <= end; i += 1) result.add(i);
      }
    } else {
      const num = parseInt(token, 10);
      if (!Number.isNaN(num) && num >= 1 && num <= maxCount) {
        result.add(num);
      }
    }
  }
  return result;
};

const SPLIT_MODES = [
  {
    id: 'auto',
    label: 'Auto / Saved Breaks',
    icon: 'bi-magic',
    hint: 'Manual breaks + sections + Word saved page markers',
  },
  {
    id: 'manual',
    label: 'Manual Page Breaks',
    icon: 'bi-file-break',
    hint: 'Ctrl+Enter & Page Break Before flags only',
  },
  {
    id: 'section',
    label: 'Section Breaks',
    icon: 'bi-layout-split',
    hint: 'Keeps per-section margins, orientation & headers',
  },
  {
    id: 'heading',
    label: 'By Heading',
    icon: 'bi-type-h1',
    hint: 'Splits before Heading 1, 2, or 3 styles',
  },
  {
    id: 'every-n',
    label: 'Every N Blocks',
    icon: 'bi-list-ol',
    hint: 'Groups paragraphs/tables manually',
  },
];

export default function SplitWordTool({ onNavigate }) {
  const [loadedDoc, setLoadedDoc] = useState(null);
  const [status, setStatus] = useState('idle'); // idle | loading | ready | exporting | error
  const [errorMsg, setErrorMsg] = useState('');
  const [notice, setNotice] = useState(null);

  const [mode, setMode] = useState('auto');
  const [headingLevel, setHeadingLevel] = useState(1);
  const [blocksPerChunk, setBlocksPerChunk] = useState(10);
  const [selectedSet, setSelectedSet] = useState(new Set());
  const [rangeInput, setRangeInput] = useState('');
  const [exportProgress, setExportProgress] = useState('');

  const fileInputRef = useRef(null);

  const chunks = useMemo(() => {
    if (!loadedDoc) return [];
    return buildSplitPlan(loadedDoc, mode, { headingLevel, blocksPerChunk });
  }, [loadedDoc, mode, headingLevel, blocksPerChunk]);

  const applySelectionForChunks = (list) => {
    const next = new Set(list.map((c) => c.index));
    setSelectedSet(next);
    setRangeInput('');
  };

  const handleOpenFile = async (pickedFile) => {
    if (!pickedFile) return;

    setStatus('loading');
    setErrorMsg('');
    setNotice(null);
    setLoadedDoc(null);

    try {
      const parsed = await loadDocxForSplit(pickedFile);
      const { stats } = parsed;

      // Pick the most useful initial mode automatically
      let defaultMode = 'auto';
      if (stats.sectionBreaks > 0 && stats.manualTotal === 0 && stats.lastRenderedPageBreaks === 0) {
        defaultMode = 'section';
      } else if (
        stats.manualTotal === 0 &&
        stats.lastRenderedPageBreaks === 0 &&
        stats.sectionBreaks === 0 &&
        stats.headings[1] >= 2
      ) {
        defaultMode = 'heading';
      }

      setMode(defaultMode);
      setHeadingLevel(1);
      setLoadedDoc(parsed);

      const initialPlan = buildSplitPlan(parsed, defaultMode, {
        headingLevel: 1,
        blocksPerChunk: 10,
      });
      applySelectionForChunks(initialPlan);
      setStatus('ready');
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to read this Word document.');
      setStatus('error');
    }
  };

  const handleModeChange = (nextMode) => {
    setMode(nextMode);
    setNotice(null);
    if (loadedDoc) {
      const plan = buildSplitPlan(loadedDoc, nextMode, { headingLevel, blocksPerChunk });
      applySelectionForChunks(plan);
    }
  };

  const handleHeadingLevelChange = (lvl) => {
    setHeadingLevel(lvl);
    if (loadedDoc) {
      const plan = buildSplitPlan(loadedDoc, 'heading', { headingLevel: lvl, blocksPerChunk });
      applySelectionForChunks(plan);
    }
  };

  const handleBlocksChange = (val) => {
    const clamped = Math.max(1, Math.min(200, Number(val) || 1));
    setBlocksPerChunk(clamped);
    if (loadedDoc) {
      const plan = buildSplitPlan(loadedDoc, 'every-n', {
        headingLevel,
        blocksPerChunk: clamped,
      });
      applySelectionForChunks(plan);
    }
  };

  const toggleChunk = (idx) => {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleApplyRange = (e) => {
    e.preventDefault();
    const parsed = parseRangeSelection(rangeInput, chunks.length);
    if (parsed.size === 0) {
      setNotice({
        type: 'error',
        text: `Enter valid part numbers between 1 and ${chunks.length} (example: 1-2, 4).`,
      });
      return;
    }
    setSelectedSet(parsed);
    setNotice({
      type: 'success',
      text: `Selected ${parsed.size} of ${chunks.length} parts.`,
    });
  };

  const selectedChunks = useMemo(
    () => chunks.filter((c) => selectedSet.has(c.index)),
    [chunks, selectedSet]
  );

  const handleDownloadSingle = async (chunk) => {
    if (!loadedDoc) return;
    setStatus('exporting');
    setExportProgress(`Preparing ${chunk.suggestedFilename}...`);
    setNotice(null);
    try {
      const blob = await exportSingleChunkDocx(loadedDoc, chunk);
      triggerDownload(blob, chunk.suggestedFilename);
      setNotice({ type: 'success', text: `Downloaded ${chunk.suggestedFilename}` });
    } catch (err) {
      setNotice({ type: 'error', text: err?.message || 'Failed to generate .docx file.' });
    } finally {
      setStatus('ready');
      setExportProgress('');
    }
  };

  const handleDownloadZip = async () => {
    if (!loadedDoc || selectedChunks.length === 0) return;
    setStatus('exporting');
    setNotice(null);
    try {
      if (selectedChunks.length === 1) {
        await handleDownloadSingle(selectedChunks[0]);
        return;
      }
      const zipBlob = await exportChunksAsZip(loadedDoc, selectedChunks, (done, total) => {
        setExportProgress(`Building part ${done} of ${total}...`);
      });
      const outName = `${loadedDoc.baseName}-split.zip`;
      triggerDownload(zipBlob, outName);
      setNotice({
        type: 'success',
        text: `Downloaded ${outName} with ${selectedChunks.length} separate .docx files.`,
      });
    } catch (err) {
      setNotice({ type: 'error', text: err?.message || 'Failed to build ZIP archive.' });
    } finally {
      setStatus('ready');
      setExportProgress('');
    }
  };

  const handleDownloadCombined = async () => {
    if (!loadedDoc || selectedChunks.length === 0) return;
    setStatus('exporting');
    setExportProgress('Combining selected parts into one .docx...');
    setNotice(null);
    try {
      const blob = await exportCombinedChunksDocx(loadedDoc, selectedChunks);
      const outName = `${loadedDoc.baseName}-extracted.docx`;
      triggerDownload(blob, outName);
      setNotice({
        type: 'success',
        text: `Downloaded ${outName} (${selectedChunks.length} parts merged).`,
      });
    } catch (err) {
      setNotice({ type: 'error', text: err?.message || 'Failed to create extracted .docx file.' });
    } finally {
      setStatus('ready');
      setExportProgress('');
    }
  };

  const resetTool = () => {
    setLoadedDoc(null);
    setStatus('idle');
    setErrorMsg('');
    setNotice(null);
    setSelectedSet(new Set());
    setRangeInput('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const totalHeadings = loadedDoc
    ? loadedDoc.stats.headings[1] + loadedDoc.stats.headings[2] + loadedDoc.stats.headings[3]
    : 0;

  return (
    <div className="mx-auto" style={{ maxWidth: '880px' }}>
      <input
        ref={fileInputRef}
        type="file"
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) handleOpenFile(picked);
        }}
        className="d-none"
      />

      {/* Idle Upload State */}
      {status === 'idle' && (
        <div
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className="card border-0 bg-body shadow-sm rounded-4 p-4 p-md-5 text-center mx-auto"
          style={{
            maxWidth: '720px',
            border: '2px dashed var(--bs-border-color)',
            cursor: 'pointer',
          }}
        >
          <div
            className="rounded-4 d-inline-flex align-items-center justify-content-center mx-auto mb-3"
            style={{
              width: '68px',
              height: '68px',
              backgroundColor: 'rgba(37, 99, 235, 0.12)',
              color: '#2563eb',
            }}
          >
            <i className="bi bi-file-earmark-word-fill fs-1"></i>
          </div>

          <h2 className="h5 fw-bold text-body mb-2">Open a Word Document (.docx) to Split</h2>
          <p className="text-secondary small mb-3 mx-auto" style={{ maxWidth: '520px' }}>
            Split `.docx` files by page breaks, sections, Word&apos;s saved page markers, headings, or paragraph count—keeping original formatting, tables, and images locally inside your browser.
          </p>

          <div>
            <span className="btn btn-primary rounded-pill px-4 py-2 fw-semibold shadow-sm">
              <i className="bi bi-upload me-2"></i>
              Choose .DOCX File
            </span>
          </div>

          <div className="mt-3 text-secondary" style={{ fontSize: '0.75rem' }}>
            <i className="bi bi-shield-check text-success me-1"></i>
            100% client-side XML splitting • Zero uploads • Legacy `.doc` files should be saved as `.docx` first.
          </div>
        </div>
      )}

      {/* Loading State */}
      {status === 'loading' && (
        <div className="card border bg-body shadow-sm rounded-4 p-5 text-center">
          <div className="spinner-border text-primary mx-auto mb-3" role="status"></div>
          <div className="fw-bold text-body">Reading Word XML &amp; Detecting Breaks...</div>
        </div>
      )}

      {/* Error State */}
      {status === 'error' && (
        <div className="card border bg-body shadow-sm rounded-4 p-4 text-center">
          <i className="bi bi-exclamation-octagon-fill text-danger fs-1 mb-2 d-block"></i>
          <h2 className="h5 fw-bold text-body mb-2">Unable to Open Word File</h2>
          <p className="text-secondary small mb-4">{errorMsg}</p>
          <div className="d-flex flex-wrap justify-content-center gap-2">
            <button
              type="button"
              onClick={resetTool}
              className="btn btn-primary rounded-pill px-4 fw-semibold"
            >
              Try Another .DOCX
            </button>
          </div>
        </div>
      )}

      {/* Active Workspace */}
      {(status === 'ready' || status === 'exporting') && loadedDoc && (
        <div className="d-flex flex-column gap-3">
          {/* Document Summary Card */}
          <div className="card border bg-body shadow-sm rounded-4 p-3 p-md-4">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-3 border-bottom">
              <div className="d-flex align-items-center gap-2" style={{ minWidth: 0 }}>
                <i className="bi bi-file-earmark-word-fill text-primary fs-3 flex-shrink-0"></i>
                <div style={{ minWidth: 0 }}>
                  <div className="fw-bold text-body text-truncate">{loadedDoc.fileName}</div>
                  <div className="text-secondary" style={{ fontSize: '0.78rem' }}>
                    {formatBytes(loadedDoc.sizeBytes)} • {loadedDoc.stats.wordCount.toLocaleString()} words •{' '}
                    {loadedDoc.stats.paragraphCount} paragraphs • {loadedDoc.stats.tableCount} tables
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={resetTool}
                className="btn btn-sm btn-outline-danger rounded-pill px-3 fw-semibold"
              >
                Change File
              </button>
            </div>

            {/* Detected Marker Badges */}
            <div className="d-flex flex-wrap gap-2 pt-3" style={{ fontSize: '0.75rem' }}>
              <span className="badge rounded-pill bg-body-tertiary text-body border px-2 py-1">
                Manual breaks: {loadedDoc.stats.manualTotal}
              </span>
              <span className="badge rounded-pill bg-body-tertiary text-body border px-2 py-1">
                Saved Word breaks: {loadedDoc.stats.lastRenderedPageBreaks}
              </span>
              <span className="badge rounded-pill bg-body-tertiary text-body border px-2 py-1">
                Section breaks: {loadedDoc.stats.sectionBreaks}
              </span>
              <span className="badge rounded-pill bg-body-tertiary text-body border px-2 py-1">
                Headings (H1–H3): {totalHeadings}
              </span>
              {loadedDoc.stats.imageElements > 0 && (
                <span className="badge rounded-pill bg-info-subtle text-info-emphasis px-2 py-1">
                  Contains images (preserved)
                </span>
              )}
            </div>

            {/* Split Mode Selector */}
            <div className="mt-3">
              <div className="small fw-semibold text-body mb-2">Split Mode</div>
              <div className="d-flex flex-wrap gap-2">
                {SPLIT_MODES.map((m) => {
                  const active = mode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleModeChange(m.id)}
                      className={`btn btn-sm rounded-pill px-3 py-1 fw-semibold d-inline-flex align-items-center gap-1 ${
                        active ? 'btn-primary text-white shadow-sm' : 'btn-outline-secondary'
                      }`}
                      title={m.hint}
                    >
                      <i className={`bi ${m.icon}`}></i>
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="text-secondary mt-2" style={{ fontSize: '0.78rem' }}>
                {mode === 'auto' &&
                  'Uses manual breaks, sections, and Word’s last-saved page break tags. Note: saved markers reflect the last time the file was saved in a paginating editor and may be approximate.'}
                {mode === 'manual' &&
                  'Splits strictly at explicit page breaks (Ctrl+Enter) and Page Break Before paragraph flags.'}
                {mode === 'section' &&
                  'Splits strictly at Word section breaks. Each exported file preserves its section margins, orientation, headers, and footers.'}
                {mode === 'heading' && (
                  <div className="d-flex flex-wrap align-items-center gap-2 mt-1">
                    <span>Split before:</span>
                    {[1, 2, 3].map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => handleHeadingLevelChange(lvl)}
                        className={`btn btn-sm rounded-pill px-3 py-0 ${
                          headingLevel === lvl ? 'btn-dark text-white' : 'btn-outline-secondary'
                        }`}
                      >
                        Heading {lvl} ({loadedDoc.stats.headings[lvl]})
                      </button>
                    ))}
                  </div>
                )}
                {mode === 'every-n' && (
                  <div className="d-flex flex-wrap align-items-center gap-2 mt-1">
                    <label htmlFor="blocksPerChunkInput" className="mb-0">
                      Paragraphs / tables per file:
                    </label>
                    <input
                      id="blocksPerChunkInput"
                      type="number"
                      min="1"
                      max="200"
                      value={blocksPerChunk}
                      onChange={(e) => handleBlocksChange(e.target.value)}
                      className="form-control form-control-sm"
                      style={{ width: '80px' }}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Honest Fallback Card when only 1 chunk is found */}
          {chunks.length <= 1 && (
            <div className="card border border-warning-subtle bg-warning-subtle rounded-4 p-3 p-md-4">
              <div className="fw-bold text-body mb-1">
                <i className="bi bi-info-circle-fill text-warning me-2"></i>
                No {mode === 'section' ? 'section breaks' : mode === 'heading' ? 'matching headings' : 'page-break tags'} detected in this document
              </div>
              <p className="small text-secondary mb-3">
                Word `.docx` files store flowing text rather than fixed pages, so plain documents created without manual breaks appear as a single block in XML. Pick an alternative below:
              </p>
              <div className="d-flex flex-wrap gap-2">
                {totalHeadings >= 2 && mode !== 'heading' && (
                  <button
                    type="button"
                    onClick={() => handleModeChange('heading')}
                    className="btn btn-sm btn-dark rounded-pill px-3 fw-semibold"
                  >
                    Try Split by Heading
                  </button>
                )}
                {mode !== 'every-n' && (
                  <button
                    type="button"
                    onClick={() => handleModeChange('every-n')}
                    className="btn btn-sm btn-outline-dark rounded-pill px-3 fw-semibold"
                  >
                    Split Every N Blocks
                  </button>
                )}
                {onNavigate && (
                  <>
                    <button
                      type="button"
                      onClick={() => onNavigate(TABS.WORD_TO_PDF)}
                      className="btn btn-sm btn-danger rounded-pill px-3 fw-semibold"
                    >
                      Convert Word to PDF First
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate(TABS.SPLIT_PDF)}
                      className="btn btn-sm btn-outline-danger rounded-pill px-3 fw-semibold"
                    >
                      Open Split PDF
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Inline Notification */}
          {notice && (
            <div
              role="status"
              className={`alert py-2 px-3 small rounded-3 mb-0 ${
                notice.type === 'error' ? 'alert-danger' : 'alert-success'
              }`}
            >
              {notice.text}
            </div>
          )}

          {/* Selection & Export Bar */}
          {chunks.length > 0 && (
            <div className="card border bg-body shadow-sm rounded-4 p-3">
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                <div className="d-flex flex-wrap align-items-center gap-2">
                  <span className="fw-bold text-body small">
                    {chunks.length} {chunks.length === 1 ? 'Part' : 'Parts'} Ready ({selectedChunks.length} selected)
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedSet(new Set(chunks.map((c) => c.index)))}
                    className="btn btn-sm btn-link p-0 text-decoration-none"
                    style={{ fontSize: '0.78rem' }}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSet(new Set())}
                    className="btn btn-sm btn-link p-0 text-decoration-none text-secondary"
                    style={{ fontSize: '0.78rem' }}
                  >
                    None
                  </button>
                </div>

                {chunks.length > 1 && (
                  <form onSubmit={handleApplyRange} className="d-flex align-items-center gap-1">
                    <input
                      type="text"
                      value={rangeInput}
                      onChange={(e) => setRangeInput(e.target.value)}
                      placeholder="e.g. 1-2, 4"
                      className="form-control form-control-sm"
                      style={{ width: '110px' }}
                      aria-label="Select part range"
                    />
                    <button type="submit" className="btn btn-sm btn-outline-secondary rounded-pill px-2">
                      Select
                    </button>
                  </form>
                )}
              </div>

              <div className="d-flex flex-wrap align-items-center gap-2 pb-3 border-bottom">
                <button
                  type="button"
                  disabled={status === 'exporting' || selectedChunks.length === 0}
                  onClick={handleDownloadZip}
                  className="btn btn-sm btn-primary rounded-pill px-3 fw-semibold d-flex align-items-center gap-1"
                >
                  <i className={`bi ${status === 'exporting' ? 'bi-hourglass-split' : 'bi-file-zip-fill'}`}></i>
                  <span>
                    {selectedChunks.length === 1
                      ? 'Download Part (.docx)'
                      : `Download ZIP (${selectedChunks.length} .docx)`}
                  </span>
                </button>

                {selectedChunks.length >= 2 && (
                  <button
                    type="button"
                    disabled={status === 'exporting'}
                    onClick={handleDownloadCombined}
                    className="btn btn-sm btn-outline-primary rounded-pill px-3 fw-semibold d-flex align-items-center gap-1"
                  >
                    <i className="bi bi-file-earmark-word"></i>
                    <span>Extract Selected as 1 .docx</span>
                  </button>
                )}

                {exportProgress && (
                  <span className="small text-secondary ms-auto">{exportProgress}</span>
                )}
              </div>

              {loadedDoc.stats.imageElements > 0 && chunks.length > 1 && (
                <div className="text-secondary mt-2" style={{ fontSize: '0.73rem' }}>
                  Tip: Shared embedded media files stay inside each split `.docx` so images and headers never break, so individual file sizes may stay close to the original.
                </div>
              )}

              {/* Chunks List */}
              <div className="d-flex flex-column gap-2 mt-3">
                {chunks.map((chunk) => {
                  const checked = selectedSet.has(chunk.index);
                  return (
                    <div
                      key={chunk.index}
                      className={`d-flex flex-wrap flex-sm-nowrap align-items-start justify-content-between gap-2 p-3 rounded-3 border ${
                        checked ? 'bg-body-tertiary' : 'bg-body'
                      }`}
                    >
                      <div className="d-flex align-items-start gap-2" style={{ minWidth: 0, flex: '1 1 220px' }}>
                        <input
                          type="checkbox"
                          className="form-check-input mt-1 flex-shrink-0"
                          checked={checked}
                          onChange={() => toggleChunk(chunk.index)}
                          aria-label={`Select part ${chunk.index}`}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div className="d-flex flex-wrap align-items-center gap-2">
                            <span className="badge rounded-pill bg-primary-subtle text-primary">
                              Part {chunk.index}
                            </span>
                            <span className="fw-semibold text-body small text-truncate">
                              {chunk.title}
                            </span>
                          </div>
                          {chunk.preview && (
                            <p
                              className="text-secondary mb-1 mt-1"
                              style={{ fontSize: '0.76rem', lineHeight: 1.35 }}
                            >
                              {chunk.preview}
                            </p>
                          )}
                          <div className="text-secondary" style={{ fontSize: '0.72rem' }}>
                            {chunk.wordCount} words • {chunk.paragraphCount} paragraphs
                            {chunk.tableCount > 0 ? ` • ${chunk.tableCount} tables` : ''}
                            {chunk.hasImages ? ' • Images' : ''}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={status === 'exporting'}
                        onClick={() => handleDownloadSingle(chunk)}
                        className="btn btn-sm btn-outline-secondary rounded-pill px-3 flex-shrink-0"
                      >
                        <i className="bi bi-download me-1"></i>
                        .docx
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}