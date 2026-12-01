import fs from 'node:fs';
import path from 'node:path';
import { InvalidPayloadError, validateRedactionBox } from './annotator.mjs';

export class InvalidPathError extends Error {
  constructor(targetPath, reason) {
    super(`Invalid path "${targetPath}": ${reason}`);
    this.name = 'InvalidPathError';
    this.code = 'INVALID_PATH';
    this.statusCode = 403;
    this.targetPath = targetPath;
    this.reason = reason;
  }
}

export class RecordingNotFoundError extends Error {
  constructor(recordingId) {
    super(`Recording "${recordingId}" not found`);
    this.name = 'RecordingNotFoundError';
    this.code = 'RECORDING_NOT_FOUND';
    this.statusCode = 404;
    this.recordingId = recordingId;
  }
}

export class StepNotFoundError extends Error {
  constructor(recordingId, stepId) {
    super(`Step "${stepId}" not found in recording "${recordingId}"`);
    this.name = 'StepNotFoundError';
    this.code = 'STEP_NOT_FOUND';
    this.statusCode = 404;
    this.recordingId = recordingId;
    this.stepId = stepId;
  }
}

export function isSafeFolderName(name) {
  if (typeof name !== 'string' || name.length === 0 || name.length > 128) {
    return false;
  }
  if (/[\/\\]|\.\.|\0/.test(name)) {
    return false;
  }
  return name !== '.' && name !== '..';
}

export function isPathInside(parentDir, targetPath) {
  const resolvedParent = path.resolve(parentDir);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget === resolvedParent || resolvedTarget.startsWith(resolvedParent + path.sep);
}

