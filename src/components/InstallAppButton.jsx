import React, { useState, useEffect } from 'react';

export default function InstallAppButton() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [showIosHint, setShowIosHint] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) {
      setIsInstalled(true);
      return;
    }

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
      }
    } else if (isIos) {
      setShowIosHint((prev) => !prev);
    }
  };

  if (!deferredPrompt && !isIos) return null;

  return (
    <div className="position-relative d-inline-block flex-shrink-0">
      <button
        type="button"
        onClick={handleInstallClick}
        title="Install SnapCat App"
        aria-label="Install SnapCat App"
        className="btn btn-sm btn-snapcat rounded-pill px-2 px-sm-3 py-1 fw-semibold d-flex align-items-center justify-content-center gap-1 text-nowrap"
        style={{ fontSize: '0.75rem', minWidth: '32px', height: '32px' }}
      >
        <i className="bi bi-download">&nbsp;install</i>
        <span className="d-none d-sm-inline">Install App</span>
      </button>

      {showIosHint && (
        <div
          className="position-absolute end-0 mt-2 p-3 rounded-4 bg-body border shadow-lg small"
          style={{ width: '250px', zIndex: 1050 }}
        >
          <div className="fw-bold text-body mb-1">Install SnapCat on iPhone / iPad:</div>
          <ol className="ps-3 mb-0 text-secondary">
            <li>Tap the <strong>Share</strong> icon (<i className="bi bi-box-arrow-up"></i>) in Safari.</li>
            <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
          </ol>
        </div>
      )}
    </div>
  );
}