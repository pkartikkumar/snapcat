import JSZip from 'jszip';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CT_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
const MC_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006';

const DOC_XML_PATH = 'word/document.xml';
const STYLES_XML_PATH = 'word/styles.xml';
const NUMBERING_XML_PATH = 'word/numbering.xml';
const CONTENT_TYPES_PATH = '[Content_Types].xml';
const NUMBERING_REL_TYPE =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering';
const NUMBERING_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml';
const HEADER_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml';
const FOOTER_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml';

const FALLBACK_EXT_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  emf: 'image/x-emf',
  wmf: 'image/x-wmf',
  xml: 'application/xml',
  rels: 'application/vnd.openxmlformats-package.relationships+xml',
  bin: 'application/octet-stream',
};

const SKIPPED_REL_TYPE_SUFFIXES = [
  '/styles',
  '/styleswithEffects',
  '/settings',
  '/websettings',
  '/fonttable',
  '/theme',
  '/numbering',
  '/footnotes',
  '/endnotes',
  '/comments',
  '/commentsextended',
  '/commentsids',
  '/commentsextensible',
  '/people',
  '/customxml',
  '/glossarydocument',
  '/calcchain',
];

const HEADER_FOOTER_REL_SUFFIXES = ['/header', '/footer'];

const REL_ATTR_NAMES = new Set([
  'r:id',
  'r:embed',
  'r:link',
  'r:pict',
  'r:dm',
  'r:lo',
  'r:qs',
  'r:cs',
  'r:href',
]);

const ORPHANED_NOTE_NODES = new Set([
  'footnoteReference',
  'endnoteReference',
  'commentRangeStart',
  'commentRangeEnd',
  'commentReference',
]);

const SECT_PR_LEADING_NODES = new Set([
  'headerReference',
  'footerReference',
  'footnotePr',
  'endnotePr',
]);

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

const findBodyElement = (xmlDoc) =>
  xmlDoc?.documentElement ? getDirectChildW(xmlDoc.documentElement, 'body') : null;

const getWAttr = (el, localName) =>
  el.getAttributeNS(W_NS, localName) ||
  el.getAttribute(`w:${localName}`) ||
  el.getAttribute(localName);

const parseXml = (xmlStr, label = 'XML') => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlStr, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error(`Could not parse ${label} inside this document.`);
  }
  return doc;
};

