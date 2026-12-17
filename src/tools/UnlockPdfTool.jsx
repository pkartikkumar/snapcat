import React, { useState, useEffect, useRef } from 'react';
import { PDFDocument } from '@cantoo/pdf-lib';

const INDIAN_DOC_HINTS = [
  {
    doc: 'e-Aadhaar (UIDAI)',
    format: 'First 4 letters of name in CAPITAL + Year of Birth (YYYY)',
    example: 'RAVI1995',
    note: 'Skip spaces if your name has initials (use the first 4 letters as printed on the letter).',
  },
  {
    doc: 'e-PAN (NSDL / UTIITSL / Income Tax)',
    format: 'Full Date of Birth in DDMMYYYY format',
    example: '15081996',
    note: 'For companies or firms, use the Date of Incorporation in DDMMYYYY format.',
  },
  {
    doc: 'ITR-V / AIS / TIS / Form 26AS',
    format: 'PAN in lowercase + DOB (DDMMYYYY) — or DOB only for Form 26AS',
    example: 'abcde1234f15081996',
    note: 'AIS/TIS and ITR-V typically use lowercase PAN followed immediately by DDMMYYYY.',
  },
  {
    doc: 'HDFC Bank Statement / Credit Card',
    format: 'Customer ID — or First 4 letters of name + DDMM',
    example: '12345678 / RAVI1508',
    note: 'Savings statements usually use Customer ID; credit card bills often use Name + DDMM.',
  },
  {
    doc: 'SBI / ICICI / Axis / Kotak Statements',
    format: 'First 4 letters of name + DDMM — or Last 5 digits of mobile + DDMMYY',
    example: 'ravi1508 / 98765150896',
    note: 'Check the email body where the PDF was attached—banks always list the exact rule there.',
  },
  {
    doc: 'Mutual Fund CAS (CAMS / KFintech) & LIC',
    format: 'Custom password set during request, PAN (CAPS), or Policy Number',
    example: 'ABCDE1234F',
    note: 'NSDL/CDSL e-CAS statements typically use your PAN in uppercase.',
  },
];

