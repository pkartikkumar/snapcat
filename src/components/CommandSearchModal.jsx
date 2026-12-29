import React, { useState, useEffect, useMemo, useRef } from 'react';
import { TABS } from '../constants/toolConfig';

const TOOL_KEYWORDS = {
  [TABS.COMPRESS]: '5kb 10kb 20kb 50kb reduce size shrink kb ssc upsc exam optimize jpg png webp',
  [TABS.PDFMAN]: 'all pdf hub documents suite tools',
  [TABS.UPSCALE]: 'enhance hd 4k 4x blurry sharpen super resolution enlarge ai',
  [TABS.MAGIC_ERASER]: 'remove object blemish cleanup unwanted delete spot heal inpaint ai',
  [TABS.TRANSPARENT]: 'remove background bg cutout png alpha white backdrop ai',
  [TABS.RESIZE]: 'dimensions width height px pixel scale bulk shrink enlarge',
  [TABS.CONVERT]: 'heic webp png jpg jpeg avif format change',
  [TABS.PDF]: 'images to pdf jpg to pdf png to pdf photos to pdf a4',
  [TABS.EDITOR]: 'crop rotate flip aspect ratio instagram square edit',
  [TABS.HTML_TO_IMAGE]: 'webpage screenshot url code css html snapshot',
  [TABS.WATERMARK]: 'logo stamp copyright text protect photo',
  [TABS.PASSPORT_PHOTO]: 'visa id photo 35x45mm upsc ssc ibps exam 20kb 50kb print sheet',
  [TABS.BLUR_IMAGE]: 'censor redact face pixelate hide blackout privacy sensitive',
  [TABS.IMAGE_TO_TEXT]: 'ocr scan extract copy text hindi marathi telugu tamil notes',
  [TABS.REMOVE_EXIF]: 'gps location metadata privacy camera info strip clean',
  [TABS.COLOR_PICKER]: 'hex rgb hsl eyedropper palette dominant swatch',
  [TABS.COLLAGE_MAKER]: 'grid before after split 2x2 3x3 combine photos frame',
  [TABS.QR_CODE]: 'upi payment wifi scanner generate barcode link',
  [TABS.IMAGE_TO_BASE64]: 'data uri decode encode css html developer string',
  [TABS.STICKER_MAKER]: 'whatsapp telegram webp 512 die cut outline pack zip',
  [TABS.MARKETPLACE_FIXER]: 'amazon flipkart meesho ecommerce white background 2000 product',
  [TABS.PRODUCT_VARIANTS]: 'recolor tshirt mug mockup color change variants zip',
  [TABS.STENCIL_MAKER]: 'tattoo outline line art coloring page woodburn thermal',
  [TABS.IMAGE_TO_SVG]: 'vector trace logo signature scalable path jsx',
  [TABS.MOCKUP_PLACER]: 'tshirt mug box perspective warp logo overlay',
  [TABS.PHOTO_ORIGAMI]: 'zine 8 page 3d cube printable fold a4 craft',
  [TABS.VISUAL_CRYPTO]: 'secret share encrypt split noise naor shamir hide',
  [TABS.ULTRA_HDR_GLOW]: 'hdr gain map bright glow sdr strip iso',
  [TABS.MERGE_PDF]: 'combine join concat append pdf',
  [TABS.SPLIT_PDF]: 'extract separate cut pages pdf',
  [TABS.COMPRESS_PDF]: 'reduce pdf size 100kb 200kb 500kb shrink exam',
  [TABS.PDF_TO_WORD]: 'docx doc editable document',
  [TABS.PDF_TO_PPT]: 'powerpoint pptx slides presentation',
  [TABS.PDF_TO_EXCEL]: 'xlsx spreadsheet table csv',
  [TABS.WORD_TO_PDF]: 'docx doc to pdf',
  [TABS.PPT_TO_PDF]: 'powerpoint pptx slides to pdf',
  [TABS.EXCEL_TO_PDF]: 'xlsx spreadsheet to pdf',
  [TABS.PDF_TO_IMAGE]: 'pdf to jpg png pages render',
  [TABS.PDF_TO_TEXT]: 'txt extract copy text from pdf',
  [TABS.ORGANIZE_PDF]: 'reorder sort rotate delete pages pdf',
  [TABS.WATERMARK_PDF]: 'stamp text page numbers pdf',
  [TABS.PROTECT_PDF]: 'password lock encrypt secure pdf',
  [TABS.UNLOCK_PDF]: 'remove password decrypt unprotect open aadhaar pan bank statement restrictions owner lock',
  [TABS.EDIT_PDF]: 'edit text modify typo replace redact remove words pdf editor adobe alternative',
  [TABS.SPLIT_WORD]: 'divide docx word document by page break section heading locally',
  [TABS.MERGE_WORD]: 'combine docx word documents into one locally',
};

