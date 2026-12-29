import React, { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import { TABS } from './constants/toolConfig';
import { PDFMAN_TOOLS } from './constants/pdfmanTools';
import GlobalFileDropAndPaste from './components/GlobalFileDropAndPaste';
import CommandSearchModal from './components/CommandSearchModal';
import IncomingFilesHandler from './components/IncomingFilesHandler';
import PwaUpdatePrompt from './components/PwaUpdatePrompt';
import pdfManLogo from './assets/image/pdfMan_logo.png';

const ConvertTool = React.lazy(() => import('./tools/ConvertTool'));
const TransparentTool = React.lazy(() => import('./tools/TransparentTool'));
const PdfTool = React.lazy(() => import('./tools/PdfTool'));
const CompressPdfTool = React.lazy(() => import('./tools/CompressPdfTool'));
const MergePdfTool = React.lazy(() => import('./tools/MergePdfTool'));
const SplitPdfTool = React.lazy(() => import('./tools/SplitPdfTool'));
const PdfToWordTool = React.lazy(() => import('./tools/PdfToWordTool'));
const PdfToPptTool = React.lazy(() => import('./tools/PdfToPptTool'));
const PdfToExcelTool = React.lazy(() => import('./tools/PdfToExcelTool'));
const PdfToTextTool = React.lazy(() => import('./tools/PdfToTextTool'));
const PdfToImageTool = React.lazy(() => import('./tools/PdfToImageTool'));
const WordToPdfTool = React.lazy(() => import('./tools/WordToPdfTool'));
const PptToPdfTool = React.lazy(() => import('./tools/PptToPdfTool'));
const ExcelToPdfTool = React.lazy(() => import('./tools/ExcelToPdfTool'));
const OrganizePdfTool = React.lazy(() => import('./tools/OrganizePdfTool'));
const WatermarkPdfTool = React.lazy(() => import('./tools/WatermarkPdfTool'));
const ProtectPdfTool = React.lazy(() => import('./tools/ProtectPdfTool'));
const PdfManHub = React.lazy(() => import('./tools/PdfManHub'));
const EditorTool = React.lazy(() => import('./tools/EditorTool'));
const CompressTool = React.lazy(() => import('./tools/CompressTool'));
const ResizeTool = React.lazy(() => import('./tools/ResizeTool'));
const HtmlToImageTool = React.lazy(() => import('./tools/HtmlToImageTool'));
const WatermarkTool = React.lazy(() => import('./tools/WatermarkTool'));
const UpscaleTool = React.lazy(() => import('./tools/UpscaleTool'));
const MagicEraserTool = React.lazy(() => import('./tools/MagicEraserTool'));
const PassportPhotoTool = React.lazy(() => import('./tools/PassportPhotoTool'));
const BlurImageTool = React.lazy(() => import('./tools/BlurImageTool'));
const ImageToTextTool = React.lazy(() => import('./tools/ImageToTextTool'));
const RemoveExifTool = React.lazy(() => import('./tools/RemoveExifTool'));
const ColorPickerTool = React.lazy(() => import('./tools/ColorPickerTool'));
const CollageMakerTool = React.lazy(() => import('./tools/CollageMakerTool'));
const QrCodeTool = React.lazy(() => import('./tools/QrCodeTool'));
const ImageToBase64Tool = React.lazy(() => import('./tools/ImageToBase64Tool'));
const StickerPackBuilderTool = React.lazy(() => import('./tools/StickerPackBuilderTool'));
const MarketplaceFixerTool = React.lazy(() => import('./tools/MarketplaceFixerTool'));
const ProductColorVariantsTool = React.lazy(() => import('./tools/ProductColorVariantsTool'));
const StencilMakerTool = React.lazy(() => import('./tools/StencilMakerTool'));
const ImageToSvgTool = React.lazy(() => import('./tools/ImageToSvgTool'));
const MockupPlacerTool = React.lazy(() => import('./tools/MockupPlacerTool'));
const PhotoOrigamiTool = React.lazy(() => import('./tools/PhotoOrigamiTool'));
const VisualCryptoTool = React.lazy(() => import('./tools/VisualCryptoTool'));
const UltraHdrGlowTool = React.lazy(() => import('./tools/UltraHdrGlowTool'));
const UnlockPdfTool = React.lazy(() => import('./tools/UnlockPdfTool'));
const PdfEditorTool = React.lazy(() => import('./tools/PdfEditorTool'));
const SplitWordTool = React.lazy(() => import('./tools/SplitWordTool'));
const MergeWordTool = React.lazy(() => import('./tools/MergeWordTool'));

const IMAGE_CATEGORIES = [
  'All',
  'Optimize & Edit',
  'AI & HDR Studio',
  'E-Commerce & Print',
  'Convert & Vector',
  'Privacy & Utilities',
];

const TOOL_CARDS = [
  {
    id: TABS.COMPRESS,
    category: 'Optimize & Edit',
    title: 'Compress IMAGE',
    desc: 'Compress JPG, PNG, SVG or WebP with best quality and file size down to 5 KB.',
    icon: 'bi-file-earmark-zip-fill',
    badge: 'Popular',
    iconColor: '#0ea5e9',
    seoTitle: 'Free Image Compressor down to 5 KB & 20 KB',
  },
  {
    id: TABS.PDFMAN,
    category: 'Convert & Vector',
    title: 'PDFMan Tools',
    desc: 'Merge, split, compress, and convert PDF to Word, Excel, PPT, Text & Images in-browser.',
    icon: 'bi-file-earmark-pdf-fill',
    iconImg: pdfManLogo,
    badge: 'PDF Suite',
    iconColor: '#ef4444',
    seoTitle: 'PDFMan — Free Online PDF Tools (Merge, Split, Compress, Convert)',
  },
  {
    id: TABS.UPSCALE,
    category: 'AI & HDR Studio',
    title: 'AI Upscale 4×',
    desc: 'Enhance low-resolution photos and blurry scans up to 4× HD locally via WebAssembly AI.',
    icon: 'bi-stars',
    badge: 'New AI',
    iconColor: '#a855f7',
    seoTitle: 'Free 4x AI Image Upscaler & Photo Enhancer (No Upload)',
  },
  {
    id: TABS.MAGIC_ERASER,
    category: 'AI & HDR Studio',
    title: 'Magic Eraser',
    desc: 'Brush over unwanted objects, blemishes, or text to erase them seamlessly with local AI.',
    icon: 'bi-magic',
    badge: 'New AI',
    iconColor: '#f43f5e',
    seoTitle: 'Free AI Object Remover & Magic Eraser in Browser',
  },
  {
    id: TABS.TRANSPARENT,
    category: 'AI & HDR Studio',
    title: 'Transparent PNG',
    desc: 'Remove backgrounds with AI cutout, color keyer, and studio backdrops.',
    icon: 'bi-eraser-fill',
    badge: 'AI Smart',
    iconColor: '#f97316',
    seoTitle: 'In-Browser AI Background Remover & Cutout',
  },
  {
    id: TABS.RESIZE,
    category: 'Optimize & Edit',
    title: 'Resize IMAGE',
    desc: 'Define new pixel dimensions or scale by percentage in bulk.',
    icon: 'bi-arrows-angle-expand',
    iconColor: '#8b5cf6',
    seoTitle: 'Bulk Image Resizer with Exact Dimensions',
  },
  {
    id: TABS.CONVERT,
    category: 'Convert & Vector',
    title: 'Convert Format',
    desc: 'Convert any image to WebP, PNG, or JPG in bulk with custom quality.',
    icon: 'bi-arrow-repeat',
    iconColor: '#10b981',
    seoTitle: 'Fast Image Converter (JPG, PNG, WebP, HEIC)',
  },
  {
    id: TABS.PDF,
    category: 'Convert & Vector',
    title: 'Images to PDF',
    desc: 'Combine multiple photos into a clean, printable A4 PDF document.',
    icon: 'bi-file-earmark-pdf-fill',
    iconColor: '#ef4444',
    seoTitle: 'Convert Photos & Documents to A4 PDF',
  },
  {
    id: TABS.EDITOR,
    category: 'Optimize & Edit',
    title: 'Crop & Edit',
    desc: 'Crop, rotate, and adjust aspect ratios for social media and documents.',
    icon: 'bi-crop',
    iconColor: '#f59e0b',
    seoTitle: 'Free Online Image Cropper & Aspect Ratio Tool',
  },
  {
    id: TABS.HTML_TO_IMAGE,
    category: 'Convert & Vector',
    title: 'HTML to IMAGE',
    desc: 'Convert any web page URL or raw HTML/CSS into a high-DPI JPG or PNG.',
    icon: 'bi-globe2',
    badge: 'URL & Code',
    iconColor: '#ec4899',
    seoTitle: 'HTML and Webpage Snapshot to High-Res Image',
  },
  {
    id: TABS.WATERMARK,
    category: 'Optimize & Edit',
    title: 'Watermark IMAGE',
    desc: 'Stamp an image or text over your photos in seconds. Choose typography, transparency and position.',
    icon: 'bi-shield-shaded',
    iconColor: '#06b6d4',
    seoTitle: 'Batch Watermark Photos with Text or Logo',
  },
  {
    id: TABS.PASSPORT_PHOTO,
    category: 'Optimize & Edit',
    title: 'Passport & Exam Photo',
    desc: 'Crop to Indian Passport (35×45mm), UPSC/SSC, IBPS, or US Visa sizes, compress to 20KB–50KB, and export a 4×6" print sheet.',
    icon: 'bi-person-bounding-box',
    badge: 'New',
    iconColor: '#0ea5e9',
    seoTitle: 'Passport Size Photo Maker & Exam Form Resizer Online Free (20KB–50KB)',
  },
  {
    id: TABS.BLUR_IMAGE,
    category: 'Optimize & Edit',
    title: 'Blur & Redact Image',
    desc: 'Blur faces, pixelate numbers, or blackout sensitive info on photos & screenshots locally.',
    icon: 'bi-eye-slash-fill',
    badge: 'New',
    iconColor: '#6366f1',
    seoTitle: 'Blur Face & Censor Sensitive Info in Image Online Free',
  },
  {
    id: TABS.IMAGE_TO_TEXT,
    category: 'Convert & Vector',
    title: 'Image to Text (OCR)',
    desc: 'Extract editable text from screenshots & scanned notes in 100+ languages (English, Hindi, Marathi, Telugu, Tamil & more).',
    icon: 'bi-file-text-fill',
    badge: 'New',
    iconColor: '#14b8a6',
    seoTitle: 'Image to Text Converter (OCR) Online Free — 100+ Languages',
  },
  {
    id: TABS.REMOVE_EXIF,
    category: 'Privacy & Utilities',
    title: 'Remove EXIF & GPS Data',
    desc: 'Inspect hidden GPS coordinates, camera model & timestamps, and strip all metadata locally.',
    icon: 'bi-shield-check',
    badge: 'New',
    iconColor: '#22c55e',
    seoTitle: 'Remove EXIF & GPS Metadata from Photos Online Free — EXIF Viewer',
  },
  {
    id: TABS.COLOR_PICKER,
    category: 'Privacy & Utilities',
    title: 'Color Picker & Palette',
    desc: 'Pick exact HEX, RGB & HSL colors from any photo and extract dominant palettes locally.',
    icon: 'bi-eyedropper',
    badge: 'New',
    iconColor: '#ec4899',
    seoTitle: 'Image Color Picker & Palette Extractor Online Free — HEX, RGB & HSL',
  },
  {
    id: TABS.COLLAGE_MAKER,
    category: 'Optimize & Edit',
    title: 'Photo Collage Maker',
    desc: 'Combine 2 to 9 photos into Before & After splits, 2×2 grids, or 3×3 layouts locally.',
    icon: 'bi-grid-1x2-fill',
    badge: 'New',
    iconColor: '#f59e0b',
    seoTitle: 'Free Online Photo Collage & Grid Maker — No Watermark, No Upload',
  },
  {
    id: TABS.QR_CODE,
    category: 'Privacy & Utilities',
    title: 'QR Code Maker & Scanner',
    desc: 'Generate custom QR codes (URL, UPI payment, Wi-Fi, Text) with logo & scan QR images locally.',
    icon: 'bi-qr-code',
    badge: 'New',
    iconColor: '#8b5cf6',
    seoTitle: 'Free QR Code Generator & Scanner Online — UPI, Wi-Fi, URL & Logo (PNG/SVG)',
  },
  {
    id: TABS.IMAGE_TO_BASE64,
    category: 'Convert & Vector',
    title: 'Image to Base64 & Decoder',
    desc: 'Convert images to Base64 / Data URI strings (HTML & CSS) or decode Base64 back to images.',
    icon: 'bi-code-square',
    badge: 'New',
    iconColor: '#3b82f6',
    seoTitle: 'Image to Base64 & Data URI Converter / Decoder Online Free',
  },
  {
    id: TABS.STICKER_MAKER,
    category: 'E-Commerce & Print',
    title: 'Batch Die-Cut Sticker Maker',
    desc: 'Drop 5–10 photos, strip backgrounds locally, add white die-cut outlines & export a 512×512 WebP WhatsApp/Telegram ZIP pack.',
    icon: 'bi-emoji-smile-fill',
    badge: 'New',
    iconColor: '#f97316',
    seoTitle: 'Batch WhatsApp & Telegram Die-Cut Sticker Pack Maker Online Free (512×512 WebP)',
  },
  {
    id: TABS.MARKETPLACE_FIXER,
    category: 'E-Commerce & Print',
    title: 'Amazon & Flipkart Photo Fixer',
    desc: 'Batch-apply pure #FFFFFF background, 85% product framing, 2000×2000 px sizing & sRGB output locally.',
    icon: 'bi-shop-window',
    badge: 'New',
    iconColor: '#10b981',
    seoTitle: 'Amazon, Flipkart & Meesho Product Photo Compliance Auto-Fixer (2000×2000 #FFFFFF)',
  },
  {
    id: TABS.PRODUCT_VARIANTS,
    category: 'E-Commerce & Print',
    title: 'Product Color-Variant Maker',
    desc: 'Mask a t-shirt, mug, or phone case once and batch-export 10+ realistic color variants in a ZIP.',
    icon: 'bi-palette2',
    badge: 'New',
    iconColor: '#a855f7',
    seoTitle: 'Batch Product Color Variant Generator Online Free — Recolor T-Shirts, Mugs & Mockups',
  },
  {
    id: TABS.STENCIL_MAKER,
    category: 'E-Commerce & Print',
    title: 'Thermal Stencil Line Extractor',
    desc: 'Convert any photo into crisp line-thinned outlines for tattoo stencils, woodburning, or coloring sheets.',
    icon: 'bi-vector-pen',
    badge: 'New',
    iconColor: '#64748b',
    seoTitle: 'Photo to Stencil & Line Art Converter Online Free — Tattoo Transfer & Coloring Pages',
  },
  {
    id: TABS.IMAGE_TO_SVG,
    category: 'Convert & Vector',
    title: 'Bitmap to SVG Vector Tracer',
    desc: 'Trace stencils, logos, signatures & black-and-white line art into infinitely scalable SVG paths & JSX locally.',
    icon: 'bi-bezier2',
    badge: 'New',
    iconColor: '#06b6d4',
    seoTitle: 'PNG & JPG to SVG Vector Tracer Online Free — Convert Stencils & Logos to Scalable Vector',
  },
  {
    id: TABS.MOCKUP_PLACER,
    category: 'E-Commerce & Print',
    title: 'Artwork & Logo Mockup Studio',
    desc: 'Place transparent logos onto t-shirts, mugs & boxes with 4-corner perspective warp and fabric shadow blending.',
    icon: 'bi-layers-half',
    badge: 'New',
    iconColor: '#f43f5e',
    seoTitle: 'Free T-Shirt, Mug & Product Mockup Generator Online — Perspective Warp & Fabric Blending',
  },
  {
    id: TABS.PHOTO_ORIGAMI,
    category: 'E-Commerce & Print',
    title: '8-Page Zine & 3D Cube Maker',
    desc: 'Turn 6–8 photos into an auto-rotated printable A4 PDF mini-zine or foldable 3D photo cube locally.',
    icon: 'bi-book-half',
    badge: 'New',
    iconColor: '#f59e0b',
    seoTitle: 'Printable 8-Page Mini-Zine & 3D Photo Cube Generator Online Free (A4 PDF)',
  },
  {
    id: TABS.VISUAL_CRYPTO,
    category: 'Privacy & Utilities',
    title: 'Visual Cryptography Splitter',
    desc: 'Split a secret image, QR code, or note into 2 random noise PNGs—overlay them on screen or print to reveal.',
    icon: 'bi-shield-lock-fill',
    badge: 'New',
    iconColor: '#0ea5e9',
    seoTitle: 'Visual Cryptography Two-Share Secret Image Splitter Online Free (Naor–Shamir)',
  },
  {
    id: TABS.ULTRA_HDR_GLOW,
    category: 'AI & HDR Studio',
    title: 'Ultra HDR "Glow" Studio',
    desc: 'Paint custom HDR brightness onto SDR photos on a WebGPU canvas & export ISO 21496-1 Ultra HDR JPEGs—or strip blinding HDR.',
    icon: 'bi-brightness-high-fill',
    badge: 'New',
    iconColor: '#f97316',
    seoTitle: 'Ultra HDR Gain-Map Glow Editor & HDR-to-SDR Stripper Online Free (ISO 21496-1)',
  },
];

// Deduplicated unified catalog for Ctrl+K search & Pinned Favorites across both suites
const ALL_SEARCHABLE_TOOLS = [
  ...TOOL_CARDS.map((t) => ({
    ...t,
    suite: t.id === TABS.PDFMAN ? 'pdfman' : 'image',
  })),
  ...PDFMAN_TOOLS.filter((pt) => pt.ready && !TOOL_CARDS.some((tc) => tc.id === pt.id)).map((pt) => ({
    ...pt,
    suite: 'pdfman',
  })),
];

const ALL_ROUTE_META = [
  ...TOOL_CARDS,
  ...PDFMAN_TOOLS.filter((pt) => !TOOL_CARDS.some((tc) => tc.id === pt.id)),
];

const FAVORITES_STORAGE_KEY = 'snapcat_pinned_favorites';
const RECENTS_STORAGE_KEY = 'snapcat_recent_tools';

const readStoredIds = (key) => {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const validTabValues = Object.values(TABS);

const getTabFromLocation = () => {
  const pathSlug = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (validTabValues.includes(pathSlug)) return pathSlug;

  const hashSlug = window.location.hash.replace('#', '').toLowerCase();
  if (validTabValues.includes(hashSlug)) return hashSlug;

  return null;
};

const setMetaProperty = (prop, value) => {
  let tag = document.querySelector(`meta[property="${prop}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute('property', prop);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', value);
};

export default function App() {
  const [activeTab, setActiveTab] = useState(getTabFromLocation);
  const [imageCategory, setImageCategory] = useState('All');
  const [switchOpen, setSwitchOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [favorites, setFavorites] = useState(() => readStoredIds(FAVORITES_STORAGE_KEY));
  const [recentIds, setRecentIds] = useState(() => readStoredIds(RECENTS_STORAGE_KEY));
  const switchDropdownRef = useRef(null);

  const isMac =
    typeof navigator !== 'undefined' &&
    /mac|iphone|ipad|ipod/i.test(navigator.userAgent);

  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('snapcat_theme');
    if (saved) return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-bs-theme', theme);
    localStorage.setItem('snapcat_theme', theme);
  }, [theme]);

  // Persist Pinned Favorites
  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
    } catch {
      // Ignore storage errors
    }
  }, [favorites]);

  // Persist Recently Used Tools
  useEffect(() => {
    try {
      localStorage.setItem(RECENTS_STORAGE_KEY, JSON.stringify(recentIds));
    } catch {
      // Ignore storage errors
    }
  }, [recentIds]);

  // Global Ctrl+K / Cmd+K shortcut to open/toggle Instant Search
  useEffect(() => {
    const handleGlobalShortcut = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalShortcut);
    return () => window.removeEventListener('keydown', handleGlobalShortcut);
  }, []);

  const toggleFavorite = (toolId) => {
    setFavorites((prev) =>
      prev.includes(toolId) ? prev.filter((id) => id !== toolId) : [toolId, ...prev]
    );
  };

  const navigateToTab = (tabId) => {
    const targetPath = tabId ? `/${tabId}` : '/';
    if (window.location.pathname !== targetPath || window.location.hash) {
      window.history.pushState({}, '', targetPath);
    }
    if (!tabId) {
      setImageCategory('All');
    } else if (tabId !== TABS.PDFMAN) {
      setRecentIds((prev) => [tabId, ...prev.filter((id) => id !== tabId)].slice(0, 6));
    }
    setActiveTab(tabId);
    setSwitchOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const descTag = document.querySelector('meta[name="description"]');
    let canonicalTag = document.querySelector('link[rel="canonical"]');
    if (!canonicalTag) {
      canonicalTag = document.createElement('link');
      canonicalTag.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalTag);
    }

    if (window.location.hash && activeTab) {
      window.history.replaceState({}, '', `/${activeTab}`);
    }

    if (activeTab) {
      const meta = ALL_ROUTE_META.find((t) => t.id === activeTab);
      const currentUrl = `https://www.snapcat.in/${activeTab}`;
      canonicalTag.setAttribute('href', currentUrl);

      if (meta) {
        const currentTitle = `${meta.seoTitle || meta.title} — SnapCat`;
        const currentDesc = `${meta.desc} Process files 100% locally on your device with zero cloud uploads.`;
        document.title = currentTitle;
        if (descTag) descTag.setAttribute('content', currentDesc);
        setMetaProperty('og:url', currentUrl);
        setMetaProperty('og:title', currentTitle);
        setMetaProperty('og:description', currentDesc);
      }
    } else {
      const homeUrl = 'https://www.snapcat.in/';
      const homeTitle = 'SnapCat — Fast, Free & 100% Private In-Browser Image & PDF Suite';
      const homeDesc =
        'Convert, compress down to 5 KB, merge & compress PDFs, upscale 4x, erase objects, remove backgrounds, and crop 100% locally in your browser.';
      canonicalTag.setAttribute('href', homeUrl);
      document.title = homeTitle;
      if (descTag) descTag.setAttribute('content', homeDesc);
      setMetaProperty('og:url', homeUrl);
      setMetaProperty('og:title', homeTitle);
      setMetaProperty('og:description', homeDesc);
    }
  }, [activeTab]);

  useEffect(() => {
    const handlePopState = () => {
      setActiveTab(getTabFromLocation());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (switchDropdownRef.current && !switchDropdownRef.current.contains(e.target)) {
        setSwitchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleClipboardButtonClick = async () => {
    try {
      const items = await navigator.clipboard.read();
      const files = [];
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          const ext = imgType.split('/')[1] || 'png';
          files.push(new File([blob], `clipboard-${Date.now()}.${ext}`, { type: imgType }));
        }
      }
      if (files.length > 0) {
        const dt = new DataTransfer();
        files.forEach((f) => dt.items.add(f));
        const input = document.querySelector('main input[type="file"]');
        if (input) {
          input.files = dt.files;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
      } else {
        alert('No image found in clipboard. Copy an image or take a screenshot first.');
      }
    } catch {
      alert('Press Ctrl+V (or Cmd+V on Mac) anywhere on the page to paste your copied image.');
    }
  };

  const isPdfManTool =
    activeTab !== null &&
    activeTab !== TABS.PDF &&
    PDFMAN_TOOLS.some((t) => t.id === activeTab);

  const activeToolMeta = ALL_ROUTE_META.find((t) => t.id === activeTab);
  const switcherList = isPdfManTool ? PDFMAN_TOOLS.filter((t) => t.ready) : TOOL_CARDS;
  const filteredToolCards = TOOL_CARDS.filter(
    (tool) => imageCategory === 'All' || tool.category === imageCategory
  );

  const pinnedTools = useMemo(
    () =>
      favorites
        .map((id) => ALL_SEARCHABLE_TOOLS.find((t) => t.id === id))
        .filter(Boolean),
    [favorites]
  );

  const isCurrentPinned = activeTab ? favorites.includes(activeTab) : false;

  return (
    <div className="d-flex flex-column min-vh-100">
      <GlobalFileDropAndPaste activeTab={activeTab} />

      <IncomingFilesHandler
        tools={ALL_SEARCHABLE_TOOLS}
        favorites={favorites}
        onSelectTool={(tabId) => navigateToTab(tabId)}
      />

      <PwaUpdatePrompt />
      

      <CommandSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        tools={ALL_SEARCHABLE_TOOLS}
        favorites={favorites}
        onToggleFavorite={toggleFavorite}
        recentIds={recentIds}
        onSelectTool={(toolId) => navigateToTab(toolId)}
        activeTab={activeTab}
      />

      <Navbar
        theme={theme}
        onToggleTheme={toggleTheme}
        onHomeClick={() => navigateToTab(null)}
        activeTab={activeTab}
        onSelectTab={(tabId) => navigateToTab(tabId)}
        onOpenSearch={() => setSearchOpen(true)}
        toolCards={TOOL_CARDS}
        pdfmanTools={PDFMAN_TOOLS}
      />

      <main className="container my-4 my-md-5 flex-grow-1" style={{ maxWidth: '1050px' }}>
        {activeTab === null ? (
          <>
            <div className="text-center mb-4">
              <h1 className="fw-bolder mb-2 text-body display-6">
                Every tool you need to work with images in <span style={{ color: 'var(--primary-orange)' }}>one place</span>
              </h1>
              <p className="text-secondary mx-auto mb-3" style={{ maxWidth: '680px' }}>
                Every tool 100% free, private, and running directly in your browser. Zero file uploads, zero server tracking.
              </p>

              {/* Inline Instant Search Trigger Bar */}
              <div className="mx-auto mb-4" style={{ maxWidth: '520px' }}>
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="w-100 d-flex align-items-center justify-content-between gap-2 px-3 py-2 rounded-pill border bg-body shadow-sm text-secondary"
                  style={{ cursor: 'pointer', fontSize: '0.88rem' }}
                >
                  <span
                    className="d-flex align-items-center gap-2 text-truncate"
                    style={{ minWidth: 0, flex: '1 1 0%', textAlign: 'left' }}
                  >
                    <i className="bi bi-search flex-shrink-0" style={{ color: 'var(--primary-orange)' }}></i>
                    <span className="text-truncate d-inline d-sm-none">Search 40+ image &amp; PDF tools...</span>
                    <span className="text-truncate d-none d-sm-inline">Search 40+ image &amp; PDF tools (5KB, passport, merge)...</span>
                  </span>
                  <kbd
                    className="d-none d-sm-inline px-2 py-0 rounded bg-body-tertiary border text-secondary flex-shrink-0"
                    style={{ fontSize: '0.72rem' }}
                  >
                    {isMac ? '⌘K' : 'Ctrl K'}
                  </kbd>
                </button>
              </div>

              {/* Pinned Favorites Quick-Access Strip */}
              {pinnedTools.length > 0 && (
                <div className="mb-4 p-3 rounded-4 bg-body border shadow-sm text-start">
                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <span className="small fw-bold text-body d-flex align-items-center gap-1.5">
                      <i className="bi bi-star-fill text-warning"></i>
                      <span>Pinned Favorites</span>
                    </span>
                    <span className="text-secondary" style={{ fontSize: '0.72rem' }}>
                      Saved locally on your device
                    </span>
                  </div>

                  <div className="d-flex flex-wrap gap-2">
                    {pinnedTools.map((tool) => (
                      <div
                        key={tool.id}
                        className="d-inline-flex align-items-center rounded-pill border bg-body-tertiary pe-1"
                      >
                        <a
                          href={`/${tool.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            navigateToTab(tool.id);
                          }}
                          className="d-inline-flex align-items-center gap-1.5 px-3 py-1.5 text-decoration-none text-body small fw-semibold"
                        >
                          {tool.iconImg ? (
                            <img
                              src={tool.iconImg}
                              alt=""
                              style={{ width: '16px', height: '16px', objectFit: 'contain' }}
                            />
                          ) : (
                            <i
                              className={`bi ${tool.icon}`}
                              style={{ color: tool.iconColor || '#f97316' }}
                            ></i>
                          )}
                          <span>{tool.title}</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => toggleFavorite(tool.id)}
                          title={`Unpin ${tool.title}`}
                          aria-label={`Unpin ${tool.title}`}
                          className="btn btn-sm border-0 rounded-circle text-secondary p-0 d-inline-flex align-items-center justify-content-center"
                          style={{ width: '24px', height: '24px' }}
                        >
                          <i className="bi bi-x"></i>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Category Filter Pills (Matches PDFMan Hub) */}
              <div className="d-flex flex-wrap justify-content-center gap-2">
                {IMAGE_CATEGORIES.map((cat) => {
                  const isSelected = imageCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setImageCategory(cat)}
                      className={`btn btn-sm rounded-pill px-3 py-1.5 fw-semibold ${
                        isSelected
                          ? 'btn-snapcat text-white shadow-sm'
                          : 'btn-outline-secondary bg-body text-body'
                      }`}
                      style={{
                        fontSize: '0.82rem',
                        borderColor: isSelected ? 'var(--primary-orange)' : 'var(--bs-border-color)',
                      }}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="row g-4">
              {filteredToolCards.map((tool) => {
                const isPinned = favorites.includes(tool.id);
                return (
                  <div key={tool.id} className="col-12 col-sm-6 col-lg-4">
                    <a
                      href={`/${tool.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateToTab(tool.id);
                      }}
                      className="card h-100 border-0 bg-body shadow-sm rounded-4 p-4 tool-card position-relative text-decoration-none"
                      style={{
                        cursor: 'pointer',
                        border: '1px solid var(--bs-border-color-translucent)',
                      }}
                    >
                      {/* Top-Right: Optional Badge + Pin Favorite Star */}
                      <div className="position-absolute top-0 end-0 m-3 d-flex align-items-center gap-1.5">
                        {tool.badge && (
                          <span
                            className="badge px-2.5 py-1 rounded-pill"
                            style={{
                              backgroundColor: 'rgba(249, 115, 22, 0.12)',
                              color: 'var(--primary-orange)',
                              fontSize: '0.72rem',
                              fontWeight: 600,
                            }}
                          >
                            {tool.badge}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            toggleFavorite(tool.id);
                          }}
                          title={isPinned ? 'Unpin from Favorites' : 'Pin to Favorites'}
                          aria-label={isPinned ? `Unpin ${tool.title}` : `Pin ${tool.title}`}
                          className="btn btn-sm border-0 rounded-circle p-0 d-inline-flex align-items-center justify-content-center"
                          style={{
                            width: '28px',
                            height: '28px',
                            color: isPinned ? '#f59e0b' : 'var(--bs-secondary-color)',
                            backgroundColor: isPinned ? 'rgba(245, 158, 11, 0.14)' : 'transparent',
                          }}
                        >
                          <i className={`bi ${isPinned ? 'bi-star-fill' : 'bi-star'} small`}></i>
                        </button>
                      </div>

                      <div
                        className="rounded-3 d-inline-flex align-items-center justify-content-center mb-3 overflow-hidden"
                        style={{
                          width: '56px',
                          height: '56px',
                          backgroundColor: tool.iconImg ? 'transparent' : `${tool.iconColor || '#f97316'}15`,
                          color: tool.iconColor || '#f97316',
                        }}
                      >
                        {tool.iconImg ? (
                          <img
                            src={tool.iconImg}
                            alt={`${tool.title} Logo`}
                            className="img-fluid"
                            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                          />
                        ) : (
                          <i className={`bi ${tool.icon} fs-3`}></i>
                        )}
                      </div>

                      <h2 className="h5 fw-bold mb-2 text-body">{tool.title}</h2>
                      <p className="text-secondary small mb-0 flex-grow-1">{tool.desc}</p>
                    </a>
                  </div>
                );
              })}
            </div>

            <section className="mt-5 pt-5 border-top">
              <div className="text-center mb-4">
                <h2 className="h4 fw-bold text-body">Why Use SnapCat for Image &amp; PDF Editing?</h2>
                <p className="text-secondary small mx-auto" style={{ maxWidth: '600px' }}>
                  A complete suite built for speed, exam document compliance, and total user privacy.
                </p>
              </div>

              <div className="row g-4 text-secondary small">
                <div className="col-12 col-md-4">
                  <div className="p-3 rounded-4 bg-body border h-100 shadow-sm">
                    <h3 className="h6 fw-bold text-body mb-2 d-flex align-items-center gap-2">
                      <i className="bi bi-shield-check text-success fs-5"></i> 100% Client-Side Privacy
                    </h3>
                    <p className="mb-0">
                      Standard converters upload your sensitive photos, identity cards, and personal documents to foreign servers. SnapCat runs locally inside your browser via Canvas API and WebAssembly. Your files never touch any server.
                    </p>
                  </div>
                </div>

                <div className="col-12 col-md-4">
                  <div className="p-3 rounded-4 bg-body border h-100 shadow-sm">
                    <h3 className="h6 fw-bold text-body mb-2 d-flex align-items-center gap-2">
                      <i className="bi bi-file-earmark-check text-primary fs-5"></i> Exam &amp; Portal Ready (5 KB – 500 KB)
                    </h3>
                    <p className="mb-0">
                      Government portals (SSC, UPSC, state examinations, visa applications) impose strict size ceilings. SnapCat includes smart presets to compress photos, signatures, and PDFs down to exact targets without blurry pixelation.
                    </p>
                  </div>
                </div>

                <div className="col-12 col-md-4">
                  <div className="p-3 rounded-4 bg-body border h-100 shadow-sm">
                    <h3 className="h6 fw-bold text-body mb-2 d-flex align-items-center gap-2">
                      <i className="bi bi-lightning-charge-fill text-warning fs-5"></i> Zero Bandwidth Waste
                    </h3>
                    <p className="mb-0">
                      Processing happens instantly on your device hardware. You never waste time or mobile data waiting for massive high-resolution photos or PDFs to upload and download.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </>
        ) : activeTab === TABS.PDFMAN ? (
          <Suspense fallback={<div className="text-center py-5 text-secondary">Loading PDFMan...</div>}>
            <PdfManHub onSelectTool={(toolId) => navigateToTab(toolId)} favorites={favorites} onToggleFavorite={toggleFavorite} />
          </Suspense>
        ) : (
          <div>
            <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-4">
              <a
                href={isPdfManTool ? `/${TABS.PDFMAN}` : '/'}
                onClick={(e) => {
                  e.preventDefault();
                  navigateToTab(isPdfManTool ? TABS.PDFMAN : null);
                }}
                className="btn btn-sm btn-outline-secondary rounded-pill px-3 d-flex align-items-center gap-1.5"
              >
                <i className="bi bi-arrow-left"></i>
                <span>{isPdfManTool ? 'All PDFMan Tools' : 'All Image Tools'}</span>
              </a>

              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleFavorite(activeTab)}
                  className={`btn btn-sm rounded-pill px-3 d-flex align-items-center gap-1.5 ${
                    isCurrentPinned ? 'btn-warning text-dark fw-semibold' : 'btn-outline-secondary'
                  }`}
                  title={isCurrentPinned ? 'Unpin from Favorites' : 'Pin to Favorites'}
                >
                  <i className={`bi ${isCurrentPinned ? 'bi-star-fill' : 'bi-star'}`}></i>
                  <span className="d-none d-sm-inline">{isCurrentPinned ? 'Pinned' : 'Pin'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleClipboardButtonClick}
                  className="btn btn-sm btn-outline-secondary rounded-pill px-3 d-flex align-items-center gap-1.5"
                  title="Paste image from clipboard (Ctrl+V)"
                >
                  <i className="bi bi-clipboard-plus"></i>
                  <span>Paste</span>
                </button>

                <div className="position-relative" ref={switchDropdownRef}>
                  <button
                    className="btn btn-sm btn-outline-secondary rounded-pill px-3 d-flex align-items-center gap-1.5"
                    type="button"
                    onClick={() => setSwitchOpen((prev) => !prev)}
                  >
                    <i className={`bi ${activeToolMeta?.icon}`} style={{ color: activeToolMeta?.iconColor }}></i>
                    <span>Switch Tool</span>
                    <i className={`bi bi-chevron-${switchOpen ? 'up' : 'down'} small ms-1`}></i>
                  </button>

                  {switchOpen && (
                    <ul
                      className="dropdown-menu show shadow border rounded-3 py-2 position-absolute end-0 mt-2"
                      style={{
                        zIndex: 1050,
                        minWidth: '230px',
                        backgroundColor: 'var(--app-surface)',
                        borderColor: 'var(--app-border)',
                      }}
                    >
                      {switcherList.slice(0, 10).map((tool) => (
                        <li key={tool.id}>
                          <a
                            href={`/${tool.id}`}
                            onClick={(e) => {
                              e.preventDefault();
                              navigateToTab(tool.id);
                            }}
                            className={`dropdown-item d-flex align-items-center gap-2 small px-3 py-2 ${
                              activeTab === tool.id
                                ? isPdfManTool
                                  ? 'active bg-danger text-white'
                                  : 'active btn-snapcat'
                                : 'text-body'
                            }`}
                          >
                            {tool.iconImg ? (
                              <img
                                src={tool.iconImg}
                                alt=""
                                style={{ width: '18px', height: '18px', objectFit: 'contain' }}
                              />
                            ) : (
                              <i
                                className={`bi ${tool.icon}`}
                                style={{ color: activeTab === tool.id ? '#ffffff' : tool.iconColor, width: '18px' }}
                              ></i>
                            )}
                            <span>{tool.title}</span>
                          </a>
                        </li>
                      ))}

                      <li className="border-top mt-1 pt-1">
                        <a
                          href={isPdfManTool ? `/${TABS.PDFMAN}` : '/'}
                          onClick={(e) => {
                            e.preventDefault();
                            navigateToTab(isPdfManTool ? TABS.PDFMAN : null);
                          }}
                          className="dropdown-item d-flex align-items-center justify-content-center gap-2 small fw-semibold px-3 py-2"
                          style={{ color: isPdfManTool ? '#ef4444' : 'var(--primary-orange)' }}
                        >
                          <i className="bi bi-grid-fill"></i>
                          <span>{isPdfManTool ? 'Show All PDFMan Tools' : 'Show All Image Tools'}</span>
                        </a>
                      </li>
                    </ul>
                  )}
                </div>
              </div>
            </div>

            {activeToolMeta && (
              <div className="text-center mb-4">
                <h1 className="h3 fw-bold text-body mb-1">{activeToolMeta.title}</h1>
                <p className="text-secondary small mb-0">{activeToolMeta.desc}</p>
              </div>
            )}

            <div className="tab-content">
              <Suspense fallback={<div className="text-center py-5 text-secondary">Loading tool...</div>}>
                {activeTab === TABS.COMPRESS && <CompressTool />}
                {activeTab === TABS.COMPRESS_PDF && <CompressPdfTool />}
                {activeTab === TABS.MERGE_PDF && <MergePdfTool />}
                {activeTab === TABS.SPLIT_PDF && <SplitPdfTool />}
                {activeTab === TABS.PDF_TO_WORD && <PdfToWordTool />}
                {activeTab === TABS.PDF_TO_PPT && <PdfToPptTool />}
                {activeTab === TABS.PDF_TO_EXCEL && <PdfToExcelTool />}
                {activeTab === TABS.PDF_TO_TEXT && <PdfToTextTool />}
                {activeTab === TABS.PDF_TO_IMAGE && <PdfToImageTool />}
                {activeTab === TABS.WORD_TO_PDF && <WordToPdfTool />}
                {activeTab === TABS.PPT_TO_PDF && <PptToPdfTool />}
                {activeTab === TABS.EXCEL_TO_PDF && <ExcelToPdfTool />}
                {activeTab === TABS.ORGANIZE_PDF && <OrganizePdfTool />}
                {activeTab === TABS.WATERMARK_PDF && <WatermarkPdfTool />}
                {activeTab === TABS.PROTECT_PDF && <ProtectPdfTool />}
                {activeTab === TABS.UNLOCK_PDF && <UnlockPdfTool />}
                {activeTab === TABS.UPSCALE && <UpscaleTool />}
                {activeTab === TABS.MAGIC_ERASER && <MagicEraserTool />}
                {activeTab === TABS.RESIZE && <ResizeTool />}
                {activeTab === TABS.TRANSPARENT && <TransparentTool />}
                {activeTab === TABS.CONVERT && <ConvertTool />}
                {activeTab === TABS.PDF && <PdfTool />}
                {activeTab === TABS.EDITOR && <EditorTool />}
                {activeTab === TABS.HTML_TO_IMAGE && <HtmlToImageTool />}
                {activeTab === TABS.WATERMARK && <WatermarkTool />}
                {activeTab === TABS.PASSPORT_PHOTO && <PassportPhotoTool />}
                {activeTab === TABS.BLUR_IMAGE && <BlurImageTool />}
                {activeTab === TABS.IMAGE_TO_TEXT && <ImageToTextTool />}
                {activeTab === TABS.REMOVE_EXIF && <RemoveExifTool />}
                {activeTab === TABS.COLOR_PICKER && <ColorPickerTool />}
                {activeTab === TABS.COLLAGE_MAKER && <CollageMakerTool />}
                {activeTab === TABS.QR_CODE && <QrCodeTool />}
                {activeTab === TABS.IMAGE_TO_BASE64 && <ImageToBase64Tool />}
                {activeTab === TABS.STICKER_MAKER && <StickerPackBuilderTool />}
                {activeTab === TABS.MARKETPLACE_FIXER && <MarketplaceFixerTool />}
                {activeTab === TABS.PRODUCT_VARIANTS && <ProductColorVariantsTool />}
                {activeTab === TABS.STENCIL_MAKER && <StencilMakerTool />}
                {activeTab === TABS.IMAGE_TO_SVG && <ImageToSvgTool />}
                {activeTab === TABS.MOCKUP_PLACER && <MockupPlacerTool />}
                {activeTab === TABS.PHOTO_ORIGAMI && <PhotoOrigamiTool />}
                {activeTab === TABS.VISUAL_CRYPTO && <VisualCryptoTool />}
                {activeTab === TABS.ULTRA_HDR_GLOW && <UltraHdrGlowTool />}
                {activeTab === TABS.EDIT_PDF && <PdfEditorTool />}
                {activeTab === TABS.SPLIT_WORD && <SplitWordTool onNavigate={navigateToTab} />}
                {activeTab === TABS.MERGE_WORD && <MergeWordTool onNavigate={navigateToTab} />}
              </Suspense>
            </div>

            {activeToolMeta && (
              <section className="mt-5 pt-4 border-top">
                <div className="p-4 rounded-4 bg-body border shadow-sm">
                  <h2 className="h5 fw-bold text-body mb-2">
                    About {activeToolMeta.title}
                  </h2>
                  <p className="text-secondary small mb-3">
                    {activeToolMeta.seoTitle}. {activeToolMeta.desc} Unlike cloud converters that upload your personal photos or identity documents to external servers, SnapCat processes every file directly inside your browser using HTML5 Canvas and WebAssembly.
                  </p>
                  <div className="d-flex flex-wrap gap-2 pt-2 border-top">
                    <span className="text-secondary small fw-semibold me-1">More Free Tools:</span>
                    {switcherList
                      .filter((t) => t.id !== activeTab)
                      .map((tool) => (
                        <a
                          key={tool.id}
                          href={`/${tool.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            navigateToTab(tool.id);
                          }}
                          className="badge rounded-pill text-decoration-none bg-body-secondary text-body px-3 py-2 fw-normal"
                        >
                          {tool.title}
                        </a>
                      ))}
                  </div>
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      <Footer
  theme={theme}
  activeTab={activeTab}
  pdfmanTools={PDFMAN_TOOLS}
/>
    </div>
  );
}