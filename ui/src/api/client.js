export const isDesktopApp = typeof window !== 'undefined' && (
  window.location.protocol === 'tauri:' ||
  window.location.hostname === 'tauri.localhost' ||
  window.location.port === '' ||
  Boolean(window.__TAURI_INTERNALS__)
);

export function getApiBase() {
  if (typeof window === 'undefined') return '';
  const stored = localStorage.getItem('flowsnap_engine_url');
  if (stored) return stored.replace(/\/$/, '');
  return isDesktopApp ? 'http://127.0.0.1:3456' : '';
}

export function resolveAssetUrl(pathStr, cacheBust = null) {
  if (!pathStr) return '';
  if (pathStr.startsWith('http://') || pathStr.startsWith('https://')) return pathStr;
  const base = getApiBase();
  const cleanPath = pathStr.startsWith('/') ? pathStr : '/' + pathStr;
  const full = base ? `${base}${cleanPath}` : cleanPath;
  if (!cacheBust) return full;
  const sep = full.includes('?') ? '&' : '?';
  return `${full}${sep}v=${cacheBust}`;
}

export function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}

export function getExportUrl(recordingId, format) {
  return resolveAssetUrl(`/api/recording/${encodeURIComponent(recordingId)}/export?format=${encodeURIComponent(format)}`);
}

export async function apiRequest(endpoint, options = {}) {
  const base = getApiBase();
  const fullUrl = endpoint.startsWith('http') ? endpoint : `${base}${endpoint}`;
  try {
    const res = await fetch(fullUrl, options);
    const contentType = res.headers.get('content-type') || '';

    if (contentType.includes('text/html')) {
      return {
        ok: false,
        status: res.status,
        isHtml: true,
        error: `Endpoint '${endpoint}' mengembalikan HTML. Pastikan FlowSnap Engine aktif di ${base || '127.0.0.1:3456'}.`,
        data: null
      };
    }

    const data = await res.json().catch(() => null);
    return {
      ok: res.ok,
      status: res.status,
      data,
      error: res.ok ? null : (data?.error || res.statusText)
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      isNetworkError: true,
      error: err.message,
      data: null
    };
  }
}

export async function downloadExport(recordingId, format) {
  const url = getExportUrl(recordingId, format);
  const res = await fetch(url);
  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    throw new Error(errJson?.error || `Gagal export ${format} (HTTP ${res.status})`);
  }
  const blob = await res.blob();
  const extMap = {
    'html-single': 'html',
    pdf: 'pdf',
    zip: 'zip',
    markdown: 'md'
  };
  const ext = extMap[format] || 'bin';
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `${recordingId}.${ext}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export const engineApi = {
  fetchStatus: () => apiRequest('/api/status'),
  fetchActiveSession: () => apiRequest('/api/active-session'),
  fetchTelemetry: () => apiRequest('/api/telemetry'),
  fetchLogs: (limit = 60) => apiRequest(`/api/logs?limit=${limit}`),
  fetchRecordings: () => apiRequest('/api/recordings'),
  fetchRecordingDetail: (id) => apiRequest(`/api/recording/${encodeURIComponent(id)}`),
  startRecording: (payload) => apiRequest('/api/start-recording', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }),
  stopRecording: () => apiRequest('/api/stop-recording', { method: 'POST' }),
  stopExtensionSession: () => apiRequest('/api/extension/session/stop', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({})
  }),
  updateStep: (recordingId, stepId, patch) => apiRequest(
    `/api/recording/${encodeURIComponent(recordingId)}/steps/${encodeURIComponent(stepId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    }
  ),
  reorderSteps: (recordingId, orderedStepIds) => apiRequest(
    `/api/recording/${encodeURIComponent(recordingId)}/reorder`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedStepIds })
    }
  ),
  deleteStep: (recordingId, stepId) => apiRequest(
    `/api/recording/${encodeURIComponent(recordingId)}/steps/${encodeURIComponent(stepId)}`,
    { method: 'DELETE' }
  ),
  deleteRecording: (recordingId) => apiRequest(
    `/api/recording/${encodeURIComponent(recordingId)}`,
    { method: 'DELETE' }
  ),
  enhanceRecordingWithAi: (recordingId, payload = {}) => apiRequest(
    `/api/recording/${encodeURIComponent(recordingId)}/ai-enhance`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }
  ),
  saveMarkdown: (folder, content) => apiRequest('/api/save-markdown', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folder, content })
  }),
  openFolder: (folder) => apiRequest(`/api/open-folder?folder=${encodeURIComponent(folder || '')}`),
  fetchProfiles: () => apiRequest('/api/profiles'),
  saveProfile: (profile) => apiRequest('/api/profiles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile)
  }),
  deleteProfile: (name) => apiRequest(`/api/profiles/${encodeURIComponent(name)}`, {
    method: 'DELETE'
  }),
  fetchAiSettings: (profile = null) => apiRequest(
    profile ? `/api/settings/ai?profile=${encodeURIComponent(profile)}` : '/api/settings/ai'
  ),
  saveAiSettings: (settings) => apiRequest('/api/settings/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings)
  }),
  setupAgentMcp: () => apiRequest('/api/setup-agent', { method: 'POST' })
};
