'use client';

import {CheckCircle2} from 'lucide-react';
import type {RunStage} from '../../src/cloud/contracts';

const PIPELINE_STEPS: {key: string; label: string; matchStages: RunStage[]}[] = [
  {key: 'research', label: 'Research', matchStages: ['queued', 'research']},
  {key: 'script', label: 'Script', matchStages: ['script']},
  {key: 'storyboard', label: 'Storyboard', matchStages: ['storyboard', 'post_package']},
  {key: 'speech', label: 'Voice', matchStages: ['speech', 'timing']},
  {key: 'render', label: 'Render', matchStages: ['render']},
];

function stepIndexForStage(stage: RunStage | null): number {
  if (!stage) return -1;
  if (stage === 'verified') return PIPELINE_STEPS.length;
  const idx = PIPELINE_STEPS.findIndex(s => s.matchStages.includes(stage));
  return idx === -1 ? 0 : idx;
}

function progressPercentForStage(stage: RunStage | null, renderProgress = 0): number {
  if (!stage) return 0;
  switch (stage) {
    case 'queued':
      return 6;
    case 'research':
      return 18;
    case 'script':
      return 36;
    case 'storyboard':
    case 'post_package':
      return 54;
    case 'speech':
    case 'timing':
      return 72;
    case 'render':
      return Math.round(76 + Math.min(1, Math.max(0, renderProgress)) * 22);
    case 'verified':
      return 100;
    default:
      return 0;
  }
}

interface PipelineStepperProps {
  stage: RunStage | null;
  renderProgress?: number;
  topic?: string;
  sourceCount?: number;
}

export function PipelineStepper({
  stage,
  renderProgress = 0,
  topic,
  sourceCount = 0,
}: PipelineStepperProps) {
  const isActive = stage !== null && stage !== 'verified' && stage !== 'failed';
  const isCompleted = stage === 'verified';
  const activeIdx = stepIndexForStage(stage);
  const pct = progressPercentForStage(stage, renderProgress);

  return (
    <section
      aria-label="Generation pipeline"
      className="px-5 py-3.5 rounded-lg bg-card-surface border border-hairline-border flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {PIPELINE_STEPS.map((step, idx) => {
          const done = isCompleted || (activeIdx > idx && stage !== 'failed');
          const current = isActive && activeIdx === idx;

          return (
            <div key={step.key} className="flex items-center gap-2">
              <div className="flex items-center gap-1.5">
                {done ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" aria-hidden="true" />
                ) : current ? (
                  <span
                    className="w-2.5 h-2.5 rounded-full bg-cobalt animate-pulse shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <span
                    className="w-2 h-2 rounded-full border border-hairline-border shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span
                  className={`font-label text-label-md ${
                    current
                      ? 'text-cobalt font-semibold'
                      : done
                        ? 'text-text-primary'
                        : 'text-text-muted'
                  }`}
                >
                  {step.label}
                </span>
              </div>
              {idx < PIPELINE_STEPS.length - 1 && (
                <span className="text-text-muted font-mono text-mono-sm ml-2 hidden sm:inline" aria-hidden="true">
                  ···
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Active Progress Bar + Monospace Execution Log (matches generation_in_progress Stitch screen) */}
      {isActive && (
        <>
          <div className="w-full h-1.5 rounded-full bg-surface-elevated overflow-hidden">
            <div
              className="h-full bg-cobalt rounded-full transition-all duration-300"
              style={{width: `${pct}%`}}
            />
          </div>

          <div className="p-3 rounded-md bg-obsidian-bg border border-dashed border-hairline-border flex flex-col gap-1 font-mono text-mono-sm">
            <div className="flex items-center justify-between gap-2 text-text-muted">
              <span className="truncate">[01] Topic: &quot;{topic ?? 'Explainer'}&quot;</span>
              <span className={activeIdx > 0 ? 'text-on-success-tint shrink-0' : 'text-cobalt shrink-0'}>
                {activeIdx > 0 ? `${sourceCount} SOURCES` : 'GROUNDING'}
              </span>
            </div>
            {activeIdx >= 1 && (
              <div className="flex items-center justify-between gap-2 text-text-muted">
                <span>[02] Calibrated spoken script &amp; word-offset lock</span>
                <span className={activeIdx > 1 ? 'text-on-success-tint' : 'text-cobalt'}>
                  {activeIdx > 1 ? 'LOCKED' : 'WRITING'}
                </span>
              </div>
            )}
            {activeIdx >= 2 && (
              <div className="flex items-center justify-between gap-2 text-text-muted">
                <span>[03] Directing 9:16 infographic scenes &amp; IG post package</span>
                <span className={activeIdx > 2 ? 'text-on-success-tint' : 'text-cobalt'}>
                  {activeIdx > 2 ? 'VALIDATED' : 'DIRECTING'}
                </span>
              </div>
            )}
            {activeIdx >= 3 && (
              <div className="flex items-center justify-between gap-2 text-text-muted">
                <span>[04] ElevenLabs character-aligned narration &amp; 30fps cues</span>
                <span className={activeIdx > 3 ? 'text-on-success-tint' : 'text-cobalt'}>
                  {activeIdx > 3 ? 'SYNCED' : 'SYNTHESIZING'}
                </span>
              </div>
            )}
            {activeIdx >= 4 && (
              <div className="flex items-center justify-between gap-2 text-text-primary">
                <span>[05] Rendering H.264/AAC frames &amp; verifying PCM audio…</span>
                <span className="text-cobalt">{pct}%</span>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
