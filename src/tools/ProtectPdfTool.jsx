import React, { useState } from 'react';
import { PDFDocument, PDFName } from '@cantoo/pdf-lib';

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ProtectPdfTool() {
  const [file, setFile] = useState(null);
  const [pageCount, setPageCount] = useState(0);

  const [userPassword, setUserPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);

  // Document Permissions
  const [allowPrinting, setAllowPrinting] = useState(true);
  const [allowCopying, setAllowCopying] = useState(false);
  const [allowModifying, setAllowModifying] = useState(false);

  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleFileChange = async (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    setError('');
    setResult(null);

    try {
      const bytes = await selected.arrayBuffer();
      const pdfDoc = await PDFDocument.load(bytes);
      setFile(selected);
      setPageCount(pdfDoc.getPageCount());
    } catch (err) {
      console.error(err);
      setError('Unable to read PDF. Ensure the file is valid and not already encrypted.');
      setFile(null);
    }
  };

  const handleProtect = async (e) => {
    e.preventDefault();
    if (!file) return;

    if (!userPassword.trim()) {
      setError('Please enter a password to protect the PDF.');
      return;
    }
    if (userPassword !== confirmPassword) {
      setError('Passwords do not match. Please re-enter the same password.');
      return;
    }
    if (userPassword.length < 4) {
      setError('Please use a password of at least 4 characters.');
      return;
    }

    setProcessing(true);
    setError('');
    setResult(null);

    try {
      const bytes = await file.arrayBuffer();
      const srcPdf = await PDFDocument.load(bytes);

      // Copy pages into a fresh standard PDF document so PDF/A compliance flags
      // don't block password encryption (PDF/A spec forbids encryption)
      const cleanPdf = await PDFDocument.create();
      const copiedPages = await cleanPdf.copyPages(srcPdf, srcPdf.getPageIndices());
      copiedPages.forEach((page) => cleanPdf.addPage(page));

      // Ensure no residual PDF/A Metadata stream remains on the catalog
      cleanPdf.catalog.delete(PDFName.of('Metadata'));

      await cleanPdf.encrypt({
        userPassword: userPassword,
        ownerPassword: ownerPassword.trim() || `${userPassword}_owner`,
        permissions: {
          printing: allowPrinting ? 'highResolution' : false,
          modifying: allowModifying,
          copying: allowCopying,
          annotating: allowModifying,
          fillingForms: allowModifying,
          contentAccessibility: true,
          documentAssembly: allowModifying,
        },
      });

      const encryptedBytes = await cleanPdf.save();
      const blob = new Blob([encryptedBytes], { type: 'application/pdf' });
      const outName = `${file.name.replace(/\.pdf$/i, '')}-protected.pdf`;

      setResult({
        url: URL.createObjectURL(blob),
        name: outName,
        size: blob.size,
        pages: pageCount,
      });
    } catch (err) {
      console.error(err);
      setError(`Encryption failed: ${err?.message || 'Unable to encrypt PDF in browser.'}`);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!file ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: '#2563eb' }}
        >
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-shield-lock-fill fs-1 mb-2 d-block" style={{ color: '#2563eb' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select PDF File to Encrypt &amp; Password Protect</h2>
          <p className="text-secondary small mb-0">
            Lock sensitive PDFs with password encryption and print/copy permissions 100% locally in your browser.
          </p>
        </label>
      ) : (
        <form onSubmit={handleProtect}>
          {/* File Header */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary">
              <strong className="text-body">{file.name}</strong> ({formatBytes(file.size)} •{' '}
              <span className="text-body fw-semibold">{pageCount} pages</span>)
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3"
              onClick={() => {
                setFile(null);
                setResult(null);
                setError('');
                setUserPassword('');
                setConfirmPassword('');
                setOwnerPassword('');
              }}
              disabled={processing}
            >
              Change PDF
            </button>
          </div>

          {/* Password Fields */}
          <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <span className="fw-bold small text-body">
                <i className="bi bi-key-fill text-primary me-1"></i>Document Open Password
              </span>
              <div className="form-check form-switch mb-0">
                <input
                  className="form-check-input"
                  type="checkbox"
                  id="showPwdToggle"
                  checked={showPasswords}
                  onChange={(e) => setShowPasswords(e.target.checked)}
                />
                <label className="form-check-label small text-secondary" htmlFor="showPwdToggle">
                  Show Passwords
                </label>
              </div>
            </div>

            <div className="row g-3">
              <div className="col-12 col-md-6">
                <label className="form-label small fw-semibold text-body">Set Password *</label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  className="form-control form-control-sm"
                  placeholder="Enter strong password"
                  value={userPassword}
                  onChange={(e) => {
                    setUserPassword(e.target.value);
                    setResult(null);
                  }}
                  required
                />
              </div>

              <div className="col-12 col-md-6">
                <label className="form-label small fw-semibold text-body">Confirm Password *</label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  className="form-control form-control-sm"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setResult(null);
                  }}
                  required
                />
              </div>

              <div className="col-12">
                <label className="form-label small fw-semibold text-body">
                  Owner / Permissions Password <span className="text-secondary fw-normal">(Optional)</span>
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  className="form-control form-control-sm"
                  placeholder="Leave blank to auto-generate separate owner lock"
                  value={ownerPassword}
                  onChange={(e) => {
                    setOwnerPassword(e.target.value);
                    setResult(null);
                  }}
                />
              </div>
            </div>
          </div>

          {/* Permissions Controls */}
          <div className="p-3 rounded-4 bg-body-tertiary border mb-4">
            <div className="fw-bold small text-body mb-2">
              <i className="bi bi-sliders me-1 text-primary"></i>Viewer Permissions
            </div>
            <div className="d-flex flex-wrap gap-4 small">
              <div className="form-check">
                <input
                  className="form-check-input"
                  type="checkbox"
                  id="permPrint"
                  checked={allowPrinting}
                  onChange={(e) => {
                    setAllowPrinting(e.target.checked);
                    setResult(null);
                  }}
                />
                <label className="form-check-label text-body" htmlFor="permPrint">
                  Allow Printing
                </label>
              </div>

              <div className="form-check">
                <input
                  className="form-check-input"
                  type="checkbox"
                  id="permCopy"
                  checked={allowCopying}
                  onChange={(e) => {
                    setAllowCopying(e.target.checked);
                    setResult(null);
                  }}
                />
                <label className="form-check-label text-body" htmlFor="permCopy">
                  Allow Copying Text &amp; Images
                </label>
              </div>

              <div className="form-check">
                <input
                  className="form-check-input"
                  type="checkbox"
                  id="permModify"
                  checked={allowModifying}
                  onChange={(e) => {
                    setAllowModifying(e.target.checked);
                    setResult(null);
                  }}
                />
                <label className="form-check-label text-body" htmlFor="permModify">
                  Allow Editing &amp; Annotations
                </label>
              </div>
            </div>
          </div>

          <div className="text-center">
            <button
              type="submit"
              className="btn btn-primary rounded-pill px-5 py-2 fw-semibold"
              disabled={processing}
            >
              {processing ? 'Encrypting PDF...' : 'Encrypt & Protect PDF Now'}
            </button>
          </div>
        </form>
      )}

      {error && <div className="alert alert-danger small mt-3 mb-0">{error}</div>}

      {result && (
        <div className="p-4 rounded-4 bg-body-tertiary border text-center mt-4">
          <p className="fw-bold text-success mb-2">
            <i className="bi bi-lock-fill me-1"></i>PDF Encrypted &amp; Protected! ({result.pages} page
            {result.pages > 1 ? 's' : ''} • {formatBytes(result.size)})
          </p>
          <a
            href={result.url}
            download={result.name}
            className="btn btn-success rounded-pill px-4 py-2 fw-semibold"
          >
            <i className="bi bi-download me-2"></i>Download Protected PDF ({result.name})
          </a>
        </div>
      )}
    </div>
  );
}