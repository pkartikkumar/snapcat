import React, { useState } from 'react';
import { createWorker } from 'tesseract.js';
import { Document, Packer, Paragraph, TextRun } from 'docx';

const LANGUAGE_GROUPS = [
  {
    group: 'Popular & Indian Languages',
    options: [
      { code: 'eng', label: 'English' },
      { code: 'hin', label: 'Hindi (हिन्दी)' },
      { code: 'hin+eng', label: 'Hindi + English (हिन्दी + English)' },
      { code: 'mar', label: 'Marathi (मराठी)' },
      { code: 'mar+eng', label: 'Marathi + English (मराठी + English)' },
      { code: 'tel', label: 'Telugu (తెలుగు)' },
      { code: 'tel+eng', label: 'Telugu + English (తెలుగు + English)' },
      { code: 'tam', label: 'Tamil (தமிழ்)' },
      { code: 'tam+eng', label: 'Tamil + English (தமிழ் + English)' },
      { code: 'kan', label: 'Kannada (ಕನ್ನಡ)' },
      { code: 'kan+eng', label: 'Kannada + English (ಕನ್ನಡ + English)' },
      { code: 'mal', label: 'Malayalam (മലയാളം)' },
      { code: 'mal+eng', label: 'Malayalam + English (മലയാളം + English)' },
      { code: 'guj', label: 'Gujarati (ગુજરાતી)' },
      { code: 'guj+eng', label: 'Gujarati + English (ગુજરાતી + English)' },
      { code: 'ben', label: 'Bengali (বাংলা)' },
      { code: 'ben+eng', label: 'Bengali + English (বাংলা + English)' },
      { code: 'pan', label: 'Punjabi (ਪੰਜਾਬੀ)' },
      { code: 'ori', label: 'Odia (ଓଡ଼ିଆ)' },
      { code: 'asm', label: 'Assamese (অসমীয়া)' },
      { code: 'urd', label: 'Urdu (اردو)' },
      { code: 'san', label: 'Sanskrit (संस्कृतम्)' },
      { code: 'nep', label: 'Nepali (नेपाली)' },
      { code: 'sin', label: 'Sinhala (සිංහල)' },
    ],
  },
  {
    group: 'All World Languages (A–Z)',
    options: [
      { code: 'afr', label: 'Afrikaans' },
      { code: 'sqi', label: 'Albanian' },
      { code: 'amh', label: 'Amharic' },
      { code: 'ara', label: 'Arabic (العربية)' },
      { code: 'hye', label: 'Armenian' },
      { code: 'aze', label: 'Azerbaijani' },
      { code: 'eus', label: 'Basque' },
      { code: 'bel', label: 'Belarusian' },
      { code: 'bos', label: 'Bosnian' },
      { code: 'bul', label: 'Bulgarian' },
      { code: 'mya', label: 'Burmese (Myanmar)' },
      { code: 'cat', label: 'Catalan' },
      { code: 'ceb', label: 'Cebuano' },
      { code: 'chi_sim', label: 'Chinese — Simplified (简体中文)' },
      { code: 'chi_tra', label: 'Chinese — Traditional (繁體中文)' },
      { code: 'hrv', label: 'Croatian' },
      { code: 'ces', label: 'Czech' },
      { code: 'dan', label: 'Danish' },
      { code: 'nld', label: 'Dutch' },
      { code: 'dzo', label: 'Dzongkha' },
      { code: 'epo', label: 'Esperanto' },
      { code: 'est', label: 'Estonian' },
      { code: 'fin', label: 'Finnish' },
      { code: 'fra', label: 'French (Français)' },
      { code: 'glg', label: 'Galician' },
      { code: 'kat', label: 'Georgian' },
      { code: 'deu', label: 'German (Deutsch)' },
      { code: 'ell', label: 'Greek (Ελληνικά)' },
      { code: 'hat', label: 'Haitian Creole' },
      { code: 'heb', label: 'Hebrew (עברית)' },
      { code: 'hun', label: 'Hungarian' },
      { code: 'isl', label: 'Icelandic' },
      { code: 'ind', label: 'Indonesian' },
      { code: 'gle', label: 'Irish' },
      { code: 'ita', label: 'Italian (Italiano)' },
      { code: 'jpn', label: 'Japanese (日本語)' },
      { code: 'jpn+eng', label: 'Japanese + English (日本語 + English)' },
      { code: 'jav', label: 'Javanese' },
      { code: 'kaz', label: 'Kazakh' },
      { code: 'khm', label: 'Khmer' },
      { code: 'kor', label: 'Korean (한국어)' },
      { code: 'kir', label: 'Kyrgyz' },
      { code: 'lao', label: 'Lao' },
      { code: 'lat', label: 'Latin' },
      { code: 'lav', label: 'Latvian' },
      { code: 'lit', label: 'Lithuanian' },
      { code: 'ltz', label: 'Luxembourgish' },
      { code: 'mkd', label: 'Macedonian' },
      { code: 'msa', label: 'Malay' },
      { code: 'mlt', label: 'Maltese' },
      { code: 'mri', label: 'Maori' },
      { code: 'mon', label: 'Mongolian' },
      { code: 'nor', label: 'Norwegian' },
      { code: 'pus', label: 'Pashto' },
      { code: 'fas', label: 'Persian / Farsi (فارسی)' },
      { code: 'pol', label: 'Polish (Polski)' },
      { code: 'por', label: 'Portuguese (Português)' },
      { code: 'ron', label: 'Romanian' },
      { code: 'rus', label: 'Russian (Русский)' },
      { code: 'srp', label: 'Serbian' },
      { code: 'srp_latn', label: 'Serbian (Latin)' },
      { code: 'slk', label: 'Slovak' },
      { code: 'slv', label: 'Slovenian' },
      { code: 'spa', label: 'Spanish (Español)' },
      { code: 'sun', label: 'Sundanese' },
      { code: 'swa', label: 'Swahili' },
      { code: 'swe', label: 'Swedish' },
      { code: 'tgl', label: 'Tagalog / Filipino' },
      { code: 'tgk', label: 'Tajik' },
      { code: 'tha', label: 'Thai (ไทย)' },
      { code: 'bod', label: 'Tibetan' },
      { code: 'tir', label: 'Tigrinya' },
      { code: 'tur', label: 'Turkish (Türkçe)' },
      { code: 'ukr', label: 'Ukrainian (Українська)' },
      { code: 'uzb', label: 'Uzbek' },
      { code: 'vie', label: 'Vietnamese (Tiếng Việt)' },
      { code: 'cym', label: 'Welsh' },
      { code: 'yid', label: 'Yiddish' },
      { code: 'yor', label: 'Yoruba' },
    ],
  },
];

