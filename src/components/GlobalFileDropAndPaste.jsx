import React, { useState, useEffect, useRef } from 'react';

// Check if a File matches an <input accept="..."> attribute
function fileMatchesAccept(file, acceptAttr) {
  if (!acceptAttr || acceptAttr.trim() === '' || acceptAttr.includes('*/*')) return true;

  const rules = acceptAttr
    .split(',')
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean);

  const fileType = (file.type || '').toLowerCase();
  const fileName = (file.name || '').toLowerCase();

  return rules.some((rule) => {
    if (rule.startsWith('.')) {
      return fileName.endsWith(rule);
    }
    if (rule.endsWith('/*')) {
      const baseMime = rule.slice(0, -1);
      return fileType.startsWith(baseMime);
    }
    return fileType === rule;
  });
}

// Find the primary active file input inside <main> and dispatch a synthetic change event
export function injectFilesIntoActiveTool(incomingFiles) {
  if (!incomingFiles || incomingFiles.length === 0) return { ok: false, reason: 'no-files' };

  const container = document.querySelector('main') || document.body;
  const inputs = Array.from(container.querySelectorAll('input[type="file"]')).filter(
    (el) => !el.disabled
  );

  if (inputs.length === 0) {
    return { ok: false, reason: 'no-input' };
  }

  let targetInput =
    inputs.find((inp) =>
      incomingFiles.some((f) => fileMatchesAccept(f, inp.getAttribute('accept')))
    ) || inputs[0];

  const acceptAttr = targetInput.getAttribute('accept');
  let validFiles = incomingFiles.filter((f) => fileMatchesAccept(f, acceptAttr));

  if (validFiles.length === 0) {
    return { ok: false, reason: 'wrong-type', accept: acceptAttr };
  }

  if (!targetInput.multiple) {
    validFiles = [validFiles[0]];
  }

  const dt = new DataTransfer();
  validFiles.forEach((f) => dt.items.add(f));
  targetInput.files = dt.files;

  targetInput.dispatchEvent(new Event('change', { bubbles: true }));
  return { ok: true, count: validFiles.length };
}

// Waits for a lazy-loaded tool's <input type="file"> to appear, then injects files automatically
export function injectFilesWhenReady(incomingFiles, { timeoutMs = 8000 } = {}) {
  return new Promise((resolve) => {
    const firstTry = injectFilesIntoActiveTool(incomingFiles);
    if (firstTry.ok || firstTry.reason === 'wrong-type') {
      resolve(firstTry);
      return;
    }

    let settled = false;
    const targetNode = document.querySelector('main') || document.body;

    const cleanup = (observer, timer) => {
      if (observer) observer.disconnect();
      if (timer) clearTimeout(timer);
    };

    const observer = new MutationObserver(() => {
      if (settled) return;
      const hasInput = targetNode.querySelector('input[type="file"]:not(:disabled)');
      if (!hasInput) return;

      // Small frame delay so React finishes attaching onChange listeners
      setTimeout(() => {
        if (settled) return;
        const res = injectFilesIntoActiveTool(incomingFiles);
        if (res.ok || res.reason === 'wrong-type') {
          settled = true;
          cleanup(observer, timer);
          resolve(res);
        }
      }, 60);
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup(observer, null);
      resolve({ ok: false, reason: 'timeout' });
    }, timeoutMs);

    observer.observe(targetNode, { childList: true, subtree: true });
  });
}

