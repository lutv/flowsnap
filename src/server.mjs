#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { ConfigManager } from './config.mjs';
import { AgentInstaller } from './installer.mjs';
import { FrameAnnotator, InvalidPayloadError } from './annotator.mjs';
import {
  ManifestStore,
  InvalidPathError,
  RecordingNotFoundError,
  StepNotFoundError,
  isPathInside,
  isSafeFolderName
} from './store.mjs';
import { EventBus } from './events.mjs';
import { ExporterService, ExportError } from './exporters.mjs';
import { GuideGenerator } from './generator.mjs';
import { AIEnhancer } from './ai_enhancer.mjs';

export { isPathInside, isSafeFolderName };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT_DIR = path.resolve(__dirname, '..');

const dataDirCache = new Map();
const MAX_LOGS = 1000;
const logBuffer = [];
const logListeners = new Set();

export function resolveDataDir(appDir = DEFAULT_ROOT_DIR) {
  const cacheKey = `${process.env.FLOWSNAP_DATA_DIR || ''}::${appDir}`;
  if (dataDirCache.has(cacheKey)) {
    return dataDirCache.get(cacheKey);
  }

  let resolvedDir = appDir;

  if (process.env.FLOWSNAP_DATA_DIR) {
    const custom = path.resolve(process.env.FLOWSNAP_DATA_DIR);
    try {
      if (!fs.existsSync(custom)) fs.mkdirSync(custom, { recursive: true });
      dataDirCache.set(cacheKey, custom);
      return custom;
    } catch {}
  }

  const isSystemPath =
    appDir.startsWith('/usr') ||
    appDir.startsWith('/opt') ||
    appDir.startsWith('/Library') ||
    appDir.includes('/Applications') ||
    appDir.includes('Contents/Resources') ||
    appDir.toLowerCase().includes('program files') ||
    appDir.toLowerCase().includes('windows');

  if (isSystemPath) {
    const userDir = path.join(os.homedir(), 'flowsnap');
    try {
      if (!fs.existsSync(userDir)) fs.mkdirSync(userDir, { recursive: true });
      dataDirCache.set(cacheKey, userDir);
      return userDir;
    } catch {}
  }

  try {
    const testFile = path.join(appDir, '.write_perm_test_' + Date.now());
    fs.writeFileSync(testFile, '1');
    fs.unlinkSync(testFile);
    resolvedDir = appDir;
  } catch {
    const userDir = path.join(os.homedir(), 'flowsnap');
    try {
      if (!fs.existsSync(userDir)) fs.mkdirSync(userDir, { recursive: true });
      resolvedDir = userDir;
    } catch {
      resolvedDir = appDir;
    }
  }

  dataDirCache.set(cacheKey, resolvedDir);
  return resolvedDir;
}

export function logMessage(level, message, meta = null) {
  const entry = {
    id: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
    timestamp: new Date().toISOString(),
    level: level.toUpperCase(),
    message: String(message),
    meta: meta || null
  };

  logBuffer.push(entry);
  if (logBuffer.length > MAX_LOGS) {
    logBuffer.shift();
  }

  const colors = {
    INFO: '\x1b[36m',
    WARN: '\x1b[33m',
    ERROR: '\x1b[31m',
    ACTION: '\x1b[32m',
    DEBUG: '\x1b[90m',
    RESET: '\x1b[0m'
  };
  const color = colors[entry.level] || colors.INFO;
  console.log(`${color}[${entry.level}] ${new Date().toLocaleTimeString()} ${entry.message}${colors.RESET}`);

  try {
    const logDir = path.join(resolveDataDir(DEFAULT_ROOT_DIR), 'recordings');
    if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
    const logLine = `[${entry.timestamp}] [${entry.level}] ${entry.message} ${meta ? JSON.stringify(meta) : ''}\n`;
    fs.appendFileSync(path.join(logDir, 'flowsnap.log'), logLine, 'utf-8');
  } catch {}

  for (const listener of [...logListeners]) {
    try {
      listener(entry);
    } catch {}
  }

  return entry;
}

function openFolderInExplorer(folderPath) {
  const resolved = path.resolve(folderPath);
  const cmd = process.platform === 'win32'
    ? 'explorer.exe'
    : (process.platform === 'darwin' ? 'open' : 'xdg-open');
  const child = spawn(cmd, [resolved], {
    detached: true,
    stdio: 'ignore',
    shell: false
  });
  child.unref();
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
}

function sendDomainError(res, err) {
  if (
    err instanceof InvalidPathError ||
    err instanceof InvalidPayloadError ||
    err instanceof RecordingNotFoundError ||
    err instanceof StepNotFoundError ||
    err instanceof ExportError
  ) {
    sendJson(res, err.statusCode, { error: err.message, code: err.code });
    return true;
  }
  return false;
}

