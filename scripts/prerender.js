import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist');
const templatePath = path.join(distDir, 'index.html');

const ROUTES = [
  {
    slug: 'pdfman',
    title: 'PDFMan — Free Online PDF Tools (Merge, Compress, Convert) — SnapCat',
    description:
      'Every tool you need to work with PDFs in one place. Merge PDFs, compress PDFs to 100 KB, and convert images to PDF 100% locally in your browser with zero file uploads.',
    h1: 'PDFMan — Free & 100% Private In-Browser PDF Tools Suite',
    body: 'Merge multiple PDFs, reduce PDF file sizes down to strict KB limits, and convert documents locally inside your web browser without uploading sensitive files to any server.',
  },
  {
    slug: 'merge-pdf',
    title: 'Merge PDF Files Online Free — Combine PDFs in Browser (No Upload) — SnapCat',
    description:
      'Combine and reorder multiple PDF files into one single PDF document 100% locally in your browser. Fast, free, and zero file uploads.',
    h1: 'Merge PDF — Combine Multiple PDF Files Locally in Your Browser',
    body: 'Select multiple PDF documents, arrange them in your exact preferred page order, and merge them into a single clean PDF file locally on your device.',
  },
  {
    slug: 'split-pdf',
    title: 'Split PDF Online Free — Extract Pages from PDF Locally — SnapCat',
    description:
      'Extract specific pages, page ranges, or split every page of a PDF into separate PDF files 100% locally in your browser with zero uploads.',
    h1: 'Split PDF — Extract Pages or Split PDF Files Locally in Your Browser',
    body: 'Separate single pages, custom page ranges, or every page of a multi-page PDF into independent PDF files directly inside your browser without uploading sensitive documents.',
  },
  {
    slug: 'pdf-to-word',
    title: 'Convert PDF to Word (DOCX) Online Free — Private & In-Browser — SnapCat',
    description:
      'Convert PDF files into editable Microsoft Word (.docx) documents 100% locally in your browser. Preserves headings, text, and scanned pages with zero uploads.',
    h1: 'PDF to Word — Convert PDF to Editable DOCX Locally in Your Browser',
    body: 'Transform PDF documents into editable Word (.docx) files with automatic heading detection or exact visual page layout directly inside your browser without uploading private files.',
  },
  {
    slug: 'pdf-to-ppt',
    title: 'Convert PDF to PowerPoint (PPTX) Online Free — SnapCat',
    description:
      'Convert PDF pages into editable Microsoft PowerPoint (.pptx) presentations 100% locally in your browser with zero file uploads.',
    h1: 'PDF to PowerPoint — Convert PDF to Editable PPTX Slides in Browser',
    body: 'Transform multi-page PDF documents into widescreen PowerPoint (.pptx) slideshows with exact visual fidelity or editable text boxes locally on your device.',
  },
  {
    slug: 'pdf-to-excel',
    title: 'Convert PDF to Excel (XLSX) Online Free — Extract PDF Tables — SnapCat',
    description:
      'Extract PDF tables, bank statements, and invoices into editable Microsoft Excel (.xlsx) spreadsheets 100% locally in your browser with zero uploads.',
    h1: 'PDF to Excel — Extract PDF Tables into Editable XLSX Spreadsheets',
    body: 'Convert PDF tables, invoices, and financial statements into structured Excel (.xlsx) spreadsheets with automatic column alignment directly inside your browser.',
  },
  {
    slug: 'pdf-to-text',
    title: 'Extract Text from PDF Online Free (PDF to TXT) — SnapCat',
    description:
      'Convert PDF documents into clean, selectable plain text (.txt) 100% locally in your browser. Copy text or download .txt files with zero uploads.',
    h1: 'PDF to Text — Extract Plain Text (.TXT) from PDF Locally in Browser',
    body: 'Extract clean, readable text from multi-page PDF files directly inside your browser. Copy extracted text in one click or download a UTF-8 .txt file with zero server uploads.',
  },
  {
    slug: 'pdf-to-image',
    title: 'Convert PDF to JPG & PNG Images Online Free — SnapCat',
    description:
      'Convert PDF pages into high-resolution JPG or lossless PNG images 100% locally in your browser. Choose 72, 144, or 216 DPI with zero server uploads.',
    h1: 'PDF to JPG / PNG — Convert PDF Pages to High-Res Images in Browser',
    body: 'Render single or multi-page PDF documents into crisp JPG or PNG images at up to 216 DPI directly inside your browser without uploading private files.',
  },
  {
    slug: 'word-to-pdf',
    title: 'Convert Word (DOCX) to PDF Online Free — No Upload — SnapCat',
    description:
      'Convert Microsoft Word (.docx) documents into clean, printable A4 or US Letter PDF files 100% locally in your browser with zero file uploads.',
    h1: 'Word to PDF — Convert DOCX Documents to PDF Locally in Browser',
    body: 'Transform Word (.docx) files into crisp, formatted A4 or Letter PDF documents while preserving headings, tables, lists, and embedded images locally on your device.',
  },
  {
    slug: 'ppt-to-pdf',
    title: 'Convert PowerPoint (PPTX) to PDF Online Free — SnapCat',
    description:
      'Convert Microsoft PowerPoint (.pptx) presentations into clean, shareable PDF documents 100% locally in your browser with zero file uploads.',
    h1: 'PowerPoint to PDF — Convert PPTX Slideshows to PDF in Browser',
    body: 'Transform PowerPoint (.pptx) presentations into portable PDF documents while preserving slide text, tables, and embedded images locally on your device.',
  },
  {
    slug: 'excel-to-pdf',
    title: 'Convert Excel (XLSX) to PDF Online Free — No Upload — SnapCat',
    description:
      'Convert Microsoft Excel (.xlsx, .xls) and CSV spreadsheets into clean, printable A4 or Letter PDF documents 100% locally in your browser with zero uploads.',
    h1: 'Excel to PDF — Convert XLSX & CSV Spreadsheets to PDF in Browser',
    body: 'Transform Excel (.xlsx, .xls) and CSV spreadsheets into formatted Landscape or Portrait PDF documents with multi-sheet support directly inside your browser.',
  },
  {
    slug: 'organize-pdf',
    title: 'Organize, Reorder & Rotate PDF Pages Online Free — SnapCat',
    description:
      'Drag and drop to reorder PDF pages, rotate pages 90 or 180 degrees, duplicate, or delete unwanted pages 100% locally in your browser with zero uploads.',
    h1: 'Organize & Rotate PDF — Reorder, Rotate & Delete PDF Pages in Browser',
    body: 'Visually rearrange PDF page order, rotate crooked scanned pages, duplicate pages, or remove unwanted pages directly inside your browser without uploading files.',
  },
  {
    slug: 'watermark-pdf',
    title: 'Add Watermark & Page Numbers to PDF Online Free — SnapCat',
    description:
      'Stamp custom text watermarks and automatic page numbers onto PDF documents 100% locally in your browser with custom opacity, size, and color. Zero uploads.',
    h1: 'Watermark PDF — Stamp Custom Text & Page Numbers on PDF in Browser',
    body: 'Protect your PDF files by stamping diagonal, centered, or tiled text watermarks and automatic page numbers directly inside your browser without uploading sensitive files.',
  },
  {
    slug: 'protect-pdf',
    title: 'Password Protect PDF Online Free — Client-Side Encryption — SnapCat',
    description:
      'Encrypt PDF files with a strong open password and restrict printing, copying, or editing 100% locally in your browser with zero server uploads.',
    h1: 'Protect PDF — Encrypt & Password Protect PDFs Locally in Browser',
    body: 'Lock confidential PDF documents with password encryption and granular print, copy, and edit restrictions directly inside your browser without uploading files.',
  },
  {
    slug: 'unlock-pdf',
    title: 'Unlock PDF Online Free — Remove PDF Password & Restrictions Locally (No Upload) — SnapCat',
    description:
      'Remove open passwords from e-Aadhaar, PAN & bank PDFs or auto-strip print/copy locks locally.',
    h1: 'Unlock PDF — Remove Password & Restrictions Locally in Browser',
    body: 'Access password-protected PDF documents by removing open passwords or auto-stripping print/copy locks directly inside your browser without uploading files.',
  },
  {
    slug: 'edit-pdf',
    title: 'Free PDF Editor Online — Edit Text & Redact Permanently in Browser (No Upload) — SnapCat',
    description:
      'Edit existing text, add new text, and permanently redact sensitive words directly in your browser without uploading files.',
    h1: 'Edit PDF — Free In-Browser Text Editing & Redaction',
    body: 'Modify existing text, add new text, and permanently redact sensitive information from PDF documents directly inside your browser with zero server uploads.',
  },
  {
    slug: 'compress-pdf',
    title: 'Free PDF Compressor Online — Reduce PDF Size in KB (No Upload) — SnapCat',
    description:
      'Compress multi-page PDF documents down to 100 KB – 500 KB locally in your browser for government and exam portals. Zero file uploads.',
    h1: 'Compress PDF — Reduce PDF File Size Locally in Your Browser',
    body: 'Shrink large PDF documents, scanned certificates, and application forms down to strict KB limits directly on your device with zero server uploads.',
  },
  {
    slug: 'split-word',
    title: 'Split Word (DOCX) Files Online Free — By Page Break, Section or Heading (No Upload) — SnapCat',
    description:
      'Split Microsoft Word (.docx) files into separate documents by manual page breaks, section breaks, Word saved markers, headings, or paragraph count 100% locally in your browser with zero uploads.',
    h1: 'Split Word — Separate DOCX Pages, Sections & Headings Locally in Browser',
    body: 'Divide .docx files into independent Word documents by section breaks, manual page breaks, saved layout markers, or Heading 1–3 styles directly inside your browser without uploading sensitive files.',
  },
  {
    slug: 'merge-word',
    title: 'Merge Word (DOCX) Files Online Free — Combine Documents in Browser (No Upload) — SnapCat',
    description:
      'Combine multiple Microsoft Word (.docx) documents into one file in your preferred order while preserving images, tables, lists, and section layouts 100% locally in your browser with zero uploads.',
    h1: 'Merge Word — Combine Multiple DOCX Files Locally in Browser',
    body: 'Join two or more .docx documents into a single Word file with New Section, Page Break, or Continuous modes directly inside your browser without uploading sensitive documents.',
  },
  {
    slug: 'compress',
    title: 'Free Image Compressor down to 5 KB & 20 KB — SnapCat',
    description:
      'Compress JPG, PNG, SVG, or WebP images down to exact targets like 5 KB, 20 KB, and 50 KB for government exam forms. 100% client-side with zero uploads.',
    h1: 'Compress IMAGE — Reduce Photo Size Down to 5 KB & 20 KB',
    body: 'Reduce JPG, PNG, SVG, and WebP file sizes locally inside your browser without uploading sensitive ID cards or photos to any server. Ideal for SSC, UPSC, passport, and visa portals.',
  },
  {
    slug: 'resize',
    title: 'Bulk Image Resizer with Exact Dimensions — SnapCat',
    description:
      'Resize images in bulk by exact pixel width and height or percentage scale directly in your browser. Fast, free, and 100% private.',
    h1: 'Resize IMAGE — Bulk Pixel & Percentage Image Resizer',
    body: 'Define exact pixel dimensions or scale multiple photos by percentage simultaneously inside your browser with zero quality degradation and zero server uploads.',
  },
  {
    slug: 'transparent',
    title: 'In-Browser AI Background Remover & Cutout — SnapCat',
    description:
      'Remove photo backgrounds automatically using local WebAssembly AI, color keyer, and studio backdrops. Free transparent PNG maker with zero uploads.',
    h1: 'Transparent PNG — Free In-Browser AI Background Remover',
    body: 'Erase image backgrounds automatically using local browser AI, apply solid passport photo backdrops, and export high-resolution transparent PNGs with zero server tracking.',
  },
  {
    slug: 'convert',
    title: 'Fast Image Converter (JPG, PNG, WebP, HEIC) — SnapCat',
    description:
      'Batch convert images between WebP, PNG, JPG, and HEIC formats with custom compression quality 100% locally in your browser.',
    h1: 'Convert Format — Bulk WebP, PNG, JPG & HEIC Image Converter',
    body: 'Convert photos between modern WebP, transparent PNG, JPEG, and Apple HEIC formats in bulk directly on your device hardware.',
  },
  {
    slug: 'pdf',
    title: 'Convert Photos & Documents to A4 PDF — SnapCat',
    description:
      'Combine multiple JPG and PNG images into a clean, print-ready A4 PDF document locally in your browser. Zero uploads, instant download.',
    h1: 'Images to PDF — Combine Multiple Photos into Printable A4 PDF',
    body: 'Merge scanned certificates, mark sheets, and photos into a single ordered A4 PDF document directly in your browser without uploading private files.',
  },
  {
    slug: 'editor',
    title: 'Free Online Image Cropper & Aspect Ratio Tool — SnapCat',
    description:
      'Crop, rotate, flip, and adjust photo aspect ratios for documents and social media locally in your browser with zero uploads.',
    h1: 'Crop & Edit — Free Online Photo Cropper & Aspect Ratio Editor',
    body: 'Precision crop and rotate images to exact aspect ratios for official application forms, ID cards, and social posts 100% privately in your browser.',
  },
  {
    slug: 'html-to-image',
    title: 'HTML and Webpage Snapshot to High-Res Image — SnapCat',
    description:
      'Convert raw HTML/CSS code or webpage layouts into crisp high-DPI PNG or JPG images directly inside your browser.',
    h1: 'HTML to IMAGE — Convert HTML/CSS & Webpages to High-DPI PNG or JPG',
    body: 'Render clean HTML and CSS snippets or web layouts into high-resolution PNG and JPEG graphics instantaneously inside your browser.',
  },
  {
    slug: 'watermark',
    title: 'Batch Watermark Photos with Text or Logo — SnapCat',
    description:
      'Protect your photos and documents by stamping custom text or logo watermarks in bulk locally in your browser.',
    h1: 'Watermark IMAGE — Stamp Custom Text or Logo Over Photos in Seconds',
    body: 'Add custom typography, opacity, rotation, and tiled or positioned watermarks across multiple images locally without uploading to third-party servers.',
  },
  {
    slug: 'upscale',
    title: 'Free 4x AI Image Upscaler & Photo Enhancer (No Upload) — SnapCat',
    description:
      'Upscale low-resolution photos, logos, and blurry scans 4x locally inside your browser via WebAssembly AI. Free, private, zero server uploads.',
    h1: 'AI Upscale 4× — Enhance Photo Resolution Locally in Browser',
    body: 'Enlarge pixelated images and blurry document scans up to 4x HD resolution directly inside your browser using local WebAssembly neural networks.',
  },
  {
    slug: 'magic-eraser',
    title: 'Free AI Object Remover & Magic Eraser in Browser — SnapCat',
    description:
      'Brush over unwanted objects, blemishes, text, or photobombers to erase them seamlessly 100% locally in your browser with zero uploads.',
    h1: 'Magic Eraser — Remove Unwanted Objects & Blemishes Locally with AI',
    body: 'Paint over unwanted objects, date stamps, or background clutter and erase them cleanly inside your browser without uploading private photos.',
  },
  {
  slug: 'passport-photo',
  title: 'Passport Size Photo Maker & Exam Form Resizer (20KB–50KB) — SnapCat',
  description:
    'Create Indian Passport (35x45mm), UPSC, SSC, IBPS, PAN Card, and US Visa photos online free. Add Name & Date of Photo (DOP), compress to 20KB–50KB, and download a 4x6 print sheet locally.',
  h1: 'Passport Photo & Exam Form Resizer — 35×45mm, 20KB–50KB & 4×6 Print Sheet',
  body: 'Crop and resize photos to exact Indian Passport (35x45mm), UPSC, SSC, IBPS, PAN, and US Visa dimensions with Name & Date of Photo (DOP) strip, exact KB compression, and printable 4x6 sheets locally in your browser.',
},
{
  slug: 'blur-image',
  title: 'Blur Face & Censor Image Online Free — No Upload — SnapCat',
  description:
    'Blur faces, pixelate phone numbers, or blackout sensitive details in photos and screenshots 100% locally in your browser with zero server uploads.',
  h1: 'Blur & Redact Image — Blur Faces & Censor Screenshots Locally in Browser',
  body: 'Protect your privacy before sharing photos or screenshots online. Drag boxes or brush over faces, ID numbers, and personal data to blur, pixelate, or blackout locally with zero uploads.',
},
{
    slug: 'image-to-text',
    title: 'Image to Text Converter (OCR) Online Free — 100+ Languages — SnapCat',
    description:
      'Extract editable text from images, screenshots, receipts, and scanned documents in English, Hindi, Marathi, Telugu, Tamil, Japanese, and 100+ languages locally in your browser.',
    h1: 'Image to Text (OCR) — Extract Text from Images & Screenshots Locally',
    body: 'Convert JPG, PNG, and WebP screenshots or scanned notes into selectable text, TXT, or editable Word (.DOCX) files across 100+ languages right inside your browser with zero file uploads.',
  },
  {
  slug: 'remove-exif',
  title: 'Remove EXIF & GPS Metadata from Photos Online Free — SnapCat',
  description:
    'View hidden GPS location, camera model, serial number, and timestamps in photos—and strip all EXIF metadata locally in your browser with zero uploads.',
  h1: 'Remove EXIF & GPS Metadata — Photo Metadata Viewer & Privacy Cleaner',
  body: 'Inspect embedded camera EXIF tags and GPS coordinates in JPG, PNG, and WebP photos and export a clean, metadata-free copy directly inside your browser.',
},
{
  slug: 'color-picker',
  title: 'Image Color Picker & Palette Extractor Online Free — HEX, RGB & HSL — SnapCat',
  description:
    'Pick exact HEX, RGB, and HSL colors from any image or screenshot and extract dominant brand color palettes with CSS export locally in your browser.',
  h1: 'Image Color Picker & Palette Extractor — Get HEX, RGB & HSL Codes',
  body: 'Sample any pixel color from JPG, PNG, or WebP images and automatically extract dominant color palettes as HEX, RGB, HSL, CSS variables, or downloadable PNG swatch cards.',
},
{
  slug: 'collage-maker',
  title: 'Free Online Photo Collage & Grid Maker — No Watermark — SnapCat',
  description:
    'Combine 2 to 9 photos into side-by-side Before & After splits, 2x2 grids, or 3x3 Instagram layouts with custom spacing and rounded corners locally in your browser.',
  h1: 'Photo Collage & Grid Maker — Combine Photos Online Free',
  body: 'Create high-resolution photo collages, Before & After side-by-side comparisons, and 2x2 or 3x3 grids directly in your browser with customizable borders, rounded corners, and zero watermarks.',
},
{
  slug: 'qr-code',
  title: 'Free QR Code Generator & Scanner Online — UPI, Wi-Fi & Logo — SnapCat',
  description:
    'Create custom QR codes for URLs, UPI payments, Wi-Fi networks, and text with custom colors and logo overlay—or scan QR codes from images locally in your browser.',
  h1: 'QR Code Generator & Image Scanner — Free PNG & SVG QR Maker',
  body: 'Generate high-resolution PNG and vector SVG QR codes for links, UPI payments, Wi-Fi logins, and text with custom colors and center logos, or scan QR codes from screenshots locally.',
},
{
  slug: 'image-to-base64',
  title: 'Image to Base64 & Data URI Converter / Decoder Online Free — SnapCat',
  description:
    'Convert PNG, JPG, WebP, and SVG images to Base64 strings, Data URIs, HTML img tags, and CSS snippets—or decode Base64 back into downloadable images locally in your browser.',
  h1: 'Image to Base64 & Data URI Encoder / Decoder — Local Browser Tool',
  body: 'Encode any image into a Base64 string or Data URI for HTML, CSS, and JSON APIs, or decode raw Base64 strings back into PNG, JPG, WebP, or SVG files locally.',
},
{
  slug: 'sticker-maker',
  title: 'Batch WhatsApp & Telegram Die-Cut Sticker Pack Maker (512×512 WebP) — SnapCat',
  description:
    'Batch convert 5–10 photos into die-cut WhatsApp and Telegram stickers with local AI background removal, white sticker outlines, drop shadows, and <100 KB 512x512 WebP ZIP export.',
  h1: 'Batch Die-Cut Sticker Pack Builder — WhatsApp & Telegram 512×512 WebP',
  body: 'Drop multiple photos to strip backgrounds locally in your browser, apply a smooth white die-cut outline and drop shadow, resize to exact 512x512 WebP under 100 KB, and download a complete WhatsApp and Telegram sticker pack ZIP.',
},
{
  slug: 'marketplace-photo-fixer',
  title: 'Amazon, Flipkart & Meesho Product Photo Compliance Fixer (2000×2000 #FFFFFF) — SnapCat',
  description:
    'Batch convert raw product photos into Amazon, Flipkart, and Meesho compliant main listing images with pure #FFFFFF background, 85% auto-centering, 2000x2000 px resolution, and sRGB output locally.',
  h1: 'Marketplace Product Photo Compliance Fixer — Amazon, Flipkart & Meesho',
  body: 'Batch-prepare e-commerce product images for Amazon, Flipkart, and Meesho directly in your browser with automatic background removal, pure #FFFFFF white background, 85% product framing, and 2000x2000 px sRGB export.',
},
{
  slug: 'product-color-variants',
  title: 'Batch Product Color Variant Generator Online Free — Recolor Apparel & Mockups — SnapCat',
  description:
    'Upload one product photo (t-shirt, mug, or phone case), mask the surface once, and batch-export 10+ realistic color variants in a ZIP while preserving shadows and fabric texture locally.',
  h1: 'Batch Product Color-Variant Generator — Recolor Mockups & Apparel',
  body: 'Upload a single product photo, mask the apparel or merchandise area once with Magic Wand or Brush, and batch-export 10+ realistic color variants in a ZIP using luminosity-preserving HSL blending.',
},
{
  slug: 'stencil-maker',
  title: 'Photo to Stencil & Line Art Converter — Tattoo Transfer & Coloring Sheet Maker — SnapCat',
  description:
    'Convert any photo into crisp, printable outline stencils using local Canny edge detection and line-thinning. Built for tattoo thermal transfer paper, woodburning, and kids coloring pages.',
  h1: 'Thermal Stencil Line Extractor — Photo to Tattoo Stencil & Coloring Page',
  body: 'Convert any reference photo into clean, printable black-and-white outline stencils directly in your browser using Canny edge detection and non-maximum suppression line-thinning, with horizontal mirror flip and A4 PDF export.',
},
{
  slug: 'image-to-svg',
  title: 'PNG & JPG to SVG Vector Tracer Online Free — Convert Logos & Stencils to SVG — SnapCat',
  description:
    'Convert PNG, JPG, and WebP stencils, logos, signatures, and black-and-white line art into clean, scalable SVG paths and React JSX components 100% locally in your browser.',
  h1: 'Bitmap to SVG Vector Tracer — Convert Stencils & Line Art to Scalable SVG',
  body: 'Trace raster PNG, JPG, and WebP logos, stencils, and line art into infinitely scalable SVG vector paths and React JSX components directly in your browser with adjustable threshold, node simplification, and Bezier smoothing.',
},
{
  slug: 'mockup-placer',
  title: 'Free T-Shirt, Mug & Product Mockup Generator Online — Perspective Warp & Fabric Blending — SnapCat',
  description:
    'Overlay transparent logos and artwork onto t-shirts, hoodies, mugs, tote bags, and packaging boxes locally in your browser with 4-corner perspective warp, fabric crease displacement, and batch ZIP export.',
  h1: 'Artwork & Logo Mockup Placement Studio — Perspective Warp & Fabric Blending',
  body: 'Place transparent PNG or SVG logos and artwork onto t-shirts, mugs, tote bags, and packaging boxes directly in your browser using 4-corner perspective mesh warping, cloth crease displacement, and realistic fabric shadow blending.',
},
{
  slug: 'photo-to-origami',
  title: 'Printable 8-Page Mini-Zine & 3D Photo Cube PDF Generator (A4) — SnapCat',
  description:
    'Convert 6 to 8 photos into an auto-rotated, print-ready A4 PDF 8-page mini-zine (1 center cut, no glue) or foldable 3D 6-sided photo cube locally in your browser.',
  h1: '8-Page Mini-Zine & 3D Photo Cube Printable PDF Generator',
  body: 'Turn 6 to 8 photos into a print-ready A4 PDF 8-page mini-zine or foldable 3D 6-sided photo cube directly in your browser with automatic upside-down page imposition, fold creases, and cut guides.',
},
{
  slug: 'visual-crypto',
  title: 'Visual Cryptography Two-Share Secret Image Splitter Online Free — SnapCat',
  description:
    'Split any secret image, QR code, or confidential note into two random-looking noise shares (Share A & Share B) locally in your browser using Naor–Shamir visual cryptography, with live overlay alignment.',
  h1: 'Visual Cryptography Two-Share Secret Splitter — Naor–Shamir Scheme',
  body: 'Encrypt a secret image, QR code, or confidential note into two seemingly random black-and-white noise shares directly in your browser. Neither share reveals any information alone; stacking Share A and Share B on screen or on printed transparencies reveals the hidden secret.',
},
{
  slug: 'ultra-hdr-glow',
  title: 'Ultra HDR "Glow" Gain-Map Studio & HDR Stripper (ISO 21496-1) — SnapCat',
  description:
    'Paint custom HDR glow onto ordinary SDR photos using a WebGPU extended-range canvas and export genuine ISO 21496-1 + Ultra HDR JPEGs locally—or strip blinding HDR gain maps to clean SDR.',
  h1: 'Ultra HDR "Glow" Gain-Map Studio — Paint Selective HDR Highlights',
  body: 'Paint selective HDR luminance gain maps onto ordinary SDR photos directly in your browser using WebGPU extended-range rendering and export dual-standard ISO 21496-1 and Ultra HDR JPEGs, or strip gain maps from bright HDR photos.',
},
];

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const baseHtml = fs.readFileSync(templatePath, 'utf-8');