export function generateStepId() {
  return `step_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeStepRecord(raw, ordinal) {
  const stepNumber = Number.isInteger(raw?.step) && raw.step >= 1 ? raw.step : ordinal;
  const id = typeof raw?.id === 'string' && raw.id.length > 0
    ? raw.id
    : `step_${String(stepNumber).padStart(3, '0')}`;
  const source = raw?.source === 'extension' ? 'extension' : 'playwright';
  const actionFile = raw?.actionFile || null;
  const rawActionFile = raw?.rawActionFile || actionFile;
  const resultFile = raw?.resultFile || null;
  const rawResultFile = raw?.rawResultFile !== undefined ? raw.rawResultFile : resultFile;
  const redactions = Array.isArray(raw?.redactions)
    ? raw.redactions.map(validateRedactionBox)
    : [];

  const normalized = {
    id,
    step: stepNumber,
    source,
    type: raw?.type || 'click',
    label: raw?.label || 'action',
    tag: raw?.tag || 'element',
    url: raw?.url || '',
    coords: raw?.coords || null,
    rawActionFile,
    actionFile,
    rawResultFile,
    resultFile,
    isRedacted: Boolean(raw?.isRedacted) || redactions.length > 0,
    redactions,
    timestamp: raw?.timestamp || new Date().toISOString()
  };

  if (raw?.aiTitle !== undefined) normalized.aiTitle = raw.aiTitle;
  if (raw?.aiDescription !== undefined) normalized.aiDescription = raw.aiDescription;
  if (raw?.aiValidation !== undefined) normalized.aiValidation = raw.aiValidation;

  return normalized;
}

export class ManifestStore {
  constructor({ primaryRecDir, searchDirs = null }) {
    this.primaryRecDir = path.resolve(primaryRecDir);
    const candidateDirs = Array.isArray(searchDirs) && searchDirs.length > 0
      ? searchDirs
      : [this.primaryRecDir];
    this.searchDirs = [...new Set(candidateDirs.map((d) => path.resolve(d)))];
  }

  assertValidId(recordingId) {
    if (!isSafeFolderName(recordingId)) {
      throw new InvalidPathError(String(recordingId), 'unsafe recording identifier');
    }
  }

  resolveExistingDir(recordingId) {
    this.assertValidId(recordingId);
    for (const root of this.searchDirs) {
      const candidate = path.resolve(root, recordingId);
      if (!isPathInside(root, candidate)) {
        throw new InvalidPathError(recordingId, 'path escapes root directory');
      }
      if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
        return candidate;
      }
    }
    throw new RecordingNotFoundError(recordingId);
  }

  ensureRecordingDir(recordingId, metaPatch = null) {
    this.assertValidId(recordingId);
    for (const root of this.searchDirs) {
      const candidate = path.resolve(root, recordingId);
      if (!isPathInside(root, candidate)) {
        throw new InvalidPathError(recordingId, 'path escapes root directory');
      }
      if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
        if (metaPatch) {
          const current = this.readMeta(candidate, recordingId);
          this.writeMeta(candidate, { ...current, ...metaPatch, id: recordingId });
        }
        return candidate;
      }
    }

    const targetDir = path.resolve(this.primaryRecDir, recordingId);
    if (!isPathInside(this.primaryRecDir, targetDir)) {
      throw new InvalidPathError(recordingId, 'path escapes primary recordings directory');
    }
    fs.mkdirSync(targetDir, { recursive: true });
    this.writeMeta(targetDir, {
      id: recordingId,
      title: metaPatch?.title || recordingId,
      source: metaPatch?.source || 'playwright',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    return targetDir;
  }

  readMeta(dirPath, fallbackId) {
    const metaPath = path.join(dirPath, 'meta.json');
    if (fs.existsSync(metaPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
        return {
          id: fallbackId,
          title: parsed.title || fallbackId,
          source: parsed.source === 'extension' ? 'extension' : 'playwright',
          createdAt: parsed.createdAt || new Date().toISOString(),
          updatedAt: parsed.updatedAt || new Date().toISOString()
        };
      } catch {}
    }
    const stat = fs.statSync(dirPath);
    return {
      id: fallbackId,
      title: fallbackId,
      source: 'playwright',
      createdAt: stat.birthtime.toISOString(),
      updatedAt: stat.mtime.toISOString()
    };
  }

  writeMeta(dirPath, meta) {
    const metaPath = path.join(dirPath, 'meta.json');
    this.writeJsonAtomic(metaPath, {
      ...meta,
      updatedAt: new Date().toISOString()
    });
  }

  writeJsonAtomic(filePath, payload) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf-8');
    fs.renameSync(tmpPath, filePath);
  }

  readStepsFromDir(dirPath) {
    const manifestPath = path.join(dirPath, 'steps.json');
    if (!fs.existsSync(manifestPath)) {
      return [];
    }
    const rawList = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
    if (!Array.isArray(rawList)) {
      return [];
    }
    return rawList.map((item, idx) => normalizeStepRecord(item, idx + 1));
  }

  readSteps(recordingId) {
    const dirPath = this.resolveExistingDir(recordingId);
    return this.readStepsFromDir(dirPath);
  }

  writeStepsAtomic(dirPath, steps) {
    const reindexed = steps.map((s, idx) => normalizeStepRecord({ ...s, step: idx + 1 }, idx + 1));
    this.writeJsonAtomic(path.join(dirPath, 'steps.json'), reindexed);
    return reindexed;
  }

  listRecordings() {
    const list = [];
    const seen = new Set();

    for (const searchDir of this.searchDirs) {
      if (!fs.existsSync(searchDir)) continue;
      const entries = fs.readdirSync(searchDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory() || seen.has(entry.name)) continue;
        if (!isSafeFolderName(entry.name)) continue;
        seen.add(entry.name);

        const dirPath = path.join(searchDir, entry.name);
        const guideMd = path.join(dirPath, 'GUIDE.md');
        const guideHtml = path.join(dirPath, 'index.html');
        const meta = this.readMeta(dirPath, entry.name);

        let steps = [];
        try {
          steps = this.readStepsFromDir(dirPath);
        } catch {}

        const stat = fs.statSync(dirPath);
        list.push({
          id: entry.name,
          title: meta.title || entry.name,
          source: meta.source || (steps[0]?.source || 'playwright'),
          stepsCount: steps.length,
          updatedAt: stat.mtime.toISOString(),
          outDir: `./recordings/${entry.name}`,
          absolutePath: dirPath,
          hasGuide: fs.existsSync(guideMd),
          hasHtml: fs.existsSync(guideHtml),
          viewerUrl: `/recordings/${entry.name}/index.html`,
          steps
        });
      }
    }

    list.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    return list;
  }

  appendStep(recordingId, stepInput, metaPatch = null) {
    const dirPath = this.ensureRecordingDir(recordingId, metaPatch);
    const existing = this.readStepsFromDir(dirPath);
    const nextOrdinal = existing.length + 1;
    const created = normalizeStepRecord(
      {
        ...stepInput,
        id: stepInput.id || generateStepId(),
        step: nextOrdinal
      },
      nextOrdinal
    );
    const steps = this.writeStepsAtomic(dirPath, [...existing, created]);
    return { step: steps[steps.length - 1], steps, dirPath };
  }

  findStepIndex(steps, stepId) {
    const idxById = steps.findIndex((s) => s.id === stepId);
    if (idxById !== -1) return idxById;
    return steps.findIndex((s) => String(s.step) === String(stepId));
  }

  updateStep(recordingId, stepId, patch) {
    const dirPath = this.resolveExistingDir(recordingId);
    const steps = this.readStepsFromDir(dirPath);
    const idx = this.findStepIndex(steps, stepId);
    if (idx === -1) {
      throw new StepNotFoundError(recordingId, stepId);
    }

    const current = steps[idx];
    const next = { ...current };

    if (patch.label !== undefined) next.label = String(patch.label);
    if (patch.aiTitle !== undefined) next.aiTitle = String(patch.aiTitle);
    if (patch.aiDescription !== undefined) next.aiDescription = String(patch.aiDescription);
    if (patch.aiValidation !== undefined) next.aiValidation = String(patch.aiValidation);
    if (patch.actionFile !== undefined) next.actionFile = patch.actionFile;
    if (patch.resultFile !== undefined) next.resultFile = patch.resultFile;
    if (patch.redactions !== undefined) {
      if (!Array.isArray(patch.redactions)) {
        throw new InvalidPayloadError('redactions', 'must be an array');
      }
      next.redactions = patch.redactions.map(validateRedactionBox);
      next.isRedacted = patch.isRedacted !== undefined
        ? Boolean(patch.isRedacted)
        : next.redactions.length > 0;
    } else if (patch.isRedacted !== undefined) {
      next.isRedacted = Boolean(patch.isRedacted);
    }

    steps[idx] = next;
    const saved = this.writeStepsAtomic(dirPath, steps);
    return { step: saved[idx], steps: saved, dirPath };
  }

  reorderSteps(recordingId, orderedStepIds) {
    const dirPath = this.resolveExistingDir(recordingId);
    const steps = this.readStepsFromDir(dirPath);

    if (!Array.isArray(orderedStepIds) || orderedStepIds.length !== steps.length) {
      throw new InvalidPayloadError('orderedStepIds', 'must match current step count');
    }
    const uniqueIds = new Set(orderedStepIds);
    if (uniqueIds.size !== orderedStepIds.length) {
      throw new InvalidPayloadError('orderedStepIds', 'duplicate step IDs are not allowed');
    }

    const byId = new Map(steps.map((s) => [s.id, s]));
    const reordered = [];
    for (const sid of orderedStepIds) {
      const found = byId.get(sid);
      if (!found) {
        throw new InvalidPayloadError('orderedStepIds', `unknown step ID "${sid}"`);
      }
      reordered.push(found);
    }

    const saved = this.writeStepsAtomic(dirPath, reordered);
    return { steps: saved, dirPath };
  }

  deleteStep(recordingId, stepId) {
    const dirPath = this.resolveExistingDir(recordingId);
    const steps = this.readStepsFromDir(dirPath);
    const idx = this.findStepIndex(steps, stepId);
    if (idx === -1) {
      throw new StepNotFoundError(recordingId, stepId);
    }

    const removed = steps[idx];
    const remaining = steps.filter((_, i) => i !== idx);
    const saved = this.writeStepsAtomic(dirPath, remaining);

    const stillReferenced = new Set();
    for (const s of saved) {
      if (s.actionFile) stillReferenced.add(s.actionFile);
      if (s.rawActionFile) stillReferenced.add(s.rawActionFile);
      if (s.resultFile) stillReferenced.add(s.resultFile);
      if (s.rawResultFile) stillReferenced.add(s.rawResultFile);
    }

    const candidateOrphans = [
      removed.actionFile,
      removed.rawActionFile,
      removed.resultFile,
      removed.rawResultFile
    ].filter(Boolean);

    for (const relFile of candidateOrphans) {
      if (stillReferenced.has(relFile)) continue;
      const absFile = path.resolve(dirPath, relFile);
      if (isPathInside(dirPath, absFile) && fs.existsSync(absFile)) {
        try {
          fs.unlinkSync(absFile);
        } catch {}
      }
    }

    return { removed, steps: saved, dirPath };
  }

  deleteRecording(recordingId) {
    const dirPath = this.resolveExistingDir(recordingId);
    const allowed = this.searchDirs.some((root) => isPathInside(root, dirPath));
    if (!allowed) {
      throw new InvalidPathError(recordingId, 'path outside allowed recordings roots');
    }
    fs.rmSync(dirPath, { recursive: true, force: true });
    return { deletedId: recordingId, deletedPath: dirPath };
  }
}
