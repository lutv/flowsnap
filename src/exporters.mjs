import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import sharp from 'sharp';
import { GuideGenerator } from './generator.mjs';
import { isPathInside } from './store.mjs';

sharp.cache(false);

export class ExportError extends Error {
  constructor(format, reason) {
    super(`Export failed (${format}): ${reason}`);
    this.name = 'ExportError';
    this.code = 'EXPORT_ERROR';
    this.statusCode = 422;
    this.format = format;
    this.reason = reason;
  }
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf-8');
    const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const deflated = zlib.deflateRawSync(rawBuf);
    const useDeflate = deflated.length < rawBuf.length;
    const payload = useDeflate ? deflated : rawBuf;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(rawBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

export class ExporterService {
  constructor({ playwrightLoader = null, sharpInstance = sharp } = {}) {
    this.playwrightLoader = playwrightLoader || (() => import('playwright'));
    this.sharp = sharpInstance;
  }

  loadSteps(dirPath, steps = null) {
    if (Array.isArray(steps)) return steps;
    const manifestPath = path.join(dirPath, 'steps.json');
    if (!fs.existsSync(manifestPath)) return [];
    return JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  }

  mimeForExt(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
    if (ext === '.webp') return 'image/webp';
    return 'image/png';
  }

  async toDataUri(filePath) {
    const raw = fs.readFileSync(filePath);
    try {
      const webp = await this.sharp(raw).webp({ quality: 82 }).toBuffer();
      return `data:image/webp;base64,${webp.toString('base64')}`;
    } catch {
      return `data:${this.mimeForExt(filePath)};base64,${raw.toString('base64')}`;
    }
  }

  async exportSingleHtml(dirPath, { title = null, steps = null } = {}) {
    const resolvedDir = path.resolve(dirPath);
    const stepList = this.loadSteps(resolvedDir, steps);
    const generator = new GuideGenerator(resolvedDir, { title: title || path.basename(resolvedDir) });
    const rawHtml = generator.buildHTML(stepList);

    const matches = [...rawHtml.matchAll(/src="([^"]+)"/g)];
    const replacements = new Map();

    for (const match of matches) {
      const src = match[1];
      if (!src || src.startsWith('data:') || src.startsWith('http://') || src.startsWith('https://')) {
        continue;
      }
      if (replacements.has(src)) continue;

      const candidate = path.resolve(resolvedDir, src);
      if (!isPathInside(resolvedDir, candidate) || !fs.existsSync(candidate)) {
        continue;
      }
      replacements.set(src, await this.toDataUri(candidate));
    }

    const embedded = rawHtml.replace(/src="([^"]+)"/g, (full, src) => {
      if (replacements.has(src)) {
        return `src="${replacements.get(src)}"`;
      }
      return full;
    });

    return Buffer.from(embedded, 'utf-8');
  }

  async launchHeadlessBrowser(playwright) {
    const channels = process.platform === 'darwin'
      ? [undefined, 'chrome', 'msedge', 'chromium']
      : [undefined, 'msedge', 'chrome', 'chromium'];

    let lastErr = null;
    for (const channel of channels) {
      try {
        const opts = { headless: true };
        if (channel) opts.channel = channel;
        return await playwright.chromium.launch(opts);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('No Chromium browser available');
  }

  async exportPdf(dirPath, { title = null, steps = null } = {}) {
    const htmlBuffer = await this.exportSingleHtml(dirPath, { title, steps });
    const html = htmlBuffer.toString('utf-8');

    let playwright;
    try {
      playwright = await this.playwrightLoader();
    } catch (err) {
      throw new ExportError('pdf', `Playwright not available: ${err.message}`);
    }

    let browser = null;
    try {
      browser = await this.launchHeadlessBrowser(playwright);
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'load' });
      const pdfBuffer = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '14mm', bottom: '14mm', left: '12mm', right: '12mm' }
      });
      return Buffer.from(pdfBuffer);
    } catch (err) {
      if (err instanceof ExportError) throw err;
      throw new ExportError('pdf', err.message);
    } finally {
      if (browser) {
        await browser.close().catch(() => {});
      }
    }
  }

  async exportZip(dirPath, { title = null, steps = null } = {}) {
    const resolvedDir = path.resolve(dirPath);
    const stepList = this.loadSteps(resolvedDir, steps);
    const generator = new GuideGenerator(resolvedDir, { title: title || path.basename(resolvedDir) });

    const entries = [
      { name: 'GUIDE.md', data: Buffer.from(generator.buildMarkdown(stepList), 'utf-8') },
      { name: 'index.html', data: Buffer.from(generator.buildHTML(stepList), 'utf-8') },
      { name: 'steps.json', data: Buffer.from(JSON.stringify(stepList, null, 2), 'utf-8') }
    ];

    const seenImages = new Set();
    for (const s of stepList) {
      for (const fileName of [s.actionFile, s.resultFile]) {
        if (!fileName || seenImages.has(fileName)) continue;
        const absFile = path.resolve(resolvedDir, fileName);
        if (isPathInside(resolvedDir, absFile) && fs.existsSync(absFile) && fs.statSync(absFile).isFile()) {
          seenImages.add(fileName);
          entries.push({ name: fileName, data: fs.readFileSync(absFile) });
        }
      }
    }

    return buildZipBuffer(entries);
  }

  exportMarkdown(dirPath, { title = null, steps = null } = {}) {
    const resolvedDir = path.resolve(dirPath);
    const mdPath = path.join(resolvedDir, 'GUIDE.md');
    if (fs.existsSync(mdPath) && !steps && !title) {
      return fs.readFileSync(mdPath);
    }
    const stepList = this.loadSteps(resolvedDir, steps);
    const generator = new GuideGenerator(resolvedDir, { title: title || path.basename(resolvedDir) });
    return Buffer.from(generator.buildMarkdown(stepList), 'utf-8');
  }
}
