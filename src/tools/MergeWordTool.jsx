import React, { useState, useRef, useMemo } from 'react';
import { TABS } from '../constants/toolConfig';
import { inspectDocxFile, mergeDocxFiles } from '../utils/docxMerger';

const makeId = () => `mw-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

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

const SEPARATOR_OPTIONS = [
  {
    id: 'section',
    label: 'New Section',
    icon: 'bi-layout-split',
    hint: 'Starts each file on a fresh page and keeps its orientation, margins & page size',
  },
  {
    id: 'page-break',
    label: 'Page Break',
    icon: 'bi-file-break',
    hint: 'Starts each file on a new page using the first document’s layout uniformly',
  },
  {
    id: 'continuous',
    label: 'Continuous',
    icon: 'bi-text-paragraph',
    hint: 'Joins content directly with no forced page break between documents',
  },
];

export default function MergeWordTool({ onNavigate }) {
  const [items, setItems] = useState([]); // { id, file, meta }
  const [status, setStatus] = useState('idle'); // idle | reading | merging
  const [notice, setNotice] = useState(null);
  const [progressText, setProgressText] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const [draggedIdx, setDraggedIdx] = useState(null);
  const [lastMergedName, setLastMergedName] = useState('');

  const [separator, setSeparator] = useState('section');
  const [preserveHeadersFooters, setPreserveHeadersFooters] = useState(true);
  const [outputName, setOutputName] = useState('');

  const fileInputRef = useRef(null);

  const addFiles = async (fileList) => {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;

    setStatus('reading');
    setNotice(null);
    setLastMergedName('');

    const added = [];
    const errors = [];

    for (let i = 0; i < incoming.length; i += 1) {
      const f = incoming[i];
      setProgressText(`Checking ${i + 1} of ${incoming.length}: ${f.name}`);
      try {
        const meta = await inspectDocxFile(f);
        added.push({ id: makeId(), file: f, meta });
      } catch (err) {
        errors.push(err?.message || `Could not read "${f.name}".`);
      }
    }

    if (added.length > 0) {
      setItems((prev) => {
        const next = [...prev, ...added];
        if (!outputName && next.length > 0) {
          const base = next[0].file.name.replace(/\.docx$/i, '') || 'document';
          setOutputName(`${base}-merged`);
        }
        return next;
      });
    }

    if (errors.length > 0) {
      setNotice({
        type: 'error',
        text: `Skipped ${errors.length} file${errors.length > 1 ? 's' : ''}: ${errors.join(' ')}`,
      });
    } else if (added.length > 0) {
      setNotice({
        type: 'success',
        text: `Added ${added.length} .docx file${added.length > 1 ? 's' : ''} to the merge queue.`,
      });
    }

    setStatus('idle');
    setProgressText('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const moveItem = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= items.length || fromIdx === toIdx) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const removeItem = (id) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setLastMergedName('');
  };

  const clearAll = () => {
    setItems([]);
    setOutputName('');
    setNotice(null);
    setLastMergedName('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const sortItems = (direction) => {
    setItems((prev) => {
      const next = [...prev];
      if (direction === 'az') {
        next.sort((a, b) => a.meta.name.localeCompare(b.meta.name));
      } else if (direction === 'za') {
        next.sort((a, b) => b.meta.name.localeCompare(a.meta.name));
      } else if (direction === 'reverse') {
        next.reverse();
      }
      return next;
    });
  };

  const handleDropZoneDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer?.files?.length) {
      addFiles(e.dataTransfer.files);
    }
  };

  const handleRowDrop = (e, targetIdx) => {
    e.preventDefault();
    if (draggedIdx !== null && draggedIdx !== targetIdx) {
      moveItem(draggedIdx, targetIdx);
    }
    setDraggedIdx(null);
  };

  const handleMerge = async () => {
    if (items.length < 2 || status === 'merging') return;

    setStatus('merging');
    setNotice(null);
    setLastMergedName('');

    try {
      const blob = await mergeDocxFiles(
        items.map((it) => it.file),
        { separator, preserveHeadersFooters },
        (done, total, name) => {
          setProgressText(`Merging ${done} of ${total}: ${name}`);
        }
      );

      const cleanBase = (outputName.trim() || 'merged-document').replace(/\.docx$/i, '');
      const finalName = `${cleanBase}.docx`;
      triggerDownload(blob, finalName);

      setLastMergedName(finalName);
      setNotice({
        type: 'success',
        text: `Merged ${items.length} documents into ${finalName} (${formatBytes(blob.size)}).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err?.message || 'Failed to merge Word documents.',
      });
    } finally {
      setStatus('idle');
      setProgressText('');
    }
  };

  const totals = useMemo(
    () =>
      items.reduce(
        (acc, it) => ({
          sizeBytes: acc.sizeBytes + it.meta.sizeBytes,
          words: acc.words + it.meta.words,
          images: acc.images + it.meta.images,
          sections: acc.sections + it.meta.sections,
        }),
        { sizeBytes: 0, words: 0, images: 0, sections: 0 }
      ),
    [items]
  );

  return (
    <div className="mx-auto" style={{ maxWidth: '880px' }}>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={(e) => addFiles(e.target.files)}
        className="d-none"
      />

      {/* Empty State Upload Zone */}
      {items.length === 0 && (
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDropZoneDrop}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`card bg-body shadow-sm rounded-4 p-4 p-md-5 text-center mx-auto ${
            isDragOver ? 'border-primary bg-body-tertiary' : 'border-0'
          }`}
          style={{
            maxWidth: '720px',
            border: `2px dashed ${isDragOver ? '#2563eb' : 'var(--bs-border-color)'}`,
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
            <i className="bi bi-file-earmark-plus-fill fs-1"></i>
          </div>

          <h2 className="h5 fw-bold text-body mb-2">
            Drop Multiple Word (.docx) Files to Merge
          </h2>
          <p className="text-secondary small mb-3 mx-auto" style={{ maxWidth: '520px' }}>
            Combine chapters, contracts, or resumes into one `.docx` file locally in your browser—keeping images, tables, numbered lists, and per-section layouts intact.
          </p>

          <div>
            <span className="btn btn-primary rounded-pill px-4 py-2 fw-semibold shadow-sm">
              <i className="bi bi-upload me-2"></i>
              Choose .DOCX Files
            </span>
          </div>

          <div className="mt-3 text-secondary" style={{ fontSize: '0.75rem' }}>
            <i className="bi bi-shield-check text-success me-1"></i>
            Local browser XML merge • Zero uploads • Legacy `.doc` files should be saved as `.docx` first.
          </div>
        </div>
      )}

      {/* Active Queue Workspace */}
      {items.length > 0 && (
        <div className="d-flex flex-column gap-3">
          {/* Top Stats & Actions Card */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDropZoneDrop}
            className={`card border bg-body shadow-sm rounded-4 p-3 p-md-4 ${
              isDragOver ? 'border-primary' : ''
            }`}
          >
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-3 border-bottom">
              <div>
                <div className="fw-bold text-body">
                  {items.length} {items.length === 1 ? 'Document' : 'Documents'} Queued
                </div>
                <div className="text-secondary" style={{ fontSize: '0.78rem' }}>
                  {formatBytes(totals.sizeBytes)} • {totals.words.toLocaleString()} words •{' '}
                  {totals.sections} sections
                  {totals.images > 0 ? ` • ${totals.images} image objects` : ''}
                </div>
              </div>

              <div className="d-flex flex-wrap align-items-center gap-2">
                <button
                  type="button"
                  disabled={status !== 'idle'}
                  onClick={() => fileInputRef.current?.click()}
                  className="btn btn-sm btn-outline-primary rounded-pill px-3 fw-semibold"
                >
                  <i className="bi bi-plus-lg me-1"></i>
                  Add More
                </button>
                <button
                  type="button"
                  disabled={status !== 'idle'}
                  onClick={clearAll}
                  className="btn btn-sm btn-outline-danger rounded-pill px-3 fw-semibold"
                >
                  Clear All
                </button>
              </div>
            </div>

            {/* Separator Mode Selector */}
            <div className="pt-3">
              <div className="small fw-semibold text-body mb-2">Between Documents</div>
              <div className="d-flex flex-wrap gap-2">
                {SEPARATOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSeparator(opt.id)}
                    className={`btn btn-sm rounded-pill px-3 py-1 fw-semibold d-inline-flex align-items-center gap-1 ${
                      separator === opt.id ? 'btn-primary text-white shadow-sm' : 'btn-outline-secondary'
                    }`}
                    title={opt.hint}
                  >
                    <i className={`bi ${opt.icon}`}></i>
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
              <div className="text-secondary mt-2" style={{ fontSize: '0.77rem' }}>
                {SEPARATOR_OPTIONS.find((o) => o.id === separator)?.hint}. Shared built-in styles
                (like <em>Normal</em> or <em>Heading 1</em>) follow the first document in the list.
              </div>

              {separator === 'section' && (
                <div className="form-check mt-2">
                  <input
                    id="preserveHeadersCheck"
                    type="checkbox"
                    className="form-check-input"
                    checked={preserveHeadersFooters}
                    onChange={(e) => setPreserveHeadersFooters(e.target.checked)}
                  />
                  <label htmlFor="preserveHeadersCheck" className="form-check-label small text-body">
                    Keep each document&apos;s own headers &amp; footers (uncheck to use Document 1&apos;s)
                  </label>
                </div>
              )}
            </div>

            {/* Output Filename + Merge CTA */}
            <div className="d-flex flex-wrap align-items-end gap-2 pt-3 mt-3 border-top">
              <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                <label htmlFor="mergedDocName" className="form-label small fw-semibold mb-1">
                  Output filename
                </label>
                <div className="input-group input-group-sm">
                  <input
                    id="mergedDocName"
                    type="text"
                    value={outputName}
                    onChange={(e) => setOutputName(e.target.value)}
                    placeholder="merged-document"
                    className="form-control"
                  />
                  <span className="input-group-text text-secondary">.docx</span>
                </div>
              </div>

              <button
                type="button"
                disabled={items.length < 2 || status !== 'idle'}
                onClick={handleMerge}
                className="btn btn-primary rounded-pill px-4 py-2 fw-semibold d-inline-flex align-items-center gap-2 shadow-sm"
              >
                <i
                  className={`bi ${
                    status === 'merging' ? 'bi-hourglass-split' : 'bi-file-earmark-arrow-down-fill'
                  }`}
                ></i>
                <span>
                  {status === 'merging'
                    ? 'Merging...'
                    : `Merge ${items.length} Files (.docx)`}
                </span>
              </button>
            </div>

            {(progressText || status === 'reading') && (
              <div className="small text-secondary mt-2">
                <span className="spinner-border spinner-border-sm me-2" role="status"></span>
                {progressText || 'Reading documents...'}
              </div>
            )}
          </div>

          {/* Notice + Next Step Chaining */}
          {notice && (
            <div
              role="status"
              className={`alert py-2 px-3 small rounded-3 mb-0 d-flex flex-wrap align-items-center justify-content-between gap-2 ${
                notice.type === 'error' ? 'alert-danger' : 'alert-success'
              }`}
            >
              <span>{notice.text}</span>
              {lastMergedName && onNavigate && (
                <div className="d-flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate(TABS.WORD_TO_PDF)}
                    className="btn btn-sm btn-danger rounded-pill px-3 py-0 fw-semibold"
                  >
                    Convert to PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate(TABS.SPLIT_WORD)}
                    className="btn btn-sm btn-outline-success rounded-pill px-3 py-0 fw-semibold"
                  >
                    Split Word
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Reorderable File Queue */}
          <div className="card border bg-body shadow-sm rounded-4 p-3">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
              <span className="small fw-bold text-body">
                Merge Order (drag or use arrows to reorder)
              </span>
              {items.length >= 2 && (
                <div className="d-flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => sortItems('az')}
                    className="btn btn-sm btn-outline-secondary rounded-pill px-2 py-0"
                    style={{ fontSize: '0.74rem' }}
                  >
                    A → Z
                  </button>
                  <button
                    type="button"
                    onClick={() => sortItems('za')}
                    className="btn btn-sm btn-outline-secondary rounded-pill px-2 py-0"
                    style={{ fontSize: '0.74rem' }}
                  >
                    Z → A
                  </button>
                  <button
                    type="button"
                    onClick={() => sortItems('reverse')}
                    className="btn btn-sm btn-outline-secondary rounded-pill px-2 py-0"
                    style={{ fontSize: '0.74rem' }}
                  >
                    Reverse
                  </button>
                </div>
              )}
            </div>

            {items.length < 2 && (
              <div className="small text-warning-emphasis bg-warning-subtle rounded-3 px-3 py-2 mb-2">
                Add at least one more `.docx` file to enable merging.
              </div>
            )}

            <div className="d-flex flex-column gap-2">
              {items.map((item, idx) => (
                <div
                  key={item.id}
                  draggable
                  onDragStart={() => setDraggedIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleRowDrop(e, idx)}
                  onDragEnd={() => setDraggedIdx(null)}
                  className={`d-flex flex-wrap flex-sm-nowrap align-items-center justify-content-between gap-2 p-3 rounded-3 border bg-body-tertiary ${
                    draggedIdx === idx ? 'opacity-50 border-primary' : ''
                  }`}
                  style={{ cursor: 'grab' }}
                >
                  <div className="d-flex align-items-center gap-2" style={{ minWidth: 0, flex: '1 1 200px' }}>
                    <i className="bi bi-grip-vertical text-secondary fs-5 flex-shrink-0"></i>
                    <span
                      className={`badge rounded-pill flex-shrink-0 ${
                        idx === 0 ? 'bg-primary text-white' : 'bg-secondary-subtle text-body'
                      }`}
                    >
                      {idx === 0 ? '1 • Base' : idx + 1}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div className="fw-semibold text-body small text-truncate">
                        {item.meta.name}
                      </div>
                      <div className="text-secondary" style={{ fontSize: '0.73rem' }}>
                        {formatBytes(item.meta.sizeBytes)} • {item.meta.words.toLocaleString()} words •{' '}
                        {item.meta.paragraphs} paragraphs
                        {item.meta.tables > 0 ? ` • ${item.meta.tables} tables` : ''}
                        {item.meta.images > 0 ? ` • ${item.meta.images} images` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="d-flex align-items-center gap-1 flex-shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, idx - 1)}
                      className="btn btn-sm btn-outline-secondary px-2 py-0"
                      title="Move up"
                      aria-label={`Move ${item.meta.name} up`}
                    >
                      <i className="bi bi-arrow-up"></i>
                    </button>
                    <button
                      type="button"
                      disabled={idx === items.length - 1}
                      onClick={() => moveItem(idx, idx + 1)}
                      className="btn btn-sm btn-outline-secondary px-2 py-0"
                      title="Move down"
                      aria-label={`Move ${item.meta.name} down`}
                    >
                      <i className="bi bi-arrow-down"></i>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      className="btn btn-sm btn-outline-danger px-2 py-0"
                      title="Remove file"
                      aria-label={`Remove ${item.meta.name}`}
                    >
                      <i className="bi bi-trash"></i>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="text-secondary mt-3" style={{ fontSize: '0.73rem' }}>
              Note: Complex Word features like comments, footnotes, endnotes, SmartArt, macros, and tracked changes are omitted when combining files.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}