export default function ImageToTextTool() {
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [language, setLanguage] = useState('eng');
  const [customLangCode, setCustomLangCode] = useState('');

  const [processing, setProcessing] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [progress, setProgress] = useState(0);
  const [extractedText, setExtractedText] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const effectiveLang =
    language === 'custom' ? customLangCode.trim().toLowerCase() : language;

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setExtractedText('');
    setProgress(0);
    setStatusText('');
    setCopied(false);
    setError('');
  };

  const handleExtractText = async () => {
    if (!file) return;
    if (!effectiveLang) {
      setError('Please enter a valid Tesseract language code (e.g., tel, hin+eng, san, ara).');
      return;
    }

    setProcessing(true);
    setProgress(5);
    setStatusText(`Initializing OCR engine (${effectiveLang})...`);
    setExtractedText('');
    setCopied(false);
    setError('');

    let worker = null;
    try {
      worker = await createWorker(effectiveLang, 1, {
        logger: (m) => {
          if (m.status) {
            setStatusText(
              m.status === 'recognizing text'
                ? 'Recognizing text from image...'
                : `Downloading & caching ${effectiveLang} OCR model...`
            );
          }
          if (typeof m.progress === 'number') {
            setProgress(Math.max(8, Math.round(m.progress * 100)));
          }
        },
      });

      const {
        data: { text },
      } = await worker.recognize(file);

      const cleaned = (text || '').trim();
      if (!cleaned) {
        setError(
          'No readable text detected in this image. Try a sharper image or check that the selected script matches the image.'
        );
      } else {
        setExtractedText(cleaned);
      }
      setProgress(100);
    } catch (err) {
      console.error(err);
      setError(
        `OCR failed for "${effectiveLang}": ${
          err?.message || 'Check that the language code is valid and try again.'
        }`
      );
    } finally {
      if (worker) {
        await worker.terminate();
      }
      setProcessing(false);
    }
  };

  const handleCopy = async () => {
    if (!extractedText) return;
    await navigator.clipboard.writeText(extractedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadTxt = () => {
    if (!extractedText) return;
    const blob = new Blob([extractedText], { type: 'text/plain;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${file.name.replace(/\.[^/.]+$/, '')}-ocr.txt`;
    link.click();
  };

  const handleDownloadDocx = async () => {
    if (!extractedText) return;
    const lines = extractedText.split(/\r?\n/);
    const doc = new Document({
      sections: [
        {
          children: lines.map(
            (line) =>
              new Paragraph({
                children: [new TextRun({ text: line, size: 22 })],
                spacing: { after: 120 },
              })
          ),
        },
      ],
    });

    const blob = await Packer.toBlob(doc);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${file.name.replace(/\.[^/.]+$/, '')}-ocr.docx`;
    link.click();
  };

  const wordCount = extractedText
    ? extractedText.split(/\s+/).filter(Boolean).length
    : 0;

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {!file ? (
        <label
          className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
          style={{ cursor: 'pointer', borderColor: 'var(--primary-orange)' }}
        >
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/bmp"
            className="d-none"
            onChange={handleFileChange}
          />
          <i className="bi bi-file-text-fill fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
          <h2 className="h5 fw-bold text-body mb-1">Select Image or Screenshot to Extract Text (OCR)</h2>
          <p className="text-secondary small mb-0">
            Supports 100+ languages including English, Hindi, Marathi, Telugu, Tamil, Kannada, Bengali, Japanese &amp; more locally in your browser.
          </p>
        </label>
      ) : (
        <div>
          {/* Top Bar */}
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
            <div className="small text-secondary text-truncate" style={{ maxWidth: '280px' }}>
              File: <strong className="text-body">{file.name}</strong>
            </div>

            <div className="d-flex flex-wrap align-items-center gap-2">
              <select
                className="form-select form-select-sm rounded-pill"
                style={{ maxWidth: '250px' }}
                value={language}
                disabled={processing}
                onChange={(e) => {
                  setLanguage(e.target.value);
                  setExtractedText('');
                  setError('');
                }}
              >
                {LANGUAGE_GROUPS.map((grp) => (
                  <optgroup key={grp.group} label={grp.group}>
                    {grp.options.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
                <optgroup label="Advanced">
                  <option value="custom">Custom / Multi-Language Code (e.g. pan+eng)</option>
                </optgroup>
              </select>

              {language === 'custom' && (
                <input
                  type="text"
                  className="form-control form-control-sm rounded-pill"
                  style={{ width: '170px' }}
                  placeholder="e.g. tel+hin+eng"
                  value={customLangCode}
                  disabled={processing}
                  onChange={(e) => setCustomLangCode(e.target.value)}
                />
              )}

              <button
                type="button"
                className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                onClick={() => {
                  setFile(null);
                  setPreviewUrl(null);
                  setExtractedText('');
                  setError('');
                }}
                disabled={processing}
              >
                Change Image
              </button>
            </div>
          </div>

          <div className="row g-4 align-items-start">
            {/* Left Column: Image Preview + Extract CTA */}
            <div className="col-12 col-md-5 text-center">
              <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
                <img
                  src={previewUrl}
                  alt="Uploaded OCR source"
                  className="img-fluid rounded-3 shadow-sm"
                  style={{ maxHeight: '340px', objectFit: 'contain' }}
                />
              </div>

              <button
                type="button"
                className="btn btn-snapcat rounded-pill px-4 py-2 fw-semibold w-100"
                onClick={handleExtractText}
                disabled={processing}
              >
                {processing ? `Extracting... ${progress}%` : 'Extract Text from Image'}
              </button>

              {processing && (
                <div className="mt-3">
                  <div className="progress" style={{ height: '8px' }}>
                    <div
                      className="progress-bar progress-bar-striped progress-bar-animated bg-warning"
                      style={{ width: `${progress}%` }}
                    ></div>
                  </div>
                  <div className="small text-secondary mt-1">{statusText}</div>
                </div>
              )}
            </div>

            {/* Right Column: Editable Extracted Text Output */}
            <div className="col-12 col-md-7">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                <label htmlFor="ocrOutputTextarea" className="small fw-bold text-body mb-0">
                  Extracted Text {extractedText ? `(${wordCount} words • ${extractedText.length} chars)` : ''}
                </label>

                {extractedText && (
                  <div className="d-flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-primary rounded-pill px-3"
                      onClick={handleCopy}
                    >
                      <i className={`bi ${copied ? 'bi-check2' : 'bi-clipboard'} me-1`}></i>
                      {copied ? 'Copied!' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-success rounded-pill px-3"
                      onClick={handleDownloadTxt}
                    >
                      <i className="bi bi-download me-1"></i>.TXT
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-success rounded-pill px-3"
                      onClick={handleDownloadDocx}
                    >
                      <i className="bi bi-file-earmark-word me-1"></i>.DOCX
                    </button>
                  </div>
                )}
              </div>

              <textarea
                id="ocrOutputTextarea"
                className="form-control rounded-4 bg-body-tertiary"
                rows={13}
                placeholder="Select your language above and click 'Extract Text from Image' to recognize text locally in your browser..."
                value={extractedText}
                onChange={(e) => setExtractedText(e.target.value)}
              />
            </div>
          </div>
        </div>
      )}

      {error && <div className="alert alert-danger small mt-3 mb-0">{error}</div>}
    </div>
  );
}