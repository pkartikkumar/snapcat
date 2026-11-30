import React, { useState } from 'react';
import { PDFMAN_CATEGORIES, PDFMAN_TOOLS } from '../constants/pdfmanTools';

export default function PdfManHub({ onSelectTool }) {
  const [selectedCategory, setSelectedCategory] = useState('all');

  const filteredTools =
    selectedCategory === 'all'
      ? PDFMAN_TOOLS
      : PDFMAN_TOOLS.filter((tool) => tool.category === selectedCategory);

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
        {filteredTools.map((tool) => (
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
              {tool.badge && tool.ready && (
                <span
                  className="badge position-absolute top-0 end-0 m-3 px-2.5 py-1 rounded-pill"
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
                  className="badge position-absolute top-0 end-0 m-3 px-2.5 py-1 rounded-pill bg-body-secondary text-secondary"
                  style={{ fontSize: '0.7rem' }}
                >
                  Next Up
                </span>
              )}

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
        ))}
      </div>
    </div>
  );
}