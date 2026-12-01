import { isRestrictedUrl, sanitizeFolderSlug } from './shared.js';

const DEFAULT_ENGINE_URL = 'http://127.0.0.1:3456';
const DEFAULT_STATE = {
  status: 'idle',
  folder: 'extension-sop',
  title: 'SOP Browser Workflow',
  engineUrl: DEFAULT_ENGINE_URL,
  autoResult: true,
  autoRedact: true,
  stepCount: 0,
  lastError: null
};

let captureQueue = Promise.resolve();

async function loadState() {
  const stored = await chrome.storage.local.get(['flowsnapState']);
  return { ...DEFAULT_STATE, ...(stored.flowsnapState || {}) };
}

async function saveState(patch) {
  const current = await loadState();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ flowsnapState: next });
  await updateActionBadge(next);
  await broadcastStateToTabs(next);
  return next;
}

async function updateActionBadge(state) {
  try {
    if (state.status === 'recording') {
      await chrome.action.setBadgeText({ text: String(state.stepCount || 'REC') });
      await chrome.action.setBadgeBackgroundColor({ color: '#dc2626' });
    } else if (state.status === 'paused') {
      await chrome.action.setBadgeText({ text: 'II' });
      await chrome.action.setBadgeBackgroundColor({ color: '#d97706' });
    } else {
      await chrome.action.setBadgeText({ text: '' });
    }
  } catch {}
}

async function broadcastStateToTabs(state) {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (!tab.id || isRestrictedUrl(tab.url)) continue;
      chrome.tabs.sendMessage(tab.id, { type: 'FLOWSNAP_SYNC_STATE', state }).catch(() => {});
    }
  } catch {}
}

async function ensureContentScriptOnTab(tabId, tabUrl) {
  if (!tabId || isRestrictedUrl(tabUrl)) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ['content.js']
    });
  } catch {}
}

async function engineRequest(engineUrl, endpoint, method = 'GET', body = null) {
  const base = (engineUrl || DEFAULT_ENGINE_URL).replace(/\/$/, '');
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' }
  };
  if (body !== null) {
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(`${base}${endpoint}`, opts);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data;
}

async function captureCleanTabPng(tabId, windowId, autoRedact) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'FLOWSNAP_PREPARE_CAPTURE', autoRedact });
  } catch {}

  try {
    return await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
  } finally {
    chrome.tabs.sendMessage(tabId, { type: 'FLOWSNAP_RESTORE_CAPTURE' }).catch(() => {});
  }
}

