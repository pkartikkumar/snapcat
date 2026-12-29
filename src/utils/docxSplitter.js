import JSZip from 'jszip';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const DOC_XML_PATH = 'word/document.xml';
const STYLES_XML_PATH = 'word/styles.xml';

const isW = (node, localName) =>
  Boolean(
    node &&
      node.nodeType === 1 &&
      node.localName === localName &&
      (!node.namespaceURI || node.namespaceURI === W_NS)
  );

const getDirectChildW = (parent, localName) => {
  if (!parent || !parent.childNodes) return null;
  for (let i = 0; i < parent.childNodes.length; i += 1) {
    const child = parent.childNodes[i];
    if (isW(child, localName)) return child;
  }
  return null;
};

const isTruthyWVal = (el) => {
  if (!el) return false;
  const val =
    el.getAttributeNS(W_NS, 'val') ||
    el.getAttribute('w:val') ||
    el.getAttribute('val');
  if (val === null || val === '') return true;
  const lower = val.toLowerCase();
  return lower !== '0' && lower !== 'false' && lower !== 'off';
};

const getBreakType = (brEl) => {
  if (!isW(brEl, 'br')) return null;
  const val =
    brEl.getAttributeNS(W_NS, 'type') ||
    brEl.getAttribute('w:type') ||
    brEl.getAttribute('type') ||
    '';
  return val.toLowerCase();
};

const hasPageBreakBefore = (pNode) => {
  const pPr = getDirectChildW(pNode, 'pPr');
  if (!pPr) return false;
  const pbb = getDirectChildW(pPr, 'pageBreakBefore');
  return isTruthyWVal(pbb);
};

const getParagraphSectPr = (pNode) => {
  const pPr = getDirectChildW(pNode, 'pPr');
  if (!pPr) return null;
  return getDirectChildW(pPr, 'sectPr');
};

const stripSectPrFromP = (pNode) => {
  const pPr = getDirectChildW(pNode, 'pPr');
  if (!pPr) return null;
  const sectPr = getDirectChildW(pPr, 'sectPr');
  if (sectPr) {
    pPr.removeChild(sectPr);
    return sectPr;
  }
  return null;
};

const stripPageBreakBeforeFromP = (pNode) => {
  const pPr = getDirectChildW(pNode, 'pPr');
  if (!pPr) return;
  const pbb = getDirectChildW(pPr, 'pageBreakBefore');
  if (pbb) pPr.removeChild(pbb);
};

const stripSectionType = (sectPr) => {
  if (!sectPr) return sectPr;
  const clone = sectPr.cloneNode(true);
  const typeEl = getDirectChildW(clone, 'type');
  if (typeEl) clone.removeChild(typeEl);
  return clone;
};

const getHeadingLevelFromP = (pNode, styleMap) => {
  const pPr = getDirectChildW(pNode, 'pPr');
  if (!pPr) return null;

  const pStyle = getDirectChildW(pPr, 'pStyle');
  if (pStyle) {
    const styleId =
      pStyle.getAttributeNS(W_NS, 'val') ||
      pStyle.getAttribute('w:val') ||
      pStyle.getAttribute('val') ||
      '';
    if (styleId) {
      const mapped = styleMap.get(styleId.toLowerCase());
      if (mapped && mapped >= 1 && mapped <= 6) return mapped;

      const directMatch = styleId.match(/^heading\s*([1-6])$/i);
      if (directMatch) return Number(directMatch[1]);
    }
  }

  const outlineLvl = getDirectChildW(pPr, 'outlineLvl');
  if (outlineLvl) {
    const raw =
      outlineLvl.getAttributeNS(W_NS, 'val') ||
      outlineLvl.getAttribute('w:val') ||
      outlineLvl.getAttribute('val');
    const num = Number(raw);
    if (Number.isInteger(num) && num >= 0 && num <= 5) {
      return num + 1;
    }
  }

  return null;
};

