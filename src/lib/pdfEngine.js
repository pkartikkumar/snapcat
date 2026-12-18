import { localEngine } from '@embedpdf/engine';

let engineInstance = null;

export function getPdfEngine() {
  if (!engineInstance) {
    engineInstance = localEngine({
      defaultFallbackFonts: false, // skips ~320 KB built-in Hebrew/Arabic chunks
    });
  }
  return engineInstance;
}

// Safe to call early (e.g., on tool mount or hover) before the user picks a file
export function warmupPdfEngine() {
  try {
    getPdfEngine().warmup();
  } catch {
    // Ignore warmup failures; first open() will retry cleanly
  }
}