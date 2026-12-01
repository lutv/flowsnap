import { useState, useEffect, useCallback } from 'react';
import { engineApi, downloadExport } from '../api/client.js';
import { useEventStream } from './useEventStream.js';

export function useFlowSnapStudio() {
  const [theme, setTheme] = useState(() => localStorage.getItem('flowsnap_theme') || 'dark');
  const [activeTab, setActiveTab] = useState('recorder');
  const [logs, setLogs] = useState([]);
  const [isLogConsoleOpen, setIsLogConsoleOpen] = useState(false);
  const [engineStatus, setEngineStatus] = useState('CHECKING');
  const [logFilter, setLogFilter] = useState('ALL');

  const [targetUrl, setTargetUrl] = useState('https://demo.odoo.com');
  const [sopTitle, setSopTitle] = useState('SOP Pembuatan Invoice & Faktur');
  const [outFolder, setOutFolder] = useState('invoice-guide');
  const [selectedProfile, setSelectedProfile] = useState('default');
  const [autoResult, setAutoResult] = useState(true);
  const [autoRedact, setAutoRedact] = useState(true);
  const [aiEnhance, setAiEnhance] = useState(true);

  const [isRecording, setIsRecording] = useState(false);
  const [sessionStatus, setSessionStatus] = useState('idle');
  const [recordingSource, setRecordingSource] = useState('playwright');
  const [processPid, setProcessPid] = useState(null);
  const [liveSession, setLiveSession] = useState(null);
  const [liveSteps, setLiveSteps] = useState([]);
  const [dismissedSession, setDismissedSession] = useState(false);

  const [recordings, setRecordings] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingLib, setLoadingLib] = useState(false);

  const [inspectDetail, setInspectDetail] = useState(null);
  const [redactorTarget, setRedactorTarget] = useState(null);
  const [activePreviewStep, setActivePreviewStep] = useState(null);
  const [lightboxImg, setLightboxImg] = useState(null);

  const [profiles, setProfiles] = useState([]);
  const [aiSettings, setAiSettings] = useState(null);
  const [telemetry, setTelemetry] = useState(null);
  const [installingAgent, setInstallingAgent] = useState(false);
  const [agentSetupResults, setAgentSetupResults] = useState(null);

  const [savingMarkdown, setSavingMarkdown] = useState(false);
  const [aiEnhancing, setAiEnhancing] = useState(false);
  const [exportBusyKey, setExportBusyKey] = useState(null);
  const [imageVersion, setImageVersion] = useState(1);
  const [toastMsg, setToastMsg] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [copiedPath, setCopiedPath] = useState(null);

  useEffect(() => {
    document.documentElement.className = theme;
    localStorage.setItem('flowsnap_theme', theme);
  }, [theme]);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  }, []);

  const addLog = useCallback((level, message, meta = null) => {
    setLogs((prev) => [
      ...prev.slice(-400),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString(),
        level: level.toUpperCase(),
        message: String(message),
        meta
      }
    ]);
  }, []);

  const applySessionPayload = useCallback((data) => {
    if (!data) return;
    setIsRecording(Boolean(data.isRecording));
    setSessionStatus(data.sessionStatus || (data.isRecording ? 'recording' : 'idle'));
    setRecordingSource(data.source || 'playwright');
    setProcessPid(data.pid || null);
    setLiveSession(data);
    if (Array.isArray(data.steps)) {
      setLiveSteps(data.steps);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    const [sessRes, recRes, profRes, aiRes, telRes, logRes] = await Promise.all([
      engineApi.fetchActiveSession(),
      engineApi.fetchRecordings(),
      engineApi.fetchProfiles(),
      engineApi.fetchAiSettings(),
      engineApi.fetchTelemetry(),
      engineApi.fetchLogs(60)
    ]);

    if (sessRes.ok) {
      setEngineStatus('ONLINE');
      applySessionPayload(sessRes.data);
    } else if (sessRes.isNetworkError || sessRes.isHtml) {
      setEngineStatus('OFFLINE');
    }
    if (recRes.ok) setRecordings(recRes.data?.recordings || []);
    if (profRes.ok) setProfiles(profRes.data?.profiles || []);
    if (aiRes.ok) setAiSettings(aiRes.data?.ai || null);
    if (telRes.ok) setTelemetry(telRes.data);
    if (logRes.ok && Array.isArray(logRes.data?.logs)) {
      setLogs(
        logRes.data.logs.map((l) => ({
          id: l.id,
          timestamp: new Date(l.timestamp).toLocaleTimeString(),
          level: l.level,
          message: l.message,
          meta: l.meta
        }))
      );
    }
  }, [applySessionPayload]);

  const loadRecordings = useCallback(async () => {
    setLoadingLib(true);
    try {
      const res = await engineApi.fetchRecordings();
      if (res.ok) setRecordings(res.data?.recordings || []);
    } finally {
      setLoadingLib(false);
    }
  }, []);

  const openEditor = useCallback(async (recId) => {
    if (!recId) return;
    const res = await engineApi.fetchRecordingDetail(recId);
    if (res.ok) setInspectDetail(res.data);
    else setErrorMsg(res.error || 'Gagal membuka detail SOP');
  }, []);

  useEffect(() => {
    refreshAll();
    const telTimer = setInterval(async () => {
      const res = await engineApi.fetchTelemetry();
      if (res.ok) setTelemetry(res.data);
    }, 8000);
    return () => clearInterval(telTimer);
  }, [refreshAll]);

  useEventStream({
    onStatusChange: (status) => setEngineStatus(status),
    onEvent: (eventType, payload) => {
      if (eventType === 'connected' || eventType === 'session.state') {
        applySessionPayload(payload);
        loadRecordings();
      } else if (eventType === 'step.captured') {
        setImageVersion((v) => v + 1);
        engineApi.fetchActiveSession().then((r) => r.ok && applySessionPayload(r.data));
        loadRecordings();
      } else if (eventType === 'step.updated' || eventType === 'steps.reordered') {
        setImageVersion((v) => v + 1);
        loadRecordings();
        if (inspectDetail && payload?.folder === inspectDetail.id) {
          openEditor(inspectDetail.id);
        }
      } else if (eventType === 'recording.deleted') {
        loadRecordings();
        if (inspectDetail && payload?.deletedId === inspectDetail.id) {
          setInspectDetail(null);
        }
      } else if (eventType === 'log.entry' && payload) {
        addLog(payload.level || 'INFO', payload.message, payload.meta);
      }
    }
  });

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (lightboxImg) setLightboxImg(null);
      else if (redactorTarget) setRedactorTarget(null);
      else if (activePreviewStep) setActivePreviewStep(null);
      else if (inspectDetail) setInspectDetail(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxImg, redactorTarget, activePreviewStep, inspectDetail]);

  const handleOpenFinder = async (folder) => {
    const res = await engineApi.openFolder(folder);
    if (!res.ok) setErrorMsg(res.error || 'Gagal membuka folder');
    else showToast(`Folder dibuka: ${res.data.path}`);
  };

  const handleCopyPath = (pathStr, id) => {
    if (!pathStr) return;
    navigator.clipboard.writeText(pathStr);
    setCopiedPath(id);
    showToast(`Disalin: ${pathStr}`);
    setTimeout(() => setCopiedPath(null), 2000);
  };

  const handleStartRecording = async (opts = {}) => {
    setErrorMsg(null);
    setDismissedSession(false);
    const targetFolder = opts.folder || outFolder;
    const res = await engineApi.startRecording({
      url: opts.url || targetUrl,
      title: opts.title || sopTitle,
      folder: targetFolder,
      outDir: opts.absolutePath || `./recordings/${targetFolder}`,
      absolutePath: opts.absolutePath,
      profile: selectedProfile,
      autoResult,
      autoRedact,
      aiEnhance,
      resume: Boolean(opts.resume)
    });
    if (!res.ok) {
      setErrorMsg(res.error || 'Gagal memulai perekaman');
      return;
    }
    setIsRecording(true);
    setProcessPid(res.data?.pid || null);
  };

  const handleStopRecording = async () => {
    await engineApi.stopRecording();
    setIsRecording(false);
    setProcessPid(null);
    setTimeout(refreshAll, 1000);
  };

  const handleStopExtension = async () => {
    await engineApi.stopExtensionSession();
    refreshAll();
  };

  const handleUpdateStep = async (recId, stepId, patch) => {
    const res = await engineApi.updateStep(recId, stepId, patch);
    if (!res.ok) {
      setErrorMsg(res.error || 'Gagal memperbarui langkah');
      return;
    }
    setImageVersion((v) => v + 1);
    await openEditor(recId);
    loadRecordings();
    showToast('Langkah berhasil diperbarui!');
  };

  const handleReorderSteps = async (recId, orderedStepIds) => {
    const res = await engineApi.reorderSteps(recId, orderedStepIds);
    if (!res.ok) {
      setErrorMsg(res.error || 'Gagal mengurutkan langkah');
      return;
    }
    setImageVersion((v) => v + 1);
    await openEditor(recId);
    loadRecordings();
  };

  const handleDeleteStep = async (recId, stepId) => {
    const res = await engineApi.deleteStep(recId, stepId);
    if (!res.ok) {
      setErrorMsg(res.error || 'Gagal menghapus langkah');
      return;
    }
    setImageVersion((v) => v + 1);
    await openEditor(recId);
    loadRecordings();
    showToast('Langkah dihapus & urutan diperbarui');
  };

  const handleDeleteRecording = async (recId) => {
    const res = await engineApi.deleteRecording(recId);
    if (!res.ok) {
      setErrorMsg(res.error || 'Gagal menghapus rekaman');
      return;
    }
    if (inspectDetail?.id === recId) setInspectDetail(null);
    loadRecordings();
    showToast(`Rekaman "${recId}" dihapus`);
  };

  const handleAiEnhance = async (recId) => {
    setAiEnhancing(true);
    setErrorMsg(null);
    try {
      const res = await engineApi.enhanceRecordingWithAi(recId, { profile: selectedProfile });
      if (!res.ok) setErrorMsg(res.error || 'Gagal menjalankan AI Enhance');
      else {
        await openEditor(recId);
        loadRecordings();
        showToast(`AI Enhance selesai (${res.data?.provider || 'heuristic'})`);
      }
    } finally {
      setAiEnhancing(false);
    }
  };

  const handleExportRecording = async (recId, format) => {
    const key = `${recId}:${format}`;
    setExportBusyKey(key);
    setErrorMsg(null);
    try {
      await downloadExport(recId, format);
      showToast(`Export ${format.toUpperCase()} siap diunduh!`);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setExportBusyKey(null);
    }
  };

  const handleSaveMarkdown = async (folder, content) => {
    setSavingMarkdown(true);
    try {
      const res = await engineApi.saveMarkdown(folder, content);
      if (!res.ok) setErrorMsg(res.error || 'Gagal menyimpan GUIDE.md');
      else {
        await openEditor(folder);
        loadRecordings();
        showToast('GUIDE.md disimpan ke disk!');
      }
    } finally {
      setSavingMarkdown(false);
    }
  };

  const handleSaveProfile = async (prof) => {
    const res = await engineApi.saveProfile(prof);
    if (!res.ok) setErrorMsg(res.error);
    else {
      setProfiles(res.data.profiles);
      showToast(`Profil "${prof.name}" disimpan!`);
    }
  };

  const handleDeleteProfile = async (name) => {
    const res = await engineApi.deleteProfile(name);
    if (!res.ok) setErrorMsg(res.error);
    else {
      setProfiles(res.data.profiles);
      showToast(`Profil "${name}" dihapus`);
    }
  };

  const handleSaveAiSettings = async (settings) => {
    const res = await engineApi.saveAiSettings(settings);
    if (!res.ok) setErrorMsg(res.error);
    else {
      setAiSettings(res.data.ai);
      showToast('Konfigurasi AI disimpan!');
    }
  };

  const handleSetupAgent = async () => {
    setInstallingAgent(true);
    try {
      const res = await engineApi.setupAgentMcp();
      if (res.ok && res.data?.success) {
        setAgentSetupResults(res.data.results);
        showToast('MCP Server & Skill berhasil diregistrasi!');
      } else {
        setErrorMsg(res.error || 'Gagal registrasi MCP');
      }
    } finally {
      setInstallingAgent(false);
    }
  };

  return {
    theme,
    setTheme,
    activeTab,
    selectTab: (tab) => {
      setActiveTab(tab);
      if (tab === 'library') loadRecordings();
      if (tab === 'settings') refreshAll();
    },
    logs,
    clearLogs: () => setLogs([]),
    isLogConsoleOpen,
    setIsLogConsoleOpen,
    engineStatus,
    logFilter,
    setLogFilter,
    targetUrl,
    setTargetUrl,
    sopTitle,
    setSopTitle,
    outFolder,
    setOutFolder,
    selectedProfile,
    selectProfile: (name) => {
      setSelectedProfile(name);
      const found = profiles.find((x) => x.name === name);
      if (found) setTargetUrl(found.url);
    },
    autoResult,
    setAutoResult,
    autoRedact,
    setAutoRedact,
    aiEnhance,
    setAiEnhance,
    isRecording,
    sessionStatus,
    recordingSource,
    processPid,
    liveSession,
    liveSteps,
    latestStep: liveSteps.length > 0 ? liveSteps[liveSteps.length - 1] : null,
    dismissedSession,
    setDismissedSession,
    recordings,
    searchQuery,
    setSearchQuery,
    loadingLib,
    loadRecordings,
    inspectDetail,
    setInspectDetail,
    redactorTarget,
    setRedactorTarget,
    activePreviewStep,
    setActivePreviewStep,
    lightboxImg,
    setLightboxImg,
    profiles,
    aiSettings,
    telemetry,
    installingAgent,
    agentSetupResults,
    savingMarkdown,
    aiEnhancing,
    exportBusyKey,
    imageVersion,
    toastMsg,
    setToastMsg,
    errorMsg,
    setErrorMsg,
    copiedPath,
    showToast,
    refreshAll,
    openEditor,
    handleOpenFinder,
    handleCopyPath,
    handleStartRecording,
    handleStopRecording,
    handleStopExtension,
    handleUpdateStep,
    handleReorderSteps,
    handleDeleteStep,
    handleDeleteRecording,
    handleAiEnhance,
    handleExportRecording,
    handleSaveMarkdown,
    handleSaveProfile,
    handleDeleteProfile,
    handleSaveAiSettings,
    handleSetupAgent
  };
}