const parseStyleHeadingMap = (stylesXml) => {
  const map = new Map();
  if (!stylesXml) return map;

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(stylesXml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length > 0) return map;

    const styles = doc.getElementsByTagName('*');
    for (let i = 0; i < styles.length; i += 1) {
      const el = styles[i];
      if (!isW(el, 'style')) continue;

      const styleId =
        el.getAttributeNS(W_NS, 'styleId') ||
        el.getAttribute('w:styleId') ||
        el.getAttribute('styleId') ||
        '';
      if (!styleId) continue;

      const nameEl = getDirectChildW(el, 'name');
      const nameVal = (
        nameEl?.getAttributeNS(W_NS, 'val') ||
        nameEl?.getAttribute('w:val') ||
        nameEl?.getAttribute('val') ||
        ''
      ).trim();

      const nameMatch = nameVal.match(/^heading\s*([1-6])$/i);
      if (nameMatch) {
        map.set(styleId.toLowerCase(), Number(nameMatch[1]));
        continue;
      }

      const pPr = getDirectChildW(el, 'pPr');
      const outlineLvl = pPr ? getDirectChildW(pPr, 'outlineLvl') : null;
      if (outlineLvl) {
        const num = Number(
          outlineLvl.getAttributeNS(W_NS, 'val') ||
            outlineLvl.getAttribute('w:val') ||
            outlineLvl.getAttribute('val')
        );
        if (Number.isInteger(num) && num >= 0 && num <= 5) {
          map.set(styleId.toLowerCase(), num + 1);
        }
      }
    }
  } catch {
    // Ignore styles.xml parse errors; fall back to direct pStyle names
  }

  return map;
};

const extractTextFromNode = (node) => {
  if (!node) return '';
  const parts = [];
  const walk = (n) => {
    if (!n || n.nodeType !== 1) return;
    const ln = n.localName;
    if (ln === 'delText' || ln === 'instrText') return;
    if (ln === 't' && (!n.namespaceURI || n.namespaceURI === W_NS)) {
      parts.push(n.textContent || '');
      return;
    }
    if (ln === 'tab' && (!n.namespaceURI || n.namespaceURI === W_NS)) {
      parts.push(' ');
      return;
    }
    if (ln === 'br' && getBreakType(n) !== 'page') {
      parts.push(' ');
      return;
    }
    for (let i = 0; i < n.childNodes.length; i += 1) {
      walk(n.childNodes[i]);
    }
    if (ln === 'p' || ln === 'tr') parts.push('\n');
  };
  walk(node);
  return parts.join('').replace(/[ \t]+/g, ' ').replace(/\n\s*\n/g, '\n').trim();
};

const nodeContainsImages = (node) => {
  if (!node || node.nodeType !== 1) return false;
  const all = node.getElementsByTagName('*');
  for (let i = 0; i < all.length; i += 1) {
    const ln = all[i].localName;
    if (ln === 'drawing' || ln === 'pict' || ln === 'object' || ln === 'imagedata') {
      return true;
    }
  }
  return false;
};

const nodeHasMeaningfulContent = (node) => {
  if (!node || node.nodeType !== 1) return false;
  if (isW(node, 'tbl') || isW(node, 'sdt')) return true;
  if (nodeContainsImages(node)) return true;

  const all = node.getElementsByTagName('*');
  for (let i = 0; i < all.length; i += 1) {
    const el = all[i];
    const ln = el.localName;
    if (ln === 't' && (el.textContent || '').trim().length > 0) return true;
    if (ln === 'sym' || ln === 'footnoteReference' || ln === 'endnoteReference') {
      return true;
    }
  }
  return false;
};

const countWords = (text) => {
  const cleaned = (text || '').trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
};

const sanitizeFilenamePart = (raw = '') =>
  raw
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);

const findBodyElement = (xmlDoc) => {
  const root = xmlDoc.documentElement;
  if (!root) return null;
  return getDirectChildW(root, 'body');
};

