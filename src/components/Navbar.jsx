import React, { useState, useRef, useEffect } from 'react';
import brandLogoDark from '../assets/image/brand_logo_dark.png';
import brandLogoLight from '../assets/image/brand_logo_light.png';
import { TABS } from '../constants/toolConfig';
import InstallAppButton from './InstallAppButton';

export default function Navbar({
  theme,
  onToggleTheme,
  onHomeClick,
  activeTab,
  onSelectTab,
  toolCards = [],
  pdfmanTools = [],
}) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isPdfManContext =
    activeTab === TABS.PDFMAN ||
    (activeTab !== null && activeTab !== TABS.PDF && pdfmanTools.some((t) => t.id === activeTab));

  const currentSuiteList = isPdfManContext
    ? pdfmanTools.filter((t) => t.ready)
    : toolCards;

  const activeTool =
    toolCards.find((t) => t.id === activeTab) ||
    pdfmanTools.find((t) => t.id === activeTab);

  const otherTools = currentSuiteList.filter((t) => t.id !== activeTab);

  return (
    <nav className="navbar navbar-expand-lg border-bottom sticky-top bg-body shadow-sm">
      <div className="container">
        {/* Brand + Suite Switcher */}
        <div className="d-flex align-items-center gap-2 gap-md-3 flex-wrap">
          <a
            className="navbar-brand d-flex align-items-center gap-2 fw-bold mb-0 me-1"
            href="/"
            onClick={(e) => {
              e.preventDefault();
              if (onHomeClick) onHomeClick();
            }}
            style={{ cursor: 'pointer' }}
          >
            <img
              src={theme === 'dark' ? brandLogoDark : brandLogoLight}
              alt="SnapCat Logo"
              className="img-fluid"
              style={{ height: '34px' }}
            />
            <span className="fs-4 text-body">
              Snap<span style={{ color: 'var(--primary-orange)' }}>Cat</span>
            </span>
          </a>

          {/* Primary Suite Tabs: Image Tools vs PDFMan */}
          <div className="d-flex align-items-center gap-1 bg-body-tertiary p-1 rounded-pill border">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                if (onHomeClick) onHomeClick();
              }}
              className={`btn btn-sm rounded-pill px-3 py-1 fw-semibold border-0 ${
                !isPdfManContext ? 'btn-snapcat text-white shadow-sm' : 'text-body'
              }`}
              style={{ fontSize: '0.8rem' }}
            >
              <i className="bi bi-images me-1"></i>Image Tools
            </a>

            <a
              href={`/${TABS.PDFMAN}`}
              onClick={(e) => {
                e.preventDefault();
                onSelectTab(TABS.PDFMAN);
              }}
              className={`btn btn-sm rounded-pill px-3 py-1 fw-semibold border-0 d-flex align-items-center gap-1 ${
                isPdfManContext ? 'btn-danger text-white shadow-sm' : 'text-body'
              }`}
              style={{ fontSize: '0.8rem' }}
            >
              <i className="bi bi-file-earmark-pdf-fill"></i>
              <span>PDFMan</span>
              <span
                className="badge rounded-pill ms-1"
                style={{
                  fontSize: '0.62rem',
                  backgroundColor: isPdfManContext ? 'rgba(255,255,255,0.25)' : 'rgba(239, 68, 68, 0.14)',
                  color: isPdfManContext ? '#ffffff' : '#ef4444',
                }}
              >
                New
              </span>
            </a>
          </div>

          {/* Active Tool Indicator & Switcher Dropdown (shown when inside a specific tool) */}
          {activeTab && activeTab !== TABS.PDFMAN && (
            <div className="d-none d-lg-flex align-items-center gap-1.5 ps-2 border-start" ref={dropdownRef}>
              <span
                className={`badge rounded-pill px-3 py-2 fw-semibold d-flex align-items-center gap-1.5 ${
                  isPdfManContext ? 'bg-danger text-white' : 'btn-snapcat'
                }`}
              >
                <i className={`bi ${activeTool?.icon || 'bi-wrench'}`}></i>
                <span>{activeTool?.title.replace(' IMAGE', '')}</span>
              </span>

              <div className="position-relative">
                <button
                  type="button"
                  onClick={() => setDropdownOpen((prev) => !prev)}
                  className="btn btn-sm btn-outline-secondary rounded-pill px-2.5 py-1.5 d-flex align-items-center gap-1"
                  title="Switch to another tool"
                  aria-expanded={dropdownOpen}
                >
                  <span className="small">Switch</span>
                  <i className={`bi bi-chevron-${dropdownOpen ? 'up' : 'down'} small`}></i>
                </button>

                {dropdownOpen && (
                  <div
                    className="dropdown-menu show shadow-lg border rounded-3 py-2 position-absolute mt-2"
                    style={{
                      minWidth: '230px',
                      zIndex: 1050,
                      backgroundColor: 'var(--app-surface)',
                      borderColor: 'var(--app-border)',
                    }}
                  >
                    <div
                      className="px-3 py-1 text-secondary small fw-semibold text-uppercase"
                      style={{ fontSize: '0.68rem' }}
                    >
                      {isPdfManContext ? 'PDFMan Tools' : 'Image Tools'}
                    </div>
                    {otherTools.map((tool) => (
                      <a
                        key={tool.id}
                        href={`/${tool.id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          onSelectTab(tool.id);
                          setDropdownOpen(false);
                        }}
                        className="dropdown-item d-flex align-items-center gap-2.5 px-3 py-2 small text-body"
                        style={{ cursor: 'pointer' }}
                      >
                        <i className={`bi ${tool.icon}`} style={{ color: tool.iconColor, width: '18px' }}></i>
                        <span>{tool.title}</span>
                      </a>
                    ))}
                    <div className="dropdown-divider my-1"></div>
                    <a
                      href={isPdfManContext ? `/${TABS.PDFMAN}` : '/'}
                      onClick={(e) => {
                        e.preventDefault();
                        if (isPdfManContext) {
                          onSelectTab(TABS.PDFMAN);
                        } else if (onHomeClick) {
                          onHomeClick();
                        }
                        setDropdownOpen(false);
                      }}
                      className="dropdown-item d-flex align-items-center gap-2 px-3 py-1.5 small text-secondary"
                    >
                      <i className="bi bi-grid-fill"></i>
                      <span>{isPdfManContext ? 'All PDFMan Tools' : 'All Image Tools'}</span>
                    </a>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Actions */}
        <div className="d-flex align-items-center gap-2 gap-md-3 ms-auto">
          <InstallAppButton />
          <div className="d-none d-xl-flex align-items-center gap-2 badge bg-success-subtle text-success border border-success-subtle px-3 py-2 rounded-pill">
            <i className="bi bi-shield-lock-fill"></i>
            <span className="fw-medium">100% In-Browser • 0 Bytes Uploaded</span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="btn btn-outline-secondary border-0 rounded-circle d-flex align-items-center justify-content-center p-2"
            title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
            aria-label={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
            style={{ width: '40px', height: '40px' }}
          >
            {theme === 'dark' ? (
              <i className="bi bi-sun-fill text-warning fs-5"></i>
            ) : (
              <i className="bi bi-moon-stars-fill text-secondary fs-5"></i>
            )}
          </button>
        </div>
      </div>
    </nav>
  );
}