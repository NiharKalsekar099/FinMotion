'use client';

import {ArrowLeft, ExternalLink, Download} from 'lucide-react';
import type {CompiledScene, Source, Timeline} from '../../src/pipeline/lesson';

interface ScriptSourcesInspectorProps {
  topic: string;
  narration: string | null;
  timeline: Timeline | null;
  sources: Source[];
  durationSec: number;
  onBack: () => void;
}

function formatTimestamp(frame: number): string {
  const totalSec = Math.max(0, Math.floor(frame / 30));
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function domainBadge(uri: string): string {
  try {
    return new URL(uri).hostname.replace(/^www\./, '').toUpperCase();
  } catch {
    return 'SOURCE';
  }
}

export function ScriptSourcesInspector({
  topic,
  narration,
  timeline,
  sources,
  durationSec,
  onBack,
}: ScriptSourcesInspectorProps) {
  const wordCount = narration ? narration.split(/\s+/).filter(Boolean).length : 0;

  // Group timeline words per scene so we can highlight each scene's spoken trigger cue word in warm-amber!
  const beats: {
    id: string;
    timestamp: string;
    sceneType: string;
    words: {text: string; isCue: boolean}[];
  }[] = (timeline?.scenes ?? []).map((scene: CompiledScene) => {
    const segWords = (timeline?.words ?? []).filter(w => w.segment === scene.segment);
    return {
      id: scene.segment,
      timestamp: formatTimestamp(scene.frame),
      sceneType: scene.type,
      words: segWords.map(w => ({
        text: w.text,
        isCue: w.index === scene.wordIndex,
      })),
    };
  });

  function handleExportJson() {
    const payload = JSON.stringify({topic, durationSec, narration, sources, timeline}, null, 2);
    const blob = new Blob([payload], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'finmotion-script-sources.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="w-full flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between border-b border-dashed border-hairline-border pb-3 gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 text-cobalt hover:underline font-mono text-mono-sm uppercase"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Workspace</span>
            </button>
            <span className="font-mono text-mono-sm text-text-muted">// 04 SCRIPT_AND_CITATIONS</span>
          </div>
          <h1 className="font-headline text-headline-lg text-text-primary">
            Script &amp; Verified Sources
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-2.5 py-1 rounded-full bg-success-tint font-label text-label-sm text-on-success-tint">
            {sources.length > 0 ? `${sources.length} Sources Verified` : 'Offline Brief'}
          </span>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-card-surface border border-hairline-border text-text-primary font-label text-label-md hover:bg-surface-elevated"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* Timestamped Voiceover Script Beats */}
      <article className="p-6 rounded-lg bg-card-surface border border-hairline-border flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="font-label text-label-sm text-text-muted uppercase tracking-wider">
            Timestamped Voiceover Script
          </span>
          <span className="font-mono text-mono-sm text-text-muted tabular-nums">
            {wordCount} words · {Math.round(durationSec)}s
          </span>
        </div>

        {beats.length > 0 ? (
          <div className="flex flex-col gap-2.5">
            {beats.map(beat => (
              <div
                key={beat.id}
                className="p-3.5 rounded-md bg-obsidian-bg border border-hairline-border flex items-start gap-3.5"
              >
                <div className="flex flex-col items-start shrink-0 min-w-[54px]">
                  <span className="font-mono text-mono-sm text-cobalt tabular-nums">
                    {beat.timestamp}
                  </span>
                  <span className="font-mono text-[10px] text-text-muted uppercase">
                    {beat.sceneType.replace('_', ' ')}
                  </span>
                </div>
                <p className="font-body text-body-sm text-text-primary leading-relaxed">
                  {beat.words.map((w, idx) => (
                    <span key={idx}>
                      {idx > 0 ? ' ' : ''}
                      {w.isCue ? (
                        <span className="px-1 py-0.5 rounded-xs bg-warm-amber text-on-warm-amber font-mono text-mono-sm">
                          {w.text}
                        </span>
                      ) : (
                        w.text
                      )}
                    </span>
                  ))}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="font-body text-body-sm text-text-primary whitespace-pre-wrap">
            {narration || 'No narration synthesized yet.'}
          </p>
        )}
      </article>

      {/* Fact-Check Citations Card */}
      <article className="p-6 rounded-lg bg-card-surface border border-hairline-border flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="font-label text-label-sm text-text-muted uppercase tracking-wider">
            Fact-Check Citations (Google Search)
          </span>
          <span className="font-mono text-mono-sm text-on-success-tint">
            {sources.length > 0 ? 'GROUNDED' : 'UNGROUNDED'}
          </span>
        </div>

        {sources.length === 0 ? (
          <div className="p-4 rounded-md bg-obsidian-bg border border-dashed border-hairline-border font-body text-body-sm text-text-muted">
            Google Search grounding was disabled for this run (or returned zero web citations).
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {sources.map((src, idx) => (
              <a
                key={`${src.uri}-${idx}`}
                href={src.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="p-3.5 rounded-md bg-obsidian-bg border border-dashed border-hairline-border hover:border-cobalt flex items-center justify-between gap-3 transition-colors group"
              >
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="font-title text-title-sm text-text-primary group-hover:text-cobalt truncate">
                    {src.title}
                  </span>
                  <span className="font-mono text-mono-sm text-text-muted truncate">{src.uri}</span>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-success-tint font-mono text-mono-sm text-on-success-tint shrink-0">
                  <span>{domainBadge(src.uri)}</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </span>
              </a>
            ))}
          </div>
        )}
      </article>
    </div>
  );
}