const isBreakNodeForMode = (el, breakTypes) => {
  if (!el || el.nodeType !== 1) return false;
  if (breakTypes.has('manual') && isW(el, 'br') && getBreakType(el) === 'page') {
    return true;
  }
  if (breakTypes.has('lastRendered') && isW(el, 'lastRenderedPageBreak')) {
    return true;
  }
  return false;
};

const pHasInlineBreak = (pNode, breakTypes) => {
  if (breakTypes.size === 0) return false;
  const all = pNode.getElementsByTagName('*');
  for (let i = 0; i < all.length; i += 1) {
    if (isBreakNodeForMode(all[i], breakTypes)) return true;
  }
  return false;
};

// Splits a top-level <w:p> cleanly at direct-run page breaks without losing text or formatting
const splitParagraphNode = (xmlDoc, origP, breakTypes) => {
  const pBreakBefore = breakTypes.has('manual') && hasPageBreakBefore(origP);
  const inlineFound = pHasInlineBreak(origP, breakTypes);

  if (!inlineFound) {
    const cloned = origP.cloneNode(true);
    const sectPrAfter = stripSectPrFromP(cloned);
    if (pBreakBefore) stripPageBreakBeforeFromP(cloned);
    return {
      breakBefore: pBreakBefore,
      fragments: [cloned],
      sectPrAfter,
    };
  }

  const origPPr = getDirectChildW(origP, 'pPr');
  let origSectPr = null;
  if (origPPr) {
    const s = getDirectChildW(origPPr, 'sectPr');
    if (s) origSectPr = s.cloneNode(true);
  }

  const createFreshP = () => {
    const p = xmlDoc.createElementNS(W_NS, 'w:p');
    if (origPPr) {
      const pPrClone = origPPr.cloneNode(true);
      const s = getDirectChildW(pPrClone, 'sectPr');
      if (s) pPrClone.removeChild(s);
      const pbb = getDirectChildW(pPrClone, 'pageBreakBefore');
      if (pbb) pPrClone.removeChild(pbb);
      if (pPrClone.childNodes.length > 0) {
        p.appendChild(pPrClone);
      }
    }
    return p;
  };

  const results = []; // array of <w:p> | 'SPLIT'
  let currentP = createFreshP();
  let currentPHasContent = false;

  const flushCurrentP = () => {
    if (currentPHasContent) {
      results.push(currentP);
    }
    currentP = createFreshP();
    currentPHasContent = false;
  };

  for (let i = 0; i < origP.childNodes.length; i += 1) {
    const child = origP.childNodes[i];
    if (isW(child, 'pPr')) continue;

    if (isW(child, 'r')) {
      const rPr = getDirectChildW(child, 'rPr');
      let currentR = xmlDoc.createElementNS(W_NS, 'w:r');
      if (rPr) currentR.appendChild(rPr.cloneNode(true));
      let currentRHasPayload = false;

      const flushCurrentR = () => {
        if (currentRHasPayload) {
          currentP.appendChild(currentR);
          currentPHasContent = true;
        }
        currentR = xmlDoc.createElementNS(W_NS, 'w:r');
        if (rPr) currentR.appendChild(rPr.cloneNode(true));
        currentRHasPayload = false;
      };

      for (let j = 0; j < child.childNodes.length; j += 1) {
        const rChild = child.childNodes[j];
        if (isW(rChild, 'rPr')) continue;

        if (isBreakNodeForMode(rChild, breakTypes)) {
          flushCurrentR();
          flushCurrentP();
          if (results[results.length - 1] !== 'SPLIT') {
            results.push('SPLIT');
          }
        } else {
          currentR.appendChild(rChild.cloneNode(true));
          currentRHasPayload = true;
        }
      }

      flushCurrentR();
    } else {
      const clonedChild = child.cloneNode(true);
      currentP.appendChild(clonedChild);
      if (
        nodeHasMeaningfulContent(clonedChild) ||
        clonedChild.nodeType === 1
      ) {
        currentPHasContent = true;
      }
    }
  }

  flushCurrentP();

  return {
    breakBefore: pBreakBefore,
    tokens: results,
    sectPrAfter: origSectPr,
  };
};