export default function GlobalFileDropAndPaste({ activeTab }) {
  const [isDragging, setIsDragging] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);
  const dragDepthRef = useRef(0);
  const toastTimerRef = useRef(null);

  const showToast = (text, type = 'success') => {
    setToastMsg({ text, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2600);
  };

  useEffect(() => {
    if (!activeTab) {
      setIsDragging(false);
      dragDepthRef.current = 0;
      return;
    }

    const hasFiles = (dt) => dt && Array.from(dt.types || []).includes('Files');

    const handleDragEnter = (e) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDragging(true);
    };

    const handleDragOver = (e) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    };

    const handleDragLeave = (e) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDragging(false);
      }
    };

    const handleDrop = (e) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDragging(false);

      const files = Array.from(e.dataTransfer.files || []);
      if (files.length === 0) return;

      const res = injectFilesIntoActiveTool(files);
      if (res.ok) {
        showToast(
          `Loaded ${res.count} file${res.count > 1 ? 's' : ''} via Drag & Drop`,
          'success'
        );
      } else if (res.reason === 'wrong-type') {
        showToast('File format not supported by this tool.', 'warning');
      }
    };

    const handlePaste = (e) => {
      const activeEl = document.activeElement;
      const isTextTyping =
        activeEl &&
        ((activeEl.tagName === 'INPUT' &&
          !['file', 'checkbox', 'radio', 'range', 'color', 'button', 'submit'].includes(
            activeEl.type
          )) ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.isContentEditable);

      if (isTextTyping) return;

      const clipboardItems = Array.from(e.clipboardData?.items || []);
      const pastedFiles = [];

      clipboardItems.forEach((item, idx) => {
        if (item.kind === 'file') {
          const rawFile = item.getAsFile();
          if (rawFile) {
            if (!rawFile.name || rawFile.name === 'image.png') {
              const ext = (rawFile.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
              const namedFile = new File(
                [rawFile],
                `pasted-clip-${Date.now()}-${idx + 1}.${ext}`,
                { type: rawFile.type }
              );
              pastedFiles.push(namedFile);
            } else {
              pastedFiles.push(rawFile);
            }
          }
        }
      });

      if (pastedFiles.length === 0) return;

      e.preventDefault();
      const res = injectFilesIntoActiveTool(pastedFiles);
      if (res.ok) {
        showToast(
          `Pasted ${res.count} file${res.count > 1 ? 's' : ''} from clipboard`,
          'success'
        );
      } else if (res.reason === 'wrong-type') {
        showToast('Pasted file format is not accepted by this tool.', 'warning');
      }
    };

    window.addEventListener('dragenter', handleDragEnter);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', handleDrop);
    window.addEventListener('paste', handlePaste);

    return () => {
      window.removeEventListener('dragenter', handleDragEnter);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', handleDrop);
      window.removeEventListener('paste', handlePaste);
    };
  }, [activeTab]);

  return (
    <>
      {isDragging && (
        <div
          className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-4"
          style={{
            backgroundColor: 'rgba(15, 23, 42, 0.78)',
            backdropFilter: 'blur(4px)',
            zIndex: 2000,
            pointerEvents: 'none',
          }}
        >
          <div
            className="rounded-4 p-5 text-center text-white shadow-lg"
            style={{
              border: '3px dashed var(--primary-orange)',
              backgroundColor: 'rgba(30, 41, 59, 0.92)',
              maxWidth: '460px',
            }}
          >
            <i
              className="bi bi-cloud-arrow-down-fill display-3 mb-2 d-block"
              style={{ color: 'var(--primary-orange)' }}
            ></i>
            <h2 className="h4 fw-bold mb-1">Drop Files Anywhere to Open</h2>
            <p className="small text-light opacity-75 mb-0">
              100% local in-browser processing — zero server uploads
            </p>
          </div>
        </div>
      )}

      {toastMsg && (
        <div
          className="position-fixed bottom-0 start-50 translate-middle-x mb-4 px-4 py-2 rounded-pill shadow-lg d-flex align-items-center gap-2 small fw-semibold"
          style={{
            zIndex: 2050,
            backgroundColor: toastMsg.type === 'warning' ? '#f59e0b' : '#0f172a',
            color: toastMsg.type === 'warning' ? '#0f172a' : '#ffffff',
            border: '1px solid rgba(255,255,255,0.15)',
          }}
        >
          <i
            className={`bi ${
              toastMsg.type === 'warning'
                ? 'bi-exclamation-triangle-fill'
                : 'bi-clipboard-check-fill text-success'
            }`}
          ></i>
          <span>{toastMsg.text}</span>
        </div>
      )}
    </>
  );
}