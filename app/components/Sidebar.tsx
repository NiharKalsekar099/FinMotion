'use client';

import {Plus, Trash2, LogOut} from 'lucide-react';
import type {ProjectSummary} from '../../src/cloud/contracts';
import {BrandMark} from './BrandMark';

export interface InstagramBadgeState {
  connected: boolean;
  username: string | null;
  needsReconnect: boolean;
}

interface SidebarProps {
  projects: ProjectSummary[];
  selectedProjectId: string | null;
  isBusy: boolean;
  modeTag: string;
  instagram: InstagramBadgeState;
  onSelectProject: (id: string) => void;
  onNewVideo: () => void;
  onDeleteProject: (id: string) => void;
  onInstagramClick: () => void;
  onLogout: () => void;
}

function statusMeta(project: ProjectSummary): {label: string; className: string; isMono?: boolean} {
  if (project.publishStatus === 'PUBLISHED' || project.status === 'published') {
    return {label: 'Published', className: 'text-on-success-tint'};
  }
  if (project.status === 'generating') {
    return {label: 'Synthesizing…', className: 'text-cobalt'};
  }
  if (project.status === 'failed') {
    return {label: 'Failed', className: 'text-error'};
  }
  if (project.status === 'final_ready') {
    return {label: '1080p Ready', className: 'text-cobalt', isMono: true};
  }
  return {label: 'Draft', className: 'text-cobalt'};
}

export function Sidebar({
  projects,
  selectedProjectId,
  isBusy,
  modeTag,
  instagram,
  onSelectProject,
  onNewVideo,
  onDeleteProject,
  onInstagramClick,
  onLogout,
}: SidebarProps) {
  return (
    <aside className="min-h-screen border-b lg:border-b-0 lg:border-r border-hairline-border bg-obsidian-bg px-3 py-6 flex flex-col justify-between gap-8">
      <div className="flex flex-col gap-6">
        {/* Wordmark + IG Status */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <BrandMark />
              <span className="font-headline text-headline-md text-text-primary tracking-tight">FinMotion</span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              title="Sign out"
              aria-label="Sign out of Studio"
              className="p-1.5 rounded text-text-muted hover:text-text-primary hover:bg-surface-elevated transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {instagram.needsReconnect ? (
            <button
              type="button"
              onClick={onInstagramClick}
              className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-error-tint border border-hairline-border text-on-error-tint font-label text-label-sm w-fit hover:border-error transition-colors"
            >
              <span className="w-2 h-2 rounded-full bg-error shrink-0" aria-hidden="true" />
              <span>@{instagram.username ?? 'instagram'} · Token Expired</span>
            </button>
          ) : instagram.connected ? (
            <button
              type="button"
              onClick={onInstagramClick}
              className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-card-surface border border-hairline-border text-text-muted font-label text-label-sm w-fit hover:text-text-primary transition-colors"
            >
              <span className="w-2 h-2 rounded-full bg-cobalt shrink-0" aria-hidden="true" />
              <span>@{instagram.username} · IG Connected</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onInstagramClick}
              className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-card-surface border border-hairline-border text-text-muted font-label text-label-sm w-fit hover:border-cobalt hover:text-text-primary transition-colors"
            >
              <span className="w-2 h-2 rounded-full bg-hairline-border shrink-0" aria-hidden="true" />
              <span>Connect Instagram</span>
            </button>
          )}
        </div>

        {/* + New Video Button */}
        <button
          type="button"
          onClick={onNewVideo}
          disabled={isBusy}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded bg-card-surface border border-hairline-border text-text-primary font-label text-label-md transition-colors hover:border-cobalt disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt"
        >
          <Plus className="w-4 h-4 text-cobalt" aria-hidden="true" />
          <span>New Video</span>
        </button>

        {/* Recent Projects */}
        <nav aria-label="Recent projects" className="flex flex-col gap-2">
          <span className="font-label text-label-sm text-text-muted uppercase tracking-wider px-1">
            Recent Projects
          </span>

          {projects.length === 0 ? (
            <div className="p-3 rounded-md border border-dashed border-hairline-border bg-card-surface flex flex-col gap-1">
              <span className="font-body text-body-sm text-text-primary">No projects yet</span>
              <span className="font-label text-label-sm text-text-muted">
                Your generated reels will appear here.
              </span>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 max-h-[60vh] overflow-y-auto pr-0.5">
              {projects.map(proj => {
                const isSelected = proj.id === selectedProjectId;
                const badge = statusMeta(proj);
                const borderClass =
                  proj.status === 'failed' && isSelected
                    ? 'border-error'
                    : isSelected
                      ? 'border-cobalt'
                      : 'border-hairline-border hover:bg-surface-elevated';

                return (
                  <div
                    key={proj.id}
                    className={`group relative px-3 py-2 rounded-md bg-card-surface border transition-colors ${borderClass}`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectProject(proj.id)}
                      className="w-full text-left flex flex-col gap-0.5 pr-6 focus:outline-none"
                    >
                      <span className="font-body text-body-sm text-text-primary line-clamp-1">
                        {proj.topic}
                      </span>
                      <span
                        className={`${badge.isMono ? 'font-mono text-mono-sm' : 'font-label text-label-sm'} ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </button>

                    {proj.status !== 'generating' && (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          onDeleteProject(proj.id);
                        }}
                        title="Delete project"
                        aria-label={`Delete ${proj.topic}`}
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 absolute right-2 top-2.5 p-1 rounded text-text-muted hover:text-error transition-opacity"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </nav>
      </div>

      {/* Footer Metadata */}
      <div className="pt-4 border-t border-dashed border-hairline-border flex items-center justify-between">
        <span className="font-label text-label-sm text-text-muted">Studio v2.4</span>
        <span className="font-mono text-mono-sm text-text-muted tabular-nums">{modeTag}</span>
      </div>
    </aside>
  );
}