// Inspects raw <w:body> once to report accurate break and heading counts
const computeStats = (body, styleMap) => {
  let paragraphCount = 0;
  let tableCount = 0;
  let wordCount = 0;
  let manualPageBreaks = 0;
  let pageBreakBeforeCount = 0;
  let lastRenderedPageBreaks = 0;
  let sectionBreaks = 0;
  const headings = { 1: 0, 2: 0, 3: 0 };
  let imageElements = 0;

  for (let i = 0; i < body.childNodes.length; i += 1) {
    const child = body.childNodes[i];
    if (child.nodeType !== 1) continue;
    if (isW(child, 'sectPr')) continue;

    if (isW(child, 'p')) {
      paragraphCount += 1;
      wordCount += countWords(extractTextFromNode(child));
      if (hasPageBreakBefore(child)) pageBreakBeforeCount += 1;
      if (getParagraphSectPr(child)) sectionBreaks += 1;
      const lvl = getHeadingLevelFromP(child, styleMap);
      if (lvl && lvl <= 3) headings[lvl] += 1;

      const descendants = child.getElementsByTagName('*');
      for (let j = 0; j < descendants.length; j += 1) {
        const d = descendants[j];
        if (isW(d, 'br') && getBreakType(d) === 'page') manualPageBreaks += 1;
        if (isW(d, 'lastRenderedPageBreak')) lastRenderedPageBreaks += 1;
        if (d.localName === 'drawing' || d.localName === 'pict') imageElements += 1;
      }
    } else if (isW(child, 'tbl')) {
      tableCount += 1;
      wordCount += countWords(extractTextFromNode(child));
      const descendants = child.getElementsByTagName('*');
      for (let j = 0; j < descendants.length; j += 1) {
        const d = descendants[j];
        if (d.localName === 'drawing' || d.localName === 'pict') imageElements += 1;
      }
    } else {
      wordCount += countWords(extractTextFromNode(child));
    }
  }

  return {
    paragraphCount,
    tableCount,
    wordCount,
    manualPageBreaks,
    pageBreakBeforeCount,
    manualTotal: manualPageBreaks + pageBreakBeforeCount,
    lastRenderedPageBreaks,
    sectionBreaks,
    headings,
    imageElements,
  };
};

// Loads a .docx file once so mode switching stays instant
export async function loadDocxForSplit(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Detect older binary Microsoft Word .doc format (OLE Compound File header)
  if (
    bytes.length >= 4 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  ) {
    throw new Error(
      'This is an older binary .doc file. Please save or convert it to .docx first (in Word, Google Docs, or LibreOffice).'
    );
  }

  let zip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new Error(
      'Could not read this file as a valid .docx archive. Make sure it is an uncorrupted, non-password-protected .docx file.'
    );
  }

  const docEntry = zip.file(DOC_XML_PATH);
  if (!docEntry) {
    throw new Error(
      'Missing word/document.xml inside this archive. Please upload a standard Microsoft Word .docx file.'
    );
  }

  const originalDocXml = await docEntry.async('text');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(originalDocXml, 'application/xml');
  if (xmlDoc.getElementsByTagName('parsererror').length > 0) {
    throw new Error('Could not parse word/document.xml inside this document.');
  }

  const body = findBodyElement(xmlDoc);
  if (!body) {
    throw new Error('Invalid .docx structure: <w:body> element not found.');
  }

  const stylesEntry = zip.file(STYLES_XML_PATH);
  const stylesXml = stylesEntry ? await stylesEntry.async('text') : '';
  const styleMap = parseStyleHeadingMap(stylesXml);
  const stats = computeStats(body, styleMap);

  const baseName = file.name.replace(/\.docx$/i, '') || 'document';

  return {
    fileName: file.name,
    baseName,
    sizeBytes: file.size,
    zip,
    xmlDoc,
    originalDocXml,
    styleMap,
    stats,
  };
}