const serializeXml = (xmlDoc) => {
  let xml = new XMLSerializer().serializeToString(xmlDoc);
  if (!xml.startsWith('<?xml')) {
    xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${xml}`;
  }
  return xml;
};

const isLegacyDocHeader = (bytes) =>
  bytes.length >= 4 &&
  bytes[0] === 0xd0 &&
  bytes[1] === 0xcf &&
  bytes[2] === 0x11 &&
  bytes[3] === 0xe0;

const splitPartPath = (partPath) => {
  const clean = partPath.replace(/^\/+/, '').replace(/\\/g, '/');
  const idx = clean.lastIndexOf('/');
  if (idx === -1) return { dir: '', file: clean };
  return { dir: clean.slice(0, idx), file: clean.slice(idx + 1) };
};

const getRelsPathForPart = (partPath) => {
  const { dir, file } = splitPartPath(partPath);
  return dir ? `${dir}/_rels/${file}.rels` : `_rels/${file}.rels`;
};

const resolveTargetPath = (sourceDir, target) => {
  const norm = (target || '').replace(/\\/g, '/');
  if (norm.startsWith('/')) return norm.replace(/^\/+/, '');
  const parts = sourceDir ? sourceDir.split('/').filter(Boolean) : [];
  for (const seg of norm.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
};

const makeRelativePath = (fromDir, targetPath) => {
  const fromParts = fromDir ? fromDir.split('/').filter(Boolean) : [];
  const toParts = targetPath.replace(/^\/+/, '').split('/').filter(Boolean);
  let common = 0;
  while (
    common < fromParts.length &&
    common < toParts.length &&
    fromParts[common] === toParts[common]
  ) {
    common += 1;
  }
  const ups = Array(fromParts.length - common).fill('..');
  const rest = toParts.slice(common);
  return [...ups, ...rest].join('/');
};

const getZipEntryCaseInsensitive = (zip, targetPath) => {
  const exact = zip.file(targetPath);
  if (exact) return exact;
  const lower = targetPath.toLowerCase();
  const key = Object.keys(zip.files).find((k) => k.toLowerCase() === lower);
  return key ? zip.files[key] : null;
};

const extractTextFromNode = (node) => {
  const parts = [];
  const walk = (n) => {
    if (!n || n.nodeType !== 1) return;
    const ln = n.localName;
    if (ln === 'delText' || ln === 'instrText') return;
    if (ln === 't' && (!n.namespaceURI || n.namespaceURI === W_NS)) {
      parts.push(n.textContent || '');
      return;
    }
    if (ln === 'tab' || ln === 'br') {
      parts.push(' ');
      return;
    }
    for (let i = 0; i < n.childNodes.length; i += 1) {
      walk(n.childNodes[i]);
    }
    if (ln === 'p' || ln === 'tr') parts.push('\n');
  };
  walk(node);
  return parts.join('').replace(/[ \t]+/g, ' ').trim();
};

const countWords = (text) => {
  const cleaned = (text || '').trim();
  return cleaned ? cleaned.split(/\s+/).length : 0;
};

// Lightweight validator & stats reader for the upload queue
export async function inspectDocxFile(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (isLegacyDocHeader(bytes)) {
    throw new Error(
      `"${file.name}" is an older binary .doc file. Save or convert it to .docx first.`
    );
  }

  let zip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new Error(
      `"${file.name}" is not a valid or unprotected .docx file.`
    );
  }

  const docEntry = zip.file(DOC_XML_PATH);
  if (!docEntry) {
    throw new Error(`"${file.name}" is missing word/document.xml.`);
  }

  const docXml = await docEntry.async('text');
  const xmlDoc = parseXml(docXml, 'word/document.xml');
  const body = findBodyElement(xmlDoc);
  if (!body) {
    throw new Error(`"${file.name}" has an invalid .docx structure.`);
  }

  let paragraphs = 0;
  let tables = 0;
  let words = 0;
  let images = 0;
  let sections = 1;

  for (let i = 0; i < body.childNodes.length; i += 1) {
    const child = body.childNodes[i];
    if (child.nodeType !== 1 || isW(child, 'sectPr')) continue;

    if (isW(child, 'p')) {
      paragraphs += 1;
      words += countWords(extractTextFromNode(child));
      const pPr = getDirectChildW(child, 'pPr');
      if (pPr && getDirectChildW(pPr, 'sectPr')) sections += 1;
    } else if (isW(child, 'tbl')) {
      tables += 1;
      words += countWords(extractTextFromNode(child));
    } else {
      words += countWords(extractTextFromNode(child));
    }

    const descendants = child.getElementsByTagName('*');
    for (let j = 0; j < descendants.length; j += 1) {
      const ln = descendants[j].localName;
      if (ln === 'drawing' || ln === 'pict') images += 1;
    }
  }

  return {
    name: file.name,
    sizeBytes: file.size,
    paragraphs,
    tables,
    words,
    images,
    sections,
  };
}

// Ensures root element declares all xmlns:* prefixes used by merged children
const mergeRootNamespaces = (targetRoot, sourceRoot) => {
  for (let i = 0; i < sourceRoot.attributes.length; i += 1) {
    const attr = sourceRoot.attributes[i];
    if (attr.name.startsWith('xmlns:') && !targetRoot.hasAttribute(attr.name)) {
      targetRoot.setAttribute(attr.name, attr.value);
    }
  }

  const srcIgnorable = sourceRoot.getAttribute('mc:Ignorable') || '';
  if (srcIgnorable.trim()) {
    const tgtIgnorable = targetRoot.getAttribute('mc:Ignorable') || '';
    const merged = new Set([
      ...tgtIgnorable.split(/\s+/).filter(Boolean),
      ...srcIgnorable.split(/\s+/).filter(Boolean),
    ]);
    const valid = [...merged].filter((prefix) =>
      targetRoot.hasAttribute(`xmlns:${prefix}`)
    );
    if (valid.length > 0 && targetRoot.hasAttribute('xmlns:mc')) {
      targetRoot.setAttributeNS(MC_NS, 'mc:Ignorable', valid.join(' '));
    }
  }
};

// Ensures <w:type w:val="nextPage"/> appears in schema-valid order inside <w:sectPr>
const setSectionStartNextPage = (sectPr, ownerDoc) => {
  if (!sectPr) return;
  const existingType = getDirectChildW(sectPr, 'type');
  if (existingType) {
    const current = (getWAttr(existingType, 'val') || '').toLowerCase();
    if (!current || current === 'continuous') {
      existingType.setAttributeNS(W_NS, 'w:val', 'nextPage');
    }
    return;
  }

  const typeEl = ownerDoc.createElementNS(W_NS, 'w:type');
  typeEl.setAttributeNS(W_NS, 'w:val', 'nextPage');

  let insertBefore = null;
  for (let i = 0; i < sectPr.childNodes.length; i += 1) {
    const child = sectPr.childNodes[i];
    if (child.nodeType !== 1) continue;
    if (!SECT_PR_LEADING_NODES.has(child.localName)) {
      insertBefore = child;
      break;
    }
  }

  if (insertBefore) sectPr.insertBefore(typeEl, insertBefore);
  else sectPr.appendChild(typeEl);
};

// Loads or initializes a .rels XML DOM document for a part
async function loadOrCreateRelsDoc(zip, relsPath) {
  const entry = zip.file(relsPath);
  if (entry) {
    return parseXml(await entry.async('text'), relsPath);
  }
  return parseXml(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_NS}"></Relationships>`,
    relsPath
  );
}

