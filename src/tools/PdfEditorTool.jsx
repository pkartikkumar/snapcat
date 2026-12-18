import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { getPdfEngine, warmupPdfEngine } from '../lib/pdfEngine';
import { extractPdfTextLines, sampleColorsFromPageImage } from '../utils/pdfTextExtractor';
import { exportEditedPdf } from '../utils/pdfExportPipeline';

const makeId = (prefix = 'ed') =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

const FONT_CSS_MAP = {
  sans: 'Arial, Helvetica, system-ui, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: '"Courier New", Courier, monospace',
};

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const formatBytes = (bytes) => {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

function PdfPageCanvas({
  pageMeta,
  pageIndex,
  doc,
  zoomWidth,
  mode,
  showLineBoxes,
  textLines,
  pageEdits,
  pageAddedTexts,
  pageRedactionBoxes,
  selectedId,
  onSelectTextLine,
  onPlaceNewText,
  onSelectItem,
  onUpdateItemText,
}) {
  const wrapperRef = useRef(null);
  const imgRef = useRef(null);
  const [isVisible, setIsVisible] = useState(pageIndex === 0);
  const [rendered, setRendered] = useState(null);
  const renderedRef = useRef(null);
  const [rendering, setRendering] = useState(false);

  const aspectRatio = pageMeta.size.height / pageMeta.size.width;
  const displayHeight = Math.round(zoomWidth * aspectRatio);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return undefined;
    }

    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setIsVisible(true);
      },
      { rootMargin: '450px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!isVisible || !doc) return undefined;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetPx = Math.max(320, Math.round(zoomWidth * dpr));
    let cancelled = false;
    let pending = null;

    setRendering(true);

    (async () => {
      try {
        pending = doc.page(pageMeta.ref).render.image({
          viewport: { kind: 'width', width: targetPx },
          format: 'webp',
          quality: 0.82,
        });
        const img = await pending;
        if (cancelled) return;

        const { url, revoke } = await img.objectUrl();
        if (cancelled) {
          revoke();
          return;
        }

        if (renderedRef.current?.revoke) {
          renderedRef.current.revoke();
        }
        const nextRendered = {
          url,
          revoke,
          width: img.width,
          height: img.height,
          transform: img.transform,
        };
        renderedRef.current = nextRendered;
        setRendered(nextRendered);
      } catch {
        // Cancelled or closed document
      } finally {
        if (!cancelled) setRendering(false);
      }
    })();

    return () => {
      cancelled = true;
      if (pending && typeof pending.abort === 'function') {
        pending.abort();
      }
    };
  }, [isVisible, doc, pageMeta.ref, zoomWidth]);

  useEffect(() => {
    return () => {
      if (renderedRef.current?.revoke) {
        renderedRef.current.revoke();
        renderedRef.current = null;
      }
    };
  }, []);

  const rectToPct = useCallback(
    (rect) => {
      if (rendered?.transform?.pageToPixels && rendered.width && rendered.height) {
        const px = rendered.transform.pageToPixels(rect);
        return {
          left: `${(px.x / rendered.width) * 100}%`,
          top: `${(px.y / rendered.height) * 100}%`,
          width: `${(px.width / rendered.width) * 100}%`,
          height: `${(px.height / rendered.height) * 100}%`,
        };
      }
      return {
        left: `${(rect.x / pageMeta.size.width) * 100}%`,
        top: `${(rect.y / pageMeta.size.height) * 100}%`,
        width: `${(rect.width / pageMeta.size.width) * 100}%`,
        height: `${(rect.height / pageMeta.size.height) * 100}%`,
      };
    },
    [rendered, pageMeta.size.width, pageMeta.size.height]
  );

  const scalePtToPx = zoomWidth / pageMeta.size.width;

  const handleStageClick = (e) => {
    if (mode !== 'add-text') return;
    if (e.target.closest?.('[data-editor-overlay="true"]')) return;

    e.stopPropagation();
    const bounds = wrapperRef.current.getBoundingClientRect();
    const clickX = Math.max(0, Math.min(bounds.width, e.clientX - bounds.left));
    const clickY = Math.max(0, Math.min(bounds.height, e.clientY - bounds.top));

    const ptX = (clickX / bounds.width) * pageMeta.size.width;
    const ptY = (clickY / bounds.height) * pageMeta.size.height;

    onPlaceNewText(pageIndex, ptX, ptY);
  };

  const editedLineIds = useMemo(
    () => new Set(pageEdits.map((e) => e.lineId)),
    [pageEdits]
  );

  return (
    <div className="d-flex flex-column align-items-center mb-4">
      <div
        className="w-100 d-flex justify-content-between align-items-center px-1 mb-1"
        style={{ maxWidth: `${zoomWidth}px` }}
      >
        <span className="text-secondary" style={{ fontSize: '0.72rem' }}>
          Page {pageIndex + 1}
        </span>
        {rendering && (
          <span className="text-secondary" style={{ fontSize: '0.7rem' }}>
            Rendering...
          </span>
        )}
      </div>

      <div
        ref={wrapperRef}
        onClick={handleStageClick}
        className="position-relative bg-white shadow rounded-2 overflow-hidden user-select-none"
        style={{
          width: `${zoomWidth}px`,
          maxWidth: '100%',
          height: `${displayHeight}px`,
          cursor: mode === 'add-text' ? 'crosshair' : 'default',
        }}
      >
        {rendered ? (
          <img
            ref={imgRef}
            src={rendered.url}
            alt={`PDF page ${pageIndex + 1}`}
            draggable={false}
            className="w-100 h-100 d-block"
            style={{ objectFit: 'contain' }}
          />
        ) : (
          <div className="w-100 h-100 d-flex align-items-center justify-content-center text-secondary small">
            <div className="spinner-border spinner-border-sm me-2" role="status"></div>
            Loading page {pageIndex + 1}...
          </div>
        )}

        {/* Live Redaction Preview Boxes */}
        {rendered &&
          pageRedactionBoxes.map((box) => (
            <div
              key={box.key}
              className="position-absolute"
              style={{
                ...rectToPct(box.rect),
                backgroundColor: box.color || '#000000',
                opacity: 0.72,
                outline: '1.5px solid #ef4444',
                borderRadius: '1px',
                pointerEvents: 'none',
                zIndex: 8,
              }}
              title="Marked for permanent redaction on Download"
            />
          ))}

        {/* Clickable Detected Existing Text Lines (Edit Text Mode) */}
        {mode === 'edit-text' &&
          rendered &&
          textLines.map((line) => {
            if (editedLineIds.has(line.id)) return null;
            const style = rectToPct(line.rect);
            return (
              <button
                key={line.id}
                type="button"
                data-editor-overlay="true"
                title={`Click to edit: "${line.text}"`}
                onClick={(e) => {
                  e.stopPropagation();
                  const pxRect = rendered.transform?.pageToPixels
                    ? rendered.transform.pageToPixels(line.rect)
                    : {
                        x: (line.rect.x / pageMeta.size.width) * rendered.width,
                        y: (line.rect.y / pageMeta.size.height) * rendered.height,
                        width: (line.rect.width / pageMeta.size.width) * rendered.width,
                        height: (line.rect.height / pageMeta.size.height) * rendered.height,
                      };
                  const sampled = sampleColorsFromPageImage(imgRef.current, pxRect);
                  onSelectTextLine(pageIndex, line, sampled);
                }}
                className={`position-absolute border-0 p-0 bg-transparent snapcat-pdf-line-hit ${
                  showLineBoxes ? 'snapcat-pdf-line-visible' : ''
                }`}
                style={{ ...style, zIndex: 9 }}
                aria-label={`Edit text: ${line.text}`}
              />
            );
          })}

        {/* Active Inline Text Replacement Overlays */}
        {pageEdits.map((edit) => {
          const isSelected = selectedId === edit.id;
          const pos = rectToPct(edit.rect);
          return (
            <div
              key={edit.id}
              data-editor-overlay="true"
              onClick={(e) => {
                e.stopPropagation();
                onSelectItem('edit', edit.id);
              }}
              className="position-absolute"
              style={{
                left: pos.left,
                top: pos.top,
                minWidth: pos.width,
                minHeight: pos.height,
                backgroundColor: edit.bgColor || '#ffffff',
                outline: isSelected
                  ? '2px solid var(--primary-orange)'
                  : '1px dashed rgba(249, 115, 22, 0.7)',
                borderRadius: '2px',
                zIndex: isSelected ? 20 : 12,
                cursor: 'text',
              }}
            >
              {isSelected ? (
                <input
                  type="text"
                  autoFocus
                  value={edit.newText}
                  onChange={(e) => onUpdateItemText('edit', edit.id, e.target.value)}
                  className="border-0 bg-transparent p-0 m-0"
                  style={{
                    color: edit.textColor,
                    fontSize: `${Math.max(8, edit.fontSize * scalePtToPx)}px`,
                    fontFamily: FONT_CSS_MAP[edit.fontFamily] || FONT_CSS_MAP.sans,
                    fontWeight: edit.isBold ? 700 : 400,
                    fontStyle: edit.isItalic ? 'italic' : 'normal',
                    lineHeight: 1.15,
                    outline: 'none',
                    width: `${Math.max(
                      edit.rect.width * scalePtToPx,
                      (edit.newText.length + 1) * edit.fontSize * scalePtToPx * 0.6
                    )}px`,
                  }}
                />
              ) : (
                <span
                  className="d-block text-nowrap"
                  style={{
                    color: edit.textColor,
                    fontSize: `${Math.max(8, edit.fontSize * scalePtToPx)}px`,
                    fontFamily: FONT_CSS_MAP[edit.fontFamily] || FONT_CSS_MAP.sans,
                    fontWeight: edit.isBold ? 700 : 400,
                    fontStyle: edit.isItalic ? 'italic' : 'normal',
                    lineHeight: 1.15,
                  }}
                >
                  {edit.newText}
                </span>
              )}
            </div>
          );
        })}

        {/* Newly Added Text Boxes */}
        {pageAddedTexts.map((added) => {
          const isSelected = selectedId === added.id;
          const pos = rectToPct(added.rect);
          return (
            <div
              key={added.id}
              data-editor-overlay="true"
              onClick={(e) => {
                e.stopPropagation();
                onSelectItem('added', added.id);
              }}
              className="position-absolute"
              style={{
                left: pos.left,
                top: pos.top,
                minHeight: `${Math.max(14, added.fontSize * scalePtToPx * 1.2)}px`,
                backgroundColor:
                  added.bgColor && added.bgColor !== 'transparent' ? added.bgColor : 'transparent',
                outline: isSelected
                  ? '2px solid #2563eb'
                  : '1px dashed rgba(37, 99, 235, 0.55)',
                borderRadius: '2px',
                padding: '0 2px',
                zIndex: isSelected ? 22 : 14,
                cursor: 'text',
              }}
            >
              {isSelected ? (
                <input
                  type="text"
                  autoFocus
                  value={added.newText}
                  onChange={(e) => onUpdateItemText('added', added.id, e.target.value)}
                  placeholder="Type text..."
                  className="border-0 bg-transparent p-0 m-0"
                  style={{
                    color: added.textColor,
                    fontSize: `${Math.max(8, added.fontSize * scalePtToPx)}px`,
                    fontFamily: FONT_CSS_MAP[added.fontFamily] || FONT_CSS_MAP.sans,
                    fontWeight: added.isBold ? 700 : 400,
                    fontStyle: added.isItalic ? 'italic' : 'normal',
                    lineHeight: 1.15,
                    outline: 'none',
                    width: `${Math.max(
                      80,
                      (added.newText.length + 2) * added.fontSize * scalePtToPx * 0.6
                    )}px`,
                  }}
                />
              ) : (
                <span
                  className="d-block text-nowrap"
                  style={{
                    color: added.textColor,
                    fontSize: `${Math.max(8, added.fontSize * scalePtToPx)}px`,
                    fontFamily: FONT_CSS_MAP[added.fontFamily] || FONT_CSS_MAP.sans,
                    fontWeight: added.isBold ? 700 : 400,
                    fontStyle: added.isItalic ? 'italic' : 'normal',
                    lineHeight: 1.15,
                  }}
                >
                  {added.newText || 'Text'}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function PdfEditorTool() {
  const [file, setFile] = useState(null);
  const [status, setStatus] = useState('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState(null);

  const [doc, setDoc] = useState(null);
  const [pages, setPages] = useState([]);
  const [pagesLines, setPagesLines] = useState([]);
  const [textStatus, setTextStatus] = useState({ state: 'idle', count: 0, error: '' });
  const [canDownload, setCanDownload] = useState(true);

  const [mode, setMode] = useState('edit-text');
  const [showLineBoxes, setShowLineBoxes] = useState(true);
  const [zoomScale, setZoomScale] = useState(1);
  const [containerWidth, setContainerWidth] = useState(760);

  const [history, setHistory] = useState([
    { textEdits: [], addedTexts: [], searchRedactions: [] },
  ]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const currentState = history[historyIdx];

  const [selected, setSelected] = useState(null);
  const [showRedactBar, setShowRedactBar] = useState(false);
  const [redactInput, setRedactInput] = useState('');
  const [redactColor, setRedactColor] = useState('#000000');
  const [isSearchingRedact, setIsSearchingRedact] = useState(false);

  const fileInputRef = useRef(null);
  const stageRef = useRef(null);
  const originalBytesRef = useRef(null);
  const docRef = useRef(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((msg, type = 'info') => {
    setToast({ msg, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    warmupPdfEngine();
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (docRef.current) {
        docRef.current.close().catch(() => {});
        docRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;

    const updateWidth = () => {
      const w = Math.max(280, Math.min(920, el.clientWidth - 16));
      setContainerWidth(w);
    };
    updateWidth();

    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [status]);

  const pushState = useCallback(
    (updater) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        const current = sliced[sliced.length - 1];
        return [...sliced, updater(current)];
      });
      setHistoryIdx((prev) => prev + 1);
    },
    [historyIdx]
  );

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    setHistoryIdx((i) => i - 1);
    setSelected(null);
  }, [canUndo]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    setHistoryIdx((i) => i + 1);
    setSelected(null);
  }, [canRedo]);

  useEffect(() => {
    if (status !== 'ready') return undefined;

    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !inInput) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !inInput) {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'Escape') {
        setSelected(null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [status, handleUndo, handleRedo]);

  const runTextExtraction = useCallback(async (bytes, pageCount) => {
    try {
      const extracted = await extractPdfTextLines(bytes);
      const total = extracted.reduce((sum, list) => sum + list.length, 0);
      setPagesLines(extracted);
      setTextStatus({
        state: total > 0 ? 'ok' : 'empty',
        count: total,
        error: '',
      });
      if (total === 0 && pageCount > 0) {
        showToast('No selectable text found (looks scanned). Use Add Text instead.', 'info');
      }
    } catch (textErr) {
      console.error('[Edit PDF] Text extraction failed:', textErr);
      setPagesLines(Array.from({ length: pageCount }, () => []));
      setTextStatus({
        state: 'error',
        count: 0,
        error: textErr?.message || String(textErr),
      });
    }
  }, [showToast]);

  const closeCurrentDoc = async () => {
    if (docRef.current) {
      try {
        await docRef.current.close();
      } catch {
        // Ignore close errors
      }
      docRef.current = null;
    }
    setDoc(null);
    setPages([]);
    setPagesLines([]);
    setTextStatus({ state: 'idle', count: 0, error: '' });
    setSelected(null);
    setHistory([{ textEdits: [], addedTexts: [], searchRedactions: [] }]);
    setHistoryIdx(0);
    originalBytesRef.current = null;
  };

  const handleOpenFile = async (pickedFile) => {
    if (!pickedFile) return;

    const isPdf =
      pickedFile.type === 'application/pdf' ||
      pickedFile.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setErrorMsg('Please choose a valid .pdf file.');
      setStatus('error');
      return;
    }

    await closeCurrentDoc();
    setFile(pickedFile);
    setErrorMsg('');
    setStatus('loading');

    let stage = 'reading file bytes';
    try {
      const buffer = await pickedFile.arrayBuffer();
      const masterBytes = new Uint8Array(buffer);
      originalBytesRef.current = masterBytes;

      stage = 'starting EmbedPDF engine';
      const engine = getPdfEngine();
      const opened = await engine.open({
        kind: 'bytes',
        bytes: masterBytes.slice(),
      });

      stage = 'listing pages';
      const { pages: pageList } = await opened.pages.list();

      docRef.current = opened;
      setDoc(opened);
      setPages(pageList);
      setCanDownload(opened.security?.allows?.('doc.download') !== false);
      setZoomScale(1);
      setStatus('ready');

      await runTextExtraction(masterBytes, pageList.length);
    } catch (err) {
      console.error(`[Edit PDF] Failed while ${stage}:`, err);
      const rawMsg = err?.message || String(err);
      const lower = rawMsg.toLowerCase();

      if (lower.includes('password') || lower.includes('encrypt')) {
        setErrorMsg(
          'This PDF is password-protected. Unlock it first using SnapCat Unlock PDF, then open it here.'
        );
      } else {
        setErrorMsg(`Failed while ${stage}: ${rawMsg}`);
      }
      setStatus('error');
    }
  };

  const handleSelectTextLine = useCallback(
    (pageIndex, line, sampledColors) => {
      const existing = currentState.textEdits.find((e) => e.lineId === line.id);
      if (existing) {
        setSelected({ kind: 'edit', id: existing.id });
        return;
      }

      const newEdit = {
        id: makeId('edit'),
        lineId: line.id,
        pageIndex,
        originalText: line.text,
        newText: line.text,
        rect: { ...line.rect },
        baselineY: line.baselineY,
        fontSize: line.fontSize,
        fontFamily: line.fontFamily,
        isBold: line.isBold,
        isItalic: line.isItalic,
        textColor: sampledColors.textColor,
        bgColor: sampledColors.bgColor,
      };

      pushState((s) => ({
        ...s,
        textEdits: [...s.textEdits, newEdit],
      }));
      setSelected({ kind: 'edit', id: newEdit.id });
    },
    [currentState.textEdits, pushState]
  );

  const handlePlaceNewText = useCallback(
    (pageIndex, ptX, ptY) => {
      const newAdded = {
        id: makeId('txt'),
        pageIndex,
        newText: 'New text',
        rect: { x: Math.max(0, ptX), y: Math.max(0, ptY - 10), width: 110, height: 18 },
        baselineY: ptY + 4,
        fontSize: 13,
        fontFamily: 'sans',
        isBold: false,
        isItalic: false,
        textColor: '#111827',
        bgColor: 'transparent',
      };

      pushState((s) => ({
        ...s,
        addedTexts: [...s.addedTexts, newAdded],
      }));
      setSelected({ kind: 'added', id: newAdded.id });
      setMode('edit-text');
    },
    [pushState]
  );

  const updateSelectedProp = (prop, value) => {
    if (!selected) return;
    pushState((s) => {
      if (selected.kind === 'edit') {
        return {
          ...s,
          textEdits: s.textEdits.map((item) =>
            item.id === selected.id ? { ...item, [prop]: value } : item
          ),
        };
      }
      return {
        ...s,
        addedTexts: s.addedTexts.map((item) =>
          item.id === selected.id ? { ...item, [prop]: value } : item
        ),
      };
    });
  };

  const handleUpdateItemText = useCallback(
    (kind, id, value) => {
      setHistory((prev) =>
        prev.map((entry, idx) => {
          if (idx !== historyIdx) return entry;
          if (kind === 'edit') {
            return {
              ...entry,
              textEdits: entry.textEdits.map((item) =>
                item.id === id ? { ...item, newText: value } : item
              ),
            };
          }
          return {
            ...entry,
            addedTexts: entry.addedTexts.map((item) =>
              item.id === id ? { ...item, newText: value } : item
            ),
          };
        })
      );
    },
    [historyIdx]
  );

  const handleDeleteSelected = () => {
    if (!selected) return;
    pushState((s) => {
      if (selected.kind === 'edit') {
        return {
          ...s,
          textEdits: s.textEdits.filter((item) => item.id !== selected.id),
        };
      }
      return {
        ...s,
        addedTexts: s.addedTexts.filter((item) => item.id !== selected.id),
      };
    });
    setSelected(null);
  };

  // Runs live PDFium search (with case-variant fallback via pagesLines) and paints preview boxes immediately
  const handleAddSearchRedaction = async (e) => {
    e.preventDefault();
    const q = redactInput.trim();
    if (!q || !doc || isSearchingRedact) return;

    setIsSearchingRedact(true);
    try {
      const seenBoxes = new Set();
      const previewMatches = [];
      const matchedQueries = new Set();

      const collectMatches = async (term) => {
        const res = await doc.search.query({ text: term });
        let added = 0;
        for (const m of res?.matches || []) {
          const rects = (m.segments || []).map((s) => s?.rect).filter(Boolean);
          if (!rects.length) continue;
          const r0 = rects[0];
          const sig = `${m.page}-${Math.round(r0.x)}-${Math.round(r0.y)}-${Math.round(r0.width)}`;
          if (seenBoxes.has(sig)) continue;
          seenBoxes.add(sig);
          previewMatches.push({ pageRef: m.page, rects });
          added += 1;
        }
        if (added > 0) matchedQueries.add(term);
        return added;
      };

      await collectMatches(q);

      // If exact casing returned 0 hits, check detected lines case-insensitively for exact-cased variants
      if (previewMatches.length === 0 && pagesLines.length > 0) {
        const re = new RegExp(escapeRegex(q), 'gi');
        const variants = new Set();
        for (const lines of pagesLines) {
          for (const line of lines) {
            const hits = line.text.match(re);
            if (hits) hits.forEach((h) => variants.add(h));
          }
        }
        for (const v of variants) {
          await collectMatches(v);
        }
      }

      if (previewMatches.length === 0) {
        showToast(
          `No matches found for "${q}". Check spelling or exact capitalization.`,
          'error'
        );
        return;
      }

      pushState((s) => ({
        ...s,
        searchRedactions: [
          ...s.searchRedactions,
          {
            id: makeId('red'),
            query: q,
            matchedQueries: [...matchedQueries],
            color: redactColor,
            matchCount: previewMatches.length,
            previewMatches,
          },
        ],
      }));
      setRedactInput('');
      showToast(
        `Marked ${previewMatches.length} match${previewMatches.length > 1 ? 'es' : ''} for "${q}" — click Download to apply permanently.`,
        'success'
      );
    } catch (err) {
      console.error('[Edit PDF] Search redaction failed:', err);
      showToast(`Search failed: ${err?.message || 'Unable to query PDF text'}`, 'error');
    } finally {
      setIsSearchingRedact(false);
    }
  };

  const handleRemoveSearchRedaction = (id) => {
    pushState((s) => ({
      ...s,
      searchRedactions: s.searchRedactions.filter((r) => r.id !== id),
    }));
  };

  const handleExport = async () => {
    if (!originalBytesRef.current || !file) return;
    setStatus('exporting');

    try {
      const result = await exportEditedPdf({
        originalBytes: originalBytesRef.current,
        textEdits: currentState.textEdits,
        addedTexts: currentState.addedTexts,
        searchRedactions: currentState.searchRedactions,
      });

      const blob = new Blob([result.bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const outName = `${file.name.replace(/\.pdf$/i, '')}-edited.pdf`;

      const link = document.createElement('a');
      link.href = url;
      link.download = outName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      if (result.overlayFallbackCount > 0) {
        showToast(
          `Saved! ${result.permanentlyRemovedCount} items stripped; ${result.overlayFallbackCount} used matched-background cover.`,
          'info'
        );
      } else {
        showToast(
          `Saved ${outName}! Permanently removed ${result.permanentlyRemovedCount} items.`,
          'success'
        );
      }
    } catch (err) {
      showToast(err?.message || 'Failed to export edited PDF.', 'error');
    } finally {
      setStatus('ready');
    }
  };

  const selectedItem = useMemo(() => {
    if (!selected) return null;
    return selected.kind === 'edit'
      ? currentState.textEdits.find((i) => i.id === selected.id)
      : currentState.addedTexts.find((i) => i.id === selected.id);
  }, [selected, currentState]);

  const totalPendingChanges =
    currentState.textEdits.length +
    currentState.addedTexts.length +
    currentState.searchRedactions.length;

  const zoomWidth = Math.max(260, Math.round(containerWidth * zoomScale));

  return (
    <div>
      <style>{`
        .snapcat-pdf-line-visible {
          outline: 1px dashed rgba(37, 99, 235, 0.28);
          border-radius: 2px;
        }
        .snapcat-pdf-line-hit:hover {
          background-color: rgba(249, 115, 22, 0.16) !important;
          outline: 1.5px dashed rgba(249, 115, 22, 0.9) !important;
          border-radius: 2px;
          cursor: text;
        }
        .snapcat-editor-inspector {
          position: fixed;
          left: 0;
          right: 0;
          bottom: 0;
          z-index: 1080;
          border-top-left-radius: 18px;
          border-top-right-radius: 18px;
        }
        @media (min-width: 768px) {
          .snapcat-editor-inspector {
            left: 50%;
            right: auto;
            bottom: 18px;
            transform: translateX(-50%);
            border-radius: 16px;
            max-width: 760px;
            width: calc(100% - 2rem);
          }
        }
      `}</style>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) handleOpenFile(picked);
        }}
        className="d-none"
      />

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
              backgroundColor: 'rgba(239, 68, 68, 0.12)',
              color: '#ef4444',
            }}
          >
            <i className="bi bi-pencil-square fs-1"></i>
          </div>

          <h2 className="h5 fw-bold text-body mb-2">Open a PDF to Edit Text Directly</h2>
          <p className="text-secondary small mb-3 mx-auto" style={{ maxWidth: '500px' }}>
            Click any existing line to edit in place, add new text anywhere, or permanently redact sensitive words—powered by in-browser PDFium WASM with zero cloud uploads.
          </p>

          <div>
            <span className="btn btn-danger rounded-pill px-4 py-2 fw-semibold shadow-sm">
              <i className="bi bi-file-earmark-pdf-fill me-2"></i>
              Choose PDF File
            </span>
          </div>

          <div className="mt-3 text-secondary" style={{ fontSize: '0.75rem' }}>
            <i className="bi bi-shield-check text-success me-1"></i>
            First open caches the ~3 MB compressed editor engine for offline use afterward.
          </div>
        </div>
      )}

      {status === 'loading' && (
        <div className="card border bg-body shadow-sm rounded-4 p-5 text-center mx-auto" style={{ maxWidth: '600px' }}>
          <div className="spinner-border text-danger mx-auto mb-3" role="status">
            <span className="visually-hidden">Loading PDF Editor...</span>
          </div>
          <div className="fw-bold text-body mb-1">Starting PDFium Engine &amp; Reading Text...</div>
          <div className="text-secondary small text-truncate">{file?.name}</div>
        </div>
      )}

      {status === 'error' && (
        <div className="card border bg-body shadow-sm rounded-4 p-4 text-center mx-auto" style={{ maxWidth: '600px' }}>
          <i className="bi bi-exclamation-octagon-fill text-danger fs-1 mb-2 d-block"></i>
          <h2 className="h5 fw-bold text-body mb-2">Unable to Open PDF</h2>
          <p className="text-secondary small mb-4">{errorMsg}</p>
          <div>
            <button
              type="button"
              onClick={() => {
                setStatus('idle');
                setErrorMsg('');
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
              className="btn btn-danger rounded-pill px-4 fw-semibold"
            >
              Try Another PDF
            </button>
          </div>
        </div>
      )}

      {(status === 'ready' || status === 'exporting') && doc && (
        <div>
          <div
            className="bg-body border rounded-4 shadow-sm p-2 p-sm-3 mb-3 sticky-top"
            style={{ top: '62px', zIndex: 1020 }}
          >
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
              <div className="d-flex flex-wrap align-items-center gap-1">
                <button
                  type="button"
                  onClick={() => setMode('edit-text')}
                  className={`btn btn-sm rounded-pill px-3 fw-semibold ${
                    mode === 'edit-text' ? 'btn-snapcat text-white' : 'btn-outline-secondary'
                  }`}
                >
                  <i className="bi bi-cursor-text me-1"></i>
                  <span>Edit Text</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    setMode('add-text');
                    showToast('Tap anywhere on a PDF page to drop a new text box.', 'info');
                  }}
                  className={`btn btn-sm rounded-pill px-3 fw-semibold ${
                    mode === 'add-text' ? 'btn-primary text-white' : 'btn-outline-secondary'
                  }`}
                >
                  <i className="bi bi-fonts me-1"></i>
                  <span>Add Text</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowRedactBar((v) => !v)}
                  className={`btn btn-sm rounded-pill px-3 fw-semibold ${
                    showRedactBar ? 'btn-dark text-white' : 'btn-outline-secondary'
                  }`}
                >
                  <i className="bi bi-eraser-fill me-1"></i>
                  <span>Find &amp; Redact</span>
                </button>
                {mode === 'edit-text' && textStatus.count > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowLineBoxes((v) => !v)}
                    className={`btn btn-sm rounded-pill px-2 px-sm-3 ${
                      showLineBoxes ? 'btn-outline-primary' : 'btn-outline-secondary'
                    }`}
                    title="Toggle outlines around clickable text lines"
                  >
                    <i className="bi bi-bounding-box me-1"></i>
                    <span className="d-none d-md-inline">Boxes</span>
                  </button>
                )}
              </div>

              <div className="d-flex flex-wrap align-items-center gap-1 gap-sm-2">
                <div className="btn-group btn-group-sm">
                  <button
                    type="button"
                    disabled={!canUndo}
                    onClick={handleUndo}
                    className="btn btn-outline-secondary"
                    title="Undo (Ctrl+Z)"
                    aria-label="Undo"
                  >
                    <i className="bi bi-arrow-counterclockwise"></i>
                  </button>
                  <button
                    type="button"
                    disabled={!canRedo}
                    onClick={handleRedo}
                    className="btn btn-outline-secondary"
                    title="Redo (Ctrl+Shift+Z)"
                    aria-label="Redo"
                  >
                    <i className="bi bi-arrow-clockwise"></i>
                  </button>
                </div>

                <div className="btn-group btn-group-sm d-none d-sm-inline-flex">
                  <button
                    type="button"
                    onClick={() => setZoomScale((z) => Math.max(0.6, Number((z - 0.15).toFixed(2))))}
                    className="btn btn-outline-secondary"
                    aria-label="Zoom out"
                  >
                    <i className="bi bi-dash"></i>
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomScale(1)}
                    className="btn btn-outline-secondary"
                    title="Fit width"
                  >
                    {Math.round(zoomScale * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomScale((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
                    className="btn btn-outline-secondary"
                    aria-label="Zoom in"
                  >
                    <i className="bi bi-plus"></i>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={status === 'exporting' || !canDownload}
                  onClick={handleExport}
                  className="btn btn-sm btn-danger rounded-pill px-3 fw-semibold d-flex align-items-center gap-1"
                >
                  <i className={`bi ${status === 'exporting' ? 'bi-hourglass-split' : 'bi-download'}`}></i>
                  <span>
                    {status === 'exporting'
                      ? 'Saving...'
                      : totalPendingChanges > 0
                      ? `Download (${totalPendingChanges})`
                      : 'Download'}
                  </span>
                </button>
              </div>
            </div>

            <div
              className="d-flex flex-wrap align-items-center justify-content-between gap-2 pt-2 mt-2 border-top text-secondary"
              style={{ fontSize: '0.74rem' }}
            >
              <div className="d-flex flex-wrap align-items-center gap-2" style={{ minWidth: 0 }}>
                <span className="text-truncate" style={{ maxWidth: '300px' }}>
                  <strong>{file?.name}</strong> • {pages.length} {pages.length === 1 ? 'page' : 'pages'} •{' '}
                  {formatBytes(file?.size)}
                </span>
                {textStatus.state === 'ok' && (
                  <span className="badge rounded-pill bg-success-subtle text-success">
                    {textStatus.count} lines editable
                  </span>
                )}
                {textStatus.state === 'empty' && (
                  <span className="badge rounded-pill bg-warning-subtle text-warning-emphasis">
                    0 text lines (scanned PDF)
                  </span>
                )}
                {textStatus.state === 'error' && (
                  <span className="badge rounded-pill bg-danger-subtle text-danger">
                    Text layer failed
                  </span>
                )}
              </div>

              <div className="d-flex align-items-center gap-2">
                <span className="d-none d-md-inline">
                  {mode === 'add-text'
                    ? 'Click anywhere on a page to place text'
                    : 'Click any outlined line to edit in place'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    closeCurrentDoc();
                    setStatus('idle');
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="btn btn-sm btn-link p-0 text-decoration-none text-danger fw-semibold"
                  style={{ fontSize: '0.74rem' }}
                >
                  Change PDF
                </button>
              </div>
            </div>

            {/* Persistent visible diagnostic alert if pdfjs-dist text extraction fails */}
            {textStatus.state === 'error' && (
              <div className="alert alert-danger py-2 px-3 small d-flex flex-wrap align-items-center justify-content-between gap-2 mb-0 mt-2">
                <span>
                  <strong>Edit Text layer unavailable:</strong> {textStatus.error}
                </span>
                <button
                  type="button"
                  onClick={() => originalBytesRef.current && runTextExtraction(originalBytesRef.current, pages.length)}
                  className="btn btn-sm btn-outline-danger rounded-pill px-3 py-0"
                >
                  Retry
                </button>
              </div>
            )}

            {showRedactBar && (
              <div className="pt-2 mt-2 border-top">
                <form onSubmit={handleAddSearchRedaction} className="d-flex flex-wrap align-items-center gap-2">
                  <input
                    type="text"
                    value={redactInput}
                    onChange={(e) => setRedactInput(e.target.value)}
                    placeholder="Word, phone, or ID to permanently remove across all pages..."
                    className="form-control form-control-sm"
                    style={{ minWidth: 0, flex: '1 1 200px' }}
                  />
                  <input
                    type="color"
                    value={redactColor}
                    onChange={(e) => setRedactColor(e.target.value)}
                    className="form-control form-control-color form-control-sm"
                    title="Redaction box color"
                    style={{ width: '38px' }}
                  />
                  <button
                    type="submit"
                    disabled={isSearchingRedact || !redactInput.trim()}
                    className="btn btn-sm btn-dark rounded-pill px-3 fw-semibold"
                  >
                    {isSearchingRedact ? 'Finding...' : 'Mark Redact'}
                  </button>
                </form>

                {currentState.searchRedactions.length > 0 && (
                  <div className="d-flex flex-wrap gap-1 mt-2">
                    {currentState.searchRedactions.map((r) => (
                      <span
                        key={r.id}
                        className="badge rounded-pill bg-dark text-white d-inline-flex align-items-center gap-1 px-2 py-1"
                        style={{ fontSize: '0.72rem' }}
                      >
                        <span
                          className="rounded-circle d-inline-block border border-light"
                          style={{ width: '8px', height: '8px', backgroundColor: r.color || '#000000' }}
                        />
                        <span>
                          Redact: {r.query} ({r.matchCount ?? 0})
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveSearchRedaction(r.id)}
                          className="btn-close btn-close-white"
                          aria-label={`Remove ${r.query}`}
                          style={{ fontSize: '0.5rem' }}
                        ></button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* PDF Pages Scroll Stage */}
          <div
            ref={stageRef}
            onClick={() => setSelected(null)}
            className="rounded-4 bg-body-tertiary border p-2 p-sm-3 overflow-auto"
            style={{
              minHeight: '60vh',
              paddingBottom: selectedItem ? '180px' : undefined,
            }}
          >
            {pages.map((pageMeta, idx) => {
              const pageRedactionBoxes = [];
              for (const red of currentState.searchRedactions) {
                for (const pm of red.previewMatches || []) {
                  if (pm.pageRef !== pageMeta.ref) continue;
                  pm.rects.forEach((rect, rIdx) => {
                    pageRedactionBoxes.push({
                      key: `${red.id}-${rIdx}-${Math.round(rect.x)}-${Math.round(rect.y)}`,
                      rect,
                      color: red.color,
                    });
                  });
                }
              }

              return (
                <PdfPageCanvas
                  key={pageMeta.ref}
                  pageMeta={pageMeta}
                  pageIndex={idx}
                  doc={doc}
                  zoomWidth={zoomWidth}
                  mode={mode}
                  showLineBoxes={showLineBoxes}
                  textLines={pagesLines[idx] || []}
                  pageEdits={currentState.textEdits.filter((e) => e.pageIndex === idx)}
                  pageAddedTexts={currentState.addedTexts.filter((a) => a.pageIndex === idx)}
                  pageRedactionBoxes={pageRedactionBoxes}
                  selectedId={selected?.id || null}
                  onSelectTextLine={handleSelectTextLine}
                  onPlaceNewText={handlePlaceNewText}
                  onSelectItem={(kind, id) => setSelected({ kind, id })}
                  onUpdateItemText={handleUpdateItemText}
                />
              );
            })}
          </div>

          {/* Contextual Floating Inspector (Desktop) / Bottom Sheet (Mobile) */}
          {selectedItem && (
            <div
              className="snapcat-editor-inspector bg-body border shadow-lg p-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
                <span className="small fw-bold text-body">
                  {selected.kind === 'edit' ? 'Edit Selected Line' : 'New Text Box'}
                </span>
                <div className="d-flex align-items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="btn btn-sm btn-outline-danger rounded-pill px-2 py-0"
                    style={{ fontSize: '0.74rem' }}
                  >
                    <i className="bi bi-trash me-1"></i>
                    {selected.kind === 'edit' ? 'Revert' : 'Delete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className="btn btn-sm btn-outline-secondary rounded-pill px-2 py-0"
                    style={{ fontSize: '0.74rem' }}
                  >
                    Done
                  </button>
                </div>
              </div>

              <input
                type="text"
                value={selectedItem.newText}
                onChange={(e) => handleUpdateItemText(selected.kind, selected.id, e.target.value)}
                placeholder="Type replacement text (leave blank to delete old text)..."
                className="form-control form-control-sm mb-2"
              />

              <div className="d-flex flex-wrap align-items-center gap-2">
                <select
                  value={selectedItem.fontFamily}
                  onChange={(e) => updateSelectedProp('fontFamily', e.target.value)}
                  className="form-select form-select-sm"
                  style={{ width: '115px' }}
                  aria-label="Font family"
                >
                  <option value="sans">Sans (Helvetica)</option>
                  <option value="serif">Serif (Times)</option>
                  <option value="mono">Mono (Courier)</option>
                </select>

                <div className="input-group input-group-sm" style={{ width: '104px' }}>
                  <button
                    type="button"
                    onClick={() => updateSelectedProp('fontSize', Math.max(6, selectedItem.fontSize - 1))}
                    className="btn btn-outline-secondary px-2"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min="6"
                    max="96"
                    value={Math.round(selectedItem.fontSize)}
                    onChange={(e) =>
                      updateSelectedProp('fontSize', Math.max(6, Math.min(96, Number(e.target.value) || 12)))
                    }
                    className="form-control text-center px-1"
                    aria-label="Font size"
                  />
                  <button
                    type="button"
                    onClick={() => updateSelectedProp('fontSize', Math.min(96, selectedItem.fontSize + 1))}
                    className="btn btn-outline-secondary px-2"
                  >
                    +
                  </button>
                </div>

                <div className="btn-group btn-group-sm">
                  <button
                    type="button"
                    onClick={() => updateSelectedProp('isBold', !selectedItem.isBold)}
                    className={`btn fw-bold ${selectedItem.isBold ? 'btn-dark' : 'btn-outline-secondary'}`}
                    title="Bold"
                  >
                    B
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSelectedProp('isItalic', !selectedItem.isItalic)}
                    className={`btn fst-italic ${selectedItem.isItalic ? 'btn-dark' : 'btn-outline-secondary'}`}
                    title="Italic"
                  >
                    I
                  </button>
                </div>

                <label className="d-flex align-items-center gap-1 small text-secondary mb-0">
                  <span>Text</span>
                  <input
                    type="color"
                    value={selectedItem.textColor}
                    onChange={(e) => updateSelectedProp('textColor', e.target.value)}
                    className="form-control form-control-color form-control-sm"
                    style={{ width: '32px', height: '28px' }}
                  />
                </label>

                <label className="d-flex align-items-center gap-1 small text-secondary mb-0">
                  <span>BG</span>
                  <input
                    type="color"
                    value={selectedItem.bgColor === 'transparent' ? '#ffffff' : selectedItem.bgColor}
                    onChange={(e) => updateSelectedProp('bgColor', e.target.value)}
                    className="form-control form-control-color form-control-sm"
                    style={{ width: '32px', height: '28px' }}
                  />
                </label>

                {selected.kind === 'added' && (
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedProp(
                        'bgColor',
                        selectedItem.bgColor === 'transparent' ? '#ffffff' : 'transparent'
                      )
                    }
                    className="btn btn-sm btn-outline-secondary rounded-pill px-2 py-0"
                    style={{ fontSize: '0.72rem' }}
                  >
                    {selectedItem.bgColor === 'transparent' ? 'Add Fill' : 'Clear Fill'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Always-Visible Floating Toast */}
      {toast && (
        <div
          role="status"
          className={`position-fixed start-50 translate-middle-x px-4 py-2 rounded-pill shadow-lg small fw-semibold text-center ${
            toast.type === 'error'
              ? 'bg-danger text-white'
              : toast.type === 'success'
              ? 'bg-success text-white'
              : 'bg-dark text-white'
          }`}
          style={{
            bottom: selectedItem ? '155px' : '22px',
            zIndex: 2060,
            maxWidth: '92vw',
            pointerEvents: 'none',
          }}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}