const formatBytes = (bytes) => {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const getUnlockedFilename = (originalName) => {
  const base = originalName.replace(/\.pdf$/i, '');
  return `${base}-unlocked.pdf`;
};

// Saves a decrypted PDFDocument cleanly and verifies the output has zero encryption flags
async function saveVerifiedUnlockedPdf(loadedDoc) {
  let outBytes = await loadedDoc.save();

  // Verify the saved output is truly unencrypted; if an /Encrypt dictionary lingered, rebuild cleanly
  const checkDoc = await PDFDocument.load(outBytes, { ignoreEncryption: true });
  if (checkDoc.isEncrypted) {
    const cleanDoc = await PDFDocument.create();
    const pages = await cleanDoc.copyPages(loadedDoc, loadedDoc.getPageIndices());
    pages.forEach((page) => cleanDoc.addPage(page));

    const title = loadedDoc.getTitle();
    const author = loadedDoc.getAuthor();
    const subject = loadedDoc.getSubject();
    if (title) cleanDoc.setTitle(title);
    if (author) cleanDoc.setAuthor(author);
    if (subject) cleanDoc.setSubject(subject);

    outBytes = await cleanDoc.save();
  }

  return outBytes;
}

export default function UnlockPdfTool() {
  const [file, setFile] = useState(null);
  const [rawBytes, setRawBytes] = useState(null);
  // status: 'idle' | 'analyzing' | 'already-unlocked' | 'auto-unlocked' | 'needs-password' | 'unlocking' | 'unlocked' | 'error'
  const [status, setStatus] = useState('idle');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showHints, setShowHints] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pageCount, setPageCount] = useState(0);
  const [unlockedResult, setUnlockedResult] = useState(null); // { url, size, filename }

  const fileInputRef = useRef(null);
  const passwordInputRef = useRef(null);

  // Clean up object URLs on change/unmount
  useEffect(() => {
    return () => {
      if (unlockedResult?.url) {
        URL.revokeObjectURL(unlockedResult.url);
      }
    };
  }, [unlockedResult]);

  // Focus password input automatically when a password-locked PDF is detected
  useEffect(() => {
    if (status === 'needs-password') {
      const t = setTimeout(() => passwordInputRef.current?.focus(), 40);
      return () => clearTimeout(t);
    }
  }, [status]);

  const resetTool = () => {
    if (unlockedResult?.url) {
      URL.revokeObjectURL(unlockedResult.url);
    }
    setFile(null);
    setRawBytes(null);
    setStatus('idle');
    setPassword('');
    setShowPassword(false);
    setShowHints(false);
    setErrorMsg('');
    setPageCount(0);
    setUnlockedResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const inspectPdfFile = async (selectedFile) => {
    if (!selectedFile) return;

    const isPdf =
      selectedFile.type === 'application/pdf' ||
      selectedFile.name.toLowerCase().endsWith('.pdf');

    if (!isPdf) {
      setErrorMsg('Please select a valid PDF (.pdf) file.');
      setStatus('error');
      return;
    }

    if (unlockedResult?.url) {
      URL.revokeObjectURL(unlockedResult.url);
    }

    setFile(selectedFile);
    setPassword('');
    setErrorMsg('');
    setUnlockedResult(null);
    setShowHints(false);
    setStatus('analyzing');

    try {
      const buffer = await selectedFile.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      setRawBytes(bytes);

      // Step 1: Probe encryption metadata without decrypting
      const probeDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });

      if (!probeDoc.isEncrypted) {
        setPageCount(probeDoc.getPageCount());
        setStatus('already-unlocked');
        return;
      }

      // Step 2: Encrypted — try empty user password to detect Owner / Permission-only locks
      try {
        const permUnlockedDoc = await PDFDocument.load(bytes, { password: '' });
        const cleanBytes = await saveVerifiedUnlockedPdf(permUnlockedDoc);
        const blob = new Blob([cleanBytes], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);

        setPageCount(permUnlockedDoc.getPageCount());
        setUnlockedResult({
          url,
          size: cleanBytes.byteLength,
          filename: getUnlockedFilename(selectedFile.name),
        });
        setStatus('auto-unlocked');
      } catch {
        // Step 3: Requires a user/open password
        setStatus('needs-password');
      }
    } catch (err) {
      const msg = (err?.message || '').toLowerCase();
      if (msg.includes('password') || msg.includes('encrypt')) {
        setStatus('needs-password');
      } else {
        setErrorMsg(
          'Could not read this PDF. The file may be corrupted or use an unsupported certificate-based security handler.'
        );
        setStatus('error');
      }
    }
  };

  const handleFileChange = (e) => {
    const picked = e.target.files?.[0];
    if (picked) {
      inspectPdfFile(picked);
    }
  };

  const handleUnlockSubmit = async (e) => {
    e.preventDefault();
    if (!rawBytes || !file) return;

    if (!password) {
      setErrorMsg('Please enter the current PDF password.');
      passwordInputRef.current?.focus();
      return;
    }

    setErrorMsg('');
    setStatus('unlocking');

    try {
      const decryptedDoc = await PDFDocument.load(rawBytes, { password });
      const cleanBytes = await saveVerifiedUnlockedPdf(decryptedDoc);
      const blob = new Blob([cleanBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);

      setPageCount(decryptedDoc.getPageCount());
      setUnlockedResult({
        url,
        size: cleanBytes.byteLength,
        filename: getUnlockedFilename(file.name),
      });
      setPassword('');
      setStatus('unlocked');
    } catch (err) {
      const msg = (err?.message || '').toLowerCase();
      if (
        msg.includes('password') ||
        msg.includes('decrypt') ||
        msg.includes('invalid') ||
        msg.includes('incorrect')
      ) {
        setErrorMsg(
          'Incorrect password. Check letter casing (CAPS vs lowercase) or open the common document formats guide below.'
        );
      } else {
        setErrorMsg(
          'Unable to decrypt this PDF. It may use certificate-based encryption or an unsupported cipher.'
        );
      }
      setStatus('needs-password');
      setTimeout(() => passwordInputRef.current?.focus(), 30);
    }
  };

  const triggerDownload = () => {
    if (!unlockedResult) return;
    const link = document.createElement('a');
    link.href = unlockedResult.url;
    link.download = unlockedResult.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="mx-auto" style={{ maxWidth: '720px' }}>
      {/* Hidden File Input (Also used automatically by Drag & Drop / Share Sheet / Open With) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={handleFileChange}
        className="d-none"
      />

      {/* Upload Dropzone (Idle State) */}
      {status === 'idle' && (
        <div
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className="card border-0 bg-body shadow-sm rounded-4 p-4 p-md-5 text-center"
          style={{
            border: '2px dashed var(--bs-border-color)',
            cursor: 'pointer',
          }}
        >
          <div
            className="rounded-4 d-inline-flex align-items-center justify-content-center mx-auto mb-3"
            style={{
              width: '68px',
              height: '68px',
              backgroundColor: 'rgba(239, 68, 68, 0.12)',
              color: '#ef4444',
            }}
          >
            <i className="bi bi-unlock-fill fs-1"></i>
          </div>

          <h2 className="h5 fw-bold text-body mb-2">Select or Drop a Locked PDF</h2>
          <p className="text-secondary small mb-3 mx-auto" style={{ maxWidth: '460px' }}>
            Remove open passwords from e-Aadhaar, e-PAN, bank statements, and bills—or automatically strip print/copy restrictions without needing a password.
          </p>

          <div>
            <span className="btn btn-danger rounded-pill px-4 py-2 fw-semibold shadow-sm">
              <i className="bi bi-file-earmark-pdf-fill me-2"></i>
              Choose PDF File
            </span>
          </div>

          <div className="mt-3 text-success small fw-medium">
            <i className="bi bi-shield-lock-fill me-1"></i>
            100% local decryption — your PDF &amp; password never leave your device
          </div>
        </div>
      )}

      {/* Analyzing / Unlocking Spinner */}
      {(status === 'analyzing' || status === 'unlocking') && (
        <div className="card border bg-body shadow-sm rounded-4 p-5 text-center">
          <div className="spinner-border text-danger mx-auto mb-3" role="status">
            <span className="visually-hidden">Processing PDF...</span>
          </div>
          <div className="fw-bold text-body mb-1">
            {status === 'analyzing' ? 'Inspecting PDF Security...' : 'Decrypting PDF Locally...'}
          </div>
          <div className="text-secondary small text-truncate">{file?.name}</div>
        </div>
      )}

      {/* Error State (Corrupted / Non-PDF) */}
      {status === 'error' && (
        <div className="card border bg-body shadow-sm rounded-4 p-4 text-center">
          <div className="text-danger mb-2">
            <i className="bi bi-exclamation-octagon-fill fs-1"></i>
          </div>
          <h2 className="h5 fw-bold text-body mb-2">Could Not Open PDF</h2>
          <p className="text-secondary small mb-4">{errorMsg}</p>
          <div>
            <button
              type="button"
              onClick={resetTool}
              className="btn btn-danger rounded-pill px-4 fw-semibold"
            >
              Try Another PDF
            </button>
          </div>
        </div>
      )}

      {/* Already Unlocked State */}
      {status === 'already-unlocked' && file && (
        <div className="card border bg-body shadow-sm rounded-4 p-4 text-center">
          <div
            className="rounded-circle d-inline-flex align-items-center justify-content-center mx-auto mb-3 bg-success-subtle text-success"
            style={{ width: '60px', height: '60px' }}
          >
            <i className="bi bi-check-circle-fill fs-2"></i>
          </div>
          <h2 className="h5 fw-bold text-body mb-1">This PDF Is Already Unlocked</h2>
          <p className="text-secondary small mb-3">
            <strong>{file.name}</strong> ({pageCount} {pageCount === 1 ? 'page' : 'pages'} •{' '}
            {formatBytes(file.size)}) has no open password or print/copy restrictions.
          </p>
          <div>
            <button
              type="button"
              onClick={resetTool}
              className="btn btn-outline-secondary rounded-pill px-4 fw-semibold"
            >
              <i className="bi bi-arrow-repeat me-1"></i> Check Another PDF
            </button>
          </div>
        </div>
      )}

      {/* Needs Password State + Indian Document Hint Helper */}
      {status === 'needs-password' && file && (
        <div className="card border bg-body shadow-sm rounded-4 p-4">
          {/* Selected File Bar */}
          <div className="d-flex align-items-center justify-content-between gap-2 p-3 rounded-3 bg-body-tertiary border mb-4">
            <div className="d-flex align-items-center gap-3" style={{ minWidth: 0, flex: '1 1 0%' }}>
              <div
                className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                style={{
                  width: '42px',
                  height: '42px',
                  backgroundColor: 'rgba(239, 68, 68, 0.14)',
                  color: '#ef4444',
                }}
              >
                <i className="bi bi-file-earmark-lock2-fill fs-4"></i>
              </div>
              <div style={{ minWidth: 0, flex: '1 1 0%' }}>
                <div className="fw-semibold text-body small text-truncate">{file.name}</div>
                <div className="text-secondary" style={{ fontSize: '0.75rem' }}>
                  {formatBytes(file.size)} • Password-encrypted PDF
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={resetTool}
              className="btn btn-sm btn-outline-secondary rounded-pill px-3 flex-shrink-0"
            >
              Change
            </button>
          </div>

          {/* Password Entry Form */}
          <form onSubmit={handleUnlockSubmit}>
            <label htmlFor="unlock-pdf-password" className="form-label fw-semibold text-body small">
              Enter Current PDF Password
            </label>

            <div className="input-group mb-2">
              <span className="input-group-text bg-body-tertiary">
                <i className="bi bi-key-fill text-secondary"></i>
              </span>
              <input
                ref={passwordInputRef}
                id="unlock-pdf-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Type the password used to open this PDF..."
                autoComplete="off"
                className={`form-control ${errorMsg ? 'is-invalid' : ''}`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="btn btn-outline-secondary"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                <i className={`bi ${showPassword ? 'bi-eye-slash' : 'bi-eye'}`}></i>
              </button>
            </div>

            {errorMsg && (
              <div className="alert alert-danger py-2 px-3 small d-flex align-items-center gap-2 mb-3">
                <i className="bi bi-exclamation-triangle-fill flex-shrink-0"></i>
                <span>{errorMsg}</span>
              </div>
            )}

            <p className="text-secondary mb-3" style={{ fontSize: '0.78rem' }}>
              <i className="bi bi-info-circle me-1"></i>
              Encrypted PDFs require the current password once to permanently remove the lock. Print/copy-restricted PDFs unlock automatically.
            </p>

            <button
              type="submit"
              className="btn btn-danger w-100 rounded-pill py-2 fw-semibold shadow-sm d-flex align-items-center justify-content-center gap-2"
            >
              <i className="bi bi-unlock-fill"></i>
              <span>Unlock PDF Permanently</span>
            </button>
          </form>

          {/* Collapsible Indian Document Password-Hint Helper */}
          <div className="mt-4 pt-3 border-top">
            <button
              type="button"
              onClick={() => setShowHints((prev) => !prev)}
              aria-expanded={showHints}
              className="btn btn-sm btn-link text-decoration-none p-0 fw-semibold d-flex align-items-center justify-content-between w-100 text-body"
            >
              <span className="d-flex align-items-center gap-2">
                <i className="bi bi-lightbulb-fill text-warning"></i>
                <span>Forgot password? Common Indian document formats</span>
              </span>
              <i className={`bi bi-chevron-${showHints ? 'up' : 'down'} text-secondary`}></i>
            </button>

            {showHints && (
              <div className="mt-3 d-flex flex-column gap-2">
                {INDIAN_DOC_HINTS.map((item) => (
                  <div
                    key={item.doc}
                    className="p-3 rounded-3 bg-body-tertiary border"
                  >
                    <div className="d-flex align-items-center justify-content-between flex-wrap gap-1 mb-1">
                      <span className="fw-bold text-body small">{item.doc}</span>
                      <code
                        className="px-2 py-0 rounded bg-body border text-danger"
                        style={{ fontSize: '0.74rem' }}
                      >
                        e.g. {item.example}
                      </code>
                    </div>
                    <div className="text-body small">{item.format}</div>
                    <div className="text-secondary mt-1" style={{ fontSize: '0.74rem' }}>
                      {item.note}
                    </div>
                  </div>
                ))}

                <div
                  className="p-2 px-3 rounded-3 bg-success-subtle text-success small d-flex align-items-start gap-2"
                  style={{ fontSize: '0.76rem' }}
                >
                  <i className="bi bi-shield-check mt-1 flex-shrink-0"></i>
                  <span>
                    Strong PDF encryption cannot be bypassed without the password. Everything runs offline inside your browser—your password is never stored or transmitted.
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Unlocked Success State (Both Auto-Stripped & Password-Unlocked) */}
      {(status === 'auto-unlocked' || status === 'unlocked') && unlockedResult && file && (
        <div className="card border bg-body shadow-sm rounded-4 p-4 text-center">
          <div
            className="rounded-circle d-inline-flex align-items-center justify-content-center mx-auto mb-3 bg-success-subtle text-success"
            style={{ width: '64px', height: '64px' }}
          >
            <i className="bi bi-unlock-fill fs-2"></i>
          </div>

          <h2 className="h4 fw-bold text-body mb-1">
            {status === 'auto-unlocked'
              ? 'Restrictions Removed Automatically!'
              : 'PDF Unlocked Permanently!'}
          </h2>

          <p className="text-secondary small mb-3 mx-auto" style={{ maxWidth: '480px' }}>
            {status === 'auto-unlocked'
              ? 'This PDF only had owner/permission restrictions (printing, copying, or editing locks). All restrictions have been stripped—no password required.'
              : 'Password protection and restrictions have been completely removed. The downloaded copy opens directly without asking for a password.'}
          </p>

          {/* File Summary Pill */}
          <div className="d-inline-flex flex-wrap align-items-center justify-content-center gap-2 px-3 py-2 rounded-pill bg-body-tertiary border small mb-4">
            <i className="bi bi-file-earmark-check-fill text-success"></i>
            <span className="fw-semibold text-body">{unlockedResult.filename}</span>
            <span className="text-secondary">•</span>
            <span className="text-secondary">
              {pageCount} {pageCount === 1 ? 'page' : 'pages'}
            </span>
            <span className="text-secondary">•</span>
            <span className="text-secondary">{formatBytes(unlockedResult.size)}</span>
          </div>

          <div className="d-flex flex-wrap align-items-center justify-content-center gap-2 mb-3">
            <button
              type="button"
              onClick={triggerDownload}
              className="btn btn-danger rounded-pill px-4 py-2 fw-semibold shadow-sm d-flex align-items-center gap-2"
            >
              <i className="bi bi-download"></i>
              <span>Download Unlocked PDF</span>
            </button>

            <button
              type="button"
              onClick={resetTool}
              className="btn btn-outline-secondary rounded-pill px-4 py-2 fw-semibold"
            >
              Unlock Another PDF
            </button>
          </div>

          <div className="text-secondary" style={{ fontSize: '0.74rem' }}>
            <i className="bi bi-info-circle me-1"></i>
            Note: If the original document carried a cryptographic digital signature (like e-Aadhaar), saving an unlocked copy removes signature verification.
          </div>
        </div>
      )}
    </div>
  );
}