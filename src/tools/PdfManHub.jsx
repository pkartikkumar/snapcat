import React, { useState, useMemo } from 'react';
import { PDFMAN_CATEGORIES, PDFMAN_TOOLS } from '../constants/pdfmanTools';

export default function PdfManHub({
  onSelectTool,
  favorites = [],
  onToggleFavorite,
}) {
  const [selectedCategory, setSelectedCategory] = useState('all');

  const filteredTools =
    selectedCategory === 'all'
      ? PDFMAN_TOOLS
      : PDFMAN_TOOLS.filter((tool) => tool.category === selectedCategory);

  const pinnedPdfTools = useMemo(
    () =>
      favorites
        .map((id) => PDFMAN_TOOLS.find((t) => t.id === id && t.ready))
        .filter(Boolean),
    [favorites]
  );

  return (
    <div>
      {/* Hero Banner */}
      <div className="text-center mb-4">
        <span
          className="badge rounded-pill px-3 py-1.5 mb-2"
          style={{
            backgroundColor: 'rgba(239, 68, 68, 0.12)',
            color: '#ef4444',
            fontWeight: 600,
          }}
        >
          PDFMan Suite • 100% Client-Side Privacy
        </span>
        <h1 className="fw-bolder mb-2 text-body display-6">
          Every tool you need to work with <span style={{ color: '#ef4444' }}>PDFs in one place</span>
        </h1>
        <p className="text-secondary mx-auto mb-4" style={{ maxWidth: '700px' }}>
          Merge, split, compress, convert PDF to Word, Excel, PowerPoint, Text, and Images—all 100% free and processed directly in your browser with zero file uploads.
        </p>

        {/* Pinned PDF Favorites Strip */}
        {pinnedPdfTools.length > 0 && (
          <div className="mb-4 p-3 rounded-4 bg-body border shadow-sm text-start">
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span className="small fw-bold text-body d-flex align-items-center gap-2">
                <i className="bi bi-star-fill text-warning"></i>
                <span>Pinned PDF Favorites</span>
              </span>
              <span className="text-secondary" style={{ fontSize: '0.72rem' }}>
                Saved locally on your device
              </span>
            </div>

            <div className="d-flex flex-wrap gap-2">
              {pinnedPdfTools.map((tool) => (
                <div
                  key={tool.id}
                  className="d-inline-flex align-items-center rounded-pill border bg-body-tertiary pe-1"
                >
                  <a
                    href={`/${tool.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      onSelectTool(tool.id);
                    }}
                    className="d-inline-flex align-items-center gap-2 px-3 py-1 text-decoration-none text-body small fw-semibold"
                  >
                    <i
                      className={`bi ${tool.icon}`}
                      style={{ color: tool.iconColor || '#ef4444' }}
                    ></i>
                    <span>{tool.title}</span>
                  </a>
                  {onToggleFavorite && (
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(tool.id)}
                      title={`Unpin ${tool.title}`}
                      aria-label={`Unpin ${tool.title}`}
                      className="btn btn-sm border-0 rounded-circle text-secondary p-0 d-inline-flex align-items-center justify-content-center"
                      style={{ width: '24px', height: '24px' }}
                    >
                      <i className="bi bi-x"></i>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Category Filter Pills (iLovePDF style) */}
        <div className="d-flex flex-wrap justify-content-center gap-2 mb-4">
          {PDFMAN_CATEGORIES.map((cat) => {
            const isActive = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`btn btn-sm rounded-pill px-3 py-1.5 fw-semibold ${
                  isActive ? 'btn-dark' : 'btn-outline-secondary'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* PDF Tools Grid */}
      <div className="row g-4">
        {filteredTools.map((tool) => {
          const isPinned = favorites.includes(tool.id);
          return (
            <div key={tool.id} className="col-12 col-sm-6 col-lg-4">
              <a
                href={`/${tool.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  if (tool.ready) {
                    onSelectTool(tool.id);
                  }
                }}
                className={`card h-100 border-0 bg-body shadow-sm rounded-4 p-4 tool-card position-relative text-decoration-none ${
                  !tool.ready ? 'opacity-75' : ''
                }`}
                style={{
                  cursor: tool.ready ? 'pointer' : 'default',
                  border: '1px solid var(--bs-border-color-translucent)',
                }}
              >
                {/* Top-Right: Badge + Pin Star */}
                <div className="position-absolute top-0 end-0 m-3 d-flex align-items-center gap-1">
                  {tool.badge && tool.ready && (
                    <span
                      className="badge px-2.5 py-1 rounded-pill"
                      style={{
                        backgroundColor: 'rgba(239, 68, 68, 0.12)',
                        color: '#ef4444',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                      }}
                    >
                      {tool.badge}
                    </span>
                  )}

                  {!tool.ready && (
                    <span
                      className="badge px-2.5 py-1 rounded-pill bg-body-secondary text-secondary"
                      style={{ fontSize: '0.7rem' }}
                    >
                      Next Up
                    </span>
                  )}

                  {tool.ready && onToggleFavorite && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onToggleFavorite(tool.id);
                      }}
                      title={isPinned ? 'Unpin from Favorites' : 'Pin to Favorites'}
                      aria-label={isPinned ? `Unpin ${tool.title}` : `Pin ${tool.title}`}
                      className="btn btn-sm border-0 rounded-circle p-0 d-inline-flex align-items-center justify-content-center"
                      style={{
                        width: '28px',
                        height: '28px',
                        color: isPinned ? '#f59e0b' : 'var(--bs-secondary-color)',
                        backgroundColor: isPinned ? 'rgba(245, 158, 11, 0.14)' : 'transparent',
                      }}
                    >
                      <i className={`bi ${isPinned ? 'bi-star-fill' : 'bi-star'} small`}></i>
                    </button>
                  )}
                </div>

                <div
                  className="rounded-3 d-inline-flex align-items-center justify-content-center mb-3"
                  style={{
                    width: '54px',
                    height: '54px',
                    backgroundColor: `${tool.iconColor}15`,
                    color: tool.iconColor,
                  }}
                >
                  <i className={`bi ${tool.icon} fs-3`}></i>
                </div>

                <h2 className="h5 fw-bold mb-2 text-body">{tool.title}</h2>
                <p className="text-secondary small mb-0 flex-grow-1">{tool.desc}</p>
              </a>
            </div>
          );
        })}
      </div>
    </div>
  );
}