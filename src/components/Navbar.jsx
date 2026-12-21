import React, { useState, useRef, useEffect } from 'react';
import brandLogoDark from '../assets/image/brand_logo_dark.png';
import brandLogoLight from '../assets/image/brand_logo_light.png';
import pdfManLogo from '../assets/image/pdfMan_logo.png';
import { TABS } from '../constants/toolConfig';
import InstallAppButton, { InstallAppAlert } from './InstallAppButton';

export default function Navbar({
  theme,
  onToggleTheme,
  onHomeClick,
  activeTab,
  onSelectTab,
  onOpenSearch,
  toolCards = [],
  pdfmanTools = [],
}) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  const isMac =
    typeof navigator !== 'undefined' &&
    /mac|iphone|ipad|ipod/i.test(navigator.userAgent);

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

  const currentBrandLogo = isPdfManContext
    ? pdfManLogo
    : theme === 'dark'
    ? brandLogoDark
    : brandLogoLight;

  const currentSuiteList = isPdfManContext
    ? pdfmanTools.filter((t) => t.ready)
    : toolCards;

  const activeTool =
    toolCards.find((t) => t.id === activeTab) ||
    pdfmanTools.find((t) => t.id === activeTab);

  const otherTools = currentSuiteList.filter((t) => t.id !== activeTab);

  return (
    <>
      <style>{`
        @media (max-width: 575.98px) {
          .snapcat-nav-pill-btn {
            padding: 4px 8px !important;
            font-size: 0.72rem !important;
            line-height: 1.2 !important;
          }
          .snapcat-install-btn {
            padding: 4px 9px !important;
            font-size: 0.72rem !important;
            height: 30px !important;
          }
        }
      `}</style>

      <nav className="navbar border-bottom sticky-top bg-body shadow-sm py-2">
        <div className="container d-flex align-items-center justify-content-between flex-nowrap gap-1 gap-sm-2 gap-md-3 px-2 px-sm-3">
          {/* Left: Brand + Suite Switcher (Single Row, No Overlap) */}
          <div className="d-flex align-items-center flex-nowrap gap-1 gap-sm-2 gap-md-3 flex-shrink-0">
            <a
              className="navbar-brand d-flex align-items-center gap-1 gap-sm-2 fw-bold mb-0 me-0 me-sm-1 text-nowrap flex-shrink-0 py-0"
              href={isPdfManContext ? `/${TABS.PDFMAN}` : '/'}
              onClick={(e) => {
                e.preventDefault();
                if (isPdfManContext) {
                  onSelectTab(TABS.PDFMAN);
                } else if (onHomeClick) {
                  onHomeClick();
                }
              }}
              style={{ cursor: 'pointer' }}
            >
              <img
                src={currentBrandLogo}
                alt={isPdfManContext ? 'PDFMan Logo' : 'SnapCat Logo'}
                className="img-fluid"
                style={{ height: '35px', width: '35px', objectFit: 'contain' }}
              />
              <span className="fs-5 fs-md-4 text-body d-none d-sm-inline">
                {isPdfManContext ? (
                  <>
                    PDF<span className="text-danger">Man</span>
                  </>
                ) : (
                  <>
                    Snap<span style={{ color: 'var(--primary-orange)' }}>Cat</span>
                  </>
                )}
              </span>
            </a>

            {/* Primary Suite Tabs: Image Tools vs PDFMan */}
            <div className="d-flex align-items-center flex-nowrap gap-1 bg-body-tertiary p-1 rounded-pill border flex-shrink-0">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  if (onHomeClick) onHomeClick();
                }}
                className={`btn btn-sm rounded-pill px-2 px-sm-3 py-1 fw-semibold border-0 text-nowrap snapcat-nav-pill-btn ${
                  !isPdfManContext ? 'btn-snapcat text-white shadow-sm' : 'text-body'
                }`}
                style={{ fontSize: '0.74rem' }}
              >
                <i className="bi bi-images me-1 d-none d-sm-inline"></i>
                <span className="d-none d-sm-inline">Image Tools</span>
                <span className="d-inline d-sm-none">Images</span>
              </a>

              <a
                href={`/${TABS.PDFMAN}`}
                onClick={(e) => {
                  e.preventDefault();
                  onSelectTab(TABS.PDFMAN);
                }}
                className={`btn btn-sm rounded-pill px-2 px-sm-3 py-1 fw-semibold border-0 d-flex align-items-center gap-1 text-nowrap snapcat-nav-pill-btn ${
                  isPdfManContext ? 'btn-danger text-white shadow-sm' : 'text-body'
                }`}
                style={{ fontSize: '0.74rem' }}
              >
                <i className="bi bi-file-earmark-pdf-fill d-none d-sm-inline"></i>
                <span>PDFMan</span>
                <span
                  className="badge rounded-pill ms-1 d-none d-md-inline-block"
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

            {/* Active Tool Indicator & Switcher Dropdown (Desktop lg+) */}
            {activeTab && activeTab !== TABS.PDFMAN && (
              <div className="d-none d-lg-flex align-items-center gap-2 ps-2 border-start" ref={dropdownRef}>
                <span
                  className={`badge rounded-pill px-3 py-2 fw-semibold d-flex align-items-center gap-1 ${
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
                    className="btn btn-sm btn-outline-secondary rounded-pill px-3 py-1 d-flex align-items-center gap-1"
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
                     {otherTools.slice(0, 10).map((tool) => (
                        <a
                          key={tool.id}
                          href={`/${tool.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            onSelectTab(tool.id);
                            setDropdownOpen(false);
                          }}
                          className="dropdown-item d-flex align-items-center gap-2 px-3 py-2 small text-body"
                          style={{ cursor: 'pointer' }}
                        >
                          {tool.iconImg ? (
                            <img
                              src={tool.iconImg}
                              alt=""
                              style={{ width: '18px', height: '18px', objectFit: 'contain', flexShrink: 0 }}
                            />
                          ) : (
                            <i className={`bi ${tool.icon}`} style={{ color: tool.iconColor, width: '18px' }}></i>
                          )}
                          <span>{tool.title}</span>
                        </a>
                      ))}
                      <div className="border-top mt-1 pt-1">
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
                          className="dropdown-item d-flex align-items-center justify-content-center gap-2 px-3 py-2 small fw-semibold"
                          style={{ color: isPdfManContext ? '#ef4444' : 'var(--primary-orange)' }}
                        >
                          <i className="bi bi-grid-fill"></i>
                          <span>{isPdfManContext ? 'Show All PDFMan Tools' : 'Show All Image Tools'}</span>
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Actions: Search + Install App + Privacy Badge + Theme Toggle */}
          <div className="d-flex align-items-center flex-nowrap gap-1 gap-sm-2 flex-shrink-0">
            {onOpenSearch && (
              <button
                type="button"
                onClick={onOpenSearch}
                title={`Search tools (${isMac ? '⌘K' : 'Ctrl+K'})`}
                aria-label="Search tools"
                className={`btn btn-sm btn-outline-secondary rounded-pill align-items-center justify-content-center gap-2 px-2 px-md-3 flex-shrink-0 ${
                  activeTab === null ? 'd-none d-md-flex' : 'd-flex'
                }`}
                style={{
                  height: '30px',
                  minWidth: '30px',
                  fontSize: '0.76rem',
                  borderColor: 'var(--bs-border-color)',
                }}
              >
                <i className="bi bi-search"></i>
                <span className="d-none d-md-inline text-secondary">Search...</span>
                <kbd
                  className="d-none d-md-inline px-1 py-0 rounded bg-body-tertiary border text-secondary"
                  style={{ fontSize: '0.66rem' }}
                >
                  {isMac ? '⌘K' : 'Ctrl K'}
                </kbd>
              </button>
            )}

            <InstallAppButton />

            <div className="d-none d-xl-flex align-items-center gap-2 badge bg-success-subtle text-success border border-success-subtle px-3 py-2 rounded-pill">
              <i className="bi bi-shield-lock-fill"></i>
              <span className="fw-medium">100% In-Browser • 0 Bytes Uploaded</span>
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              className="btn btn-outline-secondary border-0 rounded-circle d-flex align-items-center justify-content-center p-1 flex-shrink-0"
              title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
              aria-label={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
              style={{ width: '30px', height: '30px' }}
            >
              {theme === 'dark' ? (
                <i className="bi bi-sun-fill text-warning fs-6"></i>
              ) : (
                <i className="bi bi-moon-stars-fill text-secondary fs-6"></i>
              )}
            </button>
          </div>
        </div>
      </nav>

      <InstallAppAlert />
    </>
  );
}