// Builds a preview + exportable chunk plan instantaneously for any split mode
export function buildSplitPlan(loadedDoc, mode = 'auto', options = {}) {
  const { xmlDoc, styleMap, baseName } = loadedDoc;
  const headingLevel = options.headingLevel || 1;
  const blocksPerChunk = Math.max(1, Number(options.blocksPerChunk) || 10);

  const body = findBodyElement(xmlDoc);
  const finalBodySectPr = getDirectChildW(body, 'sectPr');

  const breakTypes = new Set();
  if (mode === 'manual') {
    breakTypes.add('manual');
  } else if (mode === 'auto') {
    breakTypes.add('manual');
    breakTypes.add('lastRendered');
  }

  // Step 1: Flatten body children into nodes + explicit SPLIT markers while tracking section boundaries
  const stream = []; // { type: 'node', node, sectPrAfter, headingLvl } | { type: 'split' }
  const pushSplit = () => {
    if (stream.length > 0 && stream[stream.length - 1].type !== 'split') {
      stream.push({ type: 'split' });
    }
  };

  for (let i = 0; i < body.childNodes.length; i += 1) {
    const child = body.childNodes[i];
    if (child.nodeType !== 1 || isW(child, 'sectPr')) continue;

    if (isW(child, 'p')) {
      const hLvl = getHeadingLevelFromP(child, styleMap);
      const isHeadingTrigger =
        mode === 'heading' && hLvl !== null && hLvl <= headingLevel;

      if (isHeadingTrigger) {
        pushSplit();
      }

      const splitRes = splitParagraphNode(xmlDoc, child, breakTypes);

      if (splitRes.breakBefore && mode !== 'section' && mode !== 'heading' && mode !== 'every-n') {
        pushSplit();
      }

      if (splitRes.tokens) {
        // Inline page break split a paragraph into fragments & SPLIT tokens
        const lastNodeIdx = (() => {
          for (let k = splitRes.tokens.length - 1; k >= 0; k -= 1) {
            if (splitRes.tokens[k] !== 'SPLIT') return k;
          }
          return -1;
        })();

        splitRes.tokens.forEach((tok, idx) => {
          if (tok === 'SPLIT') {
            pushSplit();
          } else {
            stream.push({
              type: 'node',
              node: tok,
              sectPrAfter: idx === lastNodeIdx ? splitRes.sectPrAfter : null,
              headingLvl: idx === 0 ? hLvl : null,
            });
          }
        });

        // If break-only paragraph carried a section break, preserve it on the last preceding node
        if (lastNodeIdx === -1 && splitRes.sectPrAfter) {
          for (let k = stream.length - 1; k >= 0; k -= 1) {
            if (stream[k].type === 'node') {
              stream[k].sectPrAfter = splitRes.sectPrAfter;
              break;
            }
          }
        }
      } else {
        stream.push({
          type: 'node',
          node: splitRes.fragments[0],
          sectPrAfter: splitRes.sectPrAfter,
          headingLvl: hLvl,
        });
      }

      if ((mode === 'section' || mode === 'auto') && splitRes.sectPrAfter) {
        pushSplit();
      }
    } else {
      stream.push({
        type: 'node',
        node: child.cloneNode(true),
        sectPrAfter: null,
        headingLvl: null,
      });
    }
  }

  // Step 2: Assign each node its effective trailing <w:sectPr> by walking backwards
  let runningSectPr = finalBodySectPr ? stripSectionType(finalBodySectPr) : null;
  for (let i = stream.length - 1; i >= 0; i -= 1) {
    const item = stream[i];
    if (item.type !== 'node') continue;
    if (item.sectPrAfter) {
      runningSectPr = stripSectionType(item.sectPrAfter);
    }
    item.effectiveSectPr = runningSectPr ? runningSectPr.cloneNode(true) : null;
  }

  // Step 3: Partition into raw chunk arrays
  const rawChunks = [];
  let current = [];

  if (mode === 'every-n') {
    const onlyNodes = stream.filter((s) => s.type === 'node');
    for (let i = 0; i < onlyNodes.length; i += 1) {
      current.push(onlyNodes[i]);
      if (current.length >= blocksPerChunk && i < onlyNodes.length - 1) {
        rawChunks.push(current);
        current = [];
      }
    }
    if (current.length > 0) rawChunks.push(current);
  } else {
    for (const item of stream) {
      if (item.type === 'split') {
        if (current.length > 0) {
          rawChunks.push(current);
          current = [];
        }
      } else {
        current.push(item);
      }
    }
    if (current.length > 0) rawChunks.push(current);
  }

  // Drop blank separator-only chunks unless every chunk would disappear
  const nonEmptyChunks = rawChunks.filter((items) =>
    items.some((item) => nodeHasMeaningfulContent(item.node))
  );
  const finalRawChunks = nonEmptyChunks.length > 0 ? nonEmptyChunks : rawChunks;

  // Step 4: Finalize nodes, metadata & filenames
  const padDigits = Math.max(2, String(finalRawChunks.length).length);

  return finalRawChunks.map((items, idx) => {
    let words = 0;
    let paragraphs = 0;
    let tables = 0;
    let hasImages = false;
    let previewText = '';
    let headingTitle = '';

    const finalizedNodes = items.map((item, itemIdx) => {
      const cloned = item.node.cloneNode(true);
      const isLastInChunk = itemIdx === items.length - 1;

      // Keep internal section breaks intact when a chunk spans multiple sections
      if (!isLastInChunk && item.sectPrAfter && isW(cloned, 'p')) {
        let pPr = getDirectChildW(cloned, 'pPr');
        if (!pPr) {
          pPr = xmlDoc.createElementNS(W_NS, 'w:pPr');
          cloned.insertBefore(pPr, cloned.firstChild);
        }
        pPr.appendChild(item.sectPrAfter.cloneNode(true));
      }

      if (isW(cloned, 'p')) paragraphs += 1;
      if (isW(cloned, 'tbl')) tables += 1;
      if (!hasImages && nodeContainsImages(cloned)) hasImages = true;

      const txt = extractTextFromNode(cloned);
      if (txt) {
        words += countWords(txt);
        if (!headingTitle && mode === 'heading' && item.headingLvl && item.headingLvl <= headingLevel) {
          headingTitle = txt.slice(0, 70);
        }
        if (previewText.length < 180) {
          previewText += (previewText ? ' ' : '') + txt;
        }
      }

      return cloned;
    });

    const trimmedPreview = previewText.replace(/\s+/g, ' ').trim();
    const numStr = String(idx + 1).padStart(padDigits, '0');
    const title =
      headingTitle ||
      (trimmedPreview ? trimmedPreview.slice(0, 62) + (trimmedPreview.length > 62 ? '…' : '') : hasImages ? `Visual / Image Section ${idx + 1}` : `Part ${idx + 1}`);

    const slugPart =
      mode === 'heading' && headingTitle ? `-${sanitizeFilenamePart(headingTitle)}` : '';

    const endingSectPr =
      items[items.length - 1]?.effectiveSectPr ||
      (finalBodySectPr ? stripSectionType(finalBodySectPr) : null);

    return {
      index: idx + 1,
      title,
      preview: trimmedPreview.slice(0, 150) + (trimmedPreview.length > 150 ? '…' : ''),
      wordCount: words,
      paragraphCount: paragraphs,
      tableCount: tables,
      hasImages,
      suggestedFilename: `${baseName}-part-${numStr}${slugPart || ''}.docx`,
      nodes: finalizedNodes,
      endingSectPr,
    };
  });
}

