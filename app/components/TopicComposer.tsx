'use client';

import {Sparkles} from 'lucide-react';
import type {ProjectSettings} from '../../src/cloud/contracts';

const STARTER_TOPICS = [
  'How Costco makes most of its profit from memberships',
  'Why Apple holds $160B in cash',
  'Treasury Yield Curve Inversion explained',
];

const DURATION_PRESETS = [15, 25, 30, 45, 60] as const;

interface TopicComposerProps {
  isEmptyWorkspace: boolean;
  projectTitle?: string;
  statusBadge?: string;
  topic: string;
  settings: ProjectSettings;
  isBusy: boolean;
  onTopicChange: (next: string) => void;
  onSettingsChange: (next: ProjectSettings) => void;
  onGenerate: () => void;
}

export function TopicComposer({
  isEmptyWorkspace,
  projectTitle,
  statusBadge,
  topic,
  settings,
  isBusy,
  onTopicChange,
  onSettingsChange,
  onGenerate,
}: TopicComposerProps) {
  const trimmedLen = topic.trim().length;
  const canGenerate = trimmedLen >= 3 && trimmedLen <= 2000 && !isBusy;

  function cycleDuration() {
    const idx = DURATION_PRESETS.indexOf(settings.duration as (typeof DURATION_PRESETS)[number]);
    const next = DURATION_PRESETS[(idx + 1) % DURATION_PRESETS.length] ?? 25;
    onSettingsChange({...settings, duration: next});
  }

  return (
    <div className="w-full flex flex-col gap-6">
      {/* Technical Header */}
      <header className="flex items-center justify-between border-b border-dashed border-hairline-border pb-3 gap-4">
        <div className="flex flex-col gap-1 min-w-0">
          <span className="font-mono text-mono-sm text-cobalt uppercase">
            {isEmptyWorkspace ? '00 // WORKSPACE_INIT' : '01 // TOPIC_BRIEF'}
          </span>
          <h1 className="font-headline text-headline-lg text-text-primary truncate">
            {isEmptyWorkspace ? 'Start your finance explainer' : projectTitle || 'New Explainer Reel'}
          </h1>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-cobalt-tint border border-cobalt-border font-mono text-mono-sm text-on-cobalt-tint shrink-0">
          {statusBadge ?? '9:16 · Reel'}
        </span>
      </header>

      {/* Main Prompt & Parameter Card */}
      <article className="p-6 rounded-lg bg-card-surface border border-hairline-border flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="topic-prompt-input"
              className="font-label text-label-sm text-text-muted uppercase tracking-wider"
            >
              Topic Prompt
            </label>
            <span className="font-mono text-mono-sm text-text-muted tabular-nums">
              {trimmedLen} chars
            </span>
          </div>

          <textarea
            id="topic-prompt-input"
            rows={2}
            value={topic}
            disabled={isBusy}
            onChange={e => onTopicChange(e.target.value)}
            placeholder="e.g., How Costco makes most of its profit from memberships"
            className="w-full px-3.5 py-2.5 rounded-md bg-obsidian-bg border border-hairline-border font-headline text-headline-md text-text-primary placeholder:text-text-muted/60 placeholder:font-normal resize-none focus:outline-none focus:border-cobalt focus-visible:ring-1 focus-visible:ring-cobalt disabled:opacity-60"
          />
        </div>

        {/* Starter Topics in Empty Mode */}
        {isEmptyWorkspace && (
          <div className="flex flex-col gap-2">
            <span className="font-label text-label-sm text-text-muted uppercase tracking-wider">
              Suggested Starter Topics
            </span>
            <div className="flex flex-wrap gap-2">
              {STARTER_TOPICS.map(starter => (
                <button
                  key={starter}
                  type="button"
                  disabled={isBusy}
                  onClick={() => onTopicChange(starter)}
                  className="px-3 py-1 rounded-full bg-surface-elevated border border-hairline-border text-text-primary font-label text-label-md hover:border-cobalt transition-colors text-left"
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Compact Generation Parameters Pills */}
        <div className="flex flex-col gap-1.5">
          <span className="font-label text-label-sm text-text-muted uppercase tracking-wider">
            Generation Parameters
          </span>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Generation parameters">
            <button
              type="button"
              disabled={isBusy}
              onClick={cycleDuration}
              title="Click to cycle target duration"
              className="px-3 py-1 rounded-full bg-surface-elevated border border-hairline-border text-text-primary font-mono text-mono-sm tabular-nums hover:border-cobalt transition-colors"
            >
              Duration: {settings.duration}s
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                onSettingsChange({...settings, voice: settings.voice === 'male' ? 'female' : 'male'})
              }
              className="px-3 py-1 rounded-full bg-surface-elevated border border-hairline-border text-text-primary font-label text-label-md hover:border-cobalt transition-colors"
            >
              {settings.voice === 'male' ? 'Male Voice' : 'Female Voice'}
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                onSettingsChange({...settings, theme: settings.theme === 'dark' ? 'light' : 'dark'})
              }
              className="px-3 py-1 rounded-full bg-surface-elevated border border-hairline-border text-text-primary font-label text-label-md hover:border-cobalt transition-colors"
            >
              Theme: {settings.theme === 'light' ? 'Light' : 'Dark'}
            </button>

            <button
              type="button"
              disabled={isBusy}
              aria-pressed={settings.skit}
              onClick={() => onSettingsChange({...settings, skit: !settings.skit})}
              className={`px-3 py-1 rounded-full border font-label text-label-md transition-colors ${
                settings.skit
                  ? 'bg-cobalt-tint border-cobalt-border text-on-cobalt-tint'
                  : 'bg-surface-elevated border-hairline-border text-text-muted hover:border-cobalt'
              }`}
            >
              Stick Skit: {settings.skit ? 'On' : 'Off'}
            </button>

            <button
              type="button"
              disabled={isBusy}
              aria-pressed={settings.research}
              onClick={() => onSettingsChange({...settings, research: !settings.research})}
              className={`px-3 py-1 rounded-full border font-label text-label-md transition-colors ${
                settings.research
                  ? 'bg-cobalt-tint border-cobalt-border text-on-cobalt-tint'
                  : 'bg-surface-elevated border-hairline-border text-text-muted hover:border-cobalt'
              }`}
            >
              Google Search: {settings.research ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        {/* Primary CTA Row */}
        <div className="pt-3 border-t border-dashed border-hairline-border flex flex-wrap items-center justify-between gap-4">
          <span className="font-body text-body-sm text-text-muted">
            {settings.research
              ? 'Includes Google Search fact-checking & 9:16 motion-graphics storyboard'
              : 'Offline brief mode (--no-research) · 540p fast draft preview'}
          </span>

          <button
            type="button"
            disabled={!canGenerate}
            onClick={onGenerate}
            className="inline-flex items-center justify-center gap-2 px-5 py-2 rounded bg-cobalt text-on-cobalt font-label text-label-md font-medium transition-colors hover:bg-on-cobalt-tint disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt shrink-0"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>{isBusy ? 'Synthesizing…' : 'Generate Draft'}</span>
          </button>
        </div>
      </article>
    </div>
  );
}
