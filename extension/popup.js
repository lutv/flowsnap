const enginePill = document.getElementById('engine-pill');
const restrictedBanner = document.getElementById('restricted-banner');
const errorBanner = document.getElementById('error-banner');
const titleInput = document.getElementById('input-title');
const folderInput = document.getElementById('input-folder');
const chkResult = document.getElementById('chk-result');
const chkRedact = document.getElementById('chk-redact');
const sessionMeta = document.getElementById('session-meta');
const metaStatus = document.getElementById('meta-status');
const metaSteps = document.getElementById('meta-steps');
const btnStart = document.getElementById('btn-start');
const activeControls = document.getElementById('active-controls');
const btnPause = document.getElementById('btn-pause');
const btnSnap = document.getElementById('btn-snap');
const btnStop = document.getElementById('btn-stop');
const btnOpenStudio = document.getElementById('btn-open-studio');

let currentEngineUrl = 'http://127.0.0.1:3456';
let engineOnline = false;
let isRestricted = false;

function showError(msg) {
  if (!msg) {
    errorBanner.classList.add('hidden');
    errorBanner.textContent = '';
    return;
  }
  errorBanner.textContent = msg;
  errorBanner.classList.remove('hidden');
}

function renderState(state) {
  currentEngineUrl = state.engineUrl || currentEngineUrl;
  titleInput.value = state.title || '';
  folderInput.value = state.folder || '';
  chkResult.checked = state.autoResult !== false;
  chkRedact.checked = state.autoRedact !== false;

  const isActive = state.status === 'recording' || state.status === 'paused';
  titleInput.disabled = isActive;
  folderInput.disabled = isActive;
  chkResult.disabled = isActive;
  chkRedact.disabled = isActive;

  btnStart.classList.toggle('hidden', isActive);
  activeControls.classList.toggle('hidden', !isActive);
  sessionMeta.classList.toggle('hidden', !isActive);

  metaStatus.textContent = state.status.toUpperCase();
  metaSteps.textContent = String(state.stepCount || 0);
  btnPause.textContent = state.status === 'paused' ? 'RESUME' : 'PAUSE';
  btnStart.disabled = !engineOnline || isRestricted;

  if (state.lastError) {
    showError(state.lastError);
  }
}

async function refresh() {
  const res = await chrome.runtime.sendMessage({ type: 'FLOWSNAP_GET_STATE' });
  isRestricted = Boolean(res?.restrictedPage);
  restrictedBanner.classList.toggle('hidden', !isRestricted);

  const engineRes = await chrome.runtime.sendMessage({
    type: 'FLOWSNAP_CHECK_ENGINE',
    engineUrl: res?.state?.engineUrl
  });
  engineOnline = Boolean(engineRes?.ok);
  enginePill.textContent = engineOnline ? 'ENGINE: ONLINE' : 'ENGINE: OFFLINE';
  enginePill.className = engineOnline ? 'pill online' : 'pill offline';

  if (!engineOnline) {
    showError('Engine belum aktif. Jalankan "flowsnap server" atau buka FlowSnap Studio.');
  } else {
    showError(null);
  }

  if (res?.state) {
    renderState(res.state);
  }
}

btnStart.addEventListener('click', async () => {
  showError(null);
  const res = await chrome.runtime.sendMessage({
    type: 'FLOWSNAP_START_SESSION',
    title: titleInput.value,
    folder: folderInput.value,
    autoResult: chkResult.checked,
    autoRedact: chkRedact.checked
  });
  if (!res?.ok) {
    showError(res?.error || 'Gagal memulai perekaman');
    return;
  }
  renderState(res.state);
});

btnPause.addEventListener('click', async () => {
  const res = await chrome.runtime.sendMessage({ type: 'FLOWSNAP_TOGGLE_PAUSE' });
  if (res?.state) renderState(res.state);
});

btnSnap.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'FLOWSNAP_MANUAL_SNAP' });
  setTimeout(refresh, 400);
});

btnStop.addEventListener('click', async () => {
  const res = await chrome.runtime.sendMessage({ type: 'FLOWSNAP_STOP_SESSION' });
  if (res?.state) renderState(res.state);
});

btnOpenStudio.addEventListener('click', () => {
  chrome.tabs.create({ url: currentEngineUrl });
});

refresh();
