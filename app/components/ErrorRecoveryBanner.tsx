'use client';

import {AlertCircle} from 'lucide-react';
import type {RunError} from '../../src/cloud/contracts';

interface ErrorRecoveryBannerProps {
  error: RunError | null;
  hasPreviousVerifiedVideo: boolean;
  igNeedsReconnect: boolean;
  igUsername: string | null;
  isBusy: boolean;
  onRetry: () => void;
  onContinueWithoutResearch: () => void;
  onRerollVisuals?: () => void;
  onReconnectIg: () => void;
}

export function ErrorRecoveryBanner({
  error,
  hasPreviousVerifiedVideo,
  igNeedsReconnect,
  igUsername,
  isBusy,
  onRetry,
  onContinueWithoutResearch,
  onRerollVisuals,
  onReconnectIg,
}: ErrorRecoveryBannerProps) {
  if (!error && !igNeedsReconnect) return null;

  return (
    <div className="w-full flex flex-col gap-3">
      {error && (
        <article
          role="alert"
          className="p-5 rounded-lg bg-error-tint border border-error flex flex-col gap-3.5"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-error shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-title text-title-sm text-on-error-tint">
                  {error.failedStage
                    ? `Interrupted at ${error.failedStage.replace('_', ' ')} (${error.code})`
                    : `Generation Error (${error.code})`}
                </h2>
              </div>
              <p className="font-body text-body-sm text-on-error-tint">{error.message}</p>
              {hasPreviousVerifiedVideo && (
                <p className="font-label text-label-sm text-on-error-tint/80">
                  Your previous verified video and post package remain safe and playable.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {error.recoveryAction === 'CONTINUE_WITHOUT_RESEARCH' ? (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onContinueWithoutResearch}
                  className="px-4 py-2 rounded bg-cobalt text-on-cobalt font-label text-label-md font-medium hover:bg-on-cobalt-tint disabled:opacity-50"
                >
                  Continue Without Google Search
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onRetry}
                  className="px-3.5 py-2 rounded bg-card-surface border border-hairline-border text-text-primary font-label text-label-md hover:bg-surface-elevated disabled:opacity-50"
                >
                  Retry With Search
                </button>
              </>
            ) : (
              <>
                {error.retryable && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onRetry}
                    className="px-4 py-2 rounded bg-cobalt text-on-cobalt font-label text-label-md font-medium hover:bg-on-cobalt-tint disabled:opacity-50"
                  >
                    Retry Generation
                  </button>
                )}
                {hasPreviousVerifiedVideo && onRerollVisuals && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onRerollVisuals}
                    className="px-3.5 py-2 rounded bg-card-surface border border-hairline-border text-text-primary font-label text-label-md hover:bg-surface-elevated disabled:opacity-50"
                  >
                    Re-roll Visuals · 0 TTS
                  </button>
                )}
              </>
            )}
          </div>
        </article>
      )}

      {igNeedsReconnect && (
        <article className="p-4 rounded-lg bg-card-surface border border-hairline-border flex items-center justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            <span className="font-label text-label-sm text-on-amber-tint uppercase tracking-wider">
              Connection Warning
            </span>
            <span className="font-body text-body-sm text-text-primary">
              Instagram Creator token{igUsername ? ` for @${igUsername}` : ''} expired. Reconnect to enable direct Reels publishing.
            </span>
          </div>
          <button
            type="button"
            onClick={onReconnectIg}
            className="px-3.5 py-2 rounded bg-card-surface border border-cobalt text-cobalt font-label text-label-md hover:bg-cobalt-tint shrink-0 transition-colors"
          >
            Reconnect IG
          </button>
        </article>
      )}
    </div>
  );
}
