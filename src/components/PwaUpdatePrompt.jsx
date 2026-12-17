import React, { useState, useEffect, useRef } from 'react';
import { registerSW } from 'virtual:pwa-register';

let swRegistrationRef = null;

// Optional helper you can attach to a "Check for Updates" button in Footer/Navbar
export async function checkForSnapCatUpdate() {
  if (!swRegistrationRef) {
    return { status: 'unsupported' };
  }
  try {
    await swRegistrationRef.update();
    if (swRegistrationRef.waiting) {
      return { status: 'update-found' };
    }
    return { status: 'up-to-date' };
  } catch {
    return { status: 'error' };
  }
}

export default function PwaUpdatePrompt() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const updateSWRef = useRef(null);

  useEffect(() => {
    let intervalId = null;

    const updateSW = registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        swRegistrationRef = registration;

        // Check for a new deployment every 60 minutes while open
        intervalId = setInterval(() => {
          if (navigator.onLine) {
            registration.update().catch(() => {});
          }
        }, 60 * 60 * 1000);
      },
      onNeedRefresh() {
        setNeedRefresh(true);
      },
      onOfflineReady() {
        setOfflineReady(true);
      },
    });

    updateSWRef.current = updateSW;

    // Also check for updates whenever the user brings the installed app back to foreground
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && navigator.onLine && swRegistrationRef) {
        swRegistrationRef.update().catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (intervalId) clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Auto-hide the one-time "Offline ready" notice after 4 seconds
  useEffect(() => {
    if (!offlineReady) return;
    const timer = setTimeout(() => setOfflineReady(false), 4000);
    return () => clearTimeout(timer);
  }, [offlineReady]);

  const handleUpdateNow = async () => {
    if (!updateSWRef.current) return;
    setIsUpdating(true);
    await updateSWRef.current(true);
  };

  if (!needRefresh && !offlineReady) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="position-fixed bottom-0 end-0 m-3 p-3 rounded-4 shadow-lg border bg-body"
      style={{
        zIndex: 2120,
        maxWidth: '340px',
        width: 'calc(100% - 2rem)',
        borderColor: needRefresh ? 'var(--primary-orange)' : 'var(--bs-border-color)',
      }}
    >
      {needRefresh ? (
        <div className="d-flex flex-column gap-2">
          <div className="d-flex align-items-start justify-content-between gap-2">
            <div className="d-flex align-items-center gap-2">
              <div
                className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                style={{
                  width: '34px',
                  height: '34px',
                  backgroundColor: 'rgba(249, 115, 22, 0.14)',
                  color: 'var(--primary-orange)',
                }}
              >
                <i className="bi bi-arrow-repeat fs-5"></i>
              </div>
              <div>
                <div className="fw-bold text-body small">New SnapCat Update Ready</div>
                <div className="text-secondary" style={{ fontSize: '0.75rem' }}>
                  Reload to get the latest tools and fixes.
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setNeedRefresh(false)}
              className="btn-close"
              aria-label="Dismiss update prompt"
              style={{ fontSize: '0.65rem' }}
            ></button>
          </div>

          <div className="d-flex align-items-center justify-content-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setNeedRefresh(false)}
              className="btn btn-sm btn-outline-secondary rounded-pill px-3"
              style={{ fontSize: '0.76rem' }}
            >
              Later
            </button>
            <button
              type="button"
              disabled={isUpdating}
              onClick={handleUpdateNow}
              className="btn btn-sm btn-snapcat rounded-pill px-3 fw-semibold d-flex align-items-center gap-1"
              style={{ fontSize: '0.76rem' }}
            >
              <i className="bi bi-download"></i>
              <span>{isUpdating ? 'Updating...' : 'Update Now'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="d-flex align-items-center justify-content-between gap-2">
          <div className="d-flex align-items-center gap-2 small text-body">
            <i className="bi bi-wifi-off text-success fs-5"></i>
            <span>SnapCat is cached and ready to work offline!</span>
          </div>
          <button
            type="button"
            onClick={() => setOfflineReady(false)}
            className="btn-close"
            aria-label="Close"
            style={{ fontSize: '0.65rem' }}
          ></button>
        </div>
      )}
    </div>
  );
}