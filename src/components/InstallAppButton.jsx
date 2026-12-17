import React, { useState, useEffect } from 'react';

// Shared module state so Navbar button and Browser Alert stay in sync
let sharedPrompt = null;
let sharedInstalled = false;
const listeners = new Set();

const notifyListeners = () => {
  listeners.forEach((fn) => fn());
};

if (typeof window !== 'undefined') {
  sharedInstalled =
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean(window.navigator.standalone);

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    sharedPrompt = e;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    sharedInstalled = true;
    sharedPrompt = null;
    notifyListeners();
  });
}

export function usePwaInstall() {
  const [, forceUpdate] = useState(0);

  useEffect(() => {
    const update = () => forceUpdate((n) => n + 1);
    listeners.add(update);
    return () => listeners.delete(update);
  }, []);

  const isIos =
    typeof window !== 'undefined' &&
    /iphone|ipad|ipod/i.test(window.navigator.userAgent);

  const handleInstallClick = async () => {
    if (sharedPrompt) {
      sharedPrompt.prompt();
      const { outcome } = await sharedPrompt.userChoice;
      if (outcome === 'accepted') {
        sharedPrompt = null;
        sharedInstalled = true;
        notifyListeners();
      }
      return;
    }

    if (sharedInstalled) {
      window.alert(
        'SnapCat App is already installed on your device!\n\nYou can launch it anytime from your Home Screen, App Drawer, or Desktop.'
      );
      return;
    }

    if (isIos) {
      window.alert(
        'Install SnapCat on iPhone / iPad:\n\n1. Tap the Share button in Safari.\n2. Scroll down and tap "Add to Home Screen".'
      );
      return;
    }

    window.alert(
      'Install SnapCat App:\n\n• Chrome / Edge / Brave: Click the Install icon in the address bar, or open browser menu (⋮) → "Install SnapCat" / "Add to Home Screen".\n• Already installed? Open SnapCat directly from your Desktop or Home Screen.'
    );
  };

  return {
    isInstalled: sharedInstalled,
    canPrompt: Boolean(sharedPrompt),
    handleInstallClick,
  };
}

export default function InstallAppButton() {
  const { isInstalled, handleInstallClick } = usePwaInstall();

  return (
    <div className="position-relative d-inline-block flex-shrink-0">
      <button
        type="button"
        onClick={handleInstallClick}
        title={isInstalled ? 'SnapCat App Installed' : 'Install SnapCat App'}
        aria-label={isInstalled ? 'SnapCat App Installed' : 'Install SnapCat App'}
        className="btn btn-sm btn-snapcat snapcat-install-btn rounded-pill px-2 px-sm-3 py-1 fw-semibold d-flex align-items-center justify-content-center gap-1 text-nowrap"
        style={{ fontSize: '0.74rem', height: '32px' }}
      >
        <i className={`bi ${isInstalled ? 'bi-check-circle-fill' : 'bi-download'}`}></i>
        <span>Get App</span>
      </button>
    </div>
  );
}

export function InstallAppAlert() {
  const { isInstalled, handleInstallClick } = usePwaInstall();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('snapcat_install_alert_dismissed') === '1';
    } catch {
      return false;
    }
  });

  // Only hide the top banner if running inside the installed standalone app or dismissed by user
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      Boolean(window.navigator.standalone));

  if (isStandalone || dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem('snapcat_install_alert_dismissed', '1');
    } catch {
      // Ignore storage restrictions
    }
  };

  return (
    <div
      role="alert"
      className="alert alert-dismissible fade show mb-0 py-2 px-3 rounded-0 border-0 border-bottom d-flex align-items-center justify-content-center gap-2 flex-wrap small"
      style={{
        backgroundColor: 'rgba(249, 115, 22, 0.1)',
        color: 'var(--bs-body-color)',
      }}
    >
      <div className="d-flex align-items-center gap-2">
        <i className="bi bi-phone-fill" style={{ color: 'var(--primary-orange)' }}></i>
        <span>
          {isInstalled
            ? 'SnapCat is installed — launch it anytime from your Home Screen or Desktop!'
            : 'Install SnapCat on your phone or PC for faster offline access — 100% free & private.'}
        </span>
      </div>

      <button
        type="button"
        onClick={handleInstallClick}
        className="btn btn-sm btn-snapcat rounded-pill px-3 py-0 fw-semibold"
        style={{ fontSize: '0.75rem', height: '26px' }}
      >
        Install Now
      </button>

      <button
        type="button"
        onClick={handleDismiss}
        className="btn-close position-static p-1 ms-1"
        aria-label="Close install alert"
        style={{ fontSize: '0.65rem' }}
      ></button>
    </div>
  );
}