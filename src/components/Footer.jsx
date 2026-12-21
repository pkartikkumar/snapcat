import React, { useState } from 'react';
import brandLogoDark from '../assets/image/brand_logo_dark.png';
import brandLogoLight from '../assets/image/brand_logo_light.png';
import pdfManLogo from '../assets/image/pdfMan_logo.png';
import donateQR from '../assets/image/donateQR.png';
import { TABS } from '../constants/toolConfig';
import { checkForSnapCatUpdate } from './PwaUpdatePrompt';

export default function Footer({ theme, activeTab = null, pdfmanTools = [] }) {
  const [showDonateModal, setShowDonateModal] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const isPdfManContext =
    activeTab === TABS.PDFMAN ||
    (activeTab !== null && activeTab !== TABS.PDF && pdfmanTools.some((t) => t.id === activeTab));

  const handleManualCheck = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const res = await checkForSnapCatUpdate();
      if (res.status === 'up-to-date') {
        alert('You are already on the latest version of SnapCat!');
      } else if (res.status === 'unsupported') {
        alert('Automatic updates are active once SnapCat is running in production.');
      } else if (res.status === 'error') {
        alert('Could not check for updates right now. Please check your internet connection.');
      }
      // If res.status === 'update-found', PwaUpdatePrompt automatically pops up the "Update Now" banner.
    } finally {
      setCheckingUpdate(false);
    }
  };

  const currentBrandLogo = isPdfManContext
    ? pdfManLogo
    : theme === 'dark'
    ? brandLogoDark
    : brandLogoLight;

  const brandName = isPdfManContext ? 'PDFMan' : 'SnapCat';

  return (
    <>
      <footer className="border-top py-4 mt-auto bg-body">
        <div className="container">
          <div className="d-flex flex-column flex-md-row align-items-center justify-content-between gap-3 text-secondary small">
            {/* Brand Logo & Tagline */}
            <div className="d-flex align-items-center gap-2 text-center text-md-start">
              <img
                src={currentBrandLogo}
                alt={`${brandName} Logo`}
                className="img-fluid"
                style={{ height: '32px', width: '32px', objectFit: 'contain' }}
              />
              <span className="fw-semibold text-body">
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
              <span>
                {isPdfManContext
                  ? '— Fast, Free & Private PDF Suite by SnapCat'
                  : '— Fast, Free & Private Image & PDF Suite'}
              </span>
            </div>

            {/* Privacy Badges, Update Check & Donate Button */}
            <div className="d-flex flex-wrap align-items-center justify-content-center justify-content-md-end gap-2 gap-sm-3">
              <span>
                <i className="bi bi-shield-check text-success me-1"></i>
                Files never leave your browser
              </span>
              <span className="d-none d-sm-inline">•</span>
              <span>Zero server storage</span>
              <span className="d-none d-sm-inline">•</span>

              <button
                type="button"
                onClick={handleManualCheck}
                disabled={checkingUpdate}
                className="btn btn-sm btn-outline-secondary rounded-pill px-3 py-1 d-flex align-items-center gap-1 fw-semibold"
                style={{ fontSize: '0.8rem' }}
                title="Check for SnapCat app updates"
              >
                <i className="bi bi-arrow-repeat"></i>
                <span>{checkingUpdate ? 'Checking...' : 'Check Updates'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowDonateModal(true)}
                className="btn btn-sm btn-outline-warning rounded-pill px-3 py-1 d-flex align-items-center gap-1 fw-semibold"
                style={{ fontSize: '0.8rem' }}
              >
                <i className="bi bi-heart-fill text-danger"></i>
                <span>Donate</span>
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Donate Modal Popup */}
      {showDonateModal && (
        <div
          className="modal fade show d-block"
          tabIndex="-1"
          style={{
            backgroundColor: 'rgba(0, 0, 0, 0.65)',
            backdropFilter: 'blur(4px)',
            zIndex: 1060,
          }}
          onClick={() => setShowDonateModal(false)}
        >
          <div
            className="modal-dialog modal-dialog-centered"
            style={{ maxWidth: '420px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-content border-0 shadow-lg rounded-4 bg-body overflow-hidden position-relative">
              <button
                type="button"
                className="btn-close position-absolute top-0 end-0 m-3"
                onClick={() => setShowDonateModal(false)}
                aria-label="Close"
                style={{ zIndex: 10 }}
              ></button>

              <div className="text-center pt-4 pb-2 px-4">
                <img
                  src={currentBrandLogo}
                  alt={`${brandName} Logo`}
                  className="img-fluid mb-2"
                  style={{ height: '54px', objectFit: 'contain' }}
                />
                <h5 className="modal-title fw-bold text-body mb-1">Support {brandName}</h5>
                <p className="text-secondary small mb-0">
                  Fast, 100% free &amp; running right in your browser. If {brandName} helped your workflow, consider scanning to support maintenance!
                </p>
              </div>

              <div className="modal-body px-4 py-3">
                <div className="d-flex flex-column gap-3">
                  <div className="p-3 rounded-3 border bg-body-tertiary text-center">
                    <span className="small fw-semibold text-body d-block mb-2">
                      <i className="bi bi-qr-code text-primary me-1"></i>
                      Scan to Pay via Any UPI App
                    </span>

                    <div
                      className="bg-white p-2 rounded-3 d-inline-flex align-items-center justify-content-center shadow-sm border mx-auto mb-2"
                      style={{ width: '180px', height: '180px' }}
                    >
                      <img
                        src={donateQR}
                        alt="UPI Scan QR"
                        className="img-fluid rounded"
                        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      />
                    </div>
                    <small className="text-secondary d-block" style={{ fontSize: '0.75rem' }}>
                      GPay • PhonePe • Paytm • BHIM
                    </small>
                  </div>
                </div>
              </div>

              <div className="modal-footer border-0 pt-0 pb-4 px-4 justify-content-center">
                <span className="text-secondary small">
                  Thank you for supporting private client-side software! ❤️
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}