const createRelIdGenerator = (relsDoc) => {
  const used = new Set();
  let maxNum = 0;
  const rels = relsDoc.getElementsByTagName('*');
  for (let i = 0; i < rels.length; i += 1) {
    if (rels[i].localName !== 'Relationship') continue;
    const id = rels[i].getAttribute('Id') || '';
    used.add(id);
    const m = id.match(/^rId(\d+)$/);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  let nextNum = maxNum + 1;
  return () => {
    while (used.has(`rId${nextNum}`)) nextNum += 1;
    const id = `rId${nextNum}`;
    used.add(id);
    nextNum += 1;
    return id;
  };
};

const readContentTypesMeta = (ctDoc) => {
  const defaults = new Map();
  const overrides = new Map();
  const nodes = ctDoc.getElementsByTagName('*');
  for (let i = 0; i < nodes.length; i += 1) {
    const el = nodes[i];
    if (el.localName === 'Default') {
      const ext = (el.getAttribute('Extension') || '').toLowerCase();
      const ct = el.getAttribute('ContentType') || '';
      if (ext && ct) defaults.set(ext, ct);
    } else if (el.localName === 'Override') {
      const pn = el.getAttribute('PartName') || '';
      const ct = el.getAttribute('ContentType') || '';
      if (pn && ct) overrides.set(pn.toLowerCase(), ct);
    }
  }
  return { defaults, overrides };
};

const ensureDefaultContentType = (ctDoc, ext, contentType) => {
  const cleanExt = (ext || '').replace(/^\./, '').toLowerCase();
  if (!cleanExt || !contentType) return;
  const { defaults } = readContentTypesMeta(ctDoc);
  if (defaults.has(cleanExt)) return;
  const el = ctDoc.createElementNS(CT_NS, 'Default');
  el.setAttribute('Extension', cleanExt);
  el.setAttribute('ContentType', contentType);
  ctDoc.documentElement.appendChild(el);
};

const ensureOverrideContentType = (ctDoc, partPath, contentType) => {
  if (!partPath || !contentType) return;
  const partName = partPath.startsWith('/') ? partPath : `/${partPath}`;
  const { overrides } = readContentTypesMeta(ctDoc);
  if (overrides.has(partName.toLowerCase())) return;
  const el = ctDoc.createElementNS(CT_NS, 'Override');
  el.setAttribute('PartName', partName);
  el.setAttribute('ContentType', contentType);
  ctDoc.documentElement.appendChild(el);
};

const getUniqueZipPath = (usedPathsLower, desiredPath) => {
  let candidate = desiredPath.replace(/^\/+/, '');
  if (!usedPathsLower.has(candidate.toLowerCase())) {
    usedPathsLower.add(candidate.toLowerCase());
    return candidate;
  }
  const { dir, file } = splitPartPath(candidate);
  const dotIdx = file.lastIndexOf('.');
  const stem = dotIdx !== -1 ? file.slice(0, dotIdx) : file;
  const ext = dotIdx !== -1 ? file.slice(dotIdx) : '';
  let counter = 2;
  while (counter < 10000) {
    const nextFile = `${stem}_${counter}${ext}`;
    candidate = dir ? `${dir}/${nextFile}` : nextFile;
    if (!usedPathsLower.has(candidate.toLowerCase())) {
      usedPathsLower.add(candidate.toLowerCase());
      return candidate;
    }
    counter += 1;
  }
  return candidate;
};

const shouldSkipRelType = (relType = '', includeHeadersFooters = false) => {
  const lower = relType.toLowerCase();
  if (SKIPPED_REL_TYPE_SUFFIXES.some((s) => lower.endsWith(s.toLowerCase()))) {
    return true;
  }
  if (
    !includeHeadersFooters &&
    HEADER_FOOTER_REL_SUFFIXES.some((s) => lower.endsWith(s.toLowerCase()))
  ) {
    return true;
  }
  return false;
};

const isHeaderFooterRel = (relType = '') => {
  const lower = relType.toLowerCase();
  return HEADER_FOOTER_REL_SUFFIXES.some((s) => lower.endsWith(s.toLowerCase()));
};

const scanMaxDrawingId = (xmlDoc) => {
  let maxId = 0;
  const all = xmlDoc.getElementsByTagName('*');
  for (let i = 0; i < all.length; i += 1) {
    const el = all[i];
    if (el.localName === 'docPr' || el.localName === 'cNvPr') {
      const id = Number(el.getAttribute('id'));
      if (Number.isInteger(id) && id > maxId) maxId = id;
    }
  }
  return maxId;
};

const scanBookmarkState = (xmlDoc) => {
  let maxId = 0;
  const names = new Set();
  const all = xmlDoc.getElementsByTagName('*');
  for (let i = 0; i < all.length; i += 1) {
    const el = all[i];
    if (isW(el, 'bookmarkStart')) {
      const id = Number(getWAttr(el, 'id'));
      if (Number.isInteger(id) && id > maxId) maxId = id;
      const name = getWAttr(el, 'name');
      if (name) names.add(name);
    }
  }
  return { maxId, names };
};

// Merges styles defined in srcStylesDoc that do not already exist in baseStylesDoc
const mergeStylesXml = (baseStylesDoc, srcStylesDoc, numIdMap) => {
  if (!baseStylesDoc || !srcStylesDoc) return;
  const existingIds = new Set();
  const baseNodes = baseStylesDoc.getElementsByTagName('*');
  for (let i = 0; i < baseNodes.length; i += 1) {
    const el = baseNodes[i];
    if (isW(el, 'style')) {
      const sid = getWAttr(el, 'styleId');
      if (sid) existingIds.add(sid.toLowerCase());
    }
  }

  const srcNodes = Array.from(srcStylesDoc.documentElement.childNodes);
  for (const el of srcNodes) {
    if (!isW(el, 'style')) continue;
    const sid = getWAttr(el, 'styleId');
    if (!sid || existingIds.has(sid.toLowerCase())) continue;

    const imported = baseStylesDoc.importNode(el, true);
    if (numIdMap && numIdMap.size > 0) {
      const desc = imported.getElementsByTagName('*');
      for (let j = 0; j < desc.length; j += 1) {
        if (isW(desc[j], 'numId')) {
          const oldVal = getWAttr(desc[j], 'val');
          if (oldVal && numIdMap.has(oldVal)) {
            desc[j].setAttributeNS(W_NS, 'w:val', String(numIdMap.get(oldVal)));
          }
        }
      }
    }
    baseStylesDoc.documentElement.appendChild(imported);
    existingIds.add(sid.toLowerCase());
  }
};

// Merges numbering definitions from srcNumDoc into baseNumDoc with remapped abstractNumId & numId
const mergeNumberingXml = (baseNumDoc, srcNumDoc) => {
  const numIdMap = new Map();
  if (!srcNumDoc || !baseNumDoc) return numIdMap;

  let maxAbstractId = 0;
  let maxNumId = 0;
  let firstNumNode = null;

  const baseChildren = Array.from(baseNumDoc.documentElement.childNodes);
  for (const child of baseChildren) {
    if (isW(child, 'abstractNum')) {
      const id = Number(getWAttr(child, 'abstractNumId'));
      if (Number.isInteger(id) && id > maxAbstractId) maxAbstractId = id;
    } else if (isW(child, 'num')) {
      if (!firstNumNode) firstNumNode = child;
      const id = Number(getWAttr(child, 'numId'));
      if (Number.isInteger(id) && id > maxNumId) maxNumId = id;
    }
  }

  let nextAbstractId = maxAbstractId + 1;
  let nextNumId = maxNumId + 1;
  const abstractIdMap = new Map();

  // Pass 1: import all <w:abstractNum> BEFORE existing <w:num> elements (OOXML schema order)
  const srcChildren = Array.from(srcNumDoc.documentElement.childNodes);
  for (const child of srcChildren) {
    if (!isW(child, 'abstractNum')) continue;
    const oldAbsId = getWAttr(child, 'abstractNumId');
    const newAbsId = String(nextAbstractId);
    nextAbstractId += 1;
    if (oldAbsId !== null) abstractIdMap.set(oldAbsId, newAbsId);

    const imported = baseNumDoc.importNode(child, true);
    imported.setAttributeNS(W_NS, 'w:abstractNumId', newAbsId);
    // Avoid duplicate nsid across abstractNums
    const nsid = getDirectChildW(imported, 'nsid');
    if (nsid) {
      const randHex = Math.floor(Math.random() * 0xffffffff)
        .toString(16)
        .toUpperCase()
        .padStart(8, '0');
      nsid.setAttributeNS(W_NS, 'w:val', randHex);
    }

    if (firstNumNode) baseNumDoc.documentElement.insertBefore(imported, firstNumNode);
    else baseNumDoc.documentElement.appendChild(imported);
  }

  // Pass 2: import all <w:num> pointing to the new abstractNumIds
  for (const child of srcChildren) {
    if (!isW(child, 'num')) continue;
    const oldNumId = getWAttr(child, 'numId');
    const newNumId = String(nextNumId);
    nextNumId += 1;
    if (oldNumId !== null) numIdMap.set(oldNumId, newNumId);

    const imported = baseNumDoc.importNode(child, true);
    imported.setAttributeNS(W_NS, 'w:numId', newNumId);
    const absRef = getDirectChildW(imported, 'abstractNumId');
    if (absRef) {
      const oldRef = getWAttr(absRef, 'val');
      if (oldRef !== null && abstractIdMap.has(oldRef)) {
        absRef.setAttributeNS(W_NS, 'w:val', abstractIdMap.get(oldRef));
      }
    }
    baseNumDoc.documentElement.appendChild(imported);
  }

  return numIdMap;
};

// Recursively copies relationships & referenced parts (images, headers, footers, external links)
async function importPartRelationships({
  srcZip,
  baseZip,
  srcPartPath,
  baseRelsDoc,
  srcCtMeta,
  baseCtDoc,
  usedPathsLower,
  docIndex,
  includeHeadersFooters,
  copiedPartMap,
  state,
}) {
  const relIdMap = new Map();
  const srcRelsPath = getRelsPathForPart(srcPartPath);
  const srcRelsEntry = getZipEntryCaseInsensitive(srcZip, srcRelsPath);
  if (!srcRelsEntry) return relIdMap;

  const srcRelsDoc = parseXml(await srcRelsEntry.async('text'), srcRelsPath);
  const { dir: srcDir } = splitPartPath(srcPartPath);
  const makeRelId = createRelIdGenerator(baseRelsDoc);

  const relNodes = Array.from(srcRelsDoc.documentElement.childNodes);
  for (const relEl of relNodes) {
    if (relEl.nodeType !== 1 || relEl.localName !== 'Relationship') continue;
    const oldId = relEl.getAttribute('Id') || '';
    const relType = relEl.getAttribute('Type') || '';
    const target = relEl.getAttribute('Target') || '';
    const targetMode = (relEl.getAttribute('TargetMode') || '').toLowerCase();

    if (!oldId || !relType || !target) continue;

    // External links (e.g., https:// hyperlinks)
    if (targetMode === 'external') {
      const newId = makeRelId();
      const newRel = baseRelsDoc.createElementNS(REL_NS, 'Relationship');
      newRel.setAttribute('Id', newId);
      newRel.setAttribute('Type', relType);
      newRel.setAttribute('Target', target);
      newRel.setAttribute('TargetMode', 'External');
      baseRelsDoc.documentElement.appendChild(newRel);
      relIdMap.set(oldId, newId);
      continue;
    }

    if (shouldSkipRelType(relType, includeHeadersFooters)) continue;

    const resolvedSrcPath = resolveTargetPath(srcDir, target);
    const srcEntry = getZipEntryCaseInsensitive(srcZip, resolvedSrcPath);
    if (!srcEntry) continue;

    // Reuse already-copied target path if multiple relationships point to the same image
    let destPath = copiedPartMap.get(resolvedSrcPath.toLowerCase());
    const headerOrFooter = isHeaderFooterRel(relType);

    if (!destPath) {
      const { dir: tDir, file: tFile } = splitPartPath(resolvedSrcPath);
      const prefixed = tDir ? `${tDir}/m${docIndex}_${tFile}` : `m${docIndex}_${tFile}`;
      destPath = getUniqueZipPath(usedPathsLower, prefixed);
      copiedPartMap.set(resolvedSrcPath.toLowerCase(), destPath);

      if (headerOrFooter && resolvedSrcPath.toLowerCase().endsWith('.xml')) {
        const subDoc = parseXml(await srcEntry.async('text'), resolvedSrcPath);
        const subRelsDoc = await loadOrCreateRelsDoc(baseZip, '__empty_placeholder__');

        const subRelIdMap = await importPartRelationships({
          srcZip,
          baseZip,
          srcPartPath: resolvedSrcPath,
          baseRelsDoc: subRelsDoc,
          srcCtMeta,
          baseCtDoc,
          usedPathsLower,
          docIndex,
          includeHeadersFooters: false,
          copiedPartMap,
          state,
        });

        sanitizeAndRemapSubtree(
          subDoc.documentElement,
          subRelIdMap,
          null,
          docIndex,
          state,
          false
        );

        baseZip.file(destPath, serializeXml(subDoc));

        if (subRelsDoc.documentElement.getElementsByTagName('*').length > 0) {
          const destRelsPath = getRelsPathForPart(destPath);
          baseZip.file(destRelsPath, serializeXml(subRelsDoc));
        }

        const overrideCt =
          srcCtMeta.overrides.get(`/${resolvedSrcPath}`.toLowerCase()) ||
          (relType.toLowerCase().endsWith('/header')
            ? HEADER_CONTENT_TYPE
            : FOOTER_CONTENT_TYPE);
        ensureOverrideContentType(baseCtDoc, destPath, overrideCt);
      } else {
        const bytes = await srcEntry.async('uint8array');
        baseZip.file(destPath, bytes);

        const extMatch = destPath.match(/\.([^.]+)$/);
        const ext = extMatch ? extMatch[1].toLowerCase() : '';
        const overrideCt = srcCtMeta.overrides.get(`/${resolvedSrcPath}`.toLowerCase());
        if (overrideCt) {
          ensureOverrideContentType(baseCtDoc, destPath, overrideCt);
        } else if (ext) {
          const ct = srcCtMeta.defaults.get(ext) || FALLBACK_EXT_MIME[ext];
          if (ct) ensureDefaultContentType(baseCtDoc, ext, ct);
        }
      }
    }

    const newId = makeRelId();
    const { dir: basePartDir } = splitPartPath('word/document.xml');
    const relTarget = makeRelativePath(basePartDir, destPath);
    const newRel = baseRelsDoc.createElementNS(REL_NS, 'Relationship');
    newRel.setAttribute('Id', newId);
    newRel.setAttribute('Type', relType);
    newRel.setAttribute('Target', relTarget);
    baseRelsDoc.documentElement.appendChild(newRel);
    relIdMap.set(oldId, newId);
  }

  return relIdMap;
}

// Remaps r:id/embed/link, numId, docPr/cNvPr IDs, bookmarks & strips unmerged note/comment markers
function sanitizeAndRemapSubtree(
  rootNode,
  relIdMap,
  numIdMap,
  docIndex,
  state,
  stripInvalidHeaderFooterRefs
) {
  const toRemove = [];
  const bookmarkIdMap = new Map();
  const droppedBookmarkIds = new Set();
  const bookmarkNameMap = new Map();

  // Pass 1: assign unique IDs/names to bookmarkStart before updating bookmarkEnd
  const allInitial = Array.from(rootNode.getElementsByTagName('*'));
  for (const el of allInitial) {
    if (isW(el, 'bookmarkStart')) {
      const oldId = getWAttr(el, 'id');
      const oldName = getWAttr(el, 'name') || '';

      if (oldName === '_GoBack') {
        if (oldId !== null) droppedBookmarkIds.add(oldId);
        toRemove.push(el);
        continue;
      }

      state.nextBookmarkId += 1;
      const newId = String(state.nextBookmarkId);
      if (oldId !== null) bookmarkIdMap.set(oldId, newId);
      el.setAttributeNS(W_NS, 'w:id', newId);

      if (oldName) {
        let newName = oldName;
        if (state.usedBookmarkNames.has(oldName)) {
          newName = `m${docIndex}_${oldName}`;
          let k = 2;
          while (state.usedBookmarkNames.has(newName)) {
            newName = `m${docIndex}_${k}_${oldName}`;
            k += 1;
          }
          bookmarkNameMap.set(oldName, newName);
        }
        state.usedBookmarkNames.add(newName);
        el.setAttributeNS(W_NS, 'w:name', newName);
      }
    }
  }

  // Pass 2: remap relationships, numbering, drawing IDs, bookmarkEnds, anchors & prune orphans
  for (const el of allInitial) {
    if (!el.parentNode) continue;

    if (ORPHANED_NOTE_NODES.has(el.localName) && (!el.namespaceURI || el.namespaceURI === W_NS)) {
      toRemove.push(el);
      continue;
    }

    if (isW(el, 'bookmarkEnd')) {
      const oldId = getWAttr(el, 'id');
      if (oldId !== null && droppedBookmarkIds.has(oldId)) {
        toRemove.push(el);
      } else if (oldId !== null && bookmarkIdMap.has(oldId)) {
        el.setAttributeNS(W_NS, 'w:id', bookmarkIdMap.get(oldId));
      }
      continue;
    }

    if (
      (isW(el, 'headerReference') || isW(el, 'footerReference')) &&
      stripInvalidHeaderFooterRefs
    ) {
      toRemove.push(el);
      continue;
    }

    if (isW(el, 'headerReference') || isW(el, 'footerReference')) {
      const rid = el.getAttributeNS(R_NS, 'id') || el.getAttribute('r:id');
      if (!rid || !relIdMap.has(rid)) {
        toRemove.push(el);
        continue;
      }
    }

    if (isW(el, 'numId') && numIdMap && numIdMap.size > 0) {
      const oldNum = getWAttr(el, 'val');
      if (oldNum !== null && numIdMap.has(oldNum)) {
        el.setAttributeNS(W_NS, 'w:val', String(numIdMap.get(oldNum)));
      }
    }

    if (el.localName === 'docPr' || el.localName === 'cNvPr') {
      if (el.hasAttribute('id')) {
        state.nextDrawingId += 1;
        el.setAttribute('id', String(state.nextDrawingId));
      }
    }

    if (isW(el, 'hyperlink')) {
      const anchor = getWAttr(el, 'anchor');
      if (anchor && bookmarkNameMap.has(anchor)) {
        el.setAttributeNS(W_NS, 'w:anchor', bookmarkNameMap.get(anchor));
      }
      const rid = el.getAttributeNS(R_NS, 'id') || el.getAttribute('r:id');
      if (rid && !relIdMap.has(rid)) {
        if (el.hasAttributeNS(R_NS, 'id')) el.removeAttributeNS(R_NS, 'id');
        else el.removeAttribute('r:id');
      }
    }

    if (el.attributes) {
      for (let a = 0; a < el.attributes.length; a += 1) {
        const attr = el.attributes[a];
        if (attr.namespaceURI === R_NS || REL_ATTR_NAMES.has(attr.name)) {
          if (relIdMap.has(attr.value)) {
            attr.value = relIdMap.get(attr.value);
          }
        }
      }
    }
  }

  for (const node of toRemove) {
    if (node.parentNode) node.parentNode.removeChild(node);
  }
}

const attachSectPrToEnd = (outDoc, outBody, sectPrNode) => {
  if (!sectPrNode) return;
  const importedSect = outDoc.importNode(sectPrNode, true);
  const lastEl = outBody.lastElementChild;

  if (lastEl && isW(lastEl, 'p')) {
    let pPr = getDirectChildW(lastEl, 'pPr');
    if (!pPr) {
      pPr = outDoc.createElementNS(W_NS, 'w:pPr');
      lastEl.insertBefore(pPr, lastEl.firstChild);
    }
    if (!getDirectChildW(pPr, 'sectPr')) {
      pPr.appendChild(importedSect);
      return;
    }
  }

  const sepP = outDoc.createElementNS(W_NS, 'w:p');
  const pPr = outDoc.createElementNS(W_NS, 'w:pPr');
  pPr.appendChild(importedSect);
  sepP.appendChild(pPr);
  outBody.appendChild(sepP);
};

// Main client-side DOCX merger: Doc 1 serves as the base container
export async function mergeDocxFiles(files, options = {}, onProgress) {
  if (!files || files.length < 2) {
    throw new Error('Select at least 2 .docx files to merge.');
  }

  const separator = options.separator || 'section'; // section | page-break | continuous
  const preserveHeadersFooters =
    separator === 'section' && options.preserveHeadersFooters !== false;

  if (onProgress) onProgress(1, files.length, files[0].name);

  const firstBytes = new Uint8Array(await files[0].arrayBuffer());
  if (isLegacyDocHeader(firstBytes)) {
    throw new Error(`"${files[0].name}" is a legacy binary .doc file. Save it as .docx first.`);
  }

  const baseZip = await JSZip.loadAsync(firstBytes);
  const baseDocEntry = baseZip.file(DOC_XML_PATH);
  if (!baseDocEntry) {
    throw new Error(`"${files[0].name}" is missing word/document.xml.`);
  }

  const baseDoc = parseXml(await baseDocEntry.async('text'), 'word/document.xml');
  const baseBody = findBodyElement(baseDoc);
  if (!baseBody) {
    throw new Error(`"${files[0].name}" has an invalid .docx structure.`);
  }

  const baseCtEntry = baseZip.file(CONTENT_TYPES_PATH);
  const baseCtDoc = baseCtEntry
    ? parseXml(await baseCtEntry.async('text'), CONTENT_TYPES_PATH)
    : parseXml(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${CT_NS}"></Types>`,
        CONTENT_TYPES_PATH
      );

  const baseRelsPath = getRelsPathForPart(DOC_XML_PATH);
  const baseRelsDoc = await loadOrCreateRelsDoc(baseZip, baseRelsPath);

  const baseStylesEntry = baseZip.file(STYLES_XML_PATH);
  const baseStylesDoc = baseStylesEntry
    ? parseXml(await baseStylesEntry.async('text'), STYLES_XML_PATH)
    : null;

  let baseNumberingEntry = baseZip.file(NUMBERING_XML_PATH);
  let baseNumberingDoc = baseNumberingEntry
    ? parseXml(await baseNumberingEntry.async('text'), NUMBERING_XML_PATH)
    : null;

  const usedPathsLower = new Set(
    Object.keys(baseZip.files).map((k) => k.toLowerCase())
  );

  const bookmarkState = scanBookmarkState(baseDoc);
  const state = {
    nextDrawingId: scanMaxDrawingId(baseDoc),
    nextBookmarkId: bookmarkState.maxId,
    usedBookmarkNames: bookmarkState.names,
  };

  // Pull base trailing <w:sectPr> out so we can chain section layouts cleanly
  let activeTrailingSectPr = getDirectChildW(baseBody, 'sectPr');
  if (activeTrailingSectPr) {
    baseBody.removeChild(activeTrailingSectPr);
  }
  const baseFinalSectPrBackup = activeTrailingSectPr
    ? activeTrailingSectPr.cloneNode(true)
    : null;

  for (let i = 1; i < files.length; i += 1) {
    const file = files[i];
    const docIndex = i + 1;
    if (onProgress) onProgress(docIndex, files.length, file.name);

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (isLegacyDocHeader(bytes)) {
      throw new Error(`"${file.name}" is a legacy binary .doc file. Save it as .docx first.`);
    }

    const srcZip = await JSZip.loadAsync(bytes);
    const srcDocEntry = srcZip.file(DOC_XML_PATH);
    if (!srcDocEntry) {
      throw new Error(`"${file.name}" is missing word/document.xml.`);
    }

    const srcDoc = parseXml(await srcDocEntry.async('text'), `${file.name} document.xml`);
    const srcBody = findBodyElement(srcDoc);
    if (!srcBody) {
      throw new Error(`"${file.name}" has an invalid .docx structure.`);
    }

    mergeRootNamespaces(baseDoc.documentElement, srcDoc.documentElement);

    const srcCtEntry = srcZip.file(CONTENT_TYPES_PATH);
    const srcCtMeta = srcCtEntry
      ? readContentTypesMeta(parseXml(await srcCtEntry.async('text'), CONTENT_TYPES_PATH))
      : { defaults: new Map(), overrides: new Map() };

    // 1. Merge numbering definitions (ensures numbered/bullet lists stay isolated)
    let numIdMap = new Map();
    const srcNumEntry = srcZip.file(NUMBERING_XML_PATH);
    if (srcNumEntry) {
      const srcNumDoc = parseXml(await srcNumEntry.async('text'), NUMBERING_XML_PATH);
      if (!baseNumberingDoc) {
        baseNumberingDoc = parseXml(
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="${W_NS}"></w:numbering>`,
          NUMBERING_XML_PATH
        );
        const makeRelId = createRelIdGenerator(baseRelsDoc);
        const newRel = baseRelsDoc.createElementNS(REL_NS, 'Relationship');
        newRel.setAttribute('Id', makeRelId());
        newRel.setAttribute('Type', NUMBERING_REL_TYPE);
        newRel.setAttribute('Target', 'numbering.xml');
        baseRelsDoc.documentElement.appendChild(newRel);
        ensureOverrideContentType(baseCtDoc, NUMBERING_XML_PATH, NUMBERING_CONTENT_TYPE);
      }
      numIdMap = mergeNumberingXml(baseNumberingDoc, srcNumDoc);
    }

    // 2. Merge custom styles not already present in base styles.xml
    const srcStylesEntry = srcZip.file(STYLES_XML_PATH);
    if (srcStylesEntry && baseStylesDoc) {
      const srcStylesDoc = parseXml(await srcStylesEntry.async('text'), STYLES_XML_PATH);
      mergeStylesXml(baseStylesDoc, srcStylesDoc, numIdMap);
    }

    // 3. Copy images, external links, and (optionally) headers/footers with unique paths & rIds
    const copiedPartMap = new Map();
    const relIdMap = await importPartRelationships({
      srcZip,
      baseZip,
      srcPartPath: DOC_XML_PATH,
      baseRelsDoc,
      srcCtMeta,
      baseCtDoc,
      usedPathsLower,
      docIndex,
      includeHeadersFooters: preserveHeadersFooters,
      copiedPartMap,
      state,
    });

    // 4. Insert boundary break before this document's nodes
    if (separator === 'section') {
      attachSectPrToEnd(baseDoc, baseBody, activeTrailingSectPr);
    } else if (separator === 'page-break') {
      const sepP = baseDoc.createElementNS(W_NS, 'w:p');
      const r = baseDoc.createElementNS(W_NS, 'w:r');
      const br = baseDoc.createElementNS(W_NS, 'w:br');
      br.setAttributeNS(W_NS, 'w:type', 'page');
      r.appendChild(br);
      sepP.appendChild(r);
      baseBody.appendChild(sepP);
    }

    // 5. Append body children (excluding trailing <w:sectPr>)
    let srcTrailingSectPr = null;
    const srcBodyChildren = Array.from(srcBody.childNodes);
    const firstIncomingEl = srcBodyChildren.find(
      (n) => n.nodeType === 1 && !isW(n, 'sectPr')
    );

    // Prevent Word from fusing two adjacent <w:tbl> elements in continuous mode
    if (
      separator === 'continuous' &&
      baseBody.lastElementChild &&
      isW(baseBody.lastElementChild, 'tbl') &&
      firstIncomingEl &&
      isW(firstIncomingEl, 'tbl')
    ) {
      baseBody.appendChild(baseDoc.createElementNS(W_NS, 'w:p'));
    }

    for (const child of srcBodyChildren) {
      if (child.nodeType !== 1) continue;
      if (isW(child, 'sectPr')) {
        srcTrailingSectPr = child;
        continue;
      }

      const imported = baseDoc.importNode(child, true);
      sanitizeAndRemapSubtree(
        imported,
        relIdMap,
        numIdMap,
        docIndex,
        state,
        !preserveHeadersFooters
      );
      baseBody.appendChild(imported);
    }

    if (separator === 'section' && srcTrailingSectPr) {
      const importedSect = baseDoc.importNode(srcTrailingSectPr, true);
      sanitizeAndRemapSubtree(
        importedSect,
        relIdMap,
        numIdMap,
        docIndex,
        state,
        !preserveHeadersFooters
      );
      setSectionStartNextPage(importedSect, baseDoc);
      activeTrailingSectPr = importedSect;
    }
  }

  // Ensure a trailing <w:p> exists before <w:sectPr> if body ends on a table or is empty
  if (!baseBody.lastElementChild || isW(baseBody.lastElementChild, 'tbl')) {
    baseBody.appendChild(baseDoc.createElementNS(W_NS, 'w:p'));
  }

  const finalSectPr =
    separator === 'section' ? activeTrailingSectPr || baseFinalSectPrBackup : baseFinalSectPrBackup;
  if (finalSectPr) {
    baseBody.appendChild(baseDoc.importNode(finalSectPr, true));
  }

  baseZip.file(DOC_XML_PATH, serializeXml(baseDoc));
  baseZip.file(baseRelsPath, serializeXml(baseRelsDoc));
  baseZip.file(CONTENT_TYPES_PATH, serializeXml(baseCtDoc));
  if (baseStylesDoc) baseZip.file(STYLES_XML_PATH, serializeXml(baseStylesDoc));
  if (baseNumberingDoc) baseZip.file(NUMBERING_XML_PATH, serializeXml(baseNumberingDoc));

  return baseZip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}