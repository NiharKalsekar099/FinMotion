'use client';

import {useState} from 'react';
import {Download, Film, PlayCircle, AlertTriangle, Eye} from 'lucide-react';
import type {PostPackage, PublishStatus, RunStage} from '../../src/cloud/contracts';

interface ReelPreviewPaneProps {
  mode: 'empty' | 'ready_to_generate' | 'rendering' | 'review' | 'error';
  stage?: RunStage | null;
  kicker?: string;
  videoUrl?: string | null;
  coverUrl?: string | null;
  hasFinal?: boolean;
  durationSec?: number;
  sourceCount?: number;
  postPackage?: PostPackage | null;
  publishStatus?: PublishStatus;
  igConnected?: boolean;
  onRerollVisuals?: () => void;
  onUpgradeFinal?: () => void;
  onOpenPostEditor?: () => void;
  onOpenPublishModal?: () => void;
  isBusy?: boolean;
}

function formatSec(sec = 25): string {
  const s = Math.max(0, Math.round(sec));
  const mins = String(Math.floor(s / 60)).padStart(2, '0');
  const rem = String(s % 60).padStart(2, '0');
  return `${mins}:${rem}`;
}

export function ReelPreviewPane({
  mode,
  stage,
  kicker = 'FINANCE · 9:16',
  videoUrl,
  coverUrl,
  hasFinal = false,
  durationSec = 25,
  sourceCount = 0,
  postPackage,
  publishStatus = 'NONE',
  igConnected = false,
  onRerollVisuals,
  onUpgradeFinal,
  onOpenPostEditor,
  onOpenPublishModal,
  isBusy = false,
}: ReelPreviewPaneProps) {
  const [showSafeZone, setShowSafeZone] = useState(false);

  return (
    <aside className="min-h-screen border-t lg:border-t-0 lg:border-l border-hairline-border bg-obsidian-bg px-6 py-6 flex flex-col justify-between gap-6">
      <div className="flex flex-col gap-3 items-center">
        {/* Top Meta Header */}
        <div className="w-full max-w-[276px] flex items-center justify-between">
          <span className="font-label text-label-sm text-text-muted uppercase tracking-wider">
            {publishStatus === 'PUBLISHED' ? 'Published Reel' : 'Reel Preview'}
          </span>
          {mode === 'rendering' ? (
            <span className="font-mono text-mono-sm text-cobalt uppercase">RENDERING</span>
          ) : mode === 'error' ? (
            <span className="font-mono text-mono-sm text-error uppercase">RENDER_HALT</span>
          ) : publishStatus === 'PUBLISHED' ? (
            <span className="font-mono text-mono-sm text-on-success-tint uppercase">IG_LIVE</span>
          ) : mode === 'review' ? (
            <button
              type="button"
              onClick={() => setShowSafeZone(v => !v)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-mono-sm border transition-colors ${
                showSafeZone
                  ? 'bg-cobalt-tint border-cobalt-border text-on-cobalt-tint'
                  : 'bg-card-surface border-hairline-border text-text-muted hover:text-text-primary'
              }`}
              title="Toggle Instagram Reels UI safe-zone overlay"
            >
              <Eye className="w-3 h-3" aria-hidden="true" />
              <span>Safe Zone</span>
            </button>
          ) : (
            <span className="font-mono text-mono-sm text-text-muted tabular-nums">
              1080×1920
            </span>
          )}
        </div>

        {/* 9:16 Vertical Phone Canvas */}
        {mode === 'empty' && (
          <div className="w-full max-w-[276px] aspect-[9/16] rounded-xl bg-card-surface border border-dashed border-hairline-border p-5 flex flex-col items-center justify-center text-center gap-3">
            <Film className="w-6 h-6 text-text-muted" aria-hidden="true" />
            <div className="flex flex-col gap-1">
              <span className="font-title text-title-sm text-text-primary">Preview canvas empty</span>
              <span className="font-body text-body-sm text-text-muted">
                Enter a finance topic to generate a 9:16 stick-figure &amp; chart storyboard.
              </span>
            </div>
          </div>
        )}

        {mode === 'ready_to_generate' && (
          <div className="w-full max-w-[276px] aspect-[9/16] rounded-xl bg-card-surface border border-dashed border-hairline-border p-5 flex flex-col items-center justify-center text-center gap-3">
            <PlayCircle className="w-7 h-7 text-cobalt" aria-hidden="true" />
            <div className="flex flex-col gap-1">
              <span className="font-title text-title-sm text-text-primary">Ready to Generate</span>
              <span className="font-body text-body-sm text-text-muted">
                Click Generate Draft to synthesize your fact-checked script and 9:16 video.
              </span>
            </div>
          </div>
        )}

        {mode === 'rendering' && (
          <div className="w-full max-w-[276px] aspect-[9/16] rounded-xl bg-card-surface border border-hairline-border p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="font-mono text-mono-sm text-text-muted uppercase">
                STAGE // {stage ?? 'QUEUED'}
              </span>
              <span className="w-2 h-2 rounded-full bg-cobalt animate-pulse" aria-hidden="true" />
            </div>

            <div className="flex flex-col items-center gap-3 my-auto text-center">
              <div className="w-36 h-24 rounded-md border border-dashed border-hairline-border bg-obsidian-bg flex items-center justify-center">
                <span className="font-mono text-mono-sm text-text-muted">COMPOSING…</span>
              </div>
              <span className="font-body text-body-sm text-text-muted">
                Building 30fps motion graphics
              </span>
            </div>

            <div className="text-center">
              <span className="inline-block px-2.5 py-1 rounded bg-cobalt-tint border border-cobalt-border font-mono text-mono-sm text-on-cobalt-tint">
                Syncing audio clock…
              </span>
            </div>
          </div>
        )}

        {mode === 'error' && (
          <div className="w-full max-w-[276px] aspect-[9/16] rounded-xl bg-card-surface border border-dashed border-error p-5 flex flex-col items-center justify-center text-center gap-3">
            <AlertTriangle className="w-7 h-7 text-error" aria-hidden="true" />
            <div className="flex flex-col gap-1">
              <span className="font-title text-title-sm text-text-primary">
                Pipeline interrupted
              </span>
              <span className="font-body text-body-sm text-text-muted">
                Use the recovery controls to retry or continue from your saved checkpoint.
              </span>
            </div>
          </div>
        )}

        {mode === 'review' && (
          <>
            <div className="relative w-full max-w-[276px] aspect-[9/16] rounded-xl bg-card-surface border border-hairline-border overflow-hidden shadow-xs">
              {videoUrl ? (
                <video
                  key={videoUrl}
                  src={videoUrl}
                  poster={coverUrl ?? undefined}
                  controls
                  playsInline
                  className="w-full h-full object-cover bg-black"
                />
              ) : (
                /* Stylized Blueprint Poster Fallback */
                <div className="w-full h-full p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-mono-sm text-text-muted truncate">{kicker}</span>
                    <span className="w-2 h-2 rounded-full bg-cobalt" aria-hidden="true" />
                  </div>
                  <div className="flex flex-col items-center gap-3 my-auto text-center">
                    <svg viewBox="0 0 180 120" className="w-40 h-28" fill="none" aria-hidden="true">
                      <rect x="64" y="14" width="102" height="72" rx="6" stroke="#D6DBF0" strokeWidth="1.5" fill="#FAF8F5" />
                      <rect x="80" y="58" width="14" height="18" rx="2" fill="#D6DBF0" />
                      <rect x="104" y="44" width="14" height="32" rx="2" fill="#B8C4F5" />
                      <rect x="128" y="26" width="14" height="50" rx="2" fill="#2563EB" />
                      <path d="M84 52L110 38L135 20" stroke="#111827" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      <circle cx="34" cy="40" r="9" stroke="#111827" strokeWidth="2" />
                      <path d="M34 49V82M34 58L58 46M34 58L18 70M34 82L22 106M34 82L46 106" stroke="#111827" strokeWidth="2" strokeLinecap="round" />
                      <path d="M12 108H168" stroke="#D6DBF0" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                    <span className="font-mono text-mono-sm text-text-muted">
                      00:00 / {formatSec(durationSec)}
                    </span>
                  </div>
                  <div className="text-center">
                    <span className="inline-block px-2 py-0.5 rounded bg-warm-amber text-on-warm-amber font-title text-title-sm">
                      Verified Storyboard
                    </span>
                  </div>
                </div>
              )}

              {/* Optional Instagram Reels UI Safe-Zone Guide */}
              {showSafeZone && (
                <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
                  <div className="h-[10%] bg-cobalt/15 border-b border-dashed border-cobalt flex items-center justify-center">
                    <span className="font-mono text-[10px] text-white bg-cobalt/80 px-1.5 rounded">
                      IG TOP CHROME
                    </span>
                  </div>
                  <div className="ml-auto mr-1.5 my-auto w-8 h-36 rounded bg-cobalt/15 border border-dashed border-cobalt flex items-center justify-center">
                    <span className="font-mono text-[9px] text-white bg-cobalt/80 px-1 rounded -rotate-90 whitespace-nowrap">
                      IG ACTIONS
                    </span>
                  </div>
                  <div className="h-[18%] bg-cobalt/15 border-t border-dashed border-cobalt flex items-center justify-center">
                    <span className="font-mono text-[10px] text-white bg-cobalt/80 px-1.5 rounded">
                      IG CAPTION OVERLAY
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Action Bar Below Frame */}
            <div className="w-full max-w-[276px] flex items-center justify-between gap-2">
              {videoUrl ? (
                <a
                  href={videoUrl}
                  download={`finmotion-${hasFinal ? '1080p' : 'draft'}.mp4`}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-card-surface border border-hairline-border text-text-primary font-label text-label-md hover:bg-surface-elevated transition-colors"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download MP4</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled={isBusy || !onRerollVisuals}
                  onClick={onRerollVisuals}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-card-surface border border-hairline-border text-text-primary font-label text-label-md hover:bg-surface-elevated disabled:opacity-50"
                >
                  <span>Re-roll Visuals · 0 TTS</span>
                </button>
              )}

              <button
                type="button"
                disabled={isBusy || hasFinal || !onUpgradeFinal}
                onClick={onUpgradeFinal}
                title={hasFinal ? '1080p master ready' : 'Upgrade 540p draft to 1080p HD (0 AI/TTS credits)'}
                className={`px-3 py-2 rounded border font-mono text-mono-sm transition-colors ${
                  hasFinal
                    ? 'bg-success-tint border-hairline-border text-on-success-tint cursor-default'
                    : 'bg-card-surface border-hairline-border text-text-muted hover:text-text-primary hover:border-cobalt'
                }`}
              >
                {hasFinal ? '1080p' : '540p → HD'}
              </button>
            </div>
          </>
        )}
      </div>

      {/* Bottom Status / Instagram Reels Card */}
      {mode === 'rendering' ? (
        <article className="p-4 rounded-lg bg-card-surface border border-hairline-border flex flex-col gap-1">
          <span className="font-title text-title-sm text-text-primary">
            {sourceCount > 0 ? `${sourceCount} Verified Sources Found` : 'Synthesizing Explainer'}
          </span>
          <span className="font-body text-body-sm text-text-muted">
            Checkpoints saved automatically after every stage.
          </span>
        </article>
      ) : mode === 'error' ? (
        <article className="p-4 rounded-lg bg-card-surface border border-hairline-border flex flex-col gap-1">
          <span className="font-title text-title-sm text-text-primary">Saved Checkpoint</span>
          <span className="font-body text-body-sm text-text-muted">
            Completed stages and cached audio are preserved for zero-waste retry.
          </span>
        </article>
      ) : mode === 'review' ? (
        <article className="p-4 rounded-lg bg-card-surface border border-hairline-border flex flex-col gap-3">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-title text-title-sm text-text-primary">Instagram Reels</h2>
            <span
              className={`font-label text-label-sm ${
                publishStatus === 'PUBLISHED'
                  ? 'text-on-success-tint'
                  : igConnected
                    ? 'text-cobalt'
                    : 'text-text-muted'
              }`}
            >
              {publishStatus === 'PUBLISHED' ? 'Live' : igConnected ? 'Ready' : 'Not Connected'}
            </span>
          </header>

          {postPackage ? (
            <div className="flex flex-col gap-1">
              <p className="font-body text-body-sm text-text-muted line-clamp-2">
                {postPackage.caption}
              </p>
              {postPackage.hashtags.length > 0 && (
                <span className="font-mono text-mono-sm text-text-muted truncate">
                  {postPackage.hashtags.slice(0, 3).join(' ')}
                </span>
              )}
            </div>
          ) : (
            <p className="font-body text-body-sm text-text-muted">
              Caption and hashtags auto-generated with your storyboard.
            </p>
          )}

          <div className="flex items-center gap-2">
            {onOpenPostEditor && (
              <button
                type="button"
                disabled={isBusy}
                onClick={onOpenPostEditor}
                className="px-3 py-2 rounded bg-card-surface border border-hairline-border text-text-primary font-label text-label-md hover:bg-surface-elevated transition-colors"
              >
                Edit Post
              </button>
            )}
            <button
              type="button"
              disabled={isBusy || !onOpenPublishModal}
              onClick={onOpenPublishModal}
              className="flex-1 inline-flex items-center justify-center px-4 py-2 rounded bg-cobalt text-on-cobalt font-label text-label-md font-medium hover:bg-on-cobalt-tint disabled:opacity-50 transition-colors"
            >
              <span>{publishStatus === 'PUBLISHED' ? 'View Published' : 'Publish to Reels'}</span>
            </button>
          </div>
        </article>
      ) : (
        <article className="p-4 rounded-lg bg-card-surface border border-dashed border-hairline-border flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <span className="font-label text-label-sm text-text-muted uppercase tracking-wider">
              Instagram Reels
            </span>
            <span className="font-label text-label-sm text-text-muted">Locked</span>
          </div>
          <span className="font-body text-body-sm text-text-muted">
            Caption editor and Reels publishing unlock once a draft is generated.
          </span>
        </article>
      )}
    </aside>
  );
}
