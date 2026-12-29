import React, { useState, useEffect, useMemo, useRef } from 'react';
import { TABS } from '../constants/toolConfig';
import { injectFilesWhenReady } from './GlobalFileDropAndPaste';

const SHARE_CACHE_NAME = 'snapcat-share-target-v1';
const SHARE_META_URL = '/__snapcat_share_meta__';

const PDF_ONLY_TOOLS = new Set([
  TABS.COMPRESS_PDF,
  TABS.MERGE_PDF,
  TABS.SPLIT_PDF,
  TABS.PDF_TO_WORD,
  TABS.PDF_TO_PPT,
  TABS.PDF_TO_EXCEL,
  TABS.PDF_TO_TEXT,
  TABS.PDF_TO_IMAGE,
  TABS.ORGANIZE_PDF,
  TABS.WATERMARK_PDF,
  TABS.PROTECT_PDF,
  TABS.UNLOCK_PDF,
  TABS.EDIT_PDF,
  TABS.WORD_TO_PDF,
  TABS.PPT_TO_PDF,
  TABS.EXCEL_TO_PDF,
  TABS.MERGE_WORD,
]);

const NON_FILE_PICKER_TOOLS = new Set([
  TABS.PDFMAN,
  TABS.HTML_TO_IMAGE,
  TABS.WORD_TO_PDF,
  TABS.PPT_TO_PDF,
  TABS.EXCEL_TO_PDF,
  TABS.MERGE_WORD,
  TABS.SPLIT_WORD,
  TABS.AI_GENERATE,
  TABS.UPSCALE,
  TABS.MAGIC_ERASER,
]);

const isPdfFile = (file) =>
  file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

