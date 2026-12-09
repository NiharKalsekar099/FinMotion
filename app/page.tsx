'use client';

import {useCallback, useEffect, useState} from 'react';
import {useRouter} from 'next/navigation';
import {CheckCircle2, FileText} from 'lucide-react';
import type {
  PostPackage,
  ProjectDocument,
  ProjectSettings,
  ProjectSummary,
  RunError,
  RunMode,
  RunStage,
} from '../src/cloud/contracts';
import type {Source, Storyboard, Timeline} from '../src/pipeline/lesson';
import {ErrorRecoveryBanner} from './components/ErrorRecoveryBanner';
import {PipelineStepper} from './components/PipelineStepper';
import {ReelPreviewPane} from './components/ReelPreviewPane';
import {ScriptSourcesInspector} from './components/ScriptSourcesInspector';
import {Sidebar, type InstagramBadgeState} from './components/Sidebar';
import {TopicComposer} from './components/TopicComposer';
import {VideoReviewCard} from './components/VideoReviewCard';

interface ActiveRunView {
  id: string;
  mode: RunMode;
  stage: RunStage;
  kicker: string;
  narration: string | null;
  sources: Source[];
  storyboard: Storyboard | null;
  timeline: Timeline | null;
  postPackage: PostPackage | null;
  media: {
    hasDraft: boolean;
    hasFinal: boolean;
    videoDraftUrl: string | null;
    videoFinalUrl: string | null;
    coverUrl: string | null;
    durationSec: number;
    frames: number;
    coverFrame: number;
  };
  metrics: {
    geminiCalls: number;
    elevenLabsCalls: number;
    speechCacheHit: boolean;
  };
}

interface PendingRunView {
  id: string;
  mode: RunMode;
  stage: RunStage;
  renderProgress: number;
  error: RunError | null;
}

const DEFAULT_SETTINGS: ProjectSettings = {
  duration: 25,
  voice: 'male',
  theme: 'dark',
  skit: true,
  research: true,
};