for (const route of ROUTES) {
  const url = `https://www.snapcat.in/${route.slug}`;
  const safeTitle = escapeHtml(route.title);
  const safeDesc = escapeHtml(route.description);

  let pageHtml = baseHtml
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${safeTitle}</title>`)
    .replace(
      /<meta name="title" content="[^"]*"\s*\/>/,
      `<meta name="title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
      `<meta name="description" content="${safeDesc}" />`
    )
    .replace(
      /<link rel="canonical" href="[^"]*"\s*\/>/,
      `<link rel="canonical" href="${url}" />`
    )
    .replace(
      /<meta property="og:url" content="[^"]*"\s*\/>/,
      `<meta property="og:url" content="${url}" />`
    )
    .replace(
      /<meta property="og:title" content="[^"]*"\s*\/>/,
      `<meta property="og:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/,
      `<meta property="og:description" content="${safeDesc}" />`
    )
    .replace(
      /<meta name="twitter:url" content="[^"]*"\s*\/>/,
      `<meta name="twitter:url" content="${url}" />`
    )
    .replace(
      /<meta name="twitter:title" content="[^"]*"\s*\/>/,
      `<meta name="twitter:title" content="${safeTitle}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/>/,
      `<meta name="twitter:description" content="${safeDesc}" />`
    )
    .replace(
      /<div id="root">[\s\S]*?<\/div>\s*<script type="module"/,
      `<div id="root">
      <main>
        <h1>${escapeHtml(route.h1)}</h1>
        <p>${escapeHtml(route.body)}</p>
        <nav aria-label="All SnapCat Tools">
          <a href="/">All Tools</a> |
          ${ROUTES.map((r) => `<a href="/${r.slug}">${escapeHtml(r.slug)}</a>`).join(' | ')}
        </nav>
      </main>
    </div>
    <script type="module"`
    );

  const routeDir = path.join(distDir, route.slug);
  fs.mkdirSync(routeDir, { recursive: true });
  fs.writeFileSync(path.join(routeDir, 'index.html'), pageHtml, 'utf-8');
  console.log(`Pre-rendered: /${route.slug}/index.html`);
}