const POPULAR_IDS = [
  TABS.COMPRESS,
  TABS.TRANSPARENT,
  TABS.MERGE_PDF,
  TABS.COMPRESS_PDF,
  TABS.PASSPORT_PHOTO,
  TABS.PDF_TO_WORD,
];

export default function CommandSearchModal({
  isOpen,
  onClose,
  tools = [],
  favorites = [],
  onToggleFavorite,
  recentIds = [],
  onSelectTool,
  activeTab,
}) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);
  const itemRefs = useRef([]);

  const isMac =
    typeof navigator !== 'undefined' &&
    /mac|iphone|ipad|ipod/i.test(navigator.userAgent);

  useEffect(() => {
    if (!isOpen) return;

    setQuery('');
    setSelectedIndex(0);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
    }, 20);

    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const indexedTools = useMemo(() => {
    return tools.map((tool) => ({
      ...tool,
      searchBlob: [
        tool.title,
        tool.desc,
        tool.category,
        tool.seoTitle,
        tool.suite === 'pdfman' ? 'pdfman pdf' : 'image photo',
        TOOL_KEYWORDS[tool.id] || '',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase(),
    }));
  }, [tools]);

  const sections = useMemo(() => {
    const trimmed = query.trim().toLowerCase();

    if (!trimmed) {
      const result = [];
      const pinnedItems = favorites
        .map((id) => indexedTools.find((t) => t.id === id))
        .filter(Boolean);

      if (pinnedItems.length > 0) {
        result.push({ label: 'Pinned Favorites', icon: 'bi-star-fill text-warning', items: pinnedItems });
      }

      const recentItems = recentIds
        .filter((id) => !favorites.includes(id))
        .map((id) => indexedTools.find((t) => t.id === id))
        .filter(Boolean)
        .slice(0, 4);

      if (recentItems.length > 0) {
        result.push({ label: 'Recently Used', icon: 'bi-clock-history text-secondary', items: recentItems });
      }

      const shownIds = new Set([...pinnedItems.map((i) => i.id), ...recentItems.map((i) => i.id)]);
      const popularItems = POPULAR_IDS.filter((id) => !shownIds.has(id))
        .map((id) => indexedTools.find((t) => t.id === id))
        .filter(Boolean);

      if (popularItems.length > 0) {
        result.push({ label: 'Popular Tools', icon: 'bi-fire text-danger', items: popularItems });
      }

      return result;
    }

    const tokens = trimmed.split(/\s+/).filter(Boolean);
    const scored = indexedTools
      .map((tool) => {
        const matchesAll = tokens.every((tk) => tool.searchBlob.includes(tk));
        if (!matchesAll) return null;

        const titleLower = tool.title.toLowerCase();
        let score = 1;
        if (titleLower === trimmed) score += 100;
        else if (titleLower.startsWith(trimmed)) score += 50;
        else if (titleLower.includes(trimmed)) score += 25;
        if (favorites.includes(tool.id)) score += 10;

        return { tool, score };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.tool);

    if (scored.length === 0) return [];
    return [{ label: `Matching Tools (${scored.length})`, icon: 'bi-search text-secondary', items: scored }];
  }, [query, indexedTools, favorites, recentIds]);

  const flatItems = useMemo(
    () => sections.flatMap((section) => section.items),
    [sections]
  );

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    const activeNode = itemRefs.current[selectedIndex];
    if (activeNode && typeof activeNode.scrollIntoView === 'function') {
      activeNode.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex, isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (flatItems.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % flatItems.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const chosen = flatItems[selectedIndex];
        if (chosen) {
          onSelectTool(chosen.id);
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, flatItems, selectedIndex, onSelectTool, onClose]);

  if (!isOpen) return null;

  let runningIndex = -1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search SnapCat Tools"
      onClick={onClose}
      className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-start justify-content-center p-2 p-sm-4 pt-3 pt-md-5"
      style={{
        backgroundColor: 'rgba(15, 23, 42, 0.68)',
        backdropFilter: 'blur(4px)',
        zIndex: 2100,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-100 rounded-4 shadow-lg border bg-body overflow-hidden d-flex flex-column"
        style={{
          maxWidth: '600px',
          maxHeight: '86dvh',
          borderColor: 'var(--bs-border-color)',
        }}
      >
        {/* Search Input Header */}
        <div className="d-flex align-items-center gap-2 px-3 py-2 py-sm-3 border-bottom flex-shrink-0">
          <i className="bi bi-search fs-5 flex-shrink-0" style={{ color: 'var(--primary-orange)' }}></i>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search 40+ tools (5KB, passport, PDF)..."
            aria-label="Search tools"
            className="form-control border-0 shadow-none bg-transparent px-1 py-1 text-body"
            style={{ fontSize: '0.94rem', minWidth: 0, flex: '1 1 0%' }}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="btn btn-sm btn-link text-secondary p-1 text-decoration-none flex-shrink-0"
              aria-label="Clear search"
            >
              <i className="bi bi-x-circle-fill"></i>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="btn btn-sm btn-outline-secondary rounded-pill px-2 py-1 flex-shrink-0"
            style={{ fontSize: '0.72rem', lineHeight: 1 }}
            aria-label="Close search"
          >
            <span className="d-none d-sm-inline">ESC</span>
            <i className="bi bi-x-lg d-inline d-sm-none"></i>
          </button>
        </div>

        {/* Results List — Strict vertical scroll only, zero horizontal overflow */}
        <div
          className="py-2"
          style={{
            flex: '1 1 auto',
            overflowY: 'auto',
            overflowX: 'hidden',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {sections.length === 0 ? (
            <div className="text-center py-4 px-3 text-secondary">
              <i className="bi bi-search fs-2 d-block mb-2 opacity-50"></i>
              <div className="fw-semibold text-body mb-1">No tools found for "{query}"</div>
              <div className="small">Try keywords like "compress", "pdf", "upscale", "qr", or "exif".</div>
            </div>
          ) : (
            sections.map((section) => (
              <div key={section.label} className="mb-2">
                <div
                  className="px-3 py-1 text-secondary fw-semibold text-uppercase d-flex align-items-center gap-2"
                  style={{ fontSize: '0.68rem', letterSpacing: '0.04em' }}
                >
                  <i className={`bi ${section.icon}`}></i>
                  <span>{section.label}</span>
                </div>

                {section.items.map((tool) => {
                  runningIndex += 1;
                  const itemIdx = runningIndex;
                  const isHighlighted = itemIdx === selectedIndex;
                  const isPinned = favorites.includes(tool.id);
                  const isCurrent = activeTab === tool.id;
                  const isPdfSuite = tool.suite === 'pdfman';

                  return (
                    <div
                      key={`${section.label}-${tool.id}`}
                      ref={(el) => {
                        itemRefs.current[itemIdx] = el;
                      }}
                      onMouseEnter={() => setSelectedIndex(itemIdx)}
                      onClick={() => {
                        onSelectTool(tool.id);
                        onClose();
                      }}
                      role="option"
                      aria-selected={isHighlighted}
                      className="d-flex align-items-center justify-content-between gap-2 px-2 px-sm-3 py-2 mx-2 rounded-3"
                      style={{
                        cursor: 'pointer',
                        maxWidth: 'calc(100% - 1rem)',
                        backgroundColor: isHighlighted
                          ? isPdfSuite
                            ? 'rgba(239, 68, 68, 0.12)'
                            : 'rgba(249, 115, 22, 0.12)'
                          : 'transparent',
                      }}
                    >
                      {/* Left: Icon + Constrained Text Column */}
                      <div
                        className="d-flex align-items-center gap-2 gap-sm-3"
                        style={{ minWidth: 0, flex: '1 1 0%' }}
                      >
                        <div
                          className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                          style={{
                            width: '34px',
                            height: '34px',
                            backgroundColor: `${tool.iconColor || '#f97316'}18`,
                            color: tool.iconColor || '#f97316',
                          }}
                        >
                          <i className={`bi ${tool.icon} fs-6`}></i>
                        </div>

                        <div style={{ minWidth: 0, flex: '1 1 0%' }}>
                          <div className="d-flex align-items-center gap-1 flex-nowrap" style={{ minWidth: 0 }}>
                            <span
                              className="fw-semibold text-body text-truncate"
                              style={{ fontSize: '0.86rem' }}
                            >
                              {tool.title}
                            </span>
                            <span
                              className="badge rounded-pill fw-medium flex-shrink-0"
                              style={{
                                fontSize: '0.6rem',
                                padding: '2px 6px',
                                backgroundColor: isPdfSuite
                                  ? 'rgba(239, 68, 68, 0.14)'
                                  : 'rgba(249, 115, 22, 0.14)',
                                color: isPdfSuite ? '#ef4444' : 'var(--primary-orange)',
                              }}
                            >
                              {isPdfSuite ? 'PDFMan' : 'Image'}
                            </span>
                            {isCurrent && (
                              <span
                                className="badge rounded-pill bg-success-subtle text-success flex-shrink-0 d-none d-sm-inline"
                                style={{ fontSize: '0.6rem' }}
                              >
                                Active
                              </span>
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

                      {/* Right: Always-Visible Pin / Unpin Favorite Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(tool.id);
                        }}
                        title={isPinned ? 'Unpin from Favorites' : 'Pin to Favorites'}
                        aria-label={isPinned ? `Unpin ${tool.title}` : `Pin ${tool.title}`}
                        className="btn btn-sm border-0 rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                        style={{
                          width: '34px',
                          height: '34px',
                          color: isPinned ? '#f59e0b' : 'var(--bs-secondary-color)',
                          backgroundColor: isPinned ? 'rgba(245, 158, 11, 0.14)' : 'transparent',
                        }}
                      >
                        <i className={`bi ${isPinned ? 'bi-star-fill' : 'bi-star'}`}></i>
                      </button>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Desktop Keyboard Hints Footer (Hidden on mobile so more tools fit in one view) */}
        <div
          className="px-3 py-2 border-top bg-body-tertiary d-none d-sm-flex align-items-center justify-content-between gap-2 text-secondary flex-shrink-0"
          style={{ fontSize: '0.72rem' }}
        >
          <div className="d-flex align-items-center gap-3">
            <span>
              <kbd className="px-1 py-0 rounded bg-body border text-body">↑</kbd>{' '}
              <kbd className="px-1 py-0 rounded bg-body border text-body">↓</kbd> Navigate
            </span>
            <span>
              <kbd className="px-1 py-0 rounded bg-body border text-body">Enter</kbd> Open
            </span>
            <span>
              <i className="bi bi-star-fill text-warning me-1"></i>Star to pin
            </span>
          </div>
          <span>
            Shortcut: <kbd className="px-1 py-0 rounded bg-body border text-body">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
          </span>
        </div>
      </div>
    </div>
  );
}