export default function StudioWorkspacePage() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [instagram, setInstagram] = useState<InstagramBadgeState>({
    connected: false,
    username: null,
    needsReconnect: false,
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [project, setProject] = useState<ProjectDocument | null>(null);
  const [activeRun, setActiveRun] = useState<ActiveRunView | null>(null);
  const [pendingRun, setPendingRun] = useState<PendingRunView | null>(null);

  const [topic, setTopic] = useState('');
  const [settings, setSettings] = useState<ProjectSettings>(DEFAULT_SETTINGS);
  const [centerView, setCenterView] = useState<'workspace' | 'inspector'>('workspace');
  const [submitting, setSubmitting] = useState(false);
  const [uiNotice, setUiNotice] = useState<string | null>(null);

  const loadSidebar = useCallback(async () => {
    const res = await fetch('/api/projects');
    if (res.status === 401) {
      router.replace('/login');
      return [];
    }
    if (!res.ok) return [];
    const data = (await res.json()) as {
      projects: ProjectSummary[];
      instagram: InstagramBadgeState;
    };
    setProjects(data.projects);
    setInstagram(data.instagram);
    return data.projects;
  }, [router]);

  const loadProjectDetail = useCallback(async (id: string) => {
    const res = await fetch(`/api/projects/${id}`);
    if (!res.ok) return;
    const data = (await res.json()) as {
      project: ProjectDocument;
      activeRun: ActiveRunView | null;
      pendingRun: PendingRunView | null;
    };
    setSelectedId(id);
    setProject(data.project);
    setActiveRun(data.activeRun);
    setPendingRun(data.pendingRun);
    setTopic(data.project.topic);
    setSettings(data.project.settings);
  }, []);

  useEffect(() => {
    void (async () => {
      const list = await loadSidebar();
      if (list.length > 0) {
        await loadProjectDetail(list[0].id);
      }
    })();
  }, [loadSidebar, loadProjectDetail]);

  // Live 2s polling while a run is active (`queued..render`)
  useEffect(() => {
    if (!selectedId || !pendingRun || pendingRun.stage === 'verified' || pendingRun.stage === 'failed') {
      return;
    }

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/projects/${selectedId}/runs/${pendingRun.id}`);
        if (res.status === 404) {
          await loadSidebar();
          await loadProjectDetail(selectedId);
          return;
        }
        if (!res.ok) return;
        const status = (await res.json()) as {
          runId: string;
          mode: RunMode;
          stage: RunStage;
          renderProgress: number;
          error: RunError | null;
        };

        if (status.stage === 'verified' || status.stage === 'failed') {
          await loadSidebar();
          await loadProjectDetail(selectedId);
        } else {
          setPendingRun({
            id: status.runId,
            mode: status.mode,
            stage: status.stage,
            renderProgress: status.renderProgress,
            error: status.error,
          });
        }
      } catch {
        // Ignore transient network hiccups during polling
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [selectedId, pendingRun, loadSidebar, loadProjectDetail]);

  function handleNewVideo() {
    setSelectedId(null);
    setProject(null);
    setActiveRun(null);
    setPendingRun(null);
    setTopic('');
    setSettings(DEFAULT_SETTINGS);
    setCenterView('workspace');
    setUiNotice(null);
  }

  async function handleSelectProject(id: string) {
    setCenterView('workspace');
    setUiNotice(null);
    await loadProjectDetail(id);
  }

  async function handleDeleteProject(id: string) {
    const res = await fetch(`/api/projects/${id}`, {method: 'DELETE'});
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as {error?: {message?: string}};
      setUiNotice(err.error?.message ?? 'Could not delete project.');
      return;
    }
    const updated = await loadSidebar();
    if (selectedId === id) {
      if (updated.length > 0) {
        await loadProjectDetail(updated[0].id);
      } else {
        handleNewVideo();
      }
    }
  }

  async function triggerGenerate(overrideTopic?: string, overrideSettings?: ProjectSettings) {
    const targetTopic = (overrideTopic ?? topic).trim();
    const targetSettings = overrideSettings ?? settings;
    if (submitting || targetTopic.length < 3) return;
    setSubmitting(true);
    setUiNotice(null);

    try {
      if (!selectedId) {
        const res = await fetch('/api/projects', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            topic: targetTopic,
            ...targetSettings,
            quality: 'draft',
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          projectId?: string;
          error?: {message?: string};
        };
        if (!res.ok || !data.projectId) {
          setUiNotice(data.error?.message ?? 'Failed to start generation.');
          return;
        }
        await loadSidebar();
        await loadProjectDetail(data.projectId);
      } else {
        const res = await fetch(`/api/projects/${selectedId}/generate`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            topic: targetTopic,
            ...targetSettings,
            quality: 'draft',
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {error?: {message?: string}};
        if (!res.ok) {
          setUiNotice(data.error?.message ?? 'Failed to start generation.');
          return;
        }
        await loadSidebar();
        await loadProjectDetail(selectedId);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReroll(action: 'storyboard' | 'theme') {
    if (!selectedId || submitting) return;
    setSubmitting(true);
    setUiNotice(null);
    try {
      const res = await fetch(`/api/projects/${selectedId}/reroll`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({action}),
      });
      const data = (await res.json().catch(() => ({}))) as {error?: {message?: string}};
      if (!res.ok) {
        setUiNotice(data.error?.message ?? 'Re-roll request failed.');
        return;
      }
      await loadSidebar();
      await loadProjectDetail(selectedId);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpgradeFinal() {
    if (!selectedId || submitting) return;
    setSubmitting(true);
    setUiNotice(null);
    try {
      const res = await fetch(`/api/projects/${selectedId}/upgrade`, {method: 'POST'});
      const data = (await res.json().catch(() => ({}))) as {error?: {message?: string}};
      if (!res.ok) {
        setUiNotice(data.error?.message ?? '1080p upgrade request failed.');
        return;
      }
      await loadSidebar();
      await loadProjectDetail(selectedId);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', {method: 'POST'});
    router.replace('/login');
    router.refresh();
  }

  const isRunning = Boolean(
    pendingRun && pendingRun.stage !== 'verified' && pendingRun.stage !== 'failed',
  );
  const isBusy = submitting || isRunning;
  const isEmptyWorkspace = projects.length === 0 && !selectedId;

  const currentStage: RunStage | null = isRunning
    ? pendingRun!.stage
    : project?.lastError
      ? 'failed'
      : activeRun
        ? 'verified'
        : null;

  const previewMode: 'empty' | 'ready_to_generate' | 'rendering' | 'review' | 'error' = isRunning
    ? 'rendering'
    : project?.lastError && !activeRun
      ? 'error'
      : activeRun
        ? 'review'
        : selectedId
          ? 'ready_to_generate'
          : 'empty';

  const modeTag =
    centerView === 'inspector'
      ? 'INSPECTOR'
      : isRunning
        ? 'PIPELINE'
        : project?.lastError
          ? 'RECOVERY'
          : activeRun
            ? 'REVIEW'
            : isEmptyWorkspace
              ? '0 / 10'
              : 'PRE_GEN';

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-[240px_1fr_340px] bg-obsidian-bg">
      {/* 1. Left Navigation Rail */}
      <Sidebar
        projects={projects}
        selectedProjectId={selectedId}
        isBusy={isRunning}
        modeTag={modeTag}
        instagram={instagram}
        onSelectProject={handleSelectProject}
        onNewVideo={handleNewVideo}
        onDeleteProject={handleDeleteProject}
        onInstagramClick={() => {
          window.location.href = '/api/instagram/connect';
        }}
        onLogout={handleLogout}
      />

      {/* 2. Center Creation & Review Workspace */}
      <main className="px-6 sm:px-10 py-10 flex flex-col justify-center items-center bg-obsidian-bg min-w-0">
        <div className="w-full max-w-2xl flex flex-col gap-6">
          {uiNotice && (
            <div className="px-4 py-3 rounded-md bg-cobalt-tint border border-cobalt-border text-on-cobalt-tint font-body text-body-sm flex items-center justify-between gap-3">
              <span>{uiNotice}</span>
              <button
                type="button"
                onClick={() => setUiNotice(null)}
                className="font-mono text-mono-sm underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Error & Recovery Banner (99 // RECOVERY_MODE) */}
          {!isRunning && (project?.lastError || instagram.needsReconnect) && (
            <ErrorRecoveryBanner
              error={project?.lastError ?? null}
              hasPreviousVerifiedVideo={Boolean(activeRun)}
              igNeedsReconnect={instagram.needsReconnect}
              igUsername={instagram.username}
              isBusy={isBusy}
              onRetry={() => void triggerGenerate()}
              onContinueWithoutResearch={() => {
                const nextSettings = {...settings, research: false};
                setSettings(nextSettings);
                void triggerGenerate(topic, nextSettings);
              }}
              onRerollVisuals={activeRun ? () => void handleReroll('storyboard') : undefined}
              onReconnectIg={() => {
                window.location.href = '/api/instagram/connect';
              }}
            />
          )}

          {centerView === 'inspector' && activeRun ? (
            <ScriptSourcesInspector
              topic={project?.topic ?? topic}
              narration={activeRun.narration}
              timeline={activeRun.timeline}
              sources={activeRun.sources}
              durationSec={activeRun.media.durationSec}
              onBack={() => setCenterView('workspace')}
            />
          ) : (
            <>
              {activeRun && !isRunning ? (
                <VideoReviewCard
                  topic={project?.topic ?? topic}
                  settings={settings}
                  sceneCount={activeRun.timeline?.scenes.length ?? activeRun.storyboard?.scenes.length ?? 0}
                  durationSec={activeRun.media.durationSec}
                  hasFinal={activeRun.media.hasFinal}
                  isBusy={isBusy}
                  onRerollVisuals={() => void handleReroll('storyboard')}
                  onSwitchTheme={() => void handleReroll('theme')}
                  onUpgradeFinal={() => void handleUpgradeFinal()}
                  onRegenerateAll={(nextTopic, nextSettings) => {
                    setTopic(nextTopic);
                    setSettings(nextSettings);
                    void triggerGenerate(nextTopic, nextSettings);
                  }}
                />
              ) : (
                <TopicComposer
                  isEmptyWorkspace={isEmptyWorkspace}
                  projectTitle={project?.topic}
                  statusBadge={
                    isRunning
                      ? `${Math.round((pendingRun?.renderProgress ?? 0) * 100 || 12)}% · ACTIVE`
                      : selectedId
                        ? 'Draft Brief'
                        : '9:16 · Reel'
                  }
                  topic={topic}
                  settings={settings}
                  isBusy={isBusy}
                  onTopicChange={setTopic}
                  onSettingsChange={setSettings}
                  onGenerate={() => void triggerGenerate()}
                />
              )}

              <PipelineStepper
                stage={currentStage}
                renderProgress={pendingRun?.renderProgress ?? 0}
                topic={project?.topic || topic}
                sourceCount={activeRun?.sources.length ?? 0}
              />

              {/* Verified Sources Bar (opens Script & Sources Inspector) */}
              {activeRun && (
                <section className="flex flex-wrap items-center justify-between gap-3 px-1">
                  <button
                    type="button"
                    onClick={() => setCenterView('inspector')}
                    className="inline-flex items-center gap-2 text-text-primary hover:text-cobalt transition-colors"
                  >
                    <CheckCircle2 className="w-4 h-4 text-cobalt" aria-hidden="true" />
                    <span className="font-label text-label-md font-medium">
                      {activeRun.sources.length} Verified Sources · Inspect Script &amp; Citations
                    </span>
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeRun.sources.slice(0, 3).map((src, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setCenterView('inspector')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-card-surface border border-hairline-border font-mono text-mono-sm text-text-muted hover:border-cobalt"
                      >
                        <FileText className="w-3 h-3" aria-hidden="true" />
                        <span className="max-w-[120px] truncate">{src.title}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </main>

      {/* 3. Right Vertical Preview Column */}
      <ReelPreviewPane
        mode={previewMode}
        stage={pendingRun?.stage ?? null}
        kicker={activeRun?.kicker}
        videoUrl={activeRun?.media.videoFinalUrl ?? activeRun?.media.videoDraftUrl ?? null}
        coverUrl={activeRun?.media.coverUrl ?? null}
        hasFinal={activeRun?.media.hasFinal ?? false}
        durationSec={activeRun?.media.durationSec ?? settings.duration}
        sourceCount={activeRun?.sources.length ?? 0}
        postPackage={activeRun?.postPackage ?? null}
        publishStatus={project?.publish.status ?? 'NONE'}
        igConnected={instagram.connected}
        onRerollVisuals={activeRun ? () => void handleReroll('storyboard') : undefined}
        onUpgradeFinal={activeRun ? () => void handleUpgradeFinal() : undefined}
        isBusy={isBusy}
      />
    </div>
  );
}