function enqueueCapture(tab, eventData) {
  captureQueue = captureQueue.then(async () => {
    const state = await loadState();
    if (state.status !== 'recording') return;
    if (!tab?.id || isRestrictedUrl(tab.url)) return;

    try {
      const actionImageBase64 = await captureCleanTabPng(tab.id, tab.windowId, state.autoRedact);
      let resultImageBase64 = null;

      if (state.autoResult && eventData.type !== 'manual_screen') {
        await new Promise((r) => setTimeout(r, 800));
        const activeTabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        const resultTab = activeTabs[0] || tab;
        if (resultTab?.id && !isRestrictedUrl(resultTab.url)) {
          resultImageBase64 = await captureCleanTabPng(resultTab.id, resultTab.windowId, state.autoRedact);
        }
      }

      const res = await engineRequest(state.engineUrl, '/api/extension/step', 'POST', {
        folder: state.folder,
        title: state.title,
        type: eventData.type,
        label: eventData.label,
        tag: eventData.tag,
        url: eventData.url || tab.url,
        coords: eventData.coords || null,
        isRedacted: Boolean(eventData.isRedacted),
        actionImageBase64,
        resultImageBase64
      });

      await saveState({ stepCount: res.totalSteps || (state.stepCount + 1), lastError: null });
    } catch (err) {
      await saveState({ lastError: err.message });
    }
  });
}

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const state = await loadState();
  if (state.status === 'idle') return;
  try {
    const tab = await chrome.tabs.get(tabId);
    await ensureContentScriptOnTab(tabId, tab.url);
    chrome.tabs.sendMessage(tabId, { type: 'FLOWSNAP_SYNC_STATE', state }).catch(() => {});
  } catch {}
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete') return;
  const state = await loadState();
  if (state.status === 'idle') return;
  if (!isRestrictedUrl(tab?.url)) {
    chrome.tabs.sendMessage(tabId, { type: 'FLOWSNAP_SYNC_STATE', state }).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string') return;

  (async () => {
    const state = await loadState();

    if (msg.type === 'FLOWSNAP_GET_STATE') {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      sendResponse({
        ok: true,
        state,
        restrictedPage: activeTab ? isRestrictedUrl(activeTab.url) : true,
        activeUrl: activeTab?.url || ''
      });
      return;
    }

    if (msg.type === 'FLOWSNAP_CHECK_ENGINE') {
      try {
        const status = await engineRequest(msg.engineUrl || state.engineUrl, '/api/status');
        sendResponse({ ok: true, status });
      } catch (err) {
        sendResponse({ ok: false, error: err.message });
      }
      return;
    }

    if (msg.type === 'FLOWSNAP_START_SESSION') {
      const folder = sanitizeFolderSlug(msg.folder || state.folder);
      const title = String(msg.title || state.title || folder).trim();
      const engineUrl = (msg.engineUrl || state.engineUrl || DEFAULT_ENGINE_URL).replace(/\/$/, '');
      const autoResult = msg.autoResult !== undefined ? Boolean(msg.autoResult) : state.autoResult;
      const autoRedact = msg.autoRedact !== undefined ? Boolean(msg.autoRedact) : state.autoRedact;

      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const res = await engineRequest(engineUrl, '/api/extension/session/start', 'POST', {
        folder,
        title,
        url: activeTab?.url || '',
        autoResult,
        autoRedact
      });

      const next = await saveState({
        status: 'recording',
        folder,
        title,
        engineUrl,
        autoResult,
        autoRedact,
        stepCount: res.stepsCount || 0,
        lastError: null
      });

      if (activeTab?.id) {
        await ensureContentScriptOnTab(activeTab.id, activeTab.url);
        chrome.tabs.sendMessage(activeTab.id, { type: 'FLOWSNAP_SYNC_STATE', state: next }).catch(() => {});
      }

      sendResponse({ ok: true, state: next });
      return;
    }

    if (msg.type === 'FLOWSNAP_TOGGLE_PAUSE') {
      const nextStatus = state.status === 'paused' ? 'recording' : 'paused';
      await engineRequest(state.engineUrl, '/api/extension/session/state', 'POST', { status: nextStatus }).catch(() => {});
      const next = await saveState({ status: nextStatus });
      sendResponse({ ok: true, state: next });
      return;
    }

    if (msg.type === 'FLOWSNAP_TOGGLE_RESULT') {
      const nextAutoResult = !state.autoResult;
      await engineRequest(state.engineUrl, '/api/extension/session/state', 'POST', { autoResult: nextAutoResult }).catch(() => {});
      const next = await saveState({ autoResult: nextAutoResult });
      sendResponse({ ok: true, state: next });
      return;
    }

    if (msg.type === 'FLOWSNAP_STOP_SESSION') {
      await engineRequest(state.engineUrl, '/api/extension/session/stop', 'POST', {}).catch(() => {});
      const next = await saveState({ status: 'idle', lastError: null });
      sendResponse({ ok: true, state: next });
      return;
    }

    if (msg.type === 'FLOWSNAP_MANUAL_SNAP') {
      const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      if (activeTab && state.status === 'recording') {
        enqueueCapture(activeTab, {
          type: 'manual_screen',
          label: 'current_screen_view',
          tag: 'window',
          url: activeTab.url
        });
      }
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'FLOWSNAP_USER_EVENT') {
      if (state.status === 'recording' && sender?.tab) {
        enqueueCapture(sender.tab, msg.event);
      }
      sendResponse({ ok: true });
    }
  })().catch((err) => {
    sendResponse({ ok: false, error: err.message });
  });

  return true;
});