async function readJsonBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        settled = true;
        const err = new Error('Payload melebihi batas maksimal 25MB');
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf-8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        const parseErr = new InvalidPayloadError('body', `JSON tidak valid: ${err.message}`);
        reject(parseErr);
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function decodeBase64Image(raw) {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    throw new InvalidPayloadError('image', 'image payload must be a non-empty string');
  }
  const trimmed = raw.trim();
  const dataUriMatch = trimmed.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
  const b64 = dataUriMatch ? dataUriMatch[2] : trimmed;
  if (!/^[A-Za-z0-9+/=]+$/.test(b64)) {
    throw new InvalidPayloadError('image', 'invalid base64 image encoding');
  }
  const buf = Buffer.from(b64, 'base64');
  if (buf.length === 0 || buf.length > 20 * 1024 * 1024) {
    throw new InvalidPayloadError('image', 'decoded image size out of bounds');
  }
  return buf;
}

export function createFlowSnapServer(options = {}) {
  const rootDir = options.rootDir || DEFAULT_ROOT_DIR;
  const dataDir = options.dataDir || resolveDataDir(rootDir);
  const recDir = path.join(dataDir, 'recordings');
  try {
    if (!fs.existsSync(recDir)) fs.mkdirSync(recDir, { recursive: true });
  } catch {}

  const searchDirs = options.searchDirs || (
    options.dataDir
      ? [recDir]
      : [recDir, path.join(rootDir, 'recordings'), path.join(os.homedir(), 'flowsnap', 'recordings')]
  );

  const store = new ManifestStore({ primaryRecDir: recDir, searchDirs });
  const annotator = new FrameAnnotator();
  const eventBus = new EventBus();
  const exporter = new ExporterService({ playwrightLoader: options.playwrightLoader || null });
  const configMgr = new ConfigManager(
    path.join(dataDir, 'flowsnap.config.json'),
    options.globalConfigFile || null
  );
  const aiEnhancerFactory = options.aiEnhancerFactory || ((opts) => new AIEnhancer(opts));

  let activeProcess = null;
  let activeSessionData = null;
  let extensionSession = {
    status: 'idle',
    folder: null,
    title: null,
    url: null,
    autoResult: true,
    autoRedact: true,
    startedAt: null
  };

  const logForwarder = (entry) => {
    eventBus.emit('log.entry', entry);
  };
  logListeners.add(logForwarder);

  logMessage('INFO', `FlowSnap Engine initializing (App: ${rootDir}, Data: ${dataDir})`);

  const ALLOWED_ORIGIN_RE = /^(https?:\/\/(localhost|127\.0\.0\.1|tauri\.localhost)(:\d+)?|tauri:\/\/localhost|chrome-extension:\/\/[a-z0-9]+)$/i;

  const getActiveProcessAlive = () => {
    if (!activeProcess) return false;
    try {
      process.kill(activeProcess.pid, 0);
      return true;
    } catch {
      activeProcess = null;
      activeSessionData = null;
      return false;
    }
  };

  const buildActiveSessionPayload = () => {
    const pwRunning = getActiveProcessAlive();
    const extActive = extensionSession.status === 'recording' || extensionSession.status === 'paused';

    let targetFolder = null;
    let source = 'playwright';
    let sessionStatus = 'idle';

    if (pwRunning && activeSessionData?.outDir) {
      targetFolder = path.basename(activeSessionData.outDir);
      source = 'playwright';
      sessionStatus = 'recording';
    } else if (extActive && extensionSession.folder) {
      targetFolder = extensionSession.folder;
      source = 'extension';
      sessionStatus = extensionSession.status;
    } else if (activeSessionData?.outDir) {
      targetFolder = path.basename(activeSessionData.outDir);
    } else {
      const latestList = store.listRecordings();
      if (latestList.length > 0) {
        targetFolder = latestList[0].id;
        source = latestList[0].source;
      }
    }

    let steps = [];
    let hasHtml = false;
    let hasMd = false;
    let absolutePath = null;

    if (targetFolder && isSafeFolderName(targetFolder)) {
      try {
        absolutePath = store.resolveExistingDir(targetFolder);
        steps = store.readStepsFromDir(absolutePath);
        hasHtml = fs.existsSync(path.join(absolutePath, 'index.html'));
        hasMd = fs.existsSync(path.join(absolutePath, 'GUIDE.md'));
      } catch {}
    }

    const isRecording = pwRunning || extensionSession.status === 'recording';

    return {
      isRecording,
      sessionStatus,
      source,
      pid: activeProcess?.pid || null,
      folder: targetFolder,
      outDir: targetFolder ? `./recordings/${targetFolder}` : null,
      absolutePath,
      session: pwRunning
        ? activeSessionData
        : (extActive ? extensionSession : (targetFolder ? { outDir: `./recordings/${targetFolder}`, title: targetFolder } : null)),
      extensionSession,
      steps,
      totalSteps: steps.length,
      latestStep: steps.length > 0 ? steps[steps.length - 1] : null,
      hasHtml,
      hasMd,
      viewerUrl: targetFolder ? `/recordings/${targetFolder}/index.html` : null
    };
  };

  const rerenderStepImages = async (dirPath, step) => {
    const actionBoxes = (step.redactions || []).filter((b) => b.target !== 'result');
    const resultBoxes = (step.redactions || []).filter((b) => b.target === 'result');

    if (step.actionFile) {
      const rawName = step.rawActionFile || step.actionFile;
      const rawPath = path.join(dirPath, rawName);
      const outPath = path.join(dirPath, step.actionFile);
      if (fs.existsSync(rawPath)) {
        const rawBuffer = fs.readFileSync(rawPath);
        const shouldHighlight = Boolean(step.coords && step.type !== 'manual_screen');
        await annotator.writeRawAndAnnotated({
          rawBuffer,
          rawPath: rawName === step.actionFile ? null : rawPath,
          outputPath: outPath,
          coords: shouldHighlight ? step.coords : null,
          stepNumber: shouldHighlight ? step.step : null,
          redactions: actionBoxes,
          includeHighlight: shouldHighlight,
          fallbackToRaw: false
        });
      }
    }

    if (step.resultFile) {
      const rawResultName = step.rawResultFile || step.resultFile;
      const rawResultPath = path.join(dirPath, rawResultName);
      const outResultPath = path.join(dirPath, step.resultFile);
      if (fs.existsSync(rawResultPath)) {
        const rawBuffer = fs.readFileSync(rawResultPath);
        await annotator.writeRawAndAnnotated({
          rawBuffer,
          rawPath: rawResultName === step.resultFile ? null : rawResultPath,
          outputPath: outResultPath,
          redactions: resultBoxes,
          includeHighlight: false,
          fallbackToRaw: false
        });
      }
    }
  };

  const rerenderStepBadges = async (dirPath, steps) => {
    for (const s of steps) {
      if (s.rawActionFile && s.actionFile && s.rawActionFile !== s.actionFile) {
        await rerenderStepImages(dirPath, s).catch(() => {});
      }
    }
  };

  const regenerateGuideForDir = (dirPath, folderId, steps, overrideTitle = null) => {
    const meta = store.readMeta(dirPath, folderId);
    const title = overrideTitle || meta.title || folderId;
    const generator = new GuideGenerator(dirPath, { title });
    return generator.generate(steps);
  };

  const server = http.createServer(async (req, res) => {
    const reqOrigin = req.headers.origin;
    if (reqOrigin && ALLOWED_ORIGIN_RE.test(reqOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
    const pathname = decodeURIComponent(parsedUrl.pathname);

    try {
      if (pathname.startsWith('/recordings/')) {
        const relPath = pathname.slice('/recordings/'.length).replace(/^\/+/, '');
        let filePath = null;
        let escaped = false;

        for (const baseRecDir of store.searchDirs) {
          const candidate = path.resolve(baseRecDir, relPath);
          if (!isPathInside(baseRecDir, candidate)) {
            escaped = true;
            break;
          }
          if (fs.existsSync(candidate)) {
            filePath = candidate;
            break;
          }
        }

        if (escaped) {
          sendJson(res, 403, { error: 'Akses path ditolak' });
          return;
        }

        if (filePath && fs.statSync(filePath).isDirectory()) {
          filePath = path.join(filePath, 'index.html');
        }

        if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          const ext = path.extname(filePath).toLowerCase();
          const mimeTypes = {
            '.html': 'text/html; charset=utf-8',
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.webp': 'image/webp',
            '.json': 'application/json',
            '.md': 'text/markdown; charset=utf-8',
            '.css': 'text/css',
            '.js': 'application/javascript'
          };
          res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
          fs.createReadStream(filePath).pipe(res);
          return;
        }
      }

      if (pathname === '/api/events' && req.method === 'GET') {
        eventBus.attachSseResponse(req, res, buildActiveSessionPayload());
        return;
      }

      if (pathname === '/api/status' && req.method === 'GET') {
        const pwRunning = getActiveProcessAlive();
        const extActive = extensionSession.status === 'recording' || extensionSession.status === 'paused';
        sendJson(res, 200, {
          status: 'online',
          isRecording: pwRunning || extensionSession.status === 'recording',
          recordingMode: pwRunning ? 'playwright' : (extActive ? 'extension' : 'idle'),
          extensionStatus: extensionSession.status,
          extensionSession,
          sseClients: eventBus.subscriberCount,
          pid: activeProcess?.pid || null,
          serverTime: new Date().toISOString(),
          dataDir,
          appDir: rootDir
        });
        return;
      }

      if (pathname === '/api/active-session' && req.method === 'GET') {
        sendJson(res, 200, buildActiveSessionPayload());
        return;
      }

      if (pathname === '/api/logs' && req.method === 'GET') {
        const limit = parseInt(parsedUrl.searchParams.get('limit') || '200', 10);
        const since = parsedUrl.searchParams.get('since');
        let logs = logBuffer;
        if (since) {
          logs = logs.filter((l) => l.timestamp > since);
        }
        sendJson(res, 200, {
          logs: logs.slice(-limit),
          total: logBuffer.length,
          engineStatus: 'ONLINE',
          dataDir
        });
        return;
      }

      if (pathname === '/api/logs' && req.method === 'POST') {
        const data = await readJsonBody(req);
        logMessage(data.level || 'INFO', `[CLIENT] ${data.message}`, data.meta);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === '/api/telemetry' && req.method === 'GET') {
        const mem = process.memoryUsage();
        sendJson(res, 200, {
          rssMb: Number((mem.rss / 1024 / 1024).toFixed(1)),
          heapUsedMb: Number((mem.heapUsed / 1024 / 1024).toFixed(1)),
          heapTotalMb: Number((mem.heapTotal / 1024 / 1024).toFixed(1)),
          externalMb: Number((mem.external / 1024 / 1024).toFixed(1)),
          uptimeSec: Math.round(process.uptime()),
          pid: process.pid,
          platform: process.platform,
          nodeVersion: process.version,
          dataDir
        });
        return;
      }

      if (pathname === '/api/profiles' && req.method === 'GET') {
        sendJson(res, 200, { profiles: configMgr.listProfiles() });
        return;
      }

      if (pathname === '/api/profiles' && req.method === 'POST') {
        const data = await readJsonBody(req);
        const name = String(data.name || '').trim().toLowerCase();
        if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(name)) {
          throw new InvalidPayloadError('name', 'nama profil hanya boleh huruf kecil, angka, -, atau _');
        }
        if (!data.url || !/^https?:\/\/.+/i.test(String(data.url).trim())) {
          throw new InvalidPayloadError('url', 'URL profil harus diawali http:// atau https://');
        }
        const saved = configMgr.setProfile(name, {
          url: String(data.url).trim(),
          outDir: data.outDir ? String(data.outDir).trim() : `./recordings/${name}`,
          autoResult: data.autoResult !== false
        });
        if (data.isDefault) {
          configMgr.setDefaultProfile(name);
        }
        sendJson(res, 200, { ok: true, profile: saved, profiles: configMgr.listProfiles() });
        return;
      }

      if (pathname.startsWith('/api/profiles/') && req.method === 'DELETE') {
        const name = pathname.slice('/api/profiles/'.length);
        try {
          const deleted = configMgr.deleteProfile(name);
          if (!deleted) {
            sendJson(res, 404, { error: `Profil "${name}" tidak ditemukan` });
            return;
          }
          sendJson(res, 200, { ok: true, deleted: name, profiles: configMgr.listProfiles() });
        } catch (err) {
          sendJson(res, 400, { error: err.message });
        }
        return;
      }

      if (pathname === '/api/settings/ai' && req.method === 'GET') {
        const profile = parsedUrl.searchParams.get('profile') || null;
        sendJson(res, 200, { ai: configMgr.getAISettings(profile) });
        return;
      }

      if (pathname === '/api/settings/ai' && req.method === 'POST') {
        const data = await readJsonBody(req);
        const allowedProviders = ['gemini', 'openai', 'ollama'];
        if (data.provider && !allowedProviders.includes(data.provider)) {
          throw new InvalidPayloadError('provider', `provider harus salah satu dari ${allowedProviders.join(', ')}`);
        }
        const ai = configMgr.updateAISettings(data, data.profile || null);
        sendJson(res, 200, { ok: true, ai });
        return;
      }

      if (pathname === '/api/extension/session/start' && req.method === 'POST') {
        const data = await readJsonBody(req);
        const rawFolder = data.folder ? String(data.folder).trim() : `ext-${Date.now()}`;
        const folder = path.basename(rawFolder);
        store.assertValidId(folder);
        const dirPath = store.ensureRecordingDir(folder, {
          title: data.title ? String(data.title).trim() : folder,
          source: 'extension'
        });

        extensionSession = {
          status: 'recording',
          folder,
          title: data.title ? String(data.title).trim() : folder,
          url: data.url ? String(data.url) : '',
          autoResult: data.autoResult !== false,
          autoRedact: data.autoRedact !== false,
          startedAt: new Date().toISOString()
        };

        const steps = store.readStepsFromDir(dirPath);
        logMessage('ACTION', `Extension recording started: ${folder} (${steps.length} existing steps)`);
        eventBus.emit('session.state', buildActiveSessionPayload());
        sendJson(res, 200, {
          ok: true,
          status: 'recording',
          session: extensionSession,
          stepsCount: steps.length
        });
        return;
      }

      if (pathname === '/api/extension/session/state' && req.method === 'POST') {
        const data = await readJsonBody(req);
        if (data.status !== undefined) {
          if (!['recording', 'paused', 'idle'].includes(data.status)) {
            throw new InvalidPayloadError('status', 'status harus recording, paused, atau idle');
          }
          extensionSession.status = data.status;
        }
        if (data.autoResult !== undefined) extensionSession.autoResult = Boolean(data.autoResult);
        if (data.autoRedact !== undefined) extensionSession.autoRedact = Boolean(data.autoRedact);

        logMessage('INFO', `Extension session state updated: ${extensionSession.status}`);
        eventBus.emit('session.state', buildActiveSessionPayload());
        sendJson(res, 200, { ok: true, session: extensionSession });
        return;
      }

      if (pathname === '/api/extension/session/stop' && req.method === 'POST') {
        const targetFolder = extensionSession.folder;
        extensionSession = {
          ...extensionSession,
          status: 'idle'
        };
        if (targetFolder && isSafeFolderName(targetFolder)) {
          try {
            const dirPath = store.resolveExistingDir(targetFolder);
            const steps = store.readStepsFromDir(dirPath);
            regenerateGuideForDir(dirPath, targetFolder, steps);
          } catch {}
        }
        logMessage('ACTION', `Extension recording stopped: ${targetFolder || 'none'}`);
        eventBus.emit('session.state', buildActiveSessionPayload());
        sendJson(res, 200, { ok: true, status: 'idle', folder: targetFolder });
        return;
      }

      if (pathname === '/api/extension/step' && req.method === 'POST') {
        const data = await readJsonBody(req);
        const rawFolder = data.folder || extensionSession.folder;
        if (!rawFolder) {
          throw new InvalidPayloadError('folder', 'folder sesi wajib diisi');
        }
        const folder = path.basename(String(rawFolder).trim());
        store.assertValidId(folder);

        const actionBuf = decodeBase64Image(data.actionImageBase64);
        const resultBuf = data.resultImageBase64 ? decodeBase64Image(data.resultImageBase64) : null;

        const dirPath = store.ensureRecordingDir(folder, {
          title: data.title ? String(data.title).trim() : (extensionSession.title || folder),
          source: 'extension'
        });

        const existingSteps = store.readStepsFromDir(dirPath);
        const nextStepNo = existingSteps.length + 1;
        const stepPad = String(nextStepNo).padStart(3, '0');
        const label = String(data.label || 'action');
        const safeLabel = label
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 32) || 'action';

        const actionFilename = `step_${stepPad}_01_action_${safeLabel}.png`;
        const rawActionFilename = `raw_${actionFilename}`;
        const shouldHighlight = Boolean(data.coords && data.type !== 'manual_screen');

        await annotator.writeRawAndAnnotated({
          rawBuffer: actionBuf,
          rawPath: path.join(dirPath, rawActionFilename),
          outputPath: path.join(dirPath, actionFilename),
          coords: shouldHighlight ? data.coords : null,
          stepNumber: shouldHighlight ? nextStepNo : null,
          includeHighlight: shouldHighlight,
          fallbackToRaw: true
        });

        let resultFilename = null;
        let rawResultFilename = null;
        if (resultBuf && data.type !== 'manual_screen') {
          resultFilename = `step_${stepPad}_02_result_${safeLabel}.png`;
          rawResultFilename = `raw_${resultFilename}`;
          fs.writeFileSync(path.join(dirPath, rawResultFilename), resultBuf);
          fs.writeFileSync(path.join(dirPath, resultFilename), resultBuf);
        }

        const { step, steps } = store.appendStep(folder, {
          source: 'extension',
          type: data.type || 'click',
          label,
          tag: data.tag || 'element',
          url: data.url || '',
          coords: data.coords || null,
          rawActionFile: rawActionFilename,
          actionFile: actionFilename,
          rawResultFile: rawResultFilename,
          resultFile: resultFilename,
          isRedacted: Boolean(data.isRedacted),
          redactions: []
        });

        regenerateGuideForDir(dirPath, folder, steps);
        logMessage('ACTION', `[Extension Step #${step.step}] ${step.type}: "${step.label}" (${folder})`);
        eventBus.emit('step.captured', { folder, step, totalSteps: steps.length });
        sendJson(res, 201, { ok: true, folder, step, totalSteps: steps.length });
        return;
      }

      if (pathname === '/api/start-recording' && req.method === 'POST') {
        if (getActiveProcessAlive()) {
          sendJson(res, 400, { error: 'Sesi perekaman sedang aktif berjalan!' });
          return;
        }

        const data = await readJsonBody(req);
        const binPath = path.join(rootDir, 'bin', 'flowsnap.mjs');
        const rawFolder = data.folder ? String(data.folder) : (data.outDir ? path.basename(String(data.outDir)) : 'default');
        const targetFolder = path.basename(rawFolder.trim());
        if (!isSafeFolderName(targetFolder)) {
          sendJson(res, 400, { error: 'Nama folder tidak valid' });
          return;
        }

        let resolvedOutDir = path.resolve(recDir, targetFolder);
        if (data.resume) {
          const allowedRoots = [path.resolve(dataDir), path.resolve(rootDir), path.resolve(os.homedir(), 'flowsnap')];
          const absCandidate = data.absolutePath && allowedRoots.some((r) => isPathInside(r, data.absolutePath))
            ? path.resolve(data.absolutePath)
            : null;
          const candidates = [
            absCandidate,
            path.join(recDir, targetFolder),
            path.join(rootDir, 'recordings', targetFolder),
            path.join(os.homedir(), 'flowsnap', 'recordings', targetFolder)
          ].filter(Boolean);
          const found = candidates.find((c) => fs.existsSync(c));
          if (found) resolvedOutDir = found;
        }

        activeSessionData = {
          url: data.url,
          title: data.title,
          outDir: resolvedOutDir,
          isResume: !!data.resume,
          startTime: new Date().toISOString()
        };

        const args = [binPath, 'start'];
        if (data.url) args.push('--url', data.url);
        if (data.title) args.push('--title', data.title);
        args.push('--out', resolvedOutDir);
        if (data.profile) args.push('--profile', data.profile);
        if (!data.autoResult) args.push('--no-result');
        if (data.autoRedact === false) args.push('--no-redact');
        if (data.aiEnhance) args.push('--ai');
        if (data.resume) args.push('--resume');

        logMessage('ACTION', `Starting recording session for: ${data.url || 'default'} (Target: ${resolvedOutDir})`);

        activeProcess = spawn(process.execPath, args, {
          cwd: rootDir,
          stdio: ['pipe', 'pipe', 'pipe'],
          env: {
            ...process.env,
            FLOWSNAP_DATA_DIR: dataDir,
            DISPLAY: process.env.DISPLAY || ':0'
          }
        });

        activeProcess.stdout.on('data', (d) => {
          const str = d.toString().trim();
          if (str) logMessage('DEBUG', `[Recorder] ${str}`);
        });

        activeProcess.stderr.on('data', (d) => {
          const str = d.toString().trim();
          if (str) logMessage('WARN', `[Recorder STDERR] ${str}`);
        });

        activeProcess.on('exit', (code) => {
          logMessage('INFO', `Recording process exited with code ${code}`);
          activeProcess = null;
          eventBus.emit('session.state', buildActiveSessionPayload());
        });

        activeProcess.on('error', (err) => {
          logMessage('ERROR', `Process spawn error: ${err.message}`);
          activeProcess = null;
          activeSessionData = null;
          eventBus.emit('session.state', buildActiveSessionPayload());
        });

        eventBus.emit('session.state', buildActiveSessionPayload());
        sendJson(res, 200, {
          status: 'started',
          pid: activeProcess.pid,
          session: activeSessionData
        });
        return;
      }

      if (pathname === '/api/stop-recording' && req.method === 'POST') {
        const proc = activeProcess;
        if (proc) {
          logMessage('ACTION', `Stopping active recording process (PID: ${proc.pid})`);
          try {
            if (proc.stdin && proc.stdin.writable) {
              proc.stdin.write('\n');
            }
          } catch {}
          try {
            proc.kill('SIGINT');
          } catch {}
          activeProcess = null;
        }
        eventBus.emit('session.state', buildActiveSessionPayload());
        sendJson(res, 200, { status: 'stopped', lastSession: activeSessionData });
        return;
      }

      if (pathname === '/api/recordings' && req.method === 'GET') {
        sendJson(res, 200, { recordings: store.listRecordings() });
        return;
      }

      if (pathname.startsWith('/api/recording/')) {
        const subPath = pathname.slice('/api/recording/'.length);

        const stepMatch = subPath.match(/^([^/]+)\/steps\/([^/]+)$/);
        if (stepMatch) {
          const folderName = stepMatch[1];
          const stepId = stepMatch[2];

          if (req.method === 'PATCH') {
            const patch = await readJsonBody(req);
            const result = store.updateStep(folderName, stepId, patch);
            if (patch.redactions !== undefined) {
              await rerenderStepImages(result.dirPath, result.step);
            }
            regenerateGuideForDir(result.dirPath, folderName, result.steps);
            eventBus.emit('step.updated', { folder: folderName, step: result.step, steps: result.steps });
            sendJson(res, 200, { ok: true, step: result.step, steps: result.steps });
            return;
          }

          if (req.method === 'DELETE') {
            const result = store.deleteStep(folderName, stepId);
            await rerenderStepBadges(result.dirPath, result.steps);
            regenerateGuideForDir(result.dirPath, folderName, result.steps);
            eventBus.emit('step.updated', { folder: folderName, steps: result.steps, removedId: stepId });
            sendJson(res, 200, { ok: true, removed: result.removed, steps: result.steps });
            return;
          }
        }

        const actionMatch = subPath.match(/^([^/]+)\/(reorder|ai-enhance|export)$/);
        if (actionMatch) {
          const folderName = actionMatch[1];
          const action = actionMatch[2];

          if (action === 'reorder' && req.method === 'POST') {
            const data = await readJsonBody(req);
            const result = store.reorderSteps(folderName, data.orderedStepIds);
            await rerenderStepBadges(result.dirPath, result.steps);
            regenerateGuideForDir(result.dirPath, folderName, result.steps);
            eventBus.emit('steps.reordered', { folder: folderName, steps: result.steps });
            sendJson(res, 200, { ok: true, steps: result.steps });
            return;
          }

          if (action === 'ai-enhance' && req.method === 'POST') {
            const data = await readJsonBody(req);
            const dirPath = store.resolveExistingDir(folderName);
            const steps = store.readStepsFromDir(dirPath);
            const meta = store.readMeta(dirPath, folderName);
            const savedAi = configMgr.getProfile(data.profile || null).ai || {};
            const enhancer = aiEnhancerFactory({
              provider: data.provider || savedAi.provider || 'gemini',
              apiKey: data.apiKey || savedAi.apiKey || '',
              model: data.model || savedAi.model || undefined,
              endpoint: data.endpoint || savedAi.endpoint || 'http://localhost:11434'
            });
            const enhanced = await enhancer.enhanceSteps(steps, data.title || meta.title || folderName, {
              recordingDir: dirPath,
              includeScreenshots: data.includeScreenshots !== false
            });
            const saved = store.writeStepsAtomic(dirPath, enhanced);
            regenerateGuideForDir(dirPath, folderName, saved, data.title || meta.title);
            eventBus.emit('step.updated', { folder: folderName, steps: saved });
            sendJson(res, 200, { ok: true, steps: saved, provider: enhancer.provider });
            return;
          }

          if (action === 'export' && req.method === 'GET') {
            const dirPath = store.resolveExistingDir(folderName);
            const meta = store.readMeta(dirPath, folderName);
            const format = parsedUrl.searchParams.get('format') || 'html-single';
            const title = parsedUrl.searchParams.get('title') || meta.title || folderName;
            const steps = store.readStepsFromDir(dirPath);

            if (format === 'html-single') {
              const buf = await exporter.exportSingleHtml(dirPath, { title, steps });
              res.statusCode = 200;
              res.setHeader('Content-Type', 'text/html; charset=utf-8');
              res.setHeader('Content-Disposition', `attachment; filename="${folderName}.html"`);
              res.end(buf);
              return;
            }
            if (format === 'pdf') {
              const buf = await exporter.exportPdf(dirPath, { title, steps });
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/pdf');
              res.setHeader('Content-Disposition', `attachment; filename="${folderName}.pdf"`);
              res.end(buf);
              return;
            }
            if (format === 'zip') {
              const buf = await exporter.exportZip(dirPath, { title, steps });
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/zip');
              res.setHeader('Content-Disposition', `attachment; filename="${folderName}.zip"`);
              res.end(buf);
              return;
            }
            if (format === 'markdown') {
              const buf = exporter.exportMarkdown(dirPath, { title, steps });
              res.statusCode = 200;
              res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
              res.setHeader('Content-Disposition', `attachment; filename="${folderName}.md"`);
              res.end(buf);
              return;
            }
            throw new InvalidPayloadError('format', 'format harus html-single, pdf, zip, atau markdown');
          }
        }

        if (req.method === 'GET') {
          const folderName = subPath;
          const dirPath = store.resolveExistingDir(folderName);
          const steps = store.readStepsFromDir(dirPath);
          const meta = store.readMeta(dirPath, folderName);
          const guideMd = path.join(dirPath, 'GUIDE.md');
          const guideHtml = path.join(dirPath, 'index.html');
          const markdownContent = fs.existsSync(guideMd) ? fs.readFileSync(guideMd, 'utf-8') : '';

          const files = fs.readdirSync(dirPath)
            .filter((f) => /\.(png|jpg|jpeg|webp|md|html|json)$/i.test(f))
            .map((f) => {
              const fPath = path.join(dirPath, f);
              const stat = fs.statSync(fPath);
              const ext = path.extname(f).toLowerCase();
              return {
                name: f,
                ext,
                size: stat.size,
                sizeKb: Math.round(stat.size / 1024),
                url: `/recordings/${folderName}/${f}`,
                mtime: stat.mtime.toISOString(),
                isImage: /\.(png|jpg|jpeg|webp)$/i.test(f),
                isMarkdown: /\.md$/i.test(f),
                isHtml: /\.html$/i.test(f)
              };
            });

          sendJson(res, 200, {
            id: folderName,
            title: meta.title || folderName,
            source: meta.source || (steps[0]?.source || 'playwright'),
            outDir: `./recordings/${folderName}`,
            absolutePath: dirPath,
            stepsCount: steps.length,
            hasGuide: fs.existsSync(guideMd),
            hasHtml: fs.existsSync(guideHtml),
            markdown: markdownContent,
            markdownContent,
            viewerUrl: `/recordings/${folderName}/index.html`,
            steps,
            files
          });
          return;
        }

        if (req.method === 'DELETE') {
          const folderName = subPath;
          const deleted = store.deleteRecording(folderName);
          if (extensionSession.folder === folderName) {
            extensionSession = { ...extensionSession, status: 'idle', folder: null };
          }
          logMessage('ACTION', `Deleted recording: ${folderName}`);
          eventBus.emit('recording.deleted', { deletedId: folderName });
          sendJson(res, 200, { ok: true, ...deleted });
          return;
        }
      }

      if (pathname === '/api/open-folder' && req.method === 'GET') {
        const folder = (parsedUrl.searchParams.get('folder') || '').trim();
        const allowedRoots = [
          path.resolve(dataDir),
          path.resolve(rootDir),
          path.resolve(os.homedir(), 'flowsnap')
        ];
        let targetPath = recDir;

        if (folder) {
          if (path.isAbsolute(folder)) {
            targetPath = path.resolve(folder);
          } else {
            const candidates = [
              path.join(dataDir, 'recordings', folder),
              path.join(rootDir, 'recordings', folder),
              path.join(os.homedir(), 'flowsnap', 'recordings', folder),
              path.join(dataDir, folder),
              path.join(rootDir, folder)
            ];
            const found = candidates.find((c) => fs.existsSync(c));
            targetPath = path.resolve(found || path.join(recDir, folder));
          }
        }

        if (!allowedRoots.some((r) => isPathInside(r, targetPath))) {
          sendJson(res, 403, { error: 'Path di luar direktori yang diizinkan' });
          return;
        }

        if (!fs.existsSync(targetPath)) fs.mkdirSync(targetPath, { recursive: true });
        openFolderInExplorer(targetPath);
        logMessage('ACTION', `Opened folder in file explorer: ${targetPath}`);
        sendJson(res, 200, { success: true, openedPath: targetPath, path: targetPath });
        return;
      }

      if (pathname === '/api/save-markdown' && req.method === 'POST') {
        const { folder, content } = await readJsonBody(req);
        if (!folder || typeof content !== 'string') {
          sendJson(res, 400, { error: 'Folder dan content wajib disertakan' });
          return;
        }
        store.assertValidId(folder);
        const dirPath = store.ensureRecordingDir(folder);
        const mdPath = path.join(dirPath, 'GUIDE.md');
        fs.writeFileSync(mdPath, content, 'utf-8');
        logMessage('ACTION', `Updated GUIDE.md for session: ${folder}`);
        eventBus.emit('step.updated', { folder });
        sendJson(res, 200, { success: true, path: mdPath });
        return;
      }

      if (pathname === '/api/setup-agent' && req.method === 'POST') {
        logMessage('ACTION', 'Running AI Agent Setup (MCP Server & Skill registration)...');
        const installer = new AgentInstaller({ rootDir });
        const results = installer.installAll();
        logMessage('INFO', 'AI Agent Setup completed', results);
        sendJson(res, 200, { success: true, results });
        return;
      }

      const uiDistDir = path.join(rootDir, 'ui', 'dist');
      if (fs.existsSync(uiDistDir)) {
        const localPath = path.join(uiDistDir, pathname);
        if (isPathInside(uiDistDir, localPath) && fs.existsSync(localPath) && fs.statSync(localPath).isFile()) {
          const ext = path.extname(localPath).toLowerCase();
          const mimeTypes = {
            '.html': 'text/html; charset=utf-8',
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.svg': 'image/svg+xml',
            '.json': 'application/json',
            '.css': 'text/css',
            '.js': 'application/javascript',
            '.ico': 'image/x-icon'
          };
          res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
          fs.createReadStream(localPath).pipe(res);
          return;
        }

        const indexPath = path.join(uiDistDir, 'index.html');
        if (fs.existsSync(indexPath)) {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          fs.createReadStream(indexPath).pipe(res);
          return;
        }
      }

      sendJson(res, 404, { error: 'Endpoint tidak ditemukan', path: pathname });
    } catch (err) {
      if (sendDomainError(res, err)) {
        return;
      }
      const status = err.statusCode || 500;
      logMessage('ERROR', `API error on ${pathname}: ${err.message}`);
      sendJson(res, status, { error: err.message });
    }
  });

  server.on('close', () => {
    logListeners.delete(logForwarder);
    eventBus.closeAll();
  });

  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  let port = 3456;
  const portArg = process.argv.indexOf('--port');
  if (portArg !== -1 && process.argv[portArg + 1]) {
    port = parseInt(process.argv[portArg + 1], 10);
  } else if (process.env.FLOWSNAP_PORT) {
    port = parseInt(process.env.FLOWSNAP_PORT, 10);
  }

  const host = process.env.FLOWSNAP_HOST || '127.0.0.1';
  const server = createFlowSnapServer();
  server.listen(port, host, () => {
    console.log(`\n\x1b[35m===============================================================\x1b[0m`);
    console.log(`\x1b[1m\x1b[32m  📸 FLOWSNAP ENGINE SERVER RUNNING ON: http://${host}:${port}\x1b[0m`);
    console.log(`\x1b[35m===============================================================\x1b[0m\n`);
  });
}
