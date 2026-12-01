import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

sharp.cache(false);

export class InvalidPayloadError extends Error {
  constructor(field, reason) {
    super(`Invalid payload field "${field}": ${reason}`);
    this.name = 'InvalidPayloadError';
    this.code = 'INVALID_PAYLOAD';
    this.statusCode = 400;
    this.field = field;
    this.reason = reason;
  }
}

export class AnnotationError extends Error {
  constructor(file, cause) {
    super(`Annotation failed for "${file}": ${cause?.message || String(cause)}`);
    this.name = 'AnnotationError';
    this.code = 'ANNOTATION_ERROR';
    this.statusCode = 500;
    this.file = file;
    this.cause = cause;
  }
}

export function validateRedactionBox(box) {
  if (!box || typeof box !== 'object' || Array.isArray(box)) {
    throw new InvalidPayloadError('redactions', 'box must be an object');
  }

  const x = Number(box.x);
  const y = Number(box.y);
  const w = Number(box.w);
  const h = Number(box.h);

  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) {
    throw new InvalidPayloadError('redactions', 'coordinates x, y, w, h must be finite numbers');
  }
  if (x < 0 || x >= 1 || y < 0 || y >= 1) {
    throw new InvalidPayloadError('redactions', 'x and y must be within [0, 1)');
  }
  if (w <= 0 || h <= 0) {
    throw new InvalidPayloadError('redactions', 'w and h must be strictly positive');
  }
  if (x + w > 1 + 1e-9 || y + h > 1 + 1e-9) {
    throw new InvalidPayloadError('redactions', 'redaction box exceeds normalized bounds [0, 1]');
  }

  const target = box.target === 'result' ? 'result' : 'action';
  const rawBlur = box.blurRadius === undefined ? 14 : Number(box.blurRadius);
  if (!Number.isFinite(rawBlur)) {
    throw new InvalidPayloadError('redactions', 'blurRadius must be a finite number');
  }
  const blurRadius = Math.max(4, Math.min(40, Math.round(rawBlur)));
  const id = typeof box.id === 'string' && box.id.trim().length > 0
    ? box.id.trim()
    : `red_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  return {
    id,
    target,
    x,
    y,
    w: Math.min(w, 1 - x),
    h: Math.min(h, 1 - y),
    blurRadius
  };
}

export class FrameAnnotator {
  constructor({ sharpInstance = sharp } = {}) {
    this.sharp = sharpInstance;
  }

  buildHighlightSvg(imgW, imgH, coords, stepNumber) {
    const winW = coords.winW || imgW;
    const winH = coords.winH || imgH;
    const scaleX = winW > 0 ? imgW / winW : 1;
    const scaleY = winH > 0 ? imgH / winH : 1;

    const boxX = Math.round((coords.x || 0) * scaleX);
    const boxY = Math.round((coords.y || 0) * scaleY);
    const boxW = Math.round((coords.width || 0) * scaleX);
    const boxH = Math.round((coords.height || 0) * scaleY);

    let svgElements = '';

    if (boxW > 4 && boxH > 4) {
      const pad = 4;
      const x = Math.max(2, Math.min(imgW - 6, boxX - pad));
      const y = Math.max(2, Math.min(imgH - 6, boxY - pad));
      const w = Math.max(2, Math.min(imgW - x - 2, boxW + pad * 2));
      const h = Math.max(2, Math.min(imgH - y - 2, boxH + pad * 2));

      const badgeX = Math.max(15, Math.min(imgW - 15, x));
      const badgeY = y > 24 ? y - 10 : Math.min(imgH - 15, y + h + 14);

      svgElements = `
        <filter id="fs-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#000000" flood-opacity="0.85"/>
        </filter>
        <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="none" stroke="#ff0055" stroke-width="3.5" filter="url(#fs-glow)" />
        <rect x="${x + 1}" y="${y + 1}" width="${Math.max(0, w - 2)}" height="${Math.max(0, h - 2)}" rx="5" fill="none" stroke="#ffffff" stroke-width="1" stroke-opacity="0.4" />
        <circle cx="${badgeX}" cy="${badgeY}" r="13" fill="#ff0055" stroke="#ffffff" stroke-width="1.5" filter="url(#fs-glow)" />
        <text x="${badgeX}" y="${badgeY + 4.5}" fill="#ffffff" font-size="11" font-weight="900" text-anchor="middle" font-family="system-ui, -apple-system, monospace">${stepNumber}</text>
      `;
    } else {
      const rawClickX = Math.round((coords.clickX || coords.x || imgW / 2) * scaleX);
      const rawClickY = Math.round((coords.clickY || coords.y || imgH / 2) * scaleY);
      const clickX = Math.max(24, Math.min(imgW - 28, rawClickX));
      const clickY = Math.max(28, Math.min(imgH - 24, rawClickY));

      svgElements = `
        <filter id="fs-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#000000" flood-opacity="0.85"/>
        </filter>
        <circle cx="${clickX}" cy="${clickY}" r="22" fill="rgba(255, 0, 85, 0.15)" stroke="#ff0055" stroke-width="3" filter="url(#fs-glow)" />
        <circle cx="${clickX}" cy="${clickY}" r="5" fill="#ff0055" stroke="#ffffff" stroke-width="1.5" />
        <circle cx="${clickX + 16}" cy="${clickY - 16}" r="12" fill="#ff0055" stroke="#ffffff" stroke-width="1.5" filter="url(#fs-glow)" />
        <text x="${clickX + 16}" y="${clickY - 12}" fill="#ffffff" font-size="10" font-weight="900" text-anchor="middle" font-family="system-ui, monospace">${stepNumber}</text>
      `;
    }

    return `<svg width="${imgW}" height="${imgH}" xmlns="http://www.w3.org/2000/svg">${svgElements}</svg>`;
  }

  async applyRedactions(rawBuffer, redactions = []) {
    const validated = (redactions || []).map(validateRedactionBox);
    if (validated.length === 0) {
      return rawBuffer;
    }

    const meta = await this.sharp(rawBuffer).metadata();
    const imgW = meta.width;
    const imgH = meta.height;
    if (!imgW || !imgH) {
      throw new AnnotationError('buffer', new Error('missing image dimensions'));
    }

    const overlays = [];
    for (const box of validated) {
      const left = Math.max(0, Math.min(imgW - 1, Math.round(box.x * imgW)));
      const top = Math.max(0, Math.min(imgH - 1, Math.round(box.y * imgH)));
      const width = Math.max(1, Math.min(imgW - left, Math.round(box.w * imgW)));
      const height = Math.max(1, Math.min(imgH - top, Math.round(box.h * imgH)));
      const sigma = Math.max(2, Math.min(40, Math.round(box.blurRadius / 2)));

      const blurredPatch = await this.sharp(rawBuffer)
        .extract({ left, top, width, height })
        .blur(sigma)
        .toBuffer();

      overlays.push({ input: blurredPatch, left, top });
    }

    return this.sharp(rawBuffer)
      .composite(overlays)
      .png({ compressionLevel: 7 })
      .toBuffer();
  }

  async renderFrame(rawBuffer, { coords = null, stepNumber = null, redactions = [], includeHighlight = true } = {}) {
    let working = await this.applyRedactions(rawBuffer, redactions);

    if (includeHighlight && coords && stepNumber !== null && stepNumber !== undefined) {
      const meta = await this.sharp(working).metadata();
      const svgOverlay = this.buildHighlightSvg(meta.width, meta.height, coords, stepNumber);
      working = await this.sharp(working)
        .composite([{ input: Buffer.from(svgOverlay), top: 0, left: 0 }])
        .png({ compressionLevel: 7 })
        .toBuffer();
    } else if (working === rawBuffer) {
      return rawBuffer;
    }

    return working;
  }

  async writeRawAndAnnotated({
    rawBuffer,
    rawPath = null,
    outputPath,
    coords = null,
    stepNumber = null,
    redactions = [],
    includeHighlight = true,
    fallbackToRaw = true
  }) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    if (rawPath) {
      fs.mkdirSync(path.dirname(rawPath), { recursive: true });
      fs.writeFileSync(rawPath, rawBuffer);
    }

    try {
      const rendered = await this.renderFrame(rawBuffer, {
        coords,
        stepNumber,
        redactions,
        includeHighlight
      });
      fs.writeFileSync(outputPath, rendered);
      return { ok: true, outputPath, rawPath };
    } catch (err) {
      if (err instanceof InvalidPayloadError) {
        throw err;
      }
      if (!fallbackToRaw) {
        throw new AnnotationError(outputPath, err);
      }
      fs.writeFileSync(outputPath, rawBuffer);
      return { ok: false, outputPath, rawPath, error: err };
    }
  }
}