const formatBytes = (bytes) => {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export default function IncomingFilesHandler({
  tools = [],
  favorites = [],
  onSelectTool,
}) {
  const [incomingFiles, setIncomingFiles] = useState([]);
  const [sourceLabel, setSourceLabel] = useState('');
  const [filterText, setFilterText] = useState('');
  const [toastMsg, setToastMsg] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = (text, type = 'success') => {
    setToastMsg({ text, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 3000);
  };

  // 1. Android Share Sheet Consumer (?share-target=1)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('share-target') !== '1') return;

    // Clean query string immediately so refreshing does not re-trigger
    window.history.replaceState({}, '', window.location.pathname || '/');

    let cancelled = false;

    async function readSharedFiles() {
      if (!('caches' in window)) return;
      try {
        const cache = await caches.open(SHARE_CACHE_NAME);
        const metaRes = await cache.match(SHARE_META_URL);
        if (!metaRes) return;

        const metadata = await metaRes.json();
        const reconstructed = [];

        for (const entry of metadata) {
          const fileRes = await cache.match(entry.key);
          if (!fileRes) continue;
          const blob = await fileRes.blob();
          reconstructed.push(
            new File([blob], entry.name, {
              type: entry.type || blob.type || 'application/octet-stream',
              lastModified: entry.lastModified || Date.now(),
            })
          );
        }

        // Delete temporary share cache immediately so private files never linger
        await caches.delete(SHARE_CACHE_NAME);

        if (!cancelled && reconstructed.length > 0) {
          setSourceLabel('Shared via Device');
          setFilterText('');
          setIncomingFiles(reconstructed);
        }
      } catch {
        // Ignore cache read failures
      }
    }

    readSharedFiles();
    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Desktop "Open With" Consumer (window.launchQueue — File Handling API)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('open-file')) {
      window.history.replaceState({}, '', window.location.pathname || '/');
    }

    if (!('launchQueue' in window) || typeof window.launchQueue.setConsumer !== 'function') {
      return;
    }

    window.launchQueue.setConsumer(async (launchParams) => {
      if (!launchParams?.files || launchParams.files.length === 0) return;

      const openedFiles = [];
      for (const handle of launchParams.files) {
        try {
          if (handle && typeof handle.getFile === 'function') {
            const file = await handle.getFile();
            if (file) openedFiles.push(file);
          }
        } catch {
          // Skip unreadable handles
        }
      }

      if (openedFiles.length > 0) {
        setSourceLabel('Opened from Device');
        setFilterText('');
        setIncomingFiles(openedFiles);
      }
    });
  }, []);

  // Generate clean thumbnail preview for the first image file
  const previewUrl = useMemo(() => {
    const firstImg = incomingFiles.find((f) => f.type.startsWith('image/'));
    if (!firstImg) return null;
    return URL.createObjectURL(firstImg);
  }, [incomingFiles]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const isPdfBatch = useMemo(
    () => incomingFiles.length > 0 && incomingFiles.every(isPdfFile),
    [incomingFiles]
  );

  const compatibleTools = useMemo(() => {
    const eligible = tools.filter((tool) => {
      if (NON_FILE_PICKER_TOOLS.has(tool.id)) return false;
      return isPdfBatch ? PDF_ONLY_TOOLS.has(tool.id) : !PDF_ONLY_TOOLS.has(tool.id);
    });

    const q = filterText.trim().toLowerCase();
    const filtered = q
      ? eligible.filter((t) =>
          `${t.title} ${t.desc} ${t.category || ''}`.toLowerCase().includes(q)
        )
      : eligible;

    // Sort Pinned Favorites to the top
    return [...filtered].sort((a, b) => {
      const aFav = favorites.includes(a.id) ? 1 : 0;
      const bFav = favorites.includes(b.id) ? 1 : 0;
      return bFav - aFav;
    });
  }, [tools, isPdfBatch, filterText, favorites]);

  const handleChooseTool = async (tool) => {
    const filesToInject = [...incomingFiles];
    setIncomingFiles([]);

    onSelectTool(tool.id);

    const res = await injectFilesWhenReady(filesToInject);
    if (res.ok) {
      showToast(
        `Loaded ${res.count} file${res.count > 1 ? 's' : ''} into ${tool.title}`,
        'success'
      );
    } else if (res.reason === 'wrong-type') {
      showToast(`${tool.title} does not accept this file format.`, 'warning');
    } else {
      showToast(`Opened ${tool.title} — drop or select your file if needed.`, 'warning');
    }
  };

  const totalSize = incomingFiles.reduce((sum, f) => sum + (f.size || 0), 0);

  return (
    <>
      {incomingFiles.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Choose a SnapCat tool for incoming files"
          onClick={() => setIncomingFiles([])}
          className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-start justify-content-center p-2 p-sm-4 pt-3 pt-md-5"
          style={{
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            backdropFilter: 'blur(4px)',
            zIndex: 2150,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-100 rounded-4 shadow-lg border bg-body overflow-hidden d-flex flex-column"
            style={{
              maxWidth: '580px',
              maxHeight: '86dvh',
              borderColor: 'var(--bs-border-color)',
            }}
          >
            {/* Header with Incoming File Summary */}
            <div className="px-3 py-3 border-bottom d-flex align-items-center justify-content-between gap-2 flex-shrink-0">
              <div className="d-flex align-items-center gap-2" style={{ minWidth: 0, flex: '1 1 0%' }}>
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Preview"
                    className="rounded-3 border flex-shrink-0"
                    style={{ width: '42px', height: '42px', objectFit: 'cover' }}
                  />
                ) : (
                  <div
                    className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                    style={{
                      width: '42px',
                      height: '42px',
                      backgroundColor: isPdfBatch
                        ? 'rgba(239, 68, 68, 0.14)'
                        : 'rgba(249, 115, 22, 0.14)',
                      color: isPdfBatch ? '#ef4444' : 'var(--primary-orange)',
                    }}
                  >
                    <i
                      className={`bi ${
                        isPdfBatch ? 'bi-file-earmark-pdf-fill' : 'bi-images'
                      } fs-5`}
                    ></i>
                  </div>
                )}

                <div style={{ minWidth: 0, flex: '1 1 0%' }}>
                  <div className="d-flex align-items-center gap-2">
                    <span className="fw-bold text-body small text-truncate">
                      Open {incomingFiles.length}{' '}
                      {isPdfBatch
                        ? incomingFiles.length > 1
                          ? 'PDFs'
                          : 'PDF'
                        : incomingFiles.length > 1
                        ? 'Images'
                        : 'Image'}{' '}
                      with...
                    </span>
                    <span
                      className="badge rounded-pill bg-success-subtle text-success flex-shrink-0"
                      style={{ fontSize: '0.62rem' }}
                    >
                      {sourceLabel}
                    </span>
                  </div>
                  <div className="text-secondary text-truncate" style={{ fontSize: '0.74rem' }}>
                    {incomingFiles[0]?.name}
                    {incomingFiles.length > 1 ? ` +${incomingFiles.length - 1} more` : ''} •{' '}
                    {formatBytes(totalSize)}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIncomingFiles([])}
                className="btn btn-sm btn-outline-secondary rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                style={{ width: '30px', height: '30px' }}
                aria-label="Cancel"
              >
                <i className="bi bi-x-lg small"></i>
              </button>
            </div>

            {/* Quick Tool Filter */}
            <div className="px-3 py-2 border-bottom bg-body-tertiary flex-shrink-0">
              <div className="d-flex align-items-center gap-2">
                <i className="bi bi-search text-secondary small"></i>
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder={`Filter ${isPdfBatch ? 'PDF' : 'Image'} tools...`}
                  className="form-control form-control-sm border-0 shadow-none bg-transparent px-0 text-body"
                  style={{ minWidth: 0, flex: '1 1 0%' }}
                />
              </div>
            </div>

            {/* Compatible Tools List */}
            <div
              className="py-2"
              style={{
                flex: '1 1 auto',
                overflowY: 'auto',
                overflowX: 'hidden',
                WebkitOverflowScrolling: 'touch',
              }}
            >
              {compatibleTools.length === 0 ? (
                <div className="text-center py-4 px-3 text-secondary small">
                  No matching tools found for "{filterText}".
                </div>
              ) : (
                compatibleTools.map((tool) => {
                  const isPinned = favorites.includes(tool.id);
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => handleChooseTool(tool)}
                      className="btn w-100 text-start d-flex align-items-center justify-content-between gap-2 px-3 py-2 border-0 rounded-0"
                      style={{ backgroundColor: 'transparent' }}
                    >
                      <div
                        className="d-flex align-items-center gap-2 gap-sm-3"
                        style={{ minWidth: 0, flex: '1 1 0%' }}
                      >
                        <div
                          className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                          style={{
                            width: '36px',
                            height: '36px',
                            backgroundColor: `${tool.iconColor || '#f97316'}18`,
                            color: tool.iconColor || '#f97316',
                          }}
                        >
                          <i className={`bi ${tool.icon} fs-6`}></i>
                        </div>

                        <div style={{ minWidth: 0, flex: '1 1 0%' }}>
                          <div className="d-flex align-items-center gap-1">
                            <span className="fw-semibold text-body small text-truncate">
                              {tool.title}
                            </span>
                            {isPinned && (
                              <i
                                className="bi bi-star-fill text-warning flex-shrink-0"
                                style={{ fontSize: '0.7rem' }}
                              ></i>
                            )}
                          </div>
                          <div
                            className="text-secondary text-truncate"
                            style={{ fontSize: '0.74rem' }}
                          >
                            {tool.desc}
                          </div>
                        </div>
                      </div>

                      <i className="bi bi-arrow-right-short fs-5 text-secondary flex-shrink-0"></i>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Toast After Auto-Injection */}
      {toastMsg && (
        <div
          className="position-fixed bottom-0 start-50 translate-middle-x mb-4 px-4 py-2 rounded-pill shadow-lg d-flex align-items-center gap-2 small fw-semibold"
          style={{
            zIndex: 2060,
            backgroundColor: toastMsg.type === 'warning' ? '#f59e0b' : '#0f172a',
            color: toastMsg.type === 'warning' ? '#0f172a' : '#ffffff',
            border: '1px solid rgba(255,255,255,0.15)',
          }}
        >
          <i
            className={`bi ${
              toastMsg.type === 'warning'
                ? 'bi-exclamation-triangle-fill'
                : 'bi-check-circle-fill text-success'
            }`}
          ></i>
          <span>{toastMsg.text}</span>
        </div>
      )}
    </>
  );
}