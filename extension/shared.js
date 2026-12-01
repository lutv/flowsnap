export function isRestrictedUrl(url) {
  if (typeof url !== 'string' || url.trim().length === 0) {
    return true;
  }
  const lower = url.trim().toLowerCase();
  const blockedPrefixes = [
    'chrome://',
    'chrome-extension://',
    'edge://',
    'about:',
    'devtools://',
    'view-source:',
    'moz-extension://'
  ];
  if (blockedPrefixes.some((p) => lower.startsWith(p))) {
    return true;
  }
  if (lower.startsWith('https://chrome.google.com/webstore') || lower.startsWith('https://chromewebstore.google.com')) {
    return true;
  }
  return !(lower.startsWith('http://') || lower.startsWith('https://'));
}

export function sanitizeFolderSlug(raw) {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\.{2,}/g, '-')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 64);
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return `sop-${Date.now()}`;
  }
  return cleaned;
}

export function translateFrameRectToTop(rect, frameOffsets = [], topViewport = null) {
  let offsetX = 0;
  let offsetY = 0;
  for (const off of frameOffsets || []) {
    offsetX += Number(off?.left || 0);
    offsetY += Number(off?.top || 0);
  }

  return {
    x: Math.round(Number(rect?.x || 0) + offsetX),
    y: Math.round(Number(rect?.y || 0) + offsetY),
    width: Math.round(Number(rect?.width || 0)),
    height: Math.round(Number(rect?.height || 0)),
    clickX: Math.round(Number(rect?.clickX ?? rect?.x ?? 0) + offsetX),
    clickY: Math.round(Number(rect?.clickY ?? rect?.y ?? 0) + offsetY),
    winW: Number(topViewport?.winW || rect?.winW || 1280),
    winH: Number(topViewport?.winH || rect?.winH || 800),
    dpr: Number(topViewport?.dpr || rect?.dpr || 1)
  };
}

export function isSensitiveFieldMeta(meta) {
  if (!meta || typeof meta !== 'object') {
    return false;
  }
  if (String(meta.type || '').toLowerCase() === 'password') {
    return true;
  }
  const ac = String(meta.autocomplete || '').toLowerCase();
  if (ac.includes('password') || ac.includes('cc-')) {
    return true;
  }
  if (meta.hasRedactAttr) {
    return true;
  }
  const combined = `${meta.name || ''} ${meta.id || ''} ${meta.placeholder || ''}`.toLowerCase();
  return /password|token|secret|apikey|api_key|pin|cvv|rekening|card_number|credit_card/.test(combined);
}
