import React from 'react';
import { Check, AlertCircle } from 'lucide-react';
import { isDesktopApp, getApiBase, resolveAssetUrl } from './api/client.js';
import { useFlowSnapStudio } from './hooks/useFlowSnapStudio.js';
import TopBar from './components/TopBar.jsx';
import RecorderTab from './components/RecorderTab.jsx';
import LibraryTab from './components/LibraryTab.jsx';
import ConfigTab from './components/ConfigTab.jsx';
import StepEditorModal from './components/StepEditorModal.jsx';
import RedactionCanvasModal from './components/RedactionCanvasModal.jsx';
import StepPreviewModal from './components/StepPreviewModal.jsx';
import LogConsole from './components/LogConsole.jsx';
import Lightbox from './components/Lightbox.jsx';

export { isDesktopApp, getApiBase, resolveAssetUrl };

export default function App() {
  const s = useFlowSnapStudio();

  return (
    <div className={`min-h-screen bg-black text-zinc-200 font-mono text-xs flex flex-col antialiased ${s.theme}`}>
      <TopBar
        theme={s.theme}
        onToggleTheme={() => s.setTheme((p) => (p === 'dark' ? 'light' : 'dark'))}
        activeTab={s.activeTab}
        onSelectTab={s.selectTab}
        recordingsCount={s.recordings.length}
        engineStatus={s.engineStatus}
        logsCount={s.logs.length}
        isLogConsoleOpen={s.isLogConsoleOpen}
        onToggleLogConsole={() => s.setIsLogConsoleOpen((p) => !p)}
        telemetry={s.telemetry}
        isRecording={s.isRecording}
        sessionStatus={s.sessionStatus}
        recordingSource={s.recordingSource}
        processPid={s.processPid}
        autoRedact={s.autoRedact}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto p-5 space-y-6">
        {s.toastMsg && (
          <div className="p-2.5 border border-emerald-700 bg-emerald-950/40 text-emerald-300 flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 truncate">
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              {s.toastMsg}
            </span>
            <button onClick={() => s.setToastMsg(null)} className="text-zinc-400 hover:text-white ml-2 text-[10px]">
              [X]
            </button>
          </div>
        )}

        {s.errorMsg && (
          <div className="p-3 border border-red-800 bg-red-950/30 text-red-300 flex items-center justify-between">
            <span className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              ERR: {s.errorMsg}
            </span>
            <button onClick={() => s.setErrorMsg(null)} className="text-zinc-400 hover:text-white">[close]</button>
          </div>
        )}

        {s.activeTab === 'recorder' && (
          <RecorderTab
            theme={s.theme}
            targetUrl={s.targetUrl}
            onTargetUrlChange={s.setTargetUrl}
            sopTitle={s.sopTitle}
            onSopTitleChange={s.setSopTitle}
            outFolder={s.outFolder}
            onOutFolderChange={s.setOutFolder}
            selectedProfile={s.selectedProfile}
            onSelectProfile={s.selectProfile}
            profiles={s.profiles}
            autoResult={s.autoResult}
            onAutoResultChange={s.setAutoResult}
            autoRedact={s.autoRedact}
            onAutoRedactChange={s.setAutoRedact}
            aiEnhance={s.aiEnhance}
            onAiEnhanceChange={s.setAiEnhance}
            isRecording={s.isRecording}
            sessionStatus={s.sessionStatus}
            recordingSource={s.recordingSource}
            recordings={s.recordings}
            liveSession={s.liveSession}
            liveSteps={s.liveSteps}
            latestStep={s.latestStep}
            dismissedSession={s.dismissedSession}
            onDismissSession={s.setDismissedSession}
            imageVersion={s.imageVersion}
            copiedPath={s.copiedPath}
            onCopyPath={s.handleCopyPath}
            onOpenFinder={s.handleOpenFinder}
            onStartRecording={s.handleStartRecording}
            onStopRecording={s.handleStopRecording}
            onStopExtension={s.handleStopExtension}
            onOpenEditor={s.openEditor}
            onInspectStep={s.setActivePreviewStep}
            onZoomImage={s.setLightboxImg}
          />
        )}

        {s.activeTab === 'library' && (
          <LibraryTab
            theme={s.theme}
            recordings={s.recordings}
            loadingLib={s.loadingLib}
            searchQuery={s.searchQuery}
            onSearchChange={s.setSearchQuery}
            onRefresh={s.loadRecordings}
            copiedPath={s.copiedPath}
            onCopyPath={s.handleCopyPath}
            onOpenFinder={s.handleOpenFinder}
            onResumeRecording={(rec) => {
              s.setOutFolder(rec.id);
              s.setSopTitle(rec.title);
              const lastUrl = rec.steps?.[rec.steps.length - 1]?.url;
              if (lastUrl?.startsWith('http')) s.setTargetUrl(lastUrl);
              s.selectTab('recorder');
              s.handleStartRecording({
                resume: true,
                folder: rec.id,
                title: rec.title,
                url: lastUrl?.startsWith('http') ? lastUrl : s.targetUrl,
                absolutePath: rec.absolutePath
              });
            }}
            onOpenEditor={s.openEditor}
            onDeleteRecording={s.handleDeleteRecording}
            onExportRecording={s.handleExportRecording}
            exportBusyKey={s.exportBusyKey}
            imageVersion={s.imageVersion}
            onZoomImage={s.setLightboxImg}
          />
        )}

        {s.activeTab === 'settings' && (
          <ConfigTab
            theme={s.theme}
            onSetTheme={s.setTheme}
            profiles={s.profiles}
            onSaveProfile={s.handleSaveProfile}
            onDeleteProfile={s.handleDeleteProfile}
            aiSettings={s.aiSettings}
            onSaveAiSettings={s.handleSaveAiSettings}
            onOpenExtensionFolder={() => s.handleOpenFinder('extension')}
            installingAgent={s.installingAgent}
            agentSetupResults={s.agentSetupResults}
            onSetupAgent={s.handleSetupAgent}
            telemetry={s.telemetry}
          />
        )}
      </main>

      <StepEditorModal
        theme={s.theme}
        inspectDetail={s.inspectDetail}
        imageVersion={s.imageVersion}
        copiedPath={s.copiedPath}
        onCopyPath={s.handleCopyPath}
        onOpenFinder={s.handleOpenFinder}
        onClose={() => s.setInspectDetail(null)}
        onUpdateStep={s.handleUpdateStep}
        onReorderSteps={s.handleReorderSteps}
        onDeleteStep={s.handleDeleteStep}
        onOpenRedactor={(recordingId, step, target) => s.setRedactorTarget({ recordingId, step, target })}
        onAiEnhance={s.handleAiEnhance}
        aiEnhancing={s.aiEnhancing}
        onExportRecording={s.handleExportRecording}
        exportBusyKey={s.exportBusyKey}
        onSaveMarkdown={s.handleSaveMarkdown}
        savingMarkdown={s.savingMarkdown}
        onZoomImage={s.setLightboxImg}
      />

      {s.redactorTarget && (
        <RedactionCanvasModal
          recordingId={s.redactorTarget.recordingId}
          step={s.redactorTarget.step}
          target={s.redactorTarget.target}
          imageVersion={s.imageVersion}
          onSaveRedactions={(recId, stepId, redactions) => s.handleUpdateStep(recId, stepId, { redactions })}
          onClose={() => s.setRedactorTarget(null)}
        />
      )}

      <StepPreviewModal
        step={s.activePreviewStep}
        folder={s.liveSession?.folder}
        imageVersion={s.imageVersion}
        onZoomImage={s.setLightboxImg}
        onClose={() => s.setActivePreviewStep(null)}
      />

      <LogConsole
        isOpen={s.isLogConsoleOpen}
        theme={s.theme}
        logs={s.logs}
        logFilter={s.logFilter}
        onFilterChange={s.setLogFilter}
        engineStatus={s.engineStatus}
        onSync={s.refreshAll}
        onCopyAll={() => {
          const text = s.logs.map((l) => `[${l.timestamp}] [${l.level}] ${l.message}`).join('\n');
          navigator.clipboard.writeText(text);
          s.showToast('Seluruh log disalin ke clipboard!');
        }}
        onClear={s.clearLogs}
        onReconnect={s.refreshAll}
        onClose={() => s.setIsLogConsoleOpen(false)}
      />

      <Lightbox imageUrl={s.lightboxImg} onClose={() => s.setLightboxImg(null)} />
    </div>
  );
}