const serializer = new XMLSerializer();

const serializeChunkDocument = (baseXmlDoc, chunksToInclude, insertBreaksBetween = true) => {
  const outDoc = baseXmlDoc.cloneNode(true);
  const outBody = findBodyElement(outDoc);

  while (outBody.firstChild) {
    outBody.removeChild(outBody.firstChild);
  }

  chunksToInclude.forEach((chunk, cIdx) => {
    chunk.nodes.forEach((n) => {
      outBody.appendChild(outDoc.importNode(n, true));
    });

    const isLastChunk = cIdx === chunksToInclude.length - 1;
    if (!isLastChunk && insertBreaksBetween) {
      const nextChunk = chunksToInclude[cIdx + 1];
      const currSectStr = chunk.endingSectPr ? serializer.serializeToString(chunk.endingSectPr) : '';
      const nextSectStr = nextChunk.endingSectPr
        ? serializer.serializeToString(nextChunk.endingSectPr)
        : '';

      if (currSectStr && nextSectStr && currSectStr !== nextSectStr) {
        // Preserve orientation/margin/header shift when combining different sections
        const sepP = outDoc.createElementNS(W_NS, 'w:p');
        const pPr = outDoc.createElementNS(W_NS, 'w:pPr');
        pPr.appendChild(outDoc.importNode(chunk.endingSectPr, true));
        sepP.appendChild(pPr);
        outBody.appendChild(sepP);
      } else {
        const sepP = outDoc.createElementNS(W_NS, 'w:p');
        const r = outDoc.createElementNS(W_NS, 'w:r');
        const br = outDoc.createElementNS(W_NS, 'w:br');
        br.setAttributeNS(W_NS, 'w:type', 'page');
        r.appendChild(br);
        sepP.appendChild(r);
        outBody.appendChild(sepP);
      }
    }
  });

  // OOXML requires a <w:p> before trailing <w:sectPr> if body is empty or ends with <w:tbl>
  const lastChild = outBody.lastElementChild;
  if (!lastChild || isW(lastChild, 'tbl')) {
    outBody.appendChild(outDoc.createElementNS(W_NS, 'w:p'));
  }

  const finalSect = chunksToInclude[chunksToInclude.length - 1]?.endingSectPr;
  if (finalSect) {
    outBody.appendChild(outDoc.importNode(finalSect, true));
  }

  let xmlString = serializer.serializeToString(outDoc);
  if (!xmlString.startsWith('<?xml')) {
    xmlString = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${xmlString}`;
  }
  return xmlString;
};

async function generateDocxBlobForChunks(loadedDoc, chunksToInclude, insertBreaksBetween = true) {
  const xmlString = serializeChunkDocument(loadedDoc.xmlDoc, chunksToInclude, insertBreaksBetween);
  try {
    loadedDoc.zip.file(DOC_XML_PATH, xmlString);
    return await loadedDoc.zip.generateAsync({
      type: 'blob',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
  } finally {
    loadedDoc.zip.file(DOC_XML_PATH, loadedDoc.originalDocXml);
  }
}

export async function exportSingleChunkDocx(loadedDoc, chunk) {
  return generateDocxBlobForChunks(loadedDoc, [chunk], false);
}

export async function exportCombinedChunksDocx(loadedDoc, chunks) {
  return generateDocxBlobForChunks(loadedDoc, chunks, true);
}

export async function exportChunksAsZip(loadedDoc, chunks, onProgress) {
  const outZip = new JSZip();
  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i];
    const blob = await generateDocxBlobForChunks(loadedDoc, [chunk], false);
    outZip.file(chunk.suggestedFilename, blob);
    if (onProgress) onProgress(i + 1, chunks.length);
  }
  return outZip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 5 },
  });
}