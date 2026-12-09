'use client';

import {useState} from 'react';
import {RefreshCw, Palette, Sparkles, ArrowUpRight, Pencil} from 'lucide-react';
import type {ProjectSettings} from '../../src/cloud/contracts';

interface VideoReviewCardProps {
  topic: string;
  settings: ProjectSettings;
  sceneCount: number;
  durationSec: number;
  hasFinal: boolean;
  isBusy: boolean;
  onRerollVisuals: () => void;
  onSwitchTheme: () => void;
  onUpgradeFinal: () => void;
  onRegenerateAll: (nextTopic: string, nextSettings: ProjectSettings) => void;
}

export function VideoReviewCard({
  topic,
  settings,
  sceneCount,
  durationSec,
  hasFinal,
  isBusy,
  onRerollVisuals,
  onSwitchTheme,
  onUpgradeFinal,
  onRegenerateAll,
}: VideoReviewCardProps) {
  const [editingPrompt, setEditingPrompt] = useState(false);
  const [draftTopic, setDraftTopic] = useState(topic);
  const [draftSettings, setDraftSettings] = useState<ProjectSettings>(settings);

  return (
    <div className="w-full flex flex-col gap-5">
      {/* Header matching finmotion_studio_generated_video_review/code.html */}
      <header className="flex items-center justify-between border-b border-dashed border-hairline-border pb-3 gap-4">
        <div className="flex flex-col gap-1 min-w-0">
          <span className="font-mono text-mono-sm text-cobalt uppercase">03 // REVIEW_READY</span>
          <h1 className="font-headline text-headline-lg text-text-primary truncate">{topic}</h1>
        </div>
        <span
          className={`px-2.5 py-1 rounded-full font-mono text-mono-sm shrink-0 ${
            hasFinal
              ? 'bg-success-tint text-on-success-tint'
              : 'bg-cobalt-tint border border-cobalt-border text-on-cobalt-tint'
          }`}
        >
          {hasFinal ? '1080p Ready' : '540p Draft'}
        </span>
      </header>

      <article className="p-6 rounded-lg bg-card-surface border border-hairline-border flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="font-label text-label-sm text-text-muted uppercase tracking-wider">
            Topic Prompt
          </span>
          <div className="flex items-center gap-3">
            <span className="font-mono text-mono-sm text-text-muted tabular-nums">
              {Math.round(durationSec)}s · {sceneCount} Scenes
            </span>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setDraftTopic(topic);
                setDraftSettings(settings);
                setEditingPrompt(v => !v);
              }}
              className="inline-flex items-center gap-1 font-label text-label-sm text-cobalt hover:underline"
            >
              <Pencil className="w-3 h-3" aria-hidden="true" />
              <span>{editingPrompt ? 'Cancel Edit' : 'Edit & Regenerate'}</span>
            </button>
          </div>
        </div>

        {editingPrompt ? (
          <div className="flex flex-col gap-3">
            <textarea
              rows={2}
              value={draftTopic}
              onChange={e => setDraftTopic(e.target.value)}
              className="w-full px-3.5 py-2 rounded-md bg-obsidian-bg border border-hairline-border font-headline text-headline-md text-text-primary resize-none focus:outline-none focus:border-cobalt"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setDraftSettings(s => ({
                    ...s,
                    voice: s.voice === 'male' ? 'female' : 'male',
                  }))
                }
                className="px-3 py-1 rounded-full bg-surface-elevated border border-hairline-border font-label text-label-md"
              >
                {draftSettings.voice === 'male' ? 'Male Voice' : 'Female Voice'}
              </button>
              <button
                type="button"
                onClick={() => setDraftSettings(s => ({...s, skit: !s.skit}))}
                className={`px-3 py-1 rounded-full border font-label text-label-md ${
                  draftSettings.skit
                    ? 'bg-cobalt-tint border-cobalt-border text-on-cobalt-tint'
                    : 'bg-surface-elevated border-hairline-border text-text-muted'
                }`}
              >
                Stick Skit: {draftSettings.skit ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() => setDraftSettings(s => ({...s, research: !s.research}))}
                className={`px-3 py-1 rounded-full border font-label text-label-md ${
                  draftSettings.research
                    ? 'bg-cobalt-tint border-cobalt-border text-on-cobalt-tint'
                    : 'bg-surface-elevated border-hairline-border text-text-muted'
                }`}
              >
                Google Search: {draftSettings.research ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                disabled={isBusy || draftTopic.trim().length < 3}
                onClick={() => {
                  setEditingPrompt(false);
                  onRegenerateAll(draftTopic.trim(), draftSettings);
                }}
                className="ml-auto inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-cobalt text-on-cobalt font-label text-label-md font-medium hover:bg-on-cobalt-tint"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Regenerate All</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="font-headline text-headline-md text-text-primary">{topic}</p>

            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded bg-surface-elevated border border-hairline-border font-mono text-mono-sm text-text-primary">
                {settings.duration}s
              </span>
              <span className="px-2.5 py-1 rounded bg-surface-elevated border border-hairline-border font-label text-label-md text-text-primary">
                {settings.voice === 'male' ? 'Male Voice' : 'Female Voice'}
              </span>
              <span className="px-2.5 py-1 rounded bg-surface-elevated border border-hairline-border font-label text-label-md text-text-primary">
                Theme: {settings.theme === 'light' ? 'Light' : 'Dark'}
              </span>
              <span
                className={`px-2.5 py-1 rounded border font-label text-label-md ${
                  settings.skit
                    ? 'bg-cobalt-tint border-cobalt-border text-on-cobalt-tint'
                    : 'bg-surface-elevated border-hairline-border text-text-muted'
                }`}
              >
                Stick Skit: {settings.skit ? 'On' : 'Off'}
              </span>
              <span
                className={`px-2.5 py-1 rounded border font-label text-label-md ${
                  settings.research
                    ? 'bg-cobalt-tint border-cobalt-border text-on-cobalt-tint'
                    : 'bg-surface-elevated border-hairline-border text-text-muted'
                }`}
              >
                Google Search: {settings.research ? 'On' : 'Off'}
              </span>
            </div>
          </>
        )}

        {/* Zero-TTS Iteration Bar */}
        <div className="pt-3 border-t border-dashed border-hairline-border flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={onRerollVisuals}
              title="Keeps locked voiceover audio — spends 0 ElevenLabs TTS credits"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-card-surface border border-hairline-border text-text-primary font-label text-label-md hover:bg-surface-elevated disabled:opacity-50 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
              <span>Re-roll Visuals · 0 TTS</span>
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={onSwitchTheme}
              title="Flips Dark <-> Light video theme — spends 0 Gemini & 0 TTS credits"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-card-surface border border-hairline-border text-text-primary font-label text-label-md hover:bg-surface-elevated disabled:opacity-50 transition-colors"
            >
              <Palette className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
              <span>Switch Theme ({settings.theme === 'dark' ? '→ Light' : '→ Dark'})</span>
            </button>
          </div>

          {!hasFinal && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onUpgradeFinal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-cobalt text-on-cobalt font-label text-label-md font-medium hover:bg-on-cobalt-tint disabled:opacity-50 transition-colors"
            >
              <span>Upgrade to 1080p HD</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </article>
    </div>